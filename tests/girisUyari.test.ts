import { test } from 'node:test';
import assert from 'node:assert/strict';
import { girisUyarisiMetni } from '../src/lib/girisUyari';

// Aşama 439: giriş uyarıları
test('uyarı yoksa bildirim yok', () => {
  assert.deepEqual(girisUyarisiMetni({ hatali: 0, hatalar: [], yeniAdres: false, ip: '1.2.3.4' }), []);
});
test('hatalı deneme ve yeni ağ ayrı bildirim', () => {
  const m = girisUyarisiMetni({ hatali: 3, hatalar: [{ t: new Date().toISOString(), ip: '5.6.7.8' }], yeniAdres: true, ip: '9.9.9.9' });
  assert.equal(m.length, 2);
  assert.equal(m[0].tur, 'hata');
  assert.match(m[0].baslik, /3 hatalı giriş denemesi/);
  assert.match(m[0].ayrinti, /bugün .*5\.6\.7\.8/);
  assert.equal(m[1].tur, 'bilgi');
  assert.match(m[1].ayrinti, /9\.9\.9\.9/);
});
