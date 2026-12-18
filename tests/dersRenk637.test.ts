// Aşama 637: ders rengi tek kaynak — aynı ders her ekranda aynı renk
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dersRenk, dersRenkSirasi, DERS_RENKLERI, DIGER_RENK } from '../src/lib/dersRenk';

test('bilinen dersler sabit renkte', () => {
  assert.equal(dersRenk('Matematik'), 'var(--color-brand)'); // Aşama 638b: lacivert
  assert.equal(dersRenk('Fen Bilimleri'), 'var(--seri-6)');
  assert.equal(dersRenk('Din Kültürü ve Ahlak Bilgisi'), 'var(--seri-3)');
  assert.equal(dersRenk('T.C. İnkılap Tarihi ve Atatürkçülük'), 'var(--seri-4)');
  assert.equal(dersRenk('Türkçe'), 'var(--seri-7)');
  assert.equal(dersRenk('İngilizce'), 'var(--seri-5)');
});

test('yazım farkı rengi değiştirmez', () => {
  assert.equal(dersRenk('TÜRKÇE'), dersRenk('Türkçe'));
  assert.equal(dersRenk(' fen bilimleri '), dersRenk('Fen Bilimleri'));
  assert.equal(dersRenk('Sosyal Bilgiler'), dersRenk('T.C. İnkılap Tarihi'));
});

test('listede olmayan ders her zaman aynı renk, Diğer gri', () => {
  const a = dersRenk('Görsel Sanatlar');
  assert.equal(a, dersRenk('Görsel Sanatlar'));
  // Aşama 779: bilinmeyen ders ana derslerin renginden ayrı bir renge düşer
  assert.ok(!(DERS_RENKLERI as readonly string[]).includes(a));
  assert.equal(dersRenk('Diğer'), DIGER_RENK);
  assert.equal(dersRenk(''), DIGER_RENK);
  assert.equal(dersRenkSirasi(null), -1);
});
