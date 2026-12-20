/**
 * Limits on what one GraphQL request may ask for (Phase 6.2, OWASP A06 / A02).
 *
 * The app's own largest operation is about 390 lexical tokens, 5 levels deep, with 3 top-level
 * fields (measured from frontend/src/gql in Phase 6). The limits leave ample room for that and
 * stop documents built to exhaust the server: deeply nested selections, thousands of aliases, or
 * huge documents that cost CPU before validation even starts.
 */
import {
  GraphQLError,
  Kind,
  type ASTVisitor,
  type FragmentDefinitionNode,
  type SelectionSetNode,
  type ValidationContext,
} from 'graphql';

export const GRAPHQL_LIMITS = {
  /** Lexical tokens in one document (checked while parsing). */
  maxTokens: 2000,
  /** Nested field levels, following fragments. Introspection (__schema, __type) is exempt. */
  maxDepth: 10,
  /** Top-level fields in one operation, aliases included. */
  maxRootFields: 20,
} as const;

function depthOf(set: SelectionSetNode | undefined, fragments: Record<string, FragmentDefinitionNode>, seen: Set<string>): number {
  if (!set) return 0;
  let max = 0;
  for (const sel of set.selections) {
    if (sel.kind === Kind.FIELD) {
      if (sel.name.value.startsWith('__')) continue;
      max = Math.max(max, 1 + depthOf(sel.selectionSet, fragments, seen));
    } else if (sel.kind === Kind.INLINE_FRAGMENT) {
      max = Math.max(max, depthOf(sel.selectionSet, fragments, seen));
    } else {
      const name = sel.name.value;
      if (seen.has(name)) continue; // a fragment cycle is reported by GraphQL's own rules
      const frag = fragments[name];
      if (frag) max = Math.max(max, depthOf(frag.selectionSet, fragments, new Set([...seen, name])));
    }
  }
  return max;
}

/** Refuses operations nested deeper than maxDepth. */
export function depthLimitRule(context: ValidationContext): ASTVisitor {
  const fragments: Record<string, FragmentDefinitionNode> = {};
  for (const def of context.getDocument().definitions) {
    if (def.kind === Kind.FRAGMENT_DEFINITION) fragments[def.name.value] = def;
  }
  return {
    OperationDefinition(node) {
      const depth = depthOf(node.selectionSet, fragments, new Set());
      if (depth > GRAPHQL_LIMITS.maxDepth) {
        context.reportError(new GraphQLError(`This query is nested ${depth} levels deep; the limit is ${GRAPHQL_LIMITS.maxDepth}.`, { nodes: [node] }));
      }
    },
  };
}

/** Refuses operations with too many top-level fields (each alias counts). */
export function rootFieldLimitRule(context: ValidationContext): ASTVisitor {
  return {
    OperationDefinition(node) {
      const count = node.selectionSet.selections.filter((s) => s.kind !== Kind.FIELD || !s.name.value.startsWith('__')).length;
      if (count > GRAPHQL_LIMITS.maxRootFields) {
        context.reportError(new GraphQLError(`This request asks for ${count} things at once; the limit is ${GRAPHQL_LIMITS.maxRootFields}.`, { nodes: [node] }));
      }
    },
  };
}
