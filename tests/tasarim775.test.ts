import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aşama 775: odak ana sayfalarının ortak düğme parçaları tek yerde (odakKabuk.css); sayfa dosyalarında tekrar yok
const oku = (f: string) => readFileSync(new URL('../src/components/Home/' + f, import.meta.url), 'utf8');
const odak = oku('odakKabuk.css');

test('ortak düğme parçaları odakKabuk.css içinde', () => {
  assert.match(odak, /:is\(\.ak-ogrt, \.ak-rhb\) \.ak-btn\.primary \{/);
  assert.match(odak, /:root\[data-theme="dark"\] :is\(\.ak-ogrt, \.ak-rhb\) \.ak-btn\.primary \{ box-shadow: none; \}/);
  assert.match(odak, /:is\(\.ak-kl, \.ak-ogrt, \.ak-rhb\) \.ak-btn svg \{/);
  assert.match(oku('anaSayfaKabuk.css'), /\.ak \.tnum \{/);
});

test('sayfa dosyalarında tekrar kalmadı', () => {
  for (const [f, s] of [['ogretmen.css', 'ak-ogrt'], ['rehberlik.css', 'ak-rhb'], ['kalanAnaSayfa.css', 'ak-kl']]) {
    const t = oku(f);
    assert.ok(!t.includes(`.${s} .tnum`), `${f}: .tnum`);
    assert.ok(!t.includes(`.${s} .ak-btn.primary`), `${f}: primary`);
    assert.ok(!new RegExp(`\\.${s} \\.ak-btn svg \\{ width`).test(t), `${f}: svg ölçüsü`);
  }
});
