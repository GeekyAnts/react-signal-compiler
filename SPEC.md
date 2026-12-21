# Signal Compiler for React — Technical Spec

> **Status:** Draft v0.1 · **Working name:** `react-signal-compiler` (placeholder)
> **One-liner:** A Babel compiler layered on React that turns component state into signals and updates the DOM directly for the hot path, falling back to normal React rendering whenever it can't prove that's safe.

---

## 1. Summary

React re-renders a component whenever its state changes. React Compiler makes those re-renders cheaper by memoizing, but the component whose state changed still runs again, still builds new elements and still goes through the reconciler.

This project removes that re-render for the common cases. The compiler:

1. Turns `useState` / `useReducer` into **signals** that don't trigger re-renders by themselves.
2. Classifies every **read** of that state by where it happens.
3. Emits **direct DOM bindings** for reads in JSX holes (attributes, styles, text), **computeds** for derived values, and **signal effects** for effect dependencies.
4. **Deopts** any read it can't handle to normal React state for that component and signal. Code never breaks; it just gets less optimized.

Components still look like idiomatic React. No new authoring API is needed.

```
React Compiler:      state change → component re-runs (memoized) → reconcile → commit
This compiler:       state change → bound DOM attribute / text node updates; component doesn't run
```

The two stack: this compiler handles the bindings it can prove safe, and React Compiler memoizes whatever falls back to re-rendering.

---

## 2. Goals and non-goals

### Goals

- **G1. Source compatibility.** Any valid React function component compiles. If the compiler can't prove a transformation safe, it leaves that part as plain React.
- **G2. Behavioural compatibility.** Compiled code produces the same DOM and the same state semantics as uncompiled React, except for the documented differences in §12.
- **G3. No component re-run for bindable updates.** A state change whose reads are all bindable must not re-run the owning component's function.
- **G4. Same output on the first render.** The initial render must match uncompiled React exactly, so SSR and hydration work with no special handling.
- **G5. Incremental adoption.** Works per file and per component; compiled and uncompiled components can be mixed in the same tree, including third-party libraries.
- **G6. Verifiable.** Dev mode can detect any mismatch between bound DOM state and what React would have rendered.
- **G7. Works with React Compiler.** Both plugins run in the same pipeline.

### Non-goals (v1)

- Class components (left untouched).
- A new authoring API. No `signal()` or `$state` in user code; users can opt in to explicit signals later.
- Running background (concurrent) renders for signal updates. See §11.1.
- A React Native host binding backend. RN gets the leaf re-render tier for free; the direct-mutation tier for Fabric is v2.
- Replacing the reconciler. React still owns the tree.

---

## 3. Background and prior art

| Project | What it does | What we take from it |
|---|---|---|
| **React Compiler** | Auto-memoization through a Babel plugin, using HIR (its internal representation) and reactive scopes | Dataflow analysis approach, the Rules of React as preconditions, the plugin pipeline |
| **SolidJS** | Run-once components, JSX compiled to fine-grained reactive bindings | The binding model and computed/effect semantics; keyed list reconciliation at the data level |
| **Preact Signals** | Signals bound directly to text nodes when passed into JSX | The leaf-binding idea |
| **Legend-State** | Observable store with fine-grained React components | Leaf re-render components as the integration point |
| **Million.js** | JSX compiled into "blocks" with static templates and dynamic holes | Static and dynamic hole analysis |
| **Vue Reactivity Transform** (abandoned) | Compile-time rewriting of reactive reads | A warning: users must never need to know which variables are reactive |

**How this project differs:** it changes no user code, keeps full React semantics (including the snapshot reads of §6.3), and deopts silently instead of requiring a new API.

---

## 4. Design principles

1. **Never break, only deopt.** Any uncertainty falls back to React state for that signal in that component.
2. **Deopt per signal, per component.** One render-path read of `filter` doesn't stop `count` from being bound.
3. **React keeps owning the tree.** We only write to DOM properties whose vdom value we keep stable (§8.1), so React never overwrites our writes and we never overwrite React's.
4. **Snapshot semantics by default.** Reads in handlers behave as they do in React (§6.3).
5. **Users don't need to know.** No reactive syntax in user code, and no behaviour change that a reasonable test suite would catch, except §12.
6. **Every optimization can be explained.** Dev tooling shows which reads were bound, which were deopted, and why.

---

## 5. Architecture

```
┌──────────────────────────────────────────────────────────────┐
│ Build time                                                   │
│  @react-signal-compiler/compiler (Babel plugin)                                │
│   parse → find components → find state → classify reads →   │
│   dataflow (derived values) → emit runtime calls             │
│  (then, optionally) babel-plugin-react-compiler             │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ Runtime                                                      │
│  @react-signal-compiler/core    signals, computeds, effects, batching          │
│               (no React dependency)                          │
│  @react-signal-compiler/react   useSignalState, useBind, useTracked, $Text,   │
│               $For, useSignalEffect, useSignalProp, markers  │
│  @react-signal-compiler/dom     host binding backend: attrs, props, styles     │
│  @react-signal-compiler/native  (v2) Fabric host binding backend               │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ Dev tooling                                                  │
│  shadow verification · eslint plugin · deopt reporter        │
│  React DevTools labels                                       │
└──────────────────────────────────────────────────────────────┘
```

(`@react-signal-compiler/*` package names are placeholders.)

---

## 6. Runtime: signal semantics

### 6.1 Core API (`@react-signal-compiler/core`)

```ts
interface Signal<T> {
  get(): T;            // tracked read of the committed value (inside computed/effect/binding)
  peek(): T;           // untracked read of the committed value
  set(next: T | ((prev: T) => T)): void;   // enqueue an update
  subscribe(fn: () => void): () => void;
}

function createSignal<T>(initial: T): Signal<T>;
function computed<T>(fn: () => T): ReadonlySignal<T>;   // lazy, cached, glitch-free
function effect(fn: () => void | (() => void)): () => void;
function batch<T>(fn: () => T): T;                       // defer flush until fn returns
function flushSync(): void;                              // commit all pending updates now
```

### 6.2 Committed and pending values

Each signal holds a **committed** value and a **queue of pending updates**.

- `set()` enqueues the update and schedules a flush. Nothing is visible yet.
- `get()` and `peek()` **always return the committed value**.
- **Flush** processes each signal's queue in order. Updater functions receive the running pending value, as in React's update queue. The final value is compared to the committed one with `Object.is`; if they differ, it becomes the new committed value. Then:
  1. Computeds are marked dirty and recompute lazily on their next read.
  2. Host bindings run (synchronous DOM writes).
  3. Leaf subscribers (`$Text`, `useTracked`) are notified, and React schedules their re-renders.
  4. Layout signal effects run.
  5. Passive signal effects are scheduled after paint.

### 6.3 Snapshot semantics (React-compatible)

In React, this increments by **1**:

```js
onClick={() => { setCount(count + 1); setCount(count + 1); }}
```

Because reads return the committed value until flush, the compiled form

```js
onClick={() => { count$.set(count$.peek() + 1); count$.set(count$.peek() + 1); }}
```

also increments by **1**. Updater functions (`setCount(c => c + 1)` twice) increment by **2**, matching React.

### 6.4 Flush timing

- **Handlers in compiled components:** the compiler wraps `on*` handlers on host elements in `batchedHandler(fn)`, which flushes synchronously when the handler returns. Signal updates are committed before React's own sync-lane microtask flush, so ordering is deterministic.
- **Everywhere else** (timeouts, promises, third-party callbacks, handlers in uncompiled components): the flush runs in a microtask scheduled by the first `set()`.
- **Inside `batch()`:** no flush until the outermost batch returns.
- Either way, flushes always complete before the next paint.

### 6.5 Equality

Updates whose result is `Object.is`-equal to the committed value cause no notifications, matching React's state bail-out.

---

## 7. Compiler

### 7.1 Pipeline

1. **Find components.** Same heuristic as React Compiler: a function whose name starts with a capital letter and which returns JSX or calls hooks, including those wrapped in `memo` and `forwardRef`. Custom hooks (`use*`) are analysed as well (§7.6).
2. **Find state.** `useState` and `useReducer` calls whose result is array-destructured into simple identifiers. Anything else (such as `const s = useState()` used as `s[0]`) leaves that state unconverted.
3. **Build the read graph.** For each state variable, find every reference and every derived local (`const x = f(state)`) transitively.
4. **Classify each read site** (§7.2).
5. **Decide per signal:** if any read of signal S in component C is render-path, S is **render-tracked** in C; otherwise S is **fine-grained** in C.
6. **Emit code** (§8).
7. **Emit a dev report:** a source-mapped list of bound and deopted reads, with reasons.

### 7.2 Read-site classification

| # | Read location | Classification | Emitted form |
|---|---|---|---|
| R1 | JSX child expression on a host element: `<p>{count}</p>` | Bindable (text) | `<$Text s={...} />` |
| R2 | Host element attribute: `className={...}`, `title`, `disabled`, `aria-*`, `data-*` | Bindable (attribute) | `useBind` + stable initial value |
| R3 | Property inside a `style` object literal: `style={{ width: w }}` | Bindable (style) | `useBind` writing `el.style.x` |
| R4 | Pure expression of signals used only in R1–R3 | Bindable (computed) | `useComputed` |
| R5 | Derived `const` whose consumers are all bindable | Bindable (computed) | `useComputed` |
| R6 | Event handler body, or a callback not called during render | Snapshot read | `s.peek()` |
| R7 | `useEffect` / `useLayoutEffect` dependency array | Effect dependency | `useSignalEffect` (§8.6) |
| R8 | `useMemo` / `useCallback` dependency array | Memo dependency | `useComputed` / stable callback (§8.7) |
| R9 | Prop to a lowercase host element | Same as R2 | — |
| R10 | Prop to a component | Runtime check | Signal if the child is signal-aware, otherwise value plus tracking (§9.1) |
| R11 | Render-path control flow: `if`, ternary choosing elements, `&&` choosing elements, early return, loop bounds | **Deopt** | `useTracked` |
| R12 | Argument to any non-compiled hook (`useQuery({ id })`) | **Deopt** | `useTracked` |
| R13 | Non-literal spread `{...obj}` where `obj` depends on state | **Deopt** | `useTracked` |
| R14 | `key` prop | **Deopt** | `useTracked` |
| R15 | Anything the analyser can't resolve (dynamic access, `eval`, `with`, escaping into unknown functions that are called during render) | **Deopt** | `useTracked` |

**Note on R11:** a ternary or `&&` that chooses between *values* (`className={a ? 'x' : 'y'}`) is R2/R4 and bindable. One that chooses between *elements* (`{a ? <A/> : <B/>}`) changes the tree's structure and is R11. A structural binding (`$Show`) is a v2 candidate (§18, M6).

### 7.3 Excluded host attributes (never directly bound)

`value`, `defaultValue`, `checked`, `defaultChecked` and `selected` on form elements (React tracks these internally); every `on*` event prop; `ref`; `key`; `children` as a prop; `dangerouslySetInnerHTML`; `suppressHydrationWarning`; `is`; and attributes on custom elements in v1. Reads in these positions deopt (R15).

### 7.4 Per-signal decision examples

```jsx
function Cart({ items }) {
  const [filter, setFilter] = useState('all');   // read in .filter() → R11 → render-tracked
  const [open, setOpen] = useState(false);       // only read in className → fine-grained
  const visible = items.filter(i => filter === 'all' || i.type === filter);
  return <div className={open ? 'open' : ''}>{visible.map(...)}</div>;
}
```

Changing `filter` re-renders `Cart`, as in React. Toggling `open` doesn't.

### 7.5 Purity requirements

Expressions turned into computeds or bindings must be pure functions of signals, props and module constants. The compiler relies on the Rules of React (render must be pure) and treats calls to unknown functions inside bindable expressions as **pure if their arguments are values**, as React Compiler does. A dev-only check (§13.1) catches violations.

### 7.6 Custom hooks

A custom hook that calls `useState` and returns the value is analysed like a component. It returns signals to compiled callers and values to uncompiled ones, using the same holder mechanism as props (§9.1). Until cross-module analysis exists (v2), a value returned from a hook defined in another module counts as an opaque value (R12 → deopt) unless that hook's module was compiled and exports the `$$signalAware` marker.

---

## 8. Emission

### 8.1 Host attribute binding

```jsx
// source
<button className={count > 5 ? 'hot' : ''} />

// emitted
const b0 = useBind((el) => { el.className = count$.get() > 5 ? 'hot' : ''; });
<button ref={mergeRefs(b0, userRef)} className={count$.peek() > 5 ? 'hot' : ''} />
```

- `useBind` returns a ref callback. On mount it starts an `effect` that runs the binder; on unmount it disposes it.
- The vdom prop is the **committed value at render time**. React compares new props against its own previous props, never against the DOM. If the component doesn't re-render, React never touches the attribute. If it does re-render because of a deopted signal, it outputs the current committed value, which matches what the binding has already written.
- Attribute writes go through `@react-signal-compiler/dom`'s `setProp(el, name, value)`, which copies React DOM's prop-to-attribute rules (`className`, `htmlFor`, booleans, `aria-*`/`data-*`, removing the attribute when the value is `null` or `undefined`).
- User refs are merged with `mergeRefs`; React 19 ref cleanup functions are supported.

### 8.2 Text binding

```jsx
// source
<p>{count} items</p>

// emitted
<p><$Text s={count$} /> items</p>
```

```ts
const $Text = memo(function $Text({ s }) {
  return useSyncExternalStore(s.subscribe, s.peek, s.peek);
});
```

The DOM structure is identical (`$Text` returns a bare string, so no wrapper element is added). Updates re-render only this leaf. The `<span>` alternative was rejected because it changes CSS selectors and inline layout.

### 8.3 Style binding

Each property of a `style={{...}}` literal is bound separately with `el.style.setProperty`, applying React's unitless-number rules (`width: 10` → `"10px"`; `opacity: 0.5` stays unitless). A non-literal `style={obj}` that depends on state deopts (R13).

### 8.4 Computeds

```jsx
// source
const total = items.reduce((s, i) => s + i.price, 0);   // items is a signal here
return <span>{total}</span>;

// emitted
const total$ = useComputed(() => items$.get().reduce((s, i) => s + i.price, 0));
return <span><$Text s={total$} /></span>;
```

`useComputed(fn)` creates the computed once per component instance and reads the **latest closure**: on deopt re-renders, the fn is replaced through a ref so captured props stay current.

### 8.5 Setters and reducers

```ts
const [count$, setCount] = useSignalState(0);
```

- `setCount` is stable, accepts a value or an updater, and calls `count$.set`.
- The signal object comes from `useState(() => createSignal(init))[0]`, so it's stable across renders and survives StrictMode's double invocation.
- `useReducer` maps to `useSignalReducer(reducer, init)`, where `dispatch` enqueues `s.set(prev => reducer(prev, action))`.

### 8.6 Effects

| Source | Emitted |
|---|---|
| `useEffect(fn, [sig, prop])` | `useSignalEffect(fn, [sig$], [prop])`: re-runs when a committed signal value or a render-time dependency changes |
| `useLayoutEffect(fn, [sig])` | Same, with `{ layout: true }` |
| `useEffect(fn, [])` | Unchanged |
| `useEffect(fn)` (no deps) that reads a signal | **Deopt** those signals (render-tracked), since React runs it after every render |
| `useEffect(fn)` that reads no signals | Unchanged |

**Timing:** layout signal effects run synchronously during the flush after bindings. Passive ones are scheduled after paint (MessageChannel), matching `useEffect`. The previous cleanup runs before each re-run and on unmount. Signal reads in effect bodies use `peek()`.

### 8.7 `useMemo` and `useCallback`

- `useMemo(() => f(sig), [sig])` → `useComputed(() => f(sig$.get()))`. If the result is read on the render path, the signal deopts as usual.
- `useCallback(fn, [sig])`: `fn`'s signal reads become `peek()` and the callback gets **stable identity**. With the default `callbackIdentity: 'stable'`, this applies everywhere. With `'strict'`, a callback flowing into an uncompiled component, or into a dependency array, keeps React's identity-changes-with-deps behaviour by render-tracking those signals (see §12 D2).

### 8.8 Handlers

Inline `on*` handlers on host elements are wrapped in `batchedHandler` (§6.4), and their signal reads become `peek()`. Handler identity becomes stable, which is safe for host elements.

### 8.9 Render-tracked signals

```ts
const filter = useTracked(filter$);           // value, re-renders on change (uSES)
const v = useTracked(x$, !isSignalAware(C));  // conditional tracking, hook stays unconditional
```

Render-tracked reads in JSX are emitted as plain values, exactly like uncompiled React.

---

## 9. Crossing component boundaries

### 9.1 Props

Compiled components are marked:

```ts
Child.$$signalAware = true;   // also set through memo/forwardRef wrappers
```

`isSignalAware(type)` unwraps `memo`, `forwardRef` and `lazy` (once resolved). Lowercase host tags are resolved at compile time.

**Parent side (R10):**

```jsx
// source
<Child count={count} />

// emitted
const childAware = isSignalAware(Child);
const countV = useTracked(count$, !childAware);
<Child count={childAware ? count$ : countV} />
```

**Child side:** each prop the child reads in a bindable position goes through:

```ts
const count$ = useSignalProp(props.count);
```

- If the prop is a signal, it's returned as is. The parent never re-renders, and the child binds to it directly.
- If it's a plain value (uncompiled parent, or a parent that render-tracks it), it's wrapped in a **prop holder** signal. `peek()` returns the current render's value; when the value changes, bindings are notified in a layout effect. Since the child re-renders anyway in this case, the vdom already contains the current value; the layout-effect notification writes the same value and changes nothing.

### 9.2 Context

- A Provider whose `value` contains signals is memoized by the compiler, so its identity stays stable.
- A compiled `useContext(Ctx)` returns the stored object. Fields that are signals are read through the same classification rules.
- An uncompiled consumer receives the signal object itself. If that would change what the consumer sees, the Provider's owner must render-track it. Rule: a Provider can expose signals **only** for contexts created in compiled modules (marked `Ctx.$$signalAware`). Otherwise values are passed and tracked.

### 9.3 Children and render props

`children` and render-prop callbacks run under the child's control, so signal reads inside them are classified in the **parent's** compiled scope (the JSX is written there). Bindings attach where the host elements end up; this works because bindings are ref-based and don't depend on position.

---

## 10. Lists

```jsx
// source
{items.map(item => <Row key={item.id} item={item} />)}

// emitted
<$For each={items$} getKey={item => item.id} render={(item$) => <Row item={item$} />} />
```

**Conditions for the transformation:**
- `.map` directly in a JSX child position.
- The callback returns a single element with a `key` that is a pure expression of the item (and optionally the index).
- Otherwise: deopt (R11).

**`$For` algorithm:**
1. Keep `Map<key, { item$: Signal, index$: Signal, element }>`.
2. When `each` changes, diff the new array against the old one by key:
   - New key: create the row's signals and element.
   - Existing key with a different item reference: `item$.set(newItem)`. That row's bindings update; the row isn't re-created.
   - Removed key: drop the row.
   - Order or membership changed: `$For` re-renders itself, and React reconciles the cached keyed elements. This is cheap because their identities are stable.
3. If only item references changed (no structural change), `$For` doesn't re-render at all.

This is a data-level keyed diff, which can't be avoided with immutable updates (`setItems(items.map(...))`). It's still much cheaper than a vdom diff: one reference comparison per row, with no element creation or prop diffing.

---

## 11. Concurrency, Suspense, SSR, StrictMode

### 11.1 Transitions (v1 approach)

Direct bindings are synchronous and skip React's scheduler. In v1:

- The compiler rewrites imports of `startTransition` and `useTransition` from `react` to runtime wrappers that set an `inTransition` flag while the callback runs.
- A signal written while the flag is set is **routed through React**. The write is staged in a hidden per-root `TransitionSink` component (React `useState` plus the real `startTransition`), and the sink's layout effect commits it to the signal when the transition commits. Urgent updates stay unblocked, and a later write replaces an interrupted earlier one.
- Static deopt: if a component calls a setter inside a `startTransition` callback in the same component, that signal is render-tracked.
- `useDeferredValue(x)` where `x` depends on a signal: deopt.

**Known limitation:** the new UI isn't rendered concurrently in the background for fine-grained bindings. They update in a single step at commit.

### 11.2 Suspense and `use`

Reading state to fetch or suspend is a render-path read (R11/R12), so it deopts and behaves exactly like React.

### 11.3 SSR and hydration

On the server, signals act as plain values. Bindings and effects never run, and `$Text` renders the committed string. Server HTML is identical to uncompiled React (G4). On the client, hydration matches, and bindings attach in ref callbacks after hydration.

### 11.4 StrictMode

Signal creation goes through `useState` initializers (deduplicated). `useBind` and `useSignalEffect` handle double mount/unmount correctly. Bindings are idempotent, so rebinding writes the same value.

---

## 12. Documented behavioural differences

| ID | Difference | Mitigation |
|---|---|---|
| **D1** | **Async closures read the latest value, not the creating render's.** `setTimeout(() => alert(count), 3000)` shows the committed value at fire time, where React shows the value from the render that created it. | Lint rule `react-signal-compiler/async-snapshot` flags signal reads after `await` or inside timer/promise callbacks. The `/* @rsc-snapshot */` annotation captures the value at creation. |
| **D2** | **Callback identity is more stable.** With `callbackIdentity: 'stable'`, callbacks whose React identity would change with state keep one identity, so a child effect that uses the callback as a dependency won't re-run. | `callbackIdentity: 'strict'` keeps React semantics for uncompiled consumers. |
| **D3** | **Render counts drop.** Code that counts renders, or has render side effects (which the Rules of React already forbid), sees fewer of them. | Not mitigated: this is the purpose of the project. Documented. |
| **D4** | **Transitions don't render bindings in the background** (§11.1). | Documented; deopt available per component. |

Anything else that differs from uncompiled React is a **bug**.

---

## 13. Dev tooling

### 13.1 Shadow verification (dev only)

Finds binding bugs by comparing bound DOM against what React would render:

1. After a flush, sample a fraction of components that have bindings (default 10%, configurable).
2. **Snapshot** the bound DOM state: attributes, style properties and text nodes for those components.
3. Force a **verification render**: a hidden dev-only state bump that renders the component in "reference mode", where every signal read is treated as render-tracked and emitted as a plain value.
4. React commits the reference output, writing reference values to the DOM.
5. **Compare** the snapshot from step 2 with the DOM after commit. Any mismatch logs a warning with the component, the attribute/text location (source-mapped) and the signal involved.

Verification renders run in idle time and never in production builds.

### 13.2 Deopt reporter

- Build output: a per-file summary (`Cart: count → bound (3 sites), filter → render-tracked (R11 at line 12)`).
- Optional overlay in dev that highlights bound nodes and components that re-render.

### 13.3 ESLint plugin

- `react-signal-compiler/async-snapshot` (D1).
- `react-signal-compiler/perf-deopt` (optional, off by default): explains why a signal was render-tracked and suggests a refactor.
- `react-signal-compiler/impure-binding`: flags impure calls inside expressions that would be bound.

### 13.4 React DevTools

`useSignalState` calls `useDebugValue(signal.peek())`, so DevTools shows values rather than signal objects.

### 13.5 Escape hatches

- `/* @signals-skip */` or `'use no signals'` at file or function level: compile nothing.
- `/* @signals-track */` on a variable: force render-tracking.
- Build flag `SIGNALS_DISABLE=1`: the plugin becomes a no-op, for bisecting.

---

## 14. Configuration

```js
// babel.config.js
plugins: [
  ['@react-signal-compiler/compiler', {
    include: ['src/**'],               // globs
    exclude: [],
    callbackIdentity: 'stable',        // 'stable' | 'strict'
    lists: true,                       // enable $For
    transitions: 'route',              // 'route' (§11.1) | 'deopt'
    devVerify: { sampleRate: 0.1 },    // false to disable
    report: 'summary',                 // 'off' | 'summary' | 'verbose'
  }],
  'babel-plugin-react-compiler',       // optional, runs after
]
```

---

## 15. Interop with React Compiler

**Order:** this plugin runs **first**, then React Compiler on its output.

What React Compiler sees:
- `useSignalState`, `useComputed`, `useBind`, `useTracked`: ordinary hooks returning values.
- `count$.peek()` in JSX for bound attributes: a stable object, so React Compiler caches the element with dependency `[count$]`, which never changes. **This is what we want**: the element is reused and React skips it, while the binding keeps the DOM current.
- Render-tracked values from `useTracked`: ordinary hook return values, memoized normally.

**Open risk:** React Compiler may treat `.peek()` method calls during render as possible mutations and bail out of that component. Milestone 1 must check this. Fallbacks: emit `peekValue(count$)` (a free function annotated as pure), or contribute a "known pure" annotation upstream.

---

## 16. Performance plan

### 16.1 Baselines

All comparisons are against **React 19 + React Compiler**. Plain React is reported for context only.

### 16.2 Benchmarks

| Suite | Cases | Why |
|---|---|---|
| js-framework-benchmark (keyed) | create 1k, partial update (every 10th row), select row, swap rows, remove row, clear | Industry-standard comparison |
| Form stress | Typing in a 200-field form with a live summary panel | Large component with small dynamic parts |
| Ticker table | 500 rows × 5 cells updated at 60 Hz | High-frequency updates |
| Drag | Dragging a node on a 300-node canvas | Per-frame attribute and style updates |
| Deep store | Theme/selection in context read by 1k leaves | Context fan-out |
| Real app | One production screen (to be chosen) | Representative mix and correctness |

### 16.3 Metrics

Scripting time per update (ms), commits per update, components rendered per update, INP for interaction cases, frame drops for continuous cases, memory, runtime bundle size (gzip).

### 16.4 Proposed success criteria (to be confirmed after M1)

- **≥ 3× less scripting time** than the baseline on the ticker, form and drag suites.
- **No regression beyond 5%** on js-framework-benchmark create/clear (initial render overhead).
- **Runtime ≤ 6 KB gzip** (core + react + dom).
- **Zero shadow-verification mismatches** across the real-app test suite.
- **≥ 60% of state reads bound** (not deopted) in the real app without code changes.

---

## 17. Testing strategy

- **Golden compile tests:** source → expected output for every row of §7.2 and every deopt rule.
- **Differential tests:** each fixture component runs compiled and uncompiled through the same interaction script (Testing Library), and the DOM is compared after every step. This is the main correctness gate.
- **Fuzzing:** generate random component trees and update sequences, then run the differential comparison.
- **React test suite subset:** run applicable React DOM tests (event batching, controlled inputs, StrictMode, hydration) against compiled versions.
- **Ecosystem smoke tests:** a real app using React Router, TanStack Query, React Hook Form, Radix/shadcn and a CSS-in-JS library.
- **SSR tests:** server HTML from the compiled build must match the uncompiled build byte for byte.

---

## 18. Milestones

| # | Scope | Exit criteria |
|---|---|---|
| **M0** | Core signal runtime (§6) with committed/pending semantics, batching and computeds | Unit tests for snapshot semantics, updater queues, glitch-free computeds |
| **M1** | Single-component compiler: `useState` → text (R1), attribute (R2), style (R3) and handler snapshot (R6) bindings; every other read deopts. `useBind`, `$Text`, `batchedHandler`. React Compiler interop check (§15) | Differential tests pass; benchmark against the React Compiler baseline on the ticker and form suites. **Go/no-go decision here.** |
| **M2** | Computeds (R4, R5), effect deps (R7), memo/callback deps (R8), `useReducer`, custom hooks in the same module | Real-app pilot compiles with no behaviour diffs |
| **M3** | Signal props across components (§9.1), context (§9.2), `$$signalAware` markers | Deep-store benchmark meets its target |
| **M4** | `$For` lists (§10) | js-framework-benchmark partial update / select / swap targets met |
| **M5** | Shadow verification, deopt reporter, ESLint plugin, transition routing (§11.1), docs | Zero mismatches on the real app; public alpha |
| **M6 (v2)** | Cross-module analysis, `$Show` for structural conditionals, `@react-signal-compiler/native` Fabric backend, custom elements | — |

---

## 19. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The win over React Compiler is small on real apps | The project's value narrows to niche high-frequency UIs | M1 go/no-go benchmark; position as "for update-heavy UIs" if needed |
| React Compiler bails out on our output | We lose memoization for deopted parts | Free-function `peekValue`; work with upstream |
| A future React release changes internals we rely on (prop diffing against the previous vdom, uSES semantics) | Bindings silently break | Rely only on public, documented behaviour; differential tests in CI against React canary |
| Purity assumptions are violated in user code | Wrong bound values | Shadow verification, `react-signal-compiler/impure-binding` lint, `@signals-skip` |
| Debugging gets harder (state no longer visible as re-renders) | Adoption friction | DevTools labels, deopt overlay, clear source maps |
| Transition semantics confuse users (D4) | Bug reports | `transitions: 'deopt'` option; documentation |

---

## 20. Open questions

1. **Flush ordering** with React's sync-lane microtask for writes made *outside* compiled handlers: is microtask ordering enough, or do we need to hook into React's batching through `unstable_batchedUpdates`?
2. **Default for `callbackIdentity`:** `'stable'` (faster, D2) or `'strict'` (safer)?
3. **Prop holder notification:** is a layout effect early enough in every case (for example a parent and child both binding the same value during one commit)?
4. **Cross-module analysis:** a build-wide manifest (as in TS project references) or a runtime-only approach (markers)?
5. **`$Show` for structural conditionals:** worth it in v2, or does it pull the model too close to Solid?
6. **Explicit signals API** for advanced users (stores outside components): ship one, or stay invisible?
7. **RN Fabric backend:** which public APIs allow direct prop updates without a React commit?

---

## Appendix A — Compiled examples

### A.1 Counter (fully fine-grained)

```jsx
// source
function Counter() {
  const [count, setCount] = useState(0);
  const doubled = count * 2;
  return (
    <button className={count > 5 ? 'hot' : ''} onClick={() => setCount(count + 1)}>
      {count} × 2 = {doubled}
    </button>
  );
}
```

```jsx
// emitted
function Counter() {
  const [count$, setCount] = useSignalState(0);
  const doubled$ = useComputed(() => count$.get() * 2);
  const b0 = useBind((el) => { setProp(el, 'className', count$.get() > 5 ? 'hot' : ''); });
  return (
    <button
      ref={b0}
      className={count$.peek() > 5 ? 'hot' : ''}
      onClick={batchedHandler(() => setCount(count$.peek() + 1))}
    >
      <$Text s={count$} /> × 2 = <$Text s={doubled$} />
    </button>
  );
}
markSignalAware(Counter);
```

Click → flush → the `className` binding runs → two `$Text` leaves re-render. `Counter` doesn't run.

### A.2 Mixed (one signal deopted, one bound)

```jsx
// source
function Search({ items }) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const results = items.filter(i => i.name.includes(query));
  if (!results.length) return <Empty />;
  return (
    <div className={focused ? 'focus' : ''}>
      <input value={query} onChange={e => setQuery(e.target.value)}
             onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
      <List items={results} />
    </div>
  );
}
```

- `query`: read in `.filter()` and the early return (R11), and in `value` on an input (excluded, §7.3) → **render-tracked**. Typing re-renders `Search`, as in React.
- `focused`: read only in `className` (R2) → **fine-grained**. Focus and blur don't re-render `Search`.

### A.3 Prop to an uncompiled child

```jsx
// source
<DatePicker value={date} />        // from a third-party library

// emitted
const aware0 = isSignalAware(DatePicker);           // false at runtime
const dateV = useTracked(date$, !aware0);           // parent re-renders on change
<DatePicker value={aware0 ? date$ : dateV} />
```

---

## Appendix B — Glossary

- **Signal:** a value container with a committed value, pending updates and subscribers.
- **Committed value:** the value every read returns; updated only at flush.
- **Flush:** applies pending updates, then runs bindings and notifies subscribers and effects.
- **Binding:** an effect that writes one DOM property or text value directly.
- **Leaf re-render:** a re-render of a tiny `$Text` component instead of its owner.
- **Fine-grained (signal in a component):** every read is bindable, so changes never re-run the component.
- **Render-tracked (signal in a component):** at least one render-path read exists, so changes re-render the component (normal React).
- **Deopt:** falling back to render-tracking for a read the compiler can't prove safe.
- **Signal-aware:** a component or context compiled by this plugin, which can receive signals directly.
- **Snapshot semantics:** reads see the committed value until flush, matching React's per-render state snapshot.

