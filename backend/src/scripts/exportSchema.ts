/** npm run schema:export  →  writes backend/schema.graphql (used by the frontend's type generation). */
import { writeFileSync } from 'node:fs';
import { schemaSdl } from '../graphql/printSchema.js';

writeFileSync('schema.graphql', schemaSdl());
console.log('Wrote schema.graphql');
