/**
 * @react-signal-compiler/core: signals with React-compatible snapshot semantics (SPEC §6).
 *
 * Every signal holds a committed value and a queue of pending updates.
 * `set()` only enqueues; reads always return the committed value until a
 * flush commits the queue. That is what makes
 * `count$.set(count$.peek() + 1)` twice increment by one, as in React.
 *
 * A flush runs in this order (§6.2):
 *   1. commit every pending signal (computeds become outdated, lazily)
 *   2. binding effects        (synchronous DOM writes)
 *   3. notify effects         (leaf subscribers, e.g. useSyncExternalStore)
 *   4. layout effects
 *   5. passive effects        (scheduled after paint)
 * If any of steps 2-4 write signals, the loop repeats until stable.
 *
 * No React dependency.
 */

export type Updater<T> = T | ((prev: T) => T);

export interface ReadonlySignal<T> {
  /** Tracked read of the committed value. */
  get(): T;
  /** Untracked read of the committed value. */
  peek(): T;
  /** Called after each flush in which the value changed. Bound, so it can be passed around. */
  subscribe(listener: () => void): () => void;
}

export interface Signal<T> extends ReadonlySignal<T> {
  /** Enqueue an update. Nothing is visible until the next flush. */
  set(next: Updater<T>): void;
}

export const Priority = {
  Bind: 0,
  Notify: 1,
  Layout: 2,
  Passive: 3,
} as const;
export type Priority = (typeof Priority)[keyof typeof Priority];

export interface EffectOptions {
  priority?: Priority;
}

// ---------------------------------------------------------------------------
// Dependency graph

interface Source {
  _version: number;
  _observers: Set<Observer>;
  /** Bring the value up to date. */
  _refresh(): void;
  _subscribeObserver(o: Observer): void;
  _unsubscribeObserver(o: Observer): void;
}

interface Observer {
  /** Sources read on the last run, in read order, and their versions then. */
  _sources: Source[];
  _versions: number[];
  /** A source may have changed. */
  _notify(): void;
}

const EMPTY_SOURCES: Source[] = [];
const EMPTY_VERSIONS: number[] = [];

/**
 * The observer whose run is being tracked, a cursor into its previous source
 * list, and (once the reads diverge from that list) a fresh list. When an
 * observer reads the same sources in the same order as last time, which is
 * the common case, tracking allocates nothing.
 */
let trackObserver: Observer | null = null;
let trackIndex = 0;
let trackSlow: Source[] | null = null;
/** Bumped on every commit that changes a value. Lets computeds skip work. */
let globalVersion = 0;

function track(source: Source): void {
  const o = trackObserver;
  if (o === null) return;
  const slow = trackSlow;
  if (slow === null) {
    const old = o._sources;
    if (trackIndex < old.length && old[trackIndex] === source) {
      trackIndex++;
      return;
    }
    for (let j = 0; j < trackIndex; j++) if (old[j] === source) return; // read twice
    const list = old.slice(0, trackIndex);
    list.push(source);
    trackSlow = list;
    return;
  }
  for (let j = 0; j < slow.length; j++) if (slow[j] === source) return;
  slow.push(source);
}

function sourcesChanged(o: Observer): boolean {
  const sources = o._sources;
  const versions = o._versions;
  for (let i = 0; i < sources.length; i++) {
    const source = sources[i]!;
    source._refresh();
    if (source._version !== versions[i]) return true;
  }
  return false;
}

/** Run fn while recording what it reads as `observer`'s sources. */
function runTracked<R>(observer: Observer, subscribed: boolean, fn: () => R): R {
  const prevObserver = trackObserver;
  const prevIndex = trackIndex;
  const prevSlow = trackSlow;
  trackObserver = observer;
  trackIndex = 0;
  trackSlow = null;
  try {
    return fn();
  } finally {
    const old = observer._sources;
    const slow = trackSlow;
    const index = trackIndex;
    trackObserver = prevObserver;
    trackIndex = prevIndex;
    trackSlow = prevSlow;
    // Versions are recorded after the run: a computed read during fn may have
    // refreshed (and bumped its version) after it was first read.
    if (slow === null && index === old.length) {
      const versions = observer._versions;
      for (let i = 0; i < old.length; i++) versions[i] = old[i]!._version;
    } else {
      const next = slow ?? old.slice(0, index);
      if (subscribed) {
        for (const source of old) if (!next.includes(source)) source._unsubscribeObserver(observer);
        for (const source of next) if (!old.includes(source)) source._subscribeObserver(observer);
      }
      const versions = new Array<number>(next.length);
      for (let i = 0; i < next.length; i++) versions[i] = next[i]!._version;
      observer._sources = next;
      observer._versions = versions;
    }
  }
}

/** Run fn without tracking any reads. */
export function untracked<R>(fn: () => R): R {
  const prevObserver = trackObserver;
  const prevIndex = trackIndex;
  const prevSlow = trackSlow;
  trackObserver = null;
  try {
    return fn();
  } finally {
    trackObserver = prevObserver;
    trackIndex = prevIndex;
    trackSlow = prevSlow;
  }
}

// ---------------------------------------------------------------------------
// Scheduler

let pendingSignals: SignalImpl<any>[] = [];
const queues: [EffectImpl[], EffectImpl[], EffectImpl[], EffectImpl[]] = [[], [], [], []];
let batchDepth = 0;
let flushing = false;
let microtaskScheduled = false;
let passiveScheduled = false;

const MAX_FLUSH_ITERATIONS = 100;

let flushScheduler: (flush: () => void) => void = queueMicrotask;

/**
 * Decide when a flush scheduled outside batch() runs. Default: a microtask.
 * The React layer installs one that matches how React schedules the same
 * update, so bound DOM and React-rendered DOM commit in the same frame.
 */
export function setFlushScheduler(scheduler: (flush: () => void) => void): void {
  flushScheduler = scheduler;
}

function scheduleMicrotaskFlush(): void {
  if (microtaskScheduled) return;
  microtaskScheduled = true;
  flushScheduler(() => {
    microtaskScheduled = false;
    if (batchDepth === 0) flushSync();
  });
}

function schedulePassive(): void {
  if (passiveScheduled) return;
  passiveScheduled = true;
  afterPaint(runPassive);
}

let afterPaint: (fn: () => void) => void = (fn) => {
  if (typeof MessageChannel !== 'undefined') {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      fn();
    };
    channel.port2.postMessage(null);
  } else {
    setTimeout(fn, 0);
  }
};

/** Test hook: replace how passive effects are deferred. */
export function setAfterPaintScheduler(fn: (cb: () => void) => void): void {
  afterPaint = fn;
}

function runPassive(): void {
  passiveScheduled = false;
  batch(() => runQueue(Priority.Passive));
}

function runQueue(priority: Priority, errors?: unknown[]): void {
  const queue = queues[priority];
  // Effects can enqueue more effects of the same priority; drain until empty.
  for (let i = 0; i < queue.length; i++) {
    try {
      queue[i]!._run();
    } catch (err) {
      if (errors) errors.push(err);
      else reportError(err);
    }
  }
  queue.length = 0;
}

function reportError(err: unknown): void {
  queueMicrotask(() => {
    throw err;
  });
}

function hasSyncWork(): boolean {
  return (
    pendingSignals.length > 0 ||
    queues[Priority.Bind].length > 0 ||
    queues[Priority.Notify].length > 0 ||
    queues[Priority.Layout].length > 0
  );
}

/** Commit every pending update now and run bindings, notifications and layout effects. */
export function flushSync(): void {
  if (flushing) return; // the running flush loops until stable
  flushing = true;
  const errors: unknown[] = [];
  try {
    let iterations = 0;
    while (hasSyncWork()) {
      if (++iterations > MAX_FLUSH_ITERATIONS) {
        for (const s of pendingSignals) s._clearPending();
        pendingSignals = [];
        for (const q of queues) q.length = 0;
        throw new Error(
          '[react-signal-compiler] Signal flush did not settle after ' +
            MAX_FLUSH_ITERATIONS +
            ' iterations. An effect is probably writing a signal it depends on.',
        );
      }
      const signals = pendingSignals;
      pendingSignals = [];
      for (let i = 0; i < signals.length; i++) signals[i]!._commit();
      runQueue(Priority.Bind, errors);
      runQueue(Priority.Notify, errors);
      runQueue(Priority.Layout, errors);
    }
    if (queues[Priority.Passive].length > 0) schedulePassive();
  } finally {
    flushing = false;
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, '[react-signal-compiler] Several effects threw during a flush');
}

/**
 * Commit pending updates now without running effects; the flush already
 * scheduled runs them. React calls this (through the compiled hooks) when it
 * starts rendering, so a render caused by the same event as a signal update
 * sees that update, as it would see a React state update made alongside.
 */
export function commitPending(): void {
  if (pendingSignals.length === 0 || flushing || batchDepth > 0) return;
  const signals = pendingSignals;
  pendingSignals = [];
  for (let i = 0; i < signals.length; i++) signals[i]!._commit();
}

/** Defer flushing until the outermost batch returns, then flush synchronously. */
export function batch<T>(fn: () => T): T {
  batchDepth++;
  try {
    return fn();
  } finally {
    if (--batchDepth === 0 && !flushing && hasSyncWork()) flushSync();
  }
}

/**
 * A counter that changes whenever any committed value may have changed. The
 * React layer compares it across render and commit to know whether the DOM
 * React just wrote is still current.
 */
export function getVersion(): number {
  return globalVersion;
}

/** True while inside batch(). Used by the React layer. */
export function isBatching(): boolean {
  return batchDepth > 0;
}

// ---------------------------------------------------------------------------
// Signal

class SignalImpl<T> implements Signal<T>, Source {
  _value: T;
  /** First pending update (most flushes have exactly one), then the rest. */
  _hasPending = false;
  _first: Updater<T> | undefined = undefined;
  _rest: Updater<T>[] | null = null;
  _version = 0;
  _observers = new Set<Observer>();

  constructor(initial: T) {
    this._value = initial;
    this.get = this.get.bind(this);
    this.peek = this.peek.bind(this);
    this.set = this.set.bind(this);
    this.subscribe = this.subscribe.bind(this);
  }

  get(): T {
    track(this);
    return this._value;
  }

  peek(): T {
    return this._value;
  }

  set(next: Updater<T>): void {
    if (!this._hasPending) {
      this._hasPending = true;
      this._first = next;
      pendingSignals.push(this);
    } else {
      (this._rest ??= []).push(next);
    }
    if (batchDepth === 0 && !flushing) scheduleMicrotaskFlush();
  }

  subscribe(listener: () => void): () => void {
    return subscribeTo(this, listener);
  }

  _clearPending(): void {
    this._hasPending = false;
    this._first = undefined;
    this._rest = null;
  }

  _commit(): void {
    if (!this._hasPending) return;
    const first = this._first!;
    const rest = this._rest;
    this._clearPending();
    let value = typeof first === 'function' ? (first as (prev: T) => T)(this._value) : first;
    if (rest !== null) {
      for (const update of rest) {
        value = typeof update === 'function' ? (update as (prev: T) => T)(value) : update;
      }
    }
    if (Object.is(value, this._value)) return;
    this._value = value;
    this._version++;
    globalVersion++;
    // Notifying only enqueues effects; it never changes observer sets.
    for (const o of this._observers) o._notify();
  }

  _refresh(): void {}

  _subscribeObserver(o: Observer): void {
    this._observers.add(o);
  }

  _unsubscribeObserver(o: Observer): void {
    this._observers.delete(o);
  }
}

export function createSignal<T>(initial: T): Signal<T> {
  return new SignalImpl(initial);
}

export function isSignal(value: unknown): value is ReadonlySignal<unknown> {
  return value instanceof SignalImpl || value instanceof ComputedImpl;
}

// ---------------------------------------------------------------------------
// Computed: lazy, cached, glitch-free.

const OUTDATED = 1;
const RUNNING = 2;
const HAS_ERROR = 4;
const NOTIFIED = 8;
const FORCED = 16;

class ComputedImpl<T> implements ReadonlySignal<T>, Source, Observer {
  _fn: () => T;
  _value: T | undefined = undefined;
  _error: unknown = undefined;
  _version = 0;
  _globalVersion = -1;
  _initialized = false;
  _flags = OUTDATED;
  _sources: Source[] = EMPTY_SOURCES;
  _versions: number[] = EMPTY_VERSIONS;
  _observers = new Set<Observer>();

  constructor(fn: () => T) {
    this._fn = fn;
    this.get = this.get.bind(this);
    this.peek = this.peek.bind(this);
    this.subscribe = this.subscribe.bind(this);
  }

  _refresh(): void {
    if (this._flags & RUNNING) {
      throw new Error('[react-signal-compiler] Cycle detected: a computed reads itself.');
    }
    const forced = (this._flags & FORCED) !== 0;
    // Subscribed computeds are told when a source changes; if they weren't,
    // the cached value is current.
    if (!forced && this._observers.size > 0 && !(this._flags & OUTDATED)) return;
    if (!forced && this._globalVersion === globalVersion) return;
    this._globalVersion = globalVersion;
    this._flags &= ~(OUTDATED | FORCED);

    if (this._initialized && !forced && !sourcesChanged(this)) return;

    this._flags |= RUNNING;
    try {
      const value = runTracked(this, this._observers.size > 0, this._fn);
      const hadError = (this._flags & HAS_ERROR) !== 0;
      if (!this._initialized || hadError || !Object.is(value, this._value)) {
        this._value = value;
        this._version++;
      }
      this._flags &= ~HAS_ERROR;
      this._error = undefined;
    } catch (err) {
      this._error = err;
      this._flags |= HAS_ERROR;
      this._version++;
    } finally {
      this._initialized = true;
      this._flags &= ~RUNNING;
    }
  }

  get(): T {
    this._refresh();
    track(this);
    if (this._flags & HAS_ERROR) throw this._error;
    return this._value as T;
  }

  peek(): T {
    untracked(() => this._refresh());
    if (this._flags & HAS_ERROR) throw this._error;
    return this._value as T;
  }

  subscribe(listener: () => void): () => void {
    return subscribeTo(this, listener);
  }

  /**
   * The function this computed wraps was replaced (a re-render captured new
   * props). Recompute on the next read even though no source changed.
   * Observers are not told; call `_notifyChanged()` for that.
   */
  _invalidate(): void {
    this._flags |= OUTDATED | FORCED;
    // Downstream computeds compare against globalVersion to skip work.
    globalVersion++;
  }

  /** Tell observers this computed may have changed, and flush. */
  _notifyChanged(): void {
    batch(() => {
      for (const o of this._observers) o._notify();
    });
  }

  _notify(): void {
    if (this._flags & NOTIFIED) {
      this._flags |= OUTDATED;
      return;
    }
    this._flags |= OUTDATED | NOTIFIED;
    try {
      for (const o of this._observers) o._notify();
    } finally {
      this._flags &= ~NOTIFIED;
    }
  }

  _subscribeObserver(o: Observer): void {
    if (this._observers.size === 0) {
      // Becoming subscribed: bring the value current, then listen to sources.
      this._refresh();
      this._flags &= ~OUTDATED;
      for (const source of this._sources) source._subscribeObserver(this);
    }
    this._observers.add(o);
  }

  _unsubscribeObserver(o: Observer): void {
    this._observers.delete(o);
    if (this._observers.size === 0) {
      for (const source of this._sources) source._unsubscribeObserver(this);
      this._flags |= OUTDATED;
    }
  }
}

export function computed<T>(fn: () => T): ReadonlySignal<T> & {
  _invalidate(): void;
  _notifyChanged(): void;
} {
  return new ComputedImpl(fn);
}

// ---------------------------------------------------------------------------
// Effect

const EFFECT_NOTIFIED = 1;
const EFFECT_DISPOSED = 2;
const EFFECT_RUNNING = 4;

class EffectImpl implements Observer {
  _fn: () => void | (() => void);
  _cleanup: (() => void) | undefined = undefined;
  _sources: Source[] = EMPTY_SOURCES;
  _versions: number[] = EMPTY_VERSIONS;
  _priority: Priority;
  _flags = 0;
  _initialized = false;

  constructor(fn: () => void | (() => void), priority: Priority) {
    this._fn = fn;
    this._priority = priority;
  }

  _notify(): void {
    if (this._flags & (EFFECT_NOTIFIED | EFFECT_DISPOSED)) return;
    this._flags |= EFFECT_NOTIFIED;
    queues[this._priority].push(this);
    if (this._priority === Priority.Passive) {
      if (!flushing) schedulePassive();
    } else if (!flushing && batchDepth === 0) {
      scheduleMicrotaskFlush();
    }
  }

  _run(): void {
    this._flags &= ~EFFECT_NOTIFIED;
    if (this._flags & EFFECT_DISPOSED) return;
    if (this._initialized && !sourcesChanged(this)) return;
    this._execute();
  }

  _execute(): void {
    if (this._flags & EFFECT_RUNNING) return;
    this._flags |= EFFECT_RUNNING;
    try {
      this._runCleanup();
      const cleanup = runTracked(this, true, this._fn);
      this._initialized = true;
      if (typeof cleanup === 'function') this._cleanup = cleanup;
    } finally {
      this._flags &= ~EFFECT_RUNNING;
    }
  }

  _runCleanup(): void {
    const cleanup = this._cleanup;
    this._cleanup = undefined;
    if (cleanup) untracked(cleanup);
  }

  _dispose(): void {
    if (this._flags & EFFECT_DISPOSED) return;
    this._flags |= EFFECT_DISPOSED;
    for (const source of this._sources) source._unsubscribeObserver(this);
    this._sources = EMPTY_SOURCES;
    this._versions = EMPTY_VERSIONS;
    this._runCleanup();
  }
}

/**
 * Run fn now and again whenever a signal it read changes. Returns a dispose
 * function. fn may return a cleanup, run before each re-run and on dispose.
 */
export function effect(fn: () => void | (() => void), options?: EffectOptions): () => void {
  const e = new EffectImpl(fn, options?.priority ?? Priority.Bind);
  e._execute();
  return () => e._dispose();
}

/**
 * Re-run an effect now, re-tracking its dependencies. Used when the effect's
 * closure was replaced by a re-render.
 */
export function createEffectHandle(
  fn: () => void | (() => void),
  options?: EffectOptions,
): { rerun(): void; dispose(): void } {
  const e = new EffectImpl(fn, options?.priority ?? Priority.Bind);
  e._execute();
  return {
    rerun: () => {
      if (!(e._flags & EFFECT_DISPOSED)) e._execute();
    },
    dispose: () => e._dispose(),
  };
}

// ---------------------------------------------------------------------------
// Selector: `source === key` read by many observers, one per key (the
// selected row of a list). When the source changes from a to b, only the
// observers of keys a and b are told, instead of every observer.

class KeyNode implements Source {
  _version = 0;
  _observers = new Set<Observer>();
  /** Whether source === key, as of _version. */
  _last: boolean;
  _selector: SelectorImpl;
  _key: unknown;

  constructor(selector: SelectorImpl, key: unknown) {
    this._selector = selector;
    this._key = key;
    this._last = selector._source._value === key;
  }

  _refresh(): void {
    const now = this._selector._source._value === this._key;
    if (now !== this._last) {
      this._last = now;
      this._version++;
    }
  }

  _subscribeObserver(o: Observer): void {
    if (this._observers.size === 0) this._selector._register(this);
    this._observers.add(o);
  }

  _unsubscribeObserver(o: Observer): void {
    this._observers.delete(o);
    if (this._observers.size === 0) this._selector._unregister(this);
  }
}

class SelectorImpl implements Observer {
  _source: SignalImpl<unknown>;
  /** Subscribed key nodes, by key. */
  _keys = new Map<unknown, Set<KeyNode>>();
  _value: unknown;
  _sources: Source[] = EMPTY_SOURCES;
  _versions: number[] = EMPTY_VERSIONS;

  constructor(source: SignalImpl<unknown>) {
    this._source = source;
    this._value = source._value;
  }

  is(key: unknown): boolean {
    // NaN is never === anything; -0 and +0 are the same key, as with ===.
    if (key !== key) return false;
    if (trackObserver === null) return this._source._value === key;
    const registered = this._keys.get(key);
    let node: KeyNode | undefined;
    if (registered) for (const n of registered) { node = n; break; }
    if (!node) node = new KeyNode(this, key);
    node._refresh();
    track(node);
    return node._last;
  }

  _register(node: KeyNode): void {
    if (this._keys.size === 0) {
      this._value = this._source._value;
      this._source._subscribeObserver(this);
    }
    let set = this._keys.get(node._key);
    if (!set) this._keys.set(node._key, (set = new Set()));
    set.add(node);
  }

  _unregister(node: KeyNode): void {
    const set = this._keys.get(node._key);
    if (!set) return;
    set.delete(node);
    if (set.size === 0) this._keys.delete(node._key);
    if (this._keys.size === 0) this._source._unsubscribeObserver(this);
  }

  /** The source committed a new value: tell the observers of the old and new keys. */
  _notify(): void {
    const prev = this._value;
    const next = this._source._value;
    this._value = next;
    if (prev === next) return;
    for (const key of [prev, next]) {
      const set = this._keys.get(key);
      if (set) for (const node of set) for (const o of node._observers) o._notify();
    }
  }
}

// Picker: `source[key]` read by many observers, one per key (each field of a
// form whose values live in one object). When the source changes, only the
// observers of keys whose value changed are told.

const NO_VALUE: unique symbol = Symbol('none');

/** source[key], or NO_VALUE where reading it would throw (source is null or undefined). */
function readKey(source: unknown, key: unknown): unknown {
  return source == null ? NO_VALUE : (source as Record<PropertyKey, unknown>)[key as PropertyKey];
}

class PickNode implements Source {
  _version = 0;
  _observers = new Set<Observer>();
  _last: unknown;
  _picker: PickerImpl;
  _key: unknown;

  constructor(picker: PickerImpl, key: unknown) {
    this._picker = picker;
    this._key = key;
    this._last = readKey(picker._source._value, key);
  }

  _refresh(): void {
    const now = readKey(this._picker._source._value, this._key);
    if (!Object.is(now, this._last)) {
      this._last = now;
      this._version++;
    }
  }

  _subscribeObserver(o: Observer): void {
    if (this._observers.size === 0) this._picker._register(this);
    this._observers.add(o);
  }

  _unsubscribeObserver(o: Observer): void {
    this._observers.delete(o);
    if (this._observers.size === 0) this._picker._unregister(this);
  }
}

class PickerImpl implements Observer {
  _source: SignalImpl<unknown>;
  _keys = new Map<unknown, Set<PickNode>>();
  _value: unknown;
  _sources: Source[] = EMPTY_SOURCES;
  _versions: number[] = EMPTY_VERSIONS;

  constructor(source: SignalImpl<unknown>) {
    this._source = source;
    this._value = source._value;
  }

  pick(key: unknown): unknown {
    const value = this._source._value;
    if (trackObserver !== null) {
      const registered = this._keys.get(key);
      let node: PickNode | undefined;
      if (registered) for (const n of registered) { node = n; break; }
      if (!node) node = new PickNode(this, key);
      node._refresh();
      track(node);
    }
    return (value as Record<PropertyKey, unknown>)[key as PropertyKey]; // throws as source[key] would
  }

  _register(node: PickNode): void {
    if (this._keys.size === 0) {
      this._value = this._source._value;
      this._source._subscribeObserver(this);
    }
    let set = this._keys.get(node._key);
    if (!set) this._keys.set(node._key, (set = new Set()));
    set.add(node);
  }

  _unregister(node: PickNode): void {
    const set = this._keys.get(node._key);
    if (!set) return;
    set.delete(node);
    if (set.size === 0) this._keys.delete(node._key);
    if (this._keys.size === 0) this._source._unsubscribeObserver(this);
  }

  _notify(): void {
    const prev = this._value;
    const next = this._source._value;
    this._value = next;
    if (prev === next) return;
    for (const [key, set] of this._keys) {
      if (Object.is(readKey(prev, key), readKey(next, key))) continue;
      for (const node of set) for (const o of node._observers) o._notify();
    }
  }
}

const pickers = new WeakMap<object, PickerImpl>();

/**
 * `source[key]`, tracked per key: an observer re-runs only when its own
 * entry changes, not on every change of the object. A plain value or a
 * computed is read directly.
 */
export function pick(source: unknown, key: unknown): unknown {
  if (source instanceof SignalImpl) {
    let picker = pickers.get(source);
    if (!picker) pickers.set(source, (picker = new PickerImpl(source)));
    return picker.pick(key);
  }
  const value = source instanceof ComputedImpl ? source.get() : source;
  return (value as Record<PropertyKey, unknown>)[key as PropertyKey];
}

const selectors = new WeakMap<object, SelectorImpl>();

/**
 * `source === key`, tracked per key: an observer re-runs only when the result
 * of its own comparison changes. A plain value or a computed is compared
 * directly (tracked as a whole).
 */
export function is(source: unknown, key: unknown): boolean {
  if (source instanceof SignalImpl) {
    let selector = selectors.get(source);
    if (!selector) selectors.set(source, (selector = new SelectorImpl(source)));
    return selector.is(key);
  }
  if (source instanceof ComputedImpl) return source.get() === key;
  return source === key;
}

function subscribeTo(source: ReadonlySignal<unknown>, listener: () => void): () => void {
  let first = true;
  return effect(
    () => {
      source.get();
      if (first) {
        first = false;
        return;
      }
      untracked(listener);
    },
    { priority: Priority.Notify },
  );
}
