/**
 * Splits the GraphQL documents per page (Phase 6.4).
 *
 * The code generator's `graphql()` looks every document up in one table (src/gql/gql.ts), so
 * importing it puts every query of every role into the shared script. This plugin rewrites each
 *
 *     graphql(`query MyRecord { ... }`)
 *
 * into a direct import of the generated document (`MyRecordDocument` from src/gql/graphql), the
 * same object `graphql()` would have returned. The bundler then keeps each document only with
 * the pages that use it. Types are unchanged: TypeScript still checks the original `graphql()`
 * calls, and `npm run codegen` still finds them.
 */
import path from 'node:path';
import type { Plugin } from 'vite';

const CALL = /\bgraphql\(\s*`([^`]*)`\s*\)/g;
const IMPORT = /^import \{ graphql \} from '([./]+)gql';\r?\n/m;
const NAME = /^\s*(query|mutation|subscription|fragment)\s+(\w+)/;

export function graphqlDocuments(srcDir: string): Plugin {
  const generated = path.join(srcDir, 'gql', 'graphql.ts');
  return {
    name: 'smart-healthcare:graphql-documents',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0]!;
      if (!/\.(ts|tsx)$/.test(file) || file.includes(`${path.sep}gql${path.sep}`) || file.includes('/gql/')) return null;
      if (!IMPORT.test(code) || !code.includes('graphql(')) return null;

      const names = new Set<string>();
      const out = code.replace(CALL, (_call, body: string) => {
        const m = NAME.exec(body);
        if (!m) this.error(`graphql() call without a named operation or fragment in ${file}`);
        const name = m![1] === 'fragment' ? `${m![2]}FragmentDoc` : `${m![2]}Document`;
        names.add(name);
        return name;
      });
      if (out.includes('graphql(')) this.error(`graphql() call that isn't a plain template string in ${file}`);

      let rel = path.relative(path.dirname(file), generated).replace(/\\/g, '/').replace(/\.ts$/, '');
      if (!rel.startsWith('.')) rel = `./${rel}`;
      return { code: out.replace(IMPORT, `import { ${[...names].join(', ')} } from '${rel}';\n`), map: null };
    },
  };
}
