// Aşama 722: Excel sınıf yazımı ve ay sayfası adı çözümü
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sinifCoz, sayfaAyi, sinifKapsami } from '../src/lib/akademikSinif';

test('sınıf yazımları standart sınıflara açılır', () => {
  assert.deepEqual(sinifCoz('5. SINIF'), ['5.SINIF']);
  assert.deepEqual(sinifCoz('5-6-7. SINIF'), ['5.SINIF', '6.SINIF', '7.SINIF']);
  assert.deepEqual(sinifCoz('5,6 VE 7. SINIFLAR'), ['5.SINIF', '6.SINIF', '7.SINIF']);
  assert.deepEqual(sinifCoz('5-8. SINIF'), ['5.SINIF', '6.SINIF', '7.SINIF', '8.SINIF']);
  assert.deepEqual(sinifCoz('8. sınıf'), ['8.SINIF']);
  assert.deepEqual(sinifCoz('3-4 YAŞ'), ['3 YAŞ', '4 YAŞ']);
  assert.deepEqual(sinifCoz('İLKOKUL'), ['1.SINIF', '2.SINIF', '3.SINIF', '4.SINIF']);
});

test('okul geneli yazımları "bütün sınıflar" olur; tanınmayan yazı korunur', () => {
  for (const x of ['', 'TÜM OKUL', 'Bütün sınıflar', 'TÜMÜ']) assert.deepEqual(sinifCoz(x), [], x);
  assert.equal(sinifCoz('7/A ŞUBESİ'), null);
  assert.deepEqual(sinifKapsami('LGS GRUBU'), ['LGS GRUBU']);
});

test('ay sayfası adı esnek okunur, iki ay geçerse atlanır', () => {
  assert.equal(sayfaAyi('NİSAN 2027'), 4);
  assert.equal(sayfaAyi('Mayıs Ayı'), 5);
  assert.equal(sayfaAyi('EYLUL'), 9);
  assert.equal(sayfaAyi('10-EKİM'), 10);
  assert.equal(sayfaAyi('OCAK-ŞUBAT'), 0);
  assert.equal(sayfaAyi('Sayfa1'), 0);
});

test('Excel okuyucu ve süzgeç yeni çözümü kullanıyor', () => {
  const x = readFileSync(new URL('../src/lib/akademikTakvimExcel.ts', import.meta.url), 'utf8');
  assert.match(x, /AY_SAYFALARI\[buyuk\(ad\)\] \|\| sayfaAyi\(ad\)/);
  assert.match(x, /sinifCoz\(v\('sinif'\)\)/);
  const t = readFileSync(new URL('../src/components/Teacher/AkademikTakvim.tsx', import.meta.url), 'utf8');
  assert.match(t, /sinifiKapsar\(g\.siniflar, fSinif\)/);
});
