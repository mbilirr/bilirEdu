// ============================================================================
// TELEFON BİLDİRİMLERİ — /api/push (Aşama 34)
//
//  GET  /api/push?action=key            -> { publicKey }  (tarayıcının abone olması için ortak anahtar; gizli değildir)
//  GET  /api/push?task=tick             -> zamanlanmış hatırlatmalar (yalnızca CRON_SECRET ile; Supabase her 10 dk çağırır)
//  POST /api/push { action: 'subscribe', subscription }   -> bu cihazı oturumdaki kullanıcıya bağlar
//  POST /api/push { action: 'unsubscribe', endpoint }     -> bu cihazın bildirimini kapatır
//  POST /api/push { action: 'test' }                      -> kendi cihaz(lar)ına deneme bildirimi
//  POST /api/push { action: 'notify', event, ... }        -> anlık bildirim (yeni ödev, duyuru/not, cevap, öğrenci mesajı)
//  POST /api/push { action: 'ders-hatirlat', classId, tarih, sira } -> idare: dersin öğretmenine yoklama hatırlatması (Aşama 230)
//
// POST istekleri giriş yapmış kullanıcının oturum anahtarıyla gelir (Authorization: Bearer …).
// Ayrıntılar ve ortam değişkenleri: bu dosyanın sonundaki ORTAK ÇEKİRDEK bölümü
// ============================================================================

// ============================================================================
// TELEFON BİLDİRİMLERİ — ORTAK ÇEKİRDEK (Aşama 34)
// Dış paket KULLANMAZ: bildirim şifreleme ve imza Node.js'in kendi crypto modülüyle yapılır (RFC 8291 / RFC 8292).
//
// Web Push: bildirim, telefonun / bilgisayarın tarayıcısına (Chrome, Safari, Edge…) gider; site kapalıyken de gelir.
// Ücretsizdir (SMS değildir). Alıcılar her zaman SUNUCUDA veritabanından bulunur; tarayıcıdan alıcı kabul edilmez.
//
// Vercel ortam değişkenleri (Settings > Environment Variables):
//   VAPID_PUBLIC_KEY   (zorunlu)  ortak anahtar (base64url, 65 bayt)
//   VAPID_PRIVATE_KEY  (zorunlu)  gizli anahtar (base64url, 32 bayt)
//   VAPID_SUBJECT      (isteğe bağlı) ör. mailto:okul@ornek.com  (yoksa yönetici e-postası kullanılır)
//   SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY  (zaten tanımlı)
// ============================================================================
import crypto from 'node:crypto';
import { ikiAdimEksik, IKI_ADIM_MESAJ } from './_ikiAdim.js'; // Aşama 294
import * as dondurma from './_dondurma.js'; // Aşama 368
import { HEAD_ADMIN_EMAIL } from './_sahip.js'; // Aşama 379: tek yerde
import { kisaYoklamaUrl } from './_yoklamaKisa.js'; // Aşama 694
import { hatirlatmaGerekir, odevHedefListesi } from './_odevKural.js'; // Aşama 709, 710
// Aşama 75: izin dosyası güvenli yüklenir; eksikse bildirimler eskisi gibi gider
let policyModCache;
async function policyMod() {
  if (policyModCache === undefined) {
    try {
      policyModCache = await import('./_notifyPolicy.js');
    } catch (err) {
      console.error('[push] api/_notifyPolicy.js yüklenemedi:', err && err.message);
      policyModCache = null;
    }
  }
  return policyModCache;
}

const DEFAULT_SUPABASE_URL = 'https://ikkmlahnsnzzuagmaxqg.supabase.co';

export function pushEnv() {
  return {
    url: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, ''),
    anon: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
    service: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    vapidPublic: (process.env.VAPID_PUBLIC_KEY || '').trim(),
    vapidPrivate: (process.env.VAPID_PRIVATE_KEY || '').trim(),
    vapidSubject: (process.env.VAPID_SUBJECT || `mailto:${HEAD_ADMIN_EMAIL}`).trim(),
    cronSecret: process.env.CRON_SECRET || '',
  };
}
export const pushConfigured = () => {
  const e = pushEnv();
  return !!(e.vapidPublic && e.vapidPrivate && e.service);
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ----------------------------------------------------------------------------- Supabase REST
export async function rest(path, { token, method = 'GET', body, prefer } = {}) {
  const e = pushEnv();
  const isService = token === 'service';
  const headers = {
    apikey: isService ? e.service : e.anon,
    ...(isService && e.service.startsWith('sb_') ? {} : { Authorization: `Bearer ${isService ? e.service : token}` }),
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${e.url}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!r.ok) {
    const err = new Error(`Veritabanı isteği başarısız (${r.status}): ${(data && data.message) || text}`.slice(0, 300));
    err.status = r.status;
    throw err;
  }
  return data;
}
export const inList = (ids) => `(${ids.map((x) => `"${encodeURIComponent(String(x).replace(/["\\]/g, ''))}"`).join(',')})`;
export const arr = (v) => {
  if (Array.isArray(v)) return v.filter((x) => typeof x === 'string' && x);
  if (typeof v === 'string' && v.startsWith('[')) {
    try {
      return arr(JSON.parse(v));
    } catch {
      return [];
    }
  }
  return [];
};
const uniq = (list) => Array.from(new Set(list.filter((x) => typeof x === 'string' && x)));
const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// Aşama 368: dondurulmuş kurum denetimi için service okuma
const okuServis = (path) => rest(path, { token: 'service' });

// ----------------------------------------------------------------------------- Aşama 746: bildirimde kurum adı
// Bildirimin ilk (kalın) satırı kurumun "Bildirim adı" (Kurum Ayarları; boşsa kurum adı), eski başlık ve metin altında.
// "blrEdu sitesinden" / "biliredu.com" satırını cihaz yazar, siteden kaldırılamaz. Kural istemcide lib/bildirimAdi.ts ile aynı.
/** Kurum satırından bildirimde görünen ad; bireysel hesapta ad girilmemişse '' (eski biçim) */
export function bildirimAdiSec(k) {
  const ad = clip(k && k.bildirim_adi, 40);
  if (ad) return ad;
  return k && k.tur === 'bireysel' ? '' : clip(k && k.name, 40);
}
/** Gönderilecek bildirim gövdesi; kurumAd boşsa eski biçim aynen */
export function bildirimPaketi(payload, kurumAd) {
  const baslik = clip(payload.title, 80);
  const metin = clip(payload.body, 180);
  return {
    title: kurumAd || baslik,
    body: kurumAd ? [baslik, metin].filter(Boolean).join('\n') : metin,
    url: payload.url || '/',
    tag: payload.tag || undefined,
  };
}
const kurumAdOnbellek = new Map(); // kurum id → { at, v }
/** auth id → bildirim adı (kurumsuz ya da okunamayan kişi listede olmaz) */
async function kurumBildirimAdlari(uids) {
  const kurumOf = new Map();
  await chunked(uids, 100, async (part) => {
    const [t, s] = await Promise.all([
      rest(`teachers?select=auth_user_id,kurum_id&auth_user_id=in.${inList(part)}&kurum_id=not.is.null`, { token: 'service' }),
      rest(`students?select=auth_user_id,kurum_id&auth_user_id=in.${inList(part)}&kurum_id=not.is.null`, { token: 'service' }),
    ]);
    for (const r of [...(t || []), ...(s || [])]) if (!kurumOf.has(String(r.auth_user_id))) kurumOf.set(String(r.auth_user_id), String(r.kurum_id));
  });
  const eksik = [...new Set(kurumOf.values())].filter((k) => {
    const h = kurumAdOnbellek.get(k);
    return !h || Date.now() - h.at > 5 * 60 * 1000;
  });
  if (eksik.length) {
    let rows;
    try {
      rows = await rest(`kurumlar?select=id,name,tur,bildirim_adi&id=in.${inList(eksik)}`, { token: 'service' });
    } catch {
      rows = await rest(`kurumlar?select=id,name,tur&id=in.${inList(eksik)}`, { token: 'service' }); // 746 SQL'i yoksa kurum adı
    }
    for (const k of rows || []) kurumAdOnbellek.set(String(k.id), { at: Date.now(), v: bildirimAdiSec(k) });
  }
  const out = new Map();
  for (const [u, k] of kurumOf) {
    const v = kurumAdOnbellek.get(k)?.v;
    if (v) out.set(u, v);
  }
  return out;
}

async function chunked(ids, size, fn) {
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(...((await fn(ids.slice(i, i + size))) || []));
  return out;
}

// ----------------------------------------------------------------------------- Kimlik -> giriş hesabı (auth) eşlemesi
// Aşama 636: bildirime dokununca açılacak yer. hash = bölüm (#/teacher/etuts); ac = alt sayfa { ui: { anahtar: değer } }
// ve/veya kayıt odağı { odak: { type, id } }. İstemci yalnız izinli anahtarları uygular (src/lib/bildirimAdres.ts).
export function bildirimAdresi(hash, ac) {
  return `/${ac ? `?ac=${encodeURIComponent(JSON.stringify(ac))}` : ''}${hash}`;
}

// Aşama 636: koç → öğrencinin o koça ait açık grubu (bildirim koçluk dosyasını açsın diye)
async function kocGrupHaritasi(studentId, koclar) {
  const harita = new Map();
  try {
    const uyelik = await rest(`kocluk_grup_uyeleri?select=grup_id&student_id=eq.${encodeURIComponent(studentId)}&cikis_at=is.null`, { token: 'service' });
    const ids = uniq((uyelik || []).map((u) => u.grup_id));
    if (!ids.length) return harita;
    const gruplar = await rest(`kocluk_gruplari?select=id,koc_id&id=in.${inList(ids)}&arsiv_at=is.null&koc_id=in.${inList(koclar)}`, { token: 'service' });
    for (const g of gruplar || []) if (g && g.koc_id && !harita.has(g.koc_id)) harita.set(g.koc_id, g.id);
  } catch {
    /* grup okunamazsa bildirim Koçluk grupları listesini açar */
  }
  return harita;
}
function koclukAdresi(grupId, studentId, sekme) {
  return bildirimAdresi('#/teacher/students', { ui: grupId ? { 'students.tab': 'kocluk', 'kocluk.ogrenci': { g: grupId, o: studentId, s: sekme } } : { 'students.tab': 'kocluk' } });
}
// Aşama 686: öğrencinin Soru Takibi sayfası (grup = Soru Takibi'nde göremeyen koç için koçluk dosyası yedeği)
export function soruTakibiAdresi(studentId, grupId) {
  return bildirimAdresi('#/teacher/question_tracking', { soru: grupId ? { o: studentId, g: grupId } : { o: studentId } });
}

export async function studentAuthIds(studentIds) {
  const ids = uniq(studentIds);
  if (!ids.length) return [];
  const rows = await chunked(ids, 100, (part) => rest(`students?select=id,auth_user_id,status&id=in.${inList(part)}`, { token: 'service' }));
  return uniq(rows.filter((s) => s.auth_user_id && (!s.status || s.status === 'active')).map((s) => s.auth_user_id));
}
export async function teacherAuthIds(teacherIds) {
  const ids = uniq(teacherIds).filter((id) => !id.startsWith('ext-')); // dış (kayıtsız) etüt öğretmenlerinin hesabı yok
  if (!ids.length) return [];
  const rows = await chunked(ids, 100, (part) => rest(`teachers?select=id,auth_user_id,status&id=in.${inList(part)}`, { token: 'service' }));
  return uniq(rows.filter((t) => t.auth_user_id && (!t.status || t.status === 'approved')).map((t) => t.auth_user_id));
}

// ----------------------------------------------------------------------------- Gönderim
// Web Push gönderimi (dış paket olmadan)
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(String(s || '').trim().replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'), 'base64url');

let vapidKey = null; // { key: KeyObject, pub: string }
let vapidProblem = '';
function ensureVapid() {
  if (vapidKey) return true;
  const e = pushEnv();
  if (!e.vapidPublic || !e.vapidPrivate) return false;
  try {
    const pub = fromB64u(e.vapidPublic);
    const d = fromB64u(e.vapidPrivate);
    if (pub.length !== 65 || pub[0] !== 4 || d.length !== 32) {
      vapidProblem = `VAPID anahtarları hatalı biçimde (ortak ${pub.length}/65, gizli ${d.length}/32 bayt)`;
      console.error('[push]', vapidProblem);
      return false;
    }
    // Gizli anahtar ortak anahtarın eşi mi? (eşleşmezse Apple "BadJwtToken", Google 403 verir)
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(d);
    if (!ecdh.getPublicKey().equals(pub)) {
      vapidProblem = 'VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY ile eşleşmiyor (Vercel\'deki gizli anahtarı kontrol edin)';
      console.error('[push]', vapidProblem);
      return false;
    }
    const key = crypto.createPrivateKey({
      key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: b64u(d) },
      format: 'jwk',
    });
    vapidKey = { key, pub: b64u(pub) };
    return true;
  } catch (err) {
    vapidProblem = `VAPID anahtarı okunamadı: ${(err && err.message) || ''}`;
    console.error('[push]', vapidProblem);
    return false;
  }
}

function vapidAuth(endpoint) {
  const e = pushEnv();
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  let sub = String(e.vapidSubject || '').replace(/\s+/g, '').replace(/^["']|["']$/g, '');
  if (/^mailto:/i.test(sub)) sub = 'mailto:' + sub.slice(7);
  if (!/^mailto:[^@]+@[^@]+\.[^@]+$/.test(sub) && !/^https:\/\/[^/]+\.[^/]+/.test(sub)) sub = `mailto:${HEAD_ADMIN_EMAIL}`;
  const claims = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 3600, sub }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key: vapidKey.key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${vapidKey.pub}`;
}

const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

// RFC 8291 (aes128gcm) içerik şifrelemesi
function encryptPayload(p256dh, authSecret, text) {
  const uaPublic = fromB64u(p256dh);
  const auth = fromB64u(authSecret);
  const ecdh = crypto.createECDH('prime256v1');
  const asPublic = ecdh.generateKeys();
  const shared = ecdh.computeSecret(uaPublic);
  const salt = crypto.randomBytes(16);
  const prkKey = hmac(auth, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])])).subarray(0, 32);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const enc = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(text, 'utf8'), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, enc]);
}

// Aşama 290: sunucunun istek atabileceği bildirim servisleri (Chrome/Edge/Samsung/Opera: FCM; Safari: Apple;
// Firefox: Mozilla; eski Edge: Windows). Abonelik adresini istemci gönderdiği için başka adres kabul edilmez.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^[a-z0-9-]+\.push\.apple\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];
export function pushEndpointOk(endpoint) {
  try {
    const u = new URL(String(endpoint || ''));
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
    const h = u.hostname.toLowerCase();
    return PUSH_HOSTS.some((re) => re.test(h));
  } catch {
    return false;
  }
}

async function sendOne(sub, text, { TTL = 6 * 3600, urgency = 'high' } = {}) {
  const body = encryptPayload(sub.keys.p256dh, sub.keys.auth, text);
  const r = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: vapidAuth(sub.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(TTL),
      Urgency: urgency,
    },
    body,
    redirect: 'error', // Aşama 290: bildirim servisi başka adrese yönlendiremez
  });
  if (r.status >= 200 && r.status < 300) return;
  const err = new Error(`Bildirim servisi ${r.status}`);
  err.statusCode = r.status;
  err.body = await r.text().catch(() => '');
  throw err;
}

// Aynı bildirim aynı kişiye bir kez: anahtar ilk kez yazılabilirse true
async function claim(key) {
  try {
    const rows = await rest('push_log?on_conflict=key', {
      token: 'service',
      method: 'POST',
      body: [{ key: String(key).slice(0, 300) }],
      prefer: 'resolution=ignore-duplicates,return=representation',
    });
    return Array.isArray(rows) && rows.length > 0;
  } catch (err) {
    console.error('[push] kayıt hatası', err && err.message);
    return false;
  }
}

// Aşama 290: çok anahtar için tek istek. Dönen küme = ilk kez yazılabilen (gönderilecek) anahtarlar.
// Hata olursa boş küme döner: çift bildirim göndermektense hiç göndermemek (claim ile aynı kural).
async function claimMany(keys) {
  const list = uniq(keys.map((k) => String(k).slice(0, 300)));
  if (!list.length) return new Set();
  try {
    const rows = await rest('push_log?on_conflict=key', {
      token: 'service',
      method: 'POST',
      body: list.map((key) => ({ key })),
      prefer: 'resolution=ignore-duplicates,return=representation',
    });
    return new Set((Array.isArray(rows) ? rows : []).map((r) => r.key));
  } catch (err) {
    console.error('[push] toplu kayıt hatası', err && err.message);
    return new Set();
  }
}

// Aşama 290: en çok n iş aynı anda (bildirim servislerini ve işlev belleğini zorlamadan paralel gönderim)
async function havuz(items, n, fn) {
  let i = 0;
  const isci = async () => {
    while (i < items.length) await fn(items[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, isci));
}

/**
 * Verilen kullanıcılara (auth id) bildirim gönderir.
 * payload: { title, body, url, tag }
 * dedupe: verilirse her kullanıcı için `${dedupe}:${kullanıcı}` anahtarıyla en fazla bir kez gönderilir.
 */
export async function sendToUsers(userIds, payload, { dedupe, deadline, policy } = {}) {
  const out = { users: 0, devices: 0, sent: 0, failed: 0, removed: 0, lastError: '' };
  // Aşama 72: yöneticinin "Bildirim izinleri" ayarı (policy: [kategori, alıcı]); kapalıysa gönderilmez
  if (policy) {
    const pm = await policyMod();
    if (pm && !pm.allowed(await pm.loadPolicy(rest), policy[0], policy[1], 'push')) return out;
  }
  if (!ensureVapid()) {
    out.lastError = vapidProblem || 'VAPID anahtarları okunamadı';
    return out;
  }
  // Aşama 368: dondurulmuş kurumdaki kişiye bildirim gitmez (zamanlanmış hatırlatmalar da buradan geçer)
  const ids = await dondurma.dondurulmusDisinda(okuServis, uniq(userIds));
  if (!ids.length) return out;
  const hepsi = await chunked(ids, 100, (part) =>
    rest(`push_subscriptions?select=endpoint,p256dh,auth,user_id&user_id=in.${inList(part)}`, { token: 'service' })
  );
  // Aşama 290: bilinen bildirim servisi olmayan adrese sunucu istek atmaz (eski kayıtlar için de)
  const subs = hepsi.filter((s) => pushEndpointOk(s.endpoint));
  out.devices = subs.length;
  if (!subs.length) return out;
  const byUser = new Map();
  for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) || []), s]);
  // Aşama 746: her alıcıya kendi kurumunun adıyla; okunamazsa eski biçim (gönderim hiç durmaz)
  let adlar = new Map();
  try {
    adlar = await kurumBildirimAdlari(Array.from(byUser.keys()));
  } catch (err) {
    console.error('[push] kurum adı okunamadı', err && err.message);
  }
  const govdeler = new Map();
  const govde = (u) => {
    const ad = adlar.get(String(u)) || '';
    if (!govdeler.has(ad)) govdeler.set(ad, JSON.stringify(bildirimPaketi(payload, ad)));
    return govdeler.get(ad);
  };
  // Aşama 290: eskiden her kullanıcı için sırayla bir kayıt isteği + gönderim yapılıyordu; 500+ alıcıda süre dolunca
  // döngü kesiliyor, kalanlar bildirimi hiç almıyordu. Artık "bir kez gönder" kaydı 200'lük toplu istekle alınır,
  // gönderim 25 cihaz birden yapılır (500 alıcı ≈ 3 kayıt isteği + 20 tur).
  const uids = Array.from(byUser.keys());
  for (let i = 0; i < uids.length; i += 200) {
    if (deadline && Date.now() > deadline) break;
    const part = uids.slice(i, i + 200);
    const izinli = dedupe ? await claimMany(part.map((u) => `${dedupe}:${u}`)) : null;
    const gidecek = izinli ? part.filter((u) => izinli.has(`${dedupe}:${u}`.slice(0, 300))) : part;
    out.users += gidecek.length;
    const cihazlar = gidecek.flatMap((u) => byUser.get(u));
    await havuz(cihazlar, 25, async (s) => {
        try {
          await sendOne({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, govde(s.user_id), { TTL: 6 * 3600, urgency: 'high' });
          out.sent++;
        } catch (err) {
          const code = err && err.statusCode;
          if (code === 404 || code === 410) {
            // Cihaz aboneliği bitmiş (uygulama silinmiş / izin kaldırılmış): kaydı sil
            out.removed++;
            out.lastError = `abonelik geçersiz (${code})`;
            try {
              await rest(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { token: 'service', method: 'DELETE' });
            } catch {}
          } else {
            out.failed++;
            out.lastError = `${code || 'ağ'} ${err && err.body ? String(err.body).slice(0, 120) : (err && err.message) || ''}`.trim();
            console.error('[push] gönderilemedi', code, err && err.body ? String(err.body).slice(0, 200) : err && err.message);
          }
        }
    });
  }
  return out;
}
const addOut = (a, b) => ({ users: a.users + b.users, sent: a.sent + b.sent, failed: a.failed + b.failed, removed: a.removed + b.removed });
const EMPTY = { users: 0, sent: 0, failed: 0, removed: 0 };

// ----------------------------------------------------------------------------- Türkiye saati yardımcıları
export function istanbulNow() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export function addDaysStr(dateStr, delta) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + delta)).toISOString().slice(0, 10);
}
const absMinutes = (dateStr, minute) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 60000 + minute : null;
};
// Son teslim yerel ("2026-10-05T23:59") ya da UTC ("…Z") kaydedilmiş olabilir: Türkiye saatine çevir
function toIstanbulLocal(str) {
  const s = String(str || '');
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(s)) return s;
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const shortTr = (ymd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  return m ? `${+m[3]} ${AYLAR[+m[2] - 1]}` : String(ymd || '');
};

// ----------------------------------------------------------------------------- Etüt satırı
function parseEtutMeta(row) {
  try {
    if (row.notes && typeof row.notes === 'object') return row.notes;
    if (typeof row.notes === 'string' && row.notes.trim().startsWith('{')) return JSON.parse(row.notes);
  } catch {}
  return {};
}
// Aşama 179: yoklama ayrı tabloda (sql/178). Yoklama var mı bilgisi etütle tek istekte okunur.
// Aşama 196: tablosuz eski okuma kaldırıldı; etut_yoklama yoksa hata olduğu gibi döner.
async function restEtuts(filter) {
  return rest(`etuts?select=*,etut_yoklama(student_id)&${filter}`, { token: 'service' });
}
export function etutInfo(row) {
  const meta = parseEtutMeta(row);
  const m = /^(\d{1,2}):(\d{2})/.exec(String(row.time || ''));
  return {
    id: row.id,
    date: String(row.date || '').slice(0, 10),
    time: m ? `${m[1].padStart(2, '0')}:${m[2]}` : '',
    start: m ? Number(m[1]) * 60 + Number(m[2]) : null,
    duration: Number(row.duration) || 45,
    subject: row.subject || 'Etüt',
    topic: row.topic || '',
    location: row.location || '',
    teacherIds: uniq([row.etut_teacher_id || meta.teacherId, ...arr(row.etut_teacher_ids), ...arr(meta.teacherIds)]),
    studentIds: arr(row.assigned_student_ids),
    // Aşama 196: yalnız etut_yoklama tablosu (notes içindeki eski kopyaya bakılmaz)
    hasAttendance: Array.isArray(row.etut_yoklama) && row.etut_yoklama.length > 0,
    expectsAttendance: arr(row.assigned_student_ids).length > 0 || meta.assignedStudentIds === 'all' || (Array.isArray(meta.assignedStudentIds) && meta.assignedStudentIds.length > 0),
  };
}
const etutLine = (e) => [e.time && `saat ${e.time}`, e.subject + (e.topic ? ` – ${e.topic}` : ''), e.location].filter(Boolean).join(' · ');

// ============================================================================
// ZAMANLANMIŞ HATIRLATMALAR (Supabase zamanlayıcısı her 10 dakikada /api/push?task=tick çağırır)
// Her hatırlatma kişi başına bir kez gider (push_log). Gece 22:30 – 07:30 arası hatırlatma gönderilmez.
// ============================================================================
export const ETUT_SOON_FROM = 40; // etüt başlamadan en çok 40 dk önce …
export const ETUT_SOON_TO = 5; // … en az 5 dk önce (10 dakikalık zamanlayıcıyla ~30 dk önce gider)
export const NOATT_AFTER_MIN = 15; // etüt bittikten 15 dk sonra yoklama hâlâ yoksa etüt öğretmenine
export const HW_DUE_EVENING = 17 * 60; // yarın teslim edilecek ödevler: bugün 17:00'den sonra
export const HW_DUE_MORNING = 8 * 60; // bugün teslim edilecek ödevler: sabah 08:00'den sonra
export const PLAN_MORNING = 8 * 60; // günlük plan: sabah 08:00'den sonra
export const QUESTION_EVENING = 20 * 60; // günlük soru sayısı: akşam 20:00'den sonra
const QUIET_START = 22 * 60 + 30;
const QUIET_END = 7 * 60 + 30;

async function tickEtutSoon(now, deadline) {
  let out = EMPTY;
  const rows = await restEtuts(`date=like.${now.date}*`);
  for (const row of rows || []) {
    if (!row || typeof row.id !== 'string' || row.id.startsWith('__')) continue;
    const e = etutInfo(row);
    if (e.start === null) continue;
    const left = e.start - now.minutes;
    if (left > ETUT_SOON_FROM || left < ETUT_SOON_TO) continue;
    const payload = { title: `Etüdün ${left} dk sonra başlıyor`, body: etutLine(e), tag: `etut-${e.id}` };
    const stu = await studentAuthIds(e.studentIds);
    out = addOut(out, await sendToUsers(stu, { ...payload, url: '/#/student/etuts' }, { dedupe: `etut-soon:${e.id}`, deadline, policy: ['etut', 'ogrenci'] }));
    const tch = await teacherAuthIds(e.teacherIds);
    out = addOut(
      out,
      await sendToUsers(tch, { ...payload, title: `Etüdünüz ${left} dk sonra başlıyor`, url: '/#/teacher/etuts' }, { dedupe: `etut-soon:${e.id}`, deadline, policy: ['etut', 'ogretmen'] })
    );
  }
  return out;
}

async function tickNoAttendance(now, deadline) {
  let out = EMPTY;
  const nowAbs = absMinutes(now.date, now.minutes);
  const rows = await restEtuts(`date=gte.${addDaysStr(now.date, -1)}&date=lt.${addDaysStr(now.date, 1)}`);
  for (const row of rows || []) {
    if (!row || typeof row.id !== 'string' || row.id.startsWith('__')) continue;
    const e = etutInfo(row);
    if (e.hasAttendance || !e.expectsAttendance) continue;
    const endMin = e.start === null ? 24 * 60 - 1 : e.start + e.duration;
    const endAbs = absMinutes(e.date, endMin);
    // Bitişinden 15 dk sonra; 12 saatten eski etütler için artık gönderilmez
    if (endAbs === null || nowAbs < endAbs + NOATT_AFTER_MIN || nowAbs > endAbs + 12 * 60) continue;
    const tch = await teacherAuthIds(e.teacherIds);
    out = addOut(
      out,
      await sendToUsers(
        tch,
        { title: 'Etüt yoklaması alınmadı', body: `${shortTr(e.date)} ${etutLine(e)} — yoklamayı girmeyi unutmayın.`, url: bildirimAdresi('#/teacher/etuts', { ui: { 'etut.view': 'attendance' } }), tag: `noatt-${e.id}` },
        { dedupe: `etut-noatt:${e.id}`, deadline, policy: ['yoklama_eksik', 'ogretmen'] } // Aşama 631: kendi izin satırı
      )
    );
    await ogretmeneYoklamaSms(e); // Aşama 631
  }
  return out;
}

// Aşama 631: etüt yoklaması alınmadıysa etüdün öğretmen(ler)ine SMS (e-posta değil), telefon bildirimiyle aynı turda.
// İzin: Bildirim izinleri › "Etüt yoklaması alınmadı" › Öğretmen › SMS (varsayılan açık). Etüt başına bir kez (sms_log).
// Telefon korumalı teacher_contacts'tan; dış (kayıtsız) etüt öğretmeninin telefonu yok. Dondurulmuş kurumda gitmez.
let smsModCache;
async function smsMod() {
  if (smsModCache === undefined) {
    try {
      smsModCache = await import('./_sms.js');
    } catch (err) {
      console.error('[push] api/_sms.js yüklenemedi:', err && err.message);
      smsModCache = null;
    }
  }
  return smsModCache;
}
// Aşama 694: SMS metni kısa tutulur (≈150 karakter, 2 parça): gün, saat, ders (konu/yer yok; en çok 40 karakter),
// ardından bağlantı hiç kesilmeden.
export function yoklamaSmsMetni(e, teacherId) {
  const link = kisaYoklamaUrl(e.id, teacherId) || 'https://www.biliredu.com';
  let bilgi = [shortTr(e.date), e.time, e.subject].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (bilgi.length > 40) bilgi = `${bilgi.slice(0, 39).trimEnd()}…`;
  return `Etüt yoklaması girilmedi: ${bilgi}. Yoklama: ${link}`;
}
async function ogretmeneYoklamaSms(e) {
  try {
    const pm = await policyMod();
    const sm = await smsMod();
    if (!pm || !sm || !sm.smsConfigured()) return;
    if (!pm.allowed(await pm.loadPolicy(rest), 'yoklama_eksik', 'ogretmen', 'sms')) return;
    const ids = uniq(e.teacherIds).filter((id) => !id.startsWith('ext-'));
    if (!ids.length) return;
    const ogretmenler = (await rest(`teachers?select=id,kurum_id,status&id=in.${inList(ids)}`, { token: 'service' })) || [];
    const acik = [];
    for (const t of ogretmenler) {
      if (t.status && t.status !== 'approved') continue;
      if (t.kurum_id && (await dondurma.kurumDondurulmus(okuServis, t.kurum_id))) continue;
      acik.push(String(t.id));
    }
    if (!acik.length) return;
    const tel = (await rest(`teacher_contacts?select=teacher_id,phone&teacher_id=in.${inList(acik)}`, { token: 'service' })) || [];
    // Aşama 694: site adresi yerine öğretmene özel kısa, imzalı, girişsiz yoklama bağlantısı (e-postadakiyle aynı sayfa).
    // Bağlantı hiç kesilmez; gerekirse yalnız baştaki etüt açıklaması kısaltılır. Kod üretilemezse eskisi gibi site adresi.
    const jobs = tel
      .filter((r) => r && r.phone && r.teacher_id)
      .map((r) => ({ event: 'etut-noatt-ogretmen', refId: String(e.id), role: 'ogretmen', phone: String(r.phone), text: yoklamaSmsMetni(e, String(r.teacher_id)), once: true }));
    if (!jobs.length) return;
    const r = await sm.dispatchSms(rest, jobs);
    if (r.errors && r.errors.length) console.error('[sms] yoklama alınmadı', r.errors.join(' | '));
  } catch (err) {
    console.error('[push] yoklama SMS hatası', err && err.message); // bildirim turu etkilenmez
  }
}

async function homeworkPending(hw) {
  const liste = odevHedefListesi(hw); // Aşama 710: dondurulmuş liste (pasif öğrenciler aşağıda süzülür)
  const studentIds = liste
    ? liste.length
      ? (await chunked(liste, 100, (part) => rest(`students?select=id,status&id=in.${inList(part)}`, { token: 'service' })))
          .filter((s) => !s.status || s.status === 'active')
          .map((s) => s.id)
      : []
    : arr(hw.target_student_ids).length
    ? arr(hw.target_student_ids)
    : (await chunked(arr(hw.target_class_ids), 50, (part) => rest(`students?select=id,status&class_id=in.${inList(part)}`, { token: 'service' })))
        .filter((s) => !s.status || s.status === 'active')
        .map((s) => s.id);
  if (!studentIds.length) return [];
  // Aşama 709 (B14-01): e-posta hatırlatmasıyla aynı kural (api/_odevKural.js)
  const subs = await rest(`homework_submissions?select=*&homework_id=eq.${encodeURIComponent(hw.id)}`, { token: 'service' });
  const done = new Set((subs || []).filter((s) => !hatirlatmaGerekir(s)).map((s) => s.student_id));
  return studentIds.filter((id) => !done.has(id));
}

async function tickHomeworkDue(now, deadline) {
  let out = EMPTY;
  const checks = [];
  if (now.minutes >= HW_DUE_EVENING) checks.push({ day: addDaysStr(now.date, 1), when: 'Yarın', key: 'hw-due1' });
  if (now.minutes >= HW_DUE_MORNING) checks.push({ day: now.date, when: 'Bugün', key: 'hw-due0' });
  for (const c of checks) {
    const seen = new Set();
    const list = [];
    for (const day of [c.day, addDaysStr(c.day, -1)]) {
      const part = await rest(`homeworks?select=*&due_date=like.${day}*`, { token: 'service' });
      for (const h of part || []) if (h && typeof h.id === 'string' && !h.id.startsWith('__') && !seen.has(h.id)) (seen.add(h.id), list.push(h));
    }
    for (const hw of list) {
      if (deadline && Date.now() > deadline) return out;
      const local = toIstanbulLocal(hw.due_date);
      if (!local.startsWith(c.day)) continue;
      const time = local.length >= 16 ? local.slice(11, 16) : '';
      // Bugün teslimse ve saati geçtiyse hatırlatma gönderilmez
      if (c.when === 'Bugün' && time) {
        const [hh, mm] = time.split(':').map(Number);
        if (hh * 60 + mm <= now.minutes) continue;
      }
      const pending = await homeworkPending(hw);
      if (!pending.length) continue;
      const users = await studentAuthIds(pending);
      out = addOut(
        out,
        await sendToUsers(
          users,
          {
            title: `${c.when} teslim: ${hw.title || 'Ödev'}`,
            body: `${hw.subject || 'Ödev'}${time && time !== '23:59' ? ` · saat ${time}` : ''} — henüz teslim etmedin.`,
            url: '/#/student/homework',
            tag: `hw-${hw.id}`,
          },
          // Aşama 714 (B14-03): anahtarda son teslim günü var; tarih ertelenince yeni tarihe de hatırlatma gider
          { dedupe: `${c.key}:${hw.id}:${c.day}`, deadline, policy: ['odev', 'ogrenci'] }
        )
      );
    }
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 45e: günlük soru hedefi
// Öğrencinin bugünkü soru hedefi (ekrandaki "günlük hedef" ile aynı kurallar: utils/targetDays.ts):
//  * öğrencinin kendi hedefleri + sınıfının hedefleri (aynı öğretmenin aynı derste öğrenciye özel hedefi varsa sınıf hedefi sayılmaz)
//  * plandan gelen 0 soruluk konu kayıtları hedef değildir
//  * aynı derse birden çok öğretmen hedef verdiyse en büyüğü
const SUBJECT_MAP = { 'Fen Bilgisi': 'Fen Bilimleri', Edebiyat: 'Türk Dili ve Edebiyatı' };
const SHORT_SUBJECTS = {
  Matematik: 'Mat', 'Fen Bilimleri': 'Fen', Türkçe: 'Türk', 'Türk Dili ve Edebiyatı': 'Edb', 'Sosyal Bilgiler': 'Sos',
  'T.C. İnkılap Tarihi': 'İnk', 'Din Kültürü': 'Din', İngilizce: 'İng', Geometri: 'Geo', Fizik: 'Fiz', Kimya: 'Kim',
  Biyoloji: 'Biy', Tarih: 'Tar', Coğrafya: 'Coğ', Felsefe: 'Fel',
};
const normSubject = (v) => {
  const t = String(v || '').trim();
  return SUBJECT_MAP[t] || t;
};
const subjectList = (v) => uniq(String(v || '').split(',').map(normSubject).filter(Boolean));
const shortSubject = (v) => {
  const t = normSubject(v);
  return SHORT_SUBJECTS[t] || (t.length > 5 ? t.slice(0, 4) : t);
};
const PLAN_TOPIC_PREFIX = 'Günlük plandan aktarılan konular';
const PLAN_Q_NOTE = 'Haftalık plandan aktarılan soru hedefi.';
const tTotal = (t) => Number(t.targetQuestions ?? t.weeklyTarget) || 0;
const isFlex = (t) => !!t.dailyTargets && typeof t.dailyTargets === 'object' && Object.keys(t.dailyTargets).length > 0;
function isPendingPlan(t) {
  const total = tTotal(t);
  if (total > 1) return false;
  if (t.fromPlan && t.notes === PLAN_Q_NOTE && total >= 1) return false;
  if (t.fromPlan || String(t.notes || '').startsWith(PLAN_TOPIC_PREFIX)) return true;
  const hasTopics = !!t.dailyTopics && typeof t.dailyTopics === 'object' && Object.keys(t.dailyTopics).length > 0;
  return hasTopics || isFlex(t) || total <= 0;
}
function tEnd(t) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(t.weekEndDate || ''))) return t.weekEndDate;
  const st = String(t.weekStartDate || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(st) ? addDaysStr(st, Math.max(1, Number(t.targetDays) || 7) - 1) : st;
}
function tForDay(t, ymd) {
  const st = String(t.weekStartDate || '').slice(0, 10);
  if (!st || ymd < st || ymd > tEnd(t)) return 0;
  if (isFlex(t)) {
    const v = Number(t.dailyTargets[ymd]);
    return Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;
  }
  const total = Math.max(1, Number(t.targetQuestions || t.weeklyTarget) || 1);
  return Math.max(1, Number(t.dailyTarget) || Math.round(total / Math.max(1, Number(t.targetDays) || 7)) || 1);
}
function shareFor(t, subject) {
  const st = t.subjectTargets;
  if (Array.isArray(st)) return Number((st.find((x) => x && normSubject(x.subject) === subject) || {}).target) || 0;
  let share = 0;
  if (st && typeof st === 'object') for (const [k, v] of Object.entries(st)) if (normSubject(k) === subject) share = Number(v) || 0;
  return share;
}
/** Hedefin bugünkü parçaları: [{ key, label, subjects, n }] (key aynı olan parçalardan en büyüğü alınır) */
function targetParts(t, ymd) {
  const day = tForDay(t, ymd);
  if (day <= 0) return [];
  const list = subjectList(t.subject);
  if (!list.length) return [{ key: '*', label: 'Genel', subjects: [], n: day }];
  if (list.length === 1) return [{ key: list[0], label: shortSubject(list[0]), subjects: list, n: day }];
  const total = Math.max(1, Number(t.targetQuestions || t.weeklyTarget) || 1);
  const parts = [];
  for (const sub of list) {
    const share = shareFor(t, sub);
    if (share > 0) parts.push({ key: sub, label: shortSubject(sub), subjects: [sub], n: Math.max(1, Math.round((share * day) / total)) });
  }
  if (parts.length) return parts;
  const key = [...list].sort().join('+');
  return [{ key, label: list.map(shortSubject).join('+'), subjects: list, n: day }];
}
const ownerOf = (t) => t.assignedByTeacherId || (t.createdBy ? `auth:${t.createdBy}` : 'eski');

/** students: [{ id, class_id }] → Map(studentId → { parts: [{key,label,subjects,n}], total }) */
async function loadDailyTargets(students, ymd) {
  const out = new Map();
  if (!students.length) return out;
  const from = addDaysStr(ymd, -70);
  const parse = (r) => {
    const data = r.data && typeof r.data === 'object' ? r.data : {};
    return {
      ...data,
      targetType: r.target_type === 'class' ? 'class' : 'student',
      studentId: r.target_type === 'class' ? undefined : r.student_id || data.studentId,
      classId: r.class_id || data.classId,
      weekStartDate: String(r.week_start_date || data.weekStartDate || '').slice(0, 10),
      createdBy: r.created_by || data.createdBy,
    };
  };
  const own = await chunked(
    students.map((s) => s.id),
    80,
    (part) => rest(`question_targets?select=*&student_id=in.${inList(part)}&week_start_date=gte.${from}&week_start_date=lte.${ymd}`, { token: 'service' }).catch(() => [])
  );
  const classIds = uniq(students.map((s) => s.class_id).filter(Boolean));
  const cls = classIds.length
    ? await chunked(classIds, 60, (part) =>
        rest(`question_targets?select=*&target_type=eq.class&class_id=in.${inList(part)}&week_start_date=gte.${from}&week_start_date=lte.${ymd}`, { token: 'service' }).catch(() => [])
      )
    : [];
  const ownBy = new Map();
  for (const t of own.map(parse)) {
    if (t.targetType === 'class' || isPendingPlan(t)) continue;
    const list = ownBy.get(t.studentId) || [];
    list.push(t);
    ownBy.set(t.studentId, list);
  }
  const clsBy = new Map();
  for (const t of cls.map(parse)) {
    if (isPendingPlan(t)) continue;
    const list = clsBy.get(t.classId) || [];
    list.push(t);
    clsBy.set(t.classId, list);
  }
  for (const st of students) {
    const mine = (ownBy.get(st.id) || []).filter((t) => tForDay(t, ymd) > 0);
    const fromClass = (clsBy.get(st.class_id) || []).filter(
      (c) =>
        tForDay(c, ymd) > 0 &&
        !mine.some((o) => ownerOf(o) === ownerOf(c) && subjectList(o.subject).sort().join('|') === subjectList(c.subject).sort().join('|'))
    );
    const best = new Map();
    for (const t of [...mine, ...fromClass]) {
      for (const p of targetParts(t, ymd)) {
        const cur = best.get(p.key);
        if (!cur || p.n > cur.n) best.set(p.key, p);
      }
    }
    const parts = [...best.values()].sort((a, b) => b.n - a.n);
    const total = parts.reduce((a, p) => a + p.n, 0);
    if (total > 0) out.set(st.id, { parts, total });
  }
  return out;
}
const partsText = (parts) => parts.map((p) => `${p.label} ${p.n}`).join(' · ');

/** Bildirimi açmış (aktif) öğrenciler: [{ id, auth_user_id, class_id }] */
async function pushStudents() {
  const subs = await rest(`push_subscriptions?select=user_id&role=eq.student`, { token: 'service' });
  const userIds = uniq((subs || []).map((s) => s.user_id));
  if (!userIds.length) return [];
  const rows = await chunked(userIds, 100, (part) =>
    rest(`students?select=id,auth_user_id,class_id,status&auth_user_id=in.${inList(part)}`, { token: 'service' })
  );
  return rows.filter((s) => s.auth_user_id && (!s.status || s.status === 'active'));
}

// Sabah: bugünkü çalışma planı + bugünkü soru hedefi TEK bildirimde (ikisinden biri varsa)
async function tickPlanDaily(now, deadline) {
  if (now.minutes < PLAN_MORNING) return EMPTY;
  let out = EMPTY;
  // Bugünü kapsayabilecek, öğrenciye GÖNDERİLMİŞ planlar (plan haftanın herhangi bir gününde başlayabilir)
  const plans = await rest(
    `study_plans?select=id,student_id,week_start&sent_at=not.is.null&week_start=gte.${addDaysStr(now.date, -6)}&week_start=lte.${now.date}`,
    { token: 'service' }
  );
  const byStudent = new Map();
  if (plans && plans.length) {
    const planIds = plans.map((p) => p.id);
    const items = await chunked(planIds, 60, (part) =>
      rest(`study_plan_items?select=plan_id,student_id,week_start,day,subject,done_at&plan_id=in.${inList(part)}&sent_at=not.is.null`, { token: 'service' }) // Aşama 164: yalnız gönderilmiş görevler
    );
    for (const it of items) {
      if (it.done_at) continue;
      if (addDaysStr(String(it.week_start), Number(it.day) || 0) !== now.date) continue;
      const list = byStudent.get(it.student_id) || [];
      list.push(String(it.subject || '').trim());
      byStudent.set(it.student_id, list);
    }
  }
  // Soru hedefleri yalnızca bildirimi açmış öğrenciler için hesaplanır
  let targets = new Map();
  let authOf = new Map();
  try {
    const stu = await pushStudents();
    authOf = new Map(stu.map((s) => [s.id, s.auth_user_id]));
    targets = await loadDailyTargets(stu, now.date);
  } catch (err) {
    console.error('[push] hedef okunamadı', err && err.message);
  }
  const ids = uniq([...byStudent.keys(), ...targets.keys()]);
  for (const studentId of ids) {
    if (deadline && Date.now() > deadline) break;
    const subjects = byStudent.get(studentId) || [];
    const tg = targets.get(studentId);
    const names = uniq(subjects.filter(Boolean));
    const planText = names.length ? `${names.slice(0, 4).join(', ')}${names.length > 4 ? ' …' : ''}` : '';
    let title;
    let body;
    if (subjects.length && tg) {
      title = `Bugün: ${subjects.length} görev · ${tg.total} soru hedefi`;
      body = `${planText ? `Plan: ${planText}. ` : ''}Hedef: ${partsText(tg.parts)}`;
    } else if (subjects.length) {
      title = `Bugünkü çalışma planın: ${subjects.length} görev`;
      body = planText || 'Görevlerini işaretlemeyi unutma.';
    } else {
      title = `Bugünkü soru hedefin: ${tg.total} soru`;
      body = `${partsText(tg.parts)} — akşam çözdüklerini girmeyi unutma.`;
    }
    const users = authOf.has(studentId) ? [authOf.get(studentId)] : await studentAuthIds([studentId]);
    out = addOut(
      out,
      await sendToUsers(users, { title, body: clip(body, 180), url: subjects.length ? '/#/student' : '/#/student/questions', tag: `plan-${now.date}` }, { dedupe: `plan-day:${now.date}`, deadline, policy: ['plan', 'ogrenci'] })
    );
  }
  return out;
}

// Akşam: hedefi olan öğrenciye kalan soru sayısı; hedefi olmayan öğrenciye (hiç giriş yapmadıysa) genel hatırlatma.
// Hedefini tamamlayan öğrenciye bildirim gitmez.
async function tickQuestionDaily(now, deadline) {
  if (now.minutes < QUESTION_EVENING) return EMPTY;
  const active = await pushStudents();
  if (!active.length) return EMPTY;
  const logs = await chunked(
    active.map((s) => s.id),
    100,
    (part) => rest(`question_logs?select=student_id,total_questions,entries&date=eq.${now.date}&student_id=in.${inList(part)}`, { token: 'service' })
  );
  const solved = new Map(); // öğrenci → { total, bySubject: Map }
  for (const l of logs) {
    const cur = solved.get(l.student_id) || { total: 0, bySubject: new Map() };
    cur.total += Number(l.total_questions) || 0;
    for (const e of Array.isArray(l.entries) ? l.entries : []) {
      const sub = normSubject(e && e.subject);
      if (sub) cur.bySubject.set(sub, (cur.bySubject.get(sub) || 0) + (Number(e.questionCount) || 0));
    }
    solved.set(l.student_id, cur);
  }
  let targets = new Map();
  try {
    targets = await loadDailyTargets(active, now.date);
  } catch (err) {
    console.error('[push] hedef okunamadı', err && err.message);
  }
  let out = EMPTY;
  const plain = [];
  for (const st of active) {
    if (deadline && Date.now() > deadline) break;
    const done = solved.get(st.id) || { total: 0, bySubject: new Map() };
    const tg = targets.get(st.id);
    if (!tg) {
      if (done.total <= 0) plain.push(st.auth_user_id);
      continue;
    }
    const left = [];
    for (const p of tg.parts) {
      const got = p.subjects.length ? p.subjects.reduce((a, sub) => a + (done.bySubject.get(sub) || 0), 0) : done.total;
      if (got < p.n) left.push({ label: p.label, n: p.n - got });
    }
    if (!left.length) continue; // hedef tamam
    const leftTotal = left.reduce((a, x) => a + x.n, 0);
    const payload =
      done.total <= 0
        ? { title: `Bugünkü hedefin ${tg.total} soru`, body: `${partsText(tg.parts)} — henüz giriş yapmadın.` }
        : { title: `Hedefe ${leftTotal} soru kaldı`, body: `Bugün ${done.total} soru girdin. Kalan: ${left.map((x) => `${x.label} ${x.n}`).join(' · ')}` };
    out = addOut(
      out,
      await sendToUsers([st.auth_user_id], { ...payload, url: '/#/student/questions', tag: `soru-${now.date}` }, { dedupe: `soru-gun:${now.date}`, deadline, policy: ['soru', 'ogrenci'] })
    );
  }
  if (plain.length) {
    out = addOut(
      out,
      await sendToUsers(
        plain,
        { title: 'Bugünkü soru sayını girdin mi?', body: 'Bugün çözdüğün soruları girmeyi unutma.', url: '/#/student/questions', tag: `soru-${now.date}` },
        { dedupe: `soru-gun:${now.date}`, deadline, policy: ['soru', 'ogrenci'] }
      )
    );
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 230: ders yoklaması hatırlatma
// Ders bitiminden 10 dk sonra yoklama alınmadıysa dersin öğretmen(ler)ine ders başına BİR KEZ (push_log).
// Dersler veritabanında hesaplanır (sql/230 ders_hatirlat_tara, yalnız service_role). 230 SQL'i yoksa sessizce atlanır.
const dersYok = (err) => err && (err.status === 404 || /PGRST202|42883/.test(String(err.message || '')));
const dersSatiri = (d) => `${d.class_ad || 'Sınıf'} · ${d.sira}. ders${d.ders ? ` (${d.ders})` : ''}`;
async function tickDersYoklama(now, deadline) {
  let out = EMPTY;
  let rows;
  try {
    rows = await rest('rpc/ders_hatirlat_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (dersYok(err)) return EMPTY;
    throw err;
  }
  for (const d of Array.isArray(rows) ? rows : []) {
    if (deadline && Date.now() > deadline) break;
    if (!d || !d.class_id || !d.tarih || !d.sira) continue;
    const tch = await teacherAuthIds(arr(d.teacher_ids));
    if (!tch.length) continue;
    out = addOut(
      out,
      await sendToUsers(
        tch,
        { title: 'Ders yoklaması bekliyor', body: `${dersSatiri(d)} yoklaması bekliyor.`, url: bildirimAdresi('#/teacher/grades', { odak: { type: 'ders', id: `${d.class_id}|${d.tarih}|${d.sira}` } }), tag: `ders-${d.class_id}-${d.tarih}-${d.sira}` },
        { dedupe: `ders-hatirlat:${d.class_id}|${d.tarih}|${d.sira}`, deadline, policy: ['yoklama', 'ogretmen'] }
      )
    );
  }
  return out;
}

// İdare "Hatırlat" düğmesi: kurum/yetki/ders kontrolü çağıranın oturumuyla SQL'de yapılır (ders_hatirlat_hedef).
// Aynı ders için günde en çok bir kez (push_log). Yönetici ayarı (Bildirim izinleri) burada da geçerlidir.
async function dersHatirlatElle(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca idare.');
  const classId = String(body.classId || '');
  const tarih = String(body.tarih || '');
  const sira = Number(body.sira);
  if (!classId || classId.length > 120 || !/^\d{4}-\d{2}-\d{2}$/.test(tarih) || !Number.isInteger(sira) || sira < 1 || sira > 14) // Aşama 646: günde en çok 14 ders
    throw new HttpError(400, 'Geçersiz ders.');
  let d;
  try {
    d = await rest('rpc/ders_hatirlat_hedef', { token: caller.token, method: 'POST', body: { p_class_id: classId, p_tarih: tarih, p_sira: sira } });
  } catch (err) {
    if (dersYok(err)) throw new HttpError(400, 'Önce 230 numaralı SQL dosyası çalıştırılmalı.');
    const m = /:\s*(.+)$/.exec(String(err.message || ''));
    throw new HttpError(err.status === 403 || err.status === 401 ? 403 : 400, (m && m[1]) || 'Hatırlatılamadı.');
  }
  if (!d || typeof d !== 'object') throw new HttpError(400, 'Hatırlatılamadı.');
  if (d.alindi) return { ok: true, alindi: true, message: 'Yoklama zaten alındı.' };
  const tch = await teacherAuthIds(arr(d.teacher_ids));
  if (!tch.length) return { ok: false, error: 'Dersin öğretmeninin giriş hesabı yok.' };
  const r = await sendToUsers(
    tch,
    { title: 'Ders yoklaması bekliyor', body: `${dersSatiri({ ...d, sira })} yoklamasını alın (idare hatırlattı).`, url: bildirimAdresi('#/teacher/grades', { odak: { type: 'ders', id: `${classId}|${tarih}|${sira}` } }), tag: `ders-${classId}-${tarih}-${sira}` },
    { dedupe: `ders-hatirlat-elle:${classId}|${tarih}|${sira}`, deadline, policy: ['yoklama', 'ogretmen'] }
  );
  if (r.sent > 0) return { ok: true, ...r, message: 'Öğretmene bildirim gönderildi.' };
  if (r.devices > 0 && r.users === 0) return { ok: true, ...r, already: true, message: 'Bugün zaten hatırlatıldı.' };
  if (!r.devices) return { ok: false, ...r, error: 'Öğretmenin telefon bildirimi açık değil.' };
  return { ok: false, ...r, error: 'Bildirim gönderilemedi.' };
}

// Aşama 652: vekil yazılınca vekil öğretmene telefon bildirimi (yalnız idare; hedef SQL'den, yetki orada denetlenir).
// Aynı ders ve aynı vekil için bir kez gider. "Bildirim izinleri › Yoklama › Öğretmen" kapalıysa gitmez. SQL 652 yoksa sessizce geçer.
async function vekilBildir(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca idare.');
  const classId = String(body.classId || '');
  const tarih = String(body.tarih || '');
  const sira = Number(body.sira);
  if (!classId || classId.length > 120 || !/^\d{4}-\d{2}-\d{2}$/.test(tarih) || !Number.isInteger(sira) || sira < 1 || sira > 14)
    throw new HttpError(400, 'Geçersiz ders.');
  let d;
  try {
    d = await rest('rpc/ders_vekil_bildirim_hedef', { token: caller.token, method: 'POST', body: { p_class_id: classId, p_tarih: tarih, p_sira: sira } });
  } catch (err) {
    if (dersYok(err)) return { ok: false, error: 'SQL 652 kurulu değil.' };
    const m = /:\s*(.+)$/.exec(String(err.message || ''));
    throw new HttpError(err.status === 403 || err.status === 401 ? 403 : 400, (m && m[1]) || 'Bildirilemedi.');
  }
  if (!d || typeof d !== 'object' || !d.teacher_id) return { ok: false, error: 'Bu derse vekil yazılı değil.' };
  const tch = await teacherAuthIds([String(d.teacher_id)]);
  if (!tch.length) return { ok: false, error: 'Vekil öğretmenin giriş hesabı yok.' };
  const [y, a, g] = tarih.split('-').map(Number);
  const gun = new Date(Date.UTC(y, a - 1, g)).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const r = await sendToUsers(
    tch,
    { title: 'Vekil dersiniz var', body: `${gun} · ${dersSatiri({ ...d, sira })}${d.bas ? ` (${d.bas})` : ''}`, url: bildirimAdresi('#/teacher/grades', { odak: { type: 'ders', id: `${classId}|${tarih}|${sira}` } }), tag: `vekil-${classId}-${tarih}-${sira}` },
    { dedupe: `vekil:${classId}|${tarih}|${sira}|${d.teacher_id}`, deadline, policy: ['yoklama', 'ogretmen'] }
  );
  return { ok: r.sent > 0, ...r };
}

// Aşama 655: Yayımla'dan sonra programı değişen sınıfların öğrencilerine bildirim (yalnız program değişikliğinde;
// vekil ve iptalde gitmez). Hedef SQL'den: yalnız idare, yalnız kendi kurumu ve son 15 dakikada gerçekten değişen sınıf.
// Aynı sınıf ve yürürlük için 10 dakikada bir kez. "Bildirim izinleri › Ders programı › Öğrenci" açılmadıkça gitmez (varsayılan kapalı).
async function programBildir(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca idare.');
  const ids = Array.isArray(body.classIds) ? [...new Set(body.classIds.map((x) => String(x || '')).filter((x) => x && x.length <= 120))] : [];
  if (!ids.length) return { ok: true, sent: 0 };
  if (ids.length > 300) throw new HttpError(400, 'Çok fazla sınıf.');
  let liste;
  try {
    liste = await rest('rpc/ders_program_bildirim_hedef', { token: caller.token, method: 'POST', body: { p_class_ids: ids } });
  } catch (err) {
    if (dersYok(err)) return { ok: false, error: 'SQL 655 kurulu değil.' };
    const m = /:\s*(.+)$/.exec(String(err.message || ''));
    throw new HttpError(err.status === 403 || err.status === 401 ? 403 : 400, (m && m[1]) || 'Bildirilemedi.');
  }
  let out = EMPTY;
  const dilim = Math.floor(Date.now() / 600000);
  for (const c of Array.isArray(liste) ? liste : []) {
    if (deadline && Date.now() > deadline) break;
    const stu = await studentAuthIds(Array.isArray(c && c.ogrenci_ids) ? c.ogrenci_ids.map(String) : []);
    if (!stu.length) continue;
    const t = /^\d{4}-\d{2}-\d{2}$/.test(String(c.yururluk || '')) ? String(c.yururluk) : '';
    let ne = 'Ders programın güncellendi.';
    if (t) {
      const [y, a, g] = t.split('-').map(Number);
      ne = `${new Date(Date.UTC(y, a - 1, g)).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })} tarihinden itibaren yeni ders programın geçerli.`;
    }
    out = addOut(
      out,
      await sendToUsers(
        stu,
        { title: 'Ders programın değişti', body: `${clip(String(c.class_ad || ''), 40)} · ${ne}`, url: '/#/student/grades', tag: `program-${c.class_id}` },
        { dedupe: `program:${c.class_id}|${t}|${dilim}`, deadline, policy: ['program', 'ogrenci'] }
      )
    );
  }
  return { ok: true, ...out };
}

// Aşama 409: VELİ İLETİŞİMİ — tekrar arama günü (08:30'dan sonra, öğretmene günde bir bildirim) ve yeni yönlendirme
// (idare / rehberlik). Taramalar kaydı işaretler (iki kez gitmez); dondurulmuş ve bölümü kapalı kurum SQL'de atlanır.
// Bildirimde öğrenci adı ve not yok. "Bildirim izinleri › Veli iletişimi" kapalıysa gitmez. SQL 409 yoksa sessizce geçer.
const VELI_SAAT = 8 * 60 + 30;
async function veliTara(fn) {
  try {
    const r = await rest(`rpc/${fn}`, { token: 'service', method: 'POST', body: {} });
    return Array.isArray(r) ? r : [];
  } catch (err) {
    if (dersYok(err)) return [];
    throw err;
  }
}
async function tickVeli(now, deadline) {
  let out = EMPTY;
  const url = '/#/teacher/veli_iletisim';
  if (now.minutes >= VELI_SAAT) {
    for (const r of await veliTara('veli_tekrar_hatirlat_tara')) {
      if (deadline && Date.now() > deadline) break;
      if (!r || !r.auth_id) continue;
      out = addOut(
        out,
        await sendToUsers(
          [r.auth_id],
          { title: 'Bugün aranacak veliler', body: `${Number(r.adet) || 1} velinin tekrar arama günü bugün.`, url, tag: `veli-tekrar-${now.date}` },
          { dedupe: `veli-tekrar:${now.date}`, deadline, policy: ['veli_iletisim', 'ogretmen'] }
        )
      );
    }
  }
  for (const r of await veliTara('veli_yonlendirme_bildir_tara')) {
    if (deadline && Date.now() > deadline) break;
    const alicilar = Array.isArray(r && r.alicilar) ? r.alicilar.filter(Boolean) : [];
    if (!alicilar.length) continue;
    const n = Number(r.adet) || 1;
    out = addOut(
      out,
      await sendToUsers(
        alicilar,
        { title: 'Yeni veli notu', body: `Size ${n} veli görüşme notu yönlendirildi.`, url: bildirimAdresi(url.slice(1), { ui: { 'veli.sekme': 'gelen' } }), tag: 'veli-yonlendirme' },
        { deadline, policy: ['veli_iletisim', 'ogretmen'] }
      )
    );
  }
  return out;
}

export async function runPushTick(deadline) {
  const now = istanbulNow();
  const result = { ok: true, date: now.date, configured: pushConfigured(), sent: 0, failed: 0, removed: 0, errors: [] };
  if (!result.configured) return result;
  if (now.minutes >= QUIET_START || now.minutes < QUIET_END) return { ...result, quiet: true };
  const jobs = [
    ['etüt', tickEtutSoon],
    ['yoklama', tickNoAttendance],
    ['ödev', tickHomeworkDue],
    ['plan', tickPlanDaily],
    ['soru', tickQuestionDaily],
    ['ders', tickDersYoklama], // Aşama 230
    ['veli', tickVeli], // Aşama 409
  ];
  for (const [name, fn] of jobs) {
    if (Date.now() > deadline) break;
    try {
      const r = await fn(now, deadline);
      result.sent += r.sent;
      result.failed += r.failed;
      result.removed += r.removed;
    } catch (err) {
      console.error(`[push] ${name} hatırlatma hatası`, err && err.message);
      result.errors.push(name);
    }
  }
  return result;
}

// ============================================================================
// ANLIK BİLDİRİMLER (uygulama kaydı yaptıktan sonra /api/push'a "ne oldu" bilgisini gönderir)
// Kayıt, ÇAĞIRANIN kendi oturumuyla okunur: göremediği kaydın bildirimini gönderemez.
// ============================================================================
async function visibleRow(table, filter, token) {
  const rows = await rest(`${table}?select=*&${filter}`, { token });
  return rows && rows[0] ? rows[0] : null;
}

// Aşama 714 (B14-03): öğretmen son teslimi değiştirince henüz teslim etmemiş öğrencilere "Son teslim değişti".
// Kayıt sunucuda yeni tarihe geçmeden (çevrimdışı kuyruk) gelen istek atlanır: body.due kayıttakiyle aynı olmalı.
export async function notifyHomeworkDueChanged(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca öğretmen.');
  const id = String(body.homeworkId || '');
  if (!id || id.length > 120) throw new HttpError(400, 'Geçersiz ödev.');
  const hw = await visibleRow('homeworks', `id=eq.${encodeURIComponent(id)}`, caller.token);
  if (!hw) throw new HttpError(404, 'Ödev bulunamadı.');
  const local = toIstanbulLocal(hw.due_date);
  // kayıt biçimi sunucuda düzeltilmiş olabilir: karşılaştırma İstanbul saatine çevrilerek (dakika)
  const dk = (x) => toIstanbulLocal(String(x || '')).replace(' ', 'T').slice(0, 16);
  if (!body.due || dk(body.due) !== dk(hw.due_date)) return { ...EMPTY, skipped: 'kayit-eski' };
  if (!local) return EMPTY;
  const pending = await homeworkPending(hw);
  if (!pending.length) return EMPTY;
  const users = await studentAuthIds(pending);
  const saat = local.length >= 16 && local.slice(11, 16) !== '23:59' ? ` ${local.slice(11, 16)}` : '';
  return sendToUsers(
    users,
    {
      title: `Son teslim değişti: ${hw.title || 'Ödev'}`,
      body: `${hw.subject || 'Ödev'} · yeni son teslim ${shortTr(local)}${saat}`,
      url: '/#/student/homework',
      tag: `hw-${hw.id}`,
    },
    { dedupe: `hw-due-chg:${hw.id}:${String(hw.due_date).slice(0, 16)}`, deadline, policy: ['odev', 'ogrenci'] }
  );
}

export async function notifyHomeworkCreated(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca öğretmen.');
  const id = String(body.homeworkId || '');
  if (!id || id.length > 120) throw new HttpError(400, 'Geçersiz ödev.');
  const hw = await visibleRow('homeworks', `id=eq.${encodeURIComponent(id)}`, caller.token);
  if (!hw) throw new HttpError(404, 'Ödev bulunamadı.');
  const liste = odevHedefListesi(hw); // Aşama 710: yeni ödevde sunucunun kurduğu liste
  const studentIds = liste
    ? liste
    : arr(hw.target_student_ids).length
    ? arr(hw.target_student_ids)
    : (await chunked(arr(hw.target_class_ids), 50, (part) => rest(`students?select=id&class_id=in.${inList(part)}`, { token: 'service' }))).map((s) => s.id);
  const local = toIstanbulLocal(hw.due_date);
  const users = await studentAuthIds(studentIds);
  return sendToUsers(
    users,
    {
      title: `Yeni ödev: ${hw.title || 'Ödev'}`,
      body: `${hw.subject || ''}${local ? ` · son teslim ${shortTr(local)}${local.length >= 16 && local.slice(11, 16) !== '23:59' ? ` ${local.slice(11, 16)}` : ''}` : ''}`,
      url: '/#/student/homework',
      tag: `hw-${hw.id}`,
    },
    { dedupe: `hw-new:${hw.id}`, deadline, policy: ['odev', 'ogrenci'] }
  );
}

// Aşama 412: öğretmen "Toplantı bitti" dedi → idareye (kurum yöneticisi, müdür, iletişim alanı açık müdür yrd.) telefon
// bildirimi. Bilgiyi veritabanı verir (veli_bitti_bilgi); yalnız bitirme kaydının sahibi tetikler; bir kez (dedupe).
// Bildirimde öğrenci adı ve not yok; dondurulmuş / bölümü kapalı kurumda gitmez.
export async function notifyVeliToplantiBitti(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca öğretmen.');
  const id = String(body.bittiId || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Geçersiz kayıt.');
  const b = await rest('rpc/veli_bitti_bilgi', { token: 'service', method: 'POST', body: { p_bitti: id } });
  if (!b || b.ogretmen_id !== caller.authId) throw new HttpError(404, 'Kayıt bulunamadı.');
  if (!b.acik) return { users: 0, sent: 0 };
  const alicilar = arr(b.alicilar).map((x) => x && x.auth_id).filter(Boolean);
  return sendToUsers(
    alicilar,
    {
      title: `Veli toplantısı: ${clip(b.ogretmen_ad || 'Öğretmen', 40)} masasını kapattı`,
      body: `${Number(b.gelen) || 0} veliyle görüştü · ${Number(b.aktarilan) || 0} not aktarıldı`,
      url: bildirimAdresi('#/teacher/veli_iletisim', { ui: { 'veli.sekme': 'notlar' } }), // Aşama 636
      tag: `veli-bitti-${id}`,
    },
    { dedupe: `veli-bitti:${id}`, deadline, policy: ['veli_iletisim', 'ogretmen'] }
  );
}

export async function notifyAnnouncement(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca öğretmen.');
  const groupId = String(body.groupId || '');
  if (!groupId || groupId.length > 120) throw new HttpError(400, 'Geçersiz duyuru.');
  let rows = await rest(`messages?select=student_id,subject,text,kind,sender_id&group_id=eq.${encodeURIComponent(groupId)}`, { token: caller.token });
  // Aşama 506: koç notu öğrencinin sınıfına erişimi olmayan koça RLS'te görünmeyebilir; veritabanı yalnız
  // çağıranın son 1 saatte gönderdiği kendi notunu döndürür (kocluk_not_ozeti, sql/506).
  if (!(rows || []).length && groupId.startsWith('kocluk-')) {
    rows = await rest('rpc/kocluk_not_ozeti', { token: caller.token, method: 'POST', body: { p_group_id: groupId } }).catch(() => []);
  }
  const list = (rows || []).filter((r) => r.kind === 'announcement' || r.kind === 'note');
  if (!list.length) throw new HttpError(404, 'Duyuru bulunamadı.');
  if (!caller.isAdmin && list.some((r) => r.sender_id && r.sender_id !== caller.teacherId)) throw new HttpError(403, 'Bu duyuruyu siz göndermediniz.');
  const first = list[0];
  const single = list.length === 1;
  const title =
    first.kind === 'note'
      ? single
        ? `${caller.name || 'Öğretmenin'}: sana özel mesaj`
        : `${caller.name || 'Öğretmeninden'} not`
      : `Yeni duyuru: ${first.subject || ''}`;
  const users = await studentAuthIds(list.map((r) => r.student_id));
  return sendToUsers(
    users,
    { title, body: first.kind === 'note' ? `${first.subject ? `${first.subject} — ` : ''}${first.text || ''}` : first.text || '', url: '/#/student', tag: `ann-${groupId}` },
    { dedupe: `ann:${groupId}`, deadline, policy: ['mesaj', 'ogrenci'] }
  );
}

// Aşama 509: öğrenci koçuna yazdı -> koç(lar)ın telefonuna bildirim. Satırlar sunucuda okunur; yalnız kendi yazdığı
// ve son 10 dakikada yazılmış paket kabul edilir (başkasının adına bildirim gönderilemez).
export async function notifyKoclukYanit(caller, body, deadline) {
  if (caller.role !== 'student') throw new HttpError(403, 'Yalnızca öğrenci.');
  const paket = String(body.paket || '');
  if (!/^[0-9a-f-]{36}$/i.test(paket)) throw new HttpError(400, 'Geçersiz mesaj.');
  const rows = await rest(`kocluk_ogrenci_mesaj?select=koc_id,student_id,metin,created_at&paket=eq.${paket}`, { token: 'service' });
  const list = (rows || []).filter((r) => r.student_id === caller.studentId && Date.now() - Date.parse(r.created_at) < 10 * 60 * 1000);
  if (!list.length) throw new HttpError(404, 'Mesaj bulunamadı.');
  const users = uniq(list.map((r) => r.koc_id));
  // Aşama 636: koç başına kendi grubundaki öğrenci dosyası, Koçluk sekmesi (yazışma) açılır
  const grup = await kocGrupHaritasi(caller.studentId, users);
  let out = EMPTY;
  for (const koc of users) {
    out = addOut(
      out,
      await sendToUsers(
        [koc],
        { title: `${caller.name || 'Öğrencin'} sana yazdı`, body: String(list[0].metin || '').slice(0, 200), url: koclukAdresi(grup.get(koc), caller.studentId, 'kocluk'), tag: `kocluk-yanit-${paket}` },
        { dedupe: `kocluk-yanit:${paket}`, deadline, policy: ['mesaj', 'ogretmen'] }
      )
    );
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 620: koçluk öğrencisi ilerlemesi
// Öğrenci planda bir görevi "yaptım" işaretleyince (tur = plan) ya da soru kaydı yazılınca (tur = soru) uygulama çağırır.
// Yalnız KOÇLUK öğrencisi: açık üyeliği (cikis_at boş) olan ve arşivde olmayan grubun koçuna gider; koçluk öğrencisi
// değilse hiçbir şey gönderilmez. Metin istemciden alınmaz, veritabanının o anki hâlinden kurulur (bugün kaç görevin kaçı
// yapıldı / bugün kaç soru girildi, ders ders). Aynı öğrenci + tür için bildirim yeni sayılarla öncekinin yerine geçer
// (tag); 15 saniyede en çok bir gönderim (push_log). İzin: Yönetim › Bildirim izinleri › Koçluk › Öğretmen › Bildirim.
export function koclukIlerlemeMetni(tur, ad, veri) {
  const kim = ad || 'Öğrencin';
  if (tur === 'plan') {
    const { yapilan, toplam, ders } = veri;
    const son = ders ? ` · son: ${ders}` : '';
    if (!toplam) return { title: `${kim} plan görevi yaptı`, body: `Önceki günden kalan bir görevi yaptı${son}.` };
    return {
      title: yapilan >= toplam ? `${kim} günün planını tamamladı` : `${kim} plan görevi yaptı`,
      body: `Bugünkü görevler: ${yapilan}/${toplam} yapıldı${son}.`,
    };
  }
  const { toplam, dersler } = veri;
  const parca = (dersler || []).slice(0, 4).map(([d, n]) => `${d} ${n}`).join(' · ');
  return { title: `${kim} soru girdi`, body: `Bugün toplam ${toplam} soru${parca ? `: ${parca}` : ''}.` };
}
export async function notifyKoclukIlerleme(caller, body, deadline) {
  if (caller.role !== 'student' || !caller.studentId) throw new HttpError(403, 'Yalnızca öğrenci.');
  const tur = body.tur === 'plan' ? 'plan' : body.tur === 'soru' ? 'soru' : '';
  if (!tur) throw new HttpError(400, 'Geçersiz tür.');
  const sid = caller.studentId;
  // koç(lar): açık üyelik + arşivde olmayan grup
  const uyelik = await rest(`kocluk_grup_uyeleri?select=grup_id&student_id=eq.${encodeURIComponent(sid)}&cikis_at=is.null`, { token: 'service' }).catch(() => []);
  const grupIds = uniq((uyelik || []).map((u) => u.grup_id));
  if (!grupIds.length) return { sent: 0, kocYok: true };
  const gruplar = await rest(`kocluk_gruplari?select=id,koc_id&id=in.${inList(grupIds)}&arsiv_at=is.null`, { token: 'service' }).catch(() => []);
  const koclar = uniq((gruplar || []).map((g) => g.koc_id));
  if (!koclar.length) return { sent: 0, kocYok: true };
  // 15 sn'de en çok bir (art arda işaretlemede bildirim yağmuru olmasın; tag sayesinde son sayı yerine geçer)
  const kova = Math.floor(Date.now() / 15000);
  const izin = await claimMany([`kocluk-ilerleme:${sid}:${tur}:${kova}`]);
  if (izin && !izin.size) return { sent: 0, sik: true };
  const now = istanbulNow();
  let veri;
  if (tur === 'plan') {
    const items = await rest(
      `study_plan_items?select=id,week_start,day,done_at,subject,updated_at&student_id=eq.${encodeURIComponent(sid)}&sent_at=not.is.null&week_start=gte.${addDaysStr(now.date, -6)}&week_start=lte.${now.date}`,
      { token: 'service' }
    );
    const bugun = (items || []).filter((it) => addDaysStr(String(it.week_start), Number(it.day) || 0) === now.date);
    const son = (items || []).filter((it) => it.done_at).sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)))[0];
    veri = { toplam: bugun.length, yapilan: bugun.filter((it) => it.done_at).length, ders: son ? String(son.subject || '').trim() : '' };
  } else {
    const logs = await rest(`question_logs?select=total_questions,entries&student_id=eq.${encodeURIComponent(sid)}&date=eq.${now.date}`, { token: 'service' });
    const ders = new Map();
    let toplam = 0;
    for (const l of logs || []) {
      toplam += Number(l.total_questions) || 0;
      for (const e of Array.isArray(l.entries) ? l.entries : []) {
        const d = String((e && e.subject) || '').trim();
        if (d) ders.set(d, (ders.get(d) || 0) + (Number(e.questionCount) || 0));
      }
    }
    if (toplam <= 0) return { sent: 0 };
    veri = { toplam, dersler: [...ders.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]) };
  }
  const st = await rest(`students?select=name&id=eq.${encodeURIComponent(sid)}`, { token: 'service' }).catch(() => []);
  const ad = (st && st[0] && st[0].name) || caller.name || '';
  // Aşama 636: koç başına kendi grubundaki öğrenci dosyası; plan işaretlediyse Plan sekmesi
  // Aşama 686: soru girdiyse öğrencinin Soru Takibi sayfası açılır (soru.o = öğrenci). Öğrenci koçun Soru Takibi
  // listesinde yoksa (başka kurumdan koçluk öğrencisi) ya da bölüm kapalıysa uygulama koçluk dosyasının Soru
  // sekmesine döner (soru.g = grup; src/lib/bildirimHedef.ts).
  const metin = koclukIlerlemeMetni(tur, ad, veri);
  const grup = new Map((gruplar || []).filter((g) => g && g.koc_id && g.id).map((g) => [g.koc_id, g.id]));
  const adres = (koc) =>
    tur === 'plan' ? koclukAdresi(grup.get(koc), sid, 'plan') : soruTakibiAdresi(sid, grup.get(koc));
  let out = EMPTY;
  for (const koc of koclar) {
    out = addOut(out, await sendToUsers([koc], { ...metin, url: adres(koc), tag: `kocluk-${tur}-${sid}-${now.date}` }, { deadline, policy: ['kocluk', 'ogretmen'] }));
  }
  return out;
}

export async function notifyMessageReply(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca öğretmen.');
  const id = String(body.messageId || '');
  if (!id || id.length > 120) throw new HttpError(400, 'Geçersiz mesaj.');
  const m = await visibleRow('messages', `id=eq.${encodeURIComponent(id)}`, caller.token);
  if (!m || !m.teacher_reply) throw new HttpError(404, 'Cevap bulunamadı.');
  const users = await studentAuthIds([m.student_id]);
  return sendToUsers(
    users,
    { title: `Sorunuza cevap geldi: ${m.subject || ''}`, body: m.teacher_reply, url: '/#/student/messages', tag: `msg-${id}` },
    { dedupe: `reply:${id}:${m.replied_at || ''}`, deadline, policy: ['mesaj', 'ogrenci'] }
  );
}

// Aşama 385: öğretmen sınıfa yeni oyun hazırladı -> sınıfın öğrencilerine telefon bildirimi.
// Oyun öğretmenin KENDİ oturumuyla okunur (yalnız kendi hazırladığı / yönetebildiği oyun).
export async function notifyOyunYeni(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca öğretmen.');
  const id = String(body.oyunId || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Geçersiz oyun.');
  const o = await visibleRow('oyun_oyunlari', `id=eq.${id}`, caller.token);
  if (!o) throw new HttpError(404, 'Oyun bulunamadı.');
  if (o.kapali_at || Date.parse(o.bitis) <= Date.now()) return { users: 0, sent: 0 };
  const ogr = (await rest(`students?select=id,status&class_id=eq.${encodeURIComponent(String(o.class_id))}&limit=400`, { token: 'service' })) || [];
  const users = await studentAuthIds(ogr.filter((s) => !s.status || s.status === 'active').map((s) => s.id));
  const tur = { quiz: 'Soru yarışı', cark: 'Kelime çarkı', bulmaca: 'Bulmaca', hafiza: 'Hafıza', savunma: 'Savunma' }[o.mod] || 'Oyun'; // Aşama 398
  return sendToUsers(
    users,
    { title: `Yeni oyun: ${o.ad || 'Oyun'}`, body: `${tur}${o.class_ad ? ` · ${o.class_ad}` : ''} · ana sayfandan oyna`, url: '/#/student', tag: `oyun-${o.id}` },
    { dedupe: `oyun-new:${o.id}`, deadline, policy: ['oyun', 'ogrenci'] }
  );
}

// Aşama 45: öğretmenin tebrik mesajı -> öğrencinin telefonuna (kayıt, öğretmenin kendi oturumuyla okunur)
export async function notifyPraise(caller, body, deadline) {
  if (caller.role !== 'teacher') throw new HttpError(403, 'Yalnızca öğretmen.');
  const id = String(body.notificationId || '');
  if (!id || id.length > 120) throw new HttpError(400, 'Geçersiz bildirim.');
  const n = await visibleRow('student_notifications', `id=eq.${encodeURIComponent(id)}`, caller.token);
  if (!n || n.type !== 'praise') throw new HttpError(404, 'Bildirim bulunamadı.');
  const users = await studentAuthIds([n.student_id]);
  return sendToUsers(
    users,
    { title: `👏 ${n.teacher_name || 'Öğretmenin'} seni tebrik etti`, body: n.message || '', url: '/#/student', tag: `praise-${id}` },
    { dedupe: `praise:${id}`, deadline, policy: ['tebrik', 'ogrenci'] }
  );
}

export async function notifyMessageNew(caller, body, deadline) {
  if (caller.role !== 'student') throw new HttpError(403, 'Yalnızca öğrenci.');
  const id = String(body.messageId || '');
  if (!id || id.length > 120) throw new HttpError(400, 'Geçersiz mesaj.');
  const rows = await rest(`messages?select=*&id=eq.${encodeURIComponent(id)}`, { token: 'service' });
  const m = rows && rows[0];
  if (!m || m.student_id !== caller.studentId || m.kind === 'announcement' || m.kind === 'note') throw new HttpError(404, 'Mesaj bulunamadı.');
  // Alıcılar: öğrencinin sınıfına ya da kendisine erişim izni olan öğretmenler; yoksa yönetici(ler)
  const st = await rest(`students?select=id,class_id,kurum_id&id=eq.${encodeURIComponent(caller.studentId)}`, { token: 'service' });
  const classId = st && st[0] ? st[0].class_id : null;
  const kurumId = st && st[0] ? st[0].kurum_id : null;
  const [byClass, byStudent] = await Promise.all([
    classId ? rest(`teacher_class_access?select=teacher_auth_id&class_id=eq.${encodeURIComponent(classId)}`, { token: 'service' }).catch(() => []) : [],
    rest(`teacher_student_access?select=teacher_auth_id&student_id=eq.${encodeURIComponent(caller.studentId)}`, { token: 'service' }).catch(() => []),
  ]);
  let users = uniq([...(byClass || []), ...(byStudent || [])].map((r) => r.teacher_auth_id));
  // Aşama 45: öğrenci soruyu belirli bir öğretmene yazdıysa yalnızca o öğretmene gider (öğrenciye erişimi varsa)
  if (m.to_teacher_id) {
    try {
      const tt = await rest(`teachers?select=auth_user_id&id=eq.${encodeURIComponent(String(m.to_teacher_id))}`, { token: 'service' });
      const target = tt && tt[0] ? tt[0].auth_user_id : null;
      if (target && users.includes(target)) users = [target];
    } catch {}
  }
  if (!users.length) {
    try {
      // Aşama 290: yedek alıcı öğrencinin KENDİ kurumunun yöneticileridir. Eskiden sistem sahibine, o bulunamazsa
      // bütün kurumların yöneticilerine gidiyordu (kurumlar arası sızıntı). Kurumsuz öğrenci (sistem sahibinin
      // kendi alanı) için alıcı yine sistem sahibidir.
      const admins = await rest(
        `teachers?select=auth_user_id,email,status&is_admin=eq.true&${kurumId ? `kurum_id=eq.${encodeURIComponent(kurumId)}` : 'kurum_id=is.null'}`,
        { token: 'service' }
      );
      const liste = kurumId ? admins || [] : (admins || []).filter((a) => (a.email || '').toLowerCase() === HEAD_ADMIN_EMAIL);
      users = uniq(liste.filter((a) => !a.status || a.status === 'approved').map((a) => a.auth_user_id));
    } catch {}
  }
  return sendToUsers(
    users,
    { title: `Yeni öğrenci mesajı: ${m.student_name || 'Öğrenci'}`, body: `${m.student_class ? `${m.student_class} · ` : ''}${m.subject || ''}: ${m.text || ''}`, url: bildirimAdresi('#/teacher/messages', { ui: { 'messages.section': 'inbox' } }), tag: `msg-${id}` },
    { dedupe: `msg-new:${id}`, deadline, policy: ['mesaj', 'ogretmen'] }
  );
}

// ============================================================================ İSTEK İŞLEYİCİ
export const config = { maxDuration: 30 };
const TIME_BUDGET_MS = 22000;

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function getAuthUser(token) {
  const e = pushEnv();
  const r = await fetch(`${e.url}/auth/v1/user`, { headers: { apikey: e.anon, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  return r.json();
}

// Çağıran: öğretmen mi öğrenci mi (veritabanından)
async function getCaller(req) {
  if (!pushEnv().service) throw new HttpError(503, 'Sunucu ayarları eksik (SUPABASE_SERVICE_ROLE_KEY).');
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'Oturum bulunamadı. Lütfen yeniden giriş yapın.');
  const user = await getAuthUser(token);
  if (!user || !user.id) throw new HttpError(401, 'Oturum süresi dolmuş. Lütfen yeniden giriş yapın.');
  if (await ikiAdimEksik(user, token)) throw new HttpError(403, IKI_ADIM_MESAJ); // Aşama 294 · 440: geçiş / gözü oturumu veritabanı kuralıyla geçer
  // Aşama 368: kurumu dondurulmuş kişinin isteği kabul edilmez
  if ((user.email || '').toLowerCase() !== HEAD_ADMIN_EMAIL && (await dondurma.kisiDondurulmus(okuServis, user.id, token))) throw new HttpError(403, dondurma.DONDURMA_MESAJ);
  const t = await rest(`teachers?select=id,name,status,is_admin&auth_user_id=eq.${user.id}`, { token: 'service' });
  if (t && t[0]) {
    if (t[0].status && t[0].status !== 'approved') throw new HttpError(403, 'Öğretmen hesabınız onaylı değil.');
    return {
      token,
      authId: user.id,
      role: 'teacher',
      teacherId: t[0].id,
      name: t[0].name || 'Öğretmen',
      isAdmin: (user.email || '').toLowerCase() === HEAD_ADMIN_EMAIL || !!t[0].is_admin,
    };
  }
  const s = await rest(`students?select=id,name,status&auth_user_id=eq.${user.id}`, { token: 'service' });
  if (s && s[0]) {
    if (s[0].status && s[0].status !== 'active') throw new HttpError(403, 'Öğrenci hesabı aktif değil.');
    return { token, authId: user.id, role: 'student', studentId: s[0].id, name: s[0].name || 'Öğrenci', isAdmin: false };
  }
  // Genel yönetici öğretmen tablosunda olmayabilir
  if ((user.email || '').toLowerCase() === HEAD_ADMIN_EMAIL) return { token, authId: user.id, role: 'teacher', teacherId: null, name: 'Yönetici', isAdmin: true };
  throw new HttpError(403, 'Hesap bulunamadı.');
}

// Aşama 169: abonelik isteğinin geldiği site. Bildirim, aboneliği açan sitenin adıyla görünür
// (Safari/Chrome bildirimin altında o adresi yazar); bu yüzden yalnız asıl adres ve yerel deneme kabul edilir.
// Origin/Referer başlığı hiç yoksa (eski tarayıcı) engellenmez.
const PUSH_SITE_HOSTS = new Set(['www.biliredu.com', 'biliredu.com', 'localhost', '127.0.0.1']);
function subscribeOriginOk(req) {
  const raw = String((req.headers && (req.headers.origin || req.headers.referer)) || '');
  if (!raw) return true;
  try {
    return PUSH_SITE_HOSTS.has(new URL(raw).hostname.toLowerCase());
  } catch {
    return false;
  }
}

// Aşama 461: tarayıcı aboneliği kendiliğinden yenilenince (servis çalışanındaki 'pushsubscriptionchange') oturum yoktur.
// Yetki eski adrestir: yalnız o cihazın bildiği rastgele adres veritabanında kayıtlıysa kayıt (aynı kişi) yeni adrese taşınır.
export async function aboneligiTasi(eski, yeniSub, userAgent, restFn = rest) {
  const s = cleanSubscription(yeniSub);
  if (typeof eski !== 'string' || !pushEndpointOk(eski)) return { ok: false };
  const rows = await restFn(`push_subscriptions?select=user_id,role&endpoint=eq.${encodeURIComponent(eski)}`, { token: 'service' });
  const r = Array.isArray(rows) ? rows[0] : null;
  if (!r || !r.user_id) return { ok: false };
  await restFn('push_subscriptions?on_conflict=endpoint', {
    token: 'service',
    method: 'POST',
    body: [{ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth, user_id: r.user_id, role: r.role, user_agent: String(userAgent || '').slice(0, 300), updated_at: new Date().toISOString() }],
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
  if (eski !== s.endpoint) await restFn(`push_subscriptions?endpoint=eq.${encodeURIComponent(eski)}`, { token: 'service', method: 'DELETE' });
  return { ok: true };
}

function cleanSubscription(sub) {
  const endpoint = sub && typeof sub.endpoint === 'string' ? sub.endpoint : '';
  const keys = (sub && sub.keys) || {};
  if (!/^https:\/\/[^\s]{10,800}$/.test(endpoint)) throw new HttpError(400, 'Geçersiz abonelik.');
  // Aşama 290: yalnız tarayıcıların bildirim servisleri (yoksa sunucu, girilen herhangi bir adrese istek atardı)
  if (!pushEndpointOk(endpoint)) throw new HttpError(400, 'Bu tarayıcının bildirim servisi desteklenmiyor.');
  if (typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' || keys.p256dh.length > 200 || keys.auth.length > 100)
    throw new HttpError(400, 'Geçersiz abonelik anahtarı.');
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

// ----------------------------------------------------------------------------- Aşama 762: kuruma göre uygulama tanımı
// public/manifest.json ile aynı içerik, yalnız ad kurumun adı. id '/' aynı kalır: eklenmiş uygulama yeni bir uygulama sayılmaz.
// Ad istemciden gelir (src/lib/uygulamaAdi.ts; GET /api/push?uygulama=<ad>); veritabanı okunmaz, yalnız yazı temizlenir.
export function uygulamaTanimiIcerik(ad) {
  const temiz = String(ad || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'biliredu';
  return {
    short_name: temiz,
    name: temiz,
    icons: [
      { src: '/icon-192.png?v=166', type: 'image/png', sizes: '192x192', purpose: 'any' },
      { src: '/icon-512.png?v=166', type: 'image/png', sizes: '512x512', purpose: 'any' },
      { src: '/favicon.svg?v=166', type: 'image/svg+xml', sizes: 'any', purpose: 'any' },
    ],
    start_url: '/',
    background_color: '#17302a',
    theme_color: '#17302a',
    display: 'standalone',
    id: '/',
    lang: 'tr',
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const deadline = Date.now() + TIME_BUDGET_MS;
  try {
    if (req.method === 'OPTIONS') return res.status(204).end();
    const q = (req.query && Object.keys(req.query).length ? req.query : Object.fromEntries(new URL(req.url, 'http://x').searchParams)) || {};

    if (req.method === 'GET') {
      // Aşama 762: ana ekrandaki uygulama adı kurumun adı (girişsiz okunur, yalnız verilen adı yazar)
      if (q.uygulama != null) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.status(200).send(JSON.stringify(uygulamaTanimiIcerik(String(q.uygulama))));
      }
      if (q.action === 'key') {
        const e = pushEnv();
        return res.status(200).json({ ok: true, configured: pushConfigured(), publicKey: e.vapidPublic || null });
      }
      if (q.task === 'tick') {
        const e = pushEnv();
        if (!e.cronSecret) return res.status(503).json({ ok: false, error: 'CRON_SECRET tanımlı değil' });
        if (!safeEqual(String(req.headers.authorization || ''), `Bearer ${e.cronSecret}`)) return res.status(401).json({ ok: false, error: 'Yetkisiz' });
        const r = await runPushTick(deadline);
        return res.status(200).json(r);
      }
      return res.status(200).json({ ok: true, service: 'push' });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Desteklenmeyen istek' });

    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    body = body && typeof body === 'object' ? body : {};
    if (!pushConfigured()) return res.status(200).json({ ok: false, notConfigured: true, error: 'Telefon bildirimleri sunucuda henüz ayarlanmamış (VAPID anahtarları eksik).' });
    // Aşama 461: servis çalışanından gelir, oturum yoktur (yetki: eski abonelik adresi)
    if (body.action === 'yenile') {
      if (!subscribeOriginOk(req)) throw new HttpError(400, 'Bildirimleri www.biliredu.com adresinden açın.');
      return res.status(200).json(await aboneligiTasi(body.eski, body.subscription, req.headers['user-agent']));
    }

    const caller = await getCaller(req);
    let result;
    switch (body.action) {
      case 'subscribe': {
        // Aşama 169: bildirim aboneliği yalnız asıl adresten (www.biliredu.com) kaydedilir. Eski Vercel adresinden
        // (ör. pusulaedu.vercel.app) açılan abonelikte bildirim altında o adres yazdığı için kaydedilmez.
        if (!subscribeOriginOk(req)) throw new HttpError(400, 'Bildirimleri www.biliredu.com adresinden açın.');
        const s = cleanSubscription(body.subscription);
        // Aynı cihaz başka bir hesapla açılırsa cihaz yeni hesaba geçer (endpoint birincil anahtar)
        await rest('push_subscriptions?on_conflict=endpoint', {
          token: 'service',
          method: 'POST',
          body: [
            {
              endpoint: s.endpoint,
              p256dh: s.p256dh,
              auth: s.auth,
              user_id: caller.authId,
              role: caller.role,
              user_agent: String(req.headers['user-agent'] || '').slice(0, 300),
              updated_at: new Date().toISOString(),
            },
          ],
          prefer: 'resolution=merge-duplicates,return=minimal',
        });
        result = { ok: true, role: caller.role };
        break;
      }
      case 'unsubscribe': {
        const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
        if (endpoint) {
          await rest(`push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&user_id=eq.${caller.authId}`, { token: 'service', method: 'DELETE' });
        }
        result = { ok: true };
        break;
      }
      case 'test': {
        const r = await sendToUsers([caller.authId], {
          title: 'Bildirimler açık ✓',
          body: `${caller.name}, bu cihaza biliredu bildirimleri gelecek.`,
          url: caller.role === 'teacher' ? '/#/teacher/home' : '/#/student',
          tag: 'test',
        });
        let why = '';
        if (r.sent === 0) {
          if (!r.devices && r.lastError) why = r.lastError;
          else if (!r.devices) why = 'Bu hesaba kayıtlı cihaz bulunamadı. Kapat\'a basıp Bildirimleri aç\'a yeniden dokunun.';
          else if (r.removed && !r.failed) why = 'Cihaz aboneliği geçersiz çıktı ve silindi. Bildirimleri aç\'a yeniden dokunun.';
          else why = `Bildirim servisi reddetti: ${r.lastError || 'bilinmeyen neden'}`;
        }
        result = { ok: r.sent > 0, ...r, ...(why ? { error: why } : {}) };
        break;
      }
      case 'notify': {
        switch (body.event) {
          case 'homework-created':
            result = await notifyHomeworkCreated(caller, body, deadline);
            break;
          case 'homework-due-changed': // Aşama 714
            result = await notifyHomeworkDueChanged(caller, body, deadline);
            break;
          case 'announcement':
            result = await notifyAnnouncement(caller, body, deadline);
            break;
          case 'message-reply':
            result = await notifyMessageReply(caller, body, deadline);
            break;
          case 'message-new':
            result = await notifyMessageNew(caller, body, deadline);
            break;
          case 'praise':
            result = await notifyPraise(caller, body, deadline);
            break;
          case 'oyun-yeni': // Aşama 385
            result = await notifyOyunYeni(caller, body, deadline);
            break;
          case 'veli-toplanti-bitti': // Aşama 412
            result = await notifyVeliToplantiBitti(caller, body, deadline);
            break;
          case 'kocluk-yanit': // Aşama 509
            result = await notifyKoclukYanit(caller, body, deadline);
            break;
          case 'kocluk-ilerleme': // Aşama 620: koçluk öğrencisi görev yaptı / soru girdi → koçuna anlık
            result = await notifyKoclukIlerleme(caller, body, deadline);
            break;
          default:
            throw new HttpError(400, 'Bilinmeyen bildirim türü.');
        }
        result = { ok: true, ...result };
        break;
      }
      case 'ders-hatirlat': // Aşama 230
        result = await dersHatirlatElle(caller, body, deadline);
        break;
      case 'vekil-bildir': // Aşama 652
        result = await vekilBildir(caller, body, deadline);
        break;
      case 'program-bildir': // Aşama 655
        result = await programBildir(caller, body, deadline);
        break;
      default:
        throw new HttpError(400, 'Bilinmeyen işlem.');
    }
    return res.status(200).json(result);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error('[push]', err && err.stack ? err.stack : err);
    return res.status(status).json({ ok: false, error: err instanceof HttpError ? err.message : 'Beklenmeyen bir sunucu hatası oluştu.' });
  }
}
