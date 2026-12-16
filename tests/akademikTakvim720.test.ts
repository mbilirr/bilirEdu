// Aşama 720: akademik takvim eksiksiz okuma (1.000 satır sınırı) ve yıl değişiminde yarış
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const govde = (kaynak: string, bas: string) => {
  const i = kaynak.indexOf(bas);
  assert.ok(i >= 0, `${bas} bulunamadı`);
  return kaynak.slice(i, kaynak.indexOf('\n}\n', i));
};

test('takvim listesi sayfalı okunur, tek istekte .limit kullanılmaz', () => {
  const g = govde(oku('services/akademikTakvimService.ts'), 'export async function takvimListesi(');
  assert.match(g, /fetchAllRows\(\s*'akademik_takvim'/);
  assert.doesNotMatch(g, /\.limit\(/);
  assert.match(g, /columns:[^\n]*'id,/); // keyset için kimlik seçili
});

test('durum listesi 1.000lik sayfalarla, anahtar sırasıyla okunur', () => {
  const g = govde(oku('services/akademikTakvimService.ts'), 'export async function durumListesi(');
  assert.match(g, /\.order\('anahtar'\)/);
  assert.match(g, /\.range\(from, from \+ SAYFA - 1\)/);
  assert.doesNotMatch(g, /\.limit\(3000\)/);
});

test('sayfa: yalnız son istek işlenir; hatada başka yılın listesi gösterilmez', () => {
  const s = oku('components/Teacher/AkademikTakvim.tsx');
  const g = govde(s, 'const yukle = useCallback(');
  assert.match(g, /no !== istekNo\.current/);
  assert.match(g, /listeYili\.current !== yil/);
});

test('ana sayfa kancası hatada eldeki listeyi korur', () => {
  const s = oku('components/Teacher/HaftaninFaaliyetleri.tsx');
  assert.match(s, /setKayitlar\(\(eski\) => eski \?\? \[\]\)/);
});
