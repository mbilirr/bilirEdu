// Aşama 783: klasik yönetici ana sayfalarında soluk yazı ve bakır etiket rengi okunur (WCAG AA 4,5:1).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync('src/components/Home/anaSayfaKabuk.css', 'utf8');
const acik = css.slice(0, css.indexOf('[data-theme="dark"]'));
const deger = (ad: string) => {
  const m = acik.match(new RegExp(`--${ad}:\\s*(#[0-9a-fA-F]{6})`));
  assert.ok(m, ad + ' bulunamadı');
  return m![1];
};
const L = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const oran = (a: string, b: string) => {
  const [k, y] = [L(a), L(b)].sort((x, z) => x - z);
  return (y + 0.05) / (k + 0.05);
};

test('soluk yazı bütün kâğıt zeminlerinde en az 4,5:1', () => {
  for (const z of ['paper', 'paper-2', 'paper-3']) assert.ok(oran(deger('subtle'), deger(z)) >= 4.5, z);
});

test('etiketler kendi zeminlerinde en az 4,5:1 (Kapalı, Donduruldu, Etkin)', () => {
  assert.ok(oran(deger('subtle'), deger('paper-3')) >= 4.5);
  assert.ok(oran(deger('copper-fg'), deger('copper-soft')) >= 4.5);
  assert.ok(oran(deger('green'), deger('green-soft')) >= 4.5);
});

test('erişilebilirlik denetiminde kabul edilmiş bulgu kalmadı', () => {
  const b = JSON.parse(fs.readFileSync('scripts/erisilebilirlik/bilinen.json', 'utf8'));
  assert.deepEqual(b.bulgular, {});
});
