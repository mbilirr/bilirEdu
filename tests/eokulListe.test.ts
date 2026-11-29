import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adSoyadAyir, seviyeSube, eokulListePdf } from '../src/lib/eokulListe';

// Aşama 437: e-Okul biçiminde sınıf listesi
test('sınıf adından seviye ve şube', () => {
  assert.deepEqual(seviyeSube('8/C'), ['8', 'C']);
  assert.deepEqual(seviyeSube('8-D'), ['8', 'D']);
  assert.deepEqual(seviyeSube('5. Sınıf A'), ['5', 'A']);
  assert.deepEqual(seviyeSube('x', '7', 'b'), ['7', 'B']);
});

test('ad ve soyad (soyadı son kelime, büyük harf)', () => {
  assert.deepEqual(adSoyadAyir('Ali Hamza Ağlamaz'), ['ALİ HAMZA', 'AĞLAMAZ']);
  assert.deepEqual(adSoyadAyir('ipek'), ['İPEK', '']);
});

test('PDF üretilir (her sınıf ayrı sayfa)', async () => {
  const ogr = [{ no: '10', adSoyad: 'Azra Sayginer', cinsiyet: 'K' as const }, { no: '7', adSoyad: 'Ahmet Çetin', cinsiyet: 'E' as const }];
  const buf = await eokulListePdf({ il: 'Antalya', ilce: 'Konyaaltı', okul: 'Özel Antalya İsabet Ortaokulu' }, [
    { seviye: '5', sube: 'A', ad: '5/A', sinifOgretmeni: 'Şefik Korkmaz', ogrenciler: ogr },
    { seviye: '', sube: '', ad: '8/C', sinifOgretmeni: '', ogrenciler: ogr },
  ], '');
  const txt = Buffer.from(buf as ArrayBuffer).toString('latin1');
  assert.ok(txt.startsWith('%PDF'));
  assert.equal((txt.match(/\/Type \/Page\b/g) || []).length, 2);
});
