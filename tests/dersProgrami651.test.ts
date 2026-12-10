// Aşama 651: nöbet çizelgesi (haftalık sabit) — kaynak denetimi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('SQL kurulu değilse nöbet bölümü çökmeden uyarır, öğretmen ekranı boş geçer', () => {
  const s = oku('services/dersService.ts');
  assert.match(s, /rpc\('nobet_kaydet'/);
  assert.match(s, /const c = await nobetCizelgesi\(kurumId\)\.catch\(\(\) => null\);/);
  assert.match(oku('components/Admin/NobetPanel.tsx'), /kayitli === null \?/);
});

test('bir öğretmen bir günde tek yerde: o gün nöbetçi olan listede çıkmaz', () => {
  const s = oku('components/Admin/NobetPanel.tsx');
  assert.match(s, /const bos = ogretmenler\.filter\(\(t\) => !dolu\.has\(t\.id\)\);/);
  assert.match(s, /<caption/);
  assert.match(s, /scope="row"/);
});

test('nöbet bölümü Program adımında; öğretmen ana sayfası ve Derslerim nöbeti gösterir', () => {
  assert.match(oku('components/Admin/DersYonetimi.tsx'), /<NobetPanel kurumId=\{kurumId\} \/>/);
  assert.match(oku('components/Home/ogretmenAna/useOgretmenAnaSayfa.tsx'), /Nöbetiniz: <b>\{bugunNobet\}<\/b>/);
  assert.match(oku('components/Teacher/DersProgramim.tsx'), /id="ders-nobetim"/);
});
