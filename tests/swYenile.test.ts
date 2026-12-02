import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Aşama 461: servis çalışanı tarayıcının abonelik yenilemesini sunucuya bildirir (public/sw.js)
function calistir(olay: Record<string, unknown>) {
  const dinleyici: Record<string, (e: any) => void> = {};
  const gonderilen: any[] = [];
  let bekle: Promise<unknown> = Promise.resolve();
  const self = {
    addEventListener: (ad: string, fn: (e: any) => void) => (dinleyici[ad] = fn),
    registration: { pushManager: { subscribe: async () => ({ toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/YENI-ABONE', keys: {} }) }) } },
    location: { origin: 'https://www.biliredu.com' },
    skipWaiting: () => {},
  };
  const fetch = async (url: string, o: any) => {
    gonderilen.push({ url, body: JSON.parse(o.body) });
    return { ok: true };
  };
  vm.runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, fetch, caches: {}, URL, console });
  dinleyici.pushsubscriptionchange({ ...olay, waitUntil: (p: Promise<unknown>) => (bekle = p) });
  return bekle.then(() => gonderilen);
}
const eski = { endpoint: 'https://fcm.googleapis.com/fcm/send/ESKI', options: { applicationServerKey: new Uint8Array([1]) } };

test('yeni abonelik verildiyse eski adresle birlikte sunucuya gider', async () => {
  const g = await calistir({ oldSubscription: eski, newSubscription: { toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/VERILEN', keys: {} }) } });
  assert.equal(g.length, 1);
  assert.equal(g[0].url, '/api/push');
  assert.equal(g[0].body.action, 'yenile');
  assert.equal(g[0].body.eski, eski.endpoint);
  assert.equal(g[0].body.subscription.endpoint, 'https://fcm.googleapis.com/fcm/send/VERILEN');
});
test('yeni abonelik verilmediyse aynı anahtarla yeniden abone olunur', async () => {
  const g = await calistir({ oldSubscription: eski, newSubscription: null });
  assert.equal(g[0].body.subscription.endpoint, 'https://fcm.googleapis.com/fcm/send/YENI-ABONE');
});
test('eski abonelik bilinmiyorsa sunucuya istek gitmez (uygulama açılınca eşitlenir)', async () => {
  const g = await calistir({ oldSubscription: null, newSubscription: { toJSON: () => ({ endpoint: 'x', keys: {} }) } });
  assert.equal(g.length, 0);
});
