import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Aşama 770: ana sayfa yazıları masaüstünde (≥1024 px) en az 11 px; telefonda ölçü değişmez
const dizin = new URL('../src/components/Home/', import.meta.url);
const dosyalar = readdirSync(dizin).filter((f) => f.endsWith('.css') && f !== 'karneB.css');

test('--ak-fs-min yalnız ≥1024 px ekranda 11 px', () => {
  const kabuk = readFileSync(new URL('anaSayfaKabuk.css', dizin), 'utf8');
  assert.match(kabuk, /:root \{ --ak-fs-min: 0px; \}/);
  assert.match(kabuk, /@media \(min-width: 1024px\) \{ :root \{ --ak-fs-min: 11px; \} \}/);
});

test('11 px altına düşebilen çıplak calc(ak-rem) yazı boyu kalmadı', () => {
  for (const f of dosyalar) {
    const t = readFileSync(new URL(f, dizin), 'utf8');
    for (const m of t.matchAll(/font-size:\s*calc\(([\d.]+) \* var\(--ak-rem\)\)/g)) {
      assert.ok(Number(m[1]) * 14.2 >= 11, `${f}: ${m[0]}`);
    }
  }
});
