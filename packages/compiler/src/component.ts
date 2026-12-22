/**
 * Per-component analysis and emission (SPEC §7-§10).
 *
 * Reactive sources are `useState` values, consts derived from them (R5, and
 * `useMemo`), and props. Each read of a source is classified; a source is
 * fine-grained in a component when every read can be served without
 * re-rendering it: bound to the DOM (R1-R3), passed to a child as a signal
 * (R10), lifted into a row component of a keyed list (§10), read in a handler
 * (R6), or tracked narrowly (a render-path read inside a pure expression:
 * the component re-renders only when that expression's value changes).
 * Anything else deopts the source for this component, which then behaves
 * exactly as uncompiled React.
 *
 * Analysis never mutates the AST except to normalize `props.x` into
 * destructuring, so every component of a module is analysed before any is
 * emitted: a parent then knows statically which props a child in the same
 * module accepts as signals.
 */
import type { NodePath } from '@babel/core';
import type { Binding } from '@babel/traverse';
import type * as BabelTypes from '@babel/types';
import { isBindableProp, isCustomElementTag, TEXT_EXCLUDED_TAGS } from '@react-signal-compiler/dom';
import type { FoundComponent } from './components.ts';
import { importedName, isReactNamespace } from './components.ts';
import { hasComment, hasDirective, type ResolvedOptions, type RuntimeNames } from './utils.ts';

type T = typeof BabelTypes;
type Fn = FoundComponent['fn'];
type Expr = BabelTypes.Expression;
type Callback = BabelTypes.ArrowFunctionExpression | BabelTypes.FunctionExpression;

export interface CompileContext {
  t: T;
  program: NodePath<BabelTypes.Program>;
  options: ResolvedOptions;
  runtime: RuntimeNames;
  /** Components of this module: the props each accepts as signals (null: compiled, accepts none). */
  known: Map<Binding, ReadonlySet<string> | null>;
}

export interface ReadReport {
  kind:
    | 'text'
    | 'textExpr'
    | 'content'
    | 'textNode'
    | 'attr'
    | 'style'
    | 'prop'
    | 'capture'
    | 'each'
    | 'tracked'
    | 'snapshot'
    | 'derived'
    | 'type'
    | 'deopt';
  rule?: string;
  reason?: string;
  line: number;
  column: number;
}

export interface SignalReport {
  name: string;
  /** `state` for useState, `derived` for a const computed from sources, `prop` for a prop. */
  source: 'state' | 'derived' | 'prop';
  status: 'fine-grained' | 'render-tracked' | 'forced' | 'unread';
  reads: ReadReport[];
  /** A derived value written straight into its one binding, with no computed of its own. */
  folded?: boolean;
}

export interface ComponentReport {
  name: string;
  line: number;
  changed: boolean;
  skipped?: string;
  signals: SignalReport[];
  /** Props this component accepts as signals (it is marked signal-aware). */
  signalProps?: string[];
  /** For a row component made from a `.map` callback: the component it was lifted from. */
  rowOf?: string;
  /** The row needed no component of its own: $For renders its child with a props factory. */
  inlined?: boolean;
}

type Read =
  | { kind: 'text'; container: NodePath<BabelTypes.JSXExpressionContainer> }
  | { kind: 'textExpr'; container: NodePath<BabelTypes.JSXExpressionContainer>; expr: NodePath<Expr> }
  | { kind: 'content'; element: NodePath<BabelTypes.JSXElement>; container: NodePath<BabelTypes.JSXExpressionContainer>; expr: NodePath<Expr> }
  | { kind: 'textNode'; element: NodePath<BabelTypes.JSXElement>; layout: TextLayout }
  | { kind: 'attr'; element: NodePath<BabelTypes.JSXElement>; key: string; expr: NodePath<Expr> }
  | { kind: 'style'; element: NodePath<BabelTypes.JSXElement>; key: string; expr: NodePath<Expr> }
  | { kind: 'prop'; element: NodePath<BabelTypes.JSXElement>; key: string; expr: NodePath<Expr>; container: NodePath<BabelTypes.JSXExpressionContainer> }
  | { kind: 'capture'; site: MapSite }
  | { kind: 'each'; site: MapSite }
  | { kind: 'tracked'; expr: NodePath<Expr> }
  | { kind: 'snapshot' }
  | { kind: 'derived'; source: Source }
  | { kind: 'type' }
  | { kind: 'deopt'; rule: string; reason: string };

/** A reactive source: a useState value, a const derived from sources (R5), or a prop. */
interface Source {
  kind: 'state' | 'derived' | 'prop';
  name: string;
  binding: Binding;
  forced: boolean;
  reads: { ref: NodePath<BabelTypes.Identifier>; read: Read }[];
  fineGrained: boolean;
  /** state/derived: the signal's local name. */
  signalName: string;
  /** state: the declarator and its useState call. derived: the declarator. */
  declarator?: NodePath<BabelTypes.VariableDeclarator>;
  call?: NodePath<BabelTypes.CallExpression>;
  /** derived: the value expression (for useMemo, the callback's result). */
  init?: NodePath<Expr>;
  /** derived from useMemo: a demoted one keeps useMemo and deopts what it reads (R8). */
  memo?: boolean;
  /**
   * derived, read once and only by a DOM binding, and cheap to evaluate: no
   * computed of its own. Its expression is written into that binding and into
   * the element's render value, and the const goes away (one reactive node
   * instead of two).
   */
  folded?: boolean;
  /** prop: its name on the props object, and a literal destructuring default. */
  propKey?: string;
  propDefault?: Expr | null;
  /** Row components: a prop that may be a signal but is read on the render path. */
  track?: boolean;
}

/** An element whose children are static text, host elements and re-evaluable holes. */
interface TextLayout {
  /** 's' static text, 'e' host element, n the n-th hole. */
  parts: ('s' | 'e' | number)[];
  holes: { container: NodePath<BabelTypes.JSXExpressionContainer>; expr: NodePath<Expr> }[];
}

/** `{array.map((item, index) => <El key={...}>...</El>)}` that can become a row component (§10). */
interface MapSite {
  container: NodePath<BabelTypes.JSXExpressionContainer>;
  call: NodePath<BabelTypes.CallExpression>;
  array: NodePath<Expr>;
  callback: NodePath<Callback>;
  itemName: string;
  indexName: string | null;
  /** Does the row (not counting its key) use the index? */
  usesIndex: boolean;
  root: NodePath<BabelTypes.JSXElement>;
  keyAttr: NodePath<BabelTypes.JSXAttribute>;
  /** Component-level names the callback closes over, in first-use order. */
  captures: string[];
}

export interface RowMode {
  /** Props that may arrive as signals. */
  signalProps: Set<string>;
  parent: string;
}

interface Component {
  ctx: CompileContext;
  name: string;
  fn: Fn;
  body: NodePath<BabelTypes.BlockStatement>;
  statements: NodePath<BabelTypes.Statement>[];
  /** Hooks go before this top-level statement: the first one containing a return. */
  insertIndex: number;
  /** Names of every source declared in this component. */
  stateNames: Set<string>;
  derived: Map<BabelTypes.Node, Source>;
  handlerMemo: Map<BabelTypes.Node, boolean>;
  layoutMemo: Map<BabelTypes.Node, TextLayout | null>;
  maps: Map<BabelTypes.Node, MapSite>;
  mapsByCall: Map<BabelTypes.Node, MapSite>;
  /** The program-level statement holding this component (rows are inserted after it). */
  programStatement: NodePath<BabelTypes.Statement> | null;
  /** Can parents pass signals to this component's props? */
  propsAnalyzable: boolean;
  row: RowMode | null;
}

export interface Analysis {
  comp: Component;
  found: FoundComponent;
  report: ComponentReport;
  sources: Source[];
  /** Props this component will accept as signals, if it changes. */
  signalProps: string[];
}

const isEventName = (name: string) => /^on[A-Z]/.test(name);
const isHookName = (name: string) => /^use[A-Z0-9]/.test(name);

function line(path: NodePath): { line: number; column: number } {
  const loc = path.node.loc?.start;
  return { line: loc?.line ?? 0, column: loc?.column ?? 0 };
}

function deopt(rule: string, reason: string): Read {
  return { kind: 'deopt', rule, reason };
}

/** Read kinds that would add hooks to a component just because a prop might be a signal. */
const PROP_COSTLY = new Set<Read['kind']>(['tracked', 'text', 'textExpr']);

const BINDABLE_KINDS = new Set<Read['kind']>([
  'text',
  'textExpr',
  'content',
  'textNode',
  'attr',
  'style',
  'prop',
  'capture',
  'each',
  'tracked',
  'snapshot',
  'derived',
]);

// ---------------------------------------------------------------------------
// Entry

/**
 * Analyse one component. Returns null when there is nothing to report (no
 * state, and no props or JSX that could make it signal-aware).
 */
export function analyzeComponent(ctx: CompileContext, found: FoundComponent, row: RowMode | null = null): Analysis | null {
  const { fn } = found;
  const { t } = ctx;
  const report: ComponentReport = { name: found.name, line: line(fn).line, changed: false, signals: [] };
  if (row) report.rowOf = row.parent;

  if (hasComment(fn.node, '@signals-skip') || hasComment(fn.getStatementParent()?.node, '@signals-skip')) {
    report.skipped = '@signals-skip';
    return { comp: null as never, found, report, sources: [], signalProps: [] };
  }
  let bodyPath = fn.get('body');
  if (bodyPath.isBlockStatement() && hasDirective(bodyPath.node, 'use no signals')) {
    report.skipped = "'use no signals'";
    return { comp: null as never, found, report, sources: [], signalProps: [] };
  }

  const hasState = containsUseState(fn);
  const propsShape = row ? 'row' : analyzeProps(fn, t);
  if (!hasState && (propsShape === null || propsShape === 'none' || !containsJSX(fn))) return null;

  // Arrow components with an expression body get a block, so hooks have a place to go.
  if (!bodyPath.isBlockStatement()) {
    if (!bodyPath.isExpression()) return null;
    bodyPath.replaceWith(t.blockStatement([t.returnStatement(bodyPath.node)]));
    bodyPath = fn.get('body');
    fn.scope.crawl();
  }
  const body = bodyPath as NodePath<BabelTypes.BlockStatement>;
  if (propsShape && typeof propsShape === 'object') normalizeProps(fn, propsShape, t);

  const statements = body.get('body');
  const comp: Component = {
    ctx,
    name: found.name,
    fn,
    body,
    statements,
    insertIndex: findInsertIndex(statements),
    stateNames: new Set(),
    derived: new Map(),
    handlerMemo: new Map(),
    layoutMemo: new Map(),
    maps: new Map(),
    mapsByCall: new Map(),
    programStatement: programStatementOf(fn),
    propsAnalyzable: propsShape !== null,
    row,
  };

  const states = findState(comp);
  const props = findProps(comp);
  for (const s of [...states, ...props]) comp.stateNames.add(s.name);
  if (states.length === 0 && props.length === 0) return null;
  findMapSites(comp);
  const derived = findDerived(comp);
  const sources = [...states, ...props, ...derived];

  // Fixed point: assume every derived candidate becomes a computed, classify,
  // and demote candidates that have a read which cannot be served, until stable.
  for (const d of derived) d.fineGrained = true;
  for (let changed = true; changed; ) {
    changed = false;
    for (const s of sources) {
      s.reads = (s.binding.referencePaths as NodePath<BabelTypes.Identifier>[])
        .filter((ref) => ref.node.type === 'Identifier' || ref.node.type === 'JSXIdentifier')
        .map((ref) => ({ ref, read: classifyRead(ref, comp) }));
    }
    for (const d of derived) {
      if (d.fineGrained && !allBindable(d)) {
        d.fineGrained = false;
        changed = true;
      }
    }
  }
  for (const s of states) s.fineGrained = !s.forced && allBindable(s);
  for (const p of props) {
    // A plain component accepts a signal for a prop only where that costs a
    // parent passing plain values nothing extra: narrow tracking and $Text
    // leaves would add hooks to every instance for a signal that may never come.
    p.fineGrained = allBindable(p) && (row !== null || p.reads.every((r) => !PROP_COSTLY.has(r.read.kind)));
    // A row's prop that may be a signal but has render-path reads is tracked as a whole.
    if (row && !p.fineGrained && p.reads.some((r) => r.read.kind !== 'type')) p.track = true;
  }
  // A derived value only becomes a computed if it reads a fine-grained source.
  const fineNames = new Set([...states, ...props].filter((s) => s.fineGrained).map((s) => s.name));
  for (const d of derived) {
    if (d.fineGrained && readsAny(d.init!, fineNames)) fineNames.add(d.name);
    else d.fineGrained = false;
  }
  for (const d of derived) {
    if (!d.fineGrained || d.memo) continue;
    const real = d.reads.filter((r) => r.read.kind !== 'type');
    if (real.length === 1 && FOLDABLE_READS.has(real[0]!.read.kind) && isCheap(d.init!)) d.folded = true;
  }

  for (const s of sources) {
    const real = s.reads.filter((r) => r.read.kind !== 'type');
    if (s.kind === 'derived' && !s.fineGrained) continue; // plain const: nothing to report
    if (s.kind === 'prop' && !s.fineGrained && !s.track && real.length === 0) continue;
    report.signals.push({
      name: s.name,
      source: s.kind,
      status: s.forced ? 'forced' : real.length === 0 ? 'unread' : s.fineGrained ? 'fine-grained' : 'render-tracked',
      ...(s.folded ? { folded: true } : {}),
      reads: s.reads.map(({ ref, read }) => ({
        kind: read.kind,
        ...(read.kind === 'deopt' ? { rule: read.rule, reason: read.reason } : {}),
        ...line(ref),
      })),
    });
  }

  const signalProps = comp.propsAnalyzable && !row ? props.filter((p) => p.fineGrained).map((p) => p.propKey!) : [];
  return { comp, found, report, sources, signalProps };
}

/** Does this analysis change anything? */
function needsEmit(a: Analysis): boolean {
  if (!a.comp) return false;
  return a.sources.some((s) => (s.kind !== 'derived' && s.fineGrained) || s.track);
}

/**
 * Emit one analysed component. Returns its report and the reports of any row
 * components lifted out of it.
 */
export function emitComponent(a: Analysis): ComponentReport[] {
  const reports = [a.report];
  if (!needsEmit(a)) return reports;
  const { comp, found } = a;
  const { t, runtime } = comp.ctx;
  const rows = emit(comp, a.sources);
  a.report.changed = true;
  if (!comp.row) {
    a.report.signalProps = a.signalProps;
    if (found.markAfter && found.markName) {
      const args: Expr[] = [t.identifier(found.markName)];
      if (a.signalProps.length) args.push(t.arrayExpression(a.signalProps.map((p) => t.stringLiteral(p))));
      found.markAfter.insertAfter(t.expressionStatement(t.callExpression(runtime.get('markSignalAware'), args)));
    }
  }
  for (const r of rows) reports.push(...r);
  return reports;
}

// ---------------------------------------------------------------------------
// Props (§9.1)

interface PropShape {
  /** `props.x` reads to turn into a destructured `x`. */
  members: NodePath<BabelTypes.MemberExpression>[];
}

/**
 * Can every prop read be found statically? 'none' for no params, 'pattern'
 * for `({ a, b = 1 })`, a PropShape for `props` used only as `props.x`, and
 * null for anything else (rest elements, nested patterns, props escaping).
 */
function analyzeProps(fn: Fn, t: T): 'none' | 'pattern' | PropShape | null {
  const params = fn.node.params;
  if (params.length === 0) return 'none';
  if (params.length > 2) return null;
  const first = params[0]!;
  if (first.type === 'ObjectPattern') {
    for (const prop of first.properties) {
      if (prop.type !== 'ObjectProperty' || prop.computed) return null;
      if (prop.key.type !== 'Identifier' && prop.key.type !== 'StringLiteral') return null;
      const value = prop.value;
      if (value.type === 'Identifier') continue;
      if (value.type === 'AssignmentPattern' && value.left.type === 'Identifier' && isLiteralDefault(value.right, fn)) continue;
      return null;
    }
    return 'pattern';
  }
  if (first.type !== 'Identifier') return null;
  const binding = fn.scope.getBinding(first.name);
  if (!binding || binding.constantViolations.length > 0) return null;
  const members: NodePath<BabelTypes.MemberExpression>[] = [];
  for (const ref of binding.referencePaths) {
    const parent = ref.parentPath;
    if (!parent?.isMemberExpression() || parent.node.object !== ref.node) return null;
    const prop = parent.node.property;
    if (parent.node.computed ? prop.type !== 'StringLiteral' : prop.type !== 'Identifier') return null;
    const gp = parent.parentPath;
    if (gp?.isAssignmentExpression() && gp.node.left === parent.node) return null;
    if (gp?.isUpdateExpression() || (gp?.isUnaryExpression() && gp.node.operator === 'delete')) return null;
    // `props.onPick(id)` becomes `onPick(id)`: only `this` inside a non-arrow
    // function passed as a prop could tell.
    members.push(parent);
  }
  void t;
  return { members };
}

/** A destructuring default whose value is the same every render. */
function isLiteralDefault(node: BabelTypes.Node, fn: Fn): boolean {
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
    case 'NullLiteral':
    case 'BigIntLiteral':
      return true;
    case 'UnaryExpression':
      return (node.operator === '-' || node.operator === '+') && node.argument.type === 'NumericLiteral';
    case 'TemplateLiteral':
      return node.expressions.length === 0;
    case 'Identifier': {
      if (node.name === 'undefined') return !fn.scope.hasBinding('undefined');
      const binding = fn.scope.getBinding(node.name);
      return !!binding && binding.kind === 'const' && binding.scope.path.isProgram();
    }
    default:
      return false;
  }
}

/** Rewrite `function C(props) { props.a }` to `function C({ a }) { a }`. */
function normalizeProps(fn: Fn, shape: PropShape, t: T): void {
  const used = new Set<string>();
  fn.traverse({
    Identifier(p) {
      used.add(p.node.name);
    },
    JSXIdentifier(p) {
      used.add(p.node.name);
    },
  });
  const locals = new Map<string, string>();
  for (const m of shape.members) {
    const prop = m.node.property;
    const key = prop.type === 'Identifier' ? prop.name : (prop as BabelTypes.StringLiteral).value;
    if (!locals.has(key)) {
      const name =
        t.isValidIdentifier(key) && !used.has(key) && !fn.scope.hasBinding(key) && !fn.scope.hasGlobal(key)
          ? key
          : fn.scope.generateUid(key);
      locals.set(key, name);
      used.add(name);
    }
  }
  const pattern = t.objectPattern(
    Array.from(locals, ([key, local]) =>
      t.objectProperty(t.isValidIdentifier(key) ? t.identifier(key) : t.stringLiteral(key), t.identifier(local), false, key === local),
    ),
  );
  for (const m of shape.members) {
    const prop = m.node.property;
    const key = prop.type === 'Identifier' ? prop.name : (prop as BabelTypes.StringLiteral).value;
    m.replaceWith(t.identifier(locals.get(key)!));
  }
  (fn.get('params')[0] as NodePath).replaceWith(pattern);
  fn.scope.crawl();
}

function findProps(comp: Component): Source[] {
  if (!comp.propsAnalyzable) return [];
  const param = comp.fn.node.params[0];
  if (!param || param.type !== 'ObjectPattern') return [];
  const out: Source[] = [];
  for (const prop of param.properties) {
    if (prop.type !== 'ObjectProperty') continue;
    const key = prop.key.type === 'Identifier' ? prop.key.name : (prop.key as BabelTypes.StringLiteral).value;
    if (comp.row && !comp.row.signalProps.has(key)) continue;
    const value = prop.value;
    const id = value.type === 'AssignmentPattern' ? (value.left as BabelTypes.Identifier) : (value as BabelTypes.Identifier);
    const binding = comp.fn.scope.getBinding(id.name);
    if (!binding || binding.constantViolations.length > 0) continue;
    out.push({
      kind: 'prop',
      name: id.name,
      binding,
      forced: false,
      reads: [],
      fineGrained: false,
      signalName: '',
      propKey: key,
      propDefault: value.type === 'AssignmentPattern' ? value.right : null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Analysis

function containsReturn(stmt: NodePath<BabelTypes.Statement>): boolean {
  if (stmt.isReturnStatement()) return true;
  let found = false;
  stmt.traverse({
    Function(p) {
      p.skip();
    },
    ReturnStatement(p) {
      found = true;
      p.stop();
    },
  });
  return found;
}

function findInsertIndex(statements: NodePath<BabelTypes.Statement>[]): number {
  const i = statements.findIndex(containsReturn);
  return i === -1 ? statements.length : i;
}

function programStatementOf(fn: Fn): NodePath<BabelTypes.Statement> | null {
  const stmt = fn.getStatementParent();
  if (!stmt) return null;
  let cur: NodePath = stmt;
  if (cur.parentPath?.isExportNamedDeclaration() || cur.parentPath?.isExportDefaultDeclaration()) cur = cur.parentPath;
  return cur.parentPath?.isProgram() ? (cur as NodePath<BabelTypes.Statement>) : null;
}

function isReactHookCall(call: NodePath<BabelTypes.CallExpression>, hook: string): boolean {
  const callee = call.get('callee');
  if (callee.isIdentifier()) return importedName(callee, 'react') === hook;
  if (callee.isMemberExpression() && !callee.node.computed) {
    const obj = callee.get('object');
    const prop = callee.node.property;
    return obj.isIdentifier() && isReactNamespace(obj) && prop.type === 'Identifier' && prop.name === hook;
  }
  return false;
}

function containsUseState(fn: Fn): boolean {
  let found = false;
  fn.traverse({
    CallExpression(p) {
      if (isReactHookCall(p, 'useState')) {
        found = true;
        p.stop();
      }
    },
  });
  return found;
}

function findState(comp: Component): Source[] {
  const states: Source[] = [];
  comp.statements.forEach((stmt, index) => {
    if (!stmt.isVariableDeclaration()) return;
    for (const decl of stmt.get('declarations')) {
      const id = decl.get('id');
      const init = decl.get('init');
      if (!id.isArrayPattern() || !init.isCallExpression() || !isReactHookCall(init, 'useState')) continue;
      const elements = id.node.elements;
      if (elements.length === 0 || elements.length > 2) continue;
      const [value, setter] = elements;
      if (!value || value.type !== 'Identifier') continue; // `[, set]` is the force-update idiom
      if (setter && setter.type !== 'Identifier') continue;
      if (init.node.arguments.length > 1 || init.node.arguments.some((a) => a.type === 'SpreadElement')) continue;
      if (index >= comp.insertIndex) continue; // after an early return: not valid hook usage
      const binding = decl.scope.getBinding(value.name);
      if (!binding || binding.constantViolations.length > 0) continue;
      states.push({
        kind: 'state',
        name: value.name,
        declarator: decl,
        call: init,
        binding,
        forced: hasComment(stmt.node, '@signals-track') || hasComment(decl.node, '@signals-track'),
        reads: [],
        fineGrained: false,
        signalName: '',
      });
    }
  });
  return states;
}

const TS_VALUE_WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'TSInstantiationExpression',
]);

function allBindable(s: Source): boolean {
  const real = s.reads.filter((r) => r.read.kind !== 'type');
  return real.length > 0 && real.every((r) => BINDABLE_KINDS.has(r.read.kind));
}

/** Does `expr` reference any of `names` as a value? */
function readsAny(expr: NodePath<Expr>, names: Set<string>): boolean {
  if (expr.isIdentifier()) return names.has(expr.node.name);
  let found = false;
  expr.traverse({
    Identifier(p) {
      if (p.isReferencedIdentifier() && names.has(p.node.name)) {
        found = true;
        p.stop();
      }
    },
  });
  return found;
}

/** `useMemo(() => expr, deps)` or `useMemo(() => { return expr; }, deps)`: the expr. */
function memoValue(init: NodePath<Expr>): NodePath<Expr> | null {
  if (!init.isCallExpression() || !isReactHookCall(init, 'useMemo')) return null;
  const args = init.get('arguments');
  if (args.length !== 2 || !args[1]!.isArrayExpression()) return null;
  const cb = args[0]!;
  if (!cb.isArrowFunctionExpression() || cb.node.params.length > 0 || cb.node.async) return null;
  const body = cb.get('body');
  if (body.isExpression()) return body;
  if (body.isBlockStatement()) {
    const stmts = body.get('body');
    if (stmts.length === 1 && stmts[0]!.isReturnStatement()) {
      const arg = stmts[0]!.get('argument');
      if (arg.isExpression()) return arg;
    }
  }
  return null;
}

/**
 * R5 candidates: top-level `const x = <expr>` before any return, where expr
 * reads a source or an earlier candidate, can be re-evaluated outside render,
 * and is not a function, JSX, or a hook call. `useMemo(() => expr, deps)`
 * counts too: a computed tracks its own dependencies.
 */
function findDerived(comp: Component): Source[] {
  const derived: Source[] = [];
  comp.statements.forEach((stmt, index) => {
    if (index >= comp.insertIndex) return;
    if (!stmt.isVariableDeclaration() || stmt.node.kind !== 'const') return;
    for (const decl of stmt.get('declarations')) {
      const id = decl.get('id');
      const initPath = decl.get('init');
      if (!id.isIdentifier() || !initPath.isExpression()) continue;
      let init: NodePath<Expr> = initPath;
      const memo = memoValue(initPath);
      if (memo) init = memo;
      else {
        if (init.isFunction() || init.isJSXElement() || init.isJSXFragment()) continue;
        if (init.isCallExpression()) {
          const callee = init.get('callee');
          if (callee.isIdentifier() && isHookName(callee.node.name)) continue;
          if (callee.isMemberExpression() && isHookMember(callee)) continue;
        }
      }
      if (!readsAny(init, comp.stateNames)) continue;
      if (checkBindableExpression(init, comp)) continue;
      const binding = decl.scope.getBinding(id.node.name);
      if (!binding || binding.constantViolations.length > 0) continue;
      if (hasComment(stmt.node, '@signals-track')) continue;
      const d: Source = {
        kind: 'derived',
        name: id.node.name,
        declarator: decl,
        init,
        memo: !!memo,
        binding,
        forced: false,
        reads: [],
        fineGrained: false,
        signalName: '',
      };
      derived.push(d);
      comp.derived.set(decl.node, d);
      comp.stateNames.add(d.name);
    }
  });
  return derived;
}

/** Reads of a derived value that can take its expression in place of a computed. */
const FOLDABLE_READS = new Set<Read['kind']>(['attr', 'style', 'content', 'textNode']);

/**
 * Cheap enough to evaluate twice instead of caching: operators, property
 * reads, conditionals and templates, plus Math functions and toFixed. No other
 * calls, no functions, no assignments.
 */
function isCheap(init: NodePath<Expr>): boolean {
  let cheap = true;
  const visit = (p: NodePath) => {
    if (p.isFunction() || p.isNewExpression() || p.isTaggedTemplateExpression() || p.isAwaitExpression() || p.isYieldExpression() || p.isAssignmentExpression() || p.isUpdateExpression()) {
      cheap = false;
    } else if (p.isCallExpression() || p.isOptionalCallExpression()) {
      const callee = p.node.callee;
      const isMath = callee.type === 'MemberExpression' && callee.object.type === 'Identifier' && callee.object.name === 'Math' && !p.scope.getBinding('Math');
      const isToFixed = callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier' && callee.property.name === 'toFixed';
      if (!(isMath && !(callee as BabelTypes.MemberExpression).computed) && !isToFixed) cheap = false;
    }
  };
  visit(init);
  if (cheap) {
    init.traverse({
      enter(p) {
        visit(p);
        if (!cheap) p.stop();
      },
    });
  }
  return cheap;
}

function isHookMember(callee: NodePath<BabelTypes.MemberExpression>): boolean {
  const prop = callee.node.property;
  return !callee.node.computed && prop.type === 'Identifier' && isHookName(prop.name);
}

/** The derived candidate whose declarator init contains `ref`, if any. */
function enclosingDerived(ref: NodePath, comp: Component): Source | null {
  let child: NodePath = ref;
  for (let p: NodePath | null = ref.parentPath; p && p.node !== comp.fn.node; p = p.parentPath) {
    if (p.isVariableDeclarator()) {
      const d = comp.derived.get(p.node);
      return d && p.node.init === child.node ? d : null;
    }
    child = p;
  }
  return null;
}

function isTypePosition(ref: NodePath): boolean {
  for (let p: NodePath | null = ref.parentPath; p; p = p.parentPath) {
    const type = p.node.type;
    if (TS_VALUE_WRAPPERS.has(type)) return false;
    if (type.startsWith('TS') || type === 'TypeAnnotation') return true;
    if (p.isExpression() || p.isStatement()) return false;
  }
  return false;
}

function jsxName(node: BabelTypes.JSXOpeningElement['name']): string | null {
  return node.type === 'JSXIdentifier' ? node.name : null;
}

function isHostOpening(opening: NodePath<BabelTypes.JSXOpeningElement>): string | null {
  const name = jsxName(opening.node.name);
  return name && /^[a-z]/.test(name) ? name : null;
}

function attrName(attr: NodePath<BabelTypes.JSXAttribute>): string | null {
  return attr.node.name.type === 'JSXIdentifier' ? attr.node.name.name : null;
}

/** `{x}` directly inside a host element whose children React renders normally. */
function directTextHole(ref: NodePath<BabelTypes.Identifier>): NodePath<BabelTypes.JSXExpressionContainer> | null {
  const container = ref.parentPath;
  if (!container?.isJSXExpressionContainer()) return null;
  const el = container.parentPath;
  if (!el?.isJSXElement()) return null;
  const tag = isHostOpening(el.get('openingElement'));
  if (!tag || TEXT_EXCLUDED_TAGS.has(tag)) return null;
  return container;
}

function outermostNestedFunction(ref: NodePath, compFn: Fn): NodePath<BabelTypes.Function> | null {
  let outer: NodePath<BabelTypes.Function> | null = null;
  for (let p: NodePath | null = ref.parentPath; p && p.node !== compFn.node; p = p.parentPath) {
    if (p.isFunction()) outer = p;
  }
  return outer;
}

/** The outermost function strictly inside `ancestor` that contains `ref`. */
function outermostFunctionBelow(ref: NodePath, ancestor: NodePath): NodePath<BabelTypes.Function> | null {
  let found: NodePath<BabelTypes.Function> | null = null;
  for (let p: NodePath | null = ref.parentPath; p && p.node !== ancestor.node; p = p.parentPath) {
    if (p.isFunction()) found = p;
  }
  return found;
}

function containsJSX(path: NodePath): boolean {
  let found = false;
  path.traverse({
    JSXElement(p) {
      found = true;
      p.stop();
    },
    JSXFragment(p) {
      found = true;
      p.stop();
    },
  });
  return found;
}

/**
 * Is a JSX attribute value position an event handler slot? Host on* props
 * always are. Component on* props are, under callbackIdentity 'stable', when
 * the function builds no JSX (so it is not a render prop).
 */
function isHandlerSlot(container: NodePath, comp: Component, fn: NodePath<BabelTypes.Function> | null): boolean {
  if (!container.isJSXExpressionContainer()) return false;
  const attr = container.parentPath;
  if (!attr?.isJSXAttribute()) return false;
  const name = attrName(attr);
  if (!name || !isEventName(name)) return false;
  const opening = attr.parentPath as NodePath<BabelTypes.JSXOpeningElement>;
  if (isHostOpening(opening)) return true;
  return comp.ctx.options.callbackIdentity === 'stable' && !(fn && containsJSX(fn));
}

/**
 * Is `fn` (a function directly inside the component) only ever invoked from
 * event handlers, never during render? (R6)
 */
function isHandlerFunction(fn: NodePath<BabelTypes.Function>, comp: Component): boolean {
  const memo = comp.handlerMemo.get(fn.node);
  if (memo !== undefined) return memo;
  comp.handlerMemo.set(fn.node, false); // cycles count as "not a handler"
  const result = computeIsHandler(fn, comp);
  comp.handlerMemo.set(fn.node, result);
  return result;
}

function computeIsHandler(fn: NodePath<BabelTypes.Function>, comp: Component): boolean {
  const parent = fn.parentPath;
  if (parent && isHandlerSlot(parent, comp, fn)) return true;

  // A named function declared at the component's top level, used only from handlers.
  let binding: Binding | undefined;
  if (
    parent?.isVariableDeclarator() &&
    parent.node.init === fn.node &&
    parent.get('id').isIdentifier() &&
    parent.parentPath.parentPath === comp.body
  ) {
    binding = comp.body.scope.getBinding((parent.node.id as BabelTypes.Identifier).name);
  } else if (fn.isFunctionDeclaration() && fn.parentPath === comp.body && fn.node.id) {
    binding = comp.body.scope.getBinding(fn.node.id.name);
  }
  if (!binding || binding.constantViolations.length > 0 || binding.referencePaths.length === 0) return false;
  return binding.referencePaths.every((ref) => {
    if (ref.parentPath && isHandlerSlot(ref.parentPath, comp, fn)) return true;
    const outer = outermostNestedFunction(ref, comp.fn);
    if (!outer || outer.node === fn.node) return false;
    // Passed into a row component: fine if it is only called from handlers there.
    if (comp.maps.has(outer.node)) {
      const inner = outermostFunctionBelow(ref, outer);
      return !!inner && inner.node !== fn.node && isHandlerFunction(inner, comp);
    }
    return isHandlerFunction(outer, comp);
  });
}

function hookCallee(call: NodePath): string | null {
  if (!call.isCallExpression()) return null;
  const callee = call.get('callee');
  if (callee.isIdentifier() && isHookName(callee.node.name)) return callee.node.name;
  if (callee.isMemberExpression() && isHookMember(callee)) return (callee.node.property as BabelTypes.Identifier).name;
  return null;
}

function classifyRead(ref: NodePath<BabelTypes.Identifier>, comp: Component): Read {
  if ((ref.node as BabelTypes.Node).type === 'JSXIdentifier') return deopt('R11', 'used as a component type');
  if (isTypePosition(ref)) return { kind: 'type' };
  const d = enclosingDerived(ref, comp);
  if (d) {
    if (d.fineGrained) return { kind: 'derived', source: d };
    if (d.memo) return deopt('R8', `read in useMemo for "${d.name}", which is read on the render path`);
    return tryTracked(ref, comp, deopt('R5', `used to compute "${d.name}", which is read on the render path`));
  }
  const outer = outermostNestedFunction(ref, comp.fn);
  if (outer) {
    const site = comp.maps.get(outer.node);
    if (site) return { kind: 'capture', site };
    if (isHandlerFunction(outer, comp)) return { kind: 'snapshot' };
    const hole = directTextHole(ref);
    if (hole) return { kind: 'text', container: hole };
    const hook = outer.parentPath ? hookCallee(outer.parentPath) : null;
    if (hook) {
      return /Effect$/.test(hook)
        ? deopt('R7', `read inside a ${hook} callback (effect dependencies are not bound yet)`)
        : deopt('R8', `read inside a ${hook} callback`);
    }
    // A callback run synchronously inside a larger expression (items.some(...)):
    // the read belongs wherever that expression is.
    const read = classifyRenderRead(outer, comp);
    if (read.kind !== 'deopt') return read;
    if (outer.parentPath?.isCallExpression()) return deopt('R11', 'read inside a callback that runs during render');
    return deopt('R15', 'read inside a function that may run during render');
  }
  return classifyRenderRead(ref, comp);
}

/**
 * A read on the render path that cannot be served in place may still be
 * inside a pure expression (`count > 5`, `values[id]`): the component can
 * read a computed of that expression and re-render only when its value
 * changes. Otherwise, `fallback`.
 */
function tryTracked(start: NodePath, comp: Component, fallback: Read): Read {
  const expr = widestBindable(start, comp);
  return expr ? { kind: 'tracked', expr } : fallback;
}

function widestBindable(start: NodePath, comp: Component): NodePath<Expr> | null {
  let best: NodePath<Expr> | null = null;
  let cur: NodePath = start;
  for (;;) {
    const parent = cur.parentPath;
    if (!parent || !parent.isExpression()) break;
    if (parent.isFunction() || parent.isJSXElement() || parent.isJSXFragment()) break;
    if (hookCallee(parent) && (parent.node as BabelTypes.CallExpression).callee !== cur.node) break;
    if (checkBindableExpression(parent, comp)) break;
    cur = parent;
    if (parent.isParenthesizedExpression() || TS_VALUE_WRAPPERS.has(parent.node.type)) continue;
    // `items.map` is not a value of its own: calling it needs `items` as `this`.
    const above = parent.parentPath;
    if ((parent.isMemberExpression() || parent.isOptionalMemberExpression()) && (above?.isCallExpression() || above?.isOptionalCallExpression()) && (above.node as BabelTypes.CallExpression).callee === parent.node) continue;
    best = parent;
  }
  if (!best) return null;
  return availableAt(best, hookIndexOf(best, comp), comp) ? best : null;
}

/** The statement index a hook for `path` goes before. */
function hookIndexOf(path: NodePath, comp: Component): number {
  const stmt = topLevelStatement(path, comp);
  const idx = stmt ? comp.statements.findIndex((s) => s.node === stmt) : comp.insertIndex;
  return Math.min(idx === -1 ? comp.insertIndex : idx, comp.insertIndex);
}

/** Can `expr` be evaluated at statement `index` during render (no TDZ)? */
function availableAt(expr: NodePath<Expr>, index: number, comp: Component): boolean {
  let ok = true;
  const check = (p: NodePath<BabelTypes.Identifier>) => {
    if (!p.isReferencedIdentifier()) return;
    const binding = p.scope.getBinding(p.node.name);
    if (!binding || binding.kind === 'param' || binding.kind === 'hoisted' || binding.kind === 'module') return;
    if (binding.scope !== comp.body.scope && binding.scope !== comp.fn.scope) return;
    const stmt = topLevelStatement(binding.path, comp);
    const i = stmt ? comp.statements.findIndex((s) => s.node === stmt) : -1;
    if (i === -1 || i >= index) {
      ok = false;
      p.stop();
    }
  };
  if (expr.isIdentifier()) check(expr);
  else expr.traverse({ Identifier: check });
  return ok;
}

function classifyRenderRead(ref: NodePath, comp: Component): Read {
  let child: NodePath = ref;
  let parent: NodePath | null = ref.parentPath;
  while (parent && !parent.isJSXExpressionContainer()) {
    if (parent.isVariableDeclarator()) {
      return tryTracked(ref, comp, deopt('R5', 'used to compute a local value that cannot become a computed'));
    }
    if (parent.isCallExpression() && parent.node.callee !== child.node) {
      const hook = hookCallee(parent);
      if (hook) return deopt('R12', `argument to ${hook}()`);
    }
    if (parent.isArrayExpression() && parent.parentPath) {
      const hook = hookCallee(parent.parentPath);
      if (hook) return deopt(/Effect$/.test(hook) ? 'R7' : 'R8', `${hook} dependency (not bound yet)`);
    }
    if (parent.isStatement() || parent.isFunction() || parent.isProgram()) {
      return tryTracked(ref, comp, deopt('R11', 'read on the render path outside a JSX hole'));
    }
    child = parent;
    parent = parent.parentPath;
  }
  if (!parent) return deopt('R15', 'could not resolve the read');
  const container = parent as NodePath<BabelTypes.JSXExpressionContainer>;
  const expr = container.get('expression');
  if (!expr.isExpression()) return deopt('R15', 'empty expression');
  const holder = container.parentPath;

  // Child position
  if (holder?.isJSXElement() || holder?.isJSXFragment()) {
    // The array of a keyed list (§10).
    const site = comp.mapsByCall.get(expr.node);
    if (site) {
      if (isWithin(ref, site.array)) {
        const problem = checkBindableExpression(site.array, comp);
        return problem ? tryTracked(ref, comp, problem) : { kind: 'each', site };
      }
    }
    if (!holder.isJSXElement()) return tryTracked(ref, comp, deopt('R10', 'child of a fragment'));
    const opening = holder.get('openingElement');
    const tag = isHostOpening(opening);
    if (!tag) {
      // The only child of a component is its `children` prop.
      const children = comp.ctx.t.react.buildChildren(holder.node);
      const explicit = opening.node.attributes.some((a) => a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier' && a.name.name === 'children');
      if (children.length === 1 && children[0] === expr.node && !explicit) {
        return propRead(holder, 'children', expr, container, ref, comp);
      }
      return tryTracked(ref, comp, deopt('R10', 'one of several children of a component'));
    }
    if (TEXT_EXCLUDED_TAGS.has(tag)) return tryTracked(ref, comp, deopt('R15', `<${tag}> children are handled specially by React`));
    if (expr.node !== ref.node) {
      const problem = checkBindableExpression(expr, comp);
      if (problem) return tryTracked(ref, comp, problem);
    }
    // The element's only child: React would set textContent, so bind it directly.
    const children = comp.ctx.t.react.buildChildren(holder.node);
    if (
      children.length === 1 &&
      children[0] === expr.node &&
      !checkElement(opening, comp) &&
      !opening.node.attributes.some((a) => a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier' && (a.name.name === 'children' || a.name.name === 'dangerouslySetInnerHTML'))
    ) {
      return { kind: 'content', element: holder, container, expr };
    }
    const layout = textLayout(holder, comp);
    if (layout) return { kind: 'textNode', element: holder, layout };
    return expr.node === ref.node ? { kind: 'text', container } : { kind: 'textExpr', container, expr };
  }

  // Attribute position
  if (!holder?.isJSXAttribute()) return deopt('R15', 'unknown JSX position');
  const name = attrName(holder);
  if (!name) return deopt('R15', 'namespaced attribute');
  const opening = holder.parentPath as NodePath<BabelTypes.JSXOpeningElement>;
  const element = opening.parentPath as NodePath<BabelTypes.JSXElement>;
  const tag = isHostOpening(opening);
  if (name === 'key') return deopt('R14', 'key prop');
  if (!tag) {
    if (name === 'ref') return deopt('R15', 'ref passed to a component');
    return propRead(element, name, expr, container, ref, comp);
  }
  if (isEventName(name)) return tryTracked(ref, comp, deopt('R15', 'chooses an event handler during render'));
  if (isCustomElementTag(tag)) return tryTracked(ref, comp, deopt('R15', 'custom element attributes are not bound in v1'));
  const elementProblem = checkElement(opening, comp);
  if (elementProblem) return tryTracked(ref, comp, elementProblem);

  if (name === 'style') {
    const object = unwrapTS(expr);
    if (!object.isObjectExpression()) return tryTracked(ref, comp, deopt('R13', 'style is not an object literal'));
    for (const prop of object.node.properties) {
      if (prop.type !== 'ObjectProperty' || prop.computed || (prop.key.type !== 'Identifier' && prop.key.type !== 'StringLiteral')) {
        return tryTracked(ref, comp, deopt('R13', 'style object has spreads, methods or computed keys'));
      }
    }
    // The property whose value contains this read.
    let propPath: NodePath | null = ref;
    while (propPath && propPath.parentPath !== object) propPath = propPath.parentPath;
    if (!propPath?.isObjectProperty()) return deopt('R13', 'read is a style key, not a value');
    const key = propPath.node.key;
    const styleName = key.type === 'Identifier' ? key.name : (key as BabelTypes.StringLiteral).value;
    const value = propPath.get('value') as NodePath<Expr>;
    const problem = checkBindableExpression(value, comp);
    if (problem) return tryTracked(ref, comp, problem);
    return { kind: 'style', element, key: `style:${styleName}`, expr: value };
  }

  if (!isBindableProp(tag, name)) return tryTracked(ref, comp, deopt('R15', `"${name}" on <${tag}> is never bound directly (§7.3)`));
  const problem = checkBindableExpression(expr, comp);
  if (problem) return tryTracked(ref, comp, problem);
  return { kind: 'attr', element, key: name, expr };
}

/** A prop (or the only child) of a component element (R10, §9.1). */
function propRead(
  element: NodePath<BabelTypes.JSXElement>,
  key: string,
  expr: NodePath<Expr>,
  container: NodePath<BabelTypes.JSXExpressionContainer>,
  ref: NodePath,
  comp: Component,
): Read {
  if (!componentType(element.get('openingElement'), comp)) {
    return tryTracked(ref, comp, deopt('R10', 'component chosen at runtime'));
  }
  const problem = checkBindableExpression(expr, comp);
  if (problem) return tryTracked(ref, comp, problem);
  return { kind: 'prop', element, key, expr, container };
}

interface ComponentTypeInfo {
  /** The component as an expression, for a runtime acceptsSignal() check. */
  expr: Expr;
  /** Its module-level binding, when it has one. */
  binding: Binding | null;
}

/** A component element whose type is fixed: a module-level (or global) name, or a member of one. */
function componentType(opening: NodePath<BabelTypes.JSXOpeningElement>, comp: Component): ComponentTypeInfo | null {
  const t = comp.ctx.t;
  const toExpr = (n: BabelTypes.JSXOpeningElement['name']): Expr | null => {
    if (n.type === 'JSXIdentifier') return t.identifier(n.name);
    if (n.type === 'JSXMemberExpression') {
      const obj = toExpr(n.object);
      return obj ? t.memberExpression(obj, t.identifier(n.property.name)) : null;
    }
    return null;
  };
  let root = opening.node.name;
  while (root.type === 'JSXMemberExpression') root = root.object;
  if (root.type !== 'JSXIdentifier') return null;
  if (opening.node.name.type === 'JSXIdentifier' && !/^[A-Z_$]/.test(root.name)) return null;
  const binding = opening.scope.getBinding(root.name) ?? null;
  if (binding && !binding.scope.path.isProgram()) return null;
  if (binding && binding.constantViolations.length > 0) return null;
  const expr = toExpr(opening.node.name);
  if (!expr) return null;
  return { expr, binding: opening.node.name.type === 'JSXIdentifier' ? binding : null };
}

/** `{...} as T`, `{...} satisfies T`, `x!`, `(x)`: the value inside. */
function unwrapTS(expr: NodePath<Expr>): NodePath<Expr> {
  let cur: NodePath<Expr> = expr;
  while (TS_VALUE_WRAPPERS.has(cur.node.type) || cur.isParenthesizedExpression()) {
    cur = cur.get('expression') as NodePath<Expr>;
  }
  return cur;
}

/**
 * Can every child of this element be tracked by position? React renders one
 * DOM text node per text child and one node per host element, so a binding
 * can find each hole's text node. Fragments and components (unknown node
 * counts) and holes that cannot be re-evaluated rule it out.
 */
function textLayout(element: NodePath<BabelTypes.JSXElement>, comp: Component): TextLayout | null {
  const memo = comp.layoutMemo.get(element.node);
  if (memo !== undefined) return memo;
  const result = computeTextLayout(element, comp);
  comp.layoutMemo.set(element.node, result);
  return result;
}

function computeTextLayout(element: NodePath<BabelTypes.JSXElement>, comp: Component): TextLayout | null {
  const opening = element.get('openingElement');
  if (checkElement(opening, comp)) return null;
  if (opening.node.attributes.some((a) => a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier' && (a.name.name === 'children' || a.name.name === 'dangerouslySetInnerHTML'))) {
    return null;
  }
  const containers = new Map<BabelTypes.Node, NodePath<BabelTypes.JSXExpressionContainer>>();
  for (const child of element.get('children')) {
    if (child.isJSXExpressionContainer() && child.node.expression.type !== 'JSXEmptyExpression') {
      containers.set(child.node.expression, child);
    }
    if (child.isJSXSpreadChild() || child.isJSXFragment()) return null;
  }
  const built = comp.ctx.t.react.buildChildren(element.node);
  if (built.length < 2) return null;
  const layout: TextLayout = { parts: [], holes: [] };
  for (const node of built) {
    const container = containers.get(node);
    if (container) {
      const expr = container.get('expression') as NodePath<Expr>;
      if (checkBindableExpression(expr, comp)) return null;
      layout.parts.push(layout.holes.length);
      layout.holes.push({ container, expr });
    } else if (node.type === 'StringLiteral') {
      layout.parts.push('s');
    } else if (node.type === 'JSXElement' && node.openingElement.name.type === 'JSXIdentifier' && /^[a-z]/.test(node.openingElement.name.name)) {
      layout.parts.push('e');
    } else {
      return null;
    }
  }
  return layout;
}

function checkElement(opening: NodePath<BabelTypes.JSXOpeningElement>, comp: Component): Read | null {
  const seen = new Set<string>();
  for (const attr of opening.get('attributes')) {
    if (attr.isJSXSpreadAttribute()) return deopt('R13', 'element has a spread attribute');
    const name = attrName(attr as NodePath<BabelTypes.JSXAttribute>);
    if (!name) continue;
    if (seen.has(name)) return deopt('R15', `duplicate "${name}" attribute`);
    seen.add(name);
    if (name === 'is') return deopt('R15', 'customized built-in element');
    if (name === 'ref') {
      // The user's ref moves into useBind(..., ref), so it must be movable.
      const value = (attr as NodePath<BabelTypes.JSXAttribute>).get('value');
      if (!value.isJSXExpressionContainer()) return deopt('R15', 'string ref');
      const expr = value.get('expression');
      if (!expr.isExpression()) return deopt('R15', 'empty ref');
      const problem = checkBindableExpression(expr, comp);
      if (problem) return deopt('R15', `ref expression cannot move into a hook (${(problem as { reason: string }).reason})`);
    }
  }
  return null;
}

/**
 * Can `expr` be re-evaluated later, outside render, by a binding? It must be
 * free of JSX and side effects, every value it closes over must exist at the
 * hook insertion point and never be reassigned (§7.5), and any function in it
 * must be a callback run on the spot (`items.some(...)`), not a value that
 * escapes and would read signals untracked later.
 */
function checkBindableExpression(expr: NodePath<Expr>, comp: Component, allowScope?: NodePath): Read | null {
  let problem: Read | null = null;
  const fail = (rule: string, reason: string, p: NodePath) => {
    problem = deopt(rule, reason);
    p.stop();
  };
  const compScope = comp.fn.scope;

  const jsxReason = (p: NodePath) =>
    p.findParent((x) => {
      if (!x.isCallExpression()) return false;
      const callee = x.node.callee;
      return callee.type === 'MemberExpression' && callee.property.type === 'Identifier' && /^(map|flatMap)$/.test(callee.property.name);
    })
      ? 'renders a list this compiler cannot key (§10)'
      : 'chooses between elements';
  const fnVisit = (p: NodePath<BabelTypes.Function>) => {
    const parent = p.parentPath;
    const runsNow =
      (parent?.isCallExpression() || parent?.isNewExpression() || parent?.isOptionalCallExpression()) &&
      (parent.node as BabelTypes.CallExpression).arguments.includes(p.node as never);
    if (!runsNow) fail('R15', 'a function value escapes the expression', p);
  };
  const visitor = {
    JSXElement(p: NodePath) {
      fail('R11', jsxReason(p), p);
    },
    JSXFragment(p: NodePath) {
      fail('R11', jsxReason(p), p);
    },
    ArrowFunctionExpression: fnVisit,
    FunctionExpression: fnVisit,
    AssignmentExpression(p: NodePath) {
      fail('R15', 'expression has side effects', p);
    },
    UpdateExpression(p: NodePath) {
      fail('R15', 'expression has side effects', p);
    },
    AwaitExpression(p: NodePath) {
      fail('R15', 'await in a bound expression', p);
    },
    YieldExpression(p: NodePath) {
      fail('R15', 'yield in a bound expression', p);
    },
    UnaryExpression(p: NodePath<BabelTypes.UnaryExpression>) {
      if (p.node.operator === 'delete') fail('R15', 'expression has side effects', p);
    },
    ThisExpression(p: NodePath) {
      if (p.getFunctionParent()?.node === comp.fn.node) fail('R15', 'uses this', p);
    },
    CallExpression(p: NodePath<BabelTypes.CallExpression>) {
      const hook = hookCallee(p);
      if (hook) fail('R12', `calls ${hook}()`, p);
    },
    Identifier(p: NodePath<BabelTypes.Identifier>) {
      if (!p.isReferencedIdentifier()) return;
      const name = p.node.name;
      if (name === 'arguments') return fail('R15', 'uses arguments', p);
      const binding = p.scope.getBinding(name);
      if (!binding) return; // global
      if (comp.stateNames.has(name) && (binding.scope === comp.body.scope || binding.scope === compScope)) return;
      // Declared inside the expression itself (e.g. an arrow's parameter).
      if (isWithin(binding.scope.path, expr) || (allowScope && isWithin(binding.scope.path, allowScope))) return;
      if (binding.constantViolations.length > 0) return fail('R15', `"${name}" is reassigned`, p);
      if (binding.scope === compScope || binding.scope === comp.body.scope) {
        if (binding.kind === 'param' || binding.kind === 'hoisted') return;
        // Any top-level declaration is in scope where the hooks go. Binding
        // closures only run after render, by which point every value the
        // element's own expression read has been initialized.
        if (!topLevelStatement(binding.path, comp)) return fail('R15', `"${name}" is block-scoped`, p);
        return;
      }
      if (isAncestorScope(binding.scope, compScope)) return; // module or enclosing function
      fail('R15', `"${name}" is block-scoped`, p);
    },
  };
  // traverse() visits only descendants, so check the root node first.
  const rootVisit = (visitor as Record<string, ((p: NodePath<any>) => void) | undefined>)[expr.node.type];
  if (rootVisit) rootVisit(expr);
  if (!problem && !expr.isIdentifier()) expr.traverse(visitor as any);
  return problem;
}

function isWithin(path: NodePath, ancestor: NodePath): boolean {
  for (let p: NodePath | null = path; p; p = p.parentPath) if (p.node === ancestor.node) return true;
  return false;
}

function isAncestorScope(scope: Binding['scope'], of: Binding['scope']): boolean {
  for (let s = of.parent; s; s = s.parent) if (s === scope) return true;
  return false;
}

function topLevelStatement(path: NodePath, comp: Component): BabelTypes.Node | null {
  for (let p: NodePath | null = path; p; p = p.parentPath) {
    if (p.parentPath === comp.body) return p.node;
    if (p.node === comp.fn.node) return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Lists (§10)

/** Is a child position one whose children React renders as is (no component sees them)? */
function inHostContext(container: NodePath): boolean {
  let p = container.parentPath;
  while (p?.isJSXFragment()) p = p.parentPath;
  if (!p) return false;
  if (p.isJSXElement()) return !!isHostOpening(p.get('openingElement'));
  return true; // a fragment returned or assigned
}

function findMapSites(comp: Component): void {
  if (!comp.programStatement) return; // rows are hoisted next to the component
  comp.body.traverse({
    Function(p) {
      p.skip();
    },
    JSXExpressionContainer(container) {
      const site = mapSite(container, comp);
      if (site) {
        comp.maps.set(site.callback.node, site);
        comp.mapsByCall.set(site.call.node, site);
      }
    },
  });
}

function mapSite(container: NodePath<BabelTypes.JSXExpressionContainer>, comp: Component): MapSite | null {
  const call = container.get('expression');
  if (!call.isCallExpression()) return null;
  const callee = call.get('callee');
  if (!callee.isMemberExpression() || callee.node.computed) return null;
  const prop = callee.node.property;
  if (prop.type !== 'Identifier' || prop.name !== 'map') return null;
  const args = call.get('arguments');
  if (args.length !== 1) return null;
  const cb = args[0]!;
  if (!cb.isArrowFunctionExpression() && !cb.isFunctionExpression()) return null;
  if (cb.node.async || cb.node.generator || (cb.isFunctionExpression() && cb.node.id)) return null;
  const params = cb.node.params;
  if (params.length < 1 || params.length > 2 || !params.every((p) => p.type === 'Identifier')) return null;
  if (!inHostContext(container)) return null;

  // The callback returns one keyed element, from its only return.
  const body = cb.get('body');
  let ret: NodePath | null = null;
  if (body.isBlockStatement()) {
    const stmts = body.get('body');
    const last = stmts[stmts.length - 1];
    if (!last?.isReturnStatement()) return null;
    let returns = 0;
    body.traverse({
      Function(p) {
        p.skip();
      },
      ReturnStatement() {
        returns++;
      },
    });
    if (returns !== 1) return null;
    ret = last.get('argument') as NodePath;
  } else {
    ret = body;
  }
  while (ret?.isParenthesizedExpression()) ret = ret.get('expression');
  if (!ret?.isJSXElement()) return null;
  const root = ret;
  const keyAttr = root
    .get('openingElement')
    .get('attributes')
    .find((a) => a.isJSXAttribute() && attrName(a) === 'key') as NodePath<BabelTypes.JSXAttribute> | undefined;
  if (!keyAttr) return null;

  const itemName = (params[0] as BabelTypes.Identifier).name;
  const indexName = params[1] ? (params[1] as BabelTypes.Identifier).name : null;
  const isModuleLevel = (b: Binding) => b.scope.path.isProgram() || isAncestorScope(b.scope, comp.fn.scope);

  // The key depends only on the item, the index and module-level values.
  const keyValue = keyAttr.get('value');
  let keyOk = true;
  if (keyValue.isJSXExpressionContainer()) {
    const keyExpr = keyValue.get('expression');
    if (!keyExpr.isExpression()) return null;
    const visit = (p: NodePath<BabelTypes.Identifier>) => {
      if (!p.isReferencedIdentifier()) return;
      const b = p.scope.getBinding(p.node.name);
      if (!b || isWithin(b.scope.path, keyExpr) || b.scope.path.node === cb.node || isModuleLevel(b)) return;
      keyOk = false;
    };
    if (keyExpr.isIdentifier()) visit(keyExpr);
    else keyExpr.traverse({ Identifier: visit });
    if (keyOk && checkBindableExpression(keyExpr, comp, cb)) keyOk = false;
  } else if (!keyValue.isStringLiteral()) {
    keyOk = false;
  }
  if (!keyOk) return null;

  // What the callback closes over must be component-level and never reassigned.
  const captures: string[] = [];
  let ok = true;
  const visitRef = (p: NodePath<BabelTypes.Identifier | BabelTypes.JSXIdentifier>) => {
    if (!ok || !p.isReferencedIdentifier()) return;
    const name = p.node.name;
    if (name === 'arguments' && cb.isArrowFunctionExpression() && p.getFunctionParent()?.node === cb.node) {
      ok = false;
      return;
    }
    const b = p.scope.getBinding(name);
    if (!b || isWithin(b.scope.path, cb)) return;
    if (b.scope === comp.fn.scope || b.scope === comp.body.scope) {
      if (b.constantViolations.length > 0) ok = false;
      else if (!captures.includes(name)) captures.push(name);
      return;
    }
    if (isModuleLevel(b)) return;
    ok = false; // block-scoped inside the component
  };
  cb.traverse({
    Identifier: visitRef,
    JSXIdentifier: visitRef,
    ThisExpression(p) {
      if (cb.isArrowFunctionExpression() && p.getFunctionParent()?.node === cb.node) ok = false;
    },
    CallExpression(p) {
      if (hookCallee(p)) ok = false;
    },
  });
  if (!ok) return null;

  let usesIndex = false;
  if (indexName) {
    const b = cb.scope.getBinding(indexName);
    usesIndex = !!b && b.referencePaths.some((r) => !isWithin(r, keyAttr));
  }
  return {
    container,
    call,
    array: callee.get('object') as NodePath<Expr>,
    callback: cb,
    itemName,
    indexName,
    usesIndex,
    root,
    keyAttr,
    captures,
  };
}

// ---------------------------------------------------------------------------
// Emission

function signalNameFor(name: string, scope: NodePath['scope']): string {
  const base = `${name}$`;
  return scope.hasBinding(base) || scope.hasGlobal(base) ? scope.generateUid(base) : base;
}

/** Deep-clone `node`, replacing the nodes `replace` returns a replacement for. */
function cloneReplacing(t: T, node: BabelTypes.Node, replace: (node: BabelTypes.Node) => Expr | null): BabelTypes.Node {
  const r = replace(node);
  if (r) return r;
  const copy: Record<string, unknown> = { ...node };
  delete copy.leadingComments;
  delete copy.trailingComments;
  delete copy.innerComments;
  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    const value = (node as unknown as Record<string, unknown>)[key];
    if (Array.isArray(value)) {
      copy[key] = value.map((v) => (v && typeof v === 'object' && 'type' in v ? cloneReplacing(t, v, replace) : v));
    } else if (value && typeof value === 'object' && 'type' in value) {
      copy[key] = cloneReplacing(t, value as BabelTypes.Node, replace);
    }
  }
  if (copy.type === 'ObjectProperty' && copy.shorthand && (copy.value as BabelTypes.Node).type !== 'Identifier') {
    copy.shorthand = false;
  }
  return copy as unknown as BabelTypes.Node;
}

type Hook = { index: number; node: BabelTypes.Statement };

/** How a map site becomes a row component. */
interface RowPlan {
  each: Expr;
  /** The row function's props pattern. */
  pattern: BabelTypes.ObjectProperty[];
  /** The props $For passes every row. */
  bag: BabelTypes.ObjectProperty[];
  signalProps: Set<string>;
}

function emit(comp: Component, sources: Source[]): ComponentReport[][] {
  const { t, runtime } = comp.ctx;
  const scope = comp.body.scope;
  const fine = sources.filter((s) => s.fineGrained);

  const signalOf = new Map<BabelTypes.Node, Source>();
  for (const s of fine) {
    if (s.kind !== 'prop' && !s.folded) s.signalName = signalNameFor(s.name, scope);
    for (const { ref } of s.reads) signalOf.set(ref.node, s);
  }
  /** A tracked (get) or untracked (peek) read of a fine-grained source. */
  const member = (s: Source, method: 'get' | 'peek'): Expr => {
    if (s.kind !== 'prop') return t.callExpression(t.memberExpression(t.identifier(s.signalName), t.identifier(method)), []);
    const read = t.callExpression(runtime.get(method === 'get' ? 'readProp' : 'peekProp'), [t.identifier(s.name)]);
    return s.propDefault ? t.callExpression(runtime.get('orDefault'), [read, t.cloneNode(s.propDefault)]) : read;
  };
  /** The source as something a signal-aware child accepts: the signal, or a prop as it arrived. */
  const signalValue = (s: Source): Expr | null => {
    if (s.kind !== 'prop') return t.identifier(s.signalName);
    return s.propDefault ? null : t.identifier(s.name);
  };
  const readsSource = (node: BabelTypes.Node, s: Source): boolean => {
    let found = false;
    cloneReplacing(t, node, (n) => {
      if (n.type === 'Identifier' && signalOf.get(n) === s) found = true;
      return null;
    });
    return found;
  };
  /**
   * In a row component, `rowValue === captured` (the selected row) becomes
   * is(captured, rowValue): when the selection moves, only the two rows whose
   * comparison changes re-run, instead of every row.
   */
  const isCapturedSignal = (node: BabelTypes.Node): Source | null => {
    const s = node.type === 'Identifier' ? signalOf.get(node) : undefined;
    return s && s.kind === 'prop' && !s.propDefault && s.propKey !== '$item' && s.propKey !== '$index' ? s : null;
  };
  const selector = (node: BabelTypes.Node): Expr | null => {
    // `captured[key](…)` is a method call: keep `this`, read the object whole.
    if (comp.row && node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.computed) {
      const s = isCapturedSignal(node.callee.object);
      if (s) {
        return t.callExpression(
          t.memberExpression(member(s, 'get'), cloneWithGet(node.callee.property as Expr), true),
          node.arguments.map((a) => cloneWithGet(a as Expr)),
        );
      }
    }
    // In a row, `captured[rowValue]` (a form's values[field]) becomes
    // pick(captured, rowValue): a change reaches only the rows whose entry changed.
    if (comp.row && node.type === 'MemberExpression' && node.computed) {
      const s = isCapturedSignal(node.object);
      if (s && !readsSource(node.property, s)) {
        return t.callExpression(runtime.get('pick'), [t.identifier(s.name), cloneWithGet(node.property as Expr)]);
      }
    }
    if (!comp.row || node.type !== 'BinaryExpression' || (node.operator !== '===' && node.operator !== '!==')) return null;
    const sides = [node.left, node.right] as BabelTypes.Node[];
    for (let i = 0; i < 2; i++) {
      const side = sides[i]!;
      const s = side.type === 'Identifier' ? signalOf.get(side) : undefined;
      if (!s || s.kind !== 'prop' || s.propDefault || s.propKey === '$item' || s.propKey === '$index') continue;
      const other = sides[1 - i]! as Expr;
      if (readsSource(other, s)) continue;
      const call = t.callExpression(runtime.get('is'), [t.identifier(s.name), cloneWithGet(other)]);
      return node.operator === '===' ? call : t.unaryExpression('!', call);
    }
    return null;
  };
  const cloneWithGet = (expr: Expr): Expr =>
    cloneReplacing(t, expr, (n) => {
      if (n.type === 'Identifier') {
        const s = signalOf.get(n);
        if (s?.folded) return cloneWithGet(s.init!.node);
        return s ? member(s, 'get') : null;
      }
      return selector(n);
    }) as Expr;
  /** The committed value of an expression, for a render value: every source peeked. */
  const cloneWithPeek = (expr: Expr): Expr =>
    cloneReplacing(t, expr, (n) => {
      if (n.type !== 'Identifier') return null;
      const s = signalOf.get(n);
      if (s?.folded) return cloneWithPeek(s.init!.node);
      return s ? member(s, 'peek') : null;
    }) as Expr;
  const computedOf = (expr: Expr) => t.callExpression(runtime.get('useComputed'), [t.arrowFunctionExpression([], cloneWithGet(expr))]);
  const constDecl = (id: BabelTypes.Identifier | BabelTypes.ArrayPattern, init: Expr) =>
    t.variableDeclaration('const', [t.variableDeclarator(id, init)]);

  // 1. Plan: group bindings by element, collect text holes, props, lists and tracked reads.
  const elements = new Map<
    BabelTypes.Node,
    {
      element: NodePath<BabelTypes.JSXElement>;
      entries: Map<string, NodePath<Expr>>;
      textContainer?: NodePath<BabelTypes.JSXExpressionContainer>;
      layout?: TextLayout;
    }
  >();
  const textHoles: { container: NodePath<BabelTypes.JSXExpressionContainer>; s: Source }[] = [];
  const textExprs = new Map<BabelTypes.Node, { container: NodePath<BabelTypes.JSXExpressionContainer>; expr: NodePath<Expr> }>();
  const peekRefs: { ref: NodePath<BabelTypes.Identifier>; s: Source }[] = [];
  const propElements = new Map<
    BabelTypes.Node,
    { element: NodePath<BabelTypes.JSXElement>; entries: Map<string, { expr: NodePath<Expr>; container: NodePath<BabelTypes.JSXExpressionContainer> }> }
  >();
  const sites = new Set<MapSite>();
  const tracked = new Map<BabelTypes.Node, NodePath<Expr>>();

  for (const s of fine) {
    for (const { ref, read } of s.reads) {
      switch (read.kind) {
        case 'text':
          if (s.kind === 'prop') textExprs.set(read.container.node, { container: read.container, expr: read.container.get('expression') as NodePath<Expr> });
          else textHoles.push({ container: read.container, s });
          break;
        case 'textExpr':
          textExprs.set(read.container.node, { container: read.container, expr: read.expr });
          break;
        case 'attr':
        case 'style':
        case 'content':
        case 'textNode': {
          let group = elements.get(read.element.node);
          if (!group) elements.set(read.element.node, (group = { element: read.element, entries: new Map() }));
          if (read.kind === 'textNode') {
            if (!group.layout) {
              group.layout = read.layout;
              read.layout.holes.forEach((h, i) => group!.entries.set(`#${i}`, h.expr));
            }
          } else if (read.kind === 'content') {
            group.entries.set('#text', read.expr);
            group.textContainer = read.container;
          } else {
            group.entries.set(read.key, read.expr);
          }
          peekRefs.push({ ref, s });
          break;
        }
        case 'prop': {
          let group = propElements.get(read.element.node);
          if (!group) propElements.set(read.element.node, (group = { element: read.element, entries: new Map() }));
          group.entries.set(read.key, { expr: read.expr, container: read.container });
          break;
        }
        case 'capture':
        case 'each':
          sites.add(read.site);
          break;
        case 'tracked':
          tracked.set(read.expr.node, read.expr);
          break;
        case 'snapshot':
          peekRefs.push({ ref, s });
          break;
      }
    }
  }

  // Derived values (R5): their computeds, cloned before anything is mutated.
  const derivedInits = new Map<Source, Expr>();
  for (const s of fine) if (s.kind === 'derived' && !s.folded) derivedInits.set(s, computedOf(s.init!.node));

  // 2. Hook declarations, built from the untouched expressions. Each goes
  // before the top-level statement that holds its element (so the element can
  // reference it), and never after the first statement that may return.
  const hooks: Hook[] = [];
  const hookIndex = (path: NodePath) => hookIndexOf(path, comp);
  // One useBind per hook position (normally one per component): each bound
  // element is a group, its ref is `_b[i]`, and its vdom values go through the
  // shared epoch `_e`.
  const elementRefs = new Map<BabelTypes.Node, Expr>();
  const elementEpochs = new Map<BabelTypes.Node, BabelTypes.Identifier>();
  const bindCalls = new Map<number, { refs: BabelTypes.Identifier[]; epoch: BabelTypes.Identifier; groups: BabelTypes.ObjectExpression[] }>();
  for (const [node, { element, entries, layout }] of elements) {
    const index = hookIndex(element);
    let call = bindCalls.get(index);
    if (!call) {
      call = { refs: [], epoch: t.identifier(scope.generateUid('e')), groups: [] };
      bindCalls.set(index, call);
    }
    const refAttr = element.get('openingElement').get('attributes').find(
      (a) => a.isJSXAttribute() && attrName(a) === 'ref',
    ) as NodePath<BabelTypes.JSXAttribute> | undefined;
    const userRef = refAttr ? ((refAttr.node.value as BabelTypes.JSXExpressionContainer).expression as Expr) : null;
    const props: BabelTypes.ObjectProperty[] = Array.from(entries, ([key, expr]) =>
      t.objectProperty(t.isValidIdentifier(key) ? t.identifier(key) : t.stringLiteral(key), t.arrowFunctionExpression([], cloneWithGet(expr.node))),
    );
    if (userRef) props.push(t.objectProperty(t.identifier('$ref'), t.cloneNode(userRef, true)));
    if (layout) {
      props.push(
        t.objectProperty(
          t.identifier('$layout'),
          t.arrayExpression(layout.parts.map((p) => (typeof p === 'number' ? t.numericLiteral(p) : t.stringLiteral(p)))),
        ),
      );
    }
    const ref = t.identifier(scope.generateUid('b'));
    call.refs.push(ref);
    elementRefs.set(node, ref);
    elementEpochs.set(node, call.epoch);
    call.groups.push(t.objectExpression(props));
  }
  for (const [index, { refs, epoch, groups }] of bindCalls) {
    hooks.push({
      index,
      node: constDecl(t.arrayPattern([epoch, ...refs]), t.callExpression(runtime.get('useBind'), [t.arrayExpression(groups)])),
    });
  }
  const textExprIds = new Map<BabelTypes.Node, BabelTypes.Identifier>();
  for (const [node, { container, expr }] of textExprs) {
    const id = t.identifier(scope.generateUid('t'));
    hooks.push({ index: hookIndex(container), node: constDecl(id, computedOf(expr.node)) });
    textExprIds.set(node, id);
  }

  // Props to components (R10): the signal (or a computed of the expression),
  // or, for a child that does not accept it, the value, tracked.
  const propValues = new Map<NodePath<BabelTypes.JSXExpressionContainer>, Expr>();
  for (const { element, entries } of propElements.values()) {
    const info = componentType(element.get('openingElement'), comp)!;
    const known = info.binding ? comp.ctx.known.get(info.binding) : undefined;
    const index = hookIndex(element);
    for (const [key, { expr, container }] of entries) {
      const bare = expr.isIdentifier() ? signalOf.get(expr.node) : undefined;
      let sig: Expr | null = bare ? signalValue(bare) : null;
      if (!sig) {
        const id = t.identifier(scope.generateUid('p'));
        hooks.push({ index, node: constDecl(id, computedOf(expr.node)) });
        sig = id;
      }
      let value: Expr;
      if (known === undefined) {
        const accepts = t.identifier(scope.generateUid('a'));
        const v = t.identifier(scope.generateUid('v'));
        hooks.push({ index, node: constDecl(accepts, t.callExpression(runtime.get('acceptsSignal'), [t.cloneNode(info.expr), t.stringLiteral(key)])) });
        hooks.push({ index, node: constDecl(v, t.callExpression(runtime.get('useTracked'), [t.cloneNode(sig), t.unaryExpression('!', t.cloneNode(accepts))])) });
        value = t.conditionalExpression(t.cloneNode(accepts), t.cloneNode(sig), t.callExpression(runtime.get('unwrapTracked'), [t.cloneNode(v)]));
      } else if (known?.has(key)) {
        value = sig;
      } else {
        const v = t.identifier(scope.generateUid('v'));
        hooks.push({ index, node: constDecl(v, t.callExpression(runtime.get('useTracked'), [t.cloneNode(sig)])) });
        value = t.callExpression(runtime.get('unwrapTracked'), [t.cloneNode(v)]);
      }
      propValues.set(container, value);
    }
  }

  // Narrow tracking: a computed of the expression, read as a value.
  const trackedIds = new Map<NodePath<Expr>, BabelTypes.Identifier>();
  const fineNames = new Set(fine.map((s) => s.name));
  for (const expr of tracked.values()) {
    if (!readsAny(expr, fineNames)) continue;
    const id = t.identifier(scope.generateUid('t'));
    hooks.push({
      index: hookIndex(expr),
      node: constDecl(id, t.callExpression(runtime.get('useTrackedComputed'), [t.arrowFunctionExpression([], cloneWithGet(expr.node))])),
    });
    trackedIds.set(expr, id);
  }

  // Lists: the array as a signal (or a computed) when it reads fine-grained
  // sources, and the row's props: what the callback closed over, fine-grained
  // sources as signals and everything else as values.
  const sitePlans = new Map<MapSite, RowPlan>();
  const byName = new Map(sources.map((s) => [s.name, s]));
  for (const site of sites) {
    const signalProps = new Set<string>();
    let each: Expr;
    if (!readsAny(site.array, fineNames)) each = site.array.node;
    else {
      signalProps.add('$item');
      if (site.usesIndex) signalProps.add('$index');
      const bare = site.array.isIdentifier() ? signalOf.get(site.array.node) : undefined;
      const sig = bare ? signalValue(bare) : null;
      if (sig) each = sig;
      else {
        const id = t.identifier(scope.generateUid('l'));
        hooks.push({ index: hookIndex(site.container), node: constDecl(id, computedOf(site.array.node)) });
        each = id;
      }
    }
    const pattern: BabelTypes.ObjectProperty[] = [t.objectProperty(t.identifier('$item'), t.identifier(site.itemName))];
    if (site.usesIndex && site.indexName) pattern.push(t.objectProperty(t.identifier('$index'), t.identifier(site.indexName)));
    const bag: BabelTypes.ObjectProperty[] = [];
    for (const c of site.captures) {
      const key = c === 'key' || c === 'ref' || c === 'children' || c.startsWith('$') ? `$c_${c}` : c;
      pattern.push(t.objectProperty(t.identifier(key), t.identifier(c), false, key === c));
      const s = byName.get(c);
      let value: Expr = t.identifier(c);
      if (s && s.fineGrained) {
        const sig = signalValue(s);
        if (sig) value = sig;
        else {
          const id = t.identifier(scope.generateUid('c'));
          hooks.push({ index: hookIndex(site.container), node: constDecl(id, t.callExpression(runtime.get('useComputed'), [t.arrowFunctionExpression([], member(s, 'get'))])) });
          value = id;
        }
        signalProps.add(key);
      }
      bag.push(t.objectProperty(t.identifier(key), value));
    }
    sitePlans.set(site, { each, pattern, bag, signalProps });
  }

  // 3. Rewrite reads in place. Bound attributes and handlers read the committed value.
  for (const { ref, s } of peekRefs) {
    const parent = ref.parentPath;
    if (parent?.isObjectProperty() && parent.node.shorthand) parent.node.shorthand = false;
    ref.replaceWith(s.folded ? cloneWithPeek(s.init!.node) : member(s, 'peek'));
  }
  const textLeaf = (s: Expr) =>
    t.jsxElement(
      t.jsxOpeningElement(runtime.getComponent('$Text'), [t.jsxAttribute(t.jsxIdentifier('s'), t.jsxExpressionContainer(s))], true),
      null,
      [],
    );
  for (const { container, s } of textHoles) container.replaceWith(textLeaf(t.identifier(s.signalName)));
  for (const [node, { container }] of textExprs) container.replaceWith(textLeaf(t.cloneNode(textExprIds.get(node)!)));
  for (const [container, value] of propValues) container.node.expression = value;
  // Tracked values are computed at the hook but thrown (if computing them
  // threw) only where the expression was, which may sit behind a condition.
  for (const [expr, id] of trackedIds) expr.replaceWith(t.callExpression(runtime.get('unwrapTracked'), [t.cloneNode(id)]));

  // Every vdom value of a bound element goes through bound(epoch, value), so
  // it is recomputed (even when React Compiler cached it) whenever the DOM
  // may hold something newer, e.g. when a key change remounts the element.
  const wrapped = new Set<BabelTypes.Node>();
  const wrap = (path: NodePath<Expr>, epoch: BabelTypes.Identifier) => {
    if (wrapped.has(path.node)) return;
    const node = t.callExpression(runtime.get('bound'), [t.cloneNode(epoch), path.node]);
    wrapped.add(node);
    path.replaceWith(node);
  };
  for (const [node, { entries, textContainer, layout }] of elements) {
    const epoch = elementEpochs.get(node)!;
    const containers = textContainer ? [textContainer] : layout ? layout.holes.map((h) => h.container) : [];
    for (const container of containers) {
      container.node.expression = t.callExpression(runtime.get('bound'), [t.cloneNode(epoch), container.node.expression as Expr]);
    }
    for (const [key, expr] of entries) if (!key.startsWith('#')) wrap(expr, epoch);
  }

  // 4. Attach binding refs (useBind merged in any user ref).
  for (const [node, { element }] of elements) {
    const bindRef = elementRefs.get(node)!;
    const opening = element.get('openingElement');
    const existing = opening.get('attributes').find((a) => a.isJSXAttribute() && attrName(a) === 'ref') as
      | NodePath<BabelTypes.JSXAttribute>
      | undefined;
    if (existing) {
      // The user's ref was passed to useBind, which returns the merged ref.
      (existing.node.value as BabelTypes.JSXExpressionContainer).expression = t.cloneNode(bindRef, true);
    } else {
      opening.pushContainer('attributes', t.jsxAttribute(t.jsxIdentifier('ref'), t.jsxExpressionContainer(t.cloneNode(bindRef, true))));
    }
  }

  // 5. Fine-grained useState calls become useSignalState, derived consts computeds.
  for (const s of fine) {
    if (s.kind === 'state') {
      s.call!.node.callee = runtime.get('useSignalState');
      const pattern = s.declarator!.node.id as BabelTypes.ArrayPattern;
      pattern.elements[0] = t.identifier(s.signalName);
    } else if (s.kind === 'derived' && !s.folded) {
      s.declarator!.node.id = t.identifier(s.signalName);
      s.declarator!.node.init = derivedInits.get(s)!;
    }
  }

  // Row components: props that may be signals but are read on the render path.
  const trackedProps = sources.filter((s) => s.track);
  if (trackedProps.length) {
    const param = comp.fn.node.params[0] as BabelTypes.ObjectPattern;
    const raws: Expr[] = [];
    for (const s of trackedProps) {
      const raw = scope.generateUid(s.name);
      for (const prop of param.properties) {
        if (prop.type === 'ObjectProperty' && prop.value.type === 'Identifier' && prop.value.name === s.name) {
          prop.value = t.identifier(raw);
          prop.shorthand = false;
        }
      }
      raws.push(t.identifier(raw));
    }
    // First: hooks below may read these values during render.
    hooks.unshift({
      index: 0,
      node: constDecl(t.arrayPattern(trackedProps.map((s) => t.identifier(s.name))), t.callExpression(runtime.get('useSignalProps'), raws)),
    });
  }

  // 6. Insert hooks. comp.statements still holds the original statement paths.
  hooks.sort((a, b) => a.index - b.index);
  const byIndex = new Map<number, BabelTypes.Statement[]>();
  for (const h of hooks) {
    const list = byIndex.get(h.index) ?? [];
    list.push(h.node);
    byIndex.set(h.index, list);
  }
  for (const [index, nodes] of byIndex) {
    const anchor = comp.statements[index];
    if (anchor) anchor.insertBefore(nodes);
    else comp.body.pushContainer('body', nodes);
  }
  // Folded derived values live on in their binding: their consts go (after
  // the hooks, which are anchored to the original statements).
  for (const s of fine) if (s.folded) s.declarator!.remove();

  // 7. Optionally commit signal updates synchronously at the end of host
  // event handlers (§6.4; see Options.batchHandlers for why it is opt-in).
  if (comp.ctx.options.batchHandlers) {
    comp.fn.traverse({
      Function(p) {
        if (comp.maps.has(p.node)) p.skip(); // the row component wraps its own
      },
      JSXAttribute(attr) {
        const name = attrName(attr);
        if (!name || !isEventName(name)) return;
        const opening = attr.parentPath as NodePath<BabelTypes.JSXOpeningElement>;
        if (!isHostOpening(opening)) return;
        const value = attr.node.value;
        if (value?.type !== 'JSXExpressionContainer' || value.expression.type === 'JSXEmptyExpression') return;
        const expr = value.expression;
        if (expr.type === 'CallExpression' && expr.callee.type === 'Identifier' && expr.callee.name === runtime.get('batchedHandler').name) return;
        value.expression = t.callExpression(runtime.get('batchedHandler'), [expr]);
      },
    });
  }

  // 8. Lift list callbacks into row components and compile those.
  const rows: ComponentReport[][] = [];
  for (const site of sites) rows.push(hoistRow(comp, site, sitePlans.get(site)!));
  return rows;
}

/**
 * Turn `{array.map((item, i) => <Row key={k}>…</Row>)}` into
 *
 *     function Parent$Row0({ $item: item, $index: i, a, b }) { return <Row>…</Row>; }
 *     const Parent$Row0$ = rowComponent(Parent$Row0, ['$item', 'a']);
 *     const Parent$Row0$key = (item, i) => k;
 *     … <$For each={array$} getKey={Parent$Row0$key} row={Parent$Row0$} props={{ a: a$, b }} />
 *
 * Values the callback closed over become props: fine-grained sources as
 * signals, everything else as values. The row is then compiled like any
 * component, with those props as its sources.
 */
function hoistRow(comp: Component, site: MapSite, plan: RowPlan): ComponentReport[] {
  const { t, runtime, program } = comp.ctx;
  const { each, pattern: patternProps, bag, signalProps } = plan;

  let n = 0;
  let name = `${comp.name}$Row${n}`;
  while (program.scope.hasBinding(name) || program.scope.hasBinding(`${name}$`)) name = `${comp.name}$Row${++n}`;
  const memoName = `${name}$`;
  const keyName = `${name}$key`;

  // The row's body: the callback's, with the key moved to $For.
  const keyValue = site.keyAttr.node.value!;
  const keyExpr = keyValue.type === 'JSXExpressionContainer' ? (keyValue.expression as Expr) : (keyValue as BabelTypes.StringLiteral);
  site.keyAttr.remove();
  const cbBody = site.callback.node.body;
  const body = cbBody.type === 'BlockStatement' ? cbBody : t.blockStatement([t.returnStatement(cbBody)]);
  const rowFn = t.functionDeclaration(t.identifier(name), [t.objectPattern(patternProps)], body);
  const keyParams = [t.identifier(site.itemName), ...(site.indexName ? [t.identifier(site.indexName)] : [])];
  const decls: BabelTypes.Statement[] = [
    rowFn,
    t.variableDeclaration('const', [
      t.variableDeclarator(
        t.identifier(memoName),
        t.callExpression(runtime.get('rowComponent'), [t.identifier(name), t.arrayExpression([...signalProps].map((p) => t.stringLiteral(p)))]),
      ),
    ]),
    t.variableDeclaration('const', [t.variableDeclarator(t.identifier(keyName), t.arrowFunctionExpression(keyParams, keyExpr))]),
  ];

  const forAttrs = [
    t.jsxAttribute(t.jsxIdentifier('each'), t.jsxExpressionContainer(each)),
    t.jsxAttribute(t.jsxIdentifier('getKey'), t.jsxExpressionContainer(t.identifier(keyName))),
    t.jsxAttribute(t.jsxIdentifier('row'), t.jsxExpressionContainer(t.identifier(memoName))),
  ];
  if (bag.length) forAttrs.push(t.jsxAttribute(t.jsxIdentifier('props'), t.jsxExpressionContainer(t.objectExpression(bag))));
  if (site.usesIndex) forAttrs.push(t.jsxAttribute(t.jsxIdentifier('index')));
  site.container.replaceWith(t.jsxElement(t.jsxOpeningElement(runtime.getComponent('$For'), forAttrs, true), null, []));

  const anchor = comp.programStatement!;
  const inserted = anchor.insertAfter(decls) as NodePath[];
  for (const p of inserted) program.scope.registerDeclaration(p);
  const fnPath = inserted[0] as NodePath<BabelTypes.FunctionDeclaration>;
  fnPath.scope.crawl();

  const found: FoundComponent = { name, fn: fnPath, markAfter: null, markName: null };
  const analysis = analyzeComponent(comp.ctx, found, { signalProps, parent: comp.name });
  if (!analysis) {
    return [{ name, line: line(site.callback).line, changed: true, signals: [], rowOf: comp.name }];
  }
  analysis.report.line = site.callback.node.loc?.start.line ?? analysis.report.line;
  const reports = emitComponent(analysis);
  reports[0]!.changed = true;
  reports[0]!.signalProps = [...signalProps];
  if (inlineRow(comp, fnPath, inserted[1] as NodePath<BabelTypes.VariableDeclaration>, name)) reports[0]!.inlined = true;
  return reports;
}

/**
 * A row whose compiled body is only computeds and `return <Child … />`, for a
 * child of this module that accepts what it is given, needs no component of
 * its own: it becomes a props factory and $For renders Child directly.
 *
 *     const List$Row0$props = ({ $item: item, sel }) => {
 *       const _p = computed(() => is(sel, readProp(item).id));
 *       return { item, selected: _p };
 *     };
 *     … <$For … component={Row} rowProps={List$Row0$props} />
 */
function inlineRow(
  comp: Component,
  fnPath: NodePath<BabelTypes.FunctionDeclaration>,
  memoDecl: NodePath<BabelTypes.VariableDeclaration>,
  name: string,
): boolean {
  const { t, runtime } = comp.ctx;
  const body = fnPath.node.body.body;
  const last = body[body.length - 1];
  if (!last || last.type !== 'ReturnStatement' || last.argument?.type !== 'JSXElement') return false;
  const el = last.argument;
  if (el.children.length > 0 || el.openingElement.name.type !== 'JSXIdentifier') return false;
  const tag = el.openingElement.name.name;
  const binding = fnPath.scope.getBinding(tag);
  if (!binding || !binding.scope.path.isProgram() || !comp.ctx.known.get(binding)) return false;
  const useComputedName = runtime.get('useComputed').name;
  const consts: BabelTypes.Statement[] = [];
  for (const stmt of body.slice(0, -1)) {
    if (stmt.type !== 'VariableDeclaration' || stmt.declarations.length !== 1) return false;
    const init = stmt.declarations[0]!.init;
    if (!init || init.type !== 'CallExpression' || init.callee.type !== 'Identifier' || init.callee.name !== useComputedName) return false;
    consts.push(stmt);
  }
  const props: BabelTypes.ObjectProperty[] = [];
  for (const attr of el.openingElement.attributes) {
    if (attr.type !== 'JSXAttribute' || attr.name.type !== 'JSXIdentifier' || attr.name.name === 'ref' || attr.name.name === 'key') return false;
    const v = attr.value;
    const value: Expr | null = !v
      ? t.booleanLiteral(true)
      : v.type === 'StringLiteral'
        ? v
        : v.type === 'JSXExpressionContainer' && v.expression.type !== 'JSXEmptyExpression'
          ? v.expression
          : null;
    if (!value) return false;
    const key = attr.name.name;
    props.push(t.objectProperty(t.isValidIdentifier(key) ? t.identifier(key) : t.stringLiteral(key), value));
  }
  for (const stmt of consts) {
    const init = (stmt as BabelTypes.VariableDeclaration).declarations[0]!.init as BabelTypes.CallExpression;
    init.callee = runtime.get('computed');
  }
  const factory = t.arrowFunctionExpression(fnPath.node.params, t.blockStatement([...consts, t.returnStatement(t.objectExpression(props))]));
  memoDecl.replaceWith(t.variableDeclaration('const', [t.variableDeclarator(t.identifier(`${name}$props`), factory)]));
  fnPath.remove();
  // Point $For at the child and the factory.
  comp.ctx.program.traverse({
    JSXAttribute(attr) {
      if (attr.node.name.type !== 'JSXIdentifier' || attr.node.name.name !== 'row') return;
      const v = attr.node.value;
      if (v?.type !== 'JSXExpressionContainer' || v.expression.type !== 'Identifier' || v.expression.name !== `${name}$`) return;
      attr.replaceWithMultiple([
        t.jsxAttribute(t.jsxIdentifier('component'), t.jsxExpressionContainer(t.identifier(tag))),
        t.jsxAttribute(t.jsxIdentifier('rowProps'), t.jsxExpressionContainer(t.identifier(`${name}$props`))),
      ]);
      attr.stop();
    },
  });
  return true;
}
