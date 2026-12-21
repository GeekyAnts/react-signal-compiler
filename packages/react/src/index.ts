/**
 * @react-signal-compiler/react: the hooks and components compiled code calls (SPEC §8).
 *
 * Compiled components keep React in charge of the tree. These helpers only
 * write DOM properties whose vdom value the compiled code keeps equal to the
 * committed signal value, so React and the bindings never disagree (§8.1).
 */
import {
  createElement,
  memo,
  useDebugValue,
  useLayoutEffect,
  useReducer,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type FunctionComponent,
  type Key,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefCallback,
} from 'react';
import {
  batch,
  commitPending,
  computed,
  createEffectHandle,
  createSignal,
  effect,
  getVersion,
  isSignal,
  Priority,
  setFlushScheduler,
  untracked,
  type ReadonlySignal,
  type Signal,
  type Updater,
} from '@react-signal-compiler/core';
import { setProp, setStyle } from '@react-signal-compiler/dom';
import { createRoot } from 'react-dom/client';
import {
  unstable_scheduleCallback as scheduleCallback,
  unstable_NormalPriority as NormalPriority,
  unstable_UserBlockingPriority as UserBlockingPriority,
} from 'scheduler';

export { batch, computed, createSignal, effect, flushSync, is, isSignal, pick, untracked } from '@react-signal-compiler/core';
export type { ReadonlySignal, Signal, Updater } from '@react-signal-compiler/core';
export { setProp, setStyle, isBindableProp } from '@react-signal-compiler/dom';

// ---------------------------------------------------------------------------
// Flush timing (§6.4)

// React's event priorities (getEventPriority in react-dom).
const DISCRETE_EVENTS = new Set(
  ('cancel click close contextmenu copy cut auxclick dblclick dragend dragstart drop focusin focusout ' +
    'input invalid keydown keypress keyup mousedown mouseup paste pause play pointercancel pointerdown ' +
    'pointerup ratechange reset resize seeked submit toggle touchcancel touchend touchstart volumechange ' +
    'change selectionchange textInput compositionstart compositionend compositionupdate beforeblur ' +
    'afterblur beforeinput blur fullscreenchange focus hashchange popstate select selectstart').split(' '),
);
const CONTINUOUS_EVENTS = new Set(
  ('drag dragenter dragexit dragleave dragover mousemove mouseout mouseover pointermove pointerout ' +
    'pointerover scroll touchmove wheel mouseenter mouseleave pointerenter pointerleave').split(' '),
);

/**
 * During a discrete event, the flush is requested as a sync React update of
 * a tiny component in a hidden root, and runs in its layout effect. React
 * performs that update together with its own sync work, which it finishes
 * before it restores controlled inputs at the end of the event; the renders
 * the flush causes (useSyncExternalStore readers) join the same pass. A flush
 * in a microtask would come after the restore: the input would be written
 * twice and the browser would move the caret to the end.
 */
let hostRequest: (() => void) | null = null;
let hostQueue: (() => void)[] = [];

function SignalFlush(): null {
  const [, bump] = useReducer(increment, 0);
  hostRequest = bump;
  useLayoutEffect(() => {
    const queue = hostQueue;
    hostQueue = [];
    for (const flush of queue) flush();
  });
  return null;
}

let hostMounted = false;
function mountFlushHost(): void {
  if (hostMounted || typeof document === 'undefined') return;
  hostMounted = true;
  createRoot(document.createElement('div')).render(createElement(SignalFlush));
}
// Mount ahead of the first event (rendering is asynchronous).
if (typeof document !== 'undefined') queueMicrotask(mountFlushHost);

function flushWithReact(flush: () => void): boolean {
  if (hostRequest === null) {
    mountFlushHost();
    return false;
  }
  hostQueue.push(flush);
  hostRequest();
  return true;
}

/**
 * Flush signal updates when React would commit the same update: with
 * React's sync work during a discrete event (its sync lane), otherwise as a
 * Scheduler task at the matching priority, where React renders continuous
 * and default updates. Bound DOM and React-rendered DOM then land in the same
 * frame instead of the bindings painting a frame early.
 */
setFlushScheduler((flush) => {
  const event = typeof window !== 'undefined' ? (window as { event?: Event }).event : undefined;
  if (event && DISCRETE_EVENTS.has(event.type)) {
    if (!flushWithReact(flush)) queueMicrotask(flush);
  } else if ((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT) {
    queueMicrotask(flush);
  } else {
    scheduleCallback(event && CONTINUOUS_EVENTS.has(event.type) ? UserBlockingPriority : NormalPriority, flush);
  }
});

// ---------------------------------------------------------------------------
// State (§8.5)

/**
 * `useState` whose value lives in a signal. Changing it does not re-render the
 * component by itself; bindings, `$Text` leaves and `useTracked` readers react.
 */
export function useSignalState<T>(
  initial: T | (() => T),
): [Signal<T>, (next: Updater<T>) => void] {
  commitPending();
  const [signal] = useState(() =>
    createSignal(typeof initial === 'function' ? (initial as () => T)() : initial),
  );
  useDebugValue(signal.peek());
  return [signal, signal.set];
}

/**
 * What a component rendered from a signal, and the subscription that wakes it.
 *
 * React's useSyncExternalStore records the rendered snapshot in a passive
 * effect. A computed whose closure changed tells its observers in a layout
 * effect, before that, so React would compare against the previous snapshot
 * and render again for nothing. The tracker remembers what this component
 * rendered and only calls React when the value really differs from it.
 */
class Tracker {
  source: ReadonlySignal<unknown> | null = null;
  enabled = false;
  value: unknown = undefined;
  rendered: unknown = undefined;
  subscribe: (listener: () => void) => () => void = noopSubscribe;
  getSnapshot: () => unknown = () => this.value;
  /** The last error read, and the marker standing for it (stable, as useSyncExternalStore requires). */
  private error: unknown = undefined;
  private marker: TrackedError | null = null;

  /**
   * A tracked value is computed where the hook is, but used where the source
   * used it, possibly inside a condition (`{user && <Card name={user.name} />}`).
   * An error is kept as a marker and thrown by unwrapTracked() at the place
   * of use, only if that place is reached.
   */
  private read(source: ReadonlySignal<unknown>): unknown {
    try {
      return source.peek();
    } catch (error) {
      if (this.marker === null || this.error !== error) {
        this.error = error;
        this.marker = new TrackedError(error);
      }
      return this.marker;
    }
  }

  /** Called during render. Idempotent. */
  update(source: ReadonlySignal<unknown> | null, enabled: boolean, value: unknown): void {
    this.value = value;
    if (source === this.source && enabled === this.enabled) return;
    this.source = source;
    this.enabled = enabled;
    if (source === null) {
      this.subscribe = noopSubscribe;
      this.getSnapshot = () => this.value;
      return;
    }
    if (!enabled) {
      // Not read (the signal itself is passed on): neither evaluate nor subscribe.
      this.subscribe = noopSubscribe;
      this.getSnapshot = getUndefined;
      return;
    }
    this.getSnapshot = () => this.read(source);
    this.subscribe = (listener) =>
      effect(
        () => {
          let now: unknown;
          try {
            now = source.get();
          } catch {
            now = this.read(source);
          }
          if (!Object.is(now, this.rendered)) untracked(listener);
        },
        { priority: Priority.Notify },
      );
  }
}

class TrackedError {
  error: unknown;
  constructor(error: unknown) {
    this.error = error;
  }
}

function getUndefined(): undefined {
  return undefined;
}

/** The value of useTracked() or useTrackedComputed() at its place of use: throws what computing it threw. */
export function unwrapTracked<T>(value: T): T {
  if (value instanceof TrackedError) throw value.error;
  return value;
}

function newTracker(): Tracker {
  return new Tracker();
}

/**
 * Read a signal as a plain value and re-render when it changes (§8.9). A
 * plain value passes through, so compiled code can call this on a prop that
 * may or may not be a signal.
 */
export function useTracked<T>(value: T | ReadonlySignal<T>, enabled = true): T {
  commitPending();
  const [tracker] = useState(newTracker);
  const signal = isSignal(value) ? (value as ReadonlySignal<unknown>) : null;
  tracker.update(signal, enabled, value);
  const rendered = useSyncExternalStore(tracker.subscribe, tracker.getSnapshot, tracker.getSnapshot);
  tracker.rendered = rendered;
  return rendered as T;
}

function noopSubscribe(): () => void {
  return noop;
}

function noop(): void {}

// ---------------------------------------------------------------------------
// Computeds (§8.4)

type InvalidatableComputed<T> = ReturnType<typeof computed<T>>;

interface ComputedInstance<T> {
  fn: () => T;
  computed: InvalidatableComputed<T>;
  changed: boolean;
}

/**
 * A computed created once per component instance. It always runs the latest
 * closure: when a re-render passes a new function (new props were captured),
 * the computed recomputes on its next read, and its subscribers are told in a
 * layout effect, before paint.
 */
export function useComputed<T>(fn: () => T): ReadonlySignal<T> {
  commitPending();
  const [inst] = useState<ComputedInstance<T>>(() => {
    const self = { fn, changed: false } as ComputedInstance<T>;
    self.computed = computed(() => self.fn());
    return self;
  });
  if (inst.fn !== fn) {
    inst.fn = fn;
    inst.computed._invalidate();
    inst.changed = true;
  }
  useLayoutEffect(() => {
    if (inst.changed) {
      inst.changed = false;
      inst.computed._notifyChanged();
    }
  });
  return inst.computed;
}

// ---------------------------------------------------------------------------
// Text leaves (§8.2)

/**
 * Renders a signal's value as a bare text child. No wrapper element, so the
 * DOM is identical to `{value}`. Only this leaf re-renders on change.
 */
export const $Text = memo(function $Text({ s }: { s: ReadonlySignal<unknown> }) {
  return useTracked(s) as ReactNode;
}) as FunctionComponent<{ s: ReadonlySignal<unknown> }>;
($Text as { displayName?: string }).displayName = '$Text';

// ---------------------------------------------------------------------------
// Host bindings (§8.1, §8.3)

/**
 * A prop name (`className`), a style property (`style:width`) or the
 * element's only text child (`#text`) to a value thunk.
 */
export type Bindings = { readonly [key: string]: unknown };

const UNSET: unique symbol = Symbol('unset');
const FAILED: unique symbol = Symbol('failed');

/**
 * The children of an element whose text children are bound one by one:
 * 's' a static text child, 'e' a static host element, a number the index of a
 * bound hole (its thunk is `#<n>` in the bindings).
 */
export type TextLayout = readonly ('s' | 'e' | number)[];

/** Does a value, as one of several children, render a DOM text node? (React's reconcileChildrenArray) */
function rendersTextNode(v: unknown): boolean {
  return (typeof v === 'string' && v !== '') || typeof v === 'number' || typeof v === 'bigint';
}

/** How React would render a value as an element's only child. */
type TextKind = 'text' | 'empty' | 'react';
function textKind(v: unknown): TextKind {
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint') return 'text';
  if (v == null || typeof v === 'boolean') return 'empty';
  return 'react'; // elements, arrays, other objects: React must reconcile children
}

/** Update the text nodes of changed holes. Comment nodes (hydration separators) are skipped. */
function writeTextNodes(el: Element, layout: TextLayout, holes: number[], values: unknown[], prev: unknown[]): void {
  let node = el.firstChild;
  let h = 0;
  for (const part of layout) {
    while (node && node.nodeType === 8) node = node.nextSibling;
    if (typeof part === 'number') {
      const value = values[h];
      if (rendersTextNode(value)) {
        if (!Object.is(value, prev[h]) && node) node.nodeValue = '' + value;
        node = node ? node.nextSibling : null;
      }
      h++;
    } else {
      node = node ? node.nextSibling : null;
    }
  }
  void holes;
}

/** React DOM's setTextContent. */
function setTextContent(el: Element, text: string): void {
  if (text) {
    const first = el.firstChild;
    if (first && first === el.lastChild && first.nodeType === 3) {
      first.nodeValue = text;
      return;
    }
  }
  el.textContent = text;
}

interface Handle {
  rerun(): void;
  dispose(): void;
  /** For #text: re-sync with what React just committed. */
  sync?: () => void;
}

/**
 * The bindings of one component: every bound element's instance, and what
 * they share. One per component, so a component costs one hook and one layout
 * effect however many elements it binds.
 */
class BindingHost {
  insts: BindingInstance[] = [];
  /** The refs handed to the elements. */
  refs: RefCallback<Element>[] = [];
  /** Re-render the component: React takes over a text child. */
  forceRender: () => void = noop;
  /**
   * Changes whenever the DOM may hold something newer than what the
   * component's bound vdom values were computed from: on every direct write,
   * on a hand-off to React, and when a signal changed while an element was
   * not attached. Compiled code passes every vdom value of a bound element
   * through bound(epoch, …), so React Compiler recomputes them (instead of
   * reusing a cached peek) when an element is re-created, e.g. remounted by a
   * key change.
   */
  epoch = 0;
  /** getVersion() at the last render. */
  seenVersion = -1;
}

class BindingInstance {
  bindings: Bindings;
  host: BindingHost;
  userRef: Ref<Element> | undefined = undefined;
  private merged: { user: Ref<Element> | undefined; ref: RefCallback<Element> } | null = null;
  /** Bindings the attached effects last ran with. */
  ranWith: Bindings;
  /** getVersion() during the render that produced `bindings`. */
  renderVersion: number;
  elements = new Map<Element, Handle[]>();
  ref: RefCallback<Element>;
  needsSync = false;

  /** For several bound text children: how the element's children are laid out. */
  layout: TextLayout | null = null;

  constructor(bindings: Bindings, host: BindingHost) {
    this.bindings = bindings;
    this.host = host;
    this.ranWith = bindings;
    this.renderVersion = getVersion();
    this.ref = (el: Element | null) => {
      if (el === null) return; // React 19 calls the cleanup we return instead
      this.attach(el);
      return () => this.detach(el);
    };
  }

  /**
   * Run a binding's expression. If it throws, the binding does not: the
   * element may be about to disappear in the same update (its guard is React
   * state that has not rendered yet), so the component is re-rendered instead.
   * If the element is still there, the vdom expression throws during that
   * render, where error boundaries see it, as in React.
   */
  evaluate(thunk: () => unknown): unknown {
    try {
      return thunk();
    } catch {
      this.host.forceRender();
      return FAILED;
    }
  }

  attach(el: Element): void {
    this.detach(el);
    // If nothing committed since render, the DOM React just wrote already
    // holds every value: track dependencies without writing.
    const fresh = getVersion() === this.renderVersion;
    const handles: Handle[] = [];
    for (const key in this.bindings) {
      // `$ref`/`$layout` are not bindings; `#0`, `#1`… are handled by attachTextNodes.
      const c = key.charCodeAt(0);
      if (c === 36 /* $ */ || (c === 35 /* # */ && key !== '#text')) continue;
      if (key === '#text') {
        handles.push(this.attachText(el, fresh));
        continue;
      }
      const style = key.startsWith('style:') ? key.slice(6) : null;
      let last: unknown = UNSET;
      let first = true;
      handles.push(
        createEffectHandle(
          () => {
            const value = this.evaluate(this.bindings[key] as () => unknown);
            if (value === FAILED) return;
            if (first) {
              first = false;
              if (fresh) {
                last = value;
                return;
              }
            }
            // React skips unchanged props; so do we.
            if (!Object.is(value, last)) {
              last = value;
              if (style !== null) setStyle(el as HTMLElement, style, value);
              else setProp(el, key, value);
              this.host.epoch++;
            }
          },
          { priority: Priority.Bind },
        ),
      );
    }
    if (this.layout) handles.push(this.attachTextNodes(el, fresh, this.layout));
    this.elements.set(el, handles);
    this.ranWith = this.bindings;
  }

  /**
   * Several text children, some bound. React renders each text child as its
   * own text node; while no node appears or disappears we update nodeValue in
   * place (what React's commitTextUpdate does). Any change in which children
   * render a node, or a value React must reconcile, goes to React via the epoch.
   */
  attachTextNodes(el: Element, fresh: boolean, layout: TextLayout): Handle {
    const holes = layout.filter((x): x is number => typeof x === 'number');
    let last: unknown[] | null = null;
    let mode: 'dom' | 'react' = 'dom';
    let syncing = true;
    const read = () => {
      const values = holes.map((h) => this.evaluate(this.bindings['#' + h] as () => unknown));
      return values.includes(FAILED) ? null : values;
    };
    const allText = (values: unknown[]) => values.every((v) => textKind(v) !== 'react');
    const handle = createEffectHandle(
      () => {
        const values = read();
        if (values === null) return;
        if (syncing || last === null) {
          syncing = false;
          last = values;
          mode = allText(values) ? 'dom' : 'react';
          return;
        }
        const prev = last;
        let changed = false;
        let samePresence = mode === 'dom';
        for (let i = 0; i < values.length; i++) {
          if (Object.is(values[i], prev[i])) continue;
          changed = true;
          if (textKind(values[i]) === 'react' || rendersTextNode(values[i]) !== rendersTextNode(prev[i])) samePresence = false;
        }
        if (!changed) return;
        last = values;
        if (samePresence) {
          writeTextNodes(el, layout, holes, values, prev);
          this.host.epoch++;
          return;
        }
        mode = 'react';
        this.needsSync = true;
        this.host.forceRender();
      },
      { priority: Priority.Bind },
    );
    if (!fresh) {
      this.needsSync = true;
      this.host.forceRender();
    }
    return {
      ...handle,
      sync: () => {
        syncing = true;
        handle.rerun();
      },
    };
  }

  /**
   * The element's only child is a bound value. While it renders as text or
   * nothing, write it the way React DOM would (setTextContent). When it needs
   * real children (an element, an array), clear the text and re-render the
   * component: the compiled child expression depends on the epoch, so even a
   * React Compiler cached element is rebuilt and React reconciles it.
   */
  attachText(el: Element, fresh: boolean): Handle {
    let last: unknown = UNSET;
    let mode: 'dom' | 'react' = 'dom';
    let syncing = true;
    const handle = createEffectHandle(
      () => {
        const value = this.evaluate(this.bindings['#text'] as () => unknown);
        if (value === FAILED) return;
        if (syncing) {
          // React just rendered this value; the DOM already shows it.
          syncing = false;
          last = value;
          mode = textKind(value) === 'react' ? 'react' : 'dom';
          return;
        }
        if (Object.is(value, last)) return;
        last = value;
        const kind = textKind(value);
        if (mode === 'dom' && kind !== 'react') {
          setTextContent(el, kind === 'text' ? '' + value : '');
          this.host.epoch++;
          return;
        }
        if (mode === 'dom') el.textContent = '';
        mode = 'react';
        this.needsSync = true;
        this.host.forceRender();
      },
      { priority: Priority.Bind },
    );
    if (!fresh) {
      // A flush landed between render and commit: let React render the
      // current value, then sync.
      this.needsSync = true;
      this.host.forceRender();
    }
    return {
      ...handle,
      sync: () => {
        syncing = true;
        handle.rerun();
      },
    };
  }

  detach(el: Element): void {
    const handles = this.elements.get(el);
    if (!handles) return;
    this.elements.delete(el);
    for (const h of handles) h.dispose();
  }

  /** The ref to put on the element: ours, merged with the user's if any. Stable per user ref. */
  refFor(userRef: Ref<Element> | undefined): RefCallback<Element> {
    if (userRef == null) return this.ref;
    if (this.merged && this.merged.user === userRef) return this.merged.ref;
    const ref = mergeRefs(this.ref, userRef);
    this.merged = { user: userRef, ref };
    return ref;
  }

  /** After a commit: if the render captured new closures, re-run to re-track. */
  committed(): void {
    const closuresChanged = this.ranWith !== this.bindings;
    if (!closuresChanged && !this.needsSync) return;
    this.ranWith = this.bindings;
    const fresh = getVersion() === this.renderVersion;
    const syncText = this.needsSync && fresh;
    this.needsSync = false;
    batch(() => {
      for (const handles of this.elements.values()) {
        for (const h of handles) {
          if (h.sync && (syncText || (closuresChanged && fresh))) h.sync();
          else if (closuresChanged) h.rerun();
        }
      }
    });
  }
}

/**
 * Bind host props, style properties and text children to signal
 * expressions, for every bound element of a component at once. Each group is
 * one element: a prop name (`className`), a style property (`style:width`),
 * the only text child (`#text`) or the n-th text hole (`#n`) to a value thunk,
 * plus `$ref` (the element's own ref) and `$layout` (its children, when text
 * holes are bound by position). Returns the epoch, then each element's ref
 * (stable while the element's own ref is), to be destructured: React Compiler
 * treats indexing into a value used as a ref as reading a ref during render.
 *
 *     const [_e, _b] = useBind([{ className: () => (count$.get() > 5 ? 'hot' : '') }]);
 *     <button ref={_b} className={bound(_e, count$.peek() > 5 ? 'hot' : '')} />
 *
 * The user's ref goes through the hook, not through a call in JSX, because
 * React Compiler treats passing a ref to a plain function during render as a
 * possible ref read and stops optimizing the component.
 */
export function useBind(groups: Bindings[]): [number, ...RefCallback<any>[]] {
  commitPending();
  const [state, dispatch] = useReducer(bumpHost, null, newHostState);
  const host = state.host;
  if (host.forceRender === noop) {
    host.forceRender = () => {
      host.epoch++;
      dispatch();
    };
  }
  // The latest render's closures and version: read by a ref attaching in this
  // commit (before layout effects run) and by later signal-driven re-runs.
  const version = getVersion();
  let detached = false;
  let refsChanged = host.refs.length !== groups.length;
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    let inst = host.insts[i];
    if (inst === undefined) inst = host.insts[i] = new BindingInstance(group, host);
    inst.bindings = group;
    inst.renderVersion = version;
    const layout = group.$layout as TextLayout | undefined;
    if (layout) inst.layout = layout;
    if (inst.elements.size === 0) detached = true;
    const ref = inst.refFor(group.$ref as Ref<Element> | undefined);
    if (host.refs[i] !== ref) refsChanged = true;
  }
  if (detached && host.seenVersion !== -1 && host.seenVersion !== version) host.epoch++;
  host.seenVersion = version;
  if (refsChanged) host.refs = host.insts.map((inst, i) => inst.refFor(groups[i]!.$ref as Ref<Element> | undefined));
  useLayoutEffect(() => {
    for (const inst of host.insts) inst.committed();
  });
  return [host.epoch, ...host.refs];
}

interface HostState {
  host: BindingHost;
  n: number;
}

function newHostState(): HostState {
  return { host: new BindingHost(), n: 0 };
}

function bumpHost(state: HostState): HostState {
  return { host: state.host, n: state.n + 1 };
}

const increment = (x: number) => x + 1;

/** A vdom value of a bound element. `epoch` is only a dependency (see BindingInstance.epoch). */
export function bound<T>(epoch: number, value: T): T {
  void epoch;
  return value;
}

// ---------------------------------------------------------------------------
// Refs

const mergeCache = new WeakMap<Function, { user: unknown; merged: RefCallback<Element> }>();

function applyRef<T>(ref: Ref<T> | undefined, value: T): () => void {
  if (ref == null) return noop;
  if (typeof ref === 'function') {
    const cleanup = ref(value);
    return typeof cleanup === 'function' ? cleanup : () => (ref as (v: T | null) => void)(null);
  }
  (ref as { current: T | null }).current = value;
  return () => {
    (ref as { current: T | null }).current = null;
  };
}

/**
 * Combine a binding ref with the user's ref. Returns the same function while
 * the user ref is unchanged, so React does not detach and re-attach.
 */
export function mergeRefs<T extends Element>(bindRef: RefCallback<T>, userRef: Ref<T> | undefined): RefCallback<T> {
  if (userRef == null) return bindRef;
  const cached = mergeCache.get(bindRef);
  if (cached && cached.user === userRef) return cached.merged as RefCallback<T>;
  const merged: RefCallback<T> = (el) => {
    if (el === null) return;
    const undoBind = bindRef(el);
    const undoUser = applyRef(userRef, el);
    return () => {
      if (typeof undoBind === 'function') undoBind();
      undoUser();
    };
  };
  mergeCache.set(bindRef, { user: userRef, merged: merged as RefCallback<Element> });
  return merged;
}

// ---------------------------------------------------------------------------
// Handlers (§6.4, §8.8)

const handlerCache = new WeakMap<Function, Function>();

/**
 * Wrap an event handler so signal updates it makes are committed
 * synchronously when it returns, before React's own sync-lane flush.
 * The wrapper is cached per function, so a stable handler stays stable.
 */
export function batchedHandler<F extends (...args: any[]) => any>(fn: F): F;
export function batchedHandler<F>(fn: F): F;
export function batchedHandler(fn: unknown): unknown {
  if (typeof fn !== 'function') return fn;
  let wrapped = handlerCache.get(fn);
  if (!wrapped) {
    wrapped = function (this: unknown, ...args: unknown[]) {
      return batch(() => fn.apply(this, args));
    };
    handlerCache.set(fn, wrapped);
  }
  return wrapped;
}

// ---------------------------------------------------------------------------
// Signal props (§9.1)

const NO_PROPS: readonly string[] = [];

/**
 * Mark a compiled component. `props` lists the props it accepts as signals:
 * the ones it only reads in places it can bind (or track narrowly). A parent
 * passes a signal for those and a plain value for every other prop.
 */
export function markSignalAware<T>(component: T, props: readonly string[] = NO_PROPS): T {
  if (component && (typeof component === 'function' || typeof component === 'object')) {
    const c = component as { $$signalAware?: boolean; $$signalProps?: readonly string[] };
    c.$$signalAware = true;
    c.$$signalProps = props;
  }
  return component;
}

function signalPropsOf(type: unknown): readonly string[] | null {
  let t = type as any;
  for (let i = 0; i < 4 && t; i++) {
    if (t.$$signalAware === true) return t.$$signalProps ?? NO_PROPS;
    if (typeof t === 'object') t = t.type ?? t.render; // memo / forwardRef
    else break;
  }
  return null;
}

export function isSignalAware(type: unknown): boolean {
  return signalPropsOf(type) !== null;
}

/** Does this component type accept a signal for `prop`? Unwraps memo and forwardRef. */
export function acceptsSignal(type: unknown, prop: string): boolean {
  const props = signalPropsOf(type);
  return props !== null && props.includes(prop);
}

/** A prop's value, tracked: inside a binding or computed, a signal prop is subscribed to. */
export function readProp<T>(value: T | ReadonlySignal<T>): T {
  return isSignal(value) ? (value as ReadonlySignal<T>).get() : (value as T);
}

/** A prop's committed value, untracked (render and handlers). */
export function peekProp<T>(value: T | ReadonlySignal<T>): T {
  return isSignal(value) ? (value as ReadonlySignal<T>).peek() : (value as T);
}

/** A destructuring default, applied to a signal prop's value. */
export function orDefault<T, D>(value: T, fallback: D): Exclude<T, undefined> | D {
  return value === undefined ? fallback : (value as Exclude<T, undefined>);
}

class PropsTracker {
  signals: ReadonlySignal<unknown>[] = [];
  /** A computed of every signal's value: a stable snapshot until one changes. */
  all: ReadonlySignal<unknown[]> | null = null;

  /** Track whichever of `values` are signals. Idempotent, so safe during render. */
  sync(values: unknown[]): ReadonlySignal<unknown[]> | null {
    let n = 0;
    let same = true;
    for (const v of values) {
      if (isSignal(v)) {
        if (this.signals[n] !== v) same = false;
        n++;
      }
    }
    if (same && n === this.signals.length) return this.all;
    const signals = values.filter(isSignal) as ReadonlySignal<unknown>[];
    this.signals = signals;
    this.all = signals.length ? computed(() => signals.map((s) => s.get())) : null;
    return this.all;
  }
}

function newPropsTracker(): PropsTracker {
  return new PropsTracker();
}

/**
 * Props this component reads on the render path, any of which may be a
 * signal: returns their values and re-renders when a signal among them
 * changes. One subscription per component, whatever the number of props.
 */
export function useSignalProps(...values: unknown[]): unknown[] {
  const [props] = useState(newPropsTracker);
  useTracked(props.sync(values));
  return values.map(peekProp);
}

/** Read a computed during render and re-render only when its value changes. */
export function useTrackedComputed<T>(fn: () => T): T {
  return useTracked(useComputed(fn));
}

// ---------------------------------------------------------------------------
// Lists (§10)

/** A component the compiler made from a `.map` callback: memoized, and marked. */
export function rowComponent<P extends object>(fn: FunctionComponent<P>, signalProps: readonly string[]) {
  return markSignalAware(memo(fn), signalProps);
}

interface ForEntry<T> {
  key: Key;
  item: Signal<T>;
  index: Signal<number> | null;
  element: ReactElement | null;
}

export interface ForProps<T> {
  /** The array, as a signal (rows update in place) or a plain array (rows re-render like .map). */
  each: ReadonlySignal<readonly T[]> | readonly T[];
  getKey: (item: T, index: number) => Key;
  /** The row component. Receives `$item` (and `$index`) plus `props`. */
  row?: ComponentType<any>;
  /** Or: a component rendered directly, with props from `rowProps`. */
  component?: ComponentType<any>;
  rowProps?: (input: Record<string, unknown>) => Record<string, unknown>;
  props?: Record<string, unknown>;
  /** Pass each row its index as `$index`. */
  index?: boolean;
}

/** The element for one row. */
function rowElement(
  row: ComponentType<any> | undefined,
  component: ComponentType<any> | undefined,
  rowProps: ForProps<unknown>['rowProps'],
  bag: Record<string, unknown> | undefined,
  key: Key,
  item: unknown,
  index: unknown,
  withIndex: boolean,
): ReactElement {
  const input: Record<string, unknown> = { ...bag, $item: item };
  if (withIndex) input.$index = index;
  if (component && rowProps) return createElement(component, { ...rowProps(input), key });
  return createElement(row!, { ...input, key });
}

function shallowEqual(a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) if (!Object.prototype.hasOwnProperty.call(b, k) || !Object.is(a[k], b[k])) return false;
  return true;
}

class ForStore<T> {
  each: ReadonlySignal<readonly T[]> | null = null;
  /** The array `order` reflects. */
  list: readonly T[] | null = null;
  entries = new Map<unknown, ForEntry<T>>();
  order: ForEntry<T>[] = [];
  getKey: (item: T, index: number) => Key = () => '';
  withIndex = false;
  /** Bumped when rows are added, removed or reordered: React renders those. */
  version = 0;
  listeners = new Set<() => void>();
  row: ComponentType<any> | undefined = undefined;
  component: ComponentType<any> | undefined = undefined;
  rowProps: ForProps<T>['rowProps'] = undefined;
  bag: Record<string, unknown> | undefined = undefined;
  elements: ReactElement[] | null = null;
  elementsVersion = -1;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getVersion = () => this.version;

  /**
   * Diff `list` against the rows by key. Outside render, a kept row whose
   * item (or index) changed gets it through its signals, so only that row's
   * bindings run. Returns whether rows were added, removed or moved.
   */
  reconcile(list: readonly T[], inRender: boolean): boolean {
    const prev = this.order;
    const old = this.entries;
    const next = new Map<unknown, ForEntry<T>>();
    const order = new Array<ForEntry<T>>(list.length);
    let structural = list.length !== prev.length;
    for (let i = 0; i < list.length; i++) {
      const item = list[i] as T;
      const key = this.getKey(item, i);
      let id: unknown = key;
      if (next.has(id)) {
        // Duplicate key: React warns and keeps every child, so do we.
        let n = 1;
        while (next.has(`${String(key)}\u0000${n}`)) n++;
        id = `${String(key)}\u0000${n}`;
      }
      let e = old.get(id);
      if (e === undefined) {
        e = { key, item: createSignal(item), index: this.withIndex ? createSignal(i) : null, element: null };
        structural = true;
      } else {
        if (!inRender) {
          if (!Object.is(e.item.peek(), item)) e.item.set(item);
          if (e.index !== null && e.index.peek() !== i) e.index.set(i);
        }
        if (prev[i] !== e) structural = true;
      }
      next.set(id, e);
      order[i] = e;
    }
    this.entries = next;
    this.order = order;
    this.list = list;
    return structural;
  }

  /** Start over for a new `each` signal (first render, or the signal itself changed). */
  init(each: ReadonlySignal<readonly T[]>): void {
    this.each = each;
    this.entries = new Map();
    this.order = [];
    this.reconcile(each.peek(), true);
    this.version++;
  }

  update(list: readonly T[]): void {
    if (list === this.list) return;
    if (this.reconcile(list, false)) {
      this.version++;
      for (const l of [...this.listeners]) l();
    }
  }

  attach(): (() => void) | undefined {
    const each = this.each;
    if (each === null) return undefined;
    return effect(
      () => {
        this.update(each.get());
      },
      { priority: Priority.Bind },
    );
  }

  render(props: ForProps<T>): ReactElement[] {
    const { row, component, rowProps, props: bag } = props;
    if (this.row !== row || this.component !== component || this.rowProps !== rowProps || !shallowEqual(this.bag, bag)) {
      this.row = row;
      this.component = component;
      this.rowProps = rowProps;
      this.bag = bag;
      for (const e of this.order) e.element = null;
      for (const e of this.entries.values()) e.element = null;
      this.elements = null;
    }
    if (this.elements !== null && this.elementsVersion === this.version) return this.elements;
    const out = new Array<ReactElement>(this.order.length);
    for (let i = 0; i < out.length; i++) {
      const e = this.order[i]!;
      if (e.element === null) {
        e.element = rowElement(row, component, rowProps as ForProps<unknown>['rowProps'], bag, e.key, e.item, e.index, e.index !== null);
      }
      out[i] = e.element;
    }
    this.elements = out;
    this.elementsVersion = this.version;
    return out;
  }
}

function newForStore(): ForStore<any> {
  return new ForStore();
}

function ForImpl<T>(props: ForProps<T>): ReactNode {
  commitPending();
  const { each, getKey, row, component, rowProps, props: bag, index = false } = props;
  const [store] = useState(newForStore) as [ForStore<T>, unknown];
  useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
  store.getKey = getKey;
  store.withIndex = index;
  const signal = isSignal(each) ? (each as ReadonlySignal<readonly T[]>) : null;
  if (signal !== null && store.each !== signal) store.init(signal);
  useLayoutEffect(() => store.attach(), [store, signal]);
  if (signal !== null) return store.render(props);
  // A plain array: map it, as the source did. Rows are memoized.
  const list = each as readonly T[];
  const out = new Array<ReactElement>(list.length);
  for (let i = 0; i < list.length; i++) {
    const item = list[i] as T;
    out[i] = rowElement(row, component, rowProps as ForProps<unknown>['rowProps'], bag, getKey(item, i), item, i, index);
  }
  return out;
}

/**
 * A keyed list (SPEC §10). With a signal `each`, an item change reaches only
 * that row (through its `$item` signal) and $For does not render; adding,
 * removing or moving rows re-renders $For, which hands React the cached row
 * elements to reconcile. Structural changes go through useSyncExternalStore,
 * so React renders them synchronously right after the flush, before paint.
 */
export const $For = memo(ForImpl, (a, b) =>
  a.each === b.each &&
  a.getKey === b.getKey &&
  a.row === b.row &&
  a.component === b.component &&
  a.rowProps === b.rowProps &&
  a.index === b.index &&
  shallowEqual(a.props, b.props),
) as <T>(props: ForProps<T>) => ReactNode;
($For as { displayName?: string }).displayName = '$For';
