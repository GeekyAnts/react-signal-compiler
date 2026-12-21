'use client';
// Re-render highlighting, like React DevTools' "Highlight updates" and React
// Scan: outline the components that rendered inside an element marked
// data-highlight, with their name and a colour that heats up the more often
// they render. Elements marked data-writes also show DOM changes that no
// render caused (React Signal Compiler's bindings) in green.
//
// It does not use React DevTools' global hook, so it needs no script ahead of
// React and leaves the hook to the real extension. Instead, the examples'
// render counters say when something rendered, and after the commit the
// fiber tree is read from the root's container (React keeps it on a
// __reactContainer$ property) and walked for the components that ran.

type Fiber = {
  tag: number;
  type: any;
  elementType: any;
  flags: number;
  child: Fiber | null;
  sibling: Fiber | null;
  alternate: Fiber | null;
  stateNode: any;
};

type Entry = {
  nodes: Node[];
  container: Element;
  label: string;
  color: string;
  start: number;
  write?: boolean;
  /** Part of a commit that rendered many components: outline only, no fill. */
  busy?: boolean;
  /** Measured once, at the first frame it is drawn, relative to its pane: an outline marks where the render happened. */
  rel?: { x: number; y: number; w: number; h: number } | null;
};

/** Above this many components in one commit, outlines lose their fill: dozens of nested fills read as solid shapes. */
const BUSY = 60;
/** At most this many labels per pane in a frame, and never overlapping. */
const MAX_LABELS = 8;

/** Elements React Signal Compiler wrote to without a render. */
const WRITE = 'hsl(150 70% 55%)';

/**
 * One live outline per component instance (or per written element): a new
 * render refreshes it instead of stacking another, so the fill stays light
 * however fast updates come.
 */
const entries = new Map<object, Entry>();

const FUNCTION = 0;
const CLASS = 1;
const HOST = 5;
const TEXT = 6;
const FORWARD_REF = 11;
const SIMPLE_MEMO = 15;
const PERFORMED_WORK = 1;
const DURATION = 700;

let enabled = true;
/** Paused while the playground times updates, so highlighting costs nothing then. */
let paused = false;
const watched = new Set<Element>();
const subscribers = new Set<() => void>();
/** One record per component instance, shared by its two fibers: recent render times, for the colour. */
type Instance = { times: number[] };
const instances = new WeakMap<Fiber, Instance>();

function instanceOf(fiber: Fiber): Instance {
  const found = instances.get(fiber) ?? (fiber.alternate ? instances.get(fiber.alternate) : undefined);
  const instance = found ?? { times: [] };
  instances.set(fiber, instance);
  if (fiber.alternate) instances.set(fiber.alternate, instance);
  return instance;
}
let canvas: HTMLCanvasElement | null = null;
let frame = 0;

export function highlightsEnabled(): boolean {
  return enabled;
}

export function setHighlights(on: boolean): void {
  enabled = on;
  if (!on) entries.clear();
  reconnect();
  for (const s of subscribers) s();
}

export function subscribeHighlights(listener: () => void): () => void {
  subscribers.add(listener);
  return () => subscribers.delete(listener);
}

function nameOf(fiber: Fiber): string | null {
  const type = fiber.tag === FORWARD_REF ? fiber.type?.render : fiber.type;
  const name: string | undefined = fiber.elementType?.displayName ?? type?.displayName ?? type?.name;
  if (!name || name.startsWith('$')) return null; // runtime internals ($For, $Text)
  return name;
}

/** The DOM nodes a component rendered: its outermost host descendants. */
function hostNodes(fiber: Fiber, out: Node[] = []): Node[] {
  for (let c = fiber.child; c; c = c.sibling) {
    if (c.tag === HOST || c.tag === TEXT) out.push(c.stateNode);
    else hostNodes(c, out);
  }
  return out;
}

/** Components that ran in this commit. Subtrees React did not visit are skipped. */
function rendered(fiber: Fiber, out: Fiber[]): void {
  for (let c: Fiber | null = fiber; c; c = c.sibling) {
    const alt = c.alternate;
    const composite = c.tag === FUNCTION || c.tag === CLASS || c.tag === FORWARD_REF || c.tag === SIMPLE_MEMO;
    if (composite && (alt === null || (c.flags & PERFORMED_WORK) !== 0)) out.push(c);
    if (c.child && (alt === null || c.child !== alt.child)) rendered(c.child, out);
  }
}

function heat(count: number): string {
  // Violet for one render, through amber, to red for a component rendering constantly.
  const t = Math.min(1, (count - 1) / 12);
  const hue = 258 - t * 258;
  return `hsl(${hue < 0 ? 0 : hue} 90% 66%)`;
}

export function containerOf(node: Node | null): Element | null {
  const el = node instanceof Element ? node : node?.parentElement;
  return el?.closest('[data-highlight]') ?? null;
}

const dirty = new Set<Element>();

/** Something rendered inside `container` (a data-highlight element): look after the commit. */
export function renderedIn(container: Element | null): void {
  if (!enabled || paused || !container) return;
  if (!dirty.size) queueMicrotask(collectDirty);
  dirty.add(container);
}

/**
 * Read what rendered right after the commit. Components report during
 * render; React renders and commits an update in one task, so a microtask
 * queued then runs after the commit, before the next update can replace the
 * record of which components did work (reading it at the next frame missed
 * a large commit followed by a small one).
 */
function collectDirty(): void {
  for (const container of dirty) collect(container);
  dirty.clear();
  schedule();
}

/**
 * The current HostRoot fiber of the React root mounted in `container` or one
 * of its children (each pane mounts its example's root in a child div).
 * Object.keys sees React's own expando property; walking every element with
 * for...in made this slow enough to block the page.
 */
function rootsIn(container: Element): Fiber[] {
  const roots: Fiber[] = [];
  for (const el of [container, ...container.children]) {
    const key = Object.keys(el).find((k) => k.startsWith('__reactContainer$'));
    if (!key) continue;
    const current = ((el as unknown as Record<string, Fiber>)[key]?.stateNode as { current?: Fiber } | undefined)?.current;
    if (current) roots.push(current);
  }
  return roots;
}

function collect(container: Element): void {
  // Nothing to draw for a pane that is off screen.
  const box = container.getBoundingClientRect();
  if (box.bottom < 0 || box.top > window.innerHeight) return;
  for (const root of rootsIn(container)) if (root.child) onCommit(root.child, container);
}

function onCommit(first: Fiber, container: Element): void {
  const fibers: Fiber[] = [];
  rendered(first, fibers);
  const now = performance.now();
  for (const fiber of fibers) {
    const label = nameOf(fiber);
    if (!label) continue;
    const nodes = hostNodes(fiber);
    if (!nodes.length) continue;
    const instance = instanceOf(fiber);
    const times = (instance.times = instance.times.filter((t) => now - t < 1000));
    times.push(now);
    entries.set(instance, { nodes, container, label: times.length > 1 ? `${label} ×${times.length}` : label, color: heat(times.length), start: now, busy: fibers.length > BUSY });
  }
  schedule();
}

function onMutations(records: MutationRecord[]): void {
  if (!enabled || paused) return;
  const now = performance.now();
  const seen = new Set<Node>();
  for (const r of records) {
    const node = r.type === 'characterData' ? r.target.parentElement : r.target;
    if (!node || seen.has(node)) continue;
    seen.add(node);
    const container = containerOf(node);
    if (!container || !container.hasAttribute('data-writes')) continue;
    entries.set(node, { nodes: [node], container, label: 'DOM update', color: WRITE, start: now, write: true });
  }
  schedule();
}

/**
 * The box around some nodes. Text nodes are measured through their parent:
 * a Range would do it exactly, but every live Range slows down every text
 * change in the page until it is garbage collected.
 */
function rectOf(nodes: Node[]): DOMRect | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const n of nodes) {
    const el = n instanceof Element ? n : n.parentElement;
    if (!el || !el.isConnected) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    left = Math.min(left, r.left);
    top = Math.min(top, r.top);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  return left === Infinity ? null : new DOMRect(left, top, right - left, bottom - top);
}

function schedule(): void {
  if (!frame && canvas) frame = requestAnimationFrame(draw);
}

function draw(): void {
  frame = 0;
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const now = performance.now();
  for (const [key, e] of entries) if (now - e.start > DURATION) entries.delete(key);
  ctx.font = '500 11px var(--font-mono), ui-monospace, monospace';
  // Labels drawn this frame, per pane: a few spaced-out labels explain the
  // outlines; one per component or per updated cell would bury the content.
  const tags = new Map<Element, { l: number; t: number; r: number; b: number }[]>();
  const boxes = new Map<Element, DOMRect>();
  for (const e of entries.values()) {
    let box = boxes.get(e.container);
    if (!box) boxes.set(e.container, (box = e.container.getBoundingClientRect()));
    if (e.rel === undefined) {
      const m = rectOf(e.nodes);
      e.rel = m && { x: m.left - box.left, y: m.top - box.top, w: m.width, h: m.height };
    }
    if (!e.rel) continue;
    const r = { left: box.left + e.rel.x, top: box.top + e.rel.y, width: e.rel.w, height: e.rel.h };
    const alpha = 1 - (now - e.start) / DURATION;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.left, box.top, box.width, box.height);
    ctx.clip();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.strokeStyle = e.color;
    ctx.lineWidth = e.write ? 1 : 1.5;
    ctx.strokeRect(r.left + 0.5, r.top + 0.5, Math.max(0, r.width - 1), Math.max(0, r.height - 1));
    ctx.fillStyle = e.color;
    if (!e.write && !e.busy) {
      ctx.globalAlpha = Math.max(0, alpha) * 0.08;
      ctx.fillRect(r.left, r.top, r.width, r.height);
      ctx.globalAlpha = Math.max(0, alpha);
    }
    const tw = ctx.measureText(e.label).width + 8;
    const ly = r.top - 16 < box.top ? r.top : r.top - 16;
    const tag = { l: r.left, t: ly, r: r.left + tw, b: ly + 16 };
    const placed = tags.get(e.container) ?? [];
    const crowded = placed.length >= MAX_LABELS || placed.some((o) => tag.l < o.r + 24 && tag.r + 24 > o.l && tag.t < o.b + 32 && tag.b + 32 > o.t);
    if (!crowded) {
      tags.set(e.container, [...placed, tag]);
      ctx.fillRect(r.left, ly, tw, 16);
      ctx.fillStyle = '#0b0b0c';
      ctx.fillText(e.label, r.left + 4, ly + 11.5);
    }
    ctx.restore();
  }
  if (entries.size) frame = requestAnimationFrame(draw);
}

let observer: MutationObserver | null = null;
const OBSERVE: MutationObserverInit = { subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'title', 'aria-pressed', 'data-done', 'disabled'] };

/** Show DOM writes made inside `el` (a signal build's pane). Returns a cleanup. */
export function watchWrites(el: Element): () => void {
  watched.add(el);
  if (observer && enabled && !paused) observer.observe(el, OBSERVE);
  return () => {
    watched.delete(el);
    reconnect();
  };
}

/** Observe exactly the watched panes, or nothing while off or paused. */
function reconnect(): void {
  if (!observer) return;
  observer.disconnect();
  if (!enabled || paused) return;
  for (const el of watched) observer.observe(el, OBSERVE);
}

export function pauseHighlights(on: boolean): void {
  paused = on;
  if (on) entries.clear();
  reconnect();
}

/** Start drawing into `el` (a fixed, full-viewport canvas). Returns a cleanup. */
export function startHighlights(el: HTMLCanvasElement): () => void {
  canvas = el;
  observer = new MutationObserver(onMutations);
  reconnect();
  return () => {
    observer?.disconnect();
    observer = null;
    canvas = null;
  };
}
