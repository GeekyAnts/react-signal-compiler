/**
 * Finding components (SPEC §7.1 step 1): functions whose name starts with a
 * capital letter, declared directly or wrapped in memo/forwardRef.
 */
import type { NodePath } from '@babel/core';
import type * as BabelTypes from '@babel/types';

export interface FoundComponent {
  name: string;
  fn: NodePath<BabelTypes.FunctionDeclaration | BabelTypes.FunctionExpression | BabelTypes.ArrowFunctionExpression>;
  /** Program-level statement after which `markSignalAware(<markName>)` can go. */
  markAfter: NodePath<BabelTypes.Statement> | null;
  markName: string | null;
}

const isComponentName = (name: string) => /^[A-Z]/.test(name);

/** Is `callee` React's memo/forwardRef (imported or via the React namespace)? */
function isWrapper(callee: NodePath, t: typeof BabelTypes): boolean {
  const names = ['memo', 'forwardRef'];
  if (callee.isIdentifier()) {
    return names.includes(importedName(callee, 'react') ?? '');
  }
  if (callee.isMemberExpression() && !callee.node.computed) {
    const obj = callee.get('object');
    const prop = callee.node.property;
    return (
      obj.isIdentifier() &&
      isReactNamespace(obj) &&
      t.isIdentifier(prop) &&
      names.includes(prop.name)
    );
  }
  return false;
}

/** If `id` is bound by `import { x as id } from source`, return x. */
export function importedName(id: NodePath<BabelTypes.Identifier>, source: string): string | null {
  const binding = id.scope.getBinding(id.node.name);
  if (!binding || binding.kind !== 'module') return null;
  const spec = binding.path;
  if (!spec.isImportSpecifier()) return null;
  const decl = spec.parentPath;
  if (!decl?.isImportDeclaration() || decl.node.source.value !== source) return null;
  const imported = spec.node.imported;
  return imported.type === 'Identifier' ? imported.name : imported.value;
}

/** Is `id` bound to `import React from 'react'` or `import * as React from 'react'`? */
export function isReactNamespace(id: NodePath<BabelTypes.Identifier>): boolean {
  const binding = id.scope.getBinding(id.node.name);
  if (!binding || binding.kind !== 'module') return false;
  const spec = binding.path;
  if (!spec.isImportDefaultSpecifier() && !spec.isImportNamespaceSpecifier()) return false;
  const decl = spec.parentPath;
  return !!decl?.isImportDeclaration() && decl.node.source.value === 'react';
}

function programStatement(path: NodePath): NodePath<BabelTypes.Statement> | null {
  const stmt = path.getStatementParent();
  if (!stmt) return null;
  let cur: NodePath = stmt;
  if (cur.parentPath?.isExportNamedDeclaration() || cur.parentPath?.isExportDefaultDeclaration()) {
    cur = cur.parentPath;
  }
  return cur.parentPath?.isProgram() ? (cur as NodePath<BabelTypes.Statement>) : null;
}

export function findComponents(program: NodePath<BabelTypes.Program>, t: typeof BabelTypes): FoundComponent[] {
  const found: FoundComponent[] = [];
  program.traverse({
    FunctionDeclaration(path) {
      const id = path.node.id;
      if (!id || !isComponentName(id.name) || path.node.async || path.node.generator) return;
      const markAfter = programStatement(path);
      found.push({ name: id.name, fn: path, markAfter, markName: markAfter ? id.name : null });
    },
    VariableDeclarator(path) {
      const id = path.get('id');
      if (!id.isIdentifier() || !isComponentName(id.node.name)) return;
      let init = path.get('init');
      if (init.isCallExpression() && isWrapper(init.get('callee'), t)) {
        init = init.get('arguments')[0] as typeof init;
      }
      if (!init || !(init.isArrowFunctionExpression() || init.isFunctionExpression())) return;
      if (init.node.async || init.node.generator) return;
      const markAfter = path.parentPath.isVariableDeclaration() && path.parentPath.node.kind === 'const'
        ? programStatement(path)
        : null;
      found.push({ name: id.node.name, fn: init, markAfter, markName: markAfter ? id.node.name : null });
    },
  });
  return found;
}
