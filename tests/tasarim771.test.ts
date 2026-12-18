import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aşama 771: telefonda (≤639 px) hesap tablosu kart görünümü; masaüstü değişmez
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const tablo = readFileSync(new URL('../src/components/Admin/kullanicilar/KullaniciTablosu.tsx', import.meta.url), 'utf8');

test('kart-tablo kuralları yalnız telefon medyasında', () => {
  const i = css.indexOf('.kart-tablo thead');
  assert.ok(i > 0, '.kart-tablo yok');
  const once = css.slice(0, i);
  assert.match(once.slice(once.lastIndexOf('@media')), /@media \(max-width: 639px\)/);
  assert.match(css, /\.kart-tablo thead[^{]*\{[^}]*display: none/);
});

test('tablo hücreleri etiketli', () => {
  assert.match(tablo, /kart-tablo/);
  for (const e of ['İletişim', 'Rol', 'Durum']) assert.ok(tablo.includes(`data-etiket="${e}"`), e);
  assert.match(tablo, /data-islemler/);
});
