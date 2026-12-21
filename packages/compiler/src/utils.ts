import type * as BabelTypes from '@babel/types';

export interface ResolvedOptions {
  include: RegExp[] | null;
  exclude: RegExp[];
  callbackIdentity: 'stable' | 'strict';
  batchHandlers: boolean;
  report: 'off' | 'summary' | 'verbose';
  runtimeModule: string;
}

export interface RuntimeNames {
  get(name: string): BabelTypes.Identifier;
  getComponent(name: string): BabelTypes.JSXIdentifier;
}

export function hasDirective(
  node: { directives?: BabelTypes.Directive[] | null },
  value: string,
): boolean {
  return !!node.directives?.some((d) => d.value.value === value);
}

export function hasComment(node: BabelTypes.Node | null | undefined, tag: string): boolean {
  return !!node?.leadingComments?.some((c) => c.value.includes(tag));
}
