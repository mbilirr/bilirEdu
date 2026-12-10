// Aşama 662: silme penceresindeki bağlı kayıt özetinin yazısı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function load(u, c, n) {
      const r = await n(u, c);
      if (r.source && /\\/src\\//.test(u)) r.source = String(r.source).replace(/import\\.meta\\.env/g, '({})');
      return r;
    }`)
);
const { etkiSatirlari, silmeEtkisiOku } = await import('../src/services/yonetimService');

test('sıfırlar yazılmaz, sıra sabittir', () => {
  assert.deepEqual(etkiSatirlari({ kisi: 1, kocluk: 2, odev_teslimi: 3, veli: 0, izin: 1 }), ['3 ödev teslimi', '2 koçluk kaydı', '1 gün izni']);
  assert.deepEqual(etkiSatirlari({ kisi: 1, ders_saati: 12, unvan: 1 }), ['12 ders programı saati', '1 unvan']);
});

test('boş ya da okunamayan özet boş dizi verir', () => {
  assert.deepEqual(etkiSatirlari(null), []);
  assert.deepEqual(etkiSatirlari({ kisi: 1 }), []);
});

test('kimlik yoksa ağa çıkmadan null', async () => {
  assert.equal(await silmeEtkisiOku('ogrenci', []), null);
});
