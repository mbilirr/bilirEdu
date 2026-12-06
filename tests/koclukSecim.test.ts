// Aşama 534: Koçluk › Öğrenciler seçimi (birden çok grupta olan öğrenci bir kez, arama)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { secimListesi, secimSuz } from '../src/lib/kocluk.ts';

const u = (id: string, ad: string, sinif: string) => ({ id, ad, no: id.slice(1), sinif, duzey: 8, giris_at: '' });

test('secimListesi: öğrenci bir kez, gruplar birikir, ada göre Türkçe sıra', () => {
  const l = secimListesi([
    { id: 'g1', ad: 'LGS A', uyeler: [u('s1', 'Zeynep Kaya', '8/A'), u('s2', 'Çağla Er', '8/B')] },
    { id: 'g2', ad: 'Fen', uyeler: [u('s1', 'Zeynep Kaya', '8/A'), u('s3', 'Ahmet Can', '8/C')] },
  ]);
  assert.deepEqual(l.map((x) => x.id), ['s3', 's2', 's1']);
  assert.deepEqual(l.find((x) => x.id === 's1')!.gruplar.map((g) => g.id), ['g1', 'g2']);
});

test('secimSuz: ad, sınıf, no ve grup adıyla; büyük-küçük harf ve Türkçe harf duyarsız', () => {
  const l = secimListesi([{ id: 'g1', ad: 'LGS A', uyeler: [u('s1', 'İrem Işık', '8/A'), u('s2', 'Ali Veli', '8/B')] }]);
  assert.deepEqual(secimSuz(l, 'irem').map((x) => x.id), ['s1']);
  assert.deepEqual(secimSuz(l, '8/b').map((x) => x.id), ['s2']);
  assert.equal(secimSuz(l, 'lgs').length, 2);
  assert.equal(secimSuz(l, '').length, 2);
});
