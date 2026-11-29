import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kurumStateFrom, kurumAccessKey } from '../src/services/kurumTanimlari';

// Aşama 434: kurum bilgisindeki kapalı görev alanları (my_kurum.alan_kapali) okunur; yoksa hepsi açık
test('alan_kapali okunur, yoksa boş', () => {
  assert.deepEqual(kurumStateFrom({ kurum_id: 'k', alan_kapali: ['ders', 'sinav'] }, '').alanKapali, ['ders', 'sinav']);
  assert.deepEqual(kurumStateFrom({ kurum_id: 'k' }, '').alanKapali, []);
});

test('alan değişince erişim anahtarı değişir (ekran yenilenir)', () => {
  const a = kurumStateFrom({ kurum_id: 'k' }, '');
  const b = kurumStateFrom({ kurum_id: 'k', alan_kapali: ['ders'] }, '');
  assert.notEqual(kurumAccessKey(a), kurumAccessKey(b));
});
