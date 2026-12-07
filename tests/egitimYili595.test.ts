import { test } from 'node:test';
import assert from 'node:assert/strict';
import { egitimYiliBasi } from '../src/services/kayitKurallari';

// Aşama 595: öğretmen ekranının mesaj / not / yoklama penceresi = içinde bulunulan eğitim yılının başı (1 Ağustos)
test('eğitim yılı başı: Ağustos–Aralık aynı yıl, Ocak–Temmuz bir önceki yıl', () => {
  assert.equal(egitimYiliBasi(new Date(2026, 11, 7)), '2026-08-01');
  assert.equal(egitimYiliBasi(new Date(2026, 7, 1)), '2026-08-01');
  assert.equal(egitimYiliBasi(new Date(2027, 6, 31)), '2026-08-01');
  assert.equal(egitimYiliBasi(new Date(2027, 0, 15)), '2026-08-01');
});
