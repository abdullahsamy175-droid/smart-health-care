import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// WCAG 2.1 contrast, computed from the tokens in styles.css so a palette change can't quietly
// break accessibility.
const css = readFileSync('src/styles.css', 'utf8');
const token = (name: string) => {
  const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i'));
  if (!m) throw new Error(`token ${name} not found`);
  return m[1]!;
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('colour contrast (WCAG 2.1 AA)', () => {
  // [text, background, minimum]
  const pairs: [string, string, number][] = [
    ['ink', 'surface', 4.5], ['ink', 'ground', 4.5], ['ink', 'id-50', 4.5],
    ['ink-muted', 'surface', 4.5], ['ink-muted', 'ground', 4.5], ['ink-muted', 'id-50', 4.5],
    ['ink-faint', 'surface', 4.5], ['ink-faint', 'ground', 4.5], // placeholders and hints
    ['on-bar', 'id-900', 4.5], ['on-bar-muted', 'id-900', 4.5], ['on-bar', 'id-950', 4.5],
    ['on-bar', 'id-700', 4.5], ['on-bar', 'critical-700', 4.5], // filled buttons
    ['id-700', 'surface', 4.5], ['id-800', 'id-50', 4.5], // links, selected tabs
    ['critical-900', 'critical-50', 4.5], ['warning-900', 'warning-50', 4.5],
    ['success-900', 'success-50', 4.5], ['info-900', 'info-50', 4.5],
    ['critical-700', 'surface', 4.5], ['warning-700', 'surface', 4.5], // icons and field errors
    ['focus', 'surface', 3], ['focus', 'ground', 3], ['focus-on-bar', 'id-900', 3], // focus rings
    ['control-line', 'surface', 3], ['control-line', 'ground', 3], // input and checkbox boundaries
    ['line-strong', 'surface', 1.4], // decorative rules only, never the sole boundary of a control
  ];
  it.each(pairs)('%s on %s ≥ %s:1', (fg, bg, min) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(min);
  });
});
