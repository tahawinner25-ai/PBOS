import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Reads the landing page's colour tokens from its stylesheet and checks WCAG contrast for the pairs it uses.
const css = readFileSync(new URL('../src/app/(public)/landing.module.css', import.meta.url), 'utf8');
const block = (from: number) => Object.fromEntries([...css.slice(from, css.indexOf('}', from)).matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
const light = block(css.indexOf('.page {'));
const dark = block(css.indexOf('.page {', css.indexOf('prefers-color-scheme: dark')));

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

const TEXT = [['ink', 'bg'], ['ink', 'surface'], ['ink', 'tint'], ['ink-2', 'bg'], ['ink-2', 'surface'], ['ink-2', 'tint'], ['link', 'bg'], ['link', 'surface'], ['link', 'tint'], ['on-accent', 'accent'], ['danger', 'bg']];
const UI = [['field', 'surface'], ['field', 'bg'], ['field', 'tint']];

for (const [name, t] of [['light', light], ['dark', dark]] as const) {
  test(`landing ${name}: text 4.5:1, control borders 3:1`, () => {
    for (const [f, b] of TEXT) assert.ok(ratio(t[f], t[b]) >= 4.5, `${name} ${f} on ${b}: ${ratio(t[f], t[b]).toFixed(2)}`);
    for (const [f, b] of UI) assert.ok(ratio(t[f], t[b]) >= 3, `${name} ${f} on ${b}: ${ratio(t[f], t[b]).toFixed(2)}`);
    console.log(`# ${name}: ${[...TEXT, ...UI].map(([f, b]) => `${f}/${b} ${ratio(t[f], t[b]).toFixed(2)}`).join(', ')}`);
  });
}
