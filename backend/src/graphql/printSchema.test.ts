import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { schemaSdl } from './printSchema.js';

describe('schema.graphql', () => {
  it('matches the code (run npm run schema:export after changing the API)', () => {
    expect(readFileSync('schema.graphql', 'utf8').replace(/\r\n/g, '\n')).toBe(schemaSdl());
  });
});
