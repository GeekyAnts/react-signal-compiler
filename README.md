# React Signal Compiler

A Babel plugin, layered under React Compiler, that turns `useState` into signals and keeps components from re-rendering wherever a read can be served another way: written straight to the DOM, passed to a compiled child as a signal, handed to a row of a keyed list, or tracked narrowly. Every other read falls back to normal React. User code does not change.

This is the implementation of [SPEC.md](SPEC.md) (draft v0.1): milestones **M0**, **M1**, **M4**, props from **M3**, and derived values, `useMemo` and narrow tracking from **M2**. See [RESEARCH.md](RESEARCH.md) for prior art.

## Status

| | |
|---|---|
| M0 signal runtime | Done, plus keyed selectors (`is`, `pick`) |
| M1 single-component compiler | Done, with the deviations listed below |
| M2 effects/memo/reducer/custom hooks | Derived values, `useMemo` and narrow tracking done; effect dependencies, `useReducer`, custom hooks not started |
| M3 props and context | Signal props done (per prop, checked at runtime across modules); context not started |
| M4 keyed lists | Done: `$For`, row components, props factories |
| M5 tooling | Not started |
| State-management libraries | Not started (on the roadmap): Redux, Zustand, Jotai and other stores re-render as usual today |

**Correctness.** 279 tests. The main gate is differential: 22 fixture apps are compiled five ways (plain, signals, React Compiler, signals + React Compiler, signals with handler batching), driven through the same interaction script, and the DOM must match plain React after every step, with and without StrictMode, and after server rendering and hydration. SSR output must match byte for byte. React Compiler must optimize the signal compiler's output exactly as it optimizes the original (§15), and must compile every row component the compiler creates. Further tests check that typing in the middle of a controlled input keeps the caret, that errors thrown by bound expressions reach error boundaries, and that bound DOM and React-rendered DOM commit in the same task. Attribute and style writes are checked against React DOM itself in over 11,000 parity cases.

**Performance** (React 19.3 three ways: plain React, React Compiler 1.0, and React Compiler with this compiler in front; production builds; Chromium headless; median of 5; JS from a main-thread trace). The plain React build is the same source with no compiler; the list suite wraps its rows in `memo` by hand, as a tuned React app would, so plain React and React Compiler render the same components:

| Suite | JS per update: React · RC · RC + signals | vs React | vs React Compiler | Component renders per update |
|---|---|---|---|---|
| Select a row (1,000 rows) | 0.72 · 0.64 · 0.13 ms | **5.5× less** | **4.9× less** | 3 → 0 |
| Large component, small dynamic parts | 0.60 · 0.28 · 0.17 ms | **3.6× less** | **1.7× less** | 1 → 0 |
| Drag a card among 300 | 0.45 · 0.52 · 0.27 ms | **1.7× less** | **1.9× less** | 1 → 0 |
| Type into a 200-field form | 0.34 · 0.36 · 0.23 ms | **1.4× less** | **1.5× less** | 1 → 0 |
| Update every 10th of 1,000 rows | 0.58 · 0.55 · 0.38 ms | **1.5× less** | **1.4× less** | 101 → 0 |
| Ticker table, 2,500 cells | 2.09 · 2.30 · 1.59 ms | **1.3× less** | **1.4× less** | 984 → 0 |
| Swap two of 1,000 rows | 2.97 · 2.92 · 2.93 ms | same | same | 1 → 0 |
| 1,000 balls, every ball every frame (position from a frame counter) | 1.97 · 2.15 · 2.02 ms | same | same | 1,001 → 0 |
| 1,000 balls, positions in an array in state | 2.16 · 2.20 · 2.43 ms | **1.1× more** | **1.1× more** | 1,001 → 0 |
| Update rows, parent not compiled | 0.56 · 0.53 · 0.81 ms | **1.4× more** | **1.5× more** | 101 → 101 |
| Replace all 1,000 rows | 4.77 · 4.96 · 7.39 ms | **1.5× more** | **1.5× more** | 1,001 → 1,000 |

Against plain React, the same pattern holds: up to 5.5× less JS (selecting a row) and 3.6× on the dashboard, where React Compiler alone already halves plain React's time; creating rows and rows under an uncompiled parent cost about 1.4–1.5× more. With the CPU slowed 4× (closer to a mid-range phone), against React Compiler: 8.0× less JS selecting a row, 2.2× on the dashboard, 2.4× on drag, 1.9× on the form, 1.3× on the ticker, 1.2× updating rows, the same swapping, 1.6× more under an uncompiled parent and 1.4× more replacing all rows; the balls: the same from a frame counter, 1.2× more from an array in state. The DOM after every run was identical in all three builds. Results live in `bench/results/`. The two balls rows were measured on 22 December, after folding (decision 15), which changes no other suite's output; the rest on 21 December on an idle machine. Three more full runs on 23 December (`bench/results/runs/`) could not get an idle machine (load average 3 to 40), so they corroborate rather than replace these numbers. Against React Compiler, the median of all four full runs: selecting a row 5.5× less (runs from 4.5× to 6.2×), drag 1.9×, the dashboard 1.7×, the ticker 1.5×, editing rows 1.5×, the form 2.2× (1.6× to 2.5×), replacing all rows 1.6× more, rows under an uncompiled parent 1.4× more. Swapping rows, which costs the same by construction, read 1.5× in our favour in two contended runs: on a busy machine, ratios can tilt either way by that much.

Where it wins: updates that touch little of what is on screen (a selection, a few edited items, a clock in a big component, one field of a big form), because React Compiler still runs components and compares props for them. Where it loses: creating rows, which pay for React's elements and for their bindings, and compiled children re-rendered by an uncompiled parent, which re-check their bindings. Moving rows costs the same. In the list and ticker suites layout dominates the frame, so total main-thread time barely moves. Runtime size is 10.0 KB gzipped (spec target: 6 KB; the attribute tables copied from React DOM are most of it).

**Website:** [geekyants.github.io/react-signal-compiler](https://geekyants.github.io/react-signal-compiler/): what it is, live side-by-side demos, the benchmarks, setup and limits. The [playground](https://geekyants.github.io/react-signal-compiler/playground/) runs twelve examples compiled both ways with re-render counts and an in-browser timing test (which also times a hidden plain React build, with no compiler), shows what the compiler decided and emitted for each, and compiles your own component. The balls test runs one build at a time and finds how many balls each moves at full frame rate. It is a Next.js app in `website/`, exported as static HTML by `.github/workflows/pages.yml` on every push to `main`.

## What it cannot do

By design, because React stays in charge of the tree:

- **Skip React for structure.** Adding, removing or moving elements goes through React's reconciliation. `$For` spares the parent's render; React still moves the rows (swap: same cost in every build).
- **Create UI more cheaply than React Compiler.** A new bound element pays for React's element and fiber and for its bindings and subscriptions (replace 1,000 rows: more JS than React Compiler).
- **Gain when everything changes every frame.** With 1,000 balls all moving every frame there is little to skip: both builds format and write every transform, restyle and paint every ball, and React's re-render of a tiny component costs about what a binding does. Position from a frame counter: the same JS as React Compiler in the benchmark (less in the playground's narrower timed test, which counts only the update), and within a few percent of the same number of balls at full frame rate. Positions in an array held in state: more JS, because the keyed list updates every row.
- **Time-slice bound updates.** A binding writes in one step; `startTransition`, `useDeferredValue` and Suspense cannot hold it back. Routing through React (§11.1) would restore that and remove the benefit.
- **Bind form values.** `value`, `checked` and `selected` stay React's; they can only be tracked narrowly.
- **Give delayed callbacks the old value** (D1), or keep callback identity changing with state (D2).
- **Speed up code it cannot see.** Uncompiled components get plain values; components that spread or pass on their props object never accept signals.
- **Reach React Native or Server Components.** Bindings write DOM nodes; Fabric has no public prop-set API and Server Components have no state.

Not possible without React's help: making react-dom's `flushSync` flush bindings, and showing binding work in the Profiler.

Not built yet: context, effect dependencies, `useReducer`, external stores (Redux, Zustand, Jotai: their hooks re-render as usual, and `useState` in the same component is still compiled; the `stores` fixture checks this), cross-module custom hooks, more list shapes (conditional callbacks, destructured items, lists stored in a variable, lists passed as children), shadow verification, the ESLint rules.

## Layout

```
packages/
  core/       @react-signal-compiler/core      signals: committed/pending values, batching, computeds, ordered effects, keyed selectors
  dom/        @react-signal-compiler/dom       setProp/setStyle copied from React DOM 19, and the bindable-prop allowlist
  react/      @react-signal-compiler/react     useSignalState, useBind, useComputed, useTracked, $For, prop helpers, flush scheduling
  compiler/   @react-signal-compiler/compiler  the Babel plugin
  vite/       @react-signal-compiler/vite      Vite plugin running the compiler (and React Compiler)
tests/        differential, hydration, SSR, interop, scheduling, controlled-input and error-boundary tests, 21 fixture apps
bench/        browser benchmark: 10 suites, 3 builds, Playwright + Chrome tracing; bench/profile.ts for CPU profiles
website/      the website: Next.js, static export; landing page and playground, examples compiled both ways at build time
examples/     a standalone Vite app using @react-signal-compiler/vite
```

## Running

```sh
pnpm install
pnpm test                                             # all tests
node --experimental-strip-types bench/run.ts          # build and benchmark (add --throttle 4, --suite list-select, --rounds 3)
node --experimental-strip-types bench/profile.ts list-replace   # top functions by self time (BENCH_MINIFY=0 for names)
pnpm --filter website dev                             # the website, locally
BASE_PATH=/react-signal-compiler pnpm --filter website build   # static export into website/out
node website/scripts/check.mjs --shots                # drive the export in Chromium: demos, every example, editor, phone
node website/scripts/timings.mjs                      # every example's timed test, 3 loads each, into website/data/timings.json
node website/scripts/bench-image.mjs                  # the benchmark card as website/public/benchmark.png, for sharing
node --experimental-strip-types tests/helpers/show.ts list      # print a fixture's compiled output
pnpm --dir examples/ops-console dev                   # the example app
```

The benchmark needs Chromium for Playwright: `npx playwright-core install chromium`.

## Using it

Research prototype, not production-ready; React DOM only. With Vite:

```sh
npm install @react-signal-compiler/react
npm install -D @react-signal-compiler/vite
```

```js
// vite.config.js (instead of @vitejs/plugin-react; no Fast Refresh yet)
import signals from '@react-signal-compiler/vite';
export default { plugins: [signals()] };
```

or in a Babel config, before React Compiler (`npm install -D @react-signal-compiler/compiler babel-plugin-react-compiler`):

```js
plugins: [['@react-signal-compiler/compiler', { report: 'summary' }], ['babel-plugin-react-compiler', { target: '19' }]]
```

| Package | |
|---|---|
| `@react-signal-compiler/vite` | Vite plugin: the signal compiler, then React Compiler |
| `@react-signal-compiler/compiler` | The Babel plugin |
| `@react-signal-compiler/react` | Runtime the compiled code imports (a dependency of your app) |
| `@react-signal-compiler/core`, `/dom` | Signals and React DOM's write rules, used by the others |

Releasing: `pnpm build:packages`, then `pnpm -r --filter "./packages/*" publish`. Inside this repository the packages point at their TypeScript source; `publishConfig` switches the published `exports` to `dist`.

Escape hatches: `'use no signals'` (file or function), `/* @signals-skip */` (function), `/* @signals-track */` (one state variable), `SIGNALS_DISABLE=1` (everything).

## What happens to a read

A source (a `useState` value, a const or `useMemo` derived from sources, or a prop) is fine-grained in a component only if **every** read of it is served without re-rendering that component. Otherwise it stays plain React there (per source, per component).

| Read | Emitted |
|---|---|
| Only child of a host element, `<td>{price.toFixed(2)}</td>` | `#text` binding, written with React DOM's `setTextContent` |
| Text among static text and host elements, `<p>{x}, {y}</p>` | React's own text nodes updated by position |
| Text hole elsewhere (a render prop, next to a component) | `$Text` leaf component (spec §8.2) |
| Host attribute, `className={…}` | binding + committed value in the vdom (§8.1) |
| `style={{ width: w }}` property | one binding per property (§8.3) |
| Event handler, or a function only used by handlers | committed value at call time (§6.3) |
| `const total = a * b`, `useMemo(() => a * b, [a, b])` | `useComputed` (R5, R8) |
| A cheap const read once, by a binding: `const x = (b.x + frame) % 100` | folded: the expression goes into the binding, no computed |
| Prop to a compiled component that accepts it, `<Meter value={load} />` | the signal (or a computed of the expression) is passed |
| Prop to any other component | the value, tracked: the parent re-renders when it changes |
| `{items.map(i => <Row key={i.id} … />)}` in a host element | `$For`; the callback becomes a row component (or a props factory) |
| In a row: `item.id === selected`, `values[item]` | keyed selector `is(selected, …)` / keyed projection `pick(values, …)` |
| A pure expression React needs: `{n > 5 ? <A/> : <B/>}`, `<input value={values[id]} />` | narrow tracking: a computed read through `useSyncExternalStore`, re-rendering only when its value changes |
| A bare value choosing elements, an effect dependency, a hook argument, a key, a spread | deopt: stays `useState` |

A compiled component lists the props it accepts as signals (`markSignalAware(Row, ['item', 'selected'])`): the ones it binds, passes on or reads in handlers, and only where accepting costs a parent that passes plain values nothing extra (no narrow tracking, no `$Text`).

## Decisions and deviations from the spec

1. **Render-tracked state stays `useState`.** Leaving it as `useState` is exactly React, keeps transitions concurrent, and costs nothing.
2. **Text binds directly, not only through `$Text`.** A `$Text` leaf is still a React render per update and benchmarked slower than React Compiler on the ticker. When a text value would need a node to appear or disappear, or becomes an element, the binding hands off to React.
3. **Every vdom value of a bound element goes through `bound(epoch, value)`.** The epoch changes on every direct write, so when an element is re-created (a key change remounts it) React Compiler recomputes the value instead of reusing a cached, stale peek. Found by a fixture.
4. **One `useBind` per component**, whatever the number of bound elements; it returns the epoch and the refs to destructure, because React Compiler treats indexing into a value used as a ref as reading a ref during render.
5. **Handler batching is opt-in (`batchHandlers: true`).** React Compiler stops compiling components whose wrapped handlers touch refs.
6. **Flush timing follows React.** During discrete events the flush is requested as a sync update of a tiny component in a hidden React root, so React renders what it causes before it restores controlled inputs (a microtask flush moved the caret to the end of a field being edited). Outside events, flushes go through React's `scheduler` at the matching priority.
7. **Renders see the whole event.** The first compiled hook to run in a render commits pending signal updates (effects still run in the flush), so a render caused by the same click as a signal update sees it, as with React state. Without it, a render could see new React state next to an old signal value and throw where React never would (a fixture did).
8. **Errors in bindings re-render instead of throwing.** A bound expression that throws re-renders its component: if the element is still there, the vdom expression throws during render and the nearest error boundary catches it; if React removes the element in the same update, nothing happens.
9. **Tracked values defer their errors.** Hoisted computeds are evaluated where the hooks go, possibly before a guard (`{user && <Card name={user.name} />}`); an error becomes a marker that `unwrapTracked()` throws only where the expression was.
10. **Per-prop acceptance, checked at runtime.** The spec's `$$signalAware` is per component; here a component lists props, and a parent in another module calls `acceptsSignal(Child, 'prop')`.
11. **Narrow tracking.** Not in the spec: a render-path read inside a pure expression re-renders only when the expression changes. It replaces most R5/R11 deopts.
12. **Keyed selectors.** Not in the spec: `$For` alone made selecting a row slower than React Compiler (1,000 per-row comparisons re-ran); `is()` and `pick()` notify only the keys whose answer changed.
13. **Rows are components, or props factories.** A map callback is lifted next to its component with what it closes over as props. When it only returns a compiled component, it becomes a props factory and `$For` renders that component directly: one component per row, as in React.
14. **Bindings skip unchanged values**, like React skips unchanged props. Hooks go before the statement holding their element and never after the first statement that can return. Never-read state is left alone.
15. **Single-use derived values are folded.** A derived const read once, by a DOM binding, whose expression has no calls but `Math.*` and `toFixed` (no `useMemo`), gets no computed: its expression is written into the binding and into the element's render value, and the const is removed. One reactive node instead of two per value. It brought the balls test (1,000 elements, every one changing every frame) from 1.2× more JS than React Compiler to the same.

## Known gaps and behavioural differences

D1–D4 from the spec apply (async callbacks read the latest value; callbacks passed to components keep their identity; fewer renders, including rows skipped by `memo`; transitions are not routed: §11.1 is not built). Also: react-dom's `flushSync` does not flush bindings; values tracked through `useSyncExternalStore` always render synchronously; a compiled child under an uncompiled parent costs more JS when it re-renders; duplicate keyed elements rendered through a bound hole are not deduplicated; a discarded concurrent render can leave its closures in bindings until the next commit; flush timing relies on React's `scheduler` and on how React orders sync work across roots. The site lists these with workarounds.

## Next steps

- Context (§9.2), so theme and selection stores reach compiled leaves without re-rendering providers.
- State-management libraries: let a value selected from a store (Redux `useSelector`, Zustand and Jotai hooks, other `useSyncExternalStore` stores) feed bindings the way a signal does, so a store update writes the DOM without re-rendering. These stores already notify subscribers, so the likely shape is an adapter per library that the compiler recognizes, falling back to normal rendering for anything it cannot prove. The `stores` fixture is the starting point.
- Effect dependencies (§8.6), `useReducer`, custom hooks across modules.
- Cheaper creation: one effect per component instead of one per binding, lazier subscriptions.
- A real application compiled whole, to see whether its screens are update-heavy or mount-heavy.
- Transition routing (§11.1), shadow verification (§13.1), the ESLint rules.
