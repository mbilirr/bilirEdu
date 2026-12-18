import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pinSorunu, pinTemizle } from '../src/lib/kurtarmaPin';

// Aşama 765: mailsiz şifre yenileme — kurtarma PIN'i ve QR bağlantısı

test('PIN kuralı: SQL zz765_pin_sorunu ile aynı örnekler', () => {
  for (const kotu of ['111111', '123456', '987654', '890123', '210987', '121212', '123123', '12345', '1234567', '12a456', '', '000000']) {
    assert.ok(pinSorunu(kotu), `kabul edilmemeli: ${kotu}`);
  }
  for (const iyi of ['482916', '730519', '605172', '100200', '135790']) assert.equal(pinSorunu(iyi), null, iyi);
  assert.equal(pinTemizle(' 48-29 16 9'), '482916');
});

type Senaryo = { dogrula?: Record<string, unknown>; kimlik?: Record<string, unknown>; jeton?: Record<string, unknown> };
function sahte(s: Senaryo) {
  const istekler: { url: string; body: any }[] = [];
  const eski = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: any) => {
    const u = String(url);
    let body: any = null;
    try {
      body = init?.body ? JSON.parse(init.body) : null;
    } catch {
      body = init?.body;
    }
    istekler.push({ url: u, body });
    const yanit = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status });
    if (u.endsWith('/rest/v1/rpc/ogrenci_giris_ek_adresleri')) return yanit(['std_1042+b2b2b2@okul.internal.net']);
    if (u.endsWith('/rest/v1/rpc/kurtarma_pin_dogrula')) return yanit(s.dogrula ?? { ok: false, kalan: 2 });
    if (u.endsWith('/rest/v1/rpc/kurtarma_kimlik_dogrula')) return yanit(s.kimlik ?? { ok: false, kalan: 2 });
    if (u.endsWith('/rest/v1/rpc/sifre_jetonu_kullan')) return yanit(s.jeton ?? { ok: false });
    if (u.endsWith('/auth/v1/admin/generate_link')) return yanit({ properties: { hashed_token: 'ozet_ABCdef1234567890' } });
    if (u.includes('/rest/v1/sms_log')) return yanit([{ id: 1, dedupe_key: body?.[0]?.dedupe_key }]);
    return yanit([]);
  }) as any;
  return { istekler, geri: () => (globalThis.fetch = eski) };
}
async function cagir(body: Record<string, unknown>) {
  const { default: handler } = await import('../api/giris.js');
  let durum = 0;
  let json: any = null;
  const res = {
    setHeader() {},
    status(n: number) {
      durum = n;
      return this;
    },
    json(d: unknown) {
      json = d;
      return this;
    },
  };
  await handler({ method: 'POST', headers: { 'x-real-ip': '10.1.1.1', 'user-agent': 'sinama' }, body } as any, res as any);
  return { durum, json };
}

process.env.SUPABASE_URL = 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sinama-servis';
process.env.SMS_PROVIDER = 'netgsm';
process.env.SMS_SENDER = 'SINAMA';
process.env.NETGSM_USERCODE = 'u';
process.env.NETGSM_PASSWORD = 'p';
delete process.env.TURNSTILE_SECRET_KEY;

test('pin: biçim denetimi (6 rakam), veritabanına gitmez', async () => {
  const f = sahte({});
  try {
    const r = await cagir({ action: 'pin', kimlik: '1042', pin: '12ab56' });
    assert.equal(r.durum, 400);
    assert.equal(f.istekler.length, 0);
  } finally {
    f.geri();
  }
});

test('pin doğru: aynı numaranın + ekli hesabı da aday; yenileme özeti döner, e-posta gönderilmez', async () => {
  const f = sahte({ dogrula: { ok: true, uid: 'a0000000-0000-0000-0000-000000000001', email: 'std_1042@okul.internal.net' } });
  try {
    const r = await cagir({ action: 'pin', kimlik: '1042', pin: '482916' });
    assert.equal(r.durum, 200);
    assert.deepEqual(r.json, { ok: true, sifre: 'ozet_ABCdef1234567890' });
    const d = f.istekler.find((x) => x.url.endsWith('rpc/kurtarma_pin_dogrula'))!;
    assert.deepEqual(d.body.p_emails, ['std_1042@okul.internal.net', 'std_1042+b2b2b2@okul.internal.net']);
    assert.equal(d.body.p_ip, '10.1.1.1');
    const g = f.istekler.find((x) => x.url.endsWith('/admin/generate_link'))!;
    assert.deepEqual(g.body, { type: 'recovery', email: 'std_1042@okul.internal.net' });
    assert.ok(!f.istekler.some((x) => x.url.includes('sms_log')), 'başarıda SMS yok');
  } finally {
    f.geri();
  }
});

test('pin yanlış: kalan hak döner, özet üretilmez', async () => {
  const f = sahte({ dogrula: { ok: false, kalan: 1 } });
  try {
    const r = await cagir({ action: 'pin', kimlik: '1042', pin: '000001' });
    assert.deepEqual(r.json, { ok: false, kalan: 1, kilitli: false, dakika: 0, sinir: false, donduruldu: false });
    assert.ok(!f.istekler.some((x) => x.url.includes('generate_link')));
  } finally {
    f.geri();
  }
});

test('3. yanlış PIN: kurum yöneticisine kendi metniyle kilit başına bir SMS (kurtarma-kilit), ad yok', async () => {
  const f = sahte({
    dogrula: {
      ok: false, kilitli: true, dakika: 60, yeni_kilit: true, kilit_id: 77, kimlik: '1042', tur: 'ogrenci',
      bildirim: false, sms: true, alicilar: [{ uid: 'b0000000-0000-0000-0000-000000000001', tel: '05320000000' }],
    },
  });
  try {
    const r = await cagir({ action: 'pin', kimlik: '1042', pin: '000003' });
    assert.equal(r.json.kilitli, true);
    assert.equal(r.json.dakika, 60);
    const sms = f.istekler.find((x) => x.url.includes('/rest/v1/sms_log?on_conflict'));
    assert.ok(sms, 'SMS kaydı yazılmalı');
    const satir = sms!.body[0];
    assert.equal(satir.event, 'kurtarma-kilit');
    assert.equal(satir.ref_id, '77');
    assert.match(satir.dedupe_key, /^kurtarma-kilit\|77\|/);
    // metin (kuru kipte kaydedilmez): kaynakta numara + saat, ad / puan yok
    const kaynak = readFileSync(new URL('../api/giris.js', import.meta.url), 'utf8');
    assert.match(kaynak, /\$\{kim\}: 3 hatalı şifre kurtarma denemesi \(\$\{saat\(\)\}\)\. PIN \/ kimlik ile şifre yenileme 1 saat kapatıldı\./);
  } finally {
    f.geri();
  }
});

test('giriş kilidi (339) metni ve olayı değişmedi', () => {
  const kaynak = readFileSync(new URL('../api/giris.js', import.meta.url), 'utf8');
  assert.match(kaynak, /5 hatalı giriş denemesi \(\$\{saat\(\)\}\)\. Hesap 15 dakika kilitlendi\./);
  assert.match(kaynak, /const olay = pin \? 'kurtarma-kilit' : 'giris-kilit';/);
});

test('jeton: yalnız 32 karakterlik biçim; geçerse özet, geçmezse sessiz red', async () => {
  const f = sahte({ jeton: { ok: true, uid: 'u1', email: 'std_2001@okul.internal.net' } });
  try {
    const kotu = await cagir({ action: 'jeton', jeton: 'kisa' });
    assert.deepEqual(kotu.json, { ok: false });
    assert.equal(f.istekler.length, 0);
    const iyi = await cagir({ action: 'jeton', jeton: 'A'.repeat(31) + '_' });
    assert.deepEqual(iyi.json, { ok: true, sifre: 'ozet_ABCdef1234567890' });
  } finally {
    f.geri();
  }
  const g = sahte({ jeton: { ok: false, donduruldu: true } });
  try {
    const r = await cagir({ action: 'jeton', jeton: 'B'.repeat(32) });
    assert.deepEqual(r.json, { ok: false, donduruldu: true });
  } finally {
    g.geri();
  }
});

test('SQL kurulu değilse (404) 501 döner; istemci "henüz açılmadı" der', async () => {
  const eski = globalThis.fetch;
  globalThis.fetch = (async (u: string) =>
    String(u).endsWith('rpc/kurtarma_pin_dogrula') ? new Response('{}', { status: 404 }) : new Response('[]', { status: 200 })) as any;
  try {
    const r = await cagir({ action: 'pin', kimlik: '1042', pin: '482916' });
    assert.equal(r.durum, 501);
  } finally {
    globalThis.fetch = eski;
  }
  const istemci = readFileSync(new URL('../src/services/kurtarmaService.ts', import.meta.url), 'utf8');
  assert.match(istemci, /res\.status === 501/);
});

// ---- PIN'i olmayan öğrenci: TC + doğum tarihi + anne / baba telefonunun son 4 hanesi
const TC = '10000000146'; // kurala uygun sınama numarası
const GIZ = 'sinama-gizli-anahtar-en-az-otuz-iki-karakter';

test('kimlik: biçim denetimi (TC kuralı, tarih, anne/baba, 4 rakam) veritabanına gitmez', async () => {
  process.env.TC_HASH_SECRET = GIZ;
  const f = sahte({});
  try {
    const temel = { action: 'kimlik', kimlik: '2001', tc: TC, dogum: '2012-05-17', veli: 'anne', tel4: '2233' };
    for (const bozuk of [
      { tc: '10000000147' },
      { tc: '01000000146' },
      { dogum: '2012-02-30' },
      { dogum: '17.05.2012' },
      { veli: 'dede' },
      { veli: '' },
      { tel4: '223' },
      { tel4: '22a3' },
    ]) {
      const r = await cagir({ ...temel, ...bozuk });
      assert.equal(r.durum, 400, JSON.stringify(bozuk));
    }
    assert.equal(f.istekler.length, 0);
  } finally {
    f.geri();
  }
});

test('kimlik: TC sunucuda yalnız parmak izine çevrilir; anne/baba seçimi iletilir; başarıda seçilen veliye ad içermeyen SMS', async () => {
  process.env.TC_HASH_SECRET = GIZ;
  const f = sahte({ kimlik: { ok: true, uid: 'a0000000-0000-0000-0000-000000000003', email: 'std_2001@okul.internal.net', mod: 'kimlik', veli_tel: '0544 999 88 77' } });
  try {
    const r = await cagir({ action: 'kimlik', kimlik: '2001', tc: TC, dogum: '2012-05-17', veli: 'baba', tel4: '8877' });
    assert.deepEqual(r.json, { ok: true, sifre: 'ozet_ABCdef1234567890' });
    const d = f.istekler.find((x) => x.url.endsWith('rpc/kurtarma_kimlik_dogrula'))!;
    const { createHmac } = await import('node:crypto');
    assert.equal(d.body.p_tc_hash, createHmac('sha256', GIZ).update(`tc:${TC}`).digest('hex').slice(0, 40));
    assert.ok(!JSON.stringify(f.istekler).includes(TC), 'açık TC hiçbir isteğe gitmez');
    assert.equal(d.body.p_veli, 'baba');
    assert.equal(d.body.p_tel4, '8877');
    assert.equal(d.body.p_dogum, '2012-05-17');
    const sms = f.istekler.find((x) => x.url.includes('/rest/v1/sms_log?on_conflict'));
    assert.ok(sms, 'veliye SMS');
    assert.equal(sms!.body[0].event, 'kurtarma-veli');
    assert.equal(sms!.body[0].recipient_role, 'veli');
    const kaynak = readFileSync(new URL('../api/giris.js', import.meta.url), 'utf8');
    assert.match(kaynak, /numaralı öğrencinin şifresi TC ve doğum tarihiyle yenilendi \(\$\{saat\(\)\}\)\. Siz ya da çocuğunuz yapmadıysa okulla görüşün\. \$\{APP_URL\}/);
  } finally {
    f.geri();
  }
});

test('kimlik yanlış: kalan hak, özet ve SMS yok; 3. hatada yöneticiye kurtarma-kilit', async () => {
  process.env.TC_HASH_SECRET = GIZ;
  const f = sahte({ kimlik: { ok: false, kalan: 2 } });
  try {
    const r = await cagir({ action: 'kimlik', kimlik: '2001', tc: TC, dogum: '2012-05-18', veli: 'anne', tel4: '2233' });
    assert.deepEqual(r.json, { ok: false, kalan: 2, kilitli: false, dakika: 0, sinir: false, donduruldu: false });
    assert.ok(!f.istekler.some((x) => x.url.includes('generate_link') || x.url.includes('sms_log')));
  } finally {
    f.geri();
  }
  const g = sahte({
    kimlik: { ok: false, kilitli: true, dakika: 60, yeni_kilit: true, kilit_id: 78, kimlik: '2001', tur: 'ogrenci', bildirim: false, sms: true, alicilar: [{ uid: 'b0000000-0000-0000-0000-000000000001', tel: '05320000000' }] },
  });
  try {
    const r = await cagir({ action: 'kimlik', kimlik: '2001', tc: TC, dogum: '2012-05-17', veli: 'anne', tel4: '0000' });
    assert.equal(r.json.kilitli, true);
    const sms = g.istekler.find((x) => x.url.includes('/rest/v1/sms_log?on_conflict'));
    assert.equal(sms!.body[0].event, 'kurtarma-kilit');
  } finally {
    g.geri();
  }
});

test('kimlik: TC_HASH_SECRET ayarlı değilse 501 (yol kapalı), veritabanına gitmez', async () => {
  delete process.env.TC_HASH_SECRET;
  const f = sahte({});
  try {
    const r = await cagir({ action: 'kimlik', kimlik: '2001', tc: TC, dogum: '2012-05-17', veli: 'anne', tel4: '2233' });
    assert.equal(r.durum, 501);
    assert.equal(f.istekler.length, 0);
  } finally {
    f.geri();
  }
});

test('istemci TC kuralı sunucuyla aynı', async () => {
  const { tcKuralaUygun } = await import('../src/lib/kurtarmaPin');
  assert.equal(tcKuralaUygun(TC), true);
  for (const k of ['10000000147', '01000000146', '1000000014', 'abcdefghijk']) assert.equal(tcKuralaUygun(k), false, k);
});
