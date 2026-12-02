import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aboneligiTasi } from '../api/push.js';

// Aşama 461: tarayıcı aboneliği yenilenince kayıt aynı kişiyle yeni adrese taşınır
const ESKI = 'https://fcm.googleapis.com/fcm/send/eski-adres-123';
const YENI = { endpoint: 'https://fcm.googleapis.com/fcm/send/yeni-adres-456', keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(16) } };

function sahteRest(kayitli: boolean) {
  const cagri: Array<{ path: string; method: string; body?: any }> = [];
  const fn = async (path: string, o: any = {}) => {
    cagri.push({ path, method: o.method || 'GET', body: o.body });
    if ((o.method || 'GET') === 'GET') return kayitli ? [{ user_id: 'u1', role: 'teacher' }] : [];
    return null;
  };
  return { fn, cagri };
}

test('kayıtlı eski adres: yeni adres aynı kişiye yazılır, eski silinir', async () => {
  const r = sahteRest(true);
  assert.deepEqual(await aboneligiTasi(ESKI, YENI, 'UA', r.fn), { ok: true });
  const yaz = r.cagri.find((c) => c.method === 'POST');
  assert.equal(yaz?.body[0].user_id, 'u1');
  assert.equal(yaz?.body[0].endpoint, YENI.endpoint);
  assert.ok(r.cagri.some((c) => c.method === 'DELETE' && c.path.includes(encodeURIComponent(ESKI))));
});

test('bilinmeyen eski adres: hiçbir şey yazılmaz', async () => {
  const r = sahteRest(false);
  assert.deepEqual(await aboneligiTasi(ESKI, YENI, 'UA', r.fn), { ok: false });
  assert.equal(r.cagri.filter((c) => c.method !== 'GET').length, 0);
});

test('bildirim servisi olmayan adres reddedilir', async () => {
  const r = sahteRest(true);
  assert.deepEqual(await aboneligiTasi('https://kotu.example.com/x', YENI, 'UA', r.fn), { ok: false });
  await assert.rejects(aboneligiTasi(ESKI, { endpoint: 'https://kotu.example.com/abcdefghijk', keys: YENI.keys }, 'UA', r.fn));
  assert.equal(r.cagri.length, 0);
});
