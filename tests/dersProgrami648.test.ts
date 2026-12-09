// Aşama 648: ders grupları (sabit öğrenci listesi) — kaynak denetimi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('tek grup "sınıf bütün" olarak gönderilir (gruplar silinir)', () => {
  const s = oku('services/dersService.ts');
  assert.match(s, /const p_gruplar = gruplar\.length < 2 \? \[\] :/);
  assert.match(s, /rpc\('ders_grup_kaydet'/);
});

test('SQL kurulu değilse panel çökmeden uyarır', () => {
  assert.match(oku('services/dersService.ts'), /if \(\/does not exist\|could not find\|schema cache\/i\.test/);
  assert.match(oku('components/Admin/DersGruplariPanel.tsx'), /veri === null \?/);
});

test('grup paneli Sınıf öğretmenleri adımında ve erişilebilir', () => {
  assert.match(oku('components/Admin/DersYonetimi.tsx'), /<DersGruplariPanel kurumId=\{kurumId\} classes=\{classes\} \/>/);
  const s = oku('components/Admin/DersGruplariPanel.tsx');
  assert.match(s, /<caption/);
  assert.match(s, /role="radiogroup"/);
  assert.match(s, /aria-checked=\{secili === i \+ 1\}/);
});
