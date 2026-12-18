import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Aşama 769: açık tema kontrast token'ları WCAG AA (4,5:1)
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const L = (h: string) => {
  const c = [0, 2, 4].map((i) => parseInt(h.slice(1).slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const oran = (a: string, b: string) => {
  const [x, y] = [L(a), L(b)].sort((p, q) => p - q);
  return (y + 0.05) / (x + 0.05);
};
const tok = (ad: string) => css.match(new RegExp(`--color-${ad}: (#[0-9a-f]{6})`))![1];

test('soluk yazı zemin, kart ve iç kutuda ≥4,5', () => {
  for (const z of ['canvas', 'surface', 'surface-2']) assert.ok(oran(tok('subtle'), tok(z)) >= 4.5, z);
  assert.ok(oran(tok('muted'), tok('surface-3')) >= 4.5, 'muted / surface-3');
});

test('yeşil dolgu üstünde beyaz ≥4,5; yumuşak zeminde yeşil yazı ≥4,5', () => {
  assert.ok(oran('#ffffff', tok('success')) >= 4.5);
  assert.ok(oran(tok('success-fg'), tok('success-soft')) >= 4.5);
  const m = css.match(/:root\[data-theme="light"\] \.soru-paleti \{[^}]*--color-success: (#[0-9a-f]{6})/);
  assert.ok(m && oran('#ffffff', m[1]) >= 4.5, 'soru paleti dolgu');
});

test('yeşil/turuncu yazı koyu saydam aynı renk zeminde kullanılmaz', () => {
  const kotu: string[] = [];
  const gez = (d: string) => {
    for (const a of readdirSync(d)) {
      const p = join(d, a);
      if (statSync(p).isDirectory()) gez(p);
      else if (p.endsWith('.tsx')) {
        for (const str of readFileSync(p, 'utf8').match(/(['"`])[^'"`\n]*\1/g) || []) {
          for (const r of ['success', 'warning']) {
            if (str.includes(`text-${r}-fg`) && new RegExp(`(^|[\\s'"\`])bg-${r}/(15|20|25|30)\\b`).test(str)) kotu.push(`${p}: ${str.slice(0, 80)}`);
          }
        }
      }
    }
  };
  gez(new URL('../src', import.meta.url).pathname);
  assert.deepEqual(kotu, []);
});

test('akademik takvimde geçmiş satır saydam değil', () => {
  assert.doesNotMatch(readFileSync(new URL('../src/components/Teacher/AkademikTakvim.tsx', import.meta.url), 'utf8'), /'opacity-80'\)\} \/\* Aşama 623/);
  assert.match(css, /\.gecmis-satir \{ filter: saturate\(0\.5\); \}/);
});
