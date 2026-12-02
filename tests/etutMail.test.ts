// Aşama 468: etüt e-postasının konu satırı ve önizlemesi (api/_etutMail.js)
import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error: düz JavaScript sunucu dosyası
import { dersNo, zamanYazisi, gunKisa, sinifOzeti, kisaAd, etutKonuBasligi, etutOnizleme, saatOzeti } from '../api/_etutMail.js';

const SAATLER = [
  { bas: '08:30', bit: '09:10' },
  { bas: '09:20', bit: '10:00' },
  { bas: '10:10', bit: '10:50' },
  { bas: '11:00', bit: '11:40' },
];

test('dersNo: etüt saati ders saatinin içindeyse sıra numarası, değilse 0', () => {
  assert.equal(dersNo(SAATLER, '08:30'), 1);
  assert.equal(dersNo(SAATLER, '10:20'), 3);
  assert.equal(dersNo(SAATLER, '10:50'), 0); // bitiş dahil değil, teneffüs
  assert.equal(dersNo(SAATLER, '07:00'), 0);
  assert.equal(dersNo([], '10:20'), 0);
  assert.equal(dersNo(SAATLER, ''), 0);
});

test('zamanYazisi: ders saati varsa "3. ders (10:20)", yoksa yalnız saat', () => {
  assert.equal(zamanYazisi('10:20', SAATLER), '3. ders (10:20)');
  assert.equal(zamanYazisi('15:00', SAATLER), '15:00');
  assert.equal(zamanYazisi('', SAATLER), '');
});

test('gunKisa: bugünse boş, değilse "3 Ara"', () => {
  assert.equal(gunKisa('2026-12-02', '2026-12-02'), '');
  assert.equal(gunKisa('2026-12-03', '2026-12-02'), '3 Ara');
  assert.equal(gunKisa('', '2026-12-02'), '');
});

test('sinifOzeti ve kisaAd', () => {
  assert.equal(sinifOzeti([{ class_name: '8/A' }, { class_name: '8/A' }]), '8/A');
  assert.equal(sinifOzeti([{ class_name: '8/A' }, { class_name: '8/B' }, { class_name: '7/C' }]), '8/A, 8/B +1');
  assert.equal(sinifOzeti([]), '');
  assert.equal(kisaAd('İrem GİRGİN'), 'İrem G.');
  assert.equal(kisaAd('Ayşe'), 'Ayşe');
});

test('etutKonuBasligi: ayırt eden bilgi başta; yıl ve gün adı yok', () => {
  const b = etutKonuBasligi({ onEk: 'Etüt', tarih: '2026-12-02', saat: '10:20', saatler: SAATLER, bugun: '2026-12-02', ders: 'Fen Bilimleri', sinif: '8/A' });
  assert.equal(b, 'Etüt 3. ders (10:20) · Fen Bilimleri · 8/A');
  const y = etutKonuBasligi({ onEk: 'Etüt atandı', tarih: '2026-12-03', saat: '15:00', saatler: SAATLER, bugun: '2026-12-02', ders: 'Fen Bilimleri', sinif: '' });
  assert.equal(y, 'Etüt atandı 3 Ara 15:00 · Fen Bilimleri');
  assert.doesNotMatch(b, /2026|Çarşamba/);
  assert.ok(etutKonuBasligi({ onEk: 'Etüt', ders: 'x'.repeat(300) }).length <= 120);
});

test('etutOnizleme: konu, öğretmen, öğrenci sayısı; saat tekrar etmez', () => {
  const o = etutOnizleme({ konu: 'Mevsimlerin Oluşumu', ogretmen: 'Mustafa BİLİR', ogrenciSayisi: 7, yer: '' });
  assert.equal(o, 'Mevsimlerin Oluşumu · Etüt öğretmeni: Mustafa BİLİR · 7 öğrenci');
  assert.doesNotMatch(o, /\d\d:\d\d/);
  assert.equal(etutOnizleme({ konu: 'X', ogretmen: 'Y', yer: 'Lab' }), 'X · Etüt öğretmeni: Y · Lab');
  assert.equal(etutOnizleme({ ek: 'İptal edildi', konu: 'X' }), 'İptal edildi · X');
});

test('saatOzeti: tekrarlanan saatler birleşir, en çok iki saat yazılır', () => {
  assert.equal(saatOzeti(['09:30', '09:30'], SAATLER), '2. ders (09:30)');
  assert.equal(saatOzeti(['08:30', '09:30', '10:20'], SAATLER), '1. ders (08:30), 2. ders (09:30) +1');
  assert.equal(saatOzeti([], SAATLER), '');
});
