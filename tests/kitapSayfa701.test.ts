// Aşama 701: kitap sayfa takibi — görev yazısından sayfa okuma ve kitap kapsamı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sayfalariOku, cikar, kesisim, kitapKapsami, araliklarYazi } from '../src/lib/kitapSayfa';

test('sayfa yazıları okunur', () => {
  const ornek: Array<[string, Array<[number, number]>]> = [
    ['Sayfa 122-129', [[122, 129]]],
    ['sayfa 122 - 129', [[122, 129]]],
    ['45–52. sayfalardaki tüm soruları çöz', [[45, 52]]],
    ['45-52. sayfalar', [[45, 52]]],
    ['45. sayfa', [[45, 45]]],
    ['s. 10-20, 25', [[10, 20], [25, 25]]],
    ['sf 30 ve 32', [[30, 30], [32, 32]]],
    ['Syf: 60-64 / 70-72', [[60, 64], [70, 72]]],
    ['10 ile 20 arası sayfalar', [[10, 20]]],
    ['SAYFA 200-210 ARASI', [[200, 210]]],
    ['Sayfalar 5-7; 9', [[5, 7], [9, 9]]],
    ['129-122. sayfalar', [[122, 129]]],
    ['Sayfa 10-12\nSayfa 13-15', [[10, 15]]],
    ['Sayfa 12.21.34', [[12, 12], [21, 21], [34, 34]]],
    ['12.21.34. sayfalar', [[12, 12], [21, 21], [34, 34]]],
    ['12.21.34. sayfa', [[12, 12], [21, 21], [34, 34]]],
    ['Sayfa 12 21 34', [[12, 12], [21, 21], [34, 34]]],
    ['12, 21 ve 34. sayfalar', [[12, 12], [21, 21], [34, 34]]],
    ['Sayfa 12-15, 21.34', [[12, 15], [21, 21], [34, 34]]],
  ];
  for (const [y, b] of ornek) assert.deepEqual(sayfalariOku(y), b, y);
});

test('sayfa olmayan sayılar okunmaz', () => {
  for (const y of ['20 soru çöz', 'Test 3', 'günde 5 sayfa oku', 'her sayfada 10 soru', 'Üslü sayılar 1-3 testleri', 'vs. 10', '', 'Sayfa', 'sayfa 99999'])
    assert.deepEqual(sayfalariOku(y), [], y);
  assert.deepEqual(sayfalariOku('Test 3 sayfa 40-45'), [[40, 45]]);
  assert.deepEqual(sayfalariOku('sayfa 30 10 soru'), [[30, 30]]);
  assert.deepEqual(sayfalariOku('Sayfa 12-15 ve 3.5 soru'), [[12, 15]]);
  assert.deepEqual(sayfalariOku('Sayfa 40. 20 soru çöz'), [[40, 40]]);
});

test('aralık işlemleri', () => {
  assert.deepEqual(cikar([[10, 260]], [[10, 20], [30, 40]]), [[21, 29], [41, 260]]);
  assert.deepEqual(cikar([[10, 20]], [[1, 100]]), []);
  assert.deepEqual(kesisim([[1, 10], [20, 30]], [[5, 25]]), [[5, 10], [20, 25]]);
  assert.equal(araliklarYazi([[1, 1], [3, 5]]), '1, 3–5');
});

test('kitap kapsamı: tek öğrenci, verilen / yapılan / kalan, bitti', () => {
  const g = [
    { studentId: 'a', book: 'K', note: 'Sayfa 10-100', doneAt: 'x' },
    { studentId: 'a', book: 'K', note: 'Sayfa 101-200', doneAt: null },
    { studentId: 'a', book: 'K', note: 'konu tekrarı', doneAt: null },
    { studentId: 'a', book: 'K', note: 'Sayfa 300-310', doneAt: null }, // aralık dışı sayılmaz
  ];
  const k = kitapKapsami(10, 260, ['a'], g);
  assert.equal(k.toplam, 251);
  assert.deepEqual(k.verilen, [[10, 200]]);
  assert.deepEqual(k.yapilan, [[10, 100]]);
  assert.deepEqual(k.kalan, [[201, 260]]);
  assert.equal(k.bitti, false);
  const k2 = kitapKapsami(10, 260, ['a'], g, [[201, 260]]);
  assert.equal(k2.bitti, true);
  assert.equal(k2.kalanSayi, 0);
});

test('kitap kapsamı: birden çok öğrencide yalnız hepsine verilen sayfa verilmiş sayılır', () => {
  const g = [
    { studentId: 'a', book: 'K', note: 'Sayfa 1-50', doneAt: null },
    { studentId: 'b', book: 'K', note: 'Sayfa 1-30', doneAt: null },
  ];
  const k = kitapKapsami(1, 50, ['a', 'b'], g);
  assert.deepEqual(k.verilen, [[1, 30]]);
  assert.deepEqual(k.kalan, [[31, 50]]);
  assert.equal(kitapKapsami(1, 50, ['a', 'b', 'c'], g).verilenSayi, 0);
});
