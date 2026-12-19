import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Arabic flips the layout through dir="rtl". That only works if components use logical utilities
// (ms-, pe-, start-, text-start, rounded-s…) instead of physical ones (ml-, pr-, left-, text-left).
const PHYSICAL = /(?<![\w[_-])(?:-?(?:m|p|scroll-m|scroll-p)[lr]-|-?(?:left|right)-|text-(?:left|right)\b|float-(?:left|right)\b|clear-(?:left|right)\b|rounded-(?:[lr]|[tb][lr])(?:-|\b)|border-[lr](?:-|\b))/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'gql' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('right-to-left readiness', () => {
  it('uses no left/right utilities in className strings', () => {
    const offenders: string[] = [];
    for (const file of sources('src')) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          for (const literal of line.match(/(['"`])(?:(?!\1).)*\1/g) ?? []) {
            for (const token of literal.slice(1, -1).split(/\s+/)) {
              const utility = token.split(':').pop() ?? '';
              if (PHYSICAL.test(utility)) offenders.push(`${file}:${i + 1} ${token}`);
            }
          }
        });
    }
    expect(offenders).toEqual([]);
  });

  it('catches the patterns it is meant to', () => {
    for (const bad of ['ml-2', 'pr-4', 'left-0', '-right-2', 'text-left', 'rounded-l-md', 'border-r', 'rounded-tl-lg']) expect(PHYSICAL.test(bad), bad).toBe(true);
    for (const good of ['ms-2', 'pe-4', 'start-0', 'text-start', 'rounded-s-md', 'border-e', 'inset-x-0', '[mask-image:linear-gradient(to_left,black,transparent)]', 'leading-tight']) expect(PHYSICAL.test(good), good).toBe(false);
  });
});
