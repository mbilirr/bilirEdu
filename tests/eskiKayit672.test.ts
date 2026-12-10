// Aşama 672: eski kayıt temizliği özetinin ekran satırları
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
const { eskiKayitOzeti, ESKI_KAYIT_ADLARI } = await import('../src/lib/eskiKayitTemizligi');

test('sayılar Türkçe adlarla, bilinen sırayla, toplamla', () => {
  const o = eskiKayitOzeti({ onizleme: true, kisa_gun: 365, uzun_gun: 730, tablolar: { islem_gecmisi: 3, mail_log: 10, sms_log: 0 } });
  assert.equal(o.onizleme, true);
  assert.deepEqual(o.satirlar.map((s) => s.tablo), ['mail_log', 'sms_log', 'islem_gecmisi']);
  assert.equal(o.satirlar[0].ad, ESKI_KAYIT_ADLARI.mail_log);
  assert.equal(o.toplam, 13);
});

test('bilinmeyen tablo adı olduğu gibi, bozuk sayı 0', () => {
  const o = eskiKayitOzeti({ onizleme: false, tablolar: { yeni_tablo: 'x', push_log: -4 } });
  assert.equal(o.onizleme, false);
  assert.deepEqual(o.satirlar.map((s) => [s.ad, s.sayi]), [[ESKI_KAYIT_ADLARI.push_log, 0], ['yeni_tablo', 0]]);
  assert.equal(o.kisaGun, 365);
});

test('boş yanıt', () => {
  assert.equal(eskiKayitOzeti(null).toplam, 0);
});
