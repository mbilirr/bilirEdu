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

// Aşama 444: cihaz adı
test('cihaz adı tarayıcı bilgisinden okunur', async () => {
  const { cihazAdi } = await import('../src/lib/girisUyari');
  const ua = {
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    androidChrome: 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    androidSamsung: 'Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Safari/537.36',
    winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    ipadChrome: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
    linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  };
  assert.equal(cihazAdi(ua.iphone), 'iPhone · Safari');
  assert.equal(cihazAdi(ua.androidChrome), 'Android telefon · Chrome');
  assert.equal(cihazAdi(ua.androidSamsung), 'Android tablet · Samsung Internet');
  assert.equal(cihazAdi(ua.winEdge), 'Windows bilgisayar · Edge');
  assert.equal(cihazAdi(ua.macSafari), 'Mac · Safari');
  assert.equal(cihazAdi(ua.ipadChrome), 'iPad · Chrome');
  assert.equal(cihazAdi(ua.linuxFirefox), 'Linux bilgisayar · Firefox');
  assert.equal(cihazAdi('python-requests/2.31'), 'Tarayıcı dışı araç');
  assert.equal(cihazAdi(''), '');
});
test('uyarıda cihazlar yazılır (tekrarsız) ve yeni ağda bu cihaz', () => {
  const t = new Date().toISOString();
  const win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const m = girisUyarisiMetni(
    { hatali: 3, hatalar: [{ t, ip: '1.1.1.1', cihaz: win }, { t, ip: '1.1.1.1', cihaz: win }, { t, ip: '2.2.2.2', cihaz: 'curl/8.0' }], yeniAdres: true, ip: '9.9.9.9' },
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
  );
  assert.match(m[0].ayrinti, /Cihaz: Windows bilgisayar · Chrome, Tarayıcı dışı araç\./);
  assert.match(m[1].ayrinti, /Cihaz: iPhone · Safari\. Adres 9\.9\.9\.9/);
});
test('eski sunucu (cihaz alanı yok) bozulmaz', () => {
  const m = girisUyarisiMetni({ hatali: 1, hatalar: [{ t: new Date().toISOString(), ip: '5.6.7.8' }], yeniAdres: false, ip: '' });
  assert.doesNotMatch(m[0].ayrinti, /Cihaz/);
});
