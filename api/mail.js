// ============================================================================
// OTOMATİK E-POSTA SERVİSİ (Aşama 9) — Vercel sunucu fonksiyonu: /api/mail
//
// Uygulama ödev/etüt kaydettikten sonra bu adrese "ne oldu" bilgisini (ör. ödev kimliği) gönderir.
// Alıcıları (öğrenci / etüt öğretmeni e-postaları) SUNUCU veritabanından bulur; tarayıcıdan adres
// kabul edilmez. Böylece servis başkalarına istenmeyen e-posta göndermek için kullanılamaz.
//
// Gönderen hesap:
//   1) Öğretmen "E-posta Ayarları"ndan kendi Gmail'ini bağladıysa onun adresi,
//   2) değilse okulun ortak Gmail hesabı (GMAIL_USER), gönderen adı öğretmenin adı olur ve
//      "Yanıtla" doğrudan öğretmene gider.
//
// Vercel ortam değişkenleri (Settings > Environment Variables):
//   SUPABASE_SERVICE_ROLE_KEY  (zorunlu)  Supabase > Project Settings > API Keys > service_role
//   GMAIL_USER                 (okul hesabı) ör. okul.hesabi@gmail.com
//   GMAIL_APP_PASSWORD         (okul hesabı) Google hesabından alınan 16 harfli uygulama şifresi
//   VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY  zaten tanımlı (uygulamanın kendi ayarları)
//   Zorunlu (zamanlanmış görevler için): CRON_SECRET. İsteğe bağlı: MAIL_SECRET_KEY, APP_URL, SCHOOL_NAME
//
// Hiçbir ek paket gerektirmez (Gmail'e Node.js'in kendi TLS bağlantısıyla bağlanır).
// ============================================================================
import tls from 'node:tls';
import crypto from 'node:crypto';
import { ikiAdimEksik, IKI_ADIM_MESAJ } from './_ikiAdim.js'; // Aşama 294
import * as dondurma from './_dondurma.js'; // Aşama 368
import { HEAD_ADMIN_EMAIL } from './_sahip.js'; // Aşama 109/379: genel yönetici e-postası tek yerde
import { istemciIp, robotGecerli } from './_robot.js'; // Aşama 550
import { kisaKodMu, kisaYoklamaCoz } from './_yoklamaKisa.js'; // Aşama 694
import { ODEV_DURUMLAR, gecTeslimMi, hatirlatmaGerekir, odevHedefListesi, odevSonucYazisi, odevSonucu } from './_odevKural.js'; // Aşama 709, 710
// Aşama 75: yardımcı dosyalar (bildirim izinleri, SMS) GÜVENLİ yüklenir. Dosya eksik ya da hatalıysa
// e-posta sistemi çökmez; izinler varsayılan (eski davranış) kalır, SMS gönderilmez. Hata Vercel günlüğüne yazılır.
let policyModCache;
let smsModCache;
async function policyMod() {
  if (policyModCache === undefined) {
    try {
      policyModCache = await import('./_notifyPolicy.js');
    } catch (err) {
      console.error('[mail] api/_notifyPolicy.js yüklenemedi:', err && err.message);
      policyModCache = null;
    }
  }
  return policyModCache;
}
async function smsMod() {
  if (smsModCache === undefined) {
    try {
      smsModCache = await import('./_sms.js');
    } catch (err) {
      console.error('[mail] api/_sms.js yüklenemedi:', err && err.message);
      smsModCache = null;
    }
  }
  return smsModCache;
}

export const config = { maxDuration: 60 };

const DEFAULT_SUPABASE_URL = 'https://ikkmlahnsnzzuagmaxqg.supabase.co';
const TIME_BUDGET_MS = 30000; // bir çağrıda en fazla bu kadar süre e-posta gönderilir, kalanlar sonraki çağrıya kalır
// Aşama 153: zamanlayıcı çağrısında (her 10 dk) daha uzun süre: işlev sınırı 60 sn, Gmail bekleme payı 12 sn
const CRON_TIME_BUDGET_MS = 40000;
const SOCKET_TIMEOUT_MS = 12000;
// Aşama 545 (HIZ): bir gönderimde aynı Gmail hesabına aynı anda açılan en çok SMTP bağlantısı. E-postalar eskiden tek
// bağlantıdan sırayla gidiyordu (her biri Gmail'in "alındı" cevabını bekliyordu); 3 bağlantı ~3 kat hız verir.
// Gmail'in eşzamanlı bağlantı sınırının çok altındadır. MAIL_PARALEL (1–5) ile değiştirilebilir; 1 = eski davranış.
const SMTP_PARALEL = Math.max(1, Math.min(5, Math.floor(Number(process.env.MAIL_PARALEL)) || 3));
const SMTP_ISCI_BASI = 4; // bağlantı başına en az bu kadar e-posta yoksa yeni bağlantı açılmaz (kısa gönderimde boşa el sıkışma yok)
const REPEAT_LIMIT_PER_DAY = 4; // aynı etüt için aynı kişiye günde en fazla bu kadar 'değişti/iptal' e-postası
const HOURLY_LIMIT_PER_SENDER = 400; // bir öğretmenin saatte gönderebileceği en fazla e-posta
// Aşama 291: bir Gmail HESABINDAN 24 saatte çıkabilecek en fazla e-posta. Gmail'in kendi sınırı kişisel hesapta
// 500, kurumsal (Workspace) hesapta 2000'dir; aşılırsa Google hesabı bir gün kapatır ve hiçbir e-posta gitmez.
// Payla durulur: @gmail.com 450, kendi alan adlı (Workspace) hesap 1800. MAIL_DAILY_LIMIT ile değiştirilebilir.
const dailyLimitFor = (addr) => {
  const n = Number(process.env.MAIL_DAILY_LIMIT);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  return /@(gmail|googlemail)\.com$/i.test(String(addr || '')) ? 450 : 1800;
};
const ONCE_EVENTS = new Set(['homework-created', 'homework-reminder', 'etut-created', 'etut-scheduled', 'etut-no-attendance', 'etut-yoklama-ozet', 'ders-yoklama-ozet', 'question-target', 'plan-report', 'plan-report-veli', 'parent-announce', 'ders-yoklama-gecikme', 'ders-devamsizlik-ozet', 'ders-devamsizlik-ders', 'ders-devamsizlik-sinir', 'ders-devamsizlik-sinir-idare', 'akademik-takvim', 'akademik-durum-sor', 'etut-eksik-ogrenci', 'etut-konu-onay', 'veli-randevu-davet', 'veli-randevu-hatirlatma', 'veli-toplanti-bitti', 'veli-toplanti-ogretmen', 'talep-yeni', 'talep-karar', 'talep-teslim', 'talep-not', 'talep-birim', 'talep-hatirlat', 'talep-yonetici-ozet', 'veli-tekrar-ara', 'veli-ay-sonu-ozet', 'odev-sonuc-veli', 'etut-veli-bilgi', 'etut-veli-yoklama', 'burs-sonuc']); // Aşama 758: burs-sonuc (aday + kod başına bir kez) // Aşama 631: veli etüt e-postaları bir kez // Aşama 624: ödev sonucu (öğrenci + sonuç başına bir kez) // Aşama 621: tekrar arama günü (gün başına) · ay sonu özeti (kurum + ay) // Aşama 486: talep hatırlatmaları tek seferlik · Aşama 456: talep bildirimleri bir kez · Aşama 411: veli randevu daveti / hatırlatması · 412: toplantı bitti // Aşama 221: ders-yoklama-gecikme · Aşama 223: ders-devamsizlik-ozet · Aşama 231: ders-devamsizlik-ders · Aşama 232: sınır · Aşama 328: akademik-takvim · Aşama 422: etut-eksik-ogrenci · Aşama 423: etut-konu-onay
// Öğretmen hesap bildirimleri (Aşama 11): yöneticinin yaptığı değişiklikler; günde aynı türden en fazla bu kadar
const TEACHER_EVENTS = {
  created: 'teacher-created',
  updated: 'teacher-updated',
  access: 'teacher-access',
  role: 'teacher-role',
  suspended: 'teacher-status',
  reactivated: 'teacher-status',
};
const TEACHER_REPEAT_LIMIT = 10;

function env() {
  return {
    url: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, ''),
    anon: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
    service: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    gmailUser: (process.env.GMAIL_USER || '').trim(),
    gmailPass: (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, ''),
    smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
    smtpPort: Number(process.env.SMTP_PORT || 465),
    smtpInsecure: process.env.SMTP_TLS_INSECURE === '1', // yalnızca yerel testler için
    imapHost: process.env.IMAP_HOST || 'imap.gmail.com', // Aşama 511: geri dönen e-postaları okumak için
    imapPort: Number(process.env.IMAP_PORT || 993),
    secretKey: process.env.MAIL_SECRET_KEY || '',
    appUrl: (
      process.env.APP_URL ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
    ).replace(/\/+$/, ''),
    // Aşama 87: SCHOOL_NAME ayarına yanlışlıkla bir site adresi yazılmışsa (ör. bilir-hoca.vercel.app) e-postada görünmez
    schoolName: (() => {
      const n = String(process.env.SCHOOL_NAME || '').trim();
      return n && !/vercel\.app|https?:\/\/|\.(com|net|org|app)\b/i.test(n) ? n : 'biliredu';
    })(),
    cronSecret: process.env.CRON_SECRET || '',
  };
}

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// ----------------------------------------------------------------------------- Supabase REST
async function rest(path, { token, method = 'GET', body, prefer } = {}) {
  const e = env();
  const isService = token === 'service';
  const headers = {
    apikey: isService ? e.service : e.anon,
    // Yeni tip "sb_secret_..." anahtarı JWT değildir: yalnızca apikey başlığında gönderilir
    ...(isService && e.service.startsWith('sb_') ? {} : { Authorization: `Bearer ${isService ? e.service : token}` }),
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${e.url}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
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
    err.code = data && data.code;
    throw err;
  }
  return data;
}
// Aşama 716 (B9-01 / B9-03): Silinenler'de 30 günü dolan ödevler. Dosyalar (başka kayıtta kullanılmayanlar) depodan,
// sonra satır silinir. Dosya silinemezse satır kalır, ertesi gün yeniden denenir. sql/716 kurulu değilse hiçbir şey yapmaz.
// Depo kutusu yoldan bulunur (src/lib/dosyaKovasi.ts storageBucketOf ile aynı kural).
const DEPO_KOVA = 'okul-dosyalari';
const depoKovasi = (yol) => {
  const m = /^b(25|50|100)-\d{13}-/.exec(String(yol).slice(String(yol).lastIndexOf('/') + 1));
  return m ? `${DEPO_KOVA}-${m[1]}` : DEPO_KOVA;
};
async function odevCopTemizle(deadline) {
  const out = { odev: 0, dosya: 0, hata: 0 };
  let rows;
  try {
    rows = (await rest('rpc/odev_cop_suresi_dolanlar', { token: 'service', method: 'POST', body: { p_limit: 50 } })) || [];
  } catch (err) {
    const yok = err && (err.code === 'PGRST202' || err.code === '42883' || err.status === 404);
    if (!yok) console.error('[mail] silinenler temizliği okunamadı', err && err.message);
    return out;
  }
  const e = env();
  const baslik = { apikey: e.service, ...(e.service.startsWith('sb_') ? {} : { Authorization: `Bearer ${e.service}` }), 'Content-Type': 'application/json' };
  for (const r of rows) {
    if (deadline && Date.now() > deadline) break;
    const kovalar = new Map();
    for (const y of r.dosyalar || []) kovalar.set(depoKovasi(y), [...(kovalar.get(depoKovasi(y)) || []), y]);
    let tamam = true;
    for (const [kova, liste] of kovalar)
      for (let i = 0; i < liste.length; i += 100) {
        const yanit = await fetch(`${e.url}/storage/v1/object/${kova}`, { method: 'DELETE', headers: baslik, body: JSON.stringify({ prefixes: liste.slice(i, i + 100) }) }).catch(() => null);
        if (!yanit || !yanit.ok) tamam = false;
      }
    if (!tamam) {
      out.hata++;
      continue;
    }
    await rest(`odev_cop?homework_id=eq.${encodeURIComponent(r.homework_id)}`, { token: 'service', method: 'DELETE', prefer: 'return=minimal' });
    out.odev++;
    out.dosya += (r.dosyalar || []).length;
  }
  return out;
}

// Aşama 368: dondurulmuş kurum denetimi için service okuma
const okuServis = (path) => rest(path, { token: 'service' });
const inList = (ids) => `(${ids.map((x) => `"${encodeURIComponent(String(x).replace(/["\\]/g, ''))}"`).join(',')})`;

// Aşama 345: kayıtlı (henüz değiştirilmemiş) ilk şifreler. Veritabanında şifreli durur; yalnız sunucu anahtarıyla
// (service_role) ilk_sifreler_servis işlevi açar. 345 SQL'i kurulmadıysa eski yol (tablodaki düz şifre).
async function kayitliIlkSifreler(tur, ids) {
  const out = new Map();
  if (!ids.length) return out;
  let rows = null;
  try {
    rows = await rest('rpc/ilk_sifreler_servis', { token: 'service', method: 'POST', body: { p_tur: tur, p_ids: ids } });
  } catch (err) {
    const yok = err && (err.code === 'PGRST202' || err.code === '42883' || err.status === 404);
    if (!yok) throw err;
    const ic = (await rest(`initial_credentials?select=record_id,password,changed_at&account_type=eq.${tur}&record_id=in.${inList(ids)}`, { token: 'service' })) || [];
    rows = ic.filter((r) => !r.changed_at).map((r) => ({ record_id: r.record_id, password: r.password }));
  }
  for (const r of rows || []) {
    const pw = String((r && r.password) || '').trim();
    if (pw) out.set(String(r.record_id), pw);
  }
  return out;
}
const arr = (v) => {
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

async function getAuthUser(token) {
  const e = env();
  const r = await fetch(`${e.url}/auth/v1/user`, {
    headers: { apikey: e.anon, Authorization: `Bearer ${token}` },
  });
  if (!r.ok) return null;
  return r.json();
}

async function getCaller(req) {
  const e = env();
  if (!e.service)
    throw new HttpError(503, 'Sunucu e-posta için henüz ayarlanmamış (SUPABASE_SERVICE_ROLE_KEY eksik).', {
      code: 'server-not-configured',
    });
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'Oturum bulunamadı. Lütfen yeniden giriş yapın.');
  const user = await getAuthUser(token);
  if (!user || !user.id) throw new HttpError(401, 'Oturum süresi dolmuş. Lütfen yeniden giriş yapın.');
  if (await ikiAdimEksik(user, token)) throw new HttpError(403, IKI_ADIM_MESAJ); // Aşama 294 · 440: geçiş / gözü oturumu veritabanı kuralıyla geçer
  const role = user.app_metadata && user.app_metadata.role;
  const isHead = (user.email || '').toLowerCase() === HEAD_ADMIN_EMAIL; // Aşama 109: tek sabit
  // Aşama 368: kurumu dondurulmuş kişinin isteği (anahtarının süresi dolmadan da) kabul edilmez
  if (!isHead && (await dondurma.kisiDondurulmus(okuServis, user.id, token))) throw new HttpError(403, dondurma.DONDURMA_MESAJ, { code: 'donduruldu' });
  // Aşama 18: kurum bilgisi (17 numaralı SQL çalıştırılmadıysa eski davranış)
  let kurumSupported = true;
  let rows;
  try {
    rows = await rest(`teachers?select=id,name,email,branch,status,is_admin,kurum_id&auth_user_id=eq.${user.id}`, { token: 'service' });
  } catch (err) {
    if (!/kurum_id/i.test(String(err && err.message))) throw err;
    kurumSupported = false;
    rows = await rest(`teachers?select=id,name,email,branch,status,is_admin&auth_user_id=eq.${user.id}`, { token: 'service' });
  }
  const t = rows && rows[0];
  const legacyAdmin = role === 'admin' || isHead || !!(t && t.is_admin);
  const isAdmin = kurumSupported ? isHead : legacyAdmin;
  if (!t && !isAdmin) throw new HttpError(403, 'Bu işlemi yalnızca öğretmenler yapabilir.');
  if (t && t.status && t.status !== 'approved' && !isAdmin) throw new HttpError(403, 'Öğretmen hesabınız onaylı değil.');
  const kurumId = kurumSupported && t && t.kurum_id ? String(t.kurum_id) : null;
  // Aşama 82: Müdür / Müdür Yardımcısı rolüyle (rol yetkileri açık kurumda) kurum yöneticisi olanlar
  let roleKurumAdmin = false;
  if (!isAdmin && kurumId && !(t && t.is_admin)) {
    try {
      roleKurumAdmin = (await rest('rpc/is_kurum_admin', { token, method: 'POST', body: {} })) === true;
    } catch {
      roleKurumAdmin = false;
    }
  }
  return {
    token,
    authId: user.id,
    teacherId: t ? t.id : null,
    name: (t && t.name) || 'Öğretmen',
    email: ((t && t.email) || user.email || '').trim(),
    // Tam yetki: genel yönetici. Kurum yöneticisi yalnızca kendi kurumunun öğretmenleri adına işlem yapabilir.
    isAdmin,
    isKurumAdmin: !isAdmin && !!kurumId && (!!(t && t.is_admin) || roleKurumAdmin),
    kurumId,
  };
}

// Çağıran, verilen öğretmen adına işlem yapabilir mi? (genel yönetici: herkes; kurum yöneticisi: kendi kurumu)
async function managesTeacher(caller, { teacherId, authId }) {
  if (caller.isAdmin) return true;
  if (!caller.isKurumAdmin || !caller.kurumId) return false;
  const q = teacherId ? `id=eq.${encodeURIComponent(teacherId)}` : authId ? `auth_user_id=eq.${encodeURIComponent(authId)}` : '';
  if (!q) return false;
  try {
    const r = await rest(`teachers?select=kurum_id&${q}`, { token: 'service' });
    return !!(r && r[0] && r[0].kurum_id && String(r[0].kurum_id) === caller.kurumId);
  } catch {
    return false;
  }
}

// ----------------------------------------------------------------------------- Şifreleme (öğretmen Gmail uygulama şifresi)
function cryptoKey() {
  const e = env();
  const base = e.secretKey || `teacher-mail:${e.service}`;
  return crypto.createHash('sha256').update(base).digest();
}
function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', cryptoKey(), iv, {
    authTagLength: 16,
  });
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return 'v1:' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
function decryptSecret(blob) {
  try {
    if (!blob || !blob.startsWith('v1:')) return null;
    const raw = Buffer.from(blob.slice(3), 'base64');
    if (raw.length < 29) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', cryptoKey(), raw.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------- SMTP (Gmail, port 465, TLS)
class SmtpClient {
  constructor(opts) {
    this.opts = opts;
    this.buf = '';
    this.lines = [];
    this.waiter = null;
    this.closedError = null;
  }
  connect() {
    const { host, port, insecure } = this.opts;
    return new Promise((resolve, reject) => {
      const sock = tls.connect({
        host,
        port,
        servername: host,
        rejectUnauthorized: !insecure,
      });
      this.sock = sock;
      sock.setEncoding('utf8');
      sock.setTimeout(SOCKET_TIMEOUT_MS, () => sock.destroy(new Error('E-posta sunucusu zaman aşımına uğradı')));
      sock.on('data', (d) => this.onData(d));
      sock.on('error', (err) => {
        this.closedError = err;
        if (this.waiter) {
          const w = this.waiter;
          this.waiter = null;
          w.reject(err);
        }
        reject(err);
      });
      sock.on('close', () => {
        if (!this.closedError) this.closedError = new Error('E-posta sunucusu bağlantıyı kapattı');
        reject(this.closedError); // bağlantı kurulmadan kapanırsa beklemede kalma
        if (this.waiter) {
          const w = this.waiter;
          this.waiter = null;
          w.reject(this.closedError);
        }
      });
      sock.once('secureConnect', async () => {
        try {
          await this.expect(220);
          await this.command('EHLO bilir-hoca.local', 250);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    });
  }
  onData(d) {
    this.buf += d;
    let idx;
    while ((idx = this.buf.indexOf('\r\n')) >= 0) {
      const line = this.buf.slice(0, idx);
      this.buf = this.buf.slice(idx + 2);
      this.lines.push(line);
      if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
        const reply = {
          code: Number(line.slice(0, 3)),
          text: this.lines.join('\n'),
        };
        this.lines = [];
        if (this.waiter) {
          const w = this.waiter;
          this.waiter = null;
          w.resolve(reply);
        } else {
          this.pending = reply;
        }
      }
    }
  }
  readReply() {
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      return Promise.resolve(p);
    }
    if (this.closedError) return Promise.reject(this.closedError);
    return new Promise((resolve, reject) => {
      this.waiter = { resolve, reject };
    });
  }
  async expect(codes) {
    const list = Array.isArray(codes) ? codes : [codes];
    const reply = await this.readReply();
    if (!list.includes(reply.code)) {
      const err = new Error(reply.text.replace(/\s+/g, ' ').slice(0, 240));
      err.smtpCode = reply.code;
      throw err;
    }
    return reply;
  }
  async command(line, codes) {
    this.sock.write(line + '\r\n');
    return this.expect(codes);
  }
  async login(user, pass) {
    const token = Buffer.from(`\u0000${user}\u0000${pass}`, 'utf8').toString('base64');
    try {
      await this.command(`AUTH PLAIN ${token}`, 235);
    } catch (err) {
      const e2 = new Error(
        err.smtpCode === 535 || err.smtpCode === 534
          ? 'Gmail girişi reddedildi: adres veya uygulama şifresi hatalı (normal Gmail şifresi çalışmaz).'
          : `Gmail girişi başarısız: ${err.message}`,
      );
      e2.auth = true;
      throw e2;
    }
  }
  async sendRaw(from, to, data) {
    try {
      await this.command(`MAIL FROM:<${from}>`, 250);
      await this.command(`RCPT TO:<${to}>`, [250, 251]);
      await this.command('DATA', 354);
      const body = data.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
      await this.command(`${body}\r\n.`, 250);
    } catch (err) {
      try {
        if (!this.closedError) await this.command('RSET', 250);
      } catch {}
      throw err;
    }
  }
  async quit() {
    try {
      if (!this.closedError) await this.command('QUIT', 221);
    } catch {}
    try {
      this.sock.end();
    } catch {}
  }
}

// ----------------------------------------------------------------------------- MIME
const clean = (s) =>
  String(s == null ? '' : s)
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
const EMAIL_RE = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const isEmail = (s) => typeof s === 'string' && EMAIL_RE.test(s.trim());

function encodeWord(s) {
  const text = clean(s).slice(0, 400);
  if (/^[\x20-\x7e]*$/.test(text) && text.length <= 70) return text;
  const words = [];
  let cur = '';
  for (const ch of text) {
    if (Buffer.byteLength(cur + ch, 'utf8') > 42) {
      words.push(cur);
      cur = '';
    }
    cur += ch;
  }
  if (cur) words.push(cur);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, 'utf8').toString('base64')}?=`).join('\r\n ');
}
function addressHeader(name, addr) {
  const n = clean(name);
  if (!n) return `<${addr}>`;
  if (/^[\x20-\x7e]*$/.test(n) && n.length <= 60) return `"${n.replace(/["\\]/g, '')}" <${addr}>`;
  return `${encodeWord(n)} <${addr}>`;
}
// Aşama 511: e-posta kimliği (Message-ID, köşeli parantezsiz) — gönderen alan adıyla
function yeniMesajKimligi(fromAddr) {
  const domain = (String(fromAddr || '').split('@')[1] || 'mail.local').replace(/[^\w.-]/g, '') || 'mail.local';
  return `${crypto.randomBytes(16).toString('hex')}@${domain}`;
}
const b64lines = (s) =>
  Buffer.from(s, 'utf8')
    .toString('base64')
    .replace(/.{1,76}/g, '$&\r\n');

// Aşama 511: messageId dışarıdan verilebilir (gönderim kaydına yazılır; geri dönen posta bu kimlikle eşlenir)
function buildMessage({ fromName, fromAddr, toName, toAddr, replyTo, subject, text, html, attachments, inline, messageId }) {
  const boundary = 'b_' + crypto.randomBytes(12).toString('hex');
  const files = (attachments || []).filter((a) => a && a.content && a.filename);
  const domain = (fromAddr.split('@')[1] || 'mail.local').replace(/[^\w.-]/g, '');
  const headers = [
    `From: ${addressHeader(fromName, fromAddr)}`,
    `To: ${addressHeader(toName, toAddr)}`,
    replyTo ? `Reply-To: ${replyTo}` : null,
    `Subject: ${encodeWord(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${messageId || yeniMesajKimligi(fromAddr)}>`,
    'MIME-Version: 1.0',
  ].filter(Boolean);
  const alternative =
    `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64lines(text)}` +
    `--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64lines(html)}` +
    `--${boundary}--\r\n`;
  // Aşama 83: e-posta içindeki görseller (kurum logosu) — multipart/related, Content-ID ile
  const pics = (inline || []).filter((p) => p && p.cid && p.content && /^image\/(png|jpeg)$/.test(String(p.contentType || '')));
  let bodyType = `multipart/alternative; boundary="${boundary}"`;
  let body = alternative;
  if (pics.length) {
    const rel = 'r_' + crypto.randomBytes(12).toString('hex');
    body =
      `--${rel}\r\nContent-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n${alternative}` +
      pics
        .map((p, i) => {
          const name = `logo${i ? i + 1 : ''}.${p.contentType === 'image/png' ? 'png' : 'jpg'}`;
          return (
            `--${rel}\r\nContent-Type: ${p.contentType}; name="${name}"\r\nContent-Transfer-Encoding: base64\r\n` +
            `Content-ID: <${String(p.cid).replace(/[<>\s]/g, '')}>\r\nContent-Disposition: inline; filename="${name}"\r\n\r\n` +
            Buffer.from(p.content).toString('base64').replace(/.{1,76}/g, '$&\r\n')
          );
        })
        .join('') +
      `--${rel}--\r\n`;
    bodyType = `multipart/related; boundary="${rel}"; type="multipart/alternative"`;
  }
  if (!files.length) {
    return headers.join('\r\n') + `\r\nContent-Type: ${bodyType}` + '\r\n\r\n' + body;
  }
  // Aşama 22: ekli dosya (ör. haftalık plan PDF'i) — multipart/mixed
  const mixed = 'm_' + crypto.randomBytes(12).toString('hex');
  const parts = files
    .map((f) => {
      // Aşama 154: Türkçe harfler ASCII karşılığına çevrilir (eskiden "_" oluyordu: "Ayşe" -> "Ay_e")
      const name =
        String(f.filename)
          .replace(/ı/g, 'i')
          .replace(/İ/g, 'I')
          .normalize('NFKD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^\w.-]+/g, '_')
          .slice(0, 80) || 'ek.pdf';
      const type = /^[\w.+-]+\/[\w.+-]+$/.test(String(f.contentType || '')) ? f.contentType : 'application/octet-stream';
      return (
        `--${mixed}\r\nContent-Type: ${type}; name="${name}"\r\nContent-Transfer-Encoding: base64\r\n` +
        `Content-Disposition: attachment; filename="${name}"\r\n\r\n` +
        Buffer.from(f.content).toString('base64').replace(/.{1,76}/g, '$&\r\n')
      );
    })
    .join('');
  return (
    headers.join('\r\n') +
    `\r\nContent-Type: multipart/mixed; boundary="${mixed}"` +
    '\r\n\r\n' +
    `--${mixed}\r\nContent-Type: ${bodyType}\r\n\r\n${body}` +
    parts +
    `--${mixed}--\r\n`
  );
}

// ----------------------------------------------------------------------------- Biçimlendirme ve şablonlar
const esc = (s) =>
  String(s == null ? '' : s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
// "2026-12-01T20:59:00.000Z" gibi saat dilimli metni İstanbul yerel "2026-12-01T23:59" biçimine çevirir
function toIstanbulLocal(str) {
  const s = String(str || '');
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(s)) return s;
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  const parts = Object.fromEntries(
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
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
function trDate(dateStr, timeStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(toIstanbulLocal(dateStr));
  if (!m) return clean(dateStr) || '-';
  const [, y, mo, d, hh, mm] = m;
  const day = GUNLER[new Date(Date.UTC(+y, +mo - 1, +d)).getUTCDay()];
  const time = timeStr || (hh ? `${hh}:${mm}` : '');
  return `${+d} ${AYLAR[+mo - 1]} ${y} ${day}${time ? `, saat ${time}` : ''}`;
}
function endTime(time, minutes) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(time || ''));
  if (!m) return '';
  const total = +m[1] * 60 + +m[2] + (Number(minutes) || 0);
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// Aşama 601: üst şerit hücresinin başı; kurum rengi seçildiyse teslimde (deliver) seritStili ile değiştirilir
const SERIT_TD = '<td style="background:#1f2a44;padding:18px 24px;';
function layout({ heading, greeting, intro, rows = [], extraHtml = '', extraText = '', buttonLabel, url, footer, compact = false, onizleme = '' }) {
  const e = env();
  // Aşama 453: compact = daha küçük başlık ve yazı (etüt konu e-postası)
  const hSize = compact ? 17 : 20;
  const pSize = compact ? 13 : 14;
  const rowsHtml = rows
    .filter((r) => r && r[1] !== undefined && r[1] !== null && String(r[1]).trim() !== '')
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px;color:#64748b;font-size:13px;white-space:nowrap;vertical-align:top;border-bottom:1px solid #eef0f5">${esc(k)}</td>` +
        `<td style="padding:8px 12px;color:#0f172a;font-size:14px;font-weight:600;border-bottom:1px solid #eef0f5">${esc(v).replace(/\n/g, '<br>')}</td></tr>`,
    )
    .join('');
  // Aşama 468: Gmail'in konu satırının yanında gösterdiği özet; mailde görünmez (okul adı önizlemeyi doldurmasın)
  const onizlemeHtml = onizleme
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#f5f6fa;mso-hide:all">${esc(String(onizleme).slice(0, 140))}${'&#847;&zwnj;&nbsp;'.repeat(40)}</div>`
    : '';
  const html = `<!doctype html><html lang="tr"><body style="margin:0;padding:0;background:#f5f6fa;font-family:Segoe UI,Arial,sans-serif">${onizlemeHtml}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f6fa;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e6ef;border-radius:16px;overflow:hidden">
<tr>${SERIT_TD}color:#ffffff;font-size:13px;font-weight:600;letter-spacing:.3px">${esc(e.schoolName)}</td></tr>
<tr><td style="padding:24px 24px 8px">
<h1 style="margin:0 0 12px;font-size:${hSize}px;line-height:1.3;color:#0f172a">${esc(heading)}</h1>
${greeting ? `<p style="margin:0 0 8px;font-size:${pSize}px;color:#334155">${esc(greeting)}</p>` : ''}
${intro ? `<p style="margin:0 0 16px;font-size:${pSize}px;line-height:1.6;color:#334155">${esc(intro)}</p>` : ''}
${rowsHtml ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eef0f5;border-radius:12px;border-collapse:separate;overflow:hidden">${rowsHtml}</table>` : ''}
${extraHtml}
${url && buttonLabel ? `<p style="margin:20px 0 4px"><a href="${esc(url)}" style="display:inline-block;background:#1f2a44;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:10px">${esc(buttonLabel)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 24px 22px;color:#94a3b8;font-size:12px;line-height:1.5">${esc(footer || 'Bu e-posta biliredu tarafından otomatik gönderilmiştir.')}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    heading,
    '',
    greeting,
    intro,
    '',
    ...rows.filter((r) => r && r[1] !== undefined && r[1] !== null && String(r[1]).trim() !== '').map(([k, v]) => `${k}: ${v}`),
    extraText ? `\n${extraText}` : '',
    url ? `\n${buttonLabel || 'Sisteme git'}: ${url}` : '',
    '',
    footer || 'Bu e-posta biliredu tarafından otomatik gönderilmiştir.',
  ]
    .filter((x) => x !== undefined && x !== null)
    .join('\n');
  return { html, text };
}

function studentListBlock(students) {
  if (!students.length) return { html: '', text: '' };
  const items = students.slice(0, 60).map((s) => `${s.name}${s.class_name ? ` (${s.class_name})` : ''}`);
  const more = students.length > 60 ? `… ve ${students.length - 60} öğrenci daha` : '';
  return {
    html:
      `<p style="margin:18px 0 6px;font-size:13px;font-weight:700;color:#0f172a">Öğrenciler (${students.length})</p>` +
      `<ol style="margin:0;padding-left:20px;font-size:13px;line-height:1.7;color:#334155">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>` +
      (more ? `<p style="margin:4px 0 0;font-size:12px;color:#64748b">${esc(more)}</p>` : ''),
    text: `Öğrenciler (${students.length}):\n${items.map((i, n) => `${n + 1}. ${i}`).join('\n')}${more ? `\n${more}` : ''}`,
  };
}

function homeworkMail(hw, student, teacherName, url, reminder) {
  const resources = arr(hw.resources_titles);
  const outcomes = arr(hw.learning_outcomes);
  const subject = reminder
    ? `Hatırlatma: "${clean(hw.title)}" ödevinin son günü yarın`
    : `Yeni ödev: ${clean(hw.subject)} – ${clean(hw.title)}`;
  const body = layout({
    heading: reminder ? 'Ödev teslim hatırlatması' : 'Yeni bir ödeviniz var',
    greeting: `Merhaba ${clean(student.name)},`,
    intro: reminder
      ? 'Aşağıdaki ödevin son teslim günü yarın. Henüz teslim etmediysen sisteme girip teslim etmeyi unutma.'
      : `${teacherName} öğretmeniniz size yeni bir ödev verdi.`,
    rows: [
      ['Ders', hw.subject],
      ['Ödev', hw.title],
      ['Son teslim', trDate(hw.due_date)],
      ['Öğretmen', teacherName],
      ['Açıklama', clean(hw.description).slice(0, 600)],
      ['Kazanımlar', outcomes.join(', ')],
      ['Ekler', resources.length ? `${resources.length} kaynak (sistemde açabilirsiniz)` : ''],
    ],
    buttonLabel: 'Ödevi sistemde aç',
    url,
  });
  return { subject, ...body };
}

// Aşama 468: etüt e-postalarının konu satırı (api/_etutMail.js). Dosya yüklenemezse eski konu satırı kullanılır.
let etutMailModCache;
async function etutMailMod() {
  if (etutMailModCache === undefined) {
    try {
      etutMailModCache = await import('./_etutMail.js');
    } catch (err) {
      console.error('[mail] api/_etutMail.js yüklenemedi:', err && err.message);
      etutMailModCache = null;
    }
  }
  return etutMailModCache;
}
const dersSaatCache = new Map(); // kurum -> { at, saatler }
const etutKurumCache = new Map(); // öğretmen -> kurum
async function kurumDersSaatleri(kurumId) {
  if (!kurumId) return [];
  const hit = dersSaatCache.get(kurumId);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.saatler;
  let saatler = [];
  try {
    const rows = await rest(`kurum_ders_ayar?select=saatler&kurum_id=eq.${encodeURIComponent(kurumId)}`, { token: 'service' });
    saatler = rows && rows[0] && Array.isArray(rows[0].saatler) ? rows[0].saatler : [];
  } catch {
    saatler = []; // ders saatleri tablosu yoksa ya da okunamazsa yalnız saat yazılır
  }
  dersSaatCache.set(kurumId, { at: Date.now(), saatler });
  return saatler;
}
/** Etüdün kurumu: etüdü kaydeden (yoksa ilk) öğretmenin kurumu */
async function etutKurumId(etut) {
  const tid = String((etut && (etut.createdById || etut.teacherId || (etut.teacherIds && etut.teacherIds[0]))) || '');
  if (!tid || tid.startsWith('ext-')) return null;
  if (etutKurumCache.has(tid)) return etutKurumCache.get(tid);
  let kid = null;
  try {
    const rows = await rest(`teachers?select=kurum_id&id=eq.${encodeURIComponent(tid)}`, { token: 'service' });
    kid = (rows && rows[0] && rows[0].kurum_id) || null;
  } catch {
    kid = null;
  }
  etutKurumCache.set(tid, kid);
  return kid;
}
/** Konu satırı için etüde bağlanır: etut.mailBilgi = { mod, saatler, bugun }; hata olursa bağlanmaz (eski konu satırı) */
async function etutMailBilgiBagla(etut) {
  try {
    const mod = await etutMailMod();
    if (!mod || !etut) return etut;
    const saatler = await kurumDersSaatleri(await etutKurumId(etut));
    etut.mailBilgi = { mod, saatler, bugun: istanbulToday() };
  } catch (err) {
    console.error('[mail] etüt konu satırı hazırlanamadı', err && err.message);
  }
  return etut;
}
/** Etüt e-postasının konu satırı; mailBilgi yoksa eski biçim */
function etutKonu(etut, onEk, ogrenciler, eskiBicim) {
  const b = etut && etut.mailBilgi;
  if (!b) return eskiBicim;
  return b.mod.etutKonuBasligi({ onEk, tarih: etut.date, saat: etut.time, saatler: b.saatler, bugun: b.bugun, ders: clean(etut.subject), sinif: b.mod.sinifOzeti(ogrenciler) });
}
function etutOnizlemeYazisi(etut, ogretmen, ogrenciler, ek) {
  const b = etut && etut.mailBilgi;
  if (!b) return '';
  return b.mod.etutOnizleme({ konu: clean(etut.topic), ogretmen, ogrenciSayisi: Array.isArray(ogrenciler) ? ogrenciler.length : 0, yer: clean(etut.location), ek });
}

function etutRows(etut, teacherName) {
  const end = endTime(etut.time, etut.duration);
  return [
    ['Ders', etut.subject],
    ['Konu', etut.topic],
    ['Tarih', trDate(etut.date)],
    ['Saat', clean(etut.time) ? `${clean(etut.time)}${end ? ` – ${end}` : ''} (${Number(etut.duration) || 45} dk)` : 'Belirtilmedi'],
    ['Yer', etut.location],
    ['Etüt öğretmeni', teacherName],
    ['Not', clean(etut.userNotes).slice(0, 400)],
  ];
}
function etutStudentMail(etut, student, teacherName, url, scheduled) {
  const body = layout({
    heading: scheduled ? 'Etüdün yaklaşıyor' : 'Yeni etüt planlandı',
    greeting: `Merhaba ${clean(student.name)},`,
    intro: scheduled
      ? 'Aşağıdaki etüdün yakında başlayacak. Lütfen zamanında katıl.'
      : 'Senin için aşağıdaki etüt planlandı. Lütfen zamanında katıl.',
    rows: etutRows(etut, teacherName),
    buttonLabel: 'Sistemde görüntüle',
    url,
    onizleme: etutOnizlemeYazisi(etut, teacherName, null, ''), // Aşama 468
  });
  return {
    // Aşama 468: ayırt eden bilgi başta (ders saati, saat, ders, sınıf); yıl ve gün adı yok
    subject: etutKonu(etut, scheduled ? 'Etüt' : 'Yeni etüt', [student], `${scheduled ? 'Etüt hatırlatması' : 'Etüt'}: ${clean(etut.subject)} – ${trDate(etut.date, etut.time)}`),
    ...body,
  };
}
// Aşama 23: öğretmen e-postasında her öğrencinin yanında "Not yaz" bağlantısı (yoklama sayfasında o öğrencinin
// not penceresini açar: öğrenciye özel not ve etüt konusundan farklı anlatılan konu)
function teacherStudentListBlock(students, attUrl) {
  if (!attUrl || !students.length) return studentListBlock(students);
  const shown = students.slice(0, 60);
  const more = students.length > 60 ? `… ve ${students.length - 60} öğrenci daha` : '';
  const rows = shown
    .map((s, i) => {
      const name = `${s.name}${s.class_name ? ` (${s.class_name})` : ''}`;
      const link = `${attUrl}&not=${encodeURIComponent(s.id)}`;
      return (
        `<tr><td style="padding:6px 8px 6px 0;font-size:13px;color:#334155;border-bottom:1px solid #e2e8f0">${i + 1}. ${esc(name)}</td>` +
        `<td style="padding:6px 0;text-align:right;border-bottom:1px solid #e2e8f0;white-space:nowrap">` +
        `<a href="${esc(link)}" style="display:inline-block;padding:4px 10px;border-radius:999px;background:#e6eaf2;color:#1f2a44;font-size:12px;font-weight:700;text-decoration:none">Not yaz</a></td></tr>`
      );
    })
    .join('');
  return {
    html:
      `<p style="margin:18px 0 6px;font-size:13px;font-weight:700;color:#0f172a">Öğrenciler (${students.length})</p>` +
      `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${rows}</table>` +
      `<p style="margin:6px 0 0;font-size:12px;color:#64748b">"Not yaz" ile öğrenciye özel not ya da o öğrenciye farklı anlatılan konuyu yazabilirsiniz (yalnız öğretmenler görür).</p>` +
      (more ? `<p style="margin:4px 0 0;font-size:12px;color:#64748b">${esc(more)}</p>` : ''),
    text: studentListBlock(students).text + '\n(Öğrenciye özel not yazmak için yoklama bağlantısını açıp öğrencinin yanındaki "Not" düğmesine dokunun.)',
  };
}

function etutTeacherMail(kind, etut, teacher, students, creatorName, url, changes) {
  const showList = kind !== 'etut-cancelled' && kind !== 'etut-unassigned';
  const attUrl = showList ? attendanceUrl(url, etut.id, teacher.id) : undefined;
  const list = attUrl ? teacherStudentListBlock(students, attUrl) : studentListBlock(students);
  const titles = {
    'etut-created': ['Size yeni bir etüt atandı', `Size etüt atandı: ${clean(etut.subject)} – ${trDate(etut.date, etut.time)}`],
    'etut-scheduled': ['Etüdünüz yaklaşıyor', `Etüt hatırlatması: ${clean(etut.subject)} – ${trDate(etut.date, etut.time)}`],
    'etut-assigned': ['Size bir etüt atandı', `Size etüt atandı: ${clean(etut.subject)} – ${trDate(etut.date, etut.time)}`],
    'etut-changed': ['Etüt bilgileri değişti', `Etüt güncellendi: ${clean(etut.subject)} – ${trDate(etut.date, etut.time)}`],
    'etut-cancelled': ['Etüt iptal edildi', `Etüt iptal edildi: ${clean(etut.subject)} – ${trDate(etut.date, etut.time)}`],
    'etut-attendance': ['Etüt yoklama bağlantınız', `Yoklama bağlantısı: ${clean(etut.subject)} – ${trDate(etut.date, etut.time)}`],
    'etut-unassigned': [
      'Etüt artık size atanmış değil',
      `Etüt başka öğretmene verildi: ${clean(etut.subject)} – ${trDate(etut.date, etut.time)}`,
    ],
  };
  const [heading, eskiKonu] = titles[kind];
  // Aşama 468: ayırt eden bilgi başta; yıl ve gün adı yok
  const ONEK = { 'etut-created': 'Etüt atandı', 'etut-scheduled': 'Etüt', 'etut-assigned': 'Etüt atandı', 'etut-changed': 'Etüt güncellendi', 'etut-cancelled': 'Etüt iptal', 'etut-attendance': 'Yoklama', 'etut-unassigned': 'Etüt başkasına verildi' };
  const subject = etutKonu(etut, ONEK[kind], students, eskiKonu);
  const intros = {
    'etut-created': `${creatorName} tarafından size aşağıdaki etüt atandı.`,
    'etut-scheduled': 'Aşağıdaki etüdünüz yakında başlayacak. Etüt sonrası yoklamayı aşağıdaki düğmeyle alabilirsiniz; sisteme giriş yapmanız gerekmez.',
    'etut-assigned': `${creatorName} aşağıdaki etüdü size atadı.`,
    'etut-changed': `${creatorName} aşağıdaki etüdün bilgilerini değiştirdi.`,
    'etut-cancelled': `${creatorName} aşağıdaki etüdü iptal etti. Etüt yapılmayacaktır.`,
    'etut-attendance': `${creatorName} aşağıdaki etüdün yoklamasını almanızı istiyor. Etüt günü aşağıdaki düğmeye dokunun; sisteme giriş yapmanız gerekmez.`,
    'etut-unassigned': `${creatorName} aşağıdaki etüdü başka bir öğretmene verdi; bu etüde girmenize gerek yok.`,
  };
  let changesHtml = '';
  let changesText = '';
  if (kind === 'etut-changed' && changes && changes.length) {
    changesHtml =
      `<p style="margin:18px 0 6px;font-size:13px;font-weight:700;color:#0f172a">Değişenler</p><ul style="margin:0;padding-left:20px;font-size:13px;line-height:1.7;color:#334155">` +
      changes
        .map((c) => `<li>${esc(c.label)}: <s style="color:#94a3b8">${esc(c.from || '-')}</s> → <b>${esc(c.to || '-')}</b></li>`)
        .join('') +
      '</ul>';
    changesText = 'Değişenler:\n' + changes.map((c) => `- ${c.label}: ${c.from || '-'} → ${c.to || '-'}`).join('\n');
  }
  const showStudents = kind !== 'etut-cancelled' && kind !== 'etut-unassigned';
  const body = layout({
    heading,
    greeting: `Merhaba ${clean(teacher.name)},`,
    intro: intros[kind],
    rows: etutRows(etut, etut.teacherIds && etut.teacherIds.length > 1 && etut.teacherName ? etut.teacherName : teacher.name),
    // Aşama 16: her öğretmene bu etüde özel, girişsiz yoklama bağlantısı
    buttonLabel: showStudents ? 'Yoklamayı al' : undefined,
    url: showStudents ? attUrl : undefined,
    onizleme: etutOnizlemeYazisi(etut, etut.teacherIds && etut.teacherIds.length > 1 && etut.teacherName ? etut.teacherName : teacher.name, kind === 'etut-cancelled' || kind === 'etut-unassigned' ? null : students, kind === 'etut-cancelled' ? 'İptal edildi' : kind === 'etut-changed' ? 'Bilgiler değişti' : ''), // Aşama 468
    extraText: [changesText, showStudents ? list.text : '', showStudents ? ATTENDANCE_HINT : ''].filter(Boolean).join('\n\n'),
    extraHtml:
      changesHtml +
      (showStudents ? list.html : '') +
      (showStudents ? `<p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#64748b">${esc(ATTENDANCE_HINT)}</p>` : ''),
  });
  return { subject, ...body };
}

// ----------------------------------------------------------------------------- Girişsiz etüt yoklaması (Aşama 16)
// Bağlantı yalnızca o etüdü ve o öğretmeni içerir, sunucunun gizli anahtarıyla imzalanır (değiştirilemez).
// Öğretmen etütten çıkarılırsa ya da etüt silinirse bağlantı çalışmaz. Yoklama etüt gününden
// itibaren 3 gün kaydedilebilir; bağlantı en geç 60 gün sonra tamamen geçersiz olur.
const ATTENDANCE_HINT =
  'Yoklama bağlantısı yalnız bu etüt içindir ve kişiseldir; başkasıyla paylaşmayın. Yoklama etüt gününden itibaren 3 gün içinde kaydedilebilir.';
const ATT_TOKEN_DAYS = 60;
const ATT_SAVE_DAYS = 3;
const ATT_STATUSES = new Set(['present', 'absent', 'late']);
const ATT_NOTE_MAX = 500;
const ATT_TOPIC_MAX = 200;
function b64u(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// Aşama 403: imzalı bağlantılar (etüt yoklama, haftalık plan) TEK anahtarla imzalanır ve doğrulanır:
// MAIL_SECRET_KEY (yoksa servis anahtarı). Eski servis anahtarıyla imzalı bağlantılar artık açılmaz.
function linkBases() {
  const e = env();
  const base = e.secretKey || e.service;
  if (!base) throw new HttpError(503, 'Sunucu ayarları eksik (SUPABASE_SERVICE_ROLE_KEY).');
  return [base];
}
function attendanceKey(base) {
  const b = base || linkBases()[0];
  return crypto.createHash('sha256').update(`etut-attendance:${b}`).digest();
}
function makeAttendanceToken(etutId, teacherId) {
  const payload = b64u(JSON.stringify({ e: String(etutId), t: String(teacherId), x: Math.floor(Date.now() / 1000) + ATT_TOKEN_DAYS * 86400 }));
  const sig = b64u(crypto.createHmac('sha256', attendanceKey()).update(payload).digest());
  return `${payload}.${sig}`;
}
function attendanceUrl(base, etutId, teacherId) {
  if (!base || !etutId || !teacherId) return undefined;
  try {
    return `${String(base).replace(/\/+$/, '')}/?yoklama=${makeAttendanceToken(etutId, teacherId)}`;
  } catch {
    return undefined;
  }
}
function readAttendanceToken(token) {
  // Aşama 694: SMS'teki kısa kod (<etüt>.<öğretmen>.<imza>) aynı anahtar tabanıyla doğrulanır; süre etüt tarihinden sayılır.
  if (kisaKodMu(token)) {
    const k = linkBases()
      .map((base) => kisaYoklamaCoz(token, base))
      .find(Boolean);
    if (!k) throw new HttpError(400, 'Yoklama bağlantısı geçersiz. Bağlantıyı SMS\'ten eksiksiz açtığınızdan emin olun.');
    return { etutId: k.etutId, teacherId: k.teacherId, kisa: true };
  }
  if (typeof token !== 'string' || token.length > 800 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
    throw new HttpError(400, 'Yoklama bağlantısı geçersiz. Bağlantıyı e-postadan eksiksiz açtığınızdan emin olun.');
  const [payload, sig] = token.split('.');
  const a = Buffer.from(sig);
  const imzaDogru = linkBases().some((base) => {
    const b = Buffer.from(b64u(crypto.createHmac('sha256', attendanceKey(base)).update(payload).digest()));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (!imzaDogru) throw new HttpError(400, 'Yoklama bağlantısı geçersiz. Bağlantıyı e-postadan eksiksiz açtığınızdan emin olun.');
  let data;
  try {
    data = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    throw new HttpError(400, 'Yoklama bağlantısı geçersiz.');
  }
  if (!data || typeof data.e !== 'string' || typeof data.t !== 'string') throw new HttpError(400, 'Yoklama bağlantısı geçersiz.');
  if (!(Number(data.x) > Date.now() / 1000)) throw new HttpError(410, 'Bu yoklama bağlantısının süresi dolmuş.');
  return { etutId: data.e, teacherId: data.t };
}
function istanbulToday() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10); // Aşama 678: Intl yoksa da İstanbul (UTC+3)
  }
}
async function loadAttendanceContext(token) {
  const { etutId, teacherId, kisa } = readAttendanceToken(token);
  const rows = await restEtuts(`id=eq.${encodeURIComponent(etutId)}`);
  const row = rows && rows[0];
  if (!row) throw new HttpError(404, 'Bu etüt silinmiş ya da bulunamadı.');
  const etut = etutView(row);
  if (!etut.teacherIds.includes(teacherId)) throw new HttpError(403, 'Bu etüde artık atanmış değilsiniz; bağlantı geçersiz.');
  if (await dondurma.ogretmenDondurulmus(okuServis, teacherId)) throw new HttpError(410, dondurma.DONDURMA_SAYFA_YAZI); // Aşama 368
  const teacher = await resolveEtutTeacher(teacherId, null);
  const meta = parseEtutMeta(row);
  const students = (await studentsByIds(etut.studentIds, 'service')).sort((x, y) => String(x.name || '').localeCompare(String(y.name || ''), 'tr'));
  const today = istanbulToday();
  const date = String(etut.date || '').slice(0, 10);
  const last = addDaysYmd(date, ATT_SAVE_DAYS);
  // Aşama 694: kısa kodda bitiş tarihi yok; uzun bağlantıyla aynı üst sınır (etüt tarihinden 60 gün) burada uygulanır.
  if (kisa && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || today > addDaysYmd(date, ATT_TOKEN_DAYS)))
    throw new HttpError(410, 'Bu yoklama bağlantısının süresi dolmuş.');
  let canSave = true;
  let reason = '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    canSave = false;
    reason = 'Etüt tarihi okunamadı.';
  } else if (today < date) {
    canSave = false;
    reason = `Yoklama etüt günü (${trDate(date)}) alınabilir. Listeyi şimdiden görebilirsiniz.`;
  } else if (today > last) {
    canSave = false;
    reason = 'Yoklama süresi doldu (etüt gününden itibaren 3 gün). Değişiklik için etüdü oluşturan öğretmene başvurun.';
  }
  if (!students.length) {
    canSave = false;
    reason = reason || 'Bu etütte kayıtlı öğrenci bulunamadı.';
  }
  return { row, etut, meta, teacher, teacherId, students, canSave, reason };
}
async function actionAttendanceGet(body) {
  const c = await loadAttendanceContext(body.token);
  const att = (c.meta && typeof c.meta.studentAttendance === 'object' && c.meta.studentAttendance) || {};
  return {
    ok: true,
    etut: {
      subject: clean(c.etut.subject),
      topic: clean(c.etut.topic),
      date: c.etut.date,
      time: clean(c.etut.time),
      duration: Number(c.etut.duration) || 45,
      location: clean(c.etut.location),
      teacherNames: clean(c.etut.teacherName),
    },
    teacherName: (c.teacher && c.teacher.name) || '',
    students: c.students.map((s) => ({ id: s.id, name: clean(s.name), className: clean(s.class_name) })),
    attendance: Object.fromEntries(
      Object.entries(att)
        .filter(([, v]) => v && typeof v.status === 'string')
        .map(([k, v]) => [k, v.status])
    ),
    // Aşama 23: öğrenciye özel not ve (etüt konusundan farklıysa) anlatılan konu
    notes: Object.fromEntries(
      Object.entries(att)
        .filter(([k, v]) => v && (v.note || v.topic) && c.students.some((s) => s.id === k))
        .map(([k, v]) => [k, { note: String(v.note || '').slice(0, ATT_NOTE_MAX), topic: String(v.topic || '').slice(0, ATT_TOPIC_MAX) }])
    ),
    takenBy: c.meta && c.meta.attendanceTakenBy ? { name: clean(c.meta.attendanceTakenBy.name), at: c.meta.attendanceTakenBy.at || null } : null,
    canSave: c.canSave,
    reason: c.reason,
  };
}
async function actionAttendanceSave(body) {
  const c = await loadAttendanceContext(body.token);
  if (!c.canSave) throw new HttpError(409, c.reason || 'Yoklama şu anda kaydedilemez.');
  const records = body.records && typeof body.records === 'object' ? body.records : {};
  const byId = new Map(c.students.map((s) => [s.id, s]));
  const entries = Object.entries(records).filter(([id]) => byId.has(id));
  if (!entries.length) throw new HttpError(400, 'Yoklama boş. Öğrencilerin durumunu seçin.');
  for (const [, st] of entries) if (!ATT_STATUSES.has(st)) throw new HttpError(400, 'Geçersiz yoklama durumu.');
  // Aşama 23: öğrenciye özel not / farklı konu (gönderilmediyse eskisi korunur)
  const notesIn = body.notes && typeof body.notes === 'object' && !Array.isArray(body.notes) ? body.notes : null;
  const noteOf = (id) => {
    if (!notesIn || !Object.prototype.hasOwnProperty.call(notesIn, id)) return null;
    const v = notesIn[id] && typeof notesIn[id] === 'object' ? notesIn[id] : {};
    const note = String(v.note == null ? '' : v.note).replace(/\r\n?/g, '\n').trim();
    const topic = String(v.topic == null ? '' : v.topic).replace(/\s+/g, ' ').trim();
    if (note.length > ATT_NOTE_MAX) throw new HttpError(400, `Öğrenci notu en fazla ${ATT_NOTE_MAX} karakter olabilir.`);
    if (topic.length > ATT_TOPIC_MAX) throw new HttpError(400, `Anlatılan konu en fazla ${ATT_TOPIC_MAX} karakter olabilir.`);
    return { note, topic };
  };
  const now = new Date().toISOString();
  const teacherName = (c.teacher && c.teacher.name) || 'Etüt öğretmeni';
  const prev = (c.meta && typeof c.meta.studentAttendance === 'object' && c.meta.studentAttendance) || {};
  const next = { ...prev };
  for (const [id, status] of entries) {
    const s = byId.get(id);
    const n = noteOf(id);
    const old = prev[id] || {};
    next[id] = {
      ...old,
      studentId: id,
      studentName: s.name,
      status,
      note: n ? n.note : old.note || '',
      topic: n ? n.topic : old.topic || '',
      markedAt: now,
      updatedAt: now,
      markedBy: teacherName,
    };
    if (!next[id].topic) delete next[id].topic;
  }
  const takenBy = { name: teacherName, at: now, via: 'link' };
  // Aşama 196: yoklama yalnız etut_yoklama tablosuna yazılır; eski yol (bütün notes'u yeniden yazmak) kaldırıldı
  // Aşama 179: yalnız bu bağlantıyla işaretlenen öğrencilerin satırı yazılır; diğer öğrencilerin yoklamasına,
  // öğretmen görüşüne ve etüt notuna dokunulmaz (eskiden bütün notes yeniden yazılıyordu)
  await rest('etut_yoklama?on_conflict=etut_id,student_id', {
    token: 'service',
    method: 'POST',
    body: entries.map(([id]) => ({
      etut_id: c.etut.id,
      student_id: id,
      student_name: next[id].studentName || null,
      status: next[id].status,
      note: next[id].note || '',
      topic: next[id].topic || '',
      marked_by: teacherName,
      marked_at: now,
      changed_at: now,
    })),
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
  await rest(`etuts?id=eq.${encodeURIComponent(c.etut.id)}`, {
    token: 'service',
    method: 'PATCH',
    body: { attendance_taken_by: takenBy },
    prefer: 'return=minimal',
  });
  // Aşama 198: eski "attendance" tablosuna "X (Etüt)" kopyası artık yazılmaz (yoklamanın tek kaydı etut_yoklama)
  return { ok: true, saved: entries.length, at: now };
}

// Etüdü oluşturan (veya yönetici) atanmış öğretmenlere yoklama bağlantısını yeniden gönderir
async function actionEtutAttendanceLink(caller, body, req, deadline) {
  const row = await fetchVisible('etuts', body.etutId, caller.token);
  const etut = await etutMailBilgiBagla(etutView(row)); // Aşama 468
  if (
    etut.createdById &&
    caller.teacherId &&
    etut.createdById !== caller.teacherId &&
    !etut.teacherIds.includes(caller.teacherId) &&
    !(await managesTeacher(caller, { teacherId: etut.createdById }))
  ) {
    throw new HttpError(403, 'Bu etüdün yoklama bağlantısını yalnızca etüdü oluşturan öğretmen gönderebilir.');
  }
  const teachers = await resolveEtutTeachers(etut.teacherIds, etut.teacherName);
  const students = await studentsByIds(etut.studentIds, caller.token);
  const url = appUrl(req);
  const items = [];
  const notes = [];
  for (const t of teachers) {
    if (t.authId && t.authId === caller.authId) {
      notes.push({ status: 'self', name: t.name });
      continue;
    }
    if (!isEmail(t.email)) {
      notes.push({ status: 'no-email', name: t.name });
      continue;
    }
    items.push({
      event: 'etut-attendance',
      refId: etut.id,
      refTitle: `${etut.subject} – ${etut.topic}`,
      to: t.email,
      toName: t.name,
      role: 'ogretmen',
      ...etutTeacherMail('etut-attendance', etut, t, students, caller.name, url),
    });
    notes.push({ status: 'queued', name: t.name });
  }
  const sender = await resolveSender(caller, { etutYonetim: true }); // Aşama 601
  const summary = await deliver(sender, caller, items, deadline);
  return { ok: true, total: items.length, teachers: notes, ...summary };
}

// ----------------------------------------------------------------------------- Gönderen hesap
// Aşama 82: KURUM GÖNDERİM HESABI — kurumun bir gönderim Gmail'i tanımlıysa o kurumdaki bütün e-postalar
// bu tek adresten gider (öğretmenin kendi Gmail'i kullanılmaz). Genel yönetici ve
// kurumsuz öğretmenler eskisi gibi (öğretmenin Gmail'i ya da okul hesabı) gönderir.
// Aşama 273: "Yanıtla" artık KURUM adresine gider (etüt, ödev, plan, karne… sistem e-postaları). Yalnız öğretmenin
// kendi yazdığı e-postalarda (veli / öğrenci duyurusu) yanıt öğretmene gider: resolveSender(kişi, { kisisel: true }).
const kurumOfAuthCache = new Map();
async function kurumIdForSender(teacher) {
  if (teacher && teacher.kurumId !== undefined) return teacher.kurumId || null;
  if (teacher && teacher.kurum_id !== undefined) return teacher.kurum_id || null;
  const auth = (teacher && (teacher.authId || teacher.auth_user_id)) || null;
  if (!auth) return null;
  if (kurumOfAuthCache.has(auth)) return kurumOfAuthCache.get(auth);
  let kid = null;
  try {
    const rows = await rest(`teachers?select=kurum_id&auth_user_id=eq.${encodeURIComponent(auth)}`, { token: 'service' });
    kid = (rows && rows[0] && rows[0].kurum_id) || null;
  } catch {
    kid = null; // kurum sütunu yoksa (eski kurulum) kurum hesabı kullanılmaz
  }
  kurumOfAuthCache.set(auth, kid);
  return kid;
}
// Aşama 83: kurumun adı ve logosu (e-posta başlığı) — kısa süre önbellekte tutulur
const kurumBrandCache = new Map();
// Aşama 601: kurumun e-posta şeridi renkleri ['#baslangic', '#bitis']; geçersizse null (eski mor şerit)
const HEX_RE = /^#[0-9a-f]{6}$/;
function epostaRenk(v) {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const a = String(v[0] || '').toLowerCase();
  const b = String(v[1] || '').toLowerCase();
  return HEX_RE.test(a) && HEX_RE.test(b) ? [a, b] : null;
}
// Bitiş renginin canlı, açık tonu: şeridin ortası (turuncu › parlak lacivert › koyu lacivert)
function ortaTon(hex) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) / 255;
  let g = ((n >> 8) & 255) / 255;
  let b = (n & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  let h = 0;
  const l0 = (mx + mn) / 2;
  const d = mx - mn;
  let s0 = d === 0 ? 0 : l0 > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  if (d) h = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  const s = Math.max(s0, 0.65);
  const l = Math.min(0.6, l0 + 0.18);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const to = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}
/** Şerit hücresinin başı: düz renk (bgcolor, Outlook) + soldan sağa geçiş (Gmail, telefon) */
function seritStili(renk) {
  const [a, b] = renk;
  return `<td bgcolor="${b}" style="background:${b};background-image:linear-gradient(100deg,${a} 0%,${ortaTon(b)} 50%,${b} 100%);padding:18px 24px;`;
}
async function kurumBrandFor(kid) {
  if (!kid) return null;
  const hit = kurumBrandCache.get(kid);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.v;
  let v = null;
  try {
    let k;
    try {
      k = await rest(`kurumlar?select=name,logo,eposta_renk&id=eq.${encodeURIComponent(kid)}`, { token: 'service' }); // Aşama 601
    } catch {
      try {
        k = await rest(`kurumlar?select=name,logo&id=eq.${encodeURIComponent(kid)}`, { token: 'service' }); // 601 SQL'i yoksa
      } catch {
        k = await rest(`kurumlar?select=name&id=eq.${encodeURIComponent(kid)}`, { token: 'service' }); // logo sütunu yoksa (82 öncesi)
      }
    }
    const r = k && k[0];
    if (r) v = { name: String(r.name || ''), logo: typeof r.logo === 'string' ? r.logo : '', renk: epostaRenk(r.eposta_renk) };
  } catch {
    v = null;
  }
  kurumBrandCache.set(kid, { at: Date.now(), v });
  return v;
}
// Aşama 156: kurum logosu herkese açık adresten verilir (yalnızca logo resmi; başka bilgi verilmez)
//   GET /api/mail?logo=<kurum kimliği>&v=<logo özeti>
// v değeri logo değişince değişir; böylece Gmail ve Vercel önbelleği eski logoyu göstermez.
const KURUM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/; // kurum kimliği (uuid) — adrese yalnız güvenli karakterler girer
const LOGO_DATA_RE = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/;
function kurumLogoUrl(kid, logo) {
  if (!kid || !KURUM_ID_RE.test(String(kid)) || !LOGO_DATA_RE.test(String(logo || ''))) return '';
  const v = crypto.createHash('sha1').update(String(logo)).digest('hex').slice(0, 10);
  return `${appUrl(null)}/api/mail?logo=${encodeURIComponent(String(kid))}&v=${v}`;
}
async function kurumLogoOpen(res, kid) {
  const m = KURUM_ID_RE.test(kid) ? LOGO_DATA_RE.exec(String(((await kurumBrandFor(kid)) || {}).logo || '')) : null;
  if (!m) {
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
    return res.status(404).end();
  }
  const buf = Buffer.from(m[2], 'base64');
  res.setHeader('Content-Type', m[1]);
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Adres logo özetini (v) taşıdığı için uzun süre önbellekte kalabilir: veritabanına tekrar tekrar gidilmez
  res.setHeader('Cache-Control', 'public, max-age=2592000, s-maxage=2592000, immutable');
  return res.status(200).end(buf);
}

async function kurumSender(teacher) {
  const kid = await kurumIdForSender(teacher);
  if (!kid) return null;
  try {
    const rows = await rest(`kurum_mail_accounts?select=gmail,secret&kurum_id=eq.${encodeURIComponent(kid)}`, { token: 'service' });
    const row = rows && rows[0];
    const pass = row ? decryptSecret(row.secret) : null;
    if (!row || !pass) return null;
    const brand = await kurumBrandFor(kid);
    const brandName = (brand && brand.name) || '';
    const brandLogo = (brand && brand.logo) || '';
    const gmail = String(row.gmail || '').toLowerCase();
    // Aşama 273: Reply-To yazılmaz → yanıt "Kimden"deki kurum adresine gider; öğretmen adresi yalnız kişisel e-posta için saklanır
    const ogretmenYanit = isEmail(teacher.email) && String(teacher.email).toLowerCase() !== gmail ? teacher.email : null;
    return { via: 'kurum', user: row.gmail, pass, fromName: teacher.name || brandName || env().schoolName, replyTo: null, ogretmenYanit, brandName, brandLogo, brandKid: kid };
  } catch {
    return null; // tablo yoksa (82 numaralı SQL çalışmadıysa) eski davranış
  }
}

// Aşama 83: kurum öğretmeninin e-postası hangi hesaptan giderse gitsin başlıkta kendi kurumunun adı ve logosu görünür
async function resolveSender(teacher, opts = {}) {
  // Aşama 159: unvan bilgisi gönderen hesabıyla AYNI ANDA okunur (ek bekleme yok); okunamazsa yalnız ad kalır
  const [acc, info] = await Promise.all([resolveSenderAccount(teacher || {}), senderInfoFor(teacher || {})]);
  const s0 = await resolveSenderBrand(withSignature(acc, teacher || {}, info), teacher, opts);
  // Aşama 601: rehberliğin kurduğu etüdün e-postaları (ve etüde yazılmamış öğrenciler) "<Kurum> Yönetim" adıyla gider
  const yonetim = opts.etutYonetim === 'hep' || (opts.etutYonetim && unvanOf(info) === 'Rehberlik Öğretmeni');
  return yonetim ? yonetimGondereni(s0) : s0;
}
// Aşama 601: "İSABET ORTAOKULU" → "İsabet Ortaokulu Yönetim" yalnız "Kimden" adında; şeritte kurum adı aynen kalır.
// Kurum adı bilinmiyorsa (kurumsuz gönderen) gönderen olduğu gibi kalır.
function yonetimAdi(kurumAdi) {
  const ad = String(kurumAdi || '').trim().split(/\s+/).filter(Boolean).map(capTr).join(' ');
  if (!ad) return '';
  return /\sYönetim$/.test(ad) || ad === 'Yönetim' ? ad : `${ad} Yönetim`;
}
function yonetimGondereni(s) {
  const ad = s && yonetimAdi(s.brandName);
  return ad ? { ...s, fromName: ad } : s;
}
async function resolveSenderBrand(s, teacher, opts) {
  // Aşama 273: kurum hesabında yalnız öğretmenin kendi yazdığı e-postada yanıt öğretmene gider
  if (s && s.via === 'kurum') return opts.kisisel && s.ogretmenYanit ? { ...s, replyTo: s.ogretmenYanit } : s;
  if (!s) return s;
  try {
    const kid = await kurumIdForSender(teacher || {});
    const brand = await kurumBrandFor(kid);
    if (brand && (brand.name || brand.logo)) return { ...s, brandName: brand.name, brandLogo: brand.logo, brandKid: kid };
    // Aşama 371: kurumun adı / logosu okunamasa da gönderenin kurumu bilinir (dondurma denetimi buna bakar)
    if (kid) return { ...s, kurumKid: kid };
  } catch {}
  return s;
}

// ----------------------------------------------------------------------------- Aşama 159: gönderen adı + unvan
// "Kimden" adı: "İrem GİRGİN Rehberlik Öğretmeni" — ad(lar) ilk harf büyük, soyadı (son kelime) tamamen büyük, ardından unvan.
// Unvan: rol (teacher_roles) önceliğiyle, yoksa branş ("Matematik Öğretmeni"). Kişi başına 5 dk önbellek.
const senderInfoCache = new Map();
const SENDER_INFO_TTL = 5 * 60 * 1000;
async function senderInfoFor(teacher) {
  const auth = (teacher && (teacher.authId || teacher.auth_user_id)) || null;
  if (!auth) return null;
  const hit = senderInfoCache.get(auth);
  if (hit && Date.now() - hit.at < SENDER_INFO_TTL) return hit.v;
  let v = null;
  try {
    const rows = await rest(`teachers?select=id,branch,is_admin&auth_user_id=eq.${encodeURIComponent(auth)}`, { token: 'service' });
    const t = rows && rows[0];
    if (t) {
      let roles = [];
      try {
        const rr = await rest(`teacher_roles?select=role&teacher_id=eq.${encodeURIComponent(t.id)}`, { token: 'service' });
        roles = (rr || []).map((r) => String(r.role));
      } catch {
        roles = []; // rol tablosu yoksa (81 öncesi) branşa göre
      }
      v = { branch: String(t.branch || ''), isAdmin: !!t.is_admin, roles };
    }
  } catch {
    return null; // okunamadı: önbelleğe yazılmaz, e-posta yalnız adla gider
  }
  senderInfoCache.set(auth, { at: Date.now(), v });
  return v;
}
const capTr = (w) => {
  const l = String(w).toLocaleLowerCase('tr-TR');
  return l.charAt(0).toLocaleUpperCase('tr-TR') + l.slice(1);
};
function unvanOf(info) {
  if (!info) return '';
  const roles = info.roles || [];
  const branch = info.branch.trim();
  if (roles.includes('mudur')) return 'Müdür';
  if (roles.includes('mudur_yardimcisi')) return 'Müdür Yardımcısı';
  if (roles.includes('rehberlik') || /rehber/i.test(branch)) return 'Rehberlik Öğretmeni';
  if (roles.includes('olcme_degerlendirme')) return 'Ölçme Değerlendirme Sorumlusu';
  if (info.isAdmin && !roles.length) return 'Kurum Yöneticisi';
  if (branch) return /öğretmen/i.test(branch) ? branch : `${branch} Öğretmeni`; // ana sayfadaki branş satırıyla aynı
  return 'Öğretmen';
}
function signatureName(name, info) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const base = words.length > 1
    ? `${words.slice(0, -1).map(capTr).join(' ')} ${words[words.length - 1].toLocaleUpperCase('tr-TR')}`
    : capTr(words[0]);
  const unvan = unvanOf(info);
  return unvan ? `${base} ${unvan}` : base;
}
// Yalnızca öğretmen adından gelen "Kimden" değişir (kurum / okul adı yedeği olduğu gibi kalır)
function withSignature(s, teacher, info) {
  const name = String((teacher && teacher.name) || '').trim();
  if (!s || !name || s.fromName !== teacher.name) return s;
  const fromName = signatureName(name, info);
  return fromName ? { ...s, fromName } : s;
}

async function resolveSenderAccount(teacher) {
  const e = env();
  const ks = await kurumSender(teacher || {});
  if (ks) return ks;
  if (teacher.authId) {
    try {
      const rows = await rest(`teacher_mail_accounts?select=gmail,secret&teacher_auth_id=eq.${teacher.authId}`, {
        token: 'service',
      });
      const row = rows && rows[0];
      const pass = row ? decryptSecret(row.secret) : null;
      if (row && pass)
        return {
          via: 'ogretmen',
          user: row.gmail,
          pass,
          fromName: teacher.name,
          replyTo: null,
        };
    } catch {}
  }
  if (e.gmailUser && e.gmailPass) {
    const replyTo = isEmail(teacher.email) && teacher.email.toLowerCase() !== e.gmailUser.toLowerCase() ? teacher.email : null;
    return {
      via: 'okul',
      user: e.gmailUser,
      pass: e.gmailPass,
      fromName: teacher.name || e.schoolName,
      replyTo,
    };
  }
  return null;
}

async function openSmtp(sender) {
  const e = env();
  const client = new SmtpClient({
    host: e.smtpHost,
    port: e.smtpPort,
    insecure: e.smtpInsecure,
  });
  await client.connect();
  await client.login(sender.user, sender.pass);
  return client;
}

// items: [{ event, refId, refTitle, to, toName, role, subject, html, text }]
// ----------------------------------------------------------------------------- Aşama 72: bildirim izinleri
// Yöneticinin "Bildirim izinleri" ayarına göre: kapalı olan e-postalar gönderilmez; veliye e-posta açıksa
// öğrenciye giden e-postanın bir kopyası öğrencinin kayıtlı velilerine (students.parents) gönderilir.
const VELI_NOTE = 'Bu e-posta, velisi olduğunuz öğrenciye gönderilen bilgilendirmenin bir kopyasıdır.';
// ----------------------------------------------------------------------------- Aşama 85: iletişim bilgisi
// Veli bilgisi ile öğrencinin e-postası / telefonu korumalı tablodadır (student_contacts, sql/85).
// Sunucu bu bilgiyi yalnızca service yetkisiyle okur; kime gideceği her işlemde ayrıca denetlenir.
// Tablo yoksa (85 çalıştırılmadıysa) eski sütunlar okunur.
let contactsTableMissing = false;
// Aşama 580: tek kaynak student_contacts (85'ten beri tetikle eşit tutulur). Eski students sütunları yalnız tablo yoksa
// okunur; eskiden her gönderimde önce eski sütunlar da okunup boş bilgiye yedek yapılıyordu (iki okuma, ikinci kopya).
const tabloYokMu = (err) => /does not exist|PGRST205|Could not find the table/i.test(String((err && err.message) || ''));
async function studentContactsMap(ids) {
  const map = new Map();
  const list = [...new Set((ids || []).filter(Boolean).map(String))];
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100);
    if (!contactsTableMissing) {
      try {
        const rows = (await rest(`student_contacts?select=id,email,phone,parents&id=in.${inList(part)}`, { token: 'service' })) || [];
        for (const c of rows) {
          map.set(String(c.id), { email: c.email || '', phone: c.phone || '', parents: Array.isArray(c.parents) ? c.parents : [] });
        }
        continue;
      } catch (err) {
        if (tabloYokMu(err)) contactsTableMissing = true; // 85 numaralı SQL çalıştırılmadı: eski sütunlar
        else throw err; // bağlantı / yetki hatası: eski kopyaya düşülmez, gönderim hata verir
      }
    }
    let legacy = [];
    try {
      legacy = (await rest(`students?select=id,email,phone,parents&id=in.${inList(part)}`, { token: 'service' })) || [];
    } catch {
      try {
        legacy = (await rest(`students?select=id,email,phone&id=in.${inList(part)}`, { token: 'service' })) || []; // veli sütunu yoksa
      } catch {
        legacy = [];
      }
    }
    for (const r of legacy) {
      map.set(String(r.id), { email: r.email || '', phone: r.phone || '', parents: Array.isArray(r.parents) ? r.parents : [] });
    }
  }
  return map;
}
/** Öğrenci satırlarına e-posta adresini ekler (service ile; satırlar çağıranın kendi yetkisiyle okunmuştur) */
async function withStudentEmails(rows) {
  const list = rows || [];
  if (!list.length) return list;
  const cmap = await studentContactsMap(list.map((s) => s.id));
  return list.map((s) => ({ ...s, email: (cmap.get(String(s.id)) || {}).email || '' }));
}

async function studentParentsMap(ids) {
  const map = new Map();
  const list = [...new Set(ids.filter(Boolean).map(String))];
  const cmap = await studentContactsMap(list);
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100);
    try {
      const rows = await rest(`students?select=id,name&id=in.${inList(part)}`, { token: 'service' });
      for (const r of rows || []) {
        const c = cmap.get(String(r.id)) || { phone: '', parents: [] };
        map.set(String(r.id), { name: r.name || '', phone: c.phone || '', parents: Array.isArray(c.parents) ? c.parents : [] });
      }
    } catch {
      // öğrenci okunamadı: veliye gönderilmez
    }
  }
  return map;
}
// Aşama 134: elle gönderimde veli seçimi (karne e-posta / SMS, veli duyurusu).
// audience.veliSira: [0..2] — tek öğrencide işaretlenen veliler (kayıtlı veli listesindeki sıra, boş veliler sayılmaz)
// audience.veliYakinlik: ['Anne', …] — toplu gönderimde seçilen yakınlıklar (büyük/küçük harf duyarsız)
// İkisi de yoksa ya da boşsa TÜM veliler (eski davranış). Seçim alıcıyı yalnız DARALTIR; adresler yine kayıttan okunur.
const PARENT_MAX = 3;
const relKey = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 30).toLocaleLowerCase('tr-TR');
const parentHasInfo = (p) => !!p && typeof p === 'object' && !!(clean(p.name) || clean(p.phone) || clean(p.email));
function parentFilter(au) {
  const a = au && typeof au === 'object' ? au : {};
  if (Array.isArray(a.veliSira)) {
    const idx = new Set(a.veliSira.slice(0, PARENT_MAX).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < PARENT_MAX));
    if (idx.size) return { kind: 'sira', idx };
  }
  if (Array.isArray(a.veliYakinlik)) {
    const rels = new Set(a.veliYakinlik.slice(0, 12).map(relKey).filter(Boolean));
    if (rels.size) return { kind: 'yakinlik', rels };
  }
  return null;
}
function pickParents(parents, filter) {
  const list = (Array.isArray(parents) ? parents : []).filter(parentHasInfo).slice(0, PARENT_MAX);
  if (!filter) return list;
  if (filter.kind === 'sira') return list.filter((_, i) => filter.idx.has(i));
  return list.filter((p) => filter.rels.has(relKey(p.relation)));
}

function veliCopy(it, parent, studentName) {
  const who = String((parent && parent.name) || '').trim() || 'Sayın Veli';
  const html = typeof it.html === 'string'
    ? it.html.replace(
        '<tr><td style="padding:24px 24px 8px">',
        `<tr><td style="padding:12px 24px 0"><p style="margin:0;padding:10px 12px;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;font-size:13px;color:#9a3412">${esc(VELI_NOTE)}${studentName ? ` (${esc(studentName)})` : ''}</p></td></tr><tr><td style="padding:24px 24px 8px">`,
      )
    : it.html;
  return {
    ...it,
    to: String(parent.email || '').trim(),
    toName: `${who}${studentName ? ` (${studentName} velisi)` : ''}`.slice(0, 120),
    role: 'veli',
    subject: `[Veli] ${it.subject || ''}`.slice(0, 250),
    text: `${VELI_NOTE}${studentName ? ` (${studentName})` : ''}\n\n${it.text || ''}`,
    html,
  };
}
// ----------------------------------------------------------------------------- Aşama 73: SMS
// Bildirim izinlerinde SMS açık olan bilgi, ilgili kişinin cep telefonuna kısa bir cümle + site bağlantısı olarak gider.
// Öğrenci: öğrenci kaydındaki telefon · Veli: kayıttaki velilerin cep telefonları · Öğretmen: öğretmen kaydındaki telefon.
// Aşama 449: öğretmen telefonu teachers'ta değil, korumalı teacher_contacts'ta (sql/144). Eskiden teachers.phone okunuyordu;
// sütun olmadığı için sorgu hata veriyor, hata yutuluyor ve izinle açılan öğretmen SMS'leri (akademik takvim, etüt,
// yoklama…) hiç gitmiyordu. E-posta → öğretmen kaydı → telefon. Aynı e-posta birden çok kayıtta ise ilk dolu telefon.
async function ogretmenTelefonlari(emails) {
  const out = new Map();
  for (let i = 0; i < emails.length; i += 50) {
    try {
      const ogretmen = (await rest(`teachers?select=id,email&email=in.${inList(emails.slice(i, i + 50))}`, { token: 'service' })) || [];
      const idEmail = new Map(ogretmen.filter((t) => t && t.id && t.email).map((t) => [String(t.id), String(t.email).toLowerCase()]));
      if (!idEmail.size) continue;
      const tel = (await rest(`teacher_contacts?select=teacher_id,phone&teacher_id=in.${inList([...idEmail.keys()])}`, { token: 'service' })) || [];
      for (const r of tel) {
        const em = idEmail.get(String(r.teacher_id));
        if (em && r.phone && !out.get(em)) out.set(em, String(r.phone));
      }
    } catch (err) {
      console.error('[sms] öğretmen telefonu okunamadı', err && err.message); // bu öbekteki öğretmenlere SMS gitmez
    }
  }
  return out;
}
const ETUT_VELI_GECIKMELI = new Set(['etut-created', 'etut-scheduled']); // Aşama 626: veli SMS'i · Aşama 631: veli e-postası da actionEtutVeliSms'te
async function sendPolicySms(items, policy) {
  const pm = await policyMod();
  const sm = await smsMod();
  if (!pm || !sm) return null;
  const { allowed, MAIL_EVENT_CATEGORY } = pm;
  const { dispatchSms, smsTextFor, smsConfigured } = sm;
  if (!smsConfigured()) return null;
  const want = [];
  for (const it of items) {
    // Aşama 101: karne SMS'i artık ayrı "Tümüne SMS" düğmesiyle (kişiye özel link) gider; e-postayla ikinci SMS gitmez
    if (it.event === 'deneme-karne') continue;
    if (it.smsYok) continue; // Aşama 375: yalnız e-posta (ör. takvim durumu "Yapıldı")
    const cat = MAIL_EVENT_CATEGORY[it.event];
    if (!cat) continue;
    const role = it.role === 'ogrenci' ? 'ogrenci' : 'ogretmen';
    if (role === 'ogrenci' && it.studentId) {
      const toStudent = allowed(policy, cat, 'ogrenci', 'sms');
      // Aşama 626: yeni / zamanlanmış etütte veli SMS'i burada gitmez; 15 dk sonra (kopyada etüt günü) actionEtutVeliSms gönderir
      const toVeli = allowed(policy, cat, 'veli', 'sms') && !ETUT_VELI_GECIKMELI.has(it.event);
      if (toStudent || toVeli) want.push({ it, toStudent, toVeli });
    } else if (role === 'ogretmen' && allowed(policy, cat, 'ogretmen', 'sms') && isEmail(it.to)) {
      want.push({ it, toTeacher: true });
    }
  }
  if (!want.length) return null;
  const url = appUrl(null);
  const students = await studentParentsMap(want.filter((w) => w.it.studentId).map((w) => w.it.studentId));
  const teacherEmails = [...new Set(want.filter((w) => w.toTeacher).map((w) => w.it.to.trim().toLowerCase()))];
  const teacherPhone = await ogretmenTelefonlari(teacherEmails);
  const jobs = [];
  for (const w of want) {
    const it = w.it;
    const base = { event: it.event, refId: it.refId, once: ONCE_EVENTS.has(it.event) };
    if (w.toTeacher) {
      const ph = teacherPhone.get(it.to.trim().toLowerCase());
      if (ph) jobs.push({ ...base, role: 'ogretmen', phone: ph, text: it.smsText || smsTextFor(it.event, 'ogretmen', url) }); // Aşama 328: etkinliğe özel kısa metin
      continue;
    }
    const st = students.get(String(it.studentId));
    if (!st) continue;
    // Aşama 454: ödev SMS'i özet taşır (ders, ödev adı, son teslim); öğrenci adı yok. Diğer olaylar eski metinle gider.
    const odevSms = (rol) => {
      const o = it.smsOdev;
      if (!o) return smsTextFor(it.event, rol, url);
      return `${rol === 'veli' ? 'Öğrenciniz için: ' : ''}${o.ders ? `${o.ders} ` : ''}ödevi verildi: ${o.baslik}${o.teslim ? `, son teslim ${o.teslim}` : ''}. Ayrıntı: ${String(url).replace(/\/+$/, '')}`.slice(0, 300);
    };
    if (w.toStudent && st.phone) jobs.push({ ...base, role: 'ogrenci', phone: st.phone, text: odevSms('ogrenci') });
    if (w.toVeli) {
      for (const p of st.parents) {
        if (p && p.phone) jobs.push({ ...base, role: 'veli', phone: p.phone, text: odevSms('veli') });
      }
    }
  }
  const r = await dispatchSms(rest, jobs);
  if (r.errors.length) console.error('[sms]', r.errors.join(' | '));
  return r;
}

async function actionSmsStatus(caller) {
  if (!caller.isAdmin) throw new HttpError(403, 'SMS ayarlarını yalnızca yönetici görebilir.');
  const sm = await smsMod();
  if (!sm) throw new HttpError(503, 'SMS dosyası (api/_sms.js) sunucuda bulunamadı. Dosyayı GitHub\'da api klasörüne yükleyin.');
  return { ok: true, sms: await sm.smsStatus(rest) };
}

async function actionSmsTest(caller, body) {
  if (!caller.isAdmin) throw new HttpError(403, 'SMS sınamasını yalnızca yönetici yapabilir.');
  const sm = await smsMod();
  if (!sm) throw new HttpError(503, 'SMS dosyası (api/_sms.js) sunucuda bulunamadı. Dosyayı GitHub\'da api klasörüne yükleyin.');
  const { smsEnv, smsConfigured, normPhone, providerSend } = sm;
  const e = smsEnv();
  if (!smsConfigured(e)) throw new HttpError(400, 'SMS sağlayıcı bilgileri Vercel ortam değişkenlerinde eksik.');
  const phone = normPhone(body.phone);
  if (!phone) throw new HttpError(400, 'Geçerli bir cep telefonu yazın (ör. 0532 123 45 67).');
  // Sınama gerçek bir SMS gönderir (deneme modunda da); günde en çok 5 kez
  try {
    const since = new Date(Date.now() - 86400000).toISOString();
    const used = await rest(`sms_log?select=id&event=eq.sms-test&created_at=gte.${encodeURIComponent(since)}&limit=6`, { token: 'service' });
    if ((used || []).length >= 5) throw new HttpError(429, 'Bugün yeterince sınama yapıldı (en çok 5). Yarın tekrar deneyin.');
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'SMS kayıt tablosu bulunamadı. Supabase SQL Editor\'de sql/73_sms.sql dosyasını çalıştırın.');
  }
  const text = 'SMS bağlantısı çalışıyor. Bu bir deneme mesajıdır.'; // Aşama 137: başta uygulama adı yok
  const r = await providerSend([phone], text, e);
  try {
    await rest('sms_log', {
      token: 'service',
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        dedupe_key: `sms-test|${Date.now()}|${Math.random().toString(36).slice(2, 8)}`,
        event: 'sms-test',
        recipient_role: 'ogretmen',
        phone_masked: `0${phone.slice(0, 3)}***${phone.slice(-4)}`,
        status: r.ok ? 'sent' : 'failed',
        provider: e.provider,
        provider_id: r.ok ? r.id : null,
        error: r.ok ? null : String(r.error || '').slice(0, 300),
      },
    });
  } catch {}
  if (!r.ok) return { ok: false, error: r.error || 'SMS gönderilemedi.', raw: r.raw || '' };
  return { ok: true, sent: 1, raw: r.raw || '' };
}

// Aşama 129: SMS kayıtlarını listeden kaldırma ve takılı "Gönderiliyor" kaydını kapatma (yalnız genel yönetici)
async function actionSmsLog(caller, body) {
  if (!caller.isAdmin) throw new HttpError(403, 'SMS kayıtlarını yalnızca yönetici düzenleyebilir.');
  const sm = await smsMod();
  if (!sm || !sm.smsHide) throw new HttpError(503, 'SMS dosyası (api/_sms.js) güncel değil. Dosyayı GitHub\'da api klasörüne yükleyin.');
  try {
    if (body.op === 'close') return { ok: true, changed: await sm.smsCloseStuck(rest, body.id) };
    if (body.op === 'hide') {
      if (body.all === true) return { ok: true, changed: await sm.smsHide(rest, []) };
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
      if (!ids.length) throw new HttpError(400, 'Listeden kaldırılacak kaydı seçin.');
      return { ok: true, changed: await sm.smsHide(rest, ids) };
    }
  } catch (err) {
    if (/hidden_at/i.test(String(err && err.message))) throw new HttpError(503, 'Önce Supabase SQL Editor\'de sql/129_yillik_plan_ve_sms_kayit.sql dosyasını çalıştırın.');
    throw err;
  }
  throw new HttpError(400, 'Bilinmeyen işlem.');
}

// Aşama 78: SMS göndermeden kalan kontör ve onaylı gönderen başlıklarını sorgular (şimdilik yalnızca Gold Mesaj)
async function actionSmsInfo(caller) {
  if (!caller.isAdmin) throw new HttpError(403, 'SMS bilgisini yalnızca yönetici görebilir.');
  const sm = await smsMod();
  if (!sm) throw new HttpError(503, 'SMS dosyası (api/_sms.js) sunucuda bulunamadı. Dosyayı GitHub\'da api klasörüne yükleyin.');
  const e = sm.smsEnv();
  if (!sm.smsConfigured(e)) throw new HttpError(400, 'SMS sağlayıcı bilgileri Vercel ortam değişkenlerinde eksik.');
  if (e.provider !== 'goldmesaj') throw new HttpError(400, 'Kontör sorgusu şimdilik yalnızca Gold Mesaj için kullanılabilir.');
  return { ok: true, info: await sm.providerInfo(e) };
}

// ----------------------------------------------------------------------------- Aşama 73: Veli duyurusu
// Öğretmen / yönetici, seçtiği öğrencilerin velilerine (students.parents) e-posta ve/veya SMS ile serbest metinli duyuru gönderir.
// Alıcılar SUNUCUDA bulunur: yalnızca çağıranın kendi oturumuyla görebildiği öğrencilerin velilerine gider (veritabanı kuralları denetler).
// Aynı gönderim kimliği (sendId) tekrar gönderilirse daha önce giden kişilere ikinci kez gitmez.
const ANNOUNCE_MAX_STUDENTS = 400;
const ANNOUNCE_SUBJECT_MAX = 100;
const ANNOUNCE_TEXT_MAX = 1500;
const ANNOUNCE_SMS_MAX = 270;

async function actionParentAnnounce(caller, body, deadline) {
  const sendId = String(body.sendId || '');
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(sendId)) throw new HttpError(400, 'Gönderim kimliği eksik. Sayfayı yenileyip tekrar deneyin.');
  const ids = [...new Set(arr(body.studentIds))];
  if (!ids.length) throw new HttpError(400, 'Alıcı seçilmedi.');
  if (ids.length > ANNOUNCE_MAX_STUDENTS) throw new HttpError(400, `Bir seferde en çok ${ANNOUNCE_MAX_STUDENTS} öğrencinin velisine gönderilebilir.`);
  const subject = clean(body.subject).slice(0, ANNOUNCE_SUBJECT_MAX);
  if (!subject) throw new HttpError(400, 'Başlık yazın.');
  const message = String(body.message == null ? '' : body.message).replace(/\r\n/g, '\n').trim();
  if (!message) throw new HttpError(400, 'Mesaj yazın.');
  if (message.length > ANNOUNCE_TEXT_MAX) throw new HttpError(400, `Mesaj en çok ${ANNOUNCE_TEXT_MAX} karakter olabilir.`);
  const ch = body.channels && typeof body.channels === 'object' ? body.channels : {};
  const wantMail = !!ch.email;
  const wantSms = !!ch.sms;
  if (!wantMail && !wantSms) throw new HttpError(400, 'En az bir gönderim yolu seçin (e-posta veya SMS).');
  if (wantSms && message.length > ANNOUNCE_SMS_MAX) throw new HttpError(400, `SMS için mesaj en çok ${ANNOUNCE_SMS_MAX} karakter olabilir. Mesajı kısaltın ya da yalnızca e-posta seçin.`);
  // Aşama 83: alıcılar — veliler ve/veya öğrencilerin kendileri (eski sürüm yalnızca velilere gönderir)
  const au = body.audience && typeof body.audience === 'object' ? body.audience : { parents: true };
  const toParents = au.parents !== false;
  const toStudents = au.students === true;
  if (!toParents && !toStudents) throw new HttpError(400, 'Alıcı seçin (veliler ve/veya öğrenciler).');
  const pFilter = parentFilter(au); // Aşama 134

  // Aşama 82: rol yetkileri açık kurumda veli duyurusunu yalnızca yönetici, Rehberlik ve Ölçme Değerlendirme gönderir
  if (!caller.isAdmin && !caller.isKurumAdmin && caller.kurumId) {
    let rolesOn = false;
    try {
      rolesOn = (await rest('rpc/kurum_roles_on', { token: caller.token, method: 'POST', body: {} })) === true;
    } catch {
      rolesOn = false; // 82 numaralı SQL yoksa eski davranış
    }
    if (rolesOn) {
      // Aşama 143: kişiye özel "Veli / öğrenci duyurusu" izni (duyuru_ok); 143 SQL'i yoksa eski rol kuralı
      let ok = false;
      try {
        ok = (await rest('rpc/duyuru_ok', { token: caller.token, method: 'POST', body: {} })) === true;
      } catch (err) {
        if (!rpcMissing(err)) throw err;
        ok = (await rest('rpc/has_any_role', { token: caller.token, method: 'POST', body: { p_roles: ['rehberlik', 'olcme_degerlendirme'] } }).catch(() => false)) === true;
      }
      if (!ok) throw new HttpError(403, 'Veli / öğrenci duyurusu gönderme izniniz yok. Kurum yöneticinizden "Yetkiler" penceresinden izin isteyin.');
    }
  }

  // Çağıranın görebildiği öğrenciler (kendi oturumuyla)
  const visible = await studentsByIds(ids, caller.token);
  if (!visible.length) throw new HttpError(404, 'Seçilen öğrencilere erişiminiz yok ya da öğrenci bulunamadı.');
  const pmap = await studentParentsMap(visible.map((s) => s.id));
  const sm = wantSms ? await smsMod() : null;

  const byMail = new Map(); // e-posta -> { name, students: [], kind: 'veli' | 'ogrenci' }
  const phones = new Map(); // telefon -> 'veli' | 'ogrenci'
  const noContact = [];
  let studentMailCount = 0;
  let studentSmsCount = 0;
  const realMail = (em) => isEmail(em) && !/@(okul\.internal\.net|school\.internal|student\.school\.internal)$/i.test(em);
  for (const s of visible) {
    const info = pmap.get(String(s.id));
    const parents = toParents && info ? pickParents(info.parents, pFilter) : []; // Aşama 134: seçilen veliler
    let any = false;
    // Aşama 83: öğrencinin kendi e-postası / telefonu
    if (toStudents) {
      const sem = String(s.email || '').trim().toLowerCase();
      if (wantMail && realMail(sem) && !byMail.has(sem)) {
        any = true;
        studentMailCount += 1;
        byMail.set(sem, { name: clean(s.name), studentId: s.id, students: [s.name], kind: 'ogrenci' });
      }
      const sph = sm ? sm.normPhone(info && info.phone) : '';
      if (wantSms && sph && !phones.has(sph)) {
        any = true;
        studentSmsCount += 1;
        phones.set(sph, 'ogrenci');
      }
    }
    for (const p of parents) {
      const em = String((p && p.email) || '').trim().toLowerCase();
      if (wantMail && isEmail(em)) {
        any = true;
        const cur = byMail.get(em) || { name: clean(p.name), studentId: s.id, students: [], kind: 'veli' };
        if (!cur.name) cur.name = clean(p.name);
        if (!cur.students.includes(s.name)) cur.students.push(s.name);
        byMail.set(em, cur);
      }
      const ph = sm ? sm.normPhone(p && p.phone) : '';
      if (wantSms && ph) {
        any = true;
        if (!phones.has(ph)) phones.set(ph, 'veli');
      }
    }
    if (!any) noContact.push(s.name || '—');
  }

  // SMS (hata olsa da e-posta devam eder). Aşama 545 (HIZ): SMS ile e-posta AYNI ANDA gider; eskiden e-posta SMS'in
  // bitmesini bekliyordu. SMS sonucu yanıt verilmeden önce beklenir.
  let smsRes = null;
  let smsIs = null;
  if (wantSms) {
    if (!sm) smsRes = { available: false, error: 'SMS dosyası (api/_sms.js) sunucuda bulunamadı.' };
    else if (!sm.smsConfigured()) smsRes = { available: false, error: 'SMS sağlayıcı bilgileri Vercel ayarlarında eksik.' };
    else smsIs = (async () => {
      const e = sm.smsEnv();
      const text = String(message).slice(0, 300); // Aşama 137: başta uygulama adı yok
      const jobs = [...phones].map(([phone, role]) => ({ event: 'parent-announce', refId: sendId, once: true, role, phone, text }));
      const r = await sm.dispatchSms(rest, jobs);
      smsRes = {
        available: true,
        live: e.live,
        recipients: jobs.length,
        sent: r.sent,
        dry: r.dry,
        failed: r.failed,
        skipped: r.skipped,
        limited: r.limited,
        errors: (r.errors || []).slice(0, 3),
      };
    })().catch((err) => {
      smsRes = { available: true, live: false, recipients: phones.size, sent: 0, dry: 0, failed: phones.size, skipped: 0, limited: 0, errors: [String((err && err.message) || err).slice(0, 200)] };
    });
  }

  // E-posta
  let mailRes = { sent: 0, failed: 0, skipped: 0, remaining: 0, errors: [] };
  try {
    if (wantMail && byMail.size) {
      // Aşama 273: duyuruyu öğretmen kendisi yazar → veli "Yanıtla"ya basınca yanıt öğretmene gider
      const sender = await resolveSender(caller, { kisisel: true });
      const items = [];
      for (const [em, v] of byMail) {
        const isStudent = v.kind === 'ogrenci';
        const who = v.name || (isStudent ? 'Öğrenci' : 'Veli');
        const { html, text } = layout({
          heading: subject,
          greeting: isStudent ? `Merhaba ${who},` : `Sayın ${who},`,
          rows: isStudent
            ? [['Gönderen', caller.name]]
            : [
                [v.students.length > 1 ? 'Öğrenciler' : 'Öğrenci', v.students.join(', ')],
                ['Gönderen', caller.name],
              ],
          extraHtml: `<p style="margin:16px 0 0;font-size:14px;line-height:1.7;color:#334155;white-space:pre-wrap">${esc(message)}</p>`,
          extraText: message,
          footer: isStudent
            ? 'Bu e-posta, kayıtlı e-posta adresinize öğretmeniniz tarafından gönderilmiştir. E-postayı yanıtlarsanız yanıtınız göndericiye ulaşır.'
            : 'Bu e-posta, öğrencinizin velisi olarak kayıtlı e-posta adresinize öğretmeniniz tarafından gönderilmiştir. E-postayı yanıtlarsanız yanıtınız göndericiye ulaşır.',
        });
        items.push({
          event: 'parent-announce',
          refId: sendId,
          refTitle: subject,
          to: em,
          toName: (isStudent ? who : `${who} (${v.students[0]} velisi)`).slice(0, 120),
          role: isStudent ? 'ogrenci' : 'veli',
          studentId: v.studentId,
          subject,
          html,
          text,
        });
      }
      mailRes = await deliver(sender, caller, items, deadline);
    }
  } finally {
    if (smsIs) await smsIs; // dispatchSms hata fırlatmaz
  }

  return {
    ok: true,
    ...mailRes,
    announce: {
      students: visible.length,
      notVisible: ids.length - visible.length,
      mailRecipients: byMail.size,
      smsRecipients: phones.size,
      studentMailRecipients: studentMailCount,
      studentSmsRecipients: studentSmsCount,
      noContact: noContact.length,
      noContactNames: noContact.slice(0, 40),
    },
    sms: smsRes,
  };
}

// ----------------------------------------------------------------------------- Aşama 624: ödev sonucunu veliye gönder
// Öğretmen (ödevin sahibi) ya da idare (kurum yöneticisi / müdür / müdür yrd.) Ödev Kontrol'den seçtiği sonuçları
// (Yaptı, Yapmadı, Eksik, Getirmedi, Gelmedi, İzinli) velilere — istenirse öğrencinin kendisine — SMS ve/veya e-postayla gönderir.
// Kurallar: SMS'te öğrenci adı ve puan yok; e-postada öğretmen notu yok (veli sayfası kuralı, 367). Aynı öğrenciye aynı
// ödev için aynı sonuç bir kez gider (sms_log / mail_log tek seferlik anahtarı); sonuç değişirse yeni sonuç gider.
// Gerçekten gidenler odev_veli_gonderim'e yazılır (ödev listesindeki "Veliye gitti · N"). Dondurulmuş kurum getCaller'da durur.
const ODEV_SONUC_EVENT = 'odev-sonuc-veli';
const ODEV_SONUC_MAX_ODEV = 20;
// Aşama 709: durum listesi, SMS adları ve sonuç kuralı ortak dosyada (api/_odevKural.js; istemcide lib/odevDurum.ts)
const ODEV_DURUM_AD = { yapti: 'Yaptı', yapmadi: 'Yapmadı', eksik: 'Eksik', getirmedi: 'Getirmedi', gelmedi: 'Gelmedi', izinli: 'İzinli' };
const AYLAR_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export function odevKisaTarih(due) { // Aşama 719 (B4-07): sözleşme sınaması için dışa açık
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(due || ''));
  return m ? `${Number(m[3])} ${AYLAR_KISA[Number(m[2]) - 1] || ''}`.trim() : '';
}
// SMS metinleri en çok 300 karakter; birleşik gönderimde sığmayan ödevler ikinci SMS'e kalır
export function odevSmsMetinleri(liste, ogrenciye, birlestir) { // Aşama 719 (B4-07): istemci önizlemesi (smsOnizleme) tests/odev719 ile aynı tutulur
  const bas = ogrenciye ? 'Sevgili öğrencimiz, ' : 'Sayın veli, öğrencinizin ';
  const son = ` Ayrıntı: ${MAIN_APP_URL}`;
  const parca = (x) => `${x.ders}${x.tarih ? ` ${x.tarih}` : ''}: ${odevSonucYazisi(x.durum, x.gec)}`;
  if (!birlestir || liste.length === 1)
    return liste.map((x) => ({
      grup: [x],
      text: `${bas}${x.ders} dersi ${x.tarih ? `${x.tarih} son teslimli ` : ''}ödev${ogrenciye ? 'in' : 'i'} kontrol edildi: ${odevSonucYazisi(x.durum, x.gec)}.${son}`.slice(0, 300),
    }));
  const out = [];
  let grup = [];
  const metin = (g) => `${bas}ödev sonuçlar${ogrenciye ? 'ın' : 'ı'}: ${g.map(parca).join('; ')}.${son}`;
  for (const x of liste) {
    if (grup.length && metin([...grup, x]).length > 300) {
      out.push({ grup, text: metin(grup) });
      grup = [];
    }
    grup.push(x);
  }
  if (grup.length) out.push({ grup, text: metin(grup).slice(0, 300) });
  return out;
}
const odevRefId = (sid, grup) =>
  `o624:${String(sid).slice(0, 60)}:${crypto.createHash('sha1').update(grup.map((x) => `${x.hw}=${x.durum}${x.gec ? '~gec' : ''}`).sort().join(',')).digest('hex').slice(0, 16)}`; // Aşama 709: geç olmayanın anahtarı aynı kalır

async function actionOdevSonucVeli(caller, body, deadline) {
  const hwIds = uniqIds(arr(body.homeworkIds).map(String)).slice(0, ODEV_SONUC_MAX_ODEV + 1);
  if (!hwIds.length) throw new HttpError(400, 'Ödev seçilmedi.');
  if (hwIds.length > ODEV_SONUC_MAX_ODEV) throw new HttpError(400, `Bir seferde en çok ${ODEV_SONUC_MAX_ODEV} ödevin sonucu gönderilebilir.`);
  const durumlar = new Set(arr(body.durumlar).map(String).filter((d) => ODEV_DURUMLAR.includes(d)));
  if (!durumlar.size) throw new HttpError(400, 'Gönderilecek sonucu seçin (ör. Yapmadı).');
  const ids = uniqIds(arr(body.studentIds).map(String));
  if (!ids.length) throw new HttpError(400, 'Öğrenci seçilmedi.');
  if (ids.length > ANNOUNCE_MAX_STUDENTS) throw new HttpError(400, `Bir seferde en çok ${ANNOUNCE_MAX_STUDENTS} öğrencinin velisine gönderilebilir.`);
  const ch = body.channels && typeof body.channels === 'object' ? body.channels : {};
  const wantSms = !!ch.sms;
  const wantMail = !!ch.email;
  if (!wantSms && !wantMail) throw new HttpError(400, 'En az bir gönderim yolu seçin (SMS veya e-posta).');
  const au = body.audience && typeof body.audience === 'object' ? body.audience : { parents: true };
  const toParents = au.parents !== false;
  const toStudents = au.students === true;
  if (!toParents && !toStudents) throw new HttpError(400, 'Alıcı seçin (veli ve/veya öğrenci).');
  const birlestir = body.birlestir !== false;

  // 1) Ödevler çağıranın kendi oturumuyla okunur (görebildiği ödevler); gönderme: ödevin sahibi ya da idare
  // Aşama 710: dondurulmuş öğrenci listesi de okunur; sql/710 kurulu değilse (sütun yok) eski sütunlarla
  const hwSutun = 'id,title,subject,due_date,teacher_auth_id,target_class_ids,target_student_ids';
  const hwOku = (sutun) => rest(`homeworks?select=${sutun}&id=in.${inList(hwIds)}`, { token: caller.token });
  const hws = (await hwOku(`${hwSutun},hedef_ogrenciler`).catch((e) => (/hedef_ogrenciler/.test(String(e && e.message)) ? hwOku(hwSutun) : Promise.reject(e)))) || [];
  if (hws.length !== hwIds.length) throw new HttpError(404, 'Seçilen ödevlerden bazılarına erişiminiz yok.');
  const idare = caller.isAdmin || caller.isKurumAdmin;
  if (!idare && hws.some((h) => String(h.teacher_auth_id || '') !== String(caller.authId))) throw new HttpError(403, 'Yalnız kendi verdiğiniz ödevin sonucunu veliye gönderebilirsiniz.');

  // 2) Öğrenciler (çağıranın görebildikleri, etkin) ve sonuçları
  const visible = await studentsByIds(ids, caller.token);
  if (!visible.length) throw new HttpError(404, 'Seçilen öğrencilere erişiminiz yok ya da öğrenci bulunamadı.');
  const subs = new Map();
  for (let i = 0; i < visible.length; i += 100) {
    const part = visible.slice(i, i + 100).map((s) => s.id);
    // Aşama 709: bütün sütunlar (öğrencinin gerçek teslimi: ogrenci_teslim_at ya da içerik; sql/708 kurulu değilse de çalışır)
    const rows = await rest(`homework_submissions?select=*&homework_id=in.${inList(hwIds)}&student_id=in.${inList(part)}`, { token: 'service' });
    for (const r of rows || []) subs.set(`${r.homework_id}|${r.student_id}`, r);
  }
  const hedefMi = (h, s) => {
    const liste = odevHedefListesi(h); // Aşama 710
    if (liste) return liste.includes(String(s.id));
    const sids = arr(h.target_student_ids);
    return sids.length ? sids.includes(String(s.id)) : arr(h.target_class_ids).includes(String(s.class_id || ''));
  };
  const sonuclar = new Map(); // öğrenci → [{ hw, ders, tarih, baslik, durum }]
  for (const s of visible) {
    const l = [];
    for (const h of hws) {
      if (!hedefMi(h, s)) continue;
      const sub = subs.get(`${h.id}|${s.id}`);
      const d = odevSonucu(sub);
      if (!d || !durumlar.has(d)) continue;
      const gec = d === 'yapti' && gecTeslimMi(sub); // Aşama 709 (B4-03): veliye "GEÇ YAPILDI"
      l.push({ hw: String(h.id), ders: clean(h.subject).slice(0, 40) || 'Ödev', tarih: odevKisaTarih(h.due_date), baslik: clean(h.title).slice(0, 120), durum: d, ...(gec ? { gec: true } : {}) });
    }
    if (l.length) sonuclar.set(String(s.id), l);
  }
  const out = { ok: true, ogrenci: sonuclar.size, sonucsuz: visible.length - sonuclar.size, noContact: 0, sms: null, mail: { sent: 0, failed: 0, skipped: 0, remaining: 0, errors: [] }, kaydedilen: 0, oncedenGiden: 0 };
  if (!sonuclar.size) return out;

  // Aşama 714 (B4-02): tekrar koruması sonuç başına. Eskiden tek seferlik anahtar mesajdaki ödev grubundan üretiliyordu:
  // aynı sonuç önce tek, sonra başka ödevle birleşik gönderilince anahtar değişip veliye aynı sonuç ikinci kez gidiyordu.
  // Artık daha önce aynı kanaldan aynı alıcı türüne (veli / öğrenci) giden sonuç mesaja hiç yazılmaz.
  // sql/714 kurulu değilse (alici sütunu yok) eski davranış sürer.
  const gitti = new Set();
  let aliciVar = true;
  const basla = Number.isFinite(Number(body.baslangic)) && Number(body.baslangic) > 0 ? Number(body.baslangic) - 120000 : 0;
  try {
    const sidler = [...sonuclar.keys()];
    for (let i = 0; i < sidler.length; i += 100) {
      const rows = await rest(`odev_veli_gonderim?select=homework_id,student_id,durum,kanal,alici,created_at&homework_id=in.${inList(hwIds)}&student_id=in.${inList(sidler.slice(i, i + 100))}`, { token: 'service' });
      // Aynı gönderimin e-posta turları (callMail "remaining") bu istekten sonra yazılanları önceki gönderim saymaz:
      // aksi hâlde birinci turda bir veliye giden sonuç ikinci velinin bekleyen e-postasını düşürürdü (2 dk saat payı)
      for (const r of rows || []) if (!(basla && Date.parse(r.created_at) >= basla)) gitti.add(`${r.homework_id}|${r.student_id}|${r.durum}|${r.kanal}|${r.alici}`);
    }
  } catch (err) {
    aliciVar = false;
    gitti.clear();
  }
  const gitmemis = (sid, liste, kanal, alici) => {
    const l = liste.filter((x) => !gitti.has(`${x.hw}|${sid}|${x.durum}|${kanal}|${alici}`));
    out.oncedenGiden += liste.length - l.length;
    return l;
  };

  const pmap = await studentParentsMap([...sonuclar.keys()]);
  const sm = wantSms ? await smsMod() : null;
  const refler = new Map(); // refId → { sid, grup }
  const jobs = [];
  const mailItems = [];
  const adOf = new Map(visible.map((s) => [String(s.id), clean(s.name)]));
  const emailOf = new Map(visible.map((s) => [String(s.id), String(s.email || '').trim().toLowerCase()]));
  const realMail = (em) => isEmail(em) && !/@(okul\.internal\.net|school\.internal|student\.school\.internal)$/i.test(em);
  const sender = wantMail ? await resolveSender(caller, { kisisel: true }) : null;
  for (const [sid, liste] of sonuclar) {
    const info = pmap.get(sid) || { phone: '', parents: [] };
    const veliler = toParents ? pickParents(info.parents, null) : [];
    let any = false;
    const oncekiSay = out.oncedenGiden; // Aşama 714
    // SMS: öğrenci adı yok; aynı metin tek istekte gider
    if (sm) {
      const tel = [];
      if (toParents) for (const p of veliler) tel.push([sm.normPhone(p && p.phone), 'veli']);
      if (toStudents) tel.push([sm.normPhone(info.phone), 'ogrenci']);
      const smsListe = {}; // Aşama 714: alıcı türü başına bir kez süzülür
      for (const [phone, role] of tel) if (phone && !smsListe[role]) smsListe[role] = gitmemis(sid, liste, 'sms', role);
      for (const [phone, role] of tel) {
        if (!phone) continue;
        for (const m of odevSmsMetinleri(smsListe[role], role === 'ogrenci', birlestir)) {
          const refId = odevRefId(sid, m.grup);
          refler.set(refId, { sid, grup: m.grup, alici: role });
          jobs.push({ event: ODEV_SONUC_EVENT, refId, once: true, role, phone, text: m.text });
          any = true;
        }
      }
    }
    // E-posta: öğrenci adı ve ödev başlığı yazılır, öğretmen notu yazılmaz
    if (wantMail) {
      const alicilar = [];
      if (toParents) for (const p of veliler) alicilar.push({ em: String((p && p.email) || '').trim().toLowerCase(), ad: clean(p && p.name), role: 'veli' });
      if (toStudents) alicilar.push({ em: emailOf.get(sid) || '', ad: adOf.get(sid) || '', role: 'ogrenci' });
      for (const a of alicilar) {
        if (!(a.role === 'ogrenci' ? realMail(a.em) : isEmail(a.em))) continue;
        const eListe = gitmemis(sid, liste, 'eposta', a.role); // Aşama 714
        if (!eListe.length) continue;
        const gruplar = birlestir ? [eListe] : eListe.map((x) => [x]);
        for (const g of gruplar) {
          const refId = odevRefId(sid, g);
          refler.set(refId, { sid, grup: g, alici: a.role });
          const ogrAd = adOf.get(sid) || 'Öğrenci';
          const { html, text } = layout({
            heading: g.length > 1 ? 'Ödev sonuçları' : 'Ödev sonucu',
            greeting: a.role === 'veli' ? `Sayın ${a.ad || 'Veli'},` : `Merhaba ${ogrAd},`,
            intro: a.role === 'veli' ? `${ogrAd} öğrencimizin ödev kontrol sonucu aşağıdadır.` : 'Ödev kontrol sonucun aşağıdadır.',
            rows: g.map((x) => [`${x.ders}${x.tarih ? ` · ${x.tarih}` : ''}`, `${x.baslik} — ${ODEV_DURUM_AD[x.durum]}${x.gec ? ' (geç)' : ''}`]),
            buttonLabel: 'Uygulamayı aç',
            url: MAIN_APP_URL,
            footer: a.role === 'veli'
              ? 'Bu e-posta, öğrencinizin velisi olarak kayıtlı adresinize öğretmeniniz tarafından gönderilmiştir. Yanıtlarsanız yanıtınız göndericiye ulaşır.'
              : 'Bu e-posta, kayıtlı adresinize öğretmeniniz tarafından gönderilmiştir.',
          });
          mailItems.push({
            event: ODEV_SONUC_EVENT,
            refId,
            refTitle: g.map((x) => x.baslik).join(', ').slice(0, 200),
            to: a.em,
            toName: (a.role === 'veli' ? `${a.ad || 'Veli'} (${ogrAd} velisi)` : ogrAd).slice(0, 120),
            role: a.role,
            studentId: sid,
            noVeliCopy: true,
            subject: `${a.role === 'veli' ? '[Veli] ' : ''}${g.length > 1 ? 'Ödev sonuçları' : `Ödev sonucu: ${g[0].ders}`}`.slice(0, 250),
            html,
            text,
          });
          any = true;
        }
      }
    }
    if (!any && out.oncedenGiden === oncekiSay) out.noContact++; // Aşama 714: hepsi önceden gittiyse iletişimsiz sayılmaz
  }

  // 3) SMS ve e-posta aynı anda
  let smsIs = null;
  if (wantSms) {
    if (!sm) out.sms = { available: false, error: 'SMS dosyası (api/_sms.js) sunucuda bulunamadı.' };
    else if (!sm.smsConfigured()) out.sms = { available: false, error: 'SMS sağlayıcı bilgileri Vercel ayarlarında eksik.' };
    else
      smsIs = sm
        .dispatchSms(rest, jobs)
        .then((r) => {
          out.sms = { available: true, live: sm.smsEnv().live, recipients: jobs.length, sent: r.sent, dry: r.dry, failed: r.failed, skipped: r.skipped, limited: r.limited, errors: (r.errors || []).slice(0, 3) };
        })
        .catch((err) => {
          out.sms = { available: true, live: false, recipients: jobs.length, sent: 0, dry: 0, failed: jobs.length, skipped: 0, limited: 0, errors: [String((err && err.message) || err).slice(0, 200)] };
        });
  }
  try {
    if (mailItems.length) out.mail = await deliver(sender, caller, mailItems, deadline);
  } finally {
    if (smsIs) await smsIs;
  }

  // 4) Gerçekten gidenler kayda (ödev listesindeki rozet); kayıt yazılamazsa gönderim yine başarılıdır
  try {
    const refIds = [...refler.keys()];
    const giden = [];
    for (let i = 0; i < refIds.length; i += 50) {
      const part = refIds.slice(i, i + 50);
      const [sl, ml] = await Promise.all([
        wantSms ? rest(`sms_log?select=ref_id&event=eq.${ODEV_SONUC_EVENT}&status=eq.sent&ref_id=in.${inList(part)}`, { token: 'service' }) : [],
        wantMail ? rest(`mail_log?select=ref_id&event=eq.${ODEV_SONUC_EVENT}&status=eq.sent&ref_id=in.${inList(part)}`, { token: 'service' }) : [],
      ]);
      for (const [rows, kanal] of [[sl, 'sms'], [ml, 'eposta']])
        for (const r of rows || []) {
          const ref = refler.get(r.ref_id);
          if (ref) for (const x of ref.grup) giden.push({ homework_id: x.hw, student_id: ref.sid, durum: x.durum, kanal, ...(aliciVar ? { alici: ref.alici } : {}) });
        }
    }
    if (giden.length) {
      const sahipler = [...new Set(hws.map((h) => String(h.teacher_auth_id || '')).filter(Boolean))];
      const kur = sahipler.length ? (await rest(`teachers?select=auth_user_id,kurum_id&auth_user_id=in.${inList(sahipler)}`, { token: 'service' })) || [] : [];
      const kurumOf = new Map(kur.map((t) => [String(t.auth_user_id), t.kurum_id || null]));
      const hwKurum = new Map(hws.map((h) => [String(h.id), kurumOf.get(String(h.teacher_auth_id || '')) || caller.kurumId || null]));
      const tek = new Map();
      for (const g of giden) tek.set(`${g.homework_id}|${g.student_id}|${g.durum}|${g.kanal}|${g.alici || ''}`, { ...g, gonderen: caller.authId, kurum_id: hwKurum.get(g.homework_id) || null });
      await rest(`odev_veli_gonderim?on_conflict=homework_id,student_id,durum,kanal${aliciVar ? ',alici' : ''}`, { token: 'service', method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: [...tek.values()] });
      out.kaydedilen = tek.size;
    }
  } catch (err) {
    console.error('[odev-sonuc] gönderim kaydı yazılamadı', err && err.message);
  }
  // e-posta sayıları üst düzeyde (callMail "remaining" kalırsa yeniden çağırır; SMS tekrar gitmez, tek seferlik anahtar)
  return { ...out, ...out.mail, ok: true };
}

// ----------------------------------------------------------------------------- Aşama 758: bursluluk sonucu veliye
// Yetki ve kurum ayrımı veritabanında (burs_sonuc_hazirla çağıranın oturumuyla çalışır; yalnız idare ve ölçme).
// Her aday için rastgele kod üretilir, veritabanına yalnız sha256 özeti yazılır; kod yalnız bu mesajda vardır.
// SMS'te ad, puan, burs YOK (yalnız kurum adı + bağlantı). Kurum öğrencisinde kayıtlı veliler, dış adayda başvurudaki veli.
const BURS_SONUC_EVENT = 'burs-sonuc';
const BURS_SONUC_MAX = 200;
async function actionBursSonuc(caller, body, req, deadline) {
  const sinav = String(body.sinavId || '');
  if (!/^[0-9a-f-]{36}$/i.test(sinav)) throw new HttpError(400, 'Sınav seçilmedi.');
  const ids = uniqIds(arr(body.adayIds).map(String)).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  if (!ids.length) throw new HttpError(400, 'Aday seçilmedi.');
  if (ids.length > BURS_SONUC_MAX) throw new HttpError(400, `Bir seferde en çok ${BURS_SONUC_MAX} adayın sonucu gönderilir.`);
  const ch = body.channels && typeof body.channels === 'object' ? body.channels : {};
  const wantSms = !!ch.sms;
  const wantMail = !!ch.email;
  if (!wantSms && !wantMail) throw new HttpError(400, 'En az bir gönderim yolu seçin (SMS veya e-posta).');
  const vm = await veliMod();
  if (!vm || !vm.bursKod) throw new HttpError(503, 'Sonuç sayfası şu an hazırlanamıyor.');
  if (caller.kurumId && (await dondurma.kurumDondurulmus(okuServis, caller.kurumId))) throw new HttpError(403, dondurma.DONDURMA_MESAJ);

  const kodlar = new Map(ids.map((id) => [id, vm.bursKod()]));
  let h;
  try {
    h = await rest('rpc/burs_sonuc_hazirla', { token: caller.token, method: 'POST', body: { p_sinav: sinav, p_kodlar: ids.map((id) => ({ id, ozet: vm.hashToken(kodlar.get(id)) })) } });
  } catch (err) {
    if (rpcMissing(err)) throw new HttpError(409, "Bursluluk sonuç gönderimi için sql/758_bursluluk_sonuc.sql kurulu olmalı.");
    throw new HttpError(err && err.status === 403 ? 403 : 400, clean(err && err.message) || 'Sonuç hazırlanamadı.');
  }
  const adaylar = arr(h && h.adaylar);
  const out = { ok: true, aday: adaylar.length, atlanan: Number((h && h.atlanan) || 0), noContact: 0, sms: null, mail: { sent: 0, failed: 0, skipped: 0, remaining: 0, errors: [] } };
  if (!adaylar.length) return out;
  const kurumRows = await rest(`kurumlar?select=name&id=eq.${encodeURIComponent(String(h.kurum_id || ''))}`, { token: 'service' }).catch(() => []);
  const kurumAd = clean(kurumRows && kurumRows[0] && kurumRows[0].name) || 'Okulunuz';
  const pmap = await studentParentsMap(adaylar.map((a) => a.student_id).filter(Boolean));
  const sm = wantSms ? await smsMod() : null;
  const sender = wantMail ? await resolveSender(caller, { kisisel: false }) : null;
  const base = appUrl(req);
  const jobs = [];
  const mailItems = [];
  for (const a of adaylar) {
    const url = `${base}/api/mail?burs=${kodlar.get(String(a.id))}`;
    const refId = `${a.id}:${String(a.ozet || '').slice(0, 12)}`;
    const veliler = a.student_id
      ? pickParents((pmap.get(String(a.student_id)) || { parents: [] }).parents, null).map((p) => ({ ad: clean(p && p.name), tel: p && p.phone, em: String((p && p.email) || '').trim().toLowerCase() }))
      : [{ ad: clean(a.veli_ad), tel: a.veli_tel, em: String(a.veli_eposta || '').trim().toLowerCase() }];
    let any = false;
    if (sm)
      for (const v of veliler) {
        const phone = sm.normPhone(v.tel);
        if (!phone) continue;
        jobs.push({ event: BURS_SONUC_EVENT, refId, once: true, role: 'veli', phone, text: vm.bursSmsMetni(kurumAd, url) });
        any = true;
      }
    if (wantMail)
      for (const v of veliler) {
        if (!isEmail(v.em)) continue;
        const ad = clean(a.ad_soyad) || 'Aday';
        const { html, text } = layout({
          heading: 'Bursluluk sınavı sonucu',
          greeting: `Sayın ${v.ad || 'Veli'},`,
          intro: `${ad} adlı adayın ${clean(h.sinav)} sonucu hazırlandı. Puan, sıra ve burs sonucu aşağıdaki bağlantıdadır.`,
          rows: [['Aday no', clean(a.aday_no)], ['Sınıf', `${a.duzey}. sınıf`]],
          buttonLabel: 'Sonucu gör',
          url,
          footer: 'Bu e-posta, bursluluk sınavı başvurusunda verdiğiniz ya da kurumda kayıtlı veli adresinize gönderilmiştir. Bağlantı 90 gün açıktır; lütfen paylaşmayın.',
        });
        mailItems.push({ event: BURS_SONUC_EVENT, refId, refTitle: clean(h.sinav).slice(0, 200), to: v.em, toName: `${v.ad || 'Veli'} (${ad} velisi)`.slice(0, 120), role: 'veli', noVeliCopy: true, subject: `[Veli] Bursluluk sınavı sonucu: ${ad}`.slice(0, 250), html, text });
        any = true;
      }
    if (!any) out.noContact++;
  }
  let smsIs = null;
  if (wantSms) {
    if (!sm) out.sms = { available: false, error: 'SMS dosyası (api/_sms.js) sunucuda bulunamadı.' };
    else if (!sm.smsConfigured()) out.sms = { available: false, error: 'SMS sağlayıcı bilgileri Vercel ayarlarında eksik.' };
    else
      smsIs = sm
        .dispatchSms(rest, jobs)
        .then((r) => {
          out.sms = { available: true, live: sm.smsEnv().live, recipients: jobs.length, sent: r.sent, dry: r.dry, failed: r.failed, skipped: r.skipped, limited: r.limited, errors: (r.errors || []).slice(0, 3) };
        })
        .catch((err) => {
          out.sms = { available: true, live: false, recipients: jobs.length, sent: 0, dry: 0, failed: jobs.length, skipped: 0, limited: 0, errors: [String((err && err.message) || err).slice(0, 200)] };
        });
  }
  try {
    if (mailItems.length) out.mail = await deliver(sender, caller, mailItems, deadline);
  } finally {
    if (smsIs) await smsIs;
  }
  return { ...out, ...out.mail, ok: true };
}
/** Aşama 758: velinin bursluluk sonuç sayfası (/api/mail?burs=<kod>; giriş gerektirmez) */
async function bursSonucAc(res, token) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const vm = await veliMod();
  if (!vm || !vm.bursSonucSayfasi) return res.status(503).send('Sayfa şu an açılamıyor.');
  if (!env().service || !vm.isTokenShape(token)) return res.status(410).send(vm.bilgiSayfasi('', vm.GECERSIZ_YAZI));
  let v;
  try {
    v = await rest('rpc/burs_sonuc_oku', { token: 'service', method: 'POST', body: { p_ozet: vm.hashToken(token) } });
  } catch (err) {
    console.error('[burs] sonuç okunamadı', err && err.message);
    return res.status(503).send(vm.bilgiSayfasi('', 'Sayfa şu an hazırlanamadı. Lütfen biraz sonra yeniden deneyin.'));
  }
  if (!v || !v.kurum_id) return res.status(410).send(vm.bilgiSayfasi('', vm.GECERSIZ_YAZI));
  if (await dondurma.kurumDondurulmus(okuServis, v.kurum_id)) return res.status(410).send(vm.bilgiSayfasi('', dondurma.DONDURMA_SAYFA_YAZI));
  return res.status(200).send(vm.bursSonucSayfasi(v));
}

// ----------------------------------------------------------------------------- Aşama 142: giriş bilgisi SMS / e-posta
// Öğrenciye ve/veya velilerine öğrenci no + ilk şifre gönderilir. Şifre: istekte geldiyse o (giriş bilgileri penceresi),
// gelmediyse initial_credentials'taki henüz değiştirilmemiş ilk şifre. Şifre hiçbir kayda yazılmaz
// (sms_log metni, mail_log gövdeyi saklamaz). Gövde 144'te öğretmen (type: 'teacher') için de kullanılacak.
const CRED_MAX_TARGETS = 10; // istemci 10'arlı parçalarla gönderir (60 sn sınırı)
const CRED_EVENT = 'giris-bilgisi';
const CRED_PW_RE = /^[A-Za-z0-9._-]{6,40}$/;
const credShortName = (v) => {
  const s = clean(v);
  return s.length > 32 ? `${s.slice(0, 31).trim()}…` : s;
};
function credentialSmsText(role, st, password, host) {
  const no = clean(st.student_number);
  if (role === 'veli') return `Değerli velimiz, ${credShortName(st.name)} için ${host} giriş bilgileri: Öğrenci No: ${no} Şifre: ${password}`;
  return `Sevgili öğrencimiz, ${host} giriş bilgilerin: Öğrenci No: ${no} Şifre: ${password} İlk girişte şifreni değiştirmen istenecek.`;
}
function credentialMail(role, st, password, url, kurumName, parentName) {
  const isVeli = role === 'veli';
  const who = isVeli ? clean(parentName) || 'Veli' : clean(st.name);
  return {
    subject: isVeli ? `[Veli] ${clean(st.name)} giriş bilgileri` : 'Giriş bilgileriniz',
    ...layout({
      heading: isVeli ? 'Öğrencinizin giriş bilgileri' : 'Giriş bilgileriniz',
      greeting: isVeli ? `Sayın ${who},` : `Merhaba ${who},`,
      intro: isVeli
        ? `${clean(st.name)} için biliredu giriş bilgileri aşağıdadır.`
        : 'biliredu giriş bilgilerin aşağıdadır.',
      rows: [
        ['Kurum', kurumName],
        ...(isVeli ? [['Öğrenci', clean(st.name)]] : []),
        ['Giriş adresi', url],
        ['Giriş', 'Giriş ekranında "Öğrenci Portalı" sekmesini seçin'],
        ['Öğrenci No', clean(st.student_number)],
        ['Şifre', password],
      ],
      buttonLabel: 'Sisteme giriş yap',
      url,
      footer: 'İlk girişte yeni bir şifre belirlemeniz istenecektir. Bu e-postayı kimseyle paylaşmayın.',
    }),
  };
}
async function credentialEditorOk(caller) {
  if (caller.isAdmin || caller.isKurumAdmin) return true;
  if (!caller.kurumId) return false; // kurumsuz eski kurulum: yalnız yönetici
  try {
    return (await rest('rpc/kurum_student_editor', { token: caller.token, method: 'POST', body: {} })) === true;
  } catch (err) {
    if (!rpcMissing(err)) throw err;
    return (await rest('rpc/has_any_role', { token: caller.token, method: 'POST', body: { p_roles: ['rehberlik', 'olcme_degerlendirme'] } }).catch(() => false)) === true;
  }
}
// Aşama 149: çağıranın kurumuna açılan ve giriş bilgisi izni (kurumlar.grant_cred) açık sınıflar (service ile okunur)
async function credGrantedClasses(caller, rows) {
  const out = new Set();
  if (caller.isAdmin || !caller.kurumId) return out;
  const classIds = [...new Set((rows || []).filter((r) => r.class_id && String(r.kurum_id || '') !== caller.kurumId).map((r) => String(r.class_id)))];
  if (!classIds.length) return out;
  try {
    const k = await rest(`kurumlar?select=grant_cred&id=eq.${encodeURIComponent(caller.kurumId)}`, { token: 'service' });
    if (!(k && k[0] && k[0].grant_cred === true)) return out;
    const g = await rest(`kurum_class_grants?select=class_id&kurum_id=eq.${encodeURIComponent(caller.kurumId)}&class_id=in.${inList(classIds)}`, { token: 'service' });
    for (const r of g || []) out.add(String(r.class_id));
  } catch (err) {
    // 149 SQL'i çalıştırılmadıysa (grant_cred yok) eski davranış: yalnız kendi kurumu
    console.error('[giris-bilgisi] açılan sınıf izni okunamadı', err && err.message);
  }
  return out;
}
async function actionCredentialsSend(caller, body, req, deadline) {
  const sendId = String(body.sendId || '');
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(sendId)) throw new HttpError(400, 'Gönderim kimliği eksik. Sayfayı yenileyip tekrar deneyin.');
  const raw = Array.isArray(body.targets) ? body.targets : [];
  if (!raw.length) throw new HttpError(400, 'Öğrenci seçilmedi.');
  if (raw.length > CRED_MAX_TARGETS) throw new HttpError(400, `Bir istekte en çok ${CRED_MAX_TARGETS} kişi gönderilebilir.`);
  const targets = [];
  const seenIds = new Set();
  // Aşama 144: öğretmen hedefleri ayrı dalda (bir istekte öğrenci ve öğretmen karışmaz)
  const types = new Set(raw.map((t) => (t && t.type === 'teacher' ? 'teacher' : 'student')));
  if (types.size > 1) throw new HttpError(400, 'Öğrenci ve öğretmen aynı gönderimde birleştirilemez.');
  if (types.has('teacher')) return actionTeacherCredentialsSend(caller, body, raw, sendId, req, deadline);
  for (const t of raw) {
    const type = t && t.type === 'teacher' ? 'teacher' : t && t.type === 'student' ? 'student' : '';
    const id = String((t && t.id) || '');
    if (!type || !id || id.length > 120 || id.startsWith('__')) throw new HttpError(400, 'Geçersiz kişi.');
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    let password = '';
    if (t.password !== undefined && t.password !== null && t.password !== '') {
      password = String(t.password).trim();
      if (!CRED_PW_RE.test(password)) throw new HttpError(400, 'Şifre biçimi geçersiz.');
    }
    targets.push({ id, password });
  }
  const ch = body.channels && typeof body.channels === 'object' ? body.channels : {};
  const wantSms = ch.sms === true;
  const wantMail = ch.email === true;
  if (!wantSms && !wantMail) throw new HttpError(400, 'En az bir gönderim yolu seçin (SMS veya e-posta).');
  const au = body.audience && typeof body.audience === 'object' ? body.audience : {};
  const toStudent = au.ogrenci === true;
  const toVeli = au.veli === true;
  if (!toStudent && !toVeli) throw new HttpError(400, 'Alıcı seçin (öğrenci ve/veya veli).');
  const pFilter = toVeli ? parentFilter(au) : null; // Aşama 134 ile aynı veli seçimi

  // Yetki: öğrenciye şifre verebilenler (genel yönetici; kurumda yönetici / Rehberlik / Ölçme / 143 "Öğrenci düzenleme" izni)
  if (!(await credentialEditorOk(caller))) throw new HttpError(403, 'Giriş bilgisi göndermek için yetkiniz yok (öğrenci düzenleme izni gerekir).');

  // Öğrenciler çağıranın kendi oturumuyla okunur (RLS); kurum dışı öğrenci kabul edilmez.
  // Aşama 149: genel yönetici anahtarı açtıysa (kurumlar.grant_cred) kuruma AÇILAN sınıfların öğrencileri de kabul edilir.
  const ids = targets.map((t) => t.id);
  const rows = (await rest(`students?select=id,name,student_number,kurum_id,class_id,status,auth_user_id&id=in.${inList(ids)}`, { token: caller.token })) || [];
  const grantOk = await credGrantedClasses(caller, rows);
  const byId = new Map();
  for (const r of rows) {
    if (r.status && r.status !== 'active') continue;
    const own = !!caller.kurumId && String(r.kurum_id || '') === caller.kurumId;
    if (!caller.isAdmin && !own && !(r.class_id && grantOk.has(String(r.class_id)))) continue;
    byId.set(String(r.id), r);
  }
  const notAllowed = ids.filter((id) => !byId.has(id)).length;

  // Kayıtlı ilk şifreler (yalnız istekte şifresi olmayanlar için; kullanıcı değiştirdiyse kullanılmaz)
  const need = targets.filter((t) => !t.password && byId.has(t.id)).map((t) => t.id);
  let stored = new Map();
  if (need.length) {
    try {
      stored = await kayitliIlkSifreler('student', need); // Aşama 345
    } catch (err) {
      console.error('[giris-bilgisi] ilk şifreler okunamadı', err && err.message);
    }
  }

  const noPassword = [];
  const noAccount = [];
  const ready = [];
  for (const t of targets) {
    const st = byId.get(t.id);
    if (!st) continue;
    if (!clean(st.student_number)) {
      noAccount.push(t.id);
      continue;
    }
    const pw = t.password || stored.get(t.id) || '';
    if (!pw) {
      // hesabı yoksa da şifresi yoktur; istemci "yeni ilk şifre ver" ile hesap açıp şifre verebilir
      noPassword.push(t.id);
      continue;
    }
    ready.push({ st, password: pw });
  }

  const empty = { sent: 0, dry: 0, failed: 0, skipped: 0, limited: 0, errors: [] };
  const result = {
    ok: true,
    students: ready.length,
    notAllowed,
    noAccount,
    noPassword,
    noPhone: 0,
    noEmail: 0,
    noVeliMatch: 0,
    sms: wantSms ? { available: true, live: false, recipients: 0, ...empty } : null,
    mail: wantMail ? { recipients: 0, sent: 0, failed: 0, skipped: 0, remaining: 0, notConfigured: false, errors: [] } : null,
  };
  if (!ready.length) return result;

  // öğrenci e-postası + telefonu + veliler (student_contacts; 85 öncesi eski sütunlar) tek okumada
  const contacts = await studentContactsMap(ready.map((r) => r.st.id));
  const url = appUrl(req);
  const host = hostOf(url).replace(/^www\./, '') || 'biliredu.com';
  const sm = wantSms ? await smsMod() : null;
  if (wantSms && !sm) result.sms = { ...result.sms, available: false, errors: ['SMS dosyası (api/_sms.js) sunucuda bulunamadı.'] };
  else if (wantSms && !sm.smsConfigured()) result.sms = { ...result.sms, available: false, errors: ['SMS sağlayıcı bilgileri Vercel ayarlarında eksik.'] };
  const smsOn = !!(wantSms && sm && sm.smsConfigured());

  const jobs = [];
  const mails = [];
  for (const { st, password } of ready) {
    const c = contacts.get(String(st.id)) || { email: '', phone: '', parents: [] };
    const parents = toVeli ? pickParents(c.parents, pFilter) : [];
    if (toVeli && pFilter && !parents.length) result.noVeliMatch += 1;
    const refId = `${sendId}:${st.id}`.slice(0, 200);
    let anySms = false;
    let anyMail = false;
    if (smsOn) {
      const seen = new Set();
      const add = (role, phone) => {
        const p = sm.normPhone(phone);
        if (!p || seen.has(p)) return;
        seen.add(p);
        anySms = true;
        jobs.push({ event: CRED_EVENT, refId, once: true, role, phone: p, text: credentialSmsText(role, st, password, host) });
      };
      if (toStudent) add('ogrenci', c.phone);
      for (const p of parents) add('veli', p && p.phone);
    }
    if (wantMail) {
      const seen = new Set();
      const realMail = (em) => isEmail(em) && !/@(okul\.internal\.net|school\.internal|student\.school\.internal)$/i.test(em);
      const add = (role, email, name) => {
        const em = String(email || '').trim().toLowerCase();
        if (!realMail(em) || seen.has(em)) return;
        seen.add(em);
        anyMail = true;
        mails.push({ role, em, name, st, password });
      };
      if (toStudent) add('ogrenci', c.email || '', st.name);
      for (const p of parents) add('veli', p && p.email, p && p.name);
    }
    if (wantSms && !anySms) result.noPhone += 1;
    if (wantMail && !anyMail) result.noEmail += 1;
  }

  if (smsOn && jobs.length) {
    const r = await sm.dispatchSms(rest, jobs);
    if (r.errors.length) console.error('[sms] giris-bilgisi', r.errors.join(' | '));
    result.sms = {
      available: true,
      live: sm.smsEnv().live,
      recipients: jobs.length,
      sent: r.sent,
      dry: r.dry,
      failed: r.failed,
      skipped: r.skipped,
      limited: r.limited,
      errors: (r.errors || []).slice(0, 3),
    };
  }

  if (wantMail && mails.length) {
    let kurumName = '';
    const kid = String((ready[0] && ready[0].st.kurum_id) || caller.kurumId || '');
    if (kid) {
      try {
        const k = await rest(`kurumlar?select=name&id=eq.${encodeURIComponent(kid)}`, { token: 'service' });
        kurumName = clean(k && k[0] && k[0].name);
      } catch {}
    }
    const items = mails.map((m) => ({
      event: CRED_EVENT,
      refId: `${sendId}:${m.st.id}`.slice(0, 200),
      refTitle: `${clean(m.st.name)} – giriş bilgisi`.slice(0, 200),
      to: m.em,
      toName: (m.role === 'veli' ? `${clean(m.name) || 'Veli'} (${clean(m.st.name)} velisi)` : clean(m.st.name)).slice(0, 120),
      role: m.role,
      noVeliCopy: true,
      ...credentialMail(m.role, m.st, m.password, url, kurumName, m.name),
    }));
    const sender = await resolveSender(caller);
    const s = await deliver(sender, caller, items, deadline);
    result.mail = {
      recipients: items.length,
      sent: s.sent,
      failed: s.failed,
      skipped: s.skipped,
      remaining: s.remaining,
      notConfigured: !!s.notConfigured,
      errors: (s.errors || []).slice(0, 3),
    };
  }
  return result;
}

// ----------------------------------------------------------------------------- Aşama 144: öğretmen giriş bilgisi SMS / e-posta
// Öğretmene kullanıcı adı + ilk şifre. Şifre istekte gelir (Excel ile ekleme sonuç penceresi / listede yeni ilk şifre);
// gelmezse initial_credentials'taki henüz değiştirilmemiş ilk şifre. Telefon korumalı teacher_contacts'tan (sql/144),
// e-posta teachers.email. Yalnız genel yönetici ve kendi kurumunun yöneticisi gönderir. Şifre hiçbir kayda yazılmaz.
function teacherCredentialSmsText(t, password, host) {
  return `Sayın ${credShortName(t.name)}, ${host} öğretmen giriş bilgileriniz: Kullanıcı adı: ${clean(t.username)} Şifre: ${password}`;
}
async function actionTeacherCredentialsSend(caller, body, raw, sendId, req, deadline) {
  if (!caller.isAdmin && !caller.isKurumAdmin) throw new HttpError(403, 'Öğretmen giriş bilgisini yalnızca kurum yöneticisi gönderebilir.');
  const targets = [];
  const seen = new Set();
  for (const t of raw) {
    const id = String((t && t.id) || '');
    if (!id || id.length > 120 || id.startsWith('__')) throw new HttpError(400, 'Geçersiz kişi.');
    if (seen.has(id)) continue;
    seen.add(id);
    let password = '';
    if (t.password !== undefined && t.password !== null && t.password !== '') {
      password = String(t.password).trim();
      if (!CRED_PW_RE.test(password)) throw new HttpError(400, 'Şifre biçimi geçersiz.');
    }
    targets.push({ id, password });
  }
  const ch = body.channels && typeof body.channels === 'object' ? body.channels : {};
  const wantSms = ch.sms === true;
  const wantMail = ch.email === true;
  if (!wantSms && !wantMail) throw new HttpError(400, 'En az bir gönderim yolu seçin (SMS veya e-posta).');

  const ids = targets.map((t) => t.id);
  const rows = (await rest(`teachers?select=id,name,username,email,kurum_id,status,is_admin,auth_user_id&id=in.${inList(ids)}`, { token: 'service' })) || [];
  const byId = new Map();
  for (const r of rows) {
    if (r.status === 'suspended' || r.status === 'rejected') continue;
    if (!caller.isAdmin && (r.is_admin || !caller.kurumId || String(r.kurum_id || '') !== caller.kurumId)) continue;
    if (r.auth_user_id && r.auth_user_id === caller.authId) continue; // kendine gönderim yok
    byId.set(String(r.id), r);
  }
  const notAllowed = ids.filter((id) => !byId.has(id)).length;

  const need = targets.filter((t) => !t.password && byId.has(t.id)).map((t) => t.id);
  let stored = new Map();
  if (need.length) {
    try {
      stored = await kayitliIlkSifreler('teacher', need); // Aşama 345
    } catch (err) {
      console.error('[giris-bilgisi] öğretmen ilk şifreleri okunamadı', err && err.message);
    }
  }
  const noPassword = [];
  const noAccount = [];
  const ready = [];
  for (const t of targets) {
    const row = byId.get(t.id);
    if (!row) continue;
    if (!clean(row.username)) {
      noAccount.push(t.id);
      continue;
    }
    const pw = t.password || stored.get(t.id) || '';
    if (!pw) {
      noPassword.push(t.id);
      continue;
    }
    ready.push({ t: row, password: pw });
  }
  const empty = { sent: 0, dry: 0, failed: 0, skipped: 0, limited: 0, errors: [] };
  const result = {
    ok: true,
    students: ready.length,
    notAllowed,
    noAccount,
    noPassword,
    noPhone: 0,
    noEmail: 0,
    noVeliMatch: 0,
    sms: wantSms ? { available: true, live: false, recipients: 0, ...empty } : null,
    mail: wantMail ? { recipients: 0, sent: 0, failed: 0, skipped: 0, remaining: 0, notConfigured: false, errors: [] } : null,
  };
  if (!ready.length) return result;

  // Telefonlar korumalı tablodan (SQL 144 kurulmamışsa boş: "telefon yok" sayılır)
  const phones = new Map();
  if (wantSms) {
    try {
      const pc = (await rest(`teacher_contacts?select=teacher_id,phone&teacher_id=in.${inList(ready.map((r) => r.t.id))}`, { token: 'service' })) || [];
      for (const r of pc) if (r.phone) phones.set(String(r.teacher_id), String(r.phone));
    } catch (err) {
      console.error('[giris-bilgisi] öğretmen telefonları okunamadı', err && err.message);
    }
  }
  const url = appUrl(req);
  const host = hostOf(url).replace(/^www\./, '') || 'biliredu.com';
  const sm = wantSms ? await smsMod() : null;
  if (wantSms && !sm) result.sms = { ...result.sms, available: false, errors: ['SMS dosyası (api/_sms.js) sunucuda bulunamadı.'] };
  else if (wantSms && !sm.smsConfigured()) result.sms = { ...result.sms, available: false, errors: ['SMS sağlayıcı bilgileri Vercel ayarlarında eksik.'] };
  const smsOn = !!(wantSms && sm && sm.smsConfigured());

  const jobs = [];
  const mails = [];
  for (const { t, password } of ready) {
    const refId = `${sendId}:${t.id}`.slice(0, 200);
    if (wantSms) {
      const p = smsOn ? sm.normPhone(phones.get(String(t.id))) : phones.get(String(t.id)) || '';
      if (!p) result.noPhone += 1;
      else if (smsOn) jobs.push({ event: CRED_EVENT, refId, once: true, role: 'ogretmen', phone: p, text: teacherCredentialSmsText(t, password, host) });
    }
    if (wantMail) {
      const em = String(t.email || '').trim().toLowerCase();
      if (!isEmail(em) || /@(okul\.internal\.net|school\.internal|teacher\.school\.internal)$/i.test(em)) result.noEmail += 1;
      else mails.push({ em, t, password });
    }
  }

  if (smsOn && jobs.length) {
    const r = await sm.dispatchSms(rest, jobs);
    if (r.errors.length) console.error('[sms] giris-bilgisi ogretmen', r.errors.join(' | '));
    result.sms = {
      available: true,
      live: sm.smsEnv().live,
      recipients: jobs.length,
      sent: r.sent,
      dry: r.dry,
      failed: r.failed,
      skipped: r.skipped,
      limited: r.limited,
      errors: (r.errors || []).slice(0, 3),
    };
  }

  if (wantMail && mails.length) {
    const items = mails.map((m) => ({
      event: CRED_EVENT,
      refId: `${sendId}:${m.t.id}`.slice(0, 200),
      refTitle: `${clean(m.t.name)} – giriş bilgisi`.slice(0, 200),
      to: m.em,
      toName: clean(m.t.name).slice(0, 120),
      role: 'ogretmen',
      noVeliCopy: true,
      subject: 'Öğretmen giriş bilgileriniz',
      ...layout({
        heading: 'Öğretmen giriş bilgileriniz',
        greeting: `Merhaba ${clean(m.t.name)},`,
        intro: 'biliredu öğretmen giriş bilgileriniz aşağıdadır.',
        rows: [
          ['Giriş adresi', url],
          ['Giriş', 'Giriş ekranında "Öğretmen" sekmesini seçin'],
          ['Kullanıcı adı', clean(m.t.username)],
          ['Şifre', m.password],
        ],
        buttonLabel: 'Sisteme giriş yap',
        url,
        footer: 'Giriş yaptıktan sonra profil menüsünden şifrenizi değiştirin. Bu e-postayı kimseyle paylaşmayın.',
      }),
    }));
    const sender = await resolveSender(caller);
    const s = await deliver(sender, caller, items, deadline);
    result.mail = {
      recipients: items.length,
      sent: s.sent,
      failed: s.failed,
      skipped: s.skipped,
      remaining: s.remaining,
      notConfigured: !!s.notConfigured,
      errors: (s.errors || []).slice(0, 3),
    };
  }
  return result;
}

// Aşama 545 (HIZ): SMS artık e-postayı bekletmez; gönderimi başlatılır, söz (promise) "sms" kutusuna konur ve
// deliver() dönmeden önce mutlaka beklenir (sunucu işlevi yanıt verince durdurulabildiği için yarım kalmaz).
async function applyMailPolicy(items, sms) {
  const pm = await policyMod();
  if (!pm) return items; // izin dosyası yoksa eski davranış: e-postalar olduğu gibi gider
  const { loadPolicy, allowed, MAIL_EVENT_CATEGORY } = pm;
  const policy = await loadPolicy(rest);
  // Aşama 73: SMS (yönetici izin verdiyse) — e-postadan bağımsız; hata olsa da e-posta devam eder
  const smsIs = sendPolicySms(items, policy).catch((err) => {
    console.error('[sms] gönderim hazırlanamadı', err && err.message);
  });
  if (sms) sms.is = smsIs;
  else await smsIs;
  const out = [];
  const veliFor = [];
  for (const it of items) {
    const cat = MAIL_EVENT_CATEGORY[it.event];
    const role = it.role === 'ogrenci' ? 'ogrenci' : it.role === 'veli' ? 'veli' : 'ogretmen';
    if (allowed(policy, cat, role, 'email')) out.push(it);
    if (cat && role === 'ogrenci' && it.studentId && !it.noVeliCopy && !ETUT_VELI_GECIKMELI.has(it.event) && allowed(policy, cat, 'veli', 'email')) veliFor.push(it); // Aşama 631: yeni etütte veli e-postası SMS'le birlikte (15 dk sonra)
  }
  if (veliFor.length) {
    const map = await studentParentsMap(veliFor.map((it) => it.studentId));
    for (const it of veliFor) {
      const st = map.get(String(it.studentId));
      if (!st) continue;
      const seen = new Set();
      for (const p of st.parents) {
        const em = String((p && p.email) || '').trim().toLowerCase();
        if (!isEmail(em) || seen.has(em) || em === String(it.to || '').trim().toLowerCase()) continue;
        seen.add(em);
        out.push(veliCopy(it, p, st.name || it.toName || ''));
      }
    }
  }
  return out;
}

// Aşama 478: verilen adreslerden öğretmen / etüt öğretmeni adresi olanlar (küçük harf). 478 SQL'i kurulu değilse boş küme (eski davranış).
let personelAdresVar = true;
async function personelAdresleri(adresler) {
  const out = new Set();
  const list = [...new Set((adresler || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean))];
  if (!personelAdresVar || !list.length) return out;
  try {
    for (let i = 0; i < list.length; i += 200) {
      const r = await rest('rpc/personel_adresleri', { token: 'service', method: 'POST', body: { p_adresler: list.slice(i, i + 200) } });
      for (const a of Array.isArray(r) ? r : []) out.add(String(a).toLowerCase());
    }
  } catch (err) {
    if (rpcMissing(err)) personelAdresVar = false; // SQL kurulu değil: bir daha denenmez
    else console.error('[mail] personel adresi denetimi yapılamadı', err && err.message); // hata: e-posta eskisi gibi gider
  }
  return out;
}
async function deliver(sender, senderMeta, items, deadline, opts = {}) {
  const sms = { is: null };
  try {
    return await gonder(sender, senderMeta, items, deadline, opts, sms);
  } finally {
    if (sms.is) await sms.is; // Aşama 545: e-postayla aynı anda giden SMS'in bitmesi beklenir
  }
}
async function gonder(sender, senderMeta, items, deadline, opts, sms) {
  const summary = {
    sent: 0,
    failed: 0,
    skipped: 0,
    noEmail: 0,
    noEmailNames: [],
    remaining: 0,
    errors: [],
    via: sender ? sender.via : null,
  };
  // Aşama 368: dondurulmuş kurumun e-postası (ve e-postayla giden SMS'i) gönderilmez; otomatik görevler de buradan geçer
  const gonderenKurum = (sender && (sender.brandKid || sender.kurumKid)) || (await kurumIdForSender(senderMeta || {}).catch(() => null)); // 371: kurumKid
  if (gonderenKurum && (await dondurma.kurumDondurulmus(okuServis, gonderenKurum))) {
    summary.skipped = items.length;
    return summary;
  }
  items = await applyMailPolicy(items, sms);
  let valid = [];
  for (const it of items) {
    if (!isEmail(it.to)) {
      summary.noEmail++;
      if (summary.noEmailNames.length < 40) summary.noEmailNames.push(it.toName);
    } else valid.push({ ...it, to: it.to.trim().toLowerCase() });
  }
  // Aşama 478: öğrenci rolüyle giden e-postanın adresi bir öğretmene / etüt öğretmenine aitse gönderilmez
  // (öğrencinin e-postasına yanlışlıkla personel adresi yazılmışsa o öğrencinin bütün postaları o kişiye giderdi). Veli adresleri dışında.
  {
    const personel = await personelAdresleri(valid.filter((it) => it.role === 'ogrenci').map((it) => it.to));
    if (personel.size) {
      const kalan = [];
      for (const it of valid) {
        if (it.role === 'ogrenci' && personel.has(it.to)) {
          summary.skipped++;
          console.error('[mail] öğrenci adresi bir personele ait, e-posta gönderilmedi:', it.event, it.toName);
        } else kalan.push(it);
      }
      valid = kalan;
    }
  }
  // Aşama 291: yarıda kesilmiş bir çağrıdan "gönderiliyor"da kalan kayıtlar o kişiye e-postayı sonsuza dek
  // kapatıyordu (yalnız zamanlanmış etütte temizlik vardı). Tek seferlik e-posta varsa önce onlar açılır.
  if (valid.some((it) => ONCE_EVENTS.has(it.event))) await releaseStaleClaims();
  // Daha önce gönderilmiş "tek seferlik" e-postaları baştan ele (bağlantı açmadan)
  const onceGroups = new Map();
  for (const it of valid)
    if (ONCE_EVENTS.has(it.event))
      onceGroups.set(`${it.event}|${it.refId}`, {
        event: it.event,
        refId: it.refId,
      });
  const already = new Set();
  // Aşama 153: aynı türdeki kayıtlar tek sorguda (eskiden kayıt başına bir sorgu)
  const refsByEvent = new Map();
  for (const g of onceGroups.values()) {
    if (!refsByEvent.has(g.event)) refsByEvent.set(g.event, []);
    refsByEvent.get(g.event).push(g.refId);
  }
  for (const [ev, refs] of refsByEvent) {
    const ids = refs.map((x) => String(x)); // kimliksiz kayıt eskisi gibi "null" metniyle aranır
    for (let i = 0; i < ids.length; i += 50) {
      const rows = await rest(
        `mail_log?select=ref_id,recipient&status=in.(sent,sending)&event=eq.${encodeURIComponent(ev)}&ref_id=in.${inList(ids.slice(i, i + 50))}`,
        { token: 'service' },
      );
      for (const r of rows || []) already.add(`${ev}|${r.ref_id}|${r.recipient}`);
    }
  }
  // Tekrarlanabilen (değişti/iptal) e-postalarda günlük sınır
  const since = new Date(Date.now() - 86400000).toISOString();
  // Aşama 332 (HIZ): son 24 saatte gönderilenler tür başına TOPLU okunur (eskiden alıcı başına bir sorgu, sırayla:
  // 300 alıcılı duyuruda 300 istek). Sonuç sınıra dayanırsa (1000 satır) o kayıtlar eskisi gibi tek tek sorulur.
  const tekrarSay = new Map();
  const tekTek = new Set();
  {
    const refsByEv = new Map();
    for (const it of valid) {
      if (ONCE_EVENTS.has(it.event) || !it.refId) continue;
      if (!refsByEv.has(it.event)) refsByEv.set(it.event, new Set());
      refsByEv.get(it.event).add(String(it.refId));
    }
    const isler = [];
    for (const [ev, refSet] of refsByEv) {
      const ids = [...refSet];
      for (let i = 0; i < ids.length; i += 50) {
        const parca = ids.slice(i, i + 50);
        isler.push(
          rest(
            `mail_log?select=ref_id,recipient&status=eq.sent&event=eq.${encodeURIComponent(ev)}&ref_id=in.${inList(parca)}&created_at=gte.${encodeURIComponent(since)}&limit=1000`,
            { token: 'service' },
          ).then((rows) => {
            if ((rows || []).length >= 1000) return parca.forEach((r) => tekTek.add(`${ev}|${r}`));
            for (const r of rows || []) {
              const k = `${ev}|${r.ref_id}|${r.recipient}`;
              tekrarSay.set(k, (tekrarSay.get(k) || 0) + 1);
            }
          }),
        );
      }
    }
    await Promise.all(isler);
  }
  const queue = [];
  const seen = new Set();
  for (const it of valid) {
    const k = `${it.event}|${it.refId}|${it.to}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (ONCE_EVENTS.has(it.event)) {
      if (already.has(k)) {
        summary.skipped++;
        continue;
      }
    } else if (it.refId && !tekTek.has(`${it.event}|${it.refId}`)) {
      if ((tekrarSay.get(k) || 0) >= (it.repeatLimit || REPEAT_LIMIT_PER_DAY)) {
        summary.skipped++;
        summary.rateLimited = true;
        continue;
      }
    } else if (it.refId) {
      const prev = await rest(
        `mail_log?select=id&status=eq.sent&event=eq.${encodeURIComponent(it.event)}&ref_id=eq.${encodeURIComponent(it.refId)}&recipient=eq.${encodeURIComponent(it.to)}&created_at=gte.${encodeURIComponent(since)}&limit=${it.repeatLimit || REPEAT_LIMIT_PER_DAY}`,
        { token: 'service' },
      );
      if ((prev || []).length >= (it.repeatLimit || REPEAT_LIMIT_PER_DAY)) {
        summary.skipped++;
        summary.rateLimited = true;
        continue;
      }
    }
    queue.push(it);
  }
  if (queue.length === 0) return summary;
  // Aşama 392: öğretmen e-postaları her gönderimde önce gider (süre ya da saatlik/günlük sınır dolarsa öğretmen beklemesin);
  // sıralama kararlı: öğrenci ve velilerin kendi sırası değişmez
  queue.sort((x, y) => (x.role === 'ogretmen' ? 0 : 1) - (y.role === 'ogretmen' ? 0 : 1));
  if (!sender) {
    summary.notConfigured = true;
    summary.remaining = queue.length;
    return summary;
  }
  // Öğretmen başına saatlik sınır (hesabın Gmail tarafından kapatılmasını önler)
  if (senderMeta.authId) {
    const hourAgo = new Date(Date.now() - 3600000).toISOString();
    const recent = await rest(
      `mail_log?select=id&sender_auth_id=eq.${senderMeta.authId}&created_at=gte.${encodeURIComponent(hourAgo)}&limit=${HOURLY_LIMIT_PER_SENDER}`,
      { token: 'service' },
    );
    if ((recent || []).length + queue.length > HOURLY_LIMIT_PER_SENDER) {
      // Aşama 153: zamanlanmış etütte sınıra kadar olanlar gider, kalanı sonraki turda (önce başlayan etüt önde)
      const room = HOURLY_LIMIT_PER_SENDER - (recent || []).length;
      if (!opts.partialHourly || room <= 0) {
        summary.failed = queue.length;
        summary.errors.push(`Saatlik e-posta sınırına ulaşıldı (${HOURLY_LIMIT_PER_SENDER}). Bir saat sonra tekrar deneyin.`);
        return summary;
      }
      summary.remaining += queue.length - room;
      summary.errors.push(`Saatlik e-posta sınırı (${HOURLY_LIMIT_PER_SENDER}): ${queue.length - room} e-posta sonraki tura kaldı.`);
      queue.length = room;
    }
  }

  // Aşama 291: HESAP başına günlük sınır (kurumun ortak hesabını bütün öğretmenler birlikte kullanır)
  {
    const limit = dailyLimitFor(sender.user);
    const used = await accountSentSince(sender.user, new Date(Date.now() - 86400000).toISOString());
    if (used !== null && used + queue.length > limit) {
      const room = Math.max(0, limit - used);
      const hesap = sender.via === 'kurum' ? 'Kurum e-posta hesabının' : 'E-posta hesabının';
      if (!opts.partialHourly || room <= 0) {
        summary.failed = queue.length;
        summary.rateLimited = true;
        summary.errors.push(`${hesap} günlük sınırına ulaşıldı (${limit}). Google hesabı kapatmasın diye gönderim durduruldu; yarın yeniden deneyin.`);
        return summary;
      }
      summary.remaining += queue.length - room;
      summary.errors.push(`${hesap} günlük sınırı (${limit}): ${queue.length - room} e-posta sonraki tura kaldı.`);
      queue.length = room;
    }
  }

  // Aşama 82-83: kurum öğretmenlerinin e-postalarında başlıktaki okul adı yerine kurumun adı ve logosu görünür
  // Aşama 156: logo e-postaya gömülü dosya (cid, "logo.png" eki) olarak değil, sitenin https adresinden gelir.
  // Böylece Gmail / telefon uygulamaları e-postanın altında "logo.png" eki göstermez; e-posta da küçülür.
  if (sender.brandName || sender.brandLogo) {
    const logoSrc = kurumLogoUrl(sender.brandKid, sender.brandLogo);
    const from = `letter-spacing:.3px">${esc(env().schoolName)}</td>`;
    const img = logoSrc
      ? `<img src="${esc(logoSrc)}" alt="" width="28" height="28" style="display:inline-block;vertical-align:middle;width:28px;height:28px;border:0;border-radius:6px;background:#ffffff;padding:2px;margin-right:10px;object-fit:contain">`
      : '';
    const to = `letter-spacing:.3px">${img}<span style="vertical-align:middle">${esc(sender.brandName || env().schoolName)}</span></td>`;
    // Aşama 601: kurumun e-posta renkleri seçildiyse mor şerit yerine bu renkler (kurum adı ve logo aynen)
    let serit = null;
    try {
      const b = sender.brandKid ? await kurumBrandFor(sender.brandKid) : null;
      serit = b && b.renk ? seritStili(b.renk) : null;
    } catch {}
    for (const it of queue) {
      if (typeof it.html !== 'string' || !it.html.includes(from)) continue;
      it.html = it.html.replace(from, to);
      if (serit) it.html = it.html.replace(SERIT_TD, serit);
    }
  }

  // Aşama 545 (HIZ): e-postalar aynı hesaba açılan birkaç bağlantıdan (SMTP_PARALEL) aynı anda gider. Her bağlantı
  // sıradaki e-postayı ortak kuyruktan alır. Güvenlik aynen: tek seferlik e-postada "gönderiliyor" kaydı (claimMail) her
  // e-postadan ÖNCE alınır (veritabanındaki benzersizlik aynı kişiye ikinci kez gitmeyi engeller); saatlik ve günlük
  // sınır yukarıda kuyruk kısaltılarak uygulandı; her e-postanın Message-ID'si kayda yazılır (511 geri dönüş eşlemesi).
  let ilk;
  try {
    ilk = await openSmtp(sender);
  } catch (err) {
    summary.failed = queue.length;
    summary.errors.push(err.message);
    summary.authError = !!err.auth;
    return summary;
  }
  // Aşama 332 (HIZ): gönderim kaydı bir sonraki e-posta gönderilirken yazılır (her e-postada bir veritabanı turu beklenmez);
  // bütün kayıtlar bağlantılar kapanmadan önce beklenir.
  const kayitlar = [];
  let sira = 0;
  const birE = async (client, it) => {
    it.messageId = yeniMesajKimligi(sender.user); // Aşama 511: kayıtla aynı kimlik e-postaya yazılır
    // Tek seferlik e-postada önce "gönderiliyor" kaydı alınır: aynı anda iki çağrı aynı kişiye iki kez gönderemez
    let claimId = null;
    if (ONCE_EVENTS.has(it.event)) {
      claimId = await claimMail(senderMeta, sender, it);
      if (claimId === 'taken') {
        summary.skipped++;
        return 'ok';
      }
    }
    let status = 'sent';
    let error = null;
    try {
      const msg = buildMessage({
        fromName: sender.fromName,
        fromAddr: sender.user,
        toName: it.toName,
        toAddr: it.to,
        replyTo: sender.replyTo,
        subject: it.subject,
        text: it.text,
        html: it.html,
        attachments: it.attachments,
        inline: it.inline,
        messageId: it.messageId,
      });
      await client.sendRaw(sender.user, it.to, msg);
      summary.sent++;
    } catch (err) {
      status = 'failed';
      error = String(err.message || err).slice(0, 300);
      summary.failed++;
      if (summary.errors.length < 5) summary.errors.push(`${it.toName || it.to}: ${error}`);
    }
    kayitlar.push(claimId ? finishClaim(claimId, status, error) : logMail(senderMeta, sender, it, status, error));
    return status === 'failed' && client.closedError ? 'koptu' : 'ok';
  };
  const isci = async (baslangic) => {
    let client = baslangic;
    try {
      while (sira < queue.length && Date.now() <= deadline) {
        const it = queue[sira++];
        if ((await birE(client, it)) !== 'koptu') continue;
        // bağlantı koptu: yeniden bağlanmayı bir kez dene; olmazsa bu bağlantı durur, kalanları diğerleri gönderir
        try {
          client = await openSmtp(sender);
        } catch {
          client = null;
          return;
        }
      }
    } finally {
      if (client) await client.quit();
    }
  };
  try {
    const ekSay = Math.min(SMTP_PARALEL, Math.ceil(queue.length / SMTP_ISCI_BASI)) - 1;
    const isciler = [isci(ilk)];
    // Ek bağlantılar ilk bağlantı gönderirken açılır; açılamayan (ör. Gmail "çok fazla bağlantı") sessizce atlanır
    for (let n = 0; n < ekSay; n++)
      isciler.push(
        openSmtp(sender).then(
          (c) => isci(c),
          (err) => console.error('[mail] ek bağlantı açılamadı:', err && err.message),
        ),
      );
    await Promise.all(isciler);
  } finally {
    await Promise.all(kayitlar);
  }
  // süre doldu ya da bağlantılar koptu: gönderilemeyenler sonraki çağrıya kalır
  if (sira < queue.length) summary.remaining += queue.length - sira;
  return summary;
}

function logBody(senderMeta, sender, it, status, error) {
  return {
    sender_auth_id: senderMeta.authId || null,
    sender_name: senderMeta.name || null,
    via: sender ? sender.via : null,
    sender_addr: sender && sender.user ? String(sender.user).trim().toLowerCase() : null, // Aşama 291
    event: it.event,
    ref_id: it.refId || null,
    ref_title: (it.refTitle || '').slice(0, 200),
    recipient: it.to,
    recipient_name: it.toName || null,
    recipient_role: it.role || null,
    subject: (it.subject || '').slice(0, 250),
    status,
    error,
    message_id: it.messageId || null, // Aşama 511
  };
}
// Aşama 291: hesaptan son 24 saatte çıkan e-posta sayısı. SQL 291 kurulu değilse null döner (sınır uygulanmaz,
// eski davranış); bir kez denenir, sonraki çağrılar veritabanını yormaz.
let hesapSayaciVar = true;
async function accountSentSince(addr, since) {
  if (!hesapSayaciVar || !addr) return null;
  try {
    const n = await rest('rpc/mail_hesap_sayisi', { token: 'service', method: 'POST', body: { p_addr: String(addr).trim().toLowerCase(), p_since: since } });
    return typeof n === 'number' ? n : null;
  } catch (err) {
    if (err.status === 404 || err.code === 'PGRST202') hesapSayaciVar = false;
    else console.error('[mail] hesap sayacı okunamadı:', err.message);
    return null;
  }
}
// Aşama 291: 15 dakikadan eski "gönderiliyor" kaydı yarıda kalmış sayılır ve "başarısız" yapılır; aynı e-posta
// yeniden gönderilebilir. (Bir çağrı en çok ~1 dakika sürer; 15 dakika, süren bir gönderimi asla kesmez.)
async function releaseStaleClaims() {
  try {
    const before = new Date(Date.now() - STALE_SENDING_MIN * 60000).toISOString();
    await rest(`mail_log?status=eq.sending&created_at=lt.${encodeURIComponent(before)}`, {
      token: 'service',
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { status: 'failed', error: 'Gönderim yarıda kaldı; yeniden denenebilir' },
    });
  } catch (err) {
    console.error('[mail] takılı kayıtlar açılamadı:', err && err.message);
  }
}
// Aşama 291: kayıt yazımı. SQL 291 henüz çalıştırılmadıysa (sender_addr sütunu yok) kayıt o alan olmadan yazılır;
// böylece kurulum sırası karışsa bile "tek seferlik" denetimi ve gönderim kaydı bozulmaz.
// Aşama 511: aynı kural message_id için (SQL 511 kurulmadıysa kayıt o alan olmadan yazılır).
const SECMELI_SUTUNLAR = ['sender_addr', 'message_id'];
const eksikSutun = new Set();
async function insertLog(body, prefer) {
  const yaz = (b) => rest('mail_log', { token: 'service', method: 'POST', prefer, body: b });
  for (let deneme = 0; deneme <= SECMELI_SUTUNLAR.length; deneme++) {
    const b = { ...body };
    for (const k of eksikSutun) delete b[k];
    try {
      return await yaz(b);
    } catch (err) {
      const msg = String(err.message || '');
      const sutun = SECMELI_SUTUNLAR.find((k) => !eksikSutun.has(k) && msg.includes(k));
      if (!sutun) throw err; // sütun eksikliği değilse (ör. 409 tek seferlik çakışma) olduğu gibi
      eksikSutun.add(sutun);
    }
  }
  throw new Error('Gönderim kaydı yazılamadı');
}
async function claimMail(senderMeta, sender, it) {
  try {
    const rows = await insertLog(logBody(senderMeta, sender, it, 'sending', null), 'return=representation');
    return rows && rows[0] ? rows[0].id : null;
  } catch (err) {
    if (err.status === 409) return 'taken';
    console.error('[mail] kayıt alınamadı:', err.message);
    return null;
  }
}
async function finishClaim(id, status, error) {
  try {
    await rest(`mail_log?id=eq.${Number(id)}`, {
      token: 'service',
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { status, error },
    });
  } catch (err) {
    console.error('[mail] kayıt güncellenemedi:', err.message);
  }
}
async function logMail(senderMeta, sender, it, status, error) {
  try {
    await insertLog(logBody(senderMeta, sender, it, status, error), 'return=minimal');
  } catch (err) {
    if (err.status !== 409) console.error('[mail] kayıt yazılamadı:', err.message);
  }
}

// ----------------------------------------------------------------------------- Aşama 511: geri dönen (iletilemeyen) e-posta
// Zamanlayıcı (10 dk) her turda sırası gelen en çok 3 gönderen hesabın Gmail kutusunu okur (son 5 günde e-posta
// göndermiş, 15 dakikadır okunmamış hesaplar). Geri dönen ileti gönderim kaydıyla eşlenir (mail_log.geri_donus_*),
// gönderen kişiye ve kurum yöneticilerine telefon bildirimi gider (Bildirim izinleri › Ulaşmayan e-posta).
// Kutudaki iletilere dokunulmaz (okundu yapılmaz, silinmez). SQL 511 kurulu değilse sessizce atlanır.
const GERI_DONUS_ADI = {
  kutu_dolu: 'Posta kutusu dolu',
  adres_yok: 'Adres bulunamadı',
  alan_yok: 'Alan adı bulunamadı',
  hesap_kapali: 'Alıcının hesabı kapalı',
  reddedildi: 'Alıcının sunucusu reddetti',
  diger: 'Alıcıya ulaşmadı',
};
const GERI_DONUS_ARALIK_DK = 15;
const GERI_DONUS_HESAP_ADET = 3;
const GERI_DONUS_ILETI_ADET = 20; // bir hesapta bir turda en çok bu kadar geri dönüş iletisi okunur (kalanı sonraki tura)
let geriDonusKurulu = true;
let geriDonusModCache;
async function geriDonusMod() {
  if (geriDonusModCache === undefined) {
    try {
      geriDonusModCache = await import('./_geriDonus.js');
    } catch (err) {
      console.error('[mail] api/_geriDonus.js yüklenemedi:', err && err.message);
      geriDonusModCache = null;
    }
  }
  return geriDonusModCache;
}
async function geriDonusSifresi(hesap) {
  const e = env();
  const adr = encodeURIComponent(hesap);
  try {
    const k = await rest(`kurum_mail_accounts?select=secret&gmail=eq.${adr}&limit=1`, { token: 'service' });
    const p = k && k[0] ? decryptSecret(k[0].secret) : null;
    if (p) return p;
  } catch {}
  try {
    const t = await rest(`teacher_mail_accounts?select=secret&gmail=eq.${adr}&limit=1`, { token: 'service' });
    const p = t && t[0] ? decryptSecret(t[0].secret) : null;
    if (p) return p;
  } catch {}
  if (e.gmailUser && e.gmailPass && e.gmailUser.toLowerCase() === hesap) return e.gmailPass;
  return null;
}
async function geriDonusHesapOku(mod, hesap, pass, durum) {
  const e = env();
  const c = new mod.ImapOkuyucu({ host: e.imapHost, port: e.imapPort, insecure: e.smtpInsecure });
  try {
    await c.connect();
    await c.login(hesap, pass);
    const { uidvalidity, uidnext } = await c.inbox();
    const ust = uidnext ? uidnext - 1 : null;
    const ayni = !!(durum.uidvalidity && uidvalidity && Number(durum.uidvalidity) === uidvalidity && Number(durum.son_uid) > 0);
    const alt = ayni ? Number(durum.son_uid) : 0;
    let uids = [];
    if (ust === null || ust > alt) {
      uids = ayni
        ? await c.uidSearch(`UID ${alt + 1}:${ust === null ? '*' : ust} ${mod.GERI_DONUS_KIMDEN}`)
        : await c.uidSearch(`SINCE ${mod.imapTarih(new Date(Date.now() - 5 * 86400000))} ${mod.GERI_DONUS_KIMDEN}`);
    }
    uids = uids.filter((u) => u > alt && (ust === null || u <= ust)).sort((a, b) => a - b);
    const parca = uids.slice(0, GERI_DONUS_ILETI_ADET);
    const kayitlar = [];
    for (const f of await c.uidFetch(parca)) {
      const g = mod.geriDonusCoz(f.raw);
      if (!g) continue;
      for (const a of g.alicilar) kayitlar.push({ mid: g.mid, alici: a.alici, tur: a.tur, detay: a.detay, tarih: g.tarih });
    }
    // kalan ileti varsa son okunanda durulur; yoksa kutunun sonuna (bir sonraki tur yalnız yenilere bakar)
    const son = parca.length < uids.length ? parca[parca.length - 1] : ust !== null ? ust : parca.length ? parca[parca.length - 1] : alt;
    return { uidvalidity, son, kayitlar };
  } finally {
    await c.logout();
  }
}
async function geriDonusBildir(rows, deadline) {
  if (!rows.length) return 0;
  const kime = new Map(); // auth id → satırlar
  const ekle = (uid, r) => {
    if (!uid) return;
    if (!kime.has(uid)) kime.set(uid, new Map());
    kime.get(uid).set(r.id, r);
  };
  const yoneticiler = new Map();
  for (const r of rows) {
    ekle(r.sender_auth_id, r);
    const kid = r.kurum_id;
    if (!kid) continue;
    if (!yoneticiler.has(kid)) {
      let ids = [];
      try {
        const t = await rest(`teachers?select=auth_user_id,status&is_admin=eq.true&kurum_id=eq.${encodeURIComponent(kid)}`, { token: 'service' });
        ids = (t || []).filter((a) => a.auth_user_id && (!a.status || a.status === 'approved')).map((a) => a.auth_user_id);
      } catch {}
      yoneticiler.set(kid, ids);
    }
    for (const uid of yoneticiler.get(kid)) ekle(uid, r);
  }
  let sendToUsers;
  try {
    ({ sendToUsers } = await import('./push.js'));
  } catch (err) {
    console.error('[mail] geri dönüş bildirimi: push.js yüklenemedi', err && err.message);
    return 0;
  }
  let n = 0;
  for (const [uid, m] of Array.from(kime.entries()).slice(0, 40)) {
    if (deadline && Date.now() > deadline) break;
    const list = Array.from(m.values());
    const nedenler = Array.from(new Set(list.map((r) => GERI_DONUS_ADI[r.tur] || GERI_DONUS_ADI.diger)));
    const tek = list[0];
    // Kilit ekranında öğrenci / veli adı yazmaz; personel alıcıda ad yazılır
    const body =
      list.length === 1
        ? tek.recipient_role === 'ogretmen' && tek.recipient_name
          ? `${tek.recipient_name}: ${nedenler[0].toLocaleLowerCase('tr-TR')}. Ayrıntı Giden e-postalar'da.`
          : `${nedenler[0]}. Kime gittiği Giden e-postalar'da.`
        : `${list.length} e-posta ulaşmadı (${nedenler.join(', ').toLocaleLowerCase('tr-TR')}). Ayrıntı Giden e-postalar'da.`;
    const ilkId = Math.min(...list.map((r) => Number(r.id)));
    try {
      await sendToUsers([uid], { title: 'E-posta alıcıya ulaşmadı', body, url: '/?giden=ulasmadi', tag: 'eposta-ulasmadi' }, { dedupe: `geri-donus:${ilkId}:${list.length}`, deadline, policy: ['iletilemedi', 'ogretmen'] });
      n++;
    } catch (err) {
      console.error('[mail] geri dönüş bildirimi gönderilemedi', err && err.message);
    }
  }
  return n;
}
async function actionGeriDonusTara(deadline) {
  const out = { hesap: 0, isaretlenen: 0, bildirim: 0, hatalar: [] };
  if (!geriDonusKurulu) return out;
  const mod = await geriDonusMod();
  if (!mod) return out;
  const e = env();
  const adresler = new Set();
  try {
    for (const r of (await rest('kurum_mail_accounts?select=gmail', { token: 'service' })) || []) if (isEmail(r.gmail)) adresler.add(r.gmail.trim().toLowerCase());
  } catch {}
  try {
    for (const r of (await rest('teacher_mail_accounts?select=gmail', { token: 'service' })) || []) if (isEmail(r.gmail)) adresler.add(r.gmail.trim().toLowerCase());
  } catch {}
  if (isEmail(e.gmailUser) && e.gmailPass) adresler.add(e.gmailUser.toLowerCase());
  if (!adresler.size) return out;
  let sira;
  try {
    sira = await rest('rpc/mail_geri_donus_sira', { token: 'service', method: 'POST', body: { p_hesaplar: Array.from(adresler), p_aralik_dk: GERI_DONUS_ARALIK_DK, p_adet: GERI_DONUS_HESAP_ADET } });
  } catch (err) {
    if (err.status === 404 || err.code === 'PGRST202') geriDonusKurulu = false; // SQL 511 kurulmadı
    else console.error('[mail] geri dönüş sırası okunamadı:', err.message);
    return out;
  }
  const yeniler = [];
  for (const d of sira || []) {
    const kalan = deadline - Date.now();
    if (kalan < 4000) break;
    const hesap = String(d.hesap || '').toLowerCase();
    let sonuc = { uidvalidity: d.uidvalidity, son: Number(d.son_uid) || 0, kayitlar: [] };
    let hata = null;
    const pass = await geriDonusSifresi(hesap);
    if (!pass) hata = 'Hesabın uygulama şifresi bulunamadı';
    else {
      let zamanlayici;
      try {
        sonuc = await Promise.race([
          geriDonusHesapOku(mod, hesap, pass, d),
          new Promise((_, rej) => {
            zamanlayici = setTimeout(() => rej(new Error('Posta kutusu zamanında okunamadı')), kalan - 1500);
          }),
        ]);
      } catch (err) {
        hata = String((err && err.message) || err).slice(0, 300);
      } finally {
        clearTimeout(zamanlayici);
      }
    }
    out.hesap++;
    if (hata && out.hatalar.length < 3) out.hatalar.push(`${hesap}: ${hata}`);
    try {
      const rows = await rest('rpc/mail_geri_donus_yaz', {
        token: 'service',
        method: 'POST',
        body: { p_hesap: hesap, p_uidvalidity: sonuc.uidvalidity || null, p_son_uid: sonuc.son || 0, p_hata: hata, p_kayitlar: sonuc.kayitlar },
      });
      if (Array.isArray(rows)) yeniler.push(...rows);
    } catch (err) {
      console.error('[mail] geri dönüş kaydı yazılamadı:', err.message);
    }
  }
  out.isaretlenen = yeniler.length;
  out.bildirim = await geriDonusBildir(yeniler, deadline + 3000);
  if (out.hatalar.length) console.error('[mail] geri dönüş okuma:', out.hatalar.join(' | '));
  return out;
}

// ----------------------------------------------------------------------------- Veri yardımcıları
// Öğrenciler, isteği yapan öğretmenin kendi oturumuyla okunur: veritabanı kuralları (RLS) öğretmenin
// erişemediği öğrencileri zaten döndürmez. Zamanlanmış görevde (hatırlatma) 'service' kullanılır.
async function studentsByIds(ids, token) {
  if (!ids.length) return [];
  const out = [];
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    const rows = await rest(`students?select=id,name,class_id,class_name,status&id=in.${inList(part)}`, { token });
    out.push(...(rows || []));
  }
  return withStudentEmails(out.filter((s) => !s.status || s.status === 'active')); // Aşama 85
}
async function studentsByClasses(classIds, token) {
  if (!classIds.length) return [];
  const rows = await rest(`students?select=id,name,class_id,class_name,status&class_id=in.${inList(classIds)}`, { token });
  return withStudentEmails((rows || []).filter((s) => !s.status || s.status === 'active')); // Aşama 85
}
// Ödevin hedefi yalnızca veritabanının denetlediği target_* sütunlarından okunur
async function homeworkStudents(hw, token) {
  const liste = odevHedefListesi(hw); // Aşama 710: dondurulmuş liste (etkin olanlar studentsByIds ile süzülür)
  if (liste) return liste.length ? studentsByIds(liste, token) : [];
  const ids = arr(hw.target_student_ids);
  if (ids.length) return studentsByIds(ids, token);
  return studentsByClasses(arr(hw.target_class_ids), token);
}
// Aşama 179: yoklama ayrı tabloda, yorumlar ayrı sütunda (sql/178). Etüt satırı yoklamasıyla tek istekte okunur.
// Aşama 196: tablosuz eski okuma kaldırıldı; etut_yoklama yoksa hata olduğu gibi döner.
const ETUT_YOKLAMA_EMBED = 'etut_yoklama(student_id,student_name,status,note,topic,marked_by,marked_at,changed_at)';
async function restEtuts(filter) {
  return rest(`etuts?select=*,${ETUT_YOKLAMA_EMBED}&${filter}`, { token: 'service' });
}
function isoOf(v) {
  const t = Date.parse(String(v || ''));
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}
function yoklamaRowsToAttendance(list) {
  const out = {};
  for (const y of Array.isArray(list) ? list : []) {
    if (!y || !y.student_id) continue;
    const a = { studentId: y.student_id, status: y.status, note: y.note || '' };
    if (y.student_name) a.studentName = y.student_name;
    if (y.topic) a.topic = y.topic;
    if (y.marked_by) a.markedBy = y.marked_by;
    const at = isoOf(y.marked_at);
    if (at) a.markedAt = at;
    const ch = isoOf(y.changed_at);
    if (ch) a.updatedAt = ch;
    out[y.student_id] = a;
  }
  return out;
}
function parseEtutMeta(row) {
  let meta = null;
  try {
    if (row.notes && typeof row.notes === 'object') meta = { ...row.notes };
    else if (typeof row.notes === 'string' && row.notes.trim().startsWith('{')) meta = JSON.parse(row.notes);
  } catch {}
  // eski düz metin not (JSON olmayan notes) etüdün kendi notudur; yalnız user_notes boşsa kullanılır
  const plainNotes = !meta || typeof meta !== 'object' ? (typeof row.notes === 'string' ? row.notes : '') : '';
  if (!meta || typeof meta !== 'object') meta = {};
  // Aşama 196: yoklama yalnız etut_yoklama tablosundan, yorumlar yalnız sütunlardan; notes içindeki eski kopyalara bakılmaz
  delete meta.studentAttendance;
  delete meta.userNotes;
  delete meta.teacherFeedback;
  delete meta.attendanceTakenBy;
  meta.studentAttendance = yoklamaRowsToAttendance(row.etut_yoklama);
  meta.userNotes = typeof row.user_notes === 'string' ? row.user_notes : plainNotes;
  meta.teacherFeedback = typeof row.teacher_feedback === 'string' ? row.teacher_feedback : '';
  if (row.attendance_taken_by && typeof row.attendance_taken_by === 'object') meta.attendanceTakenBy = row.attendance_taken_by;
  return meta;
}
function etutView(row) {
  const meta = parseEtutMeta(row);
  return {
    id: row.id,
    subject: row.subject,
    topic: row.topic,
    date: row.date,
    time: row.time,
    duration: row.duration,
    location: row.location,
    userNotes: meta.userNotes || '',
    teacherId: row.etut_teacher_id || meta.teacherId || null,
    teacherName: meta.teacherName || '',
    // Aşama 14: birden çok öğretmen (ilk sıradaki = teacherId)
    teacherIds: uniqIds([row.etut_teacher_id || meta.teacherId, ...arr(row.etut_teacher_ids), ...arr(meta.teacherIds)]),
    studentIds: arr(row.assigned_student_ids),
    createdById: meta.createdById || null,
    // Aşama 19: 'scheduled' = e-posta etüt gününde otomatik gider; 'off' = hiç gitmez; yoksa kaydedilirken anında gider
    mailMode: meta.mailMode === 'scheduled' || meta.mailMode === 'off' ? meta.mailMode : '',
    // Aşama 693: kaydederken "e-posta gönder" seçildi (tarayıcı gönderemezse zamanlayıcı telafi eder)
    anindaMail: meta.anindaMail === true,
    createdAt: row.created_at || null,
  };
}
function uniqIds(list) {
  const out = [];
  for (const x of list) if (typeof x === 'string' && x && x.length <= 120 && !out.includes(x)) out.push(x);
  return out.slice(0, 40);
}
async function resolveEtutTeachers(ids, fallbackName) {
  const out = [];
  for (const id of ids) {
    const t = await resolveEtutTeacher(id, ids.length === 1 ? fallbackName : null);
    if (t) out.push(t);
  }
  return out;
}
async function resolveEtutTeacher(teacherId, fallbackName) {
  if (!teacherId) return null;
  if (String(teacherId).startsWith('ext-')) {
    const id = String(teacherId).slice(4);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const rows = await rest(`etut_teachers?select=id,name,email&id=eq.${id}`, {
      token: 'service',
    });
    const r = rows && rows[0];
    return r ? { id: teacherId, name: r.name, email: r.email || '', authId: null } : null;
  }
  const rows = await rest(`teachers?select=id,name,email,auth_user_id&id=eq.${encodeURIComponent(teacherId)}`, {
    token: 'service',
  });
  const t = rows && rows[0];
  if (!t) return fallbackName ? { id: teacherId, name: fallbackName, email: '', authId: null } : null;
  let email = t.email || '';
  if (!isEmail(email)) {
    // Kayıtlı öğretmene ek bilgi olarak e-posta girilmiş olabilir
    try {
      const extra = await rest(`etut_teachers?select=email&teacher_id=eq.${encodeURIComponent(teacherId)}`, { token: 'service' });
      if (extra && extra[0] && isEmail(extra[0].email)) email = extra[0].email;
    } catch {}
  }
  return { id: t.id, name: t.name, email, authId: t.auth_user_id };
}
async function fetchVisible(table, id, token) {
  if (!id || typeof id !== 'string' || id.length > 120 || id.startsWith('__'))
    throw new HttpError(400, 'Geçersiz kayıt kimliği.');
  const rows = await rest(`${table}?select=*&id=eq.${encodeURIComponent(id)}`, {
    token,
  });
  if (!rows || !rows[0])
    throw new HttpError(
      404,
      table === 'homeworks'
        ? 'Ödev bulunamadı veya bu ödeve erişiminiz yok.'
        : table === 'question_targets'
          ? 'Soru hedefi bulunamadı veya bu hedefe erişiminiz yok.'
          : 'Etüt bulunamadı veya bu etüde erişiminiz yok.',
    );
  return rows[0];
}
// Aşama 87: e-posta ve SMS bağlantıları her zaman sitenin asıl adresine gider.
// Eski / yedek Vercel adresleri (ör. bilir-hoca.vercel.app, *.vercel.app deneme adresleri) hiç kullanılmaz;
// APP_URL ayarı eski bir adres gösterse bile www.biliredu.com kullanılır. Yerel denemede (localhost) yerel adres kalır.
const MAIN_APP_URL = 'https://www.biliredu.com';
function hostOf(u) {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return '';
  }
}
function isLocalHost(h) {
  return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(h);
}
function appUrl(req) {
  const e = env();
  const envHost = e.appUrl ? hostOf(e.appUrl) : '';
  if (envHost && !envHost.endsWith('.vercel.app')) return e.appUrl;
  const host = req && req.headers ? String(req.headers['x-forwarded-host'] || req.headers.host || '') : '';
  if (host && isLocalHost(hostOf(`http://${host}`))) return `http://${host}`;
  return MAIN_APP_URL;
}
function mergeSummaries(a, b) {
  if (!a) return b;
  const out = { ...a };
  for (const k of ['sent', 'failed', 'skipped', 'noEmail', 'remaining']) out[k] = (a[k] || 0) + (b[k] || 0);
  out.noEmailNames = [...(a.noEmailNames || []), ...(b.noEmailNames || [])].slice(0, 40);
  out.errors = [...(a.errors || []), ...(b.errors || [])].slice(0, 5);
  out.notConfigured = a.notConfigured || b.notConfigured;
  out.authError = a.authError || b.authError;
  out.via = a.via || b.via;
  return out;
}

// ----------------------------------------------------------------------------- İşlemler
async function actionStatus(caller) {
  const e = env();
  let own = null;
  try {
    const rows = await rest(`teacher_mail_accounts?select=gmail,updated_at&teacher_auth_id=eq.${caller.authId}`, {
      token: 'service',
    });
    if (rows && rows[0]) own = { gmail: rows[0].gmail, updatedAt: rows[0].updated_at };
  } catch {}
  const schoolConfigured = !!(e.gmailUser && e.gmailPass);
  // Aşama 82: kurumun gönderim hesabı varsa bütün e-postalar oradan gider
  let kurumAccount = null;
  if (caller.kurumId) {
    try {
      const rows = await rest(`kurum_mail_accounts?select=gmail&kurum_id=eq.${encodeURIComponent(caller.kurumId)}`, { token: 'service' });
      if (rows && rows[0]) kurumAccount = { gmail: rows[0].gmail };
    } catch {}
  }
  return {
    ok: true,
    kurumAccount,
    schoolConfigured,
    schoolAddress: schoolConfigured ? e.gmailUser : null,
    own,
    canSend: schoolConfigured || !!own || !!kurumAccount,
    teacherEmail: caller.email || null,
    isAdmin: caller.isAdmin,
  };
}

async function actionConnectGmail(caller, body) {
  const gmail = clean(body.gmail).toLowerCase();
  const pass = String(body.appPassword || '').replace(/\s+/g, '');
  if (!isEmail(gmail)) throw new HttpError(400, 'Geçerli bir e-posta adresi yazın.');
  if (!/^[a-zA-Z]{16}$/.test(pass)) throw new HttpError(400, 'Uygulama şifresi 16 harften oluşur (boşluklar önemli değil).');
  const client = new SmtpClient({
    host: env().smtpHost,
    port: env().smtpPort,
    insecure: env().smtpInsecure,
  });
  try {
    await client.connect();
    await client.login(gmail, pass);
  } catch (err) {
    throw new HttpError(400, err.auth ? err.message : `Gmail'e bağlanılamadı: ${err.message}`);
  } finally {
    await client.quit();
  }
  await rest('teacher_mail_accounts?on_conflict=teacher_auth_id', {
    token: 'service',
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      teacher_auth_id: caller.authId,
      gmail,
      secret: encryptSecret(pass),
      updated_at: new Date().toISOString(),
    },
  });
  return { ok: true, own: { gmail } };
}

// ----------------------------------------------------------------------------- Aşama 82: kurum gönderim hesabı
async function kurumIdForAdmin(caller, body) {
  if (caller.isAdmin) {
    const id = String((body && body.kurumId) || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Kurum seçiniz.');
    return id;
  }
  if (caller.isKurumAdmin && caller.kurumId) return caller.kurumId;
  throw new HttpError(403, 'Kurum e-posta ayarını yalnızca kurum yöneticisi (Müdür / Müdür Yardımcısı) değiştirebilir.');
}
async function actionKurumMailStatus(caller, body) {
  const kid = await kurumIdForAdmin(caller, body);
  try {
    const rows = await rest(`kurum_mail_accounts?select=gmail,secret,updated_at&kurum_id=eq.${encodeURIComponent(kid)}`, { token: 'service' });
    const r = rows && rows[0];
    // Aşama 401: kayıtlı şifre bu sunucunun anahtarıyla açılamıyorsa (taşıma / anahtar değişikliği) e-postalar sessizce
    // okul hesabına düşer; ekranda uyarı çıksın diye bildirilir (şifrenin kendisi asla dönmez)
    return { ok: true, account: r ? { gmail: r.gmail, updatedAt: r.updated_at, cozulemedi: !decryptSecret(r.secret) } : null };
  } catch {
    throw new HttpError(503, 'Kurum e-posta tablosu bulunamadı. Supabase SQL Editor\'de sql/82 numaralı dosyayı çalıştırın.');
  }
}
// Aşama 401: kurum hesabından sınama e-postası (yalnız kurum yöneticisi; yazılan tek adrese ya da kendi adresine)
async function actionKurumMailTest(caller, body, req) {
  const kid = await kurumIdForAdmin(caller, body);
  let row;
  try {
    const rows = await rest(`kurum_mail_accounts?select=gmail,secret&kurum_id=eq.${encodeURIComponent(kid)}`, { token: 'service' });
    row = rows && rows[0];
  } catch {
    throw new HttpError(503, 'Kurum e-posta tablosu bulunamadı. Supabase SQL Editor\'de sql/82 numaralı dosyayı çalıştırın.');
  }
  if (!row) throw new HttpError(400, 'Kurum e-posta hesabı bağlı değil.', { code: 'not-configured' });
  if (!decryptSecret(row.secret))
    throw new HttpError(409, 'Kayıtlı uygulama şifresi açılamadı (sunucu anahtarı değişmiş). Hesabı uygulama şifresiyle yeniden bağlayın; o zamana kadar e-postalar okul hesabından gider.', { code: 'cozulemedi' });
  const sender = await kurumSender({ kurumId: kid, name: caller.name, email: caller.email });
  if (!sender) throw new HttpError(502, 'Kurum hesabı okunamadı.');
  // Alıcı yönetici tarafından yazılabilir (tek adres); boşsa yöneticinin kendi adresi. Kötüye kullanılmasın diye saatte en fazla 10 sınama.
  const yazilan = clean(body.to).toLowerCase();
  if (yazilan && !isEmail(yazilan)) throw new HttpError(400, 'Geçerli bir alıcı e-posta adresi yazın.');
  const to = yazilan || (caller.email && isEmail(caller.email) ? caller.email : sender.user);
  if (caller.authId) {
    const since = new Date(Date.now() - 3600000).toISOString();
    const son = await rest(`mail_log?select=id&event=eq.test&sender_auth_id=eq.${caller.authId}&created_at=gte.${encodeURIComponent(since)}&limit=10`, { token: 'service' }).catch(() => []);
    if ((son || []).length >= 10) throw new HttpError(429, 'Bir saatte en fazla 10 sınama e-postası gönderilebilir. Biraz sonra tekrar deneyin.');
  }
  const mail = layout({
    heading: 'Kurum e-postası sınaması',
    greeting: 'Merhaba,',
    intro: `Bu bir sınama e-postasıdır (gönderen: ${caller.name}). Bu e-postayı aldıysanız kurumun bütün e-postaları (etüt, ödev, duyuru…) bu hesaptan gidiyor demektir.`,
    rows: [
      ['Gönderen hesap', `${sender.user} (kurum hesabı)`],
      ['Yanıt adresi', sender.user],
    ],
    buttonLabel: 'Sisteme git',
    url: appUrl(req),
  });
  const summary = await deliver(
    sender,
    caller,
    [{ event: 'test', refId: null, refTitle: 'Kurum sınaması', to, toName: yazilan ? '' : caller.name, role: 'ogretmen', subject: 'Kurum e-postası sınaması – biliredu', ...mail }],
    Date.now() + TIME_BUDGET_MS,
  );
  if (summary.sent !== 1) throw new HttpError(502, summary.errors[0] || 'Sınama e-postası gönderilemedi.');
  return { ok: true, to, from: sender.user };
}
async function actionKurumMailConnect(caller, body) {
  const kid = await kurumIdForAdmin(caller, body);
  const gmail = clean(body.gmail).toLowerCase();
  const pass = String(body.appPassword || '').replace(/\s+/g, '');
  if (!isEmail(gmail)) throw new HttpError(400, 'Geçerli bir e-posta adresi yazın.');
  if (!/^[a-zA-Z]{16}$/.test(pass)) throw new HttpError(400, 'Uygulama şifresi 16 harften oluşur (boşluklar önemli değil).');
  const client = new SmtpClient({ host: env().smtpHost, port: env().smtpPort, insecure: env().smtpInsecure });
  try {
    await client.connect();
    await client.login(gmail, pass);
  } catch (err) {
    throw new HttpError(400, err.auth ? err.message : `Gmail'e bağlanılamadı: ${err.message}`);
  } finally {
    await client.quit();
  }
  try {
    await rest('kurum_mail_accounts?on_conflict=kurum_id', {
      token: 'service',
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: { kurum_id: kid, gmail, secret: encryptSecret(pass), updated_at: new Date().toISOString(), updated_by: caller.authId },
    });
  } catch {
    throw new HttpError(503, 'Kurum e-posta tablosu bulunamadı. Supabase SQL Editor\'de sql/82 numaralı dosyayı çalıştırın.');
  }
  return { ok: true, account: { gmail } };
}
async function actionKurumMailDisconnect(caller, body) {
  const kid = await kurumIdForAdmin(caller, body);
  await rest(`kurum_mail_accounts?kurum_id=eq.${encodeURIComponent(kid)}`, { token: 'service', method: 'DELETE', prefer: 'return=minimal' });
  return { ok: true, account: null };
}

async function actionDisconnectGmail(caller) {
  await rest(`teacher_mail_accounts?teacher_auth_id=eq.${caller.authId}`, {
    token: 'service',
    method: 'DELETE',
    prefer: 'return=minimal',
  });
  return { ok: true, own: null };
}

async function actionTest(caller, body, req) {
  const sender = await resolveSender(caller);
  if (!sender)
    throw new HttpError(
      400,
      "Henüz e-posta hesabı ayarlanmamış. Kendi Gmail'inizi bağlayın veya yöneticiden okul hesabını ayarlamasını isteyin.",
      { code: 'not-configured' },
    );
  // Deneme e-postası yalnızca öğretmenin kendi adresine gider (başka adrese gönderilemez)
  const to = caller.email && isEmail(caller.email) ? caller.email : sender.user;
  const mail = layout({
    heading: 'Deneme e-postası',
    greeting: `Merhaba ${caller.name},`,
    intro: 'Bu bir deneme e-postasıdır. Bu e-postayı aldıysanız otomatik ödev ve etüt e-postaları çalışıyor demektir.',
    rows: [
      // Aşama 273: kurum hesabı ayrı yazılır; yanıt adresi sistem e-postalarındaki gerçek adres
      ['Gönderen hesap', sender.via === 'ogretmen' ? `${sender.user} (kendi Gmail hesabınız)` : sender.via === 'kurum' ? `${sender.user} (kurum hesabı)` : `${sender.user} (okul hesabı)`],
      ['Yanıt adresi', sender.replyTo || sender.user],
      ...(sender.via === 'kurum' && sender.ogretmenYanit ? [['Duyurularda yanıt', sender.ogretmenYanit]] : []),
    ],
    buttonLabel: 'Sisteme git',
    url: appUrl(req),
  });
  const summary = await deliver(
    sender,
    caller,
    [
      {
        event: 'test',
        refId: null,
        refTitle: 'Deneme',
        to,
        toName: caller.name,
        role: 'ogretmen',
        subject: 'Deneme e-postası – biliredu',
        ...mail,
      },
    ],
    Date.now() + TIME_BUDGET_MS,
  );
  if (summary.sent !== 1) throw new HttpError(502, summary.errors[0] || 'Deneme e-postası gönderilemedi.');
  return { ok: true, to, via: sender.via };
}

// Aşama 454: ödev SMS özeti (ders, kısaltılmış ödev adı, son teslim günü)
function smsOdevOzeti(hw) {
  const m = /^(\d+ \S+)/.exec(trDate(hw.due_date));
  return { ders: clean(hw.subject).slice(0, 30), baslik: clean(hw.title).slice(0, 70), teslim: m ? m[1] : '' };
}

async function actionHomeworkCreated(caller, body, req, deadline) {
  const hw = await fetchVisible('homeworks', body.homeworkId, caller.token);
  const students = await homeworkStudents(hw, caller.token);
  const url = appUrl(req);
  hw.resources_titles = Array.isArray(hw.meta && hw.meta.resources)
    ? hw.meta.resources.map((r) => r && r.title).filter(Boolean)
    : [];
  const teacherName = caller.name;
  const items = students.map((s) => ({
    event: 'homework-created',
    refId: hw.id,
    refTitle: hw.title,
    to: s.email,
    toName: s.name,
    role: 'ogrenci',
    studentId: s.id,
    smsOdev: smsOdevOzeti(hw), // Aşama 454
    ...homeworkMail(hw, s, teacherName, url, false),
  }));
  const sender = await resolveSender(caller);
  const summary = await deliver(sender, caller, items, deadline);
  return { ok: true, total: students.length, ...summary };
}

function noMailYet(etut) {
  return {
    ok: true,
    total: 0,
    students: 0,
    teacher: { status: 'none' },
    teachers: [],
    sent: 0,
    failed: 0,
    skipped: 0,
    noEmail: 0,
    remaining: 0,
    scheduled: etut.mailMode === 'scheduled',
  };
}

// ----------------------------------------------------------------------------- Zamanlanmış etüt e-postası (Aşama 19)
// Kopyalanan (mailMode='scheduled') etütlerde e-posta, etüt gününde kendiliğinden gider:
// saat girilmişse etüt saatinden 1 saat önce, saat yoksa sabah 08:00'de. Etüdün son hâli kullanılır
// (tarih/saat sonradan değiştirilirse yeni zamana göre gider); her kişiye en fazla bir kez gider.
const ETUT_DEFAULT_MAIL_MINUTE = 8 * 60;
function istanbulNow() {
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
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
function etutStartMinute(etut) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(etut.time || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function etutMailDueMinute(etut) {
  const st = etutStartMinute(etut);
  return st === null ? ETUT_DEFAULT_MAIL_MINUTE : Math.max(0, st - 60);
}
// Aşama 153: zamanlanmış etüt e-postaları TOPLU hazırlanır. Eskiden her 10 dakikalık turda günün bütün etütleri
// sırasız ve tek tek (etüt başına 15-20 veritabanı isteği + ayrı Gmail bağlantısı) işleniyordu; tur süresi
// bitince sıradaki etütler bekliyor, bazıları etüt bitene kadar sıra bulamıyordu. Şimdi: etütler başlama saatine
// göre sıralanır, öğrenci / öğretmen bilgileri birkaç toplu istekle okunur, aynı gönderenin bütün e-postaları
// tek Gmail bağlantısından gider; daha önce gönderilmiş olanlar deliver içinde toplu sorguyla elenir.
const isUuid = (x) => /^[0-9a-f-]{36}$/i.test(String(x || ''));
async function restInChunks(prefix, ids, size = 100) {
  const out = [];
  const list = [...new Set(ids.filter(Boolean).map(String))];
  for (let i = 0; i < list.length; i += size) {
    const rows = await rest(`${prefix}=in.${inList(list.slice(i, i + size))}`, { token: 'service' });
    out.push(...(rows || []));
  }
  return out;
}
// resolveEtutTeacher ile aynı kurallar, tek seferde birçok etüt için
async function loadEtutPeople(views) {
  const studentIds = [];
  const teacherIds = [];
  const extIds = [];
  for (const v of views) {
    studentIds.push(...v.studentIds);
    if (v.createdById && !String(v.createdById).startsWith('ext-')) teacherIds.push(v.createdById);
    for (const id of v.teacherIds) {
      if (String(id).startsWith('ext-')) {
        if (isUuid(String(id).slice(4))) extIds.push(String(id).slice(4));
      } else teacherIds.push(id);
    }
  }
  const students = new Map();
  const uniqStudents = [...new Set(studentIds.map(String))];
  if (uniqStudents.length) for (const s of await studentsByIds(uniqStudents, 'service')) students.set(String(s.id), s);
  const teachers = new Map();
  for (const t of await restInChunks('teachers?select=id,name,email,auth_user_id&id', teacherIds)) teachers.set(String(t.id), t);
  // Kayıtlı öğretmene ek bilgi olarak girilmiş e-posta (öğretmen kaydında e-posta yoksa)
  const extraEmail = new Map();
  const noMail = [...teachers.values()].filter((t) => !isEmail(t.email)).map((t) => t.id);
  if (noMail.length) {
    try {
      for (const r of await restInChunks('etut_teachers?select=teacher_id,email&teacher_id', noMail))
        if (r.teacher_id && isEmail(r.email) && !extraEmail.has(String(r.teacher_id))) extraEmail.set(String(r.teacher_id), r.email);
    } catch {}
  }
  const ext = new Map();
  if (extIds.length) for (const r of await restInChunks('etut_teachers?select=id,name,email&id', extIds)) ext.set(String(r.id).toLowerCase(), r);
  const teacherOf = (id, fallbackName) => {
    if (!id) return null;
    if (String(id).startsWith('ext-')) {
      const r = ext.get(String(id).slice(4).toLowerCase());
      return r ? { id, name: r.name, email: r.email || '', authId: null } : null;
    }
    const t = teachers.get(String(id));
    if (!t) return fallbackName ? { id, name: fallbackName, email: '', authId: null } : null;
    return { id: t.id, name: t.name, email: isEmail(t.email) ? t.email : extraEmail.get(String(t.id)) || t.email || '', authId: t.auth_user_id };
  };
  return { students, teachers, teacherOf };
}
function buildScheduledEtutItems(etut, people, url) {
  const students = etut.studentIds.map((id) => people.students.get(String(id))).filter(Boolean);
  const teachers = etut.teacherIds.map((id) => people.teacherOf(id, etut.teacherIds.length === 1 ? etut.teacherName : null)).filter(Boolean);
  const teacherName = teachers.length ? teachers.map((t) => t.name).join(', ') : etut.teacherName || 'Öğretmen';
  // Gönderen: etüdü kaydeden öğretmen (kendi Gmail'i varsa o), yoksa okulun hesabı
  let owner = null;
  const c = etut.createdById ? people.teachers.get(String(etut.createdById)) : null;
  if (c) owner = { authId: c.auth_user_id || null, name: c.name, email: c.email || '' };
  if (!owner) owner = teachers[0] ? { authId: teachers[0].authId || null, name: teachers[0].name, email: teachers[0].email || '' } : { authId: null, name: 'Etüt', email: '' };
  const refTitle = `${etut.subject} – ${etut.topic}`;
  const items = students.map((s) => ({
    event: 'etut-scheduled',
    refId: etut.id,
    refTitle,
    to: s.email,
    toName: s.name,
    role: 'ogrenci',
    studentId: s.id,
    ...etutStudentMail(etut, s, teacherName, url, true),
  }));
  for (const t of teachers) {
    if (!isEmail(t.email)) continue;
    if (items.some((it) => String(it.to).toLowerCase() === t.email.toLowerCase())) continue;
    items.push({
      event: 'etut-scheduled',
      refId: etut.id,
      refTitle,
      to: t.email,
      toName: t.name,
      role: 'ogretmen',
      ...etutTeacherMail('etut-scheduled', etut, t, students, owner.name, url),
    });
  }
  // Aşama 153: süre biterse önce öğretmen e-postası gitmiş olsun (öğretmen önde, sonra öğrenciler)
  items.sort((x, y) => (x.role === 'ogretmen' ? 0 : 1) - (y.role === 'ogretmen' ? 0 : 1));
  return { owner, items };
}
// Aşama 693: "yeni etüt" e-postasının sunucuda hazırlanan hâli (actionEtutCreated ile aynı alıcılar ve içerik).
// Gönderen etüdü kaydeden kişidir; kaydeden kişi aynı zamanda etüt öğretmeniyse kendisine e-posta gitmez.
function buildCreatedEtutItems(etut, people, url) {
  const students = etut.studentIds.map((id) => people.students.get(String(id))).filter(Boolean);
  const teachers = etut.teacherIds.map((id) => people.teacherOf(id, etut.teacherIds.length === 1 ? etut.teacherName : null)).filter(Boolean);
  const teacherName = teachers.length ? teachers.map((t) => t.name).join(', ') : etut.teacherName || 'Öğretmen';
  const c = etut.createdById ? people.teachers.get(String(etut.createdById)) : null;
  if (!c) return { owner: null, items: [] }; // kaydeden bilinmiyorsa gönderen de bilinmez: gönderilmez
  const owner = { authId: c.auth_user_id || null, name: c.name, email: c.email || '' };
  const refTitle = `${etut.subject} – ${etut.topic}`;
  const items = students.map((s) => ({
    event: 'etut-created',
    refId: etut.id,
    refTitle,
    to: s.email,
    toName: s.name,
    role: 'ogrenci',
    studentId: s.id,
    ...etutStudentMail(etut, s, teacherName, url),
  }));
  for (const t of teachers) {
    if (String(t.id) === String(etut.createdById) || (t.authId && t.authId === owner.authId)) continue;
    if (!isEmail(t.email)) continue;
    if (items.some((it) => String(it.to).toLowerCase() === t.email.toLowerCase())) continue;
    items.push({
      event: 'etut-created',
      refId: etut.id,
      refTitle,
      to: t.email,
      toName: t.name,
      role: 'ogretmen',
      ...etutTeacherMail('etut-created', etut, t, students, owner.name, url),
    });
  }
  return { owner, items };
}
// Aşama 693: tarayıcısı "yeni etüt" e-postasını sunucuya ulaştıramayan etütler (bugünün satırlarından).
// Etüt başına bir "yeni etüt" kaydı bile varsa tarayıcı ulaşmış demektir; dokunulmaz (her kişiye yine bir kez).
async function etutAnindaTelafi(rows, now, url, deadline) {
  const out = { aday: 0, total: null };
  const mod = await etutMailMod();
  if (!mod || typeof mod.anindaTelafiAdayi !== 'function') return out;
  const views = [];
  for (const row of rows || []) {
    if (!row || typeof row.id !== 'string' || row.id.startsWith('__')) continue;
    const v = etutView(row);
    if (v.anindaMail && !v.mailMode) views.push(v);
  }
  if (!views.length) return out;
  const kayitliIdler = new Set();
  for (let i = 0; i < views.length; i += 50) {
    const r = await rest(`mail_log?select=ref_id&event=eq.etut-created&ref_id=in.${inList(views.slice(i, i + 50).map((v) => v.id))}`, { token: 'service' });
    for (const x of r || []) kayitliIdler.add(String(x.ref_id));
  }
  const nowMs = Date.now();
  const adaylar = views.filter((v) => mod.anindaTelafiAdayi(v, { nowMs, nowMinutes: now.minutes, kayitliIdler }));
  if (!adaylar.length) return out;
  out.aday = adaylar.length;
  for (const e of adaylar) await etutMailBilgiBagla(e); // Aşama 468: konu satırı
  const people = await loadEtutPeople(adaylar);
  const groups = new Map();
  for (const e of adaylar) {
    const { owner, items } = buildCreatedEtutItems(e, people, url);
    if (!owner || !items.length) continue;
    const key = `${owner.authId || ''}|${owner.name || ''}|${owner.email || ''}`;
    if (!groups.has(key)) groups.set(key, { owner, items: [] });
    groups.get(key).items.push(...items);
  }
  for (const g of groups.values()) {
    if (Date.now() > deadline) break;
    try {
      const sender = await resolveSender(g.owner, { etutYonetim: true }); // Aşama 601: actionEtutCreated ile aynı gönderen
      const summary = await deliver(sender, g.owner, g.items, deadline);
      if (summary) out.total = mergeSummaries(out.total, summary);
    } catch (err) {
      console.error('[mail] etüt telafi e-postası hatası', g.owner && g.owner.name, err && err.message);
    }
  }
  return out;
}
// Yarıda kesilen bir çağrıda "gönderiliyor"da kalan zamanlanmış etüt kaydı, 15 dakika sonra "başarısız" sayılır;
// böylece o kişiye bir sonraki turda yeniden gönderilir (aksi hâlde hiç gitmezdi).
const STALE_SENDING_MIN = 15;
async function releaseStaleEtutClaims(ids) {
  if (!ids.length) return;
  const before = new Date(Date.now() - STALE_SENDING_MIN * 60000).toISOString();
  const list = [...new Set(ids)];
  for (let i = 0; i < list.length; i += 100) {
    try {
      await rest(
        `mail_log?status=eq.sending&event=eq.etut-scheduled&created_at=lt.${encodeURIComponent(before)}&ref_id=in.${inList(list.slice(i, i + 100))}`,
        { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { status: 'failed', error: 'Gönderim yarıda kaldı; yeniden denenecek' } },
      );
    } catch (err) {
      console.error('[mail] takılı etüt kaydı açılamadı', err && err.message);
    }
  }
}
// Sabit zamanlı karşılaştırma (gizli anahtar tahmin saldırısına karşı)
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

async function actionEtutReminders(req, deadline) {
  const now = istanbulNow();
  const rows = await restEtuts(`date=like.${now.date}*`);
  const url = appUrl(req);
  const out = { ok: true, date: now.date, scheduled: 0, due: 0, leftover: 0, total: null, telafi: 0 };
  // Aşama 693: tarayıcıdan gitmeyen "yeni etüt" e-postaları (hata zamanlı e-postaları durdurmaz)
  try {
    const tf = await etutAnindaTelafi(rows, now, url, deadline);
    out.telafi = tf.aday;
    if (tf.total) out.total = mergeSummaries(out.total, tf.total);
  } catch (err) {
    console.error('[mail] etüt telafi hatası', err && err.message);
  }
  const due = [];
  for (const row of rows || []) {
    if (!row || typeof row.id !== 'string' || row.id.startsWith('__')) continue;
    const etut = etutView(row);
    if (etut.mailMode !== 'scheduled') continue;
    out.scheduled++;
    if (now.minutes < etutMailDueMinute(etut)) continue;
    await etutMailBilgiBagla(etut); // Aşama 468: yalnız gönderilecek etütler için (önbellekli)
    const st = etutStartMinute(etut);
    // Saati geçmiş (bitmiş) etüt için artık e-posta gitmez
    if (st !== null && now.minutes > st + (Number(etut.duration) || 45)) continue;
    due.push({ etut, sort: st === null ? ETUT_DEFAULT_MAIL_MINUTE + 60 : st });
  }
  if (!due.length) {
    const t = out.total || {}; // Aşama 693: telafi gönderimi sayılarda görünsün
    return { ...out, sent: t.sent || 0, failed: t.failed || 0, skipped: t.skipped || 0, noEmail: t.noEmail || 0, errors: t.errors || [], total: undefined };
  }
  // Aşama 153: önce başlayacak etüt önce gönderilir
  due.sort((x, y) => x.sort - y.sort || String(x.etut.time || '').localeCompare(String(y.etut.time || '')));
  out.due = due.length;
  await releaseStaleEtutClaims(due.map((d) => d.etut.id));
  let people;
  try {
    people = await loadEtutPeople(due.map((d) => d.etut));
  } catch (err) {
    console.error('[mail] etüt kişileri okunamadı', err && err.message);
    return { ...out, ok: false, sent: 0, failed: 0, skipped: 0, noEmail: 0, errors: [String((err && err.message) || err).slice(0, 200)], total: undefined };
  }
  // Aynı gönderenin (etüdü kaydeden) bütün e-postaları tek grupta, etüt saati sırasıyla
  const groups = new Map();
  for (const d of due) {
    try {
      const { owner, items } = buildScheduledEtutItems(d.etut, people, url);
      if (!items.length) continue;
      const key = `${owner.authId || ''}|${owner.name || ''}|${owner.email || ''}`;
      if (!groups.has(key)) groups.set(key, { owner, items: [] });
      groups.get(key).items.push(...items);
    } catch (err) {
      console.error('[mail] etüt e-postası hazırlanamadı', d.etut.id, err && err.message);
      out.total = mergeSummaries(out.total, { sent: 0, failed: 0, skipped: 0, noEmail: 0, remaining: 0, errors: [`${d.etut.subject}: ${err && err.message}`] });
    }
  }
  for (const g of groups.values()) {
    if (Date.now() > deadline) {
      out.leftover += new Set(g.items.map((it) => it.refId)).size;
      continue;
    }
    try {
      const sender = await resolveSender(g.owner, { etutYonetim: true }); // Aşama 601
      const summary = await deliver(sender, g.owner, g.items, deadline, { partialHourly: true });
      if (summary) out.total = mergeSummaries(out.total, summary);
    } catch (err) {
      console.error('[mail] etüt e-postası hatası', g.owner && g.owner.name, err && err.message);
      out.total = mergeSummaries(out.total, { sent: 0, failed: 0, skipped: 0, noEmail: 0, remaining: 0, errors: [String((err && err.message) || err).slice(0, 200)] });
    }
  }
  const t = out.total || {};
  return { ...out, sent: t.sent || 0, failed: t.failed || 0, skipped: t.skipped || 0, noEmail: t.noEmail || 0, remaining: t.remaining || 0, errors: t.errors || [], total: undefined };
}

// ----------------------------------------------------------------------------- Yoklaması alınmayan etüt uyarısı (Aşama 24)
// Etüt bittikten NOATT_GRACE_MIN dakika sonra hâlâ yoklama kaydı yoksa, etüdün kurum yöneticilerine
// (kurum yöneticisi yoksa genel yöneticiye) e-posta gider. Her etüt için her yöneticiye en fazla bir kez gider.
// Bugün ve dün (gece yarısını geçen etütler için) bakılır; bu görev 10 dakikalık zamanlayıcıyla birlikte çalışır.
const NOATT_GRACE_MIN = 60;
const NOATT_LOOKBACK_DAYS = 1;

function etutHasAttendanceRow(row) {
  const att = parseEtutMeta(row).studentAttendance;
  return !!att && typeof att === 'object' && Object.keys(att).length > 0;
}
// Öğrencisi olmayan etütte yoklama alınamaz; bu etütler için uyarı gitmez
function etutExpectsAttendanceRow(row) {
  if (arr(row.assigned_student_ids).length > 0) return true;
  const a = parseEtutMeta(row).assignedStudentIds;
  return a === 'all' || (Array.isArray(a) && a.length > 0);
}
// Tarih + dakika -> mutlak dakika (Türkiye saatine göre karşılaştırmak için)
function absMinutes(dateStr, minute) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 60000 + minute : null;
}
function addDaysStr(dateStr, delta) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + delta)).toISOString().slice(0, 10);
}
function etutNoAttendanceMail(etut, admin, teacherName, url) {
  const subject = `Yoklama alınmadı: ${clean(etut.subject)} – ${trDate(etut.date, etut.time)}`;
  const body = layout({
    heading: 'Etüt yoklaması alınmadı',
    greeting: `Merhaba ${clean(admin.name)},`,
    intro: 'Aşağıdaki etüt sona erdi ancak yoklaması henüz alınmadı. Etüt öğretmeninden yoklamayı almasını isteyebilirsiniz.',
    rows: etutRows(etut, teacherName),
    buttonLabel: 'Etütleri görüntüle',
    url,
  });
  return { subject, ...body };
}
// Etüdün kurumu: etüdü kaydeden (yoksa atanan sistem) öğretmenin kurumu. Alıcılar: o kurumun yöneticileri;
// kurum ya da kurum yöneticisi yoksa genel yönetici.
async function noAttendanceRecipients(etut, cache) {
  let kurumId = null;
  const probeIds = [etut.createdById, ...etut.teacherIds].filter((x) => x && !String(x).startsWith('ext-'));
  for (const id of probeIds) {
    if (!cache.teacherKurum.has(id)) {
      let k = null;
      try {
        const r = await rest(`teachers?select=kurum_id&id=eq.${encodeURIComponent(id)}`, { token: 'service' });
        k = r && r[0] && r[0].kurum_id ? String(r[0].kurum_id) : null;
      } catch {
        k = null; // kurum sütunu yoksa (17 numaralı SQL çalışmamışsa)
      }
      cache.teacherKurum.set(id, k);
    }
    kurumId = cache.teacherKurum.get(id);
    if (kurumId) break;
  }
  const key = kurumId || '-';
  if (!cache.admins.has(key)) {
    let list = [];
    if (kurumId) {
      try {
        const r = await rest(`teachers?select=name,email,status&is_admin=eq.true&kurum_id=eq.${encodeURIComponent(kurumId)}`, { token: 'service' });
        list = (r || [])
          .filter((a) => isEmail(a.email) && (!a.status || a.status === 'approved'))
          .map((a) => ({ name: a.name, email: a.email.trim() }));
      } catch {}
    }
    if (!list.length) list = [{ name: 'Genel Yönetici', email: HEAD_ADMIN_EMAIL }];
    cache.admins.set(key, list);
  }
  return cache.admins.get(key);
}
// ----------------------------------------------------------------------------- Aşama 501: yoklama özetleri
// ETÜT: günün SON etüdü bittikten 5 dk sonra, yoklaması alınmayan etütler TEK e-postayla Müdür Yrd. + Rehberlik'e.
// DERS: Müdür Yrd.'ya günde iki özet (öğle arasında sabahki dersler; son dersten sonra öğleden sonraki dersler).
// Bu SQL kuruluysa eski anlık uyarılar (etüt başına / ders başına) durur; 501 SQL'i yoksa eskisi aynen sürer.
let ozetKuruluOnbellek = { at: 0, var: false };
async function ozetSqlKurulu() {
  if (Date.now() - ozetKuruluOnbellek.at < 5 * 60 * 1000) return ozetKuruluOnbellek.var;
  let v = false;
  try {
    await rest('rpc/yoklama_ozet_alicilar', { token: 'service', method: 'POST', body: { p_kurum: '00000000-0000-0000-0000-000000000000', p_roller: ['mudur_yardimcisi'] } });
    v = true;
  } catch (err) {
    v = !(err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883'));
  }
  ozetKuruluOnbellek = { at: Date.now(), var: v };
  return v;
}
async function ozetRpc(fn, body) {
  try {
    return await rest(`rpc/${fn}`, { token: 'service', method: 'POST', body: body || {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883' || err.code === '42P01')) return null; // 480 kurulu değil
    throw err;
  }
}
// Alıcı başına süzgeç: duzeyler doluysa yalnız o düzeylerin kayıtları (459 "takip ettiği sınıflar"); hiçbir kaydın düzeyi
// kimsenin takibinde değilse kayıt herkese gider. Kayıtların düzeyi bilinmiyorsa (sınıfsız) herkese gider.
function ozetAliciKayitlari(alicilar, kayitlar) {
  const takipEdilen = new Set();
  for (const a of alicilar) for (const d of Array.isArray(a.duzeyler) ? a.duzeyler : []) takipEdilen.add(String(d));
  const kayitDuzeyleri = (k) => (Array.isArray(k.duzeyler) ? k.duzeyler : k.duzey != null ? [k.duzey] : []).map(String);
  const sahipsiz = (k) => {
    const dz = kayitDuzeyleri(k);
    return !dz.length || !dz.some((d) => takipEdilen.has(d));
  };
  return alicilar.map((a) => {
    const sinirli = Array.isArray(a.duzeyler) && a.duzeyler.length > 0;
    const benim = sinirli ? kayitlar.filter((k) => sahipsiz(k) || kayitDuzeyleri(k).some((d) => a.duzeyler.map(String).includes(d))) : kayitlar;
    return { a, benim };
  });
}
const ozetSaat = (v) => clean(v).slice(0, 5);
async function actionEtutYoklamaOzet(req, deadline) {
  const out = { kurum: 0, etut: 0, sent: 0, failed: 0, skipped: 0, noRecipient: 0 };
  const list = await ozetRpc('etut_yoklama_ozet_tara');
  if (!Array.isArray(list)) return out;
  const url = appUrl(req);
  for (const k of list) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    const tarih = String((k && k.tarih) || '');
    const etutler = Array.isArray(k && k.etutler) ? k.etutler : [];
    if (!KURUM_ID_RE.test(kurumId) || !/^\d{4}-\d{2}-\d{2}$/.test(tarih) || !etutler.length) continue;
    out.kurum++;
    out.etut += etutler.length;
    const alicilar = (Array.isArray(k.alicilar) ? k.alicilar : []).filter((a) => a && isEmail(a.email)).slice(0, 12);
    const items = [];
    for (const { a, benim } of ozetAliciKayitlari(alicilar, etutler)) {
      if (!benim.length) continue;
      const rows = benim.slice(0, 40).map((e) => [
        `${ozetSaat(e.saat) || 'Saat yok'} · ${clean(e.ders)}${clean(e.konu) ? ` – ${clean(e.konu)}` : ''}`,
        `${(Array.isArray(e.ogretmenler) ? e.ogretmenler : []).map(clean).filter(Boolean).join(', ') || 'Öğretmen yazılı değil'}${(Array.isArray(e.siniflar) && e.siniflar.length) ? ` · ${e.siniflar.map(clean).join(', ')}` : ''}`,
      ]);
      const fazla = benim.length > 40 ? benim.length - 40 : 0;
      items.push({
        event: 'etut-yoklama-ozet',
        refId: `${kurumId}|${tarih}`,
        refTitle: `Etüt yoklaması özeti – ${tarih}`,
        to: String(a.email).trim().toLowerCase(),
        toName: clean(a.ad),
        role: 'ogretmen',
        subject: `Yoklaması alınmayan etütler: ${benim.length} – ${trDate(tarih)}`,
        ...layout({
          heading: 'Yoklaması alınmayan etütler',
          greeting: clean(a.ad) ? `Merhaba ${clean(a.ad)},` : 'Merhaba,',
          intro: `Bugünkü etütler bitti; aşağıdaki etütlerin yoklaması alınmadı.${fazla ? ` (+${fazla} etüt daha)` : ''}`,
          rows,
          buttonLabel: 'Sisteme git',
          url,
          footer: 'Bu özet günün son etüdünden 5 dakika sonra, günde bir kez gönderilir.',
        }),
      });
    }
    if (!items.length) {
      out.noRecipient += etutler.length;
      await ozetRpc('yoklama_ozet_isaretle', { p_kurum: kurumId, p_tarih: tarih, p_tur: 'etut' }); // alıcı yok: her turda yeniden denenmesin
      continue;
    }
    if (await aktGonder(kurumId, items, deadline, out, { etutYonetim: 'hep' })) await ozetRpc('yoklama_ozet_isaretle', { p_kurum: kurumId, p_tarih: tarih, p_tur: 'etut' });
  }
  return out;
}
async function actionDersYoklamaOzet(req, deadline) {
  const out = { kurum: 0, ders: 0, sent: 0, failed: 0, skipped: 0, noRecipient: 0 };
  const list = await ozetRpc('ders_yoklama_ozet_tara');
  if (!Array.isArray(list)) return out;
  const url = appUrl(req);
  for (const k of list) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    const tarih = String((k && k.tarih) || '');
    const tur = k && k.tur === 'ders_sabah' ? 'ders_sabah' : k && k.tur === 'ders_ogleden_sonra' ? 'ders_ogleden_sonra' : '';
    const dersler = Array.isArray(k && k.dersler) ? k.dersler : [];
    if (!KURUM_ID_RE.test(kurumId) || !/^\d{4}-\d{2}-\d{2}$/.test(tarih) || !tur || !dersler.length) continue;
    out.kurum++;
    out.ders += dersler.length;
    const alicilar = (Array.isArray(k.alicilar) ? k.alicilar : []).filter((a) => a && isEmail(a.email)).slice(0, 12);
    const sabah = tur === 'ders_sabah';
    const items = [];
    for (const { a, benim } of ozetAliciKayitlari(alicilar, dersler)) {
      if (!benim.length) continue;
      const rows = benim.slice(0, 60).map((d) => [
        `${clean(d.class_ad)} · ${Number(d.sira) || ''}. ders${clean(d.bas) ? ` (${ozetSaat(d.bas)}${clean(d.bit) ? `–${ozetSaat(d.bit)}` : ''})` : ''}`,
        `${clean(d.ders)} — ${(Array.isArray(d.ogretmenler) ? d.ogretmenler : []).map(clean).filter(Boolean).join(', ') || 'Öğretmen yazılı değil'}`,
      ]);
      const fazla = benim.length > 60 ? benim.length - 60 : 0;
      items.push({
        event: 'ders-yoklama-ozet',
        refId: `${kurumId}|${tarih}|${tur}`,
        refTitle: `Ders yoklaması özeti – ${tarih}`,
        to: String(a.email).trim().toLowerCase(),
        toName: clean(a.ad),
        role: 'ogretmen',
        subject: `${sabah ? 'Sabah' : 'Öğleden sonra'} yoklaması alınmayan dersler: ${benim.length} – ${trDate(tarih)}`,
        ...layout({
          heading: sabah ? 'Sabah dersleri: yoklaması alınmayanlar' : 'Öğleden sonra dersleri: yoklaması alınmayanlar',
          greeting: clean(a.ad) ? `Merhaba ${clean(a.ad)},` : 'Merhaba,',
          intro: `${sabah ? 'Öğle arasına kadar olan' : 'Öğleden sonraki'} derslerden aşağıdakilerin yoklaması alınmadı.${fazla ? ` (+${fazla} ders daha)` : ''}`,
          rows,
          buttonLabel: 'Sisteme git',
          url,
          footer: 'Ders yoklaması özeti günde iki kez gönderilir: öğle arasında ve son dersten sonra. Alıcıları Yönetim › Ders programı › Ders saatleri bölümünden değiştirebilirsiniz.',
        }),
      });
    }
    if (!items.length) {
      out.noRecipient += dersler.length;
      await ozetRpc('yoklama_ozet_isaretle', { p_kurum: kurumId, p_tarih: tarih, p_tur: tur });
      continue;
    }
    if (await aktGonder(kurumId, items, deadline, out)) await ozetRpc('yoklama_ozet_isaretle', { p_kurum: kurumId, p_tarih: tarih, p_tur: tur });
  }
  return out;
}

async function actionNoAttendanceAlerts(req, deadline) {
  if (await ozetSqlKurulu()) return { checked: 0, due: 0, sent: 0, failed: 0, skipped: 0, noEmail: 0, ozet: true }; // Aşama 501: etüt yoklama özeti devrede, anlık uyarı yok
  const now = istanbulNow();
  const nowAbs = Date.UTC(+now.date.slice(0, 4), +now.date.slice(5, 7) - 1, +now.date.slice(8, 10)) / 60000 + now.minutes;
  const from = addDaysStr(now.date, -NOATT_LOOKBACK_DAYS);
  const to = addDaysStr(now.date, 1);
  const out = { checked: 0, due: 0, sent: 0, failed: 0, skipped: 0, noEmail: 0 };
  const rows = await restEtuts(`date=gte.${from}&date=lt.${to}`);
  const url = appUrl(req);
  const cache = { teacherKurum: new Map(), admins: new Map() };
  const items = [];
  for (const row of rows || []) {
    if (!row || typeof row.id !== 'string' || row.id.startsWith('__')) continue;
    out.checked++;
    if (etutHasAttendanceRow(row) || !etutExpectsAttendanceRow(row)) continue;
    const etut = etutView(row);
    const st = etutStartMinute(etut);
    // Saat girilmemişse etüt günün sonunda bitmiş sayılır
    const endMin = st === null ? 24 * 60 - 1 : st + (Number(etut.duration) || 45);
    const endAbs = absMinutes(etut.date, endMin);
    if (endAbs === null || nowAbs < endAbs + NOATT_GRACE_MIN) continue;
    out.due++;
    const admins = await noAttendanceRecipients(etut, cache);
    const teachers = await resolveEtutTeachers(etut.teacherIds, etut.teacherName);
    const teacherName = teachers.length ? teachers.map((t) => t.name).join(', ') : etut.teacherName || 'Öğretmen';
    for (const a of admins) {
      items.push({
        event: 'etut-no-attendance',
        refId: etut.id,
        refTitle: `${etut.subject} – ${etut.topic}`,
        to: a.email,
        toName: a.name,
        role: 'ogretmen',
        ...etutNoAttendanceMail(etut, a, teacherName, url),
      });
    }
  }
  if (!items.length) return out;
  const owner = { authId: null, name: '', email: '' };
  const sender = await resolveSender(owner, { etutYonetim: 'hep' }); // Aşama 634: etüt e-postaları "<Kurum> Yönetim" adıyla (konu, konu değişti, yoklama özeti de)
  const summary = await deliver(sender, owner, items, deadline);
  if (summary) {
    out.sent = summary.sent || 0;
    out.failed = summary.failed || 0;
    out.skipped = summary.skipped || 0;
    out.noEmail = summary.noEmail || 0;
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 422: etüde yazılmamış öğrenciler
// Rehberlik öğretmeni bir sınıftan öğrencileri bir saatte etüde yazdıysa, o saatte HİÇBİR etüde yazılmamış aynı
// sınıf öğrencileri etüt günü 09:30'dan sonra TEK e-postayla (saat saat, sınıf sınıf) rehberlik öğretmenine gider.
// Öğretmen başına günde bir kez (etut_eksik_bildirim). 422 SQL kurulu değilse sessizce geçer.
const ETUT_EKSIK_BAS_DK = 9 * 60 + 30;
const ETUT_EKSIK_SON_DK = 20 * 60;
async function etutRpc(fn, body) {
  try {
    return await rest(`rpc/${fn}`, { token: 'service', method: 'POST', body });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883' || err.code === '42P01')) return null; // SQL kurulu değil
    throw err;
  }
}
async function actionEtutEksik(req, deadline) {
  const out = { ogretmen: 0, sent: 0, failed: 0, skipped: 0 };
  const now = istanbulNow();
  if (now.minutes < ETUT_EKSIK_BAS_DK || now.minutes >= ETUT_EKSIK_SON_DK) return out;
  const tarih = now.date;
  const list = await etutRpc('etut_eksik_tara', { p_tarih: tarih });
  const url = appUrl(req);
  for (const k of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    if (!KURUM_ID_RE.test(kurumId)) continue;
    const bos = [];
    const items = [];
    const dolu = [];
    for (const o of Array.isArray(k.ogretmenler) ? k.ogretmenler : []) {
      const id = String((o && o.id) || '');
      if (!id) continue;
      const satirlar = Array.isArray(o.satirlar) ? o.satirlar : [];
      const eksik = satirlar.reduce((n, s) => n + (Array.isArray(s && s.ogrenciler) ? s.ogrenciler.length : 0), 0);
      if (!eksik) {
        bos.push({ teacher_id: id, kurum_id: kurumId, eksik: 0 });
        continue;
      }
      const rows = satirlar.slice(0, 40).map((s) => {
        const adlar = (Array.isArray(s.ogrenciler) ? s.ogrenciler : [])
          .map((x) => `${clean(x && x.ad)}${clean(x && x.no) ? ` (${clean(x.no)})` : ''}`)
          .filter(Boolean);
        return [`${clean(s.saat) || 'Saatsiz'} · ${clean(s.sinif)}`, `${adlar.length} öğrenci: ${adlar.join(', ')}`];
      });
      // Aşama 468: saat (ders saati) konu satırında, yıl ve gün adı yok; önizleme sınıfları söyler
      const em = await etutMailMod();
      const saatYazi = em ? em.saatOzeti(satirlar.map((x) => x && x.saat), await kurumDersSaatleri(kurumId)) : '';
      const subject = em ? `Etüde yazılmamış ${eksik} öğrenci${saatYazi ? ` · ${saatYazi}` : ''}` : `Etüde yazılmamış ${eksik} öğrenci – ${trDate(tarih)}`;
      const onizlemeEksik = em ? `${em.sinifOzeti(satirlar.map((x) => ({ sinif: clean(x && x.sinif) })))} sınıflarında hiçbir etüde yazılmamış öğrenci var` : '';
      items.push({
        event: 'etut-eksik-ogrenci',
        refId: `${id}|${tarih}`,
        refTitle: `Etüde yazılmamış öğrenciler – ${tarih}`,
        to: clean(o.email),
        toName: clean(o.ad),
        role: 'ogretmen',
        subject,
        ...layout({
          heading: 'Etüde yazılmamış öğrenciler',
          greeting: clean(o.ad) ? `Merhaba ${clean(o.ad)},` : 'Merhaba,',
          intro: `Bugün (${trDate(tarih)}) etüt yazdığınız sınıflarda, aşağıdaki saatlerde hiçbir etüde yazılmamış öğrenciler var.`,
          rows,
          buttonLabel: 'Etütlere git',
          url,
          onizleme: onizlemeEksik,
          footer: 'Bu e-posta etüt günü 09:30\'da bir kez gönderilir. Öğrenci, o saatte herhangi bir öğretmenin etüdüne yazılmışsa listede yer almaz.',
        }),
      });
      dolu.push({ teacher_id: id, kurum_id: kurumId, eksik });
    }
    if (bos.length) await etutRpc('etut_eksik_isaretle', { p_tarih: tarih, p_kayitlar: bos });
    if (!items.length) continue;
    out.ogretmen += items.length;
    // Aşama 601: rehberliğin etütleri hakkında: "<Kurum> Yönetim" adıyla gider
    if (await aktGonder(kurumId, items, deadline, out, { etutYonetim: 'hep' })) await etutRpc('etut_eksik_isaretle', { p_tarih: tarih, p_kayitlar: dolu });
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 423: etüt konusu ders öğretmenine sorulur
// Rehberlik öğretmeninin yazdığı etütlerde öğrencinin sınıfının o dersine giren öğretmen (Sınıflar ve dersler › Derse girer)
// gruptaki son etütten 1 saat sonra TEK e-posta alır; girişsiz bağlantıdan konuyu değiştirir ya da "Böyle kalsın" der.
// Yanıt vermezse rehberliğin yazdığı konu geçerlidir. 423 SQL kurulu değilse sessizce geçer.
const ETUT_KONU_GUN = 30;
const ETUT_KONU_MAX = 200;
const ETUT_NOT_MAX = 300; // Aşama 458: etüt formundaki "Öğrencilere not" ile aynı sınır
function etutKonuKey(base) {
  const b = base || linkBases()[0];
  return crypto.createHash('sha256').update(`etut-konu:${b}`).digest();
}
function etutKonuUrl(base, grup, ogretmenId) {
  const payload = b64u(JSON.stringify({ g: String(grup), t: String(ogretmenId), x: Math.floor(Date.now() / 1000) + ETUT_KONU_GUN * 86400 }));
  const sig = b64u(crypto.createHmac('sha256', etutKonuKey()).update(payload).digest());
  return `${String(base).replace(/\/+$/, '')}/?etut-konu=${payload}.${sig}`;
}
function readEtutKonuToken(token) {
  const bad = 'Bağlantı geçersiz. Bağlantıyı e-postadan eksiksiz açtığınızdan emin olun.';
  if (typeof token !== 'string' || token.length > 800 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new HttpError(400, bad);
  const [payload, sig] = token.split('.');
  const a = Buffer.from(sig);
  const imzaDogru = linkBases().some((base) => {
    const b = Buffer.from(b64u(crypto.createHmac('sha256', etutKonuKey(base)).update(payload).digest()));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (!imzaDogru) throw new HttpError(400, bad);
  let data;
  try {
    data = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    throw new HttpError(400, bad);
  }
  if (!data || !isUuid(data.g) || typeof data.t !== 'string' || !data.t) throw new HttpError(400, bad);
  if (!(Number(data.x) > Date.now() / 1000)) throw new HttpError(410, 'Bu bağlantının süresi dolmuş.');
  return { grup: data.g, ogretmenId: data.t };
}
// ----------------------------------------------------------------------------- Aşama 410: veli toplantısı randevu bağlantısı
// Bağlantı davet kimliğinden imzalanır (veritabanında kod saklanmaz): ?randevu=<kimlik 22>.<imza 22>. Davet iptal edilince,
// toplantı iptal edilince, kurum dondurulunca ya da bölüm kapanınca çalışmaz (kararı veritabanı verir). Veliye giden
// yanıtta başka öğrencinin adı yoktur; dolu saatte yalnız "Bu saat doldu, başka saat seçin." yazılır.
function randevuKey(base) {
  return crypto.createHash('sha256').update(`veli-randevu:${base || linkBases()[0]}`).digest();
}
function randevuImza(idB64, base) {
  return b64u(crypto.createHmac('sha256', randevuKey(base)).update(idB64).digest()).slice(0, 22);
}
function randevuToken(davetId) {
  const id = b64u(Buffer.from(String(davetId).replace(/-/g, ''), 'hex'));
  return `${id}.${randevuImza(id)}`;
}
function randevuOku(token) {
  const bad = 'Bağlantı geçersiz. Bağlantıyı mesajdan eksiksiz açtığınızdan emin olun.';
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22}$/.test(token)) throw new HttpError(400, bad);
  const [id, sig] = token.split('.');
  const a = Buffer.from(sig);
  const dogru = linkBases().some((base) => {
    const b = Buffer.from(randevuImza(id, base));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (!dogru) throw new HttpError(400, bad);
  const hex = Buffer.from(id.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('hex');
  if (hex.length !== 32) throw new HttpError(400, bad);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
// Aşama 451: kısa bağlantı /r/<bağlantı>; önizleme (WhatsApp, SMS, iMessage) GÖNDEREN KURUMUN adını ve logosunu gösterir.
// Eski …/?randevu= bağlantıları aynen çalışır.
const randevuUrl = (base, davetId) => `${String(base).replace(/\/+$/, '')}/r/${randevuToken(davetId)}`;
async function randevuOnizlemeAc(req, res, token) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  const vm = await veliMod();
  if (!vm || !vm.randevuOnizlemeSayfasi) return res.status(503).send('Sayfa şu an açılamıyor.');
  let davetId;
  try {
    davetId = randevuOku(token);
  } catch {
    return res.status(400).send(vm.bilgiSayfasi('', 'Bağlantı geçersiz. Bağlantıyı mesajdan eksiksiz açtığınızdan emin olun.'));
  }
  const hedef = `/?randevu=${token}`;
  let kurum = '';
  let gun = '';
  let logoUrl = '';
  try {
    const d = ((await rest(`veli_toplanti_davet?select=kurum_id,toplanti_id&id=eq.${encodeURIComponent(davetId)}`, { token: 'service' })) || [])[0];
    if (d && d.kurum_id) {
      if (await dondurma.kurumDondurulmus(okuServis, d.kurum_id)) return res.status(410).send(vm.bilgiSayfasi('', dondurma.DONDURMA_SAYFA_YAZI)); // Aşama 368
      const [brand, t] = await Promise.all([
        kurumBrandFor(d.kurum_id),
        rest(`veli_toplanti?select=tarih&id=eq.${encodeURIComponent(d.toplanti_id)}`, { token: 'service' }).catch(() => []),
      ]);
      kurum = (brand && brand.name) || '';
      if (brand && brand.logo) logoUrl = kurumLogoUrl(d.kurum_id, brand.logo) || '';
      if (t && t[0] && t[0].tarih) gun = vm.toplantiGunuTr(String(t[0].tarih));
    }
  } catch (err) {
    console.error('[randevu] önizleme', err && err.message); // önizleme bilgisi okunamazsa yine de sayfaya geçer
  }
  const adres = `${String(appUrl(req)).replace(/\/+$/, '')}/r/${token}`;
  return res.status(200).send(vm.randevuOnizlemeSayfasi({ kurum, gun, logoUrl, hedef, adres }));
}
const RANDEVU_HATA = {
  gecersiz: [410, 'Bu bağlantı artık geçerli değil. Yeni bağlantı için okulla iletişime geçin.'],
  iptal: [410, 'Bu veli toplantısı iptal edildi.'],
  kapali: [410, 'Okulunuzun randevu sayfası şu an kapalı.'],
};
async function actionRandevuGet(body) {
  const id = randevuOku(body.token);
  const r = await rest('rpc/veli_randevu_sayfa', { token: 'service', method: 'POST', body: { p_davet: id } });
  if (!r || r.hata) {
    const [k, m] = RANDEVU_HATA[(r && r.hata) || 'gecersiz'] || RANDEVU_HATA.gecersiz;
    throw new HttpError(k, m);
  }
  return { ok: true, ...r };
}
async function actionRandevuSave(body) {
  const id = randevuOku(body.token);
  const saat = Number(body.saat);
  if (!Number.isInteger(saat) || saat < 0 || saat > 23) throw new HttpError(400, 'Saat seçin.');
  let r;
  try {
    r = await rest('rpc/veli_randevu_al', { token: 'service', method: 'POST', body: { p_davet: id, p_saat: saat } });
  } catch (err) {
    const m = String((err && err.message) || '');
    if (/DOLU/.test(m)) throw new HttpError(409, 'Bu saat doldu, başka saat seçin.', { code: 'dolu' });
    if (/KAPANDI/.test(m)) throw new HttpError(409, 'Randevular kapandı. Saat değişikliği için okulu arayın.', { code: 'kapandi' });
    if (/KAPALI/.test(m)) throw new HttpError(409, 'Bu saat henüz açılmadı, başka saat seçin.', { code: 'kapali' });
    if (/GECERSIZ/.test(m)) throw new HttpError(410, RANDEVU_HATA.gecersiz[1]);
    throw err;
  }
  return { ok: true, ...r };
}
// Aşama 474: veli "Katılamayacağım" der: yer boşalır, öğretmen listede görür (isteğe bağlı kısa neden, en çok 200 harf)
async function actionRandevuBirak(body) {
  const id = randevuOku(body.token);
  const neden = clean(body.neden || '').slice(0, 200);
  let r;
  try {
    r = await rest('rpc/veli_randevu_birak', { token: 'service', method: 'POST', body: { p_davet: id, p_neden: neden } });
  } catch (err) {
    const m = String((err && err.message) || '');
    if (/KAPANDI/.test(m)) throw new HttpError(409, 'Randevular kapandı. Katılamayacaksanız okulu arayın.', { code: 'kapandi' });
    if (/GECERSIZ/.test(m)) throw new HttpError(410, RANDEVU_HATA.gecersiz[1]);
    if (err && (err.status === 404 || err.code === 'PGRST202')) throw new HttpError(503, 'Bu işlem şu an kullanılamıyor.');
    throw err;
  }
  return { ok: true, ...r };
}
// Aşama 476: veli "telefonla görüşmek istiyorum" (randevu saatinde sınıf öğretmeni arar)
async function actionRandevuTercih(body) {
  const id = randevuOku(body.token);
  let r;
  try {
    r = await rest('rpc/veli_randevu_tercih', { token: 'service', method: 'POST', body: { p_davet: id, p_telefonla: body.telefonla === true } });
  } catch (err) {
    const m = String((err && err.message) || '');
    if (/SAATYOK/.test(m)) throw new HttpError(409, 'Önce saat seçin.', { code: 'saatyok' });
    if (/KAPANDI/.test(m)) throw new HttpError(409, 'Randevular kapandı. Değişiklik için okulu arayın.', { code: 'kapandi' });
    if (/GECERSIZ/.test(m)) throw new HttpError(410, RANDEVU_HATA.gecersiz[1]);
    if (err && (err.status === 404 || err.code === 'PGRST202')) throw new HttpError(503, 'Bu işlem şu an kullanılamıyor.');
    throw err;
  }
  return { ok: true, ...r };
}
// Aşama 474: "Takvime ekle" — yalnız randevusu olan geçerli bağlantıya; dondurulmuş / kapalı kurumda verilmez (sayfa kuralı)
// Aşama 656: ÖĞRETMEN DERS PROGRAMI TAKVİMİ (iCal aboneliği). Anahtar 64 karakterlik gizli değerdir (SQL 656);
// öğretmen Derslerim'den yeniler ya da kapatır. Geçen haftadan 8 hafta ilerisine dersler (tatil yok, vekil girdiği
// ders var, yerine vekil giren ders yok). Yalnız gün, saat, sınıf ve ders; öğrenci adı YOK. Dondurulmuş kurumda kapalı.
const icalKac = (v) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').replace(/[\;,]/g, (c) => `\\${c}`).slice(0, 200);
function icalKatla(l) {
  const out = [];
  let cur = '';
  for (const ch of l) {
    if (Buffer.byteLength(cur + ch) > 73) {
      out.push(cur);
      cur = ' ' + ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n');
}
export function dersIcalMetni(t, simdi = new Date()) {
  const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  // Türkiye saati sabit UTC+3 (yaz saati yok)
  const an = (tarih, ss) => {
    const [y, a, g] = String(tarih).slice(0, 10).split('-').map(Number);
    const [h, m] = String(ss).split(':').map(Number);
    return new Date(Date.UTC(y, a - 1, g, h - 3, m || 0, 0));
  };
  const kurum = String((t && t.kurum) || 'Okul').slice(0, 80);
  const satir = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//biliredu//ders programi//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icalKac(`Derslerim · ${kurum}`)}`, 'X-WR-TIMEZONE:Europe/Istanbul',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H',
  ];
  for (const d of Array.isArray(t && t.dersler) ? t.dersler : []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.tarih || '')) || !/^\d{1,2}:\d{2}$/.test(String(d.bas || '')) || !/^\d{1,2}:\d{2}$/.test(String(d.bit || ''))) continue;
    const ad = `${d.sira}. ders · ${d.sinif || ''} · ${d.ders || ''}${d.vekil ? ' (vekil)' : ''}`;
    satir.push(
      'BEGIN:VEVENT',
      `UID:ders-${d.tarih}-${d.sira}-${String(d.class_id || '').replace(/[^A-Za-z0-9_-]/g, '')}@biliredu.com`,
      `DTSTAMP:${z(simdi)}`,
      `DTSTART:${z(an(d.tarih, d.bas))}`,
      `DTEND:${z(an(d.tarih, d.bit))}`,
      `SUMMARY:${icalKac(ad)}`,
      `LOCATION:${icalKac(kurum)}`,
      'TRANSP:OPAQUE',
      'END:VEVENT'
    );
  }
  satir.push('END:VCALENDAR');
  return satir.map(icalKatla).join('\r\n') + '\r\n';
}
async function dersIcalAc(req, res, anahtar) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'private, no-store');
  if (!/^[0-9a-f]{64}$/.test(anahtar)) return res.status(404).send('Takvim bağlantısı geçersiz.');
  let t;
  try {
    t = await rest('rpc/ders_ical_takvim', { token: 'service', method: 'POST', body: { p_anahtar: anahtar } });
  } catch {
    return res.status(503).send('Takvim şu an hazırlanamadı.');
  }
  if (!t || typeof t !== 'object') return res.status(404).send('Takvim bağlantısı kapatılmış ya da yenilenmiş. Derslerim sayfasından yeni bağlantıyı alın.');
  if (await dondurma.kurumDondurulmus(okuServis, t.kurum_id)) return res.status(410).send(dondurma.DONDURMA_SAYFA_YAZI); // Aşama 368
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline; filename="derslerim.ics"');
  return res.status(200).send(dersIcalMetni(t));
}
async function randevuIcsAc(req, res, token) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'private, no-store');
  const vm = await veliMod();
  if (!vm || !vm.randevuIcs) return res.status(503).send('Şu an hazırlanamadı.');
  let id;
  try {
    id = randevuOku(token);
  } catch {
    return res.status(400).send('Bağlantı geçersiz.');
  }
  const r = await rest('rpc/veli_randevu_sayfa', { token: 'service', method: 'POST', body: { p_davet: id } }).catch(() => null);
  if (!r || r.hata || r.saat === null || r.saat === undefined) return res.status(404).send('Randevu bulunamadı. Önce saat seçin.');
  const ics = vm.randevuIcs({ uid: id, kurum: r.kurum, toplanti: r.toplanti, tarih: r.tarih, saat: r.saat, sinif: r.sinif, url: randevuUrl(appUrl(req), id) });
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="veli-toplantisi.ics"');
  return res.status(200).send(ics);
}
/**
 * Aşama 411: seçilen velilere davet ya da hatırlatma — e-posta ve / veya SMS (WhatsApp istemcide, öğretmenin kendi
 * telefonunda). Hedefleri ve yetkiyi veritabanı çağıranın oturumuyla verir (veli_gonderim_hedefleri: yalnız seçilen
 * veliler; hatırlatmada yalnız randevusu olanlar). Tekrar önleme: davet aynı gönderim kimliğinde, hatırlatma aynı gün
 * aynı kanaldan bir kez (mail_log ONCE_EVENTS · sms_log dedupe_key). Gidenler veli başına veli_toplanti_gonderim'e yazılır.
 * Metinde öğrenci adı ve puan yok. SMS Türkçe karaktersiz ve tek parça; hatırlatma SMS'i bağlantısız (hazır metin).
 */
async function actionRandevuGonder(caller, body, req, deadline) {
  const toplanti = String(body.toplanti || '');
  const tur = body.tur === 'hatirlatma' ? 'hatirlatma' : body.tur === 'davet' ? 'davet' : '';
  const sendId = String(body.sendId || '');
  const kn = body.kanallar && typeof body.kanallar === 'object' ? body.kanallar : { eposta: true };
  const wantMail = !!kn.eposta;
  const wantSms = !!kn.sms;
  if (!isUuid(toplanti) || !tur) throw new HttpError(400, 'Toplantı ve gönderim türü eksik.');
  if (!wantMail && !wantSms) throw new HttpError(400, 'Gönderim yolu seçin.');
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(sendId)) throw new HttpError(400, 'Gönderim kimliği eksik. Sayfayı yenileyip tekrar deneyin.');
  const secim = (Array.isArray(body.secim) ? body.secim : [])
    .slice(0, 2000)
    .map((x) => ({ student_id: String((x && x.student_id) || ''), veliler: arr(x && x.veliler).map(Number).filter((n) => n >= 0 && n <= 2) }))
    .filter((x) => x.student_id && x.veliler.length);
  if (!secim.length) throw new HttpError(400, 'Veli seçin.');
  let hedefler;
  try {
    hedefler = await rest('rpc/veli_gonderim_hedefleri', { token: caller.token, method: 'POST', body: { p_toplanti: toplanti, p_secim: secim, p_tur: tur } });
  } catch (err) {
    const m = String((err && err.message) || '').replace(/^Veritabanı isteği başarısız \(\d+\): /, '');
    throw new HttpError(err && err.status === 404 ? 503 : 400, m || 'Gönderim hazırlanamadı.');
  }
  const vm = await veliMod();
  if (!vm || !vm.randevuHatirlatmaSms) throw new HttpError(503, "Sunucu dosyası eksik (api/_veli.js). Dosyayı GitHub'da api klasörüne yükleyin.");
  const sm = wantSms ? await smsMod() : null;
  if (wantSms && (!sm || !sm.smsConfigured())) throw new HttpError(503, 'SMS sağlayıcı bilgileri Vercel ayarlarında eksik; SMS gönderilemez.');
  const hat = tur === 'hatirlatma';
  const base = appUrl(req);
  const gun = vm.toplantiGunuTr;
  const bugun = istanbulToday();
  const ev = hat ? 'veli-randevu-hatirlatma' : 'veli-randevu-davet';
  const refOf = (davet, sira) => `${davet}|${sira}|${hat ? bugun : sendId}`;
  const items = [];
  const jobs = [];
  const kim = new Map(); // ref → { davet_id, sira }
  let epostasiz = 0;
  let telsiz = 0;
  for (const h of Array.isArray(hedefler) ? hedefler : []) {
    const url = randevuUrl(base, h.davet_id); // Aşama 451
    for (const v of arr(h.veliler)) {
      const ref = refOf(h.davet_id, Number(v.sira));
      kim.set(ref, { davet_id: h.davet_id, sira: Number(v.sira) });
      const bugunGitti = arr(v.bugun);
      if (wantMail && !bugunGitti.includes('eposta')) {
        const em = String((v && v.email) || '').trim().toLowerCase();
        if (!isEmail(em)) epostasiz++;
        else {
          const metin = hat ? `${vm.randevuHatirlatmaMetni(h.tarih, h.saat)}${vm.molaNotuTr ? ` ${vm.molaNotuTr(h.saat, h.mola)}`.trimEnd() : ''}` : vm.randevuDavetMetni(h.tarih); // Aşama 477: öğle arası notu
          const { html, text } = layout({
            heading: hat ? 'Veli toplantısı hatırlatması' : 'Veli toplantısı randevusu',
            intro: metin,
            rows: hat ? [['Tarih', gun(h.tarih)], ['Saat', `${vm.saatYaziTr(h.saat)} – ${vm.saatYaziTr(Number(h.saat) + 1)}`]] : [['Tarih', gun(h.tarih)]],
            buttonLabel: hat ? 'Randevuyu gör' : 'Saat seç',
            url,
            footer: 'Bu e-posta, veli olarak kayıtlı e-posta adresinize okulunuz tarafından gönderilmiştir.',
          });
          items.push({ event: ev, refId: ref, refTitle: 'Veli toplantısı', to: em, toName: clean(v.ad || v.yakinlik || 'Veli').slice(0, 120), role: 'veli', studentId: h.student_id, subject: hat ? 'Veli toplantısı randevu hatırlatması' : 'Veli toplantısı randevusu', html, text });
        }
      }
      if (wantSms && !bugunGitti.includes('sms')) {
        const ph = sm.normPhone(v && v.tel);
        if (!ph) telsiz++;
        else jobs.push({ event: ev, refId: ref, once: true, role: 'veli', phone: ph, text: hat ? vm.randevuHatirlatmaSms(h.tarih, h.saat, h.mola) : vm.randevuDavetSms(h.tarih, url, h.kapanis_at) });
      }
    }
  }
  // SMS (önce; hata olsa da e-posta devam eder)
  const basla = encodeURIComponent(new Date(Date.now() - 2000).toISOString()); // kayıt: yalnız bu çağrıda gidenler
  let smsRes = null;
  if (wantSms) {
    const e = sm.smsEnv();
    const r = jobs.length ? await sm.dispatchSms(rest, jobs) : { sent: 0, dry: 0, failed: 0, skipped: 0, limited: 0, errors: [] };
    smsRes = { live: e.live, alici: jobs.length, sent: r.sent, dry: r.dry, failed: r.failed, skipped: r.skipped, limited: r.limited, errors: (r.errors || []).slice(0, 3), telsiz };
  }
  let mailRes = { sent: 0, failed: 0, skipped: 0, remaining: 0, errors: [] };
  if (items.length) {
    const sender = await resolveSender(caller, { kisisel: true });
    mailRes = await deliver(sender, caller, items, deadline);
  }
  // gidenler veli başına kaydedilir (e-posta: mail_log "sent"; SMS: yalnız gerçek gönderim "sent")
  try {
    const refs = [...kim.keys()];
    const yaz = [];
    for (let i = 0; i < refs.length; i += 50) {
      const part = inList(refs.slice(i, i + 50));
      if (items.length)
        for (const r of (await rest(`mail_log?select=ref_id&status=eq.sent&event=eq.${ev}&created_at=gte.${basla}&ref_id=in.${part}`, { token: 'service' })) || []) yaz.push([r.ref_id, 'eposta']);
      if (jobs.length)
        for (const r of (await rest(`sms_log?select=ref_id&status=eq.sent&event=eq.${ev}&created_at=gte.${basla}&ref_id=in.${part}`, { token: 'service' })) || []) yaz.push([r.ref_id, 'sms']);
    }
    for (const [ref, kanal] of yaz) {
      const k = kim.get(ref);
      if (!k) continue;
      await rest('veli_toplanti_gonderim', {
        token: 'service',
        method: 'POST',
        body: { davet_id: k.davet_id, kurum_id: caller.kurumId || null, veli_sira: k.sira, tur, kanal, gonderen: caller.authId || null, gonderen_ad: clean(caller.name || '').slice(0, 120) },
        prefer: 'return=minimal',
      }).catch(() => {}); // aynı gün ikinci hatırlatma kaydı benzersizlikten döner; önceki turda yazılmış davet de zararsız
    }
  } catch (err) {
    console.error('[mail] veli gönderim kaydı yazılamadı', err && err.message);
  }
  return { ok: true, ...mailRes, epostasiz, sms: smsRes };
}

// ----------------------------------------------------------------------------- Aşama 456: TALEPLER
// Öğretmen talep yazar → seçilen müdür yardımcısına e-posta + SMS (yönetici izin verdiyse; varsayılan SMS açık).
// İdare karar verir → talep edene SMS; onaylanan satın alma / arıza talebi satın alma birimine e-posta (birim kurum ayarında).
// İdare "Tamamlandı" der → talep edene "teslim alabilirsiniz" SMS'i. Kayıt ve yetki veritabanındadır (sql/456); burada yalnız gönderim:
// çağıranın kimliği veritabanındaki kaydın yazanı / karar vereni ile eşleşmezse hiçbir şey gitmez. Hepsi tek seferlik (ONCE_EVENTS).
const TALEP_TUR_AD = { satin_alma: 'Satın alma', ariza: 'Arıza', ders: 'Ders çalışması', etkinlik: 'Etkinlik', gezi: 'Gezi', diger: 'Diğer' };
function talepUrunler(b) {
  return arr(b.urunler)
    .filter((u) => u && clean(u.ad))
    .slice(0, 30)
    .map((u) => `${Math.max(1, Number(u.adet) || 1)} adet ${clean(u.ad).slice(0, 120)}${clean(u.not) ? ` (${clean(u.not).slice(0, 120)})` : ''}`);
}
function talepUrlHtml(urunler) {
  if (!urunler.length) return '';
  return (
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eef0f5;border-radius:12px;border-collapse:separate;overflow:hidden;margin-top:12px">' +
    urunler.map((u, i) => `<tr><td style="padding:9px 14px;font-size:13px;color:#0f172a;${i ? 'border-top:1px solid #eef0f5' : ''}">${esc(u)}</td></tr>`).join('') +
    '</table>'
  );
}
/**
 * Onaylı satın alma / arıza talebini satın alma birimine e-postayla gönderir. Dönüş: gitti | hata | elle | ayar_yok.
 * zorla: idare "Birime gönder"e bastıysa otomatik gönderim kapalı olsa da gider.
 */
async function talepBirimeYolla({ b, id, sender, caller, deadline, baslik, eden, zumre, urunler, zorla }) {
  const bAyar = b.birim && typeof b.birim === 'object' ? b.birim : null;
  // Aşama 748 (B12-02): WhatsApp düğmesi yalnız mesajı açar; elle "Birime gönder" e-postayı yine de gönderir
  if (b.birim_at && !(zorla && b.birim_kanal === 'whatsapp')) return 'gitti';
  const adresler = bAyar ? String(bAyar.eposta || '').split(/[\s,;]+/).map((x) => x.trim()).filter((x) => isEmail(x)).slice(0, 3) : []; // Aşama 497: en çok 3 adres
  if (!bAyar || !adresler.length) return 'ayar_yok';
  if (bAyar.otomatik === false && !zorla) return 'elle';
  const satin = b.tur === 'satin_alma';
  const rows = [
    ['Talep', baslik],
    ['Zümre', zumre],
    ['Talep eden', eden],
    ['Yer', clean(b.yer)],
    ['Açıklama', clean(b.aciklama).slice(0, 600)],
    ['Onaylayan', `${clean(b.karar_rol) || 'yönetici'} ${clean(b.karar_ad)}`.trim()],
  ];
  const ur = urunler.length ? { extraHtml: talepUrlHtml(urunler), extraText: `Ürünler:\n${urunler.map((u) => `- ${u}`).join('\n')}` } : {};
  const sum = await deliver(
    sender,
    caller,
    adresler.map((adres, i) => (
      {
        event: 'talep-birim',
        refId: i === 0 ? id : `${id}|${i}`, // Aşama 497: her adres ayrı tek seferlik gönderim
        refTitle: baslik,
        to: clean(adres),
        toName: clean(bAyar.ad) || 'Satın alma birimi',
        role: 'ogretmen',
        subject: `${satin ? 'Satın alma' : 'Arıza'} talebi: ${zumre ? `${zumre} – ` : ''}${eden}`.slice(0, 160),
        ...layout({
          heading: satin ? 'Satın alma talebi' : 'Arıza giderme talebi',
          greeting: `Sayın ${clean(bAyar.ad) || 'Satın Alma Birimi'},`,
          intro: satin
            ? `${clean(b.kurum_ad)} ${zumre ? `${zumre} zümresinden ` : ''}${eden} öğretmenimizin ihtiyacı olan aşağıdaki ürünlerin alınması rica olunur.`
            : `${clean(b.kurum_ad)} ${zumre ? `${zumre} zümresinden ` : ''}${eden} öğretmenimizin bildirdiği aşağıdaki arızanın giderilmesi rica olunur.`,
          rows,
          ...ur,
          compact: true,
          footer: 'Bu e-posta biliredu Talepler bölümünden, idarenin onayıyla gönderilmiştir.',
        }),
      }
    )),
    deadline,
  );
  if ((sum.sent || 0) < 1) return 'hata';
  try {
    await rest(`talep?id=eq.${encodeURIComponent(id)}`, { token: 'service', method: 'PATCH', body: { birim_at: new Date().toISOString(), birim_kanal: 'eposta' }, prefer: 'return=minimal' });
  } catch (err) {
    console.error('[talep] birim işareti yazılamadı', err && err.message);
  }
  return 'gitti';
}
// Aşama 485: zamanlayıcı (zamanlayici=true) gönderilmemiş bildirimleri sunucudan yeniden dener; çağıran yoktur, kayıt veritabanından gelir.
const TALEP_ISARET = { yeni: 'bildirim_yeni_at', karar: 'bildirim_karar_at', tamamla: 'bildirim_tamam_at', not: 'bildirim_not_at' }; // Aşama 488: not = bilgi sorusu / yanıtı
async function talepBildirimIsaretle(id, op) {
  try {
    await rest(`talep?id=eq.${encodeURIComponent(id)}`, { token: 'service', method: 'PATCH', body: { [TALEP_ISARET[op]]: new Date().toISOString() }, prefer: 'return=minimal' });
  } catch (err) {
    console.error('[talep] bildirim işareti yazılamadı', err && err.message); // işaret yazılamazsa sonraki turda aynı mesaj tek seferlik kuralla tekrar gitmez
  }
}
// Aşama 486: anlık bildirim (Bildirim izinleri › Talepler › Anlık bildirim açıksa; sendToUsers izni kendisi denetler). Hata talebi bozmaz.
// Aşama 636: sekme = bildirimin açacağı alt sayfa ('gelen' karar verecek idare, 'taleplerim' talebi yazan)
async function talepPush(uids, title, body, tag, dedupe, deadline, sekme = 'gelen') {
  const ids = (Array.isArray(uids) ? uids : [uids]).filter(Boolean);
  if (!ids.length) return;
  try {
    const { sendToUsers, bildirimAdresi } = await import('./push.js');
    await sendToUsers(ids, { title, body, url: bildirimAdresi('#/teacher/talepler', { ui: { 'talep.sekme': sekme } }), tag }, { dedupe, deadline, policy: ['talep', 'ogretmen'] });
  } catch (err) {
    console.error('[talep] anlık bildirim gönderilemedi', err && err.message);
  }
}
async function actionTalep(caller, body, req, deadline, zamanlayici = false) {
  const op = String(body.op || '');
  const id = String(body.id || '');
  if (!['yeni', 'karar', 'tamamla', 'birim', 'not'].includes(op) || !isUuid(id)) throw new HttpError(400, 'Geçersiz istek.');
  const b = await rest('rpc/talep_bildirim_bilgi', { token: 'service', method: 'POST', body: { p_id: id } });
  if (!b || !b.id) throw new HttpError(404, 'Talep bulunamadı.');
  const tur = TALEP_TUR_AD[b.tur] || 'Talep';
  const baslik = clean(b.baslik).slice(0, 120);
  const eden = clean(b.eden_ad) || 'Öğretmen';
  const zumre = clean(b.zumre);
  const urunler = talepUrunler(b);
  const url = `${String(appUrl(req)).replace(/\/+$/, '')}/#/teacher/talepler`;
  const sender = await resolveSender(caller);
  const items = [];
  let birim = 'yok';
  if (op === 'yeni') {
    if ((!zamanlayici && b.eden_uid !== caller.authId) || b.durum !== 'bekliyor') throw new HttpError(403, 'Bu talep için bildirim gönderilemez.');
    const rows = [
      ['Talep', baslik],
      ['Tür', tur],
      ['Yer', clean(b.yer)],
      ['Tarih', b.tarih ? trDate(b.tarih) : ''],
      ['Açıklama', clean(b.aciklama).slice(0, 600)],
      ['Öncelik', b.oncelik === 'acil' ? 'ACİL' : ''], // Aşama 487
      ['Ek dosya', Number(b.ek_sayi) > 0 ? `${Number(b.ek_sayi)} dosya (talepte görünür)` : ''],
    ];
    const ur = urunler.length ? { extraHtml: talepUrlHtml(urunler), extraText: `Ürünler:\n${urunler.map((u) => `- ${u}`).join('\n')}` } : {};
    const acil = b.oncelik === 'acil'; // Aşama 487
    const devir = !!b.devir_at; // Aşama 486: devredilen talebin yeni alıcısına ayrı (tek seferlik) bildirim
    const yeniRef = devir ? `${id}|${b.devir_at}` : id;
    await talepPush(b.alici_uid, `${acil ? 'ACİL: ' : ''}${devir ? 'Size bir talep devredildi' : 'Yeni talep'}`, `${eden} · ${tur}: ${baslik}`.slice(0, 160), `talep-${id}`, `talep-yeni:${yeniRef}`, deadline);
    items.push({
      event: 'talep-yeni',
      refId: yeniRef,
      refTitle: baslik,
      to: clean(b.alici_email),
      toName: clean(b.alici_ad),
      role: 'ogretmen',
      subject: `${acil ? 'ACİL ' : ''}${devir ? 'Devredilen talep' : 'Yeni talep'}: ${tur} – ${baslik}`.slice(0, 160),
      smsText: `${acil ? 'ACİL ' : ''}${devir ? 'Devredilen talep' : 'Yeni talep'}: ${eden} - ${tur}: ${baslik.slice(0, 60)}. Onay için: ${url}`.replace(/\s+/g, ' ').slice(0, 300),
      ...layout({
        heading: devir ? 'Size bir talep devredildi' : 'Yeni talep geldi',
        greeting: clean(b.alici_ad) ? `Sayın ${clean(b.alici_ad)},` : 'Merhaba,',
        intro: `${eden}${zumre ? ` (${zumre} zümresi)` : ''} öğretmenimizin ${tur.toLocaleLowerCase('tr')} talebi ${devir ? 'size devredildi' : 'size gönderildi'}. Talebi onaylayabilir ya da reddedebilirsiniz.`,
        rows,
        ...ur,
        compact: true,
        buttonLabel: 'Talebi aç',
        url,
        footer: 'Bu e-posta biliredu Talepler bölümünden otomatik gönderilmiştir.',
      }),
    });
  } else if (op === 'karar') {
    if ((!zamanlayici && b.karar_uid !== caller.authId) || !['onaylandi', 'reddedildi'].includes(b.durum)) throw new HttpError(403, 'Bu talep için bildirim gönderilemez.');
    const onay = b.durum === 'onaylandi';
    const rol = clean(b.karar_rol) || 'yönetici';
    const kararAd = clean(b.karar_ad);
    if (onay && ['satin_alma', 'ariza'].includes(b.tur)) birim = await talepBirimeYolla({ b, id, sender, caller, deadline, baslik, eden, zumre, urunler, zorla: false });
    // 2) talep eden öğretmene
    const sms = onay
      ? `Talebiniz ${rol} ${kararAd} tarafından onaylanmıştır.${birim === 'gitti' ? ' Satın alma birimine iletildi.' : ''}`
      : `Talebiniz ${rol} ${kararAd} tarafından uygun görülmemiştir.${clean(b.karar_notu) ? ` Not: ${clean(b.karar_notu).slice(0, 80)}` : ''}`;
    await talepPush(b.eden_uid, onay ? 'Talebiniz onaylandı' : 'Talebiniz uygun görülmedi', baslik, `talep-${id}`, `talep-karar:${id}`, deadline, 'taleplerim');
    items.push({
      event: 'talep-karar',
      refId: id,
      refTitle: baslik,
      to: clean(b.eden_email),
      toName: eden,
      role: 'ogretmen',
      subject: `${onay ? 'Talebiniz onaylandı' : 'Talebiniz reddedildi'}: ${baslik}`.slice(0, 160),
      smsText: sms.slice(0, 300),
      ...layout({
        heading: onay ? 'Talebiniz onaylandı' : 'Talebiniz uygun görülmedi',
        greeting: `Merhaba ${eden},`,
        intro: onay
          ? `"${baslik}" talebiniz ${rol} ${kararAd} tarafından onaylanmıştır.${birim === 'gitti' ? ' Talebiniz satın alma birimine iletildi.' : ''}`
          : `"${baslik}" talebiniz ${rol} ${kararAd} tarafından uygun görülmemiştir.`,
        rows: [['Not', clean(b.karar_notu)]],
        compact: true,
        buttonLabel: 'Taleplerimi aç',
        url,
        footer: 'Bu e-posta biliredu Talepler bölümünden otomatik gönderilmiştir.',
      }),
    });
  } else if (op === 'birim') {
    // idare "Birime gönder": talebi kendi oturumuyla görebilen (yazan, seçilen alıcı, müdür, kurum yöneticisi) ve yazan olmayan kişi
    const gorunur = await rest(`talep?select=id&id=eq.${encodeURIComponent(id)}`, { token: caller.token });
    if (!gorunur || !gorunur[0] || b.eden_uid === caller.authId) throw new HttpError(403, 'Bu talebi birime gönderme yetkiniz yok.');
    if (!['satin_alma', 'ariza'].includes(b.tur) || !['onaylandi', 'tamamlandi'].includes(b.durum)) throw new HttpError(400, 'Yalnız onaylanmış satın alma ya da arıza talebi birime gönderilir.');
    birim = await talepBirimeYolla({ b, id, sender, caller, deadline, baslik, eden, zumre, urunler, zorla: true });
  } else if (op === 'not') {
    // Aşama 488: idarenin bilgi sorusu talebi yazana, yazanın yanıtı (ya da "arıza giderilmedi" notu) seçilen alıcıya gider
    const notlar = Array.isArray(b.notlar) ? b.notlar : [];
    const son = notlar[notlar.length - 1];
    if (!son || !b.not_at || !['bekliyor', 'onaylandi'].includes(b.durum) || (!zamanlayici && son.uid !== caller.authId)) throw new HttpError(403, 'Bu talep için bildirim gönderilemez.');
    const soru = son.k === 'i';
    const yazan = clean(son.ad) || (soru ? 'Yönetici' : eden);
    const metin = clean(son.m).slice(0, 300);
    const notRef = `${id}|${b.not_at}`;
    const hedefUid = soru ? b.eden_uid : b.alici_uid;
    const hedefAd = soru ? eden : clean(b.alici_ad);
    const baslikMetin = soru ? 'Talebiniz hakkında bilgi istendi' : 'Talebiniz için yanıt geldi';
    await talepPush(hedefUid, baslikMetin, `${baslik}: ${metin}`.slice(0, 160), `talep-${id}`, `talep-not:${notRef}`, deadline, soru ? 'taleplerim' : 'gelen');
    // Aşama 748 (B11-01): soruyu müdür / kurum yöneticisi sorduysa yanıt ona da gider (alıcı da almaya devam eder)
    const soran = !soru && isUuid(String(b.soran_uid || '')) && b.soran_uid !== b.alici_uid && b.soran_uid !== b.eden_uid ? String(b.soran_uid) : '';
    if (soran) {
      await talepPush(soran, baslikMetin, `${baslik}: ${metin}`.slice(0, 160), `talep-${id}`, `talep-not:${notRef}|s`, deadline, 'gelen');
      if (isEmail(clean(b.soran_email)))
        items.push({
          event: 'talep-not',
          refId: `${notRef}|s`,
          refTitle: baslik,
          to: clean(b.soran_email),
          toName: '',
          role: 'ogretmen',
          subject: `Sorunuza yanıt geldi: ${baslik}`.slice(0, 160),
          smsText: `${yazan} sorunuza yanıt yazdı (${baslik.slice(0, 40)}): ${metin.slice(0, 120)}`.replace(/\s+/g, ' ').slice(0, 300),
          ...layout({
            heading: 'Sorunuza yanıt geldi',
            greeting: 'Merhaba,',
            intro: `"${baslik}" talebi için sorduğunuz soruya ${yazan} yanıt yazdı.`,
            rows: [['Not', metin]],
            compact: true,
            buttonLabel: 'Talebi aç',
            url,
            footer: 'Bu e-posta biliredu Talepler bölümünden otomatik gönderilmiştir.',
          }),
        });
    }
    items.push({
      event: 'talep-not',
      refId: notRef,
      refTitle: baslik,
      to: clean(soru ? b.eden_email : b.alici_email),
      toName: hedefAd,
      role: 'ogretmen',
      subject: `${soru ? 'Talebiniz için bilgi isteniyor' : 'Talep için yanıt geldi'}: ${baslik}`.slice(0, 160),
      smsText: `${soru ? `${yazan} talebiniz için bilgi istiyor` : `${yazan} talebe yanıt yazdı`} (${baslik.slice(0, 40)}): ${metin.slice(0, 120)}`.replace(/\s+/g, ' ').slice(0, 300),
      ...layout({
        heading: baslikMetin,
        greeting: hedefAd ? `${soru ? 'Merhaba' : 'Sayın'} ${hedefAd},` : 'Merhaba,',
        intro: soru ? `"${baslik}" talebiniz için ${yazan} bir soru yazdı. Yanıtınızı Taleplerim sayfasından yazabilirsiniz.` : `"${baslik}" talebine ${yazan} yanıt yazdı.`,
        rows: [['Not', metin]],
        compact: true,
        buttonLabel: 'Talebi aç',
        url,
        footer: 'Bu e-posta biliredu Talepler bölümünden otomatik gönderilmiştir.',
      }),
    });
  } else {
    if ((!zamanlayici && b.tamam_uid !== caller.authId) || b.durum !== 'tamamlandi') throw new HttpError(403, 'Bu talep için bildirim gönderilemez.');
    const satin = b.tur === 'satin_alma';
    const teslimRef = b.tamam_at ? `${id}|${b.tamam_at}` : id; // Aşama 488: yeniden açılan arıza ikinci kez giderilince bildirim yine gider
    const sms = satin
      ? 'Satın alma talebinizdeki ürünler alınmıştır, satın alma biriminden teslim alabilirsiniz.'
      : `Bildirdiğiniz arıza giderilmiştir: ${baslik.slice(0, 80)}.`;
    await talepPush(b.eden_uid, satin ? 'Ürünler alındı' : 'Arıza giderildi', baslik, `talep-${id}`, `talep-teslim:${teslimRef}`, deadline, 'taleplerim');
    items.push({
      event: 'talep-teslim',
      refId: teslimRef,
      refTitle: baslik,
      to: clean(b.eden_email),
      toName: eden,
      role: 'ogretmen',
      subject: `${satin ? 'Satın alma talebiniz tamamlandı' : 'Arıza giderildi'}: ${baslik}`.slice(0, 160),
      smsText: sms.slice(0, 300),
      ...layout({
        heading: satin ? 'Ürünler alındı' : 'Arıza giderildi',
        greeting: `Merhaba ${eden},`,
        intro: satin
          ? `"${baslik}" satın alma talebinizdeki ürünler alınmıştır. Satın alma biriminden teslim alabilirsiniz.`
          : `"${baslik}" olarak bildirdiğiniz arıza giderilmiştir.`,
        rows: [],
        extraHtml: satin ? talepUrlHtml(urunler) : '',
        extraText: satin && urunler.length ? `Ürünler:\n${urunler.map((u) => `- ${u}`).join('\n')}` : '',
        compact: true,
        buttonLabel: 'Taleplerimi aç',
        url,
        footer: 'Bu e-posta biliredu Talepler bölümünden otomatik gönderilmiştir.',
      }),
    });
  }
  const summary = items.length ? await deliver(sender, caller, items, deadline) : { sent: 0, failed: 0, skipped: 0 };
  // Aşama 485: eksiksiz işlendiyse "gitti" işareti yazılır; hata / yarım kalma varsa işaretsiz kalır, zamanlayıcı yeniden dener
  // Aşama 748 (B15-03): onayda birim e-postası gidemediyse işaret yazılmaz; zamanlayıcı birimi yeniden dener (öğretmene giden tek seferlik, tekrarlanmaz)
  if (items.length && TALEP_ISARET[op] && !(op === 'karar' && birim === 'hata') && !(summary.notConfigured || (summary.remaining || 0) > 0 || (summary.failed || 0) > 0)) await talepBildirimIsaretle(id, op);
  return { ok: true, ...summary, birim };
}

/** Aşama 485: işareti olmayan talep bildirimlerini (3 dakikadan eski, 3 günden yeni) sunucudan yeniden gönderir. */
async function actionTalepTara(req, deadline) {
  const out = { sent: 0, failed: 0, skipped: 0, islenen: 0 };
  let list = null;
  try {
    list = await rest('rpc/talep_bildirim_bekleyen', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883' || err.code === '42P01')) return out; // 478 kurulu değil
    throw err;
  }
  for (const t of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const id = String((t && t.id) || '');
    const op = String((t && t.op) || '');
    const kurumId = String((t && t.kurum_id) || '');
    if (!isUuid(id) || !TALEP_ISARET[op] || !KURUM_ID_RE.test(kurumId)) continue;
    out.islenen++;
    try {
      const r = await actionTalep({ authId: null, name: '', email: '', kurumId }, { op, id }, req, deadline, true);
      out.sent += r.sent || 0;
      out.failed += r.failed || 0;
      out.skipped += r.skipped || 0;
    } catch (err) {
      if (err instanceof HttpError && err.status === 403) await talepBildirimIsaretle(id, op); // durum bu arada değişti: bu bildirim artık gerekmez
      else console.error('[mail] talep bildirimi tekrar denemesi hatası', err && err.message);
    }
  }
  // Aşama 486: bekleyen talep hatırlatması (aynı zamanlayıcı turunda)
  try {
    await actionTalepHatirlat(req, deadline);
  } catch (err) {
    console.error('[mail] talep hatırlatması hatası', err && err.message);
  }
  return out;
}

/**
 * Aşama 486: bekleyen talep hatırlatması (sabah 08:00'den sonra). 3 iş günü: seçilen alıcıya (talep başına bir kez);
 * 5 iş günü: müdür + kurum yöneticilerine kurum başına tek özet. Kimin ne zaman hatırlatılacağını veritabanı seçer
 * (talep_hatirlat_tara). Gönderim eksiksizse talepte işaret yazılır; yarım kalırsa sonraki turda yeniden denenir.
 */
async function actionTalepHatirlat(req, deadline) {
  const out = { sent: 0, failed: 0, skipped: 0, alici: 0, yonetici: 0 };
  if (istSaat() < AKT_SABAH_SAAT) return out;
  let r = null;
  try {
    r = await rest('rpc/talep_hatirlat_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (rpcMissing(err) || err.code === '42P01') return out; // 486 kurulu değil
    throw err;
  }
  const url = `${String(appUrl(req)).replace(/\/+$/, '')}/#/teacher/talepler`;
  const footer = 'Bu e-posta biliredu Talepler bölümünden otomatik gönderilmiştir.';
  for (const t of Array.isArray(r && r.alici) ? r.alici : []) {
    if (Date.now() > deadline) break;
    const id = String((t && t.id) || '');
    const kurumId = String((t && t.kurum_id) || '');
    if (!isUuid(id) || !KURUM_ID_RE.test(kurumId)) continue;
    const b = await rest('rpc/talep_bildirim_bilgi', { token: 'service', method: 'POST', body: { p_id: id } });
    if (!b || !b.id || b.durum !== 'bekliyor') continue;
    const tur = TALEP_TUR_AD[b.tur] || 'Talep';
    const baslik = clean(b.baslik).slice(0, 120);
    const eden = clean(b.eden_ad) || 'Öğretmen';
    const refId = `${id}|${b.devir_at || ''}`;
    const ok = await aktGonder(
      kurumId,
      [
        {
          event: 'talep-hatirlat',
          refId,
          refTitle: baslik,
          to: clean(b.alici_email),
          toName: clean(b.alici_ad),
          role: 'ogretmen',
          subject: `Onay bekleyen talep: ${tur} – ${baslik}`.slice(0, 160),
          smsText: `Onay bekleyen talep: ${eden} - ${tur}: ${baslik.slice(0, 60)}. ${url}`.replace(/\s+/g, ' ').slice(0, 300),
          ...layout({
            heading: 'Talep kararınızı bekliyor',
            greeting: clean(b.alici_ad) ? `Sayın ${clean(b.alici_ad)},` : 'Merhaba,',
            intro: `${eden} öğretmenimizin ${tur.toLocaleLowerCase('tr')} talebi 3 iş gününden uzun süredir kararınızı bekliyor. Onaylayabilir, reddedebilir ya da başka bir yöneticiye devredebilirsiniz.`,
            rows: [['Talep', baslik], ['Tür', tur]],
            compact: true,
            buttonLabel: 'Talebi aç',
            url,
            footer,
          }),
        },
      ],
      deadline,
      out,
    );
    await talepPush(b.alici_uid, 'Talep kararınızı bekliyor', `${eden} · ${baslik}`.slice(0, 160), `talep-h-${id}`, `talep-hatirlat:${refId}`, deadline);
    out.alici++;
    if (ok) await rest(`talep?id=eq.${encodeURIComponent(id)}`, { token: 'service', method: 'PATCH', body: { hatirlat1_at: new Date().toISOString() }, prefer: 'return=minimal' }).catch(() => null);
  }
  const bugun = istanbulNow().date;
  for (const g of Array.isArray(r && r.yonetici) ? r.yonetici : []) {
    if (Date.now() > deadline) break;
    const kurumId = String((g && g.kurum_id) || '');
    const liste = (Array.isArray(g && g.talepler) ? g.talepler : []).filter((x) => x && isUuid(x.id)).slice(0, 10);
    if (!KURUM_ID_RE.test(kurumId) || !liste.length) continue;
    const n = liste.length;
    const rows = liste.map((x) => [`${clean(x.eden_ad).slice(0, 40)} · ${Math.max(5, Number(x.gun) || 5)} iş günü`, clean(x.baslik).slice(0, 100)]);
    const refId = `${kurumId}|${bugun}`;
    const alicilar = (Array.isArray(g.alicilar) ? g.alicilar : []).filter((a) => a && (isEmail(a.email) || a.uid));
    const items = alicilar
      .filter((a) => isEmail(a.email))
      .map((a) => ({
        event: 'talep-yonetici-ozet',
        refId,
        refTitle: 'Bekleyen talepler',
        to: clean(a.email),
        toName: clean(a.ad),
        role: 'ogretmen',
        subject: `${n} talep 5 iş gününden uzun süredir bekliyor`,
        smsText: `${n} talep 5 iş gününden uzun süredir onay bekliyor: ${url}`.slice(0, 300),
        ...layout({
          heading: 'Bekleyen talepler',
          greeting: clean(a.ad) ? `Sayın ${clean(a.ad)},` : 'Merhaba,',
          intro: `Aşağıdaki ${n} talep 5 iş gününden uzun süredir karar bekliyor.`,
          rows,
          compact: true,
          buttonLabel: 'Talepleri aç',
          url,
          footer,
        }),
      }));
    const ok = items.length ? await aktGonder(kurumId, items, deadline, out) : true;
    await talepPush(alicilar.map((a) => a.uid), 'Bekleyen talepler', `${n} talep 5 iş gününden uzun süredir bekliyor`, `talep-y-${bugun}`, `talep-yonetici-ozet:${refId}`, deadline);
    out.yonetici++;
    if (ok) await rest(`talep?id=in.(${liste.map((x) => x.id).join(',')})`, { token: 'service', method: 'PATCH', body: { hatirlat2_at: new Date().toISOString() }, prefer: 'return=minimal' }).catch(() => null);
  }
  return out;
}


/** Aşama 412: öğretmen "Toplantı bitti" → idareye e-posta (sayılar; not metni yok). Bir kez (ONCE_EVENTS). */
async function actionVeliToplantiBitti(caller, body, deadline) {
  const id = String(body.bittiId || '');
  if (!isUuid(id)) throw new HttpError(400, 'Geçersiz kayıt.');
  const b = await rest('rpc/veli_bitti_bilgi', { token: 'service', method: 'POST', body: { p_bitti: id } });
  if (!b || b.ogretmen_id !== caller.authId) throw new HttpError(404, 'Kayıt bulunamadı.');
  if (!b.acik) return { ok: true, sent: 0, skipped: 0 };
  if (b.eposta === false) return { ok: true, sent: 0, skipped: 0 }; // Aşama 621b: okul bu e-postayı kapattı (Veli › Okul geneli › E-postalar)
  const vm = await veliMod();
  const gun = vm && vm.toplantiGunuTr ? vm.toplantiGunuTr(b.tarih) : String(b.tarih);
  const items = [];
  for (const a of arr(b.alicilar)) {
    if (!a || !isEmail(a.email)) continue;
    const { html, text } = layout({
      heading: 'Veli toplantısı: masa kapandı',
      greeting: `Sayın ${clean(a.ad) || 'Yönetici'},`,
      intro: `${clean(b.ogretmen_ad) || 'Öğretmen'} ${gun} tarihli "${clean(b.toplanti)}" toplantısında masasını kapattı.`,
      rows: [
        ['Görüşülen veli', String(Number(b.gelen) || 0)],
        ['Yazılan not', String(Number(b.not_sayisi) || 0)],
        ['İdare / rehberliğe aktarılan', String(Number(b.aktarilan) || 0)],
      ],
      buttonLabel: 'Toplantıyı aç',
      url: `${MAIN_APP_URL}/#/teacher/veli_iletisim`,
      footer: 'Not metinleri e-postaya konmaz; biliredu Veli İletişimi sayfasında okunur.',
    });
    items.push({ event: 'veli-toplanti-bitti', refId: id, refTitle: 'Veli toplantısı', to: a.email, toName: clean(a.ad).slice(0, 120), role: 'ogretmen', subject: `Veli toplantısı: ${clean(b.ogretmen_ad)} masasını kapattı`, html, text });
  }
  if (!items.length) return { ok: true, sent: 0, skipped: 0 };
  const sender = await kurumSender({ kurumId: b.kurum_id, name: caller.name, email: caller.email });
  return { ok: true, ...(await deliver(sender, caller, items, deadline)) };
}

/** Öğretmen / idare: seçilen öğrencilerin randevu bağlantıları (yetkiyi veritabanı çağıranın oturumuyla denetler) */
async function actionRandevuLinkler(caller, body, req) {
  const toplanti = String(body.toplanti || '');
  const ogrenciler = Array.isArray(body.ogrenciler) ? body.ogrenciler.map(String).filter(Boolean).slice(0, 2000) : [];
  if (!isUuid(toplanti) || !ogrenciler.length) throw new HttpError(400, 'Toplantı ve öğrenci seçin.');
  let rows;
  try {
    rows = await rest('rpc/veli_davet_hazirla', { token: caller.token, method: 'POST', body: { p_toplanti: toplanti, p_ogrenciler: ogrenciler } });
  } catch (err) {
    const m = String((err && err.message) || '').replace(/^Veritabanı isteği başarısız \(\d+\): /, '');
    throw new HttpError(err && err.status === 404 ? 503 : 400, m || 'Bağlantı hazırlanamadı.');
  }
  const base = appUrl(req);
  return {
    ok: true,
    linkler: (Array.isArray(rows) ? rows : []).map((r) => ({ student_id: r.student_id, davet_id: r.davet_id, url: randevuUrl(base, r.davet_id) })), // Aşama 451
  };
}

// Aşama 453: etüt KAYDEDİLİRKEN seçilen etüt öğretmen(ler)inin adı (etüdü yazan rehberlik değil); etüt id -> ad listesi
async function etutOgretmenAdlari(etutIds) {
  const out = new Map();
  if (!etutIds.length) return out;
  let rows = [];
  try {
    rows = await rest(`etuts?select=id,notes,etut_teacher_id,etut_teacher_ids&id=in.${inList(etutIds)}`, { token: 'service' });
  } catch {
    return out;
  }
  const adCache = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const v = etutView(row);
    const adlar = [];
    for (const tid of v.teacherIds) {
      if (!adCache.has(tid)) {
        let ad = '';
        try {
          const t = await resolveEtutTeacher(tid, null);
          ad = clean(t && t.name);
        } catch {}
        adCache.set(tid, ad);
      }
      const ad = adCache.get(tid) || (v.teacherIds.length === 1 ? clean(v.teacherName) : '');
      if (ad && !adlar.includes(ad)) adlar.push(ad);
    }
    out.set(String(row.id), adlar);
  }
  return out;
}

async function actionEtutKonuTara(req, deadline) {
  const em = await etutMailMod(); // Aşama 468
  const out = { grup: 0, sent: 0, failed: 0, skipped: 0 };
  const list = await etutRpc('etut_konu_tara', {});
  const url = appUrl(req);
  for (const g of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const kurumId = String((g && g.kurum_id) || '');
    const o = (g && g.ogretmen) || {};
    const r = (g && g.rehber) || {};
    const etutler = (Array.isArray(g && g.etutler) ? g.etutler : []).filter((e) => e && e.id);
    if (!KURUM_ID_RE.test(kurumId) || !o.id || !etutler.length) continue;
    const grup = crypto.randomUUID();
    const ders = clean(g.ders);
    const rehberAd = clean(r.ad) || 'Rehberlik öğretmeni';
    // Aşama 453: her etüt kendi kartında: gün-saat, konu, sınıf ve öğrenci sayısı, öğrenciler (küçük yazı), etüt öğretmeni (etüt kaydedilirken seçilen)
    const ogrtAdlari = await etutOgretmenAdlari(etutler.slice(0, 40).map((e) => String(e.id)));
    const kisaAd = (x) => clean(x).toLocaleLowerCase('tr').replace(/(^|[\s.'-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('tr'));
    const kartlar = etutler.slice(0, 40).map((e) => {
      const siniflar = (Array.isArray(e.siniflar) ? e.siniflar : []).map(clean).filter(Boolean).join(', ');
      const ogr = (Array.isArray(e.ogrenciler) ? e.ogrenciler : []).map(kisaAd).filter(Boolean);
      const zaman = trDate(e.tarih, clean(e.saat) || undefined).replace(/ \d{4} /, ' ').replace(', saat ', ' · ');
      const ogrt = (ogrtAdlari.get(String(e.id)) || []).join(', ');
      return { zaman, ogrt, konu: clean(e.konu) || '-', ozet: `${siniflar ? `${siniflar} · ` : ''}${ogr.length} öğrenci`, ogr: ogr.join(', ') };
    });
    const extraHtml =
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eef0f5;border-radius:12px;border-collapse:separate;overflow:hidden">' +
      kartlar
        .map(
          (k, i) =>
            `<tr><td style="padding:12px 14px;${i ? 'border-top:1px solid #eef0f5' : ''}">` +
            `<div style="font-size:12px;color:#64748b;margin-bottom:3px">${esc(k.zaman)}</div>` +
            `<div style="font-size:14px;font-weight:700;line-height:1.4;color:#0f172a">${esc(k.konu)}</div>` +
            `<div style="font-size:12px;font-weight:600;color:#1f2a44;margin-top:4px">${esc(k.ozet)}</div>` +
            (k.ogr ? `<div style="font-size:12px;line-height:1.55;color:#475569;margin-top:2px">${esc(k.ogr)}</div>` : '') +
            (k.ogrt ? `<div style="font-size:12px;color:#64748b;margin-top:6px">Etüt öğretmeni: <span style="font-weight:600;color:#334155">${esc(k.ogrt)}</span></div>` : '') +
            '</td></tr>',
        )
        .join('') +
      '</table>';
    const extraText = kartlar.map((k) => `- ${k.zaman}\n  Konu: ${k.konu}\n  ${k.ozet}${k.ogr ? `: ${k.ogr}` : ''}${k.ogrt ? `\n  Etüt öğretmeni: ${k.ogrt}` : ''}`).join('\n\n');
    const fazla = etutler.length > 40 ? ` (+${etutler.length - 40} etüt daha)` : '';
    // Aşama 729: aynı gün ve saatte birden çok etüt varsa öğrencilerin yeri sayfada değiştirilebilir
    const saatler = etutler.map((e) => `${e.tarih}|${clean(e.saat)}`);
    const tasimaCumle = new Set(saatler).size < saatler.length ? ' Aynı saatteki etütler arasında öğrencilerin yerini de değiştirebilirsiniz.' : '';
    const items = [
      {
        event: 'etut-konu-onay',
        refId: grup,
        refTitle: `${ders} etüt konuları – ${rehberAd}`,
        to: clean(o.email),
        toName: clean(o.ad),
        role: 'ogretmen',
        // Aşama 468: kısa ve ayırt edici konu satırı + gizli önizleme
        subject: em
          ? `Etüt konusu · ${etutler.length} ${ders} etüdü · ${em.kisaAd(rehberAd)}`.slice(0, 120)
          : `${rehberAd} ${etutler.length} ${ders} etüdü yazdı – konuyu değiştirmek ister misiniz?`.slice(0, 160),
        ...layout({
          heading: 'Etüt konusunu değiştirmek ister misiniz?',
          onizleme: em ? 'Konuları gözden geçirin; değiştirmezseniz yazılan konu geçerli olur' : '',
          greeting: clean(o.ad) ? `Merhaba ${clean(o.ad)},` : 'Merhaba,',
          intro: `${rehberAd}, dersine girdiğiniz sınıflara aşağıdaki ${ders} etütlerini yazdı.${fazla} Konuyu değiştirebilir ya da "Böyle kalsın" diyebilirsiniz; işlem yapmazsanız yazılan konu geçerli olur.${tasimaCumle}`,
          compact: true,
          extraHtml,
          extraText,
          buttonLabel: 'Konuları gör ve değiştir',
          url: etutKonuUrl(url, grup, o.id),
          footer: 'Bağlantı giriş gerektirmez; yalnız size gönderilmiştir, kimseyle paylaşmayın. Etüt gününe kadar değişiklik yapılabilir.',
        }),
      },
    ];
    out.grup++;
    if (await aktGonder(kurumId, items, deadline, out, { etutYonetim: 'hep' })) { // Aşama 634: etüt konusu e-postası "<Kurum> Yönetim" adıyla
      await etutRpc('etut_konu_isaretle', {
        p_grup: grup,
        p_kurum: kurumId,
        p_ogretmen: String(o.id),
        p_rehber: r.id ? String(r.id) : null,
        p_ders: ders,
        p_etutler: etutler.map((e) => ({ id: String(e.id), konu: clean(e.konu) })),
      });
    }
  }
  return out;
}
async function loadEtutKonu(token) {
  const { grup, ogretmenId } = readEtutKonuToken(token);
  const kayitlar = await rest(
    `etut_konu_onay?select=etut_id,kurum_id,rehber_id,ders,eski_konu,yeni_konu,durum,yanit_at&grup=eq.${grup}&ogretmen_id=eq.${encodeURIComponent(ogretmenId)}`,
    { token: 'service' },
  );
  if (!kayitlar || !kayitlar.length) throw new HttpError(404, 'Bu bağlantıdaki etütler bulunamadı.');
  if (await dondurma.ogretmenDondurulmus(okuServis, ogretmenId)) throw new HttpError(410, dondurma.DONDURMA_SAYFA_YAZI);
  const kurumId = String(kayitlar[0].kurum_id || '');
  const ids = kayitlar.map((k) => String(k.etut_id));
  // Aşama 458: user_notes = etüt formundaki "Öğrencilere not"; zümre/ders öğretmeni bu sayfada düzenleyebilir
  // Aşama 729: yer (location) ve yoklama durumu öğrenci taşıması için okunur
  const etutRows = await rest(`etuts?select=id,subject,topic,date,time,location,assigned_student_ids,user_notes,attendance_taken_by&id=in.${inList(ids)}`, { token: 'service' });
  const siniflar = await rest(
    `sinif_ders_ogretmen?select=class_id&teacher_id=eq.${encodeURIComponent(ogretmenId)}&kurum_id=eq.${encodeURIComponent(kurumId)}`,
    { token: 'service' },
  );
  const sinifSet = new Set((siniflar || []).map((s) => String(s.class_id)));
  const ogrIds = Array.from(new Set((etutRows || []).flatMap((e) => (Array.isArray(e.assigned_student_ids) ? e.assigned_student_ids.map(String) : []))));
  const ogrenciler = (await studentsByIds(ogrIds, 'service')).filter((s) => sinifSet.has(String(s.class_id)));
  const ogrMap = new Map(ogrenciler.map((s) => [String(s.id), s]));
  const ogretmen = await resolveEtutTeacher(ogretmenId, null);
  const rehberId = kayitlar[0].rehber_id ? String(kayitlar[0].rehber_id) : '';
  const rehber = rehberId ? await resolveEtutTeacher(rehberId, null) : null;
  const today = istanbulToday();
  const byId = new Map((etutRows || []).map((e) => [String(e.id), e]));
  // Aşama 729: taşıma kayıtları (SQL kurulu değilse taşıma kapalı) ve yoklaması alınmış etütler
  let tasimaKayit = null;
  try {
    tasimaKayit = await rest(
      `etut_tasima?select=id,student_id,kaynak_etut,hedef_etut,created_at&grup=eq.${grup}&ogretmen_id=eq.${encodeURIComponent(ogretmenId)}&geri_alindi_at=is.null&order=created_at.desc&limit=200`,
      { token: 'service' },
    );
  } catch {
    tasimaKayit = null;
  }
  const yoklamali = new Set();
  if (tasimaKayit) {
    const y = await rest(`etut_yoklama?select=etut_id&etut_id=in.${inList(ids)}`, { token: 'service' });
    for (const r of y || []) yoklamali.add(String(r.etut_id));
  }
  const simdi = istanbulNow();
  const tasinabilir = (e) => {
    if (!tasimaKayit || e.attendance_taken_by || yoklamali.has(String(e.id))) return false;
    const d = String(e.date || '').slice(0, 10);
    if (d !== simdi.date) return d > simdi.date;
    const m = /^\s*(\d{1,2})[:.](\d{2})/.exec(String(e.time || ''));
    return !!m && +m[1] * 60 + +m[2] > simdi.minutes; // SQL etut729_baslangic ile aynı kural
  };
  // Aşama 469: sayfada etüt öğretmeni (etüt kaydedilirken seçilen) ve "3. ders" (kurumun Ders saatleri ayarından); hata olursa sayfa yine açılır
  let ogrtAdlari = new Map();
  let dersSaatleri = [];
  let em = null;
  try {
    em = await etutMailMod();
    dersSaatleri = em ? await kurumDersSaatleri(kurumId) : [];
    ogrtAdlari = await etutOgretmenAdlari(ids.slice(0, 100));
  } catch (err) {
    console.error('[mail] etüt konusu sayfası öğretmen/ders saati hazırlanamadı', err && err.message);
  }
  const etutler = kayitlar
    .map((k) => {
      const e = byId.get(String(k.etut_id));
      if (!e) return null;
      const ogr = (Array.isArray(e.assigned_student_ids) ? e.assigned_student_ids : []).map((id) => ogrMap.get(String(id))).filter(Boolean);
      return {
        id: String(e.id),
        ders: clean(e.subject),
        konu: clean(e.topic),
        ogretmenler: ogrtAdlari.get(String(e.id)) || [],
        dersNo: em ? em.dersNo(dersSaatleri, e.time) : 0,
        not: clean(e.user_notes),
        tarih: String(e.date || ''),
        saat: clean(e.time),
        durum: k.durum,
        yanitAt: k.yanit_at || null,
        acik: String(e.date || '') >= today,
        yer: clean(e.location), // Aşama 729
        tasinabilir: tasinabilir(e), // Aşama 729: başlamadı + yoklama yok + SQL kurulu
        ogrenciler: ogr.map((s) => ({ id: String(s.id), ad: clean(s.name), sinif: clean(s.class_name) })).sort((a, b) => a.ad.localeCompare(b.ad, 'tr')),
      };
    })
    .filter(Boolean)
    .sort((a, b) => (a.tarih + a.saat).localeCompare(b.tarih + b.saat));
  // Aşama 729: bu bağlantıyla yapılmış, geri alınmamış taşımalar (öğrenci adı yalnız öğretmenin görebildiği öğrencilerden)
  const eById = new Map(etutler.map((e) => [e.id, e]));
  const tasimalar = (tasimaKayit || [])
    .map((t) => {
      const o = ogrMap.get(String(t.student_id));
      const kaynak = eById.get(String(t.kaynak_etut));
      const hedef = eById.get(String(t.hedef_etut));
      if (!o || !kaynak || !hedef) return null;
      return {
        id: String(t.id),
        ogrenci: clean(o.name),
        ogrenciId: String(o.id),
        kaynak: kaynak.id,
        hedef: hedef.id,
        geriAlinabilir: kaynak.tasinabilir && hedef.tasinabilir && hedef.ogrenciler.some((x) => x.id === String(o.id)),
      };
    })
    .filter(Boolean);
  return { grup, ogretmenId, kurumId, kayitlar, etutler, ogretmen, rehber, tasimaVar: !!tasimaKayit, tasimalar };
}
async function actionEtutKonuGet(body) {
  const c = await loadEtutKonu(body.token);
  return {
    ok: true,
    ogretmen: (c.ogretmen && clean(c.ogretmen.name)) || '',
    rehber: (c.rehber && clean(c.rehber.name)) || 'Rehberlik öğretmeni',
    ders: clean(c.kayitlar[0].ders),
    etutler: c.etutler,
    tasimaVar: c.tasimaVar, // Aşama 729
    tasimalar: c.tasimalar,
  };
}
async function actionEtutKonuSave(body, req, deadline) {
  const c = await loadEtutKonu(body.token);
  const kararlar = body.kararlar && typeof body.kararlar === 'object' && !Array.isArray(body.kararlar) ? body.kararlar : {};
  const byId = new Map(c.etutler.map((e) => [e.id, e]));
  const now = new Date().toISOString();
  const degisen = [];
  let kaydedilen = 0;
  let notKaydedilen = 0;
  for (const [id, k] of Object.entries(kararlar)) {
    const e = byId.get(String(id));
    if (!e || !k || typeof k !== 'object') continue;
    if (!e.acik) throw new HttpError(409, `${trDate(e.tarih)} tarihli etüdün günü geçti; konusu ve notu artık değiştirilemez.`);
    // Aşama 458: öğrencilere not (isteğe bağlı; boş gönderilirse not silinir). Konu kararından bağımsız kaydedilir.
    if (typeof k.not === 'string') {
      const not = k.not.replace(/\s+/g, ' ').trim();
      if (not.length > ETUT_NOT_MAX) throw new HttpError(400, `Not en fazla ${ETUT_NOT_MAX} karakter olabilir.`);
      if (not !== e.not) {
        await rest(`etuts?id=eq.${encodeURIComponent(e.id)}`, { token: 'service', method: 'PATCH', body: { user_notes: not }, prefer: 'return=minimal' });
        notKaydedilen++;
      }
    }
    if (k.durum === 'kaldi') {
      await rest(`etut_konu_onay?etut_id=eq.${encodeURIComponent(e.id)}&ogretmen_id=eq.${encodeURIComponent(c.ogretmenId)}&grup=eq.${c.grup}`, {
        token: 'service',
        method: 'PATCH',
        body: { durum: 'kaldi', yanit_at: now },
        prefer: 'return=minimal',
      });
      kaydedilen++;
      continue;
    }
    if (k.durum !== 'degisti') continue;
    const konu = String(k.konu == null ? '' : k.konu).replace(/\s+/g, ' ').trim();
    if (!konu) throw new HttpError(400, 'Yeni konu boş olamaz.');
    if (konu.length > ETUT_KONU_MAX) throw new HttpError(400, `Konu en fazla ${ETUT_KONU_MAX} karakter olabilir.`);
    if (konu === e.konu) {
      await rest(`etut_konu_onay?etut_id=eq.${encodeURIComponent(e.id)}&ogretmen_id=eq.${encodeURIComponent(c.ogretmenId)}&grup=eq.${c.grup}`, {
        token: 'service',
        method: 'PATCH',
        body: { durum: 'kaldi', yanit_at: now },
        prefer: 'return=minimal',
      });
      kaydedilen++;
      continue;
    }
    await rest(`etuts?id=eq.${encodeURIComponent(e.id)}`, { token: 'service', method: 'PATCH', body: { topic: konu }, prefer: 'return=minimal' });
    await rest(`etut_konu_onay?etut_id=eq.${encodeURIComponent(e.id)}&ogretmen_id=eq.${encodeURIComponent(c.ogretmenId)}&grup=eq.${c.grup}`, {
      token: 'service',
      method: 'PATCH',
      body: { durum: 'degisti', yeni_konu: konu, yanit_at: now },
      prefer: 'return=minimal',
    });
    degisen.push({ ...e, eski: e.konu, konu });
    kaydedilen++;
  }
  // Aşama 729: öğrenci taşımaları (aynı gün + saat + ders); hepsi birlikte olur ya da hiçbiri olmaz
  const tasinan = await etutTasimalariUygula(c, body.tasimalar, kaydedilen + notKaydedilen > 0);
  if (!kaydedilen && !notKaydedilen && !tasinan.length) throw new HttpError(400, 'Kaydedilecek seçim yok.');
  for (const t of tasinan) await etutTasimaPush(t.ogrenciId, t.hedef, `etut-tasi:${t.id}`, deadline);
  // Değişen konu ve taşınan öğrenciler rehberlik öğretmenine bildirilir (e-posta gitmese de kayıt yapılmıştır)
  await etutKonuRehbereYaz(c, req, deadline, now, [
    ...degisen.slice(0, 40).map((d) => [trDate(d.tarih, d.saat || undefined), `${d.eski || '-'} → ${d.konu}`]),
    ...tasinan.slice(0, 40).map((t) => [trDate(t.kaynak.tarih, t.kaynak.saat || undefined), `${t.ogrenci}: ${etutAdi(t.kaynak)} → ${etutAdi(t.hedef)}`]),
  ], { konu: degisen.length, tasima: tasinan.length });
  return { ok: true, saved: kaydedilen, changed: degisen.length, notes: notKaydedilen, moved: tasinan.length };
}
// ----------------------------------------------------------------------------- Aşama 729: etüt konusu sayfasından öğrenci taşıma
const etutAdi = (e) => `${e.ogretmenler.join(', ') || 'Etüt'}${e.yer ? ` (${e.yer})` : ''}`;
async function etutTasimalariUygula(c, liste, baskaKayitVar) {
  if (liste === undefined || liste === null) return [];
  if (!Array.isArray(liste) || liste.length > 100) throw new HttpError(400, 'Taşıma listesi geçersiz.');
  if (!liste.length) return [];
  if (!c.tasimaVar) throw new HttpError(409, 'Öğrenci taşıma bu sistemde henüz açık değil.');
  const byId = new Map(c.etutler.map((e) => [e.id, e]));
  const istek = [];
  const satirlar = [];
  for (const t of liste) {
    const kaynak = byId.get(String((t && t.kaynak) || ''));
    const hedef = byId.get(String((t && t.hedef) || ''));
    const ogr = kaynak && kaynak.ogrenciler.find((o) => o.id === String((t && t.ogrenci) || ''));
    if (!kaynak || !hedef || !ogr || kaynak.id === hedef.id) throw new HttpError(400, 'Taşınacak öğrenci ya da etüt bulunamadı; sayfayı yenileyin.');
    if (kaynak.tarih !== hedef.tarih || kaynak.saat !== hedef.saat) throw new HttpError(400, 'Öğrenci yalnız aynı saatteki etütler arasında taşınabilir.');
    if (!kaynak.tasinabilir || !hedef.tasinabilir) throw new HttpError(409, 'Etüt başladı ya da yoklaması alındı; öğrencilerin yeri artık değiştirilemez.');
    istek.push({ ogrenci: ogr.id, kaynak: kaynak.id, hedef: hedef.id });
    satirlar.push({ ogrenci: ogr.ad, ogrenciId: ogr.id, kaynak, hedef });
  }
  const r = await rest('rpc/etut_ogrenci_tasi', { token: 'service', method: 'POST', body: { p_grup: c.grup, p_ogretmen: c.ogretmenId, p_tasimalar: istek } });
  if (!r || !r.ok) {
    const hata = clean(r && r.hata) || 'Öğrenciler taşınamadı.';
    throw new HttpError(409, baskaKayitVar ? `Konu ve notlar kaydedildi; taşıma yapılamadı: ${hata}` : hata);
  }
  const idler = Array.isArray(r.tasimalar) ? r.tasimalar : [];
  return satirlar.map((s, i) => ({ ...s, id: String((idler[i] && idler[i].id) || '') }));
}
async function etutTasimaPush(ogrenciId, hedef, dedupe, deadline) {
  try {
    const { sendToUsers, studentAuthIds } = await import('./push.js');
    const uids = await studentAuthIds([ogrenciId]);
    if (!uids.length) return;
    const zaman = trDate(hedef.tarih, hedef.saat || undefined).replace(/ \d{4} /, ' ').replace(', saat ', ' · ');
    await sendToUsers(
      uids,
      { title: 'Etüdün değişti', body: `${zaman} ${hedef.ders} etüdün artık: ${etutAdi(hedef)}`.slice(0, 180), url: '/#/student/etuts', tag: `etut-${hedef.id}` },
      { dedupe, deadline, policy: ['etut', 'ogrenci'] },
    );
  } catch (err) {
    console.error('[mail] etüt taşıma bildirimi hatası', err && err.message);
  }
}
async function etutKonuRehbereYaz(c, req, deadline, now, rows, { konu = 0, tasima = 0, geriAlindi = false }) {
  if (!rows.length || !c.rehber || !isEmail(c.rehber.email) || !KURUM_ID_RE.test(c.kurumId)) return;
  try {
    const ogrAd = (c.ogretmen && clean(c.ogretmen.name)) || 'Ders öğretmeni';
    const yalnizKonu = !tasima && !geriAlindi;
    const items = [
      {
        event: 'etut-konu-degisti',
        refId: `${c.grup}|${now}`,
        refTitle: `${yalnizKonu ? 'Etüt konusu değişti' : 'Etütte değişiklik'} – ${ogrAd}`,
        to: c.rehber.email,
        toName: clean(c.rehber.name),
        role: 'ogretmen',
        subject: geriAlindi
          ? `${ogrAd} bir öğrenci taşımasını geri aldı`
          : yalnizKonu
            ? `${ogrAd} ${konu} etüdün konusunu değiştirdi`
            : `${ogrAd} etütlerde değişiklik yaptı${tasima ? ` (${tasima} öğrenci taşındı)` : ''}`,
        ...layout({
          heading: yalnizKonu ? 'Etüt konusu değişti' : 'Etütte değişiklik',
          greeting: clean(c.rehber.name) ? `Merhaba ${clean(c.rehber.name)},` : 'Merhaba,',
          intro: geriAlindi
            ? `${ogrAd}, aşağıdaki öğrenciyi eski etüdüne geri aldı.`
            : yalnizKonu
              ? `${ogrAd}, yazdığınız etütlerden aşağıdakilerin konusunu değiştirdi. Yeni konu etüde kaydedildi.`
              : `${ogrAd}, yazdığınız etütlerde aşağıdaki değişiklikleri yaptı. Değişiklikler etütlere kaydedildi.`,
          rows,
          buttonLabel: 'Etütlere git',
          url: appUrl(req),
        }),
      },
    ];
    await aktGonder(c.kurumId, items, deadline, { sent: 0, failed: 0, skipped: 0 }, { etutYonetim: 'hep' }); // Aşama 634
  } catch (err) {
    console.error('[mail] etüt konusu değişti bildirimi hatası', err && err.message);
  }
}
async function actionEtutKonuGeriAl(body, req, deadline) {
  const c = await loadEtutKonu(body.token);
  const t = c.tasimalar.find((x) => x.id === String(body.id || ''));
  if (!t) throw new HttpError(404, 'Taşıma kaydı bulunamadı; sayfayı yenileyin.');
  if (!t.geriAlinabilir) throw new HttpError(409, 'Etüt başladı ya da yoklaması alındı; bu taşıma artık geri alınamaz.');
  const r = await rest('rpc/etut_tasima_geri_al', { token: 'service', method: 'POST', body: { p_grup: c.grup, p_ogretmen: c.ogretmenId, p_id: t.id } });
  if (!r || !r.ok) throw new HttpError(409, clean(r && r.hata) || 'Taşıma geri alınamadı.');
  const byId = new Map(c.etutler.map((e) => [e.id, e]));
  const kaynak = byId.get(t.kaynak);
  const hedef = byId.get(t.hedef);
  await etutTasimaPush(t.ogrenciId, kaynak, `etut-tasi-geri:${t.id}`, deadline);
  const now = new Date().toISOString();
  await etutKonuRehbereYaz(c, req, deadline, now, [[trDate(kaynak.tarih, kaynak.saat || undefined), `${t.ogrenci}: ${etutAdi(hedef)} → ${etutAdi(kaynak)}`]], { geriAlindi: true });
  return { ok: true };
}

// ----------------------------------------------------------------------------- Aşama 221: geciken DERS yoklaması
// Ders bitiminden kurumun "gecikme dakikası" (vars. 40) sonra yoklaması alınmamış dersler veritabanında
// (ders_gecikme_tara) kaydedilir; burada kurum başına TEK e-posta ile idareye bildirilir. Her ders bir kez bildirilir
// (ders_gecikme_isaretle). Alıcılar kurum ayarındaki "Yoklama uyarı e-postaları", boşsa Müdür Yardımcıları.
// 217/221 SQL kurulu değilse sessizce geçer.
// Aşama 459: kurumun uyarı listesi BOŞKEN (alıcılar Müdür Yardımcıları) her Müdür Yardımcısına yalnız takip ettiği düzeyler
// (sql/459 takip_alici_suzgec). Dönüş { eposta: [kimlik] } yalnız düzeyi sınırlı alıcılar için; listede olmayan alıcı hepsini
// alır. Hiçbir Müdür Yardımcısının takip etmediği düzeyin kaydı herkese gider. SQL kurulu değilse ya da okunamazsa süzgeç yok.
async function takipSuzgec(kurumId, tur, ids, alicilar) {
  if (!KURUM_ID_RE.test(String(kurumId || '')) || !ids.length || !alicilar.length) return {};
  try {
    const r = await rest('rpc/takip_alici_suzgec', { token: 'service', method: 'POST', body: { p_kurum: kurumId, p_tur: tur, p_ids: ids, p_alicilar: alicilar } });
    return r && typeof r === 'object' && !Array.isArray(r) ? r : {};
  } catch {
    return {};
  }
}
const takipKimlikler = (suz, to) => (Array.isArray(suz[to]) ? new Set(suz[to].map(String)) : null); // null = bütün kayıtlar

async function actionDersYoklamaGecikme(req, deadline) {
  const out = { kurum: 0, ders: 0, sent: 0, failed: 0, skipped: 0, noRecipient: 0 };
  let list = null;
  try {
    list = await rest('rpc/ders_gecikme_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883')) return out; // 221 kurulu değil
    throw err;
  }
  try {
    await rest('rpc/ders_gecikme_temizle', { token: 'service', method: 'POST', body: {} });
  } catch {}
  if (await ozetSqlKurulu()) return out; // Aşama 501: ders yoklama özeti (günde iki) devrede; anlık e-posta yok, ekrandaki geciken listesi sürer
  const url = appUrl(req);
  for (const k of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const dersler = Array.isArray(k && k.dersler) ? k.dersler : [];
    const ids = dersler.map((d) => String(d.id)).filter(isUuid);
    if (!ids.length) continue;
    out.kurum++;
    out.ders += ids.length;
    const alicilar = Array.from(new Set((Array.isArray(k.alicilar) ? k.alicilar : []).map((a) => String(a || '').trim().toLowerCase()).filter(isEmail))).slice(0, 5);
    if (!alicilar.length) {
      // Alıcı yoksa her 10 dakikada yeniden denenmesin: işaretlenir (ekranda geciken olarak görünmeye devam eder)
      out.noRecipient += ids.length;
      await rest('rpc/ders_gecikme_isaretle', { token: 'service', method: 'POST', body: { p_ids: ids, p_alicilar: [] } });
      continue;
    }
    const tarih = String((dersler[0] && dersler[0].tarih) || '');
    const satir = (d) => {
      const ogr = (Array.isArray(d.teacher_adlari) ? d.teacher_adlari : []).map(clean).filter(Boolean).join(', ') || 'Öğretmen yazılı değil';
      const saat = clean(d.bas) ? ` (${clean(d.bas)}${clean(d.bit) ? `–${clean(d.bit)}` : ''})` : '';
      return [`${clean(d.class_ad)} · ${Number(d.sira) || ''}. ders${saat}`, `${clean(d.ders)} — ${ogr}`];
    };
    // Aşama 459: her alıcı kendi dersleriyle (takip ettiği düzeyler); payına ders düşmeyen alıcıya e-posta gitmez
    const suz = await takipSuzgec(String(k.kurum_id || ''), 'gecikme', ids, alicilar);
    const items = [];
    for (const to of alicilar) {
      const izinli = takipKimlikler(suz, to);
      const benim = izinli ? dersler.filter((d) => izinli.has(String(d.id))) : dersler;
      if (!benim.length) continue;
      const rows = benim.slice(0, 40).map(satir);
      const fazla = benim.length > 40 ? benim.length - 40 : 0;
      const subject = `Yoklama alınmadı: ${benim.length} ders – ${trDate(tarih)}`;
      const benimIds = benim.map((d) => String(d.id));
      const refId = `${k.kurum_id}|${tarih}|${crypto.createHash('sha1').update(benimIds.sort().join(',')).digest('hex').slice(0, 16)}`;
      items.push({
        event: 'ders-yoklama-gecikme',
        refId,
        refTitle: `Ders yoklaması – ${tarih}`,
        to,
        toName: '',
        role: 'ogretmen',
        subject,
        ...layout({
          heading: 'Ders yoklaması alınmadı',
          greeting: 'Merhaba,',
          intro: `Aşağıdaki derslerin bitiminden ${Number(k.gecikme_dk) || 40} dakika geçti, yoklamaları henüz alınmadı.${fazla ? ` (+${fazla} ders daha)` : ''}`,
          rows,
          buttonLabel: 'Sisteme git',
          url,
          footer: 'Her ders için yalnız bir kez bildirilir. Alıcıları Yönetim › Ders programı › Ders saatleri bölümünden değiştirebilirsiniz.',
        }),
      });
    }
    const owner = { authId: null, name: '', email: '', kurumId: String(k.kurum_id || '') || null };
    const sender = await resolveSender(owner);
    const summary = await deliver(sender, owner, items, deadline);
    const sent = (summary && summary.sent) || 0;
    out.sent += sent;
    out.failed += (summary && summary.failed) || 0;
    out.skipped += (summary && summary.skipped) || 0;
    // En az bir alıcıya gittiyse (ya da daha önce gitmişse) dersler bildirildi sayılır; gitmediyse sonraki turda yeniden denenir
    // Aşama 391: "Ders yoklaması" e-posta izni kapalıysa (hiçbir iş kalmadıysa) dersler yine işaretlenir; 10 dakikada bir boşuna taranmaz
    const izinKapali = !!summary && !summary.notConfigured && !(summary.remaining > 0) && !summary.sent && !summary.failed && !summary.skipped;
    if (sent > 0 || izinKapali || (summary && summary.skipped >= items.length)) {
      await rest('rpc/ders_gecikme_isaretle', { token: 'service', method: 'POST', body: { p_ids: ids, p_alicilar: alicilar } });
    }
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 223: veliye gün sonu ders devamsızlığı
// Kurumun son ders saati bitip gecikme dakikası da dolunca (ders_veli_ozet_tara), o gün en az bir derse gelmeyen ya da
// geç kalan öğrencinin velilerine TEK özet gider. Kanal izni: Bildirim ayarları › Ders devamsızlığı › Veli (e-posta / SMS);
// varsayılan KAPALI. Öğrenciye e-posta gitmez (öğrenci kendi ekranında görür). Kurum + gün başına bir kez (ders_veli_ozet).
const DURUM_TR = { absent: 'Gelmedi', late: 'Geç kaldı' };
async function actionDersVeliOzet(req, deadline) {
  const out = { kurum: 0, ogrenci: 0, sent: 0, failed: 0, skipped: 0, noEmail: 0 };
  let list = null;
  try {
    list = await rest('rpc/ders_veli_ozet_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883')) return out; // 223 kurulu değil
    throw err;
  }
  const url = appUrl(req);
  for (const k of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    const tarih = String((k && k.tarih) || '');
    if (!KURUM_ID_RE.test(kurumId) || !/^\d{4}-\d{2}-\d{2}$/.test(tarih)) continue;
    out.kurum++;
    const ogrenciler = Array.isArray(k.ogrenciler) ? k.ogrenciler.filter((o) => o && o.student_id) : [];
    let ok = true;
    if (ogrenciler.length) {
      const parents = await studentParentsMap(ogrenciler.map((o) => String(o.student_id)));
      const items = [];
      for (const o of ogrenciler) {
        const sid = String(o.student_id);
        const st = parents.get(sid);
        const ad = clean((st && st.name) || o.ad);
        const kayitlar = Array.isArray(o.kayitlar) ? o.kayitlar : [];
        const rows = kayitlar.slice(0, 12).map((x) => [`${Number(x.sira) || ''}. ders`, `${clean(x.ders)} — ${DURUM_TR[x.status] || clean(x.status)}`]);
        const gelmedi = kayitlar.filter((x) => x.status === 'absent').length;
        const gec = kayitlar.filter((x) => x.status === 'late').length;
        const ozet = [gelmedi && `${gelmedi} derse gelmedi`, gec && `${gec} derse geç kaldı`].filter(Boolean).join(', ');
        const subject = `Ders devamsızlığı: ${ad} – ${trDate(tarih)}`;
        const refId = `${sid}|${tarih}`;
        // SMS için öğrenci adına iş (e-postası yok: öğrenciye gitmez; velinin SMS izni bu işten okunur)
        items.push({ event: 'ders-devamsizlik-ozet', refId, refTitle: subject, to: '', toName: ad, role: 'ogrenci', studentId: sid, noVeliCopy: true, subject, text: '', html: '' });
        const seen = new Set();
        for (const p of (st && st.parents) || []) {
          const em = String((p && p.email) || '').trim().toLowerCase();
          if (!isEmail(em) || seen.has(em)) continue;
          seen.add(em);
          const who = clean(p.name) || 'Sayın Veli';
          items.push({
            event: 'ders-devamsizlik-ozet',
            refId,
            refTitle: subject,
            to: em,
            toName: `${who} (${ad} velisi)`.slice(0, 120),
            role: 'veli',
            subject,
            ...layout({
              heading: 'Bugünkü ders devamsızlığı',
              greeting: `${who},`,
              intro: `${ad} bugün (${trDate(tarih)}) ${ozet}.`,
              rows,
              buttonLabel: 'Sisteme git',
              url,
              footer: 'Bu bilgi gün sonunda bir kez gönderilir. Bir yanlışlık olduğunu düşünüyorsanız okul idaresiyle görüşün.',
            }),
          });
        }
      }
      out.ogrenci += ogrenciler.length;
      const owner = { authId: null, name: '', email: '', kurumId };
      const sender = await resolveSender(owner);
      const summary = await deliver(sender, owner, items, deadline);
      if (summary) {
        out.sent += summary.sent || 0;
        out.failed += summary.failed || 0;
        out.skipped += summary.skipped || 0;
        out.noEmail += summary.noEmail || 0;
        // gönderen hesabı yoksa ya da süre bittiyse sonraki turda yeniden denenir (gönderilenler tekrar gitmez)
        if (summary.notConfigured || (summary.remaining || 0) > 0 || (summary.failed || 0) > 0) ok = false;
      }
    }
    if (ok) await rest('rpc/ders_veli_ozet_isaretle', { token: 'service', method: 'POST', body: { p_kurum: kurumId, p_tarih: tarih, p_sayi: ogrenciler.length } });
  }
  return out;
}

// Aşama 231: VELİYE DERS SONU DEVAMSIZLIK BİLDİRİMİ. Ders bitince (yoklaması alınmışsa) gelmeyen / geç kalan öğrencinin
// velisine bildirim (ders_veli_ders_tara). Kurum ayarı "Ders sonu" ya da "İkisi" iken çalışır; izin kategorisi yine
// "devamsizlik" (Bildirim ayarları › Ders devamsızlığı › Veli kapalıysa e-posta / SMS gitmez). Aynı taramada bir öğrencinin
// birden çok dersi varsa tek bildirimde toplanır. Gönderilenler ders_veli_ders_isaretle ile işaretlenir (bir daha gitmez).
async function actionDersVeliDers(req, deadline) {
  const out = { kurum: 0, ogrenci: 0, sent: 0, failed: 0, skipped: 0, noEmail: 0 };
  let list = null;
  try {
    list = await rest('rpc/ders_veli_ders_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883')) return out; // 231 kurulu değil
    throw err;
  }
  const url = appUrl(req);
  for (const k of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    const tarih = String((k && k.tarih) || '');
    if (!KURUM_ID_RE.test(kurumId) || !/^\d{4}-\d{2}-\d{2}$/.test(tarih)) continue;
    const ogrenciler = Array.isArray(k.ogrenciler) ? k.ogrenciler.filter((o) => o && o.student_id) : [];
    if (!ogrenciler.length) continue;
    out.kurum++;
    const parents = await studentParentsMap(ogrenciler.map((o) => String(o.student_id)));
    const items = [];
    const isaret = [];
    for (const o of ogrenciler) {
      const sid = String(o.student_id);
      const st = parents.get(sid);
      const ad = clean((st && st.name) || o.ad);
      const kayitlar = (Array.isArray(o.kayitlar) ? o.kayitlar : []).filter((x) => x && x.oturum_id);
      if (!kayitlar.length) continue;
      for (const x of kayitlar) isaret.push({ oturum_id: String(x.oturum_id), student_id: sid, status: String(x.status || '') });
      const rows = kayitlar.slice(0, 12).map((x) => [`${Number(x.sira) || ''}. ders`, `${clean(x.ders)} — ${DURUM_TR[x.status] || clean(x.status)}`]);
      const tek = kayitlar.length === 1 ? kayitlar[0] : null;
      const ozet = tek
        ? `${Number(tek.sira) || ''}. ders (${clean(tek.ders)}) ${tek.status === 'late' ? 'derse geç kaldı' : 'derse gelmedi'}`
        : `${kayitlar.length} ders saatinde derse gelmedi / geç kaldı`;
      const subject = `Ders devamsızlığı: ${ad} – ${trDate(tarih)}`;
      const refId = `${sid}|${tarih}|${kayitlar.map((x) => Number(x.sira) || 0).sort((a, b) => a - b).join(',')}`;
      // SMS için öğrenci adına iş (öğrenciye e-posta gitmez; velinin SMS izni bu işten okunur) — 223 ile aynı yol
      items.push({ event: 'ders-devamsizlik-ders', refId, refTitle: subject, to: '', toName: ad, role: 'ogrenci', studentId: sid, noVeliCopy: true, subject, text: '', html: '' });
      const seen = new Set();
      for (const p of (st && st.parents) || []) {
        const em = String((p && p.email) || '').trim().toLowerCase();
        if (!isEmail(em) || seen.has(em)) continue;
        seen.add(em);
        const who = clean(p.name) || 'Sayın Veli';
        items.push({
          event: 'ders-devamsizlik-ders',
          refId,
          refTitle: subject,
          to: em,
          toName: `${who} (${ad} velisi)`.slice(0, 120),
          role: 'veli',
          subject,
          ...layout({
            heading: 'Ders devamsızlığı',
            greeting: `${who},`,
            intro: `${ad} bugün (${trDate(tarih)}) ${ozet}.`,
            rows,
            buttonLabel: 'Sisteme git',
            url,
            footer: 'Bu bilgi ders bitince bir kez gönderilir. Bir yanlışlık olduğunu düşünüyorsanız okul idaresiyle görüşün.',
          }),
        });
      }
    }
    if (!items.length) continue;
    out.ogrenci += ogrenciler.length;
    let ok = true;
    const owner = { authId: null, name: '', email: '', kurumId };
    const sender = await resolveSender(owner);
    const summary = await deliver(sender, owner, items, deadline);
    if (summary) {
      out.sent += summary.sent || 0;
      out.failed += summary.failed || 0;
      out.skipped += summary.skipped || 0;
      out.noEmail += summary.noEmail || 0;
      // gönderen hesabı yoksa ya da süre bittiyse sonraki turda yeniden denenir (gönderilenler tekrar gitmez)
      if (summary.notConfigured || (summary.remaining || 0) > 0 || (summary.failed || 0) > 0) ok = false;
    }
    if (ok) await rest('rpc/ders_veli_ders_isaretle', { token: 'service', method: 'POST', body: { p_kurum: kurumId, p_kayitlar: isaret } });
  }
  return out;
}

// Aşama 626: ETÜT VELİ SMS'LERİ (otomatik, Supabase zamanlayıcısı "etut-veli-sms-1dk" yalnız iş varken çağırır).
//  * Bilgi: etüt tanımlandıktan 15 dk sonra (kopya / tekrar etütte etüt günü, başlangıçtan 1 saat önce) etütteki
//    öğrencilerin velilerine; öğrenci sonradan eklenirse yalnız eklenenlere. İzin: Etüt › Veli › SMS.
//  * Yoklama: etüt bitince + 5 dk, "Gelmedi" / "Geç kaldı" olanın velisine (aynı gün). İzin: Yoklama › Veli › SMS.
// Zamanı ve kimin beklediğini veritabanı söyler (etut_veli_sms_tara). Dönen her kayıt (gönderilsin ya da izin kapalı,
// telefon yok, kurum dondurulmuş olsun) işaretlenir; böylece zamanlayıcı aynı işi tekrar tekrar sormaz.
// SMS'te öğrenci adı yok (kural); aynı numaraya aynı etüt için tek SMS (kardeşler).
// Aşama 631: veli E-POSTASI da aynı zamanda gider (izin: Etüt / Yoklama hatırlatması › Veli › E-posta, aç/kapa).
// Öğretmen e-postası ve öğretmen SMS'i değişmedi: ikisi birlikte (deliver → sendPolicySms) eski zamanında gider.
function etutVeliBilgiSms(e, url) {
  const konu = clean(e.konu).slice(0, 60);
  const yer = clean(e.yer).slice(0, 40);
  return `Öğrenciniz için etüt: ${clean(e.ders)}${konu ? ` (${konu})` : ''}, ${trDate(e.tarih, clean(e.saat))}${yer ? `, ${yer}` : ''}. Ayrıntı: ${String(url).replace(/\/+$/, '')}`.slice(0, 300);
}
function etutVeliYoklamaSms(y, status) {
  const saat = clean(y.saat);
  return `Öğrenciniz bugün${saat ? ` saat ${saat}` : ''} ${clean(y.ders)} etüdüne ${status === 'late' ? 'geç kaldı' : 'gelmedi'}. Bilgi için okul idaresiyle görüşebilirsiniz.`.slice(0, 300);
}
// Aşama 631: veliye etüt bilgisi (öğrenciye giden etüt e-postasının veli kopyası) ve etüt devamsızlığı e-postası.
// Kurum başına tek gönderim, gönderen "<Kurum> Yönetim" (601). Dönen: hepsi bitti mi (süre yetmediyse false).
async function etutVeliEpostalari({ bilgi, yoklama, veliler, kurumAcik, url, deadline, out }) {
  const kurumlar = new Map();
  const ekle = (kid, it) => {
    if (!kurumlar.has(kid)) kurumlar.set(kid, []);
    kurumlar.get(kid).push(it);
  };
  const veliAdresleri = (sid) => {
    const st = veliler.get(String(sid));
    const seen = new Set();
    return ((st && st.parents) || []).filter((p) => {
      const em = String((p && p.email) || '').trim().toLowerCase();
      if (!isEmail(em) || seen.has(em)) return false;
      seen.add(em);
      return true;
    });
  };
  if (bilgi.length) {
    const etutIds = bilgi.map((e) => String(e.etut_id));
    const views = new Map();
    for (const row of (await restEtuts(`id=in.${inList(etutIds)}`)) || []) if (row && row.id) views.set(String(row.id), etutView(row));
    const people = views.size ? await loadEtutPeople([...views.values()].map((v) => ({ ...v, studentIds: [] }))) : null;
    for (const e of bilgi) {
      const kid = String(e.kurum_id || '');
      const etut = views.get(String(e.etut_id));
      if (!etut || !people || !(await kurumAcik(kid))) continue;
      await etutMailBilgiBagla(etut);
      const teachers = etut.teacherIds.map((id) => people.teacherOf(id, etut.teacherIds.length === 1 ? etut.teacherName : null)).filter(Boolean);
      const teacherName = teachers.length ? teachers.map((t) => t.name).join(', ') : etut.teacherName || 'Öğretmen';
      for (const sid of Array.isArray(e.ogrenciler) ? e.ogrenciler.map(String) : []) {
        const st = veliler.get(sid);
        if (!st) continue;
        const ogr = {
          event: 'etut-veli-bilgi',
          refId: `${e.etut_id}|${sid}`, // kardeşler: her öğrencinin e-postası ayrı
          refTitle: `${clean(etut.subject)} – ${clean(etut.topic)}`.slice(0, 200),
          to: '',
          toName: clean(st.name),
          role: 'ogrenci',
          studentId: sid,
          smsYok: true, // SMS'i actionEtutVeliSms gönderdi
          ...etutStudentMail(etut, { name: st.name }, teacherName, url),
        };
        for (const p of veliAdresleri(sid)) ekle(kid, veliCopy(ogr, p, clean(st.name)));
      }
    }
  }
  for (const y of yoklama) {
    const kid = String(y.kurum_id || '');
    if (!(await kurumAcik(kid))) continue;
    const tarih = istanbulNow().date;
    for (const k of Array.isArray(y.kayitlar) ? y.kayitlar : []) {
      if (!k || !k.student_id) continue;
      const sid = String(k.student_id);
      const st = veliler.get(sid);
      if (!st) continue;
      const ad = clean(st.name);
      const durum = k.status === 'late' ? 'etüde geç kaldı' : 'etüde gelmedi';
      const subject = `Etüt devamsızlığı: ${ad} – ${trDate(tarih)}`;
      for (const p of veliAdresleri(sid)) {
        const who = clean(p.name) || 'Sayın Veli';
        ekle(kid, {
          event: 'etut-veli-yoklama',
          refId: `${y.etut_id}|${sid}`,
          refTitle: subject,
          to: String(p.email).trim(),
          toName: `${who} (${ad} velisi)`.slice(0, 120),
          role: 'veli',
          smsYok: true,
          subject,
          ...layout({
            heading: 'Etüt devamsızlığı',
            greeting: `${who},`,
            intro: `${ad} bugün (${trDate(tarih)})${clean(y.saat) ? ` saat ${clean(y.saat)}` : ''} ${clean(y.ders)} ${durum}.`,
            rows: [['Etüt', clean(y.ders)], ['Saat', clean(y.saat)], ['Durum', k.status === 'late' ? 'Geç kaldı' : 'Gelmedi']],
            buttonLabel: 'Sisteme git',
            url,
            footer: 'Bu bilgi etüt bitince bir kez gönderilir. Bir yanlışlık olduğunu düşünüyorsanız okul idaresiyle görüşün.',
          }),
        });
      }
    }
  }
  let tamam = true;
  for (const [kurumId, items] of kurumlar) {
    if (Date.now() > deadline) return false;
    const owner = { authId: null, name: '', email: '', kurumId };
    const sender = await resolveSender(owner, { etutYonetim: 'hep' }); // Aşama 601: "<Kurum> Yönetim"
    const summary = await deliver(sender, owner, items, deadline);
    out.eposta = (out.eposta || 0) + ((summary && summary.sent) || 0);
    if (summary && (summary.remaining || 0) > 0) tamam = false;
  }
  return tamam;
}
async function actionEtutVeliSms(req, deadline) {
  const out = { bilgi: 0, yoklama: 0, sms: 0, failed: 0, limited: 0 };
  let list = null;
  try {
    list = await rest('rpc/etut_veli_sms_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883')) return out; // 626 SQL kurulu değil
    throw err;
  }
  const bilgi = Array.isArray(list && list.bilgi) ? list.bilgi.filter((e) => e && e.etut_id) : [];
  const yoklama = Array.isArray(list && list.yoklama) ? list.yoklama.filter((e) => e && e.etut_id) : [];
  if (!bilgi.length && !yoklama.length) return out;
  const pm = await policyMod();
  const sm = await smsMod();
  const policy = pm ? await pm.loadPolicy(rest) : null;
  const smsHazir = !!(pm && sm && sm.smsConfigured());
  const bilgiIzin = smsHazir && pm.allowed(policy, 'etut', 'veli', 'sms');
  const yoklamaIzin = smsHazir && pm.allowed(policy, 'yoklama', 'veli', 'sms');
  const bilgiEposta = !!pm && pm.allowed(policy, 'etut', 'veli', 'email'); // Aşama 631
  const yoklamaEposta = !!pm && pm.allowed(policy, 'yoklama', 'veli', 'email'); // Aşama 631
  const url = appUrl(req);
  const dondurulmus = new Map();
  const kurumAcik = async (kid) => {
    if (!KURUM_ID_RE.test(String(kid || ''))) return false;
    if (!dondurulmus.has(kid)) dondurulmus.set(kid, await dondurma.kurumDondurulmus(okuServis, kid).catch(() => false));
    return !dondurulmus.get(kid);
  };
  const ids = [];
  for (const e of bilgi) for (const s of Array.isArray(e.ogrenciler) ? e.ogrenciler : []) ids.push(String(s));
  for (const y of yoklama) for (const k of Array.isArray(y.kayitlar) ? y.kayitlar : []) if (k && k.student_id) ids.push(String(k.student_id));
  const veliler = (bilgiIzin || yoklamaIzin || bilgiEposta || yoklamaEposta) && ids.length ? await studentParentsMap(ids) : new Map();
  const jobs = [];
  const isaret = [];
  const bitenBilgi = [];
  const telefonlar = (sid) => {
    const st = veliler.get(String(sid));
    return ((st && st.parents) || []).map((p) => p && p.phone).filter(Boolean);
  };
  for (const e of bilgi) {
    const gonder = bilgiIzin && (await kurumAcik(String(e.kurum_id || '')));
    const text = gonder ? etutVeliBilgiSms(e, url) : '';
    for (const sid of Array.isArray(e.ogrenciler) ? e.ogrenciler.map(String) : []) {
      isaret.push({ etut_id: String(e.etut_id), student_id: sid, tur: 'bilgi' });
      if (gonder) for (const phone of telefonlar(sid)) jobs.push({ event: 'etut-veli-bilgi', refId: String(e.etut_id), role: 'veli', phone, text, once: true });
    }
    bitenBilgi.push(String(e.etut_id));
    out.bilgi++;
  }
  for (const y of yoklama) {
    const gonder = yoklamaIzin && (await kurumAcik(String(y.kurum_id || '')));
    for (const k of Array.isArray(y.kayitlar) ? y.kayitlar : []) {
      if (!k || !k.student_id) continue;
      const sid = String(k.student_id);
      const status = k.status === 'late' ? 'late' : 'absent';
      isaret.push({ etut_id: String(y.etut_id), student_id: sid, tur: 'yoklama' });
      if (gonder) for (const phone of telefonlar(sid)) jobs.push({ event: 'etut-veli-yoklama', refId: `${y.etut_id}|${status}`, role: 'veli', phone, text: etutVeliYoklamaSms(y, status), once: true });
      out.yoklama++;
    }
  }
  if (jobs.length && Date.now() < deadline) {
    const r = await sm.dispatchSms(rest, jobs);
    out.sms = (r.sent || 0) + (r.dry || 0);
    out.failed = r.failed || 0;
    out.limited = r.limited || 0;
    if (r.errors && r.errors.length) console.error('[sms] etüt veli', r.errors.join(' | '));
  } else if (jobs.length) {
    return out; // süre bitti: işaretlenmez, bir sonraki dakikada yeniden denenir (gönderilenler sms_log ile tekrar gitmez)
  }
  // Aşama 631: veli e-postaları (SMS'le aynı tur); gönderilemeyen kalırsa işaretlenmez, sonraki dakikada mail_log tekrarı eler
  if (bilgiEposta || yoklamaEposta) {
    const tamam = await etutVeliEpostalari({ bilgi: bilgiEposta ? bilgi : [], yoklama: yoklamaEposta ? yoklama : [], veliler, kurumAcik, url, deadline, out });
    if (!tamam) return out;
  }
  await rest('rpc/etut_veli_sms_isaretle', { token: 'service', method: 'POST', body: { p_bilgi: bitenBilgi, p_kayitlar: isaret } });
  return out;
}

// Aşama 232: DEVAMSIZLIK SINIRI UYARISI. Günde bir kez (son ders + gecikme dakikası geçince, ders_sinir_tara) kurumun
// özürsüz devamsızlık günü sınıra yaklaşan ("kala" gün) ya da sınıra ulaşan öğrencileri bulunur:
//  * idareye TEK özet e-posta (alıcılar: Yoklama uyarı e-postaları, boşsa Müdür Yardımcıları),
//  * veliye e-posta / SMS (izin: Bildirim ayarları › Ders devamsızlığı › Veli; kapalıysa gitmez).
// Her öğrenci + eşik + eğitim yılı için bir kez (ders_sinir_isaretle). Öğrenci yoksa da kurum o gün taranmış işaretlenir.
async function actionDersDevamsizlikSinir(req, deadline) {
  const out = { kurum: 0, ogrenci: 0, sent: 0, failed: 0, skipped: 0, noEmail: 0 };
  let list = null;
  try {
    list = await rest('rpc/ders_sinir_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883')) return out; // 232 kurulu değil
    throw err;
  }
  const url = appUrl(req);
  for (const k of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    const tarih = String((k && k.tarih) || '');
    const yilBas = String((k && k.yil_bas) || '');
    if (!KURUM_ID_RE.test(kurumId) || !/^\d{4}-\d{2}-\d{2}$/.test(tarih) || !/^\d{4}-\d{2}-\d{2}$/.test(yilBas)) continue;
    out.kurum++;
    const sinir = Number(k.sinir) || 0;
    const ogrenciler = (Array.isArray(k.ogrenciler) ? k.ogrenciler : []).filter((o) => o && o.student_id && Number(o.esik) > 0);
    const isaret = ogrenciler.map((o) => ({ student_id: String(o.student_id), esik: Number(o.esik), gun: Number(o.gun) || 0 }));
    let ok = true;
    if (ogrenciler.length) {
      out.ogrenci += ogrenciler.length;
      const items = [];
      // 1) idareye tek özet
      const alicilar = Array.from(new Set((Array.isArray(k.alicilar) ? k.alicilar : []).map((a) => String(a || '').trim().toLowerCase()).filter(isEmail))).slice(0, 5);
      const refIdare = `${kurumId}|${tarih}`;
      // Aşama 459: her Müdür Yardımcısına yalnız takip ettiği düzeylerin öğrencileri (kurumun uyarı listesi boşken)
      const suz = await takipSuzgec(kurumId, 'ogrenci', ogrenciler.map((o) => String(o.student_id)), alicilar);
      for (const to of alicilar) {
        const izinli = takipKimlikler(suz, to);
        const benim = izinli ? ogrenciler.filter((o) => izinli.has(String(o.student_id))) : ogrenciler;
        if (!benim.length) continue;
        const ulasan = benim.filter((o) => Number(o.esik) >= sinir).length;
        const subjectIdare = `Devamsızlık sınırı: ${benim.length} öğrenci – ${trDate(tarih)}`;
        const rows = benim
          .slice(0, 60)
          .map((o) => [`${clean(o.ad) || 'Öğrenci'}${clean(o.sinif) ? ` · ${clean(o.sinif)}` : ''}`, `${Number(o.gun) || 0} gün${Number(o.esik) >= sinir ? ' — sınıra ulaştı' : ' — sınıra yaklaştı'}`]);
        items.push({
          event: 'ders-devamsizlik-sinir-idare',
          refId: refIdare,
          refTitle: subjectIdare,
          to,
          toName: '',
          role: 'ogretmen',
          subject: subjectIdare,
          ...layout({
            heading: 'Devamsızlık sınırı uyarısı',
            greeting: 'Merhaba,',
            intro: `Özürsüz devamsızlığı ${sinir} günlük sınıra yaklaşan ya da ulaşan öğrenciler${ulasan ? ` (${ulasan} öğrenci sınıra ulaştı)` : ''}.${benim.length > 60 ? ` (+${benim.length - 60} öğrenci daha)` : ''}`,
            rows,
            buttonLabel: 'Sisteme git',
            url,
            footer: 'Özürsüz gün: yoklaması alınan bütün derslerinde "Gelmedi" olan gün (eğitim yılı başından). Her öğrenci için her eşikte bir kez bildirilir. Ayar: Yönetim › Ders programı › Ders saatleri.',
          }),
        });
      }
      // 2) veliye (öğrenci adına SMS işi + veli e-postaları)
      const parents = await studentParentsMap(ogrenciler.map((o) => String(o.student_id)));
      for (const o of ogrenciler) {
        const sid = String(o.student_id);
        const st = parents.get(sid);
        const ad = clean((st && st.name) || o.ad);
        const gun = Number(o.gun) || 0;
        const ulasti = Number(o.esik) >= sinir;
        const subject = ulasti ? `Devamsızlık sınırına ulaştı: ${ad}` : `Devamsızlık sınırına yaklaştı: ${ad}`;
        const refId = `${sid}|${yilBas}|${Number(o.esik)}`;
        const intro = ulasti
          ? `${ad} bu eğitim yılında ${gun} gün özürsüz devamsızlık yaptı ve ${sinir} günlük sınıra ulaştı.`
          : `${ad} bu eğitim yılında ${gun} gün özürsüz devamsızlık yaptı. Sınır ${sinir} gün; ${Math.max(sinir - gun, 0)} gün kaldı.`;
        items.push({ event: 'ders-devamsizlik-sinir', refId, refTitle: subject, to: '', toName: ad, role: 'ogrenci', studentId: sid, noVeliCopy: true, subject, text: '', html: '' });
        const seen = new Set();
        for (const p of (st && st.parents) || []) {
          const em = String((p && p.email) || '').trim().toLowerCase();
          if (!isEmail(em) || seen.has(em)) continue;
          seen.add(em);
          const who = clean(p.name) || 'Sayın Veli';
          items.push({
            event: 'ders-devamsizlik-sinir',
            refId,
            refTitle: subject,
            to: em,
            toName: `${who} (${ad} velisi)`.slice(0, 120),
            role: 'veli',
            subject,
            ...layout({
              heading: ulasti ? 'Devamsızlık sınırına ulaşıldı' : 'Devamsızlık sınırı yaklaşıyor',
              greeting: `${who},`,
              intro,
              rows: [],
              buttonLabel: 'Sisteme git',
              url,
              footer: 'Özürsüz gün: yoklaması alınan bütün derslerine gelmediği gün. Bir yanlışlık olduğunu düşünüyorsanız okul idaresiyle görüşün.',
            }),
          });
        }
      }
      const owner = { authId: null, name: '', email: '', kurumId };
      const sender = await resolveSender(owner);
      const summary = await deliver(sender, owner, items, deadline);
      if (summary) {
        out.sent += summary.sent || 0;
        out.failed += summary.failed || 0;
        out.skipped += summary.skipped || 0;
        out.noEmail += summary.noEmail || 0;
        // gönderen hesabı yoksa ya da süre bittiyse sonraki turda yeniden denenir (gönderilenler tekrar gitmez)
        if (summary.notConfigured || (summary.remaining || 0) > 0 || (summary.failed || 0) > 0) ok = false;
      }
    }
    if (ok) await rest('rpc/ders_sinir_isaretle', { token: 'service', method: 'POST', body: { p_kurum: kurumId, p_tarih: tarih, p_yil_bas: yilBas, p_kayitlar: isaret } });
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 414: öğretmene toplantı hatırlatması
// Toplantıdan 2 gün önce (görev o gün çalışmadıysa 1 gün önce) velilerine davet gitmiş sınıfların sınıf öğretmenlerine
// e-posta + SMS: "Değerli öğretmenim, veli toplantısı için hatırlatma mesajı göndermeniz rica olunur. Okul Yönetimi".
// Kimin alacağını veritabanı seçer (veli_ogretmen_hatirlat_tara: bölüm açık, kurum dondurulmamış, toplantı iptal değil).
// Öğretmen başına toplantıda BİR KEZ (mail_log / sms_log tek seferlik anahtar). 08:00'den önce gönderilmez.
// ----------------------------------------------------------------------------- Aşama 474: veliye bir gün önce otomatik hatırlatma
// Toplantıdan bir gün önce (10:00'dan sonra) randevusu olan velilere: toplantının seçimine göre e-posta ya da e-posta + SMS.
// Metin elle "Hatırlat" ile aynı; aynı veliye aynı gün aynı kanaldan ikinci hatırlatma gitmez (mail_log / sms_log aynı
// anahtar: davet|veli|gün + veli_toplanti_gonderim). Kime gideceğini veritabanı seçer (veli_oto_hatirlat_tara: bölüm açık,
// kurum dondurulmamış, toplantı iptal değil, "katılamayacağım" demeyen, izinli sınıf). Gönderen: kurumun e-posta hesabı.
const VELI_OTO_SAAT = 10;
async function actionVeliOtoHatirlat(req, deadline) {
  const out = { toplanti: 0, sent: 0, failed: 0, skipped: 0, sms: 0 };
  if (new Date(Date.now() + 3 * 3600000).getUTCHours() < VELI_OTO_SAAT) return out;
  let list = null;
  try {
    list = await rest('rpc/veli_oto_hatirlat_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883' || err.code === '42P01')) return out; // 474 kurulu değil
    throw err;
  }
  if (!Array.isArray(list) || !list.length) return out;
  const vm = await veliMod();
  if (!vm || !vm.randevuHatirlatmaMetni) return out;
  const sm = await smsMod();
  const smsVar = !!(sm && sm.smsConfigured());
  const base = appUrl(req);
  const bugun = istanbulToday();
  const ev = 'veli-randevu-hatirlatma';
  for (const t of list) {
    if (Date.now() > deadline) break;
    const kurumId = String((t && t.kurum_id) || '');
    if (!KURUM_ID_RE.test(kurumId)) continue;
    const wantSms = t.tur === 'eposta_sms' && smsVar;
    const items = [];
    const jobs = [];
    const kim = new Map();
    for (const h of arr(t.davetler)) {
      if (!h || !h.davet_id || h.saat === null || h.saat === undefined) continue;
      const url = randevuUrl(base, h.davet_id);
      for (const v of arr(h.veliler)) {
        const ref = `${h.davet_id}|${Number(v.sira)}|${bugun}`;
        kim.set(ref, { davet_id: h.davet_id, sira: Number(v.sira) });
        const gitti = arr(v.bugun);
        const em = String((v && v.email) || '').trim().toLowerCase();
        if (!gitti.includes('eposta') && isEmail(em)) {
          const { html, text } = layout({
            heading: 'Veli toplantısı hatırlatması',
            intro: `${vm.randevuHatirlatmaMetni(t.tarih, h.saat)}${vm.molaNotuTr ? ` ${vm.molaNotuTr(h.saat, t.mola)}`.trimEnd() : ''}`, // Aşama 477
            rows: [['Tarih', vm.toplantiGunuTr(t.tarih)], ['Saat', `${vm.saatYaziTr(h.saat)} – ${vm.saatYaziTr(Number(h.saat) + 1)}`]],
            buttonLabel: 'Randevuyu gör',
            url,
            footer: 'Katılamayacaksanız bağlantıdan "Katılamayacağım" diyebilirsiniz. Bu e-posta, veli olarak kayıtlı adresinize okulunuz tarafından gönderilmiştir.',
          });
          items.push({ event: ev, refId: ref, refTitle: 'Veli toplantısı', to: em, toName: clean(v.ad || v.yakinlik || 'Veli').slice(0, 120), role: 'veli', studentId: h.student_id, subject: 'Veli toplantısı randevu hatırlatması', html, text, smsYok: true });
        }
        if (wantSms && !gitti.includes('sms')) {
          const ph = sm.normPhone(v && v.tel);
          if (ph) jobs.push({ event: ev, refId: ref, once: true, role: 'veli', phone: ph, text: vm.randevuHatirlatmaSms(t.tarih, h.saat, t.mola) });
        }
      }
    }
    if (!items.length && !jobs.length) continue;
    out.toplanti++;
    const basla = encodeURIComponent(new Date(Date.now() - 2000).toISOString());
    if (jobs.length) {
      const r = await sm.dispatchSms(rest, jobs);
      out.sms += (r.sent || 0) + (r.dry || 0);
      if (r.errors && r.errors.length) console.error('[mail] veli oto hatırlatma SMS', r.errors.join(' | '));
    }
    if (items.length) await aktGonder(kurumId, items, deadline, out);
    // gidenler veli başına kaydedilir (öğretmen ekranında "hatırlatma gitti" görünür; aynı gün elle gönderim atlanır)
    try {
      const refs = [...kim.keys()];
      for (let i = 0; i < refs.length; i += 50) {
        const part = inList(refs.slice(i, i + 50));
        const yaz = [];
        if (items.length) for (const r of (await rest(`mail_log?select=ref_id&status=eq.sent&event=eq.${ev}&created_at=gte.${basla}&ref_id=in.${part}`, { token: 'service' })) || []) yaz.push([r.ref_id, 'eposta']);
        if (jobs.length) for (const r of (await rest(`sms_log?select=ref_id&status=eq.sent&event=eq.${ev}&created_at=gte.${basla}&ref_id=in.${part}`, { token: 'service' })) || []) yaz.push([r.ref_id, 'sms']);
        for (const [ref, kanal] of yaz) {
          const k = kim.get(ref);
          if (!k) continue;
          await rest('veli_toplanti_gonderim', {
            token: 'service',
            method: 'POST',
            body: { davet_id: k.davet_id, kurum_id: kurumId, veli_sira: k.sira, tur: 'hatirlatma', kanal, gonderen: null, gonderen_ad: 'Otomatik' },
            prefer: 'return=minimal',
          }).catch(() => {});
        }
      }
    } catch (err) {
      console.error('[mail] veli oto hatırlatma kaydı', err && err.message);
    }
  }
  return out;
}

async function actionVeliOgretmenHatirlat(req, deadline) {
  const out = { toplanti: 0, sent: 0, failed: 0, skipped: 0, sms: 0 };
  if (new Date(Date.now() + 3 * 3600000).getUTCHours() < AKT_SABAH_SAAT) return out;
  let list = null;
  try {
    list = await rest('rpc/veli_ogretmen_hatirlat_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883' || err.code === '42P01')) return out; // 414 kurulu değil
    throw err;
  }
  if (!Array.isArray(list) || !list.length) return out;
  const vm = await veliMod();
  if (!vm || !vm.ogretmenHatirlatmaSms) return out; // api/_veli.js eski
  const sm = await smsMod();
  const smsVar = !!(sm && sm.smsConfigured());
  const url = `${String(appUrl(req)).replace(/\/+$/, '')}/#/teacher/veli_iletisim`;
  for (const t of list) {
    if (Date.now() > deadline) break;
    const kurumId = String((t && t.kurum_id) || '');
    const toplanti = String((t && t.toplanti_id) || '');
    if (!KURUM_ID_RE.test(kurumId) || !KURUM_ID_RE.test(toplanti)) continue;
    const gun = vm.toplantiGunuTr(String(t.tarih || ''));
    const items = [];
    const jobs = [];
    for (const a of Array.isArray(t.alicilar) ? t.alicilar : []) {
      const tid = clean(a && a.teacher_id).slice(0, 80);
      if (!tid) continue;
      const refId = `${toplanti}|${tid}`;
      const em = String((a && a.email) || '').trim().toLowerCase();
      if (isEmail(em)) {
        items.push({
          event: 'veli-toplanti-ogretmen',
          refId,
          refTitle: 'Veli toplantısı hatırlatması',
          to: em,
          toName: clean(a.ad),
          role: 'ogretmen',
          smsYok: true, // SMS aşağıda tek seferlik anahtarla gider
          subject: `Veli toplantısı hatırlatması · ${gun}`.slice(0, 160),
          ...layout({
            heading: 'Veli toplantısı hatırlatması',
            greeting: 'Değerli öğretmenim,',
            intro: 'Veli toplantısı için hatırlatma mesajı göndermeniz rica olunur.',
            rows: [['Toplantı', `${gun} veli toplantısı`]],
            buttonLabel: 'Veli iletişimini aç',
            url,
            footer: 'Okul Yönetimi',
          }),
        });
      }
      if (smsVar) {
        const ph = sm.normPhone(a && a.tel);
        if (ph) jobs.push({ event: 'veli-toplanti-ogretmen', refId, once: true, role: 'ogretmen', phone: ph, text: vm.ogretmenHatirlatmaSms() });
      }
    }
    if (!items.length && !jobs.length) continue;
    out.toplanti++;
    if (jobs.length) {
      const r = await sm.dispatchSms(rest, jobs);
      out.sms += (r.sent || 0) + (r.dry || 0);
      if (r.errors && r.errors.length) console.error('[mail] öğretmen toplantı SMS', r.errors.join(' | '));
    }
    if (items.length) await aktGonder(kurumId, items, deadline, out);
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 621: veli araması e-postaları
// (1) Tekrar arama / takip günü: 08:30'dan sonra sınıf öğretmenine günde bir e-posta (sayı; öğrenci adı ve not yok).
//     Telefon bildirimi api/push.js'te ayrıca gider. Kapatma: Bildirim izinleri › Veli iletişimi › Öğretmen › E-posta.
// (2) Ay sonu özeti: ayın son günü 18:00'den sonra idareye (müdür, kurum yöneticisi, iletişim alanı açık müdür yrd.)
//     sınıf sınıf aranan / aranmayan sayıları; en az arananlar üstte. Öğrenci adı ve not yok. Kurum + ay başına bir kez.
// Hangi kurum / öğretmenin bugün alacağını veritabanı seçer (sql/621); dondurulmuş ve bölümü kapalı kurum atlanır.
// Aşama 621b: son gün gönderilemeyen özet sonraki ayın 1–3. günü (08:00 sonrası) "gecikmeli" olarak gider.
const VELI_TEKRAR_DK = 8 * 60 + 30;
const VELI_AY_SONU_SAAT = 18;
const istDakika = () => {
  const t = new Date(Date.now() + 3 * 3600000);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
};
async function actionVeliTekrarEposta(req, deadline) {
  const out = { ogretmen: 0, sent: 0, failed: 0, skipped: 0 };
  if (istDakika() < VELI_TEKRAR_DK) return out;
  const list = await aktRpc('veli_tekrar_eposta_tara', {});
  if (!Array.isArray(list) || !list.length) return out;
  const url = `${String(appUrl(req)).replace(/\/+$/, '')}/#/teacher/veli_iletisim`;
  const kurumlar = new Map();
  for (const r of list) {
    const kurumId = String((r && r.kurum_id) || '');
    const em = String((r && r.email) || '').trim().toLowerCase();
    const tarih = String((r && r.tarih) || '');
    if (!KURUM_ID_RE.test(kurumId) || !isEmail(em) || !/^\d{4}-\d{2}-\d{2}$/.test(tarih)) continue;
    const n = Math.max(1, Number(r.adet) || 1);
    if (!kurumlar.has(kurumId)) kurumlar.set(kurumId, []);
    kurumlar.get(kurumId).push({
      event: 'veli-tekrar-ara',
      refId: `${kurumId}|${clean(r.teacher_id).slice(0, 80)}|${tarih}`,
      refTitle: 'Bugün aranacak veliler',
      to: em,
      toName: clean(r.ad),
      role: 'ogretmen',
      smsYok: true,
      subject: `Bugün ${n} velinin tekrar arama günü`.slice(0, 160),
      ...layout({
        heading: 'Bugün aranacak veliler',
        greeting: 'Değerli öğretmenim,',
        intro: `Bugün ${n} velinin tekrar arama ya da takip günü. Liste Veli İletişimi › Sınıfım sayfasında en üstte.`,
        buttonLabel: 'Veli listesini aç',
        url,
        onizleme: `${n} veli bugün aranacak`,
      }),
    });
  }
  for (const [kurumId, items] of kurumlar) {
    if (Date.now() > deadline) break;
    out.ogretmen += items.length;
    await aktGonder(kurumId, items, deadline, out);
  }
  return out;
}
async function actionVeliAySonu(req, deadline) {
  const out = { kurum: 0, sent: 0, failed: 0, skipped: 0 };
  const saat = istSaat();
  // Aşama 621b: veritabanı yalnız gereken saatlerde sorulur (ayın son günü 18:00 sonrası; sonraki ayın 1–3. günü 08:00 sonrası)
  const t = new Date(Date.now() + 3 * 3600000);
  const sonGun = t.getUTCDate() === new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  if (sonGun ? saat < VELI_AY_SONU_SAAT : t.getUTCDate() > 3 || saat < AKT_SABAH_SAAT) return out;
  const list = await aktRpc('veli_ay_sonu_tara', {});
  if (!Array.isArray(list) || !list.length) return out;
  const url = `${String(appUrl(req)).replace(/\/+$/, '')}/#/teacher/veli_iletisim`;
  const yuzde = (x, y) => (y > 0 ? `%${Math.round((100 * x) / y)}` : '—');
  for (const k of list) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    const ay = String((k && k.ay) || '');
    if (!KURUM_ID_RE.test(kurumId) || !/^\d{4}-\d{2}-\d{2}$/.test(ay)) continue;
    if (!k.gecikmeli && saat < VELI_AY_SONU_SAAT) continue; // ayın son günü: 18:00'den sonra
    const ayAd = `${AYLAR[Number(ay.slice(5, 7)) - 1]} ${ay.slice(0, 4)}`;
    const siniflar = (Array.isArray(k.siniflar) ? k.siniflar : []).slice(0, 200);
    const top = siniflar.reduce((t, c) => ({ toplam: t.toplam + (+c.toplam || 0), gor: t.gor + (+c.gorusuldu || 0), gem: t.gem + (+c.gorusulemedi || 0), ara: t.ara + (+c.aranmadi || 0) }), { toplam: 0, gor: 0, gem: 0, ara: 0 });
    const td = 'padding:7px 10px;border-bottom:1px solid #eef0f5;font-size:13px;color:#0f172a';
    const th = 'padding:7px 10px;background:#f1f4f9;font-size:12px;color:#5b6679;text-align:left';
    const satirlar = siniflar
      .map(
        (c) =>
          `<tr><td style="${td};font-weight:600">${esc(clean(c.ad))}</td><td style="${td}">${esc(clean(c.ogretmen_ad) || '—')}</td>` +
          `<td style="${td};text-align:right">${+c.gorusuldu || 0}/${+c.toplam || 0}</td><td style="${td};text-align:right">${+c.aranmadi || 0}</td><td style="${td};text-align:right">${yuzde(+c.gorusuldu || 0, +c.toplam || 0)}</td></tr>`
      )
      .join('');
    const extraHtml =
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border:1px solid #eef0f5;border-radius:12px;border-collapse:separate;overflow:hidden">` +
      `<tr><th style="${th}">Sınıf</th><th style="${th}">Sınıf öğretmeni</th><th style="${th};text-align:right">Görüşülen</th><th style="${th};text-align:right">Aranmayan</th><th style="${th};text-align:right">Oran</th></tr>${satirlar}</table>`;
    const extraText = siniflar.map((c) => `${clean(c.ad)} · ${clean(c.ogretmen_ad) || '—'} · ${+c.gorusuldu || 0}/${+c.toplam || 0} · aranmayan ${+c.aranmadi || 0}`).join('\n');
    const govde = layout({
      heading: `${ayAd} veli araması özeti`,
      intro: `${AYLAR[Number(ay.slice(5, 7)) - 1]} ayında ${top.toplam} velinin ${top.gor} tanesiyle görüşüldü (${yuzde(top.gor, top.toplam)}), ${top.gem} veliye ulaşılamadı, ${top.ara} veli aranmadı. En az arananlar üstte.`,
      rows: [
        ['Görüşülen', `${top.gor} / ${top.toplam}`],
        ['Ulaşılamayan', String(top.gem)],
        ['Aranmayan', String(top.ara)],
      ],
      extraHtml,
      extraText,
      buttonLabel: 'Okul genelini aç',
      url,
      onizleme: `${yuzde(top.gor, top.toplam)} veliyle görüşüldü, ${top.ara} veli aranmadı`,
    });
    const items = [];
    const goruldu = new Set();
    for (const a of Array.isArray(k.alicilar) ? k.alicilar : []) {
      const em = String((a && a.email) || '').trim().toLowerCase();
      if (!isEmail(em) || goruldu.has(em)) continue;
      goruldu.add(em);
      items.push({
        event: 'veli-ay-sonu-ozet',
        refId: `${kurumId}|${ay.slice(0, 7)}`,
        refTitle: `${ayAd} veli araması özeti`,
        to: em,
        toName: clean(a.ad),
        role: 'ogretmen',
        smsYok: true,
        subject: `${ayAd} veli araması özeti`.slice(0, 160),
        ...govde,
      });
    }
    if (!items.length) continue;
    out.kurum++;
    await aktGonder(kurumId, items, deadline, out);
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 328: akademik takvim hatırlatması
// Zümresi yazılı etkinlik yaklaşınca zümre öğretmenlerine (kademesine göre) ve başkanına BİR KEZ e-posta; Bildirim
// ayarları › Akademik takvim › Öğretmen › SMS açıksa SMS de. Okul dışı 12 gün, okul içi 6 gün önce; günü belli olmayan
// okul içi etkinlik ay başından 1 gün önce. Hangi etkinliğin bugün gideceğini veritabanı seçer (akademik_takvim_hatirlat_tara).
const AKT_SABAH_SAAT = 8; // İstanbul saatiyle 08:00'den önce gönderilmez
function aktTarihYazi(ev, kisa) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ev.tarih || ''));
  if (!m) return '';
  const ay = AYLAR[+m[2] - 1];
  if (ev.ay_icinde) return kisa ? `${ay} içinde` : `${ay} ${m[1]} içinde (günü belli değil)`;
  const b = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ev.bitis || ''));
  if (kisa) return b ? `${+m[3]} ${ay} – ${+b[3]} ${AYLAR[+b[2] - 1]}` : `${+m[3]} ${ay}`;
  return b ? `${trDate(ev.tarih)} – ${trDate(ev.bitis)}` : trDate(ev.tarih);
}
async function actionAkademikTakvimHatirlat(req, deadline) {
  const out = { kurum: 0, etkinlik: 0, sent: 0, failed: 0, skipped: 0 };
  if (new Date(Date.now() + 3 * 3600000).getUTCHours() < AKT_SABAH_SAAT) return out;
  let list = null;
  try {
    list = await rest('rpc/akademik_takvim_hatirlat_tara', { token: 'service', method: 'POST', body: {} });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883' || err.code === '42P01')) return out; // 328 kurulu değil
    throw err;
  }
  const url = appUrl(req);
  for (const k of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    if (!KURUM_ID_RE.test(kurumId)) continue;
    const items = [];
    const isaret = [];
    for (const ev of Array.isArray(k.etkinlikler) ? k.etkinlikler : []) {
      const anahtar = String((ev && ev.anahtar) || '');
      const tarih = String((ev && ev.tarih) || '');
      if (!/^[a-f0-9]{32}$/.test(anahtar) || !/^\d{4}-\d{2}-\d{2}$/.test(tarih)) continue;
      const ad = clean(ev.ad).slice(0, 200);
      const zumre = clean(ev.zumre).slice(0, 80);
      const ne = aktTarihYazi(ev, false);
      const neKisa = aktTarihYazi(ev, true);
      const disarida = ev.yer === 'dis';
      const siniflar = (Array.isArray(ev.siniflar) ? ev.siniflar : []).map(clean).filter(Boolean).join(', ');
      const subject = `Yaklaşan etkinlik: ${ad} – ${neKisa}`.slice(0, 160);
      // Aşama 724: zümresi olmayan (okul geneli) etkinlik idareye hatırlatılır (Mustafa, 16 Ara)
      const genel = !zumre;
      const smsText = `${genel ? 'Okul geneli etkinlik' : `${zumre} etkinliği`} yaklaşıyor: ${ad.slice(0, 70)} (${neKisa}). Ayrıntı: ${url}`.slice(0, 300);
      const alicilar = [];
      const goruldu = new Set();
      for (const a of Array.isArray(ev.alicilar) ? ev.alicilar : []) {
        const em = String((a && a.email) || '').trim().toLowerCase();
        if (!isEmail(em) || goruldu.has(em)) continue;
        goruldu.add(em);
        alicilar.push({ email: em, ad: clean(a.ad), baskan: !!a.baskan });
      }
      if (!alicilar.length) continue;
      out.etkinlik++;
      for (const a of alicilar) {
        items.push({
          event: 'akademik-takvim',
          refId: `${kurumId}|${anahtar}`,
          refTitle: subject,
          to: a.email,
          toName: a.ad,
          role: 'ogretmen',
          subject,
          smsText,
          ...layout({
            heading: genel ? 'Yaklaşan okul etkinliği' : 'Yaklaşan zümre etkinliği',
            greeting: a.ad ? `Merhaba ${a.ad},` : 'Merhaba,',
            intro: genel
              ? `Okul geneli ${disarida ? 'okul dışı' : 'okul içi'} bir etkinlik yaklaşıyor. Zümresi yazılmadığı için idare olarak size hatırlatıyoruz.`
              : `${a.baskan ? 'Başkanı olduğunuz' : 'Üyesi olduğunuz'} ${zumre} zümresinin ${disarida ? 'okul dışı' : 'okul içi'} etkinliği yaklaşıyor. Hazırlıkları planlamanız için hatırlatıyoruz.`,
            rows: [
              ['Etkinlik', ad],
              ['Tarih', ne],
              ['Yer', disarida ? 'Okul dışı' : 'Okul içi'],
              ['Sınıf', siniflar],
              ['Birim', clean(ev.birim)],
              ['Zümre', zumre || 'Okul geneli'],
            ],
            buttonLabel: 'Akademik takvimi aç',
            url,
            footer: 'Okul dışı etkinlik 12 gün, okul içi 6 gün önce; günü belli olmayan okul içi etkinlik ay başından 1 gün önce bir kez bildirilir. Zümre üyeleri: Akademik takvim › Zümreler.',
          }),
        });
      }
      isaret.push({ anahtar, tarih, alici: alicilar.length });
    }
    if (!items.length) continue;
    out.kurum++;
    const owner = { authId: null, name: '', email: '', kurumId };
    const sender = await resolveSender(owner);
    const summary = await deliver(sender, owner, items, deadline);
    let ok = true;
    if (summary) {
      out.sent += summary.sent || 0;
      out.failed += summary.failed || 0;
      out.skipped += summary.skipped || 0;
      // gönderen hesabı yoksa, süre bittiyse ya da hata olduysa sonraki turda yeniden denenir (gidenler tekrar gitmez)
      if (summary.notConfigured || (summary.remaining || 0) > 0 || (summary.failed || 0) > 0) ok = false;
    }
    if (ok) await rest('rpc/akademik_takvim_hatirlat_isaretle', { token: 'service', method: 'POST', body: { p_kurum: kurumId, p_kayitlar: isaret } });
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 375: akademik takvim etkinlik durumu
// (1) Zümresi yazılı etkinlik bitince zümre öğretmenlerine "yapıldı mı?" sorusu: ay olarak verilen ayın son günü, tek gün
//     ertesi gün, birkaç gün / hafta son günün ertesi; işaretlenmezse 2 gün sonra bir kez daha (akademik_durum_sor_tara).
// (2) Öğretmen işaretleyince zümre başkanı + idareye e-posta; SMS yalnız Ertelendi ve İptal edildi'de (akademik_durum_bildir_tara).
const AKT_DURUM_AD = { yapildi: 'Yapıldı', yapilmadi: 'Yapılmadı', ertelendi: 'Ertelendi', iptal: 'İptal edildi' };
const istSaat = () => new Date(Date.now() + 3 * 3600000).getUTCHours();
async function aktRpc(fn, body) {
  try {
    return await rest(`rpc/${fn}`, { token: 'service', method: 'POST', body });
  } catch (err) {
    if (err && (err.status === 404 || err.code === 'PGRST202' || err.code === '42883' || err.code === '42P01')) return null; // 375 kurulu değil
    throw err;
  }
}
function aktAlicilar(list) {
  const out = [];
  const goruldu = new Set();
  for (const a of Array.isArray(list) ? list : []) {
    const em = String((a && a.email) || '').trim().toLowerCase();
    if (!isEmail(em) || goruldu.has(em)) continue;
    goruldu.add(em);
    out.push({ email: em, ad: clean(a.ad), baskan: !!a.baskan });
  }
  return out;
}
/** Kurum adına gönderir; tamamı gittiyse true (gitmeyen olursa işaretlenmez, sonraki turda yeniden denenir; gidenler tekrar gitmez) */
async function aktGonder(kurumId, items, deadline, out, opts = {}) {
  const owner = { authId: null, name: '', email: '', kurumId };
  const sender = await resolveSender(owner, opts);
  const summary = await deliver(sender, owner, items, deadline);
  if (!summary) return true;
  out.sent += summary.sent || 0;
  out.failed += summary.failed || 0;
  out.skipped += summary.skipped || 0;
  return !(summary.notConfigured || (summary.remaining || 0) > 0 || (summary.failed || 0) > 0);
}
async function actionAkademikDurumSor(req, deadline) {
  const out = { kurum: 0, etkinlik: 0, sent: 0, failed: 0, skipped: 0 };
  if (istSaat() < AKT_SABAH_SAAT) return out;
  const list = await aktRpc('akademik_durum_sor_tara', {});
  const url = appUrl(req);
  const durumUrl = `${String(url).replace(/\/+$/, '')}/?akt-durum=1`;
  for (const k of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    if (!KURUM_ID_RE.test(kurumId)) continue;
    const items = [];
    const isaret = [];
    for (const ev of Array.isArray(k.etkinlikler) ? k.etkinlikler : []) {
      const anahtar = String((ev && ev.anahtar) || '');
      const tarih = String((ev && ev.tarih) || '');
      if (!/^[a-f0-9]{32}$/.test(anahtar) || !/^\d{4}-\d{2}-\d{2}$/.test(tarih)) continue;
      const kez = ev.kez === 2 ? 2 : 1;
      const ad = clean(ev.ad).slice(0, 200);
      const zumre = clean(ev.zumre).slice(0, 80);
      const neKisa = aktTarihYazi(ev, true);
      const siniflar = (Array.isArray(ev.siniflar) ? ev.siniflar : []).map(clean).filter(Boolean).join(', ');
      const subject = (kez === 1 ? `Etkinlik yapıldı mı? ${ad} – ${neKisa}` : `Hatırlatma: ${ad} etkinliğinin durumu bekleniyor`).slice(0, 160);
      const smsText = `${ad.slice(0, 60)} (${neKisa}) yapıldı mı? Durumu akademik takvimde işaretleyin: ${url}`.slice(0, 300);
      const alicilar = aktAlicilar(ev.alicilar);
      if (!alicilar.length) continue;
      out.etkinlik++;
      for (const a of alicilar) {
        items.push({
          event: 'akademik-durum-sor',
          refId: `${kurumId}|${anahtar}|${kez}`,
          refTitle: subject,
          to: a.email,
          toName: a.ad,
          role: 'ogretmen',
          subject,
          smsText,
          ...layout({
            heading: kez === 1 ? 'Etkinlik yapıldı mı?' : 'Etkinliğin durumu bekleniyor',
            greeting: a.ad ? `Merhaba ${a.ad},` : 'Merhaba,',
            intro: zumre
              ? `${zumre} zümresinin etkinliğinin süresi doldu. Lütfen sitede ana sayfanızdaki akademik takvim satırından Yapıldı, Yapılmadı, Ertelendi ya da İptal edildi olarak işaretleyin. İşaretlediğinizde zümre başkanına ve idareye bildirilir.`
              : `Okul geneli etkinliğin süresi doldu; zümresi olmadığı için idareye soruluyor. Lütfen akademik takvimde etkinliğe basıp Yapıldı, Yapılmadı, Ertelendi ya da İptal edildi olarak işaretleyin.`,
            rows: [
              ['Etkinlik', ad],
              ['Tarih', aktTarihYazi(ev, false)],
              ['Yer', ev.yer === 'dis' ? 'Okul dışı' : 'Okul içi'],
              ['Sınıf', siniflar],
              ['Zümre', zumre || 'Okul geneli'],
            ],
            buttonLabel: 'Durumu işaretle',
            url: durumUrl,
            footer: 'Ay olarak verilen etkinlik ayın son günü, tek günlük etkinlik ertesi gün, birkaç günlük etkinlik son günün ertesi sorulur. Zümreden biri işaretleyince soru kapanır; işaretlenmezse 2 gün sonra bir kez daha hatırlatılır.',
          }),
        });
      }
      isaret.push({ anahtar, tarih, kez });
    }
    if (!items.length) continue;
    out.kurum++;
    if (await aktGonder(kurumId, items, deadline, out)) await aktRpc('akademik_durum_sor_isaretle', { p_kurum: kurumId, p_kayitlar: isaret });
  }
  return out;
}
async function actionAkademikDurumBildir(req, deadline) {
  const out = { kurum: 0, durum: 0, sent: 0, failed: 0, skipped: 0 };
  const saat = istSaat();
  if (saat < 7 || saat >= 22) return out; // gece SMS / e-posta gitmez; sabah ilk turda gider
  const list = await aktRpc('akademik_durum_bildir_tara', {});
  const url = appUrl(req);
  for (const k of Array.isArray(list) ? list : []) {
    if (Date.now() > deadline) break;
    const kurumId = String((k && k.kurum_id) || '');
    if (!KURUM_ID_RE.test(kurumId)) continue;
    const items = [];
    const isaret = [];
    for (const d of Array.isArray(k.durumlar) ? k.durumlar : []) {
      const anahtar = String((d && d.anahtar) || '');
      const zaman = String((d && d.zaman) || '');
      const durum = String((d && d.durum) || '');
      if (!/^[a-f0-9]{32}$/.test(anahtar) || !zaman || !AKT_DURUM_AD[durum]) continue;
      isaret.push({ anahtar, zaman });
      const alicilar = aktAlicilar(d.alicilar);
      if (!alicilar.length) continue;
      out.durum++;
      const ad = clean(d.ad).slice(0, 200);
      const zumre = clean(d.zumre).slice(0, 80);
      const kim = clean(d.isaretleyen).slice(0, 80) || 'Zümre öğretmeni';
      const yeni = d.yeni_tarih ? aktTarihYazi({ tarih: d.yeni_tarih, bitis: d.yeni_bitis }, false) : '';
      const ne = AKT_DURUM_AD[durum];
      const subject = `${ne}: ${ad}`.slice(0, 160);
      const smsYok = durum !== 'ertelendi' && durum !== 'iptal';
      const smsText =
        durum === 'iptal'
          ? `${zumre || 'Okul geneli'}: ${ad.slice(0, 60)} etkinliği iptal edildi. ${url}`.slice(0, 300)
          : `${zumre || 'Okul geneli'}: ${ad.slice(0, 60)} etkinliği ${yeni ? `${yeni} tarihine` : 'ileri bir tarihe'} ertelendi. ${url}`.slice(0, 300);
      for (const a of alicilar) {
        items.push({
          event: 'akademik-durum',
          refId: `${kurumId}|${anahtar}|${Date.parse(zaman) || 0}`,
          refTitle: subject,
          to: a.email,
          toName: a.ad,
          role: 'ogretmen',
          subject,
          smsText,
          smsYok,
          ...layout({
            heading: `Etkinlik: ${ne}`,
            greeting: a.ad ? `Merhaba ${a.ad},` : 'Merhaba,',
            intro: zumre ? `${kim}, ${zumre} zümresinin etkinliğini "${ne}" olarak işaretledi.` : `${kim}, okul geneli etkinliği "${ne}" olarak işaretledi.`, // Aşama 724
            rows: [
              ['Etkinlik', ad],
              ['Tarih', trDate(String(d.tarih || '').slice(0, 10))],
              ['Durum', ne],
              ['Yeni tarih', yeni],
              ['Not', clean(d.aciklama).slice(0, 300)],
              ['Zümre', zumre || 'Okul geneli'],
              ['İşaretleyen', kim],
            ],
            buttonLabel: 'Akademik takvimi aç',
            url,
            footer: 'Bu bildirim zümre başkanına ve idareye (Müdür, Müdür Yrd., kurum yöneticisi) gider. SMS yalnız Ertelendi ve İptal edildi durumunda, Bildirim ayarları › Akademik takvim › SMS açıksa gönderilir.',
          }),
        });
      }
    }
    if (!isaret.length) continue;
    out.kurum++;
    const ok = items.length ? await aktGonder(kurumId, items, deadline, out) : true;
    if (ok) await aktRpc('akademik_durum_bildir_isaretle', { p_kurum: kurumId, p_kayitlar: isaret });
  }
  return out;
}

async function actionEtutCreated(caller, body, req, deadline) {
  const row = await fetchVisible('etuts', body.etutId, caller.token);
  const etut = await etutMailBilgiBagla(etutView(row)); // Aşama 468: konu satırı
  // Aşama 19: kopyalanan etütlerde e-posta kaydederken gitmez; etüt gününde otomatik gider (ya da hiç gitmez)
  if (etut.mailMode) return noMailYet(etut);
  // Etüdü yalnızca kaydeden öğretmen (veya yönetici) duyurabilir
  if (etut.createdById && caller.teacherId && etut.createdById !== caller.teacherId && !(await managesTeacher(caller, { teacherId: etut.createdById }))) {
    throw new HttpError(403, 'Bu etüdün e-postasını yalnızca etüdü oluşturan öğretmen gönderebilir.');
  }
  const students = await studentsByIds(etut.studentIds, caller.token);
  const teachers = await resolveEtutTeachers(etut.teacherIds, etut.teacherName);
  const teacher = teachers[0] || null;
  const url = appUrl(req);
  const teacherName = teachers.length ? teachers.map((t) => t.name).join(', ') : etut.teacherName || caller.name;
  const items = students.map((s) => ({
    event: 'etut-created',
    refId: etut.id,
    refTitle: `${etut.subject} – ${etut.topic}`,
    to: s.email,
    toName: s.name,
    role: 'ogrenci',
    studentId: s.id,
    ...etutStudentMail(etut, s, teacherName, url),
  }));
  const teacherResults = [];
  for (const t of teachers) {
    if (t.authId && t.authId === caller.authId) teacherResults.push({ status: 'self', name: t.name });
    else if (!isEmail(t.email)) teacherResults.push({ status: 'no-email', name: t.name });
    else if (items.some((it) => it.role === 'ogretmen' && it.to.toLowerCase() === t.email.toLowerCase())) teacherResults.push({ status: 'queued', name: t.name });
    else {
      items.push({
        event: 'etut-created',
        refId: etut.id,
        refTitle: `${etut.subject} – ${etut.topic}`,
        to: t.email,
        toName: t.name,
        role: 'ogretmen',
        ...etutTeacherMail('etut-created', etut, t, students, caller.name, url),
      });
      teacherResults.push({ status: 'queued', name: t.name });
    }
  }
  const teacherResult = teacherResults[0] || { status: 'none' };
  void teacher;
  const sender = await resolveSender(caller, { etutYonetim: true }); // Aşama 601
  const summary = await deliver(sender, caller, items, deadline);
  return {
    ok: true,
    total: items.length,
    students: students.length,
    teacher: teacherResult,
    teachers: teacherResults,
    ...summary,
  };
}

async function actionEtutTeacherOnly(kind, caller, body, req, deadline) {
  const row = await fetchVisible('etuts', body.etutId, caller.token);
  const etut = await etutMailBilgiBagla(etutView(row)); // Aşama 468: konu satırı
  // Aşama 19: kopyalanan etütte değişiklik e-postası gitmez. İptal e-postası yalnızca etüdün haberi
  // zaten gönderilmişse gider (kimseye haber verilmemiş bir etüdün iptali bildirilmez).
  if (etut.mailMode) {
    if (kind !== 'etut-cancelled') return noMailYet(etut);
    const sentBefore = await rest(`mail_log?select=id&status=eq.sent&event=eq.etut-scheduled&ref_id=eq.${encodeURIComponent(etut.id)}&limit=1`, { token: 'service' });
    if (!(sentBefore || []).length) return noMailYet(etut);
  }
  const url = appUrl(req);
  const students = kind === 'etut-cancelled' ? [] : await studentsByIds(etut.studentIds, caller.token);
  const currentList = await resolveEtutTeachers(etut.teacherIds, etut.teacherName);
  const items = [];
  const notes = [];
  const push = (k, t) => {
    if (!t) return;
    if (t.authId && t.authId === caller.authId) return notes.push({ status: 'self', name: t.name });
    if (!isEmail(t.email)) return notes.push({ status: 'no-email', name: t.name });
    items.push({
      event: k,
      refId: etut.id,
      refTitle: `${etut.subject} – ${etut.topic}`,
      to: t.email,
      toName: t.name,
      role: 'ogretmen',
      ...etutTeacherMail(k, etut, t, students, caller.name, url, changes),
    });
    notes.push({ status: 'queued', name: t.name });
  };
  const changes = (Array.isArray(body.changes) ? body.changes : [])
    .slice(0, 12)
    .map((c) => ({
      label: clean(c && c.label).slice(0, 40),
      from: clean(c && c.from).slice(0, 160),
      to: clean(c && c.to).slice(0, 160),
    }))
    .filter((c) => c.label);
  if (kind === 'etut-cancelled') currentList.forEach((t) => push('etut-cancelled', t));
  else {
    // Önceki öğretmenler: liste (Aşama 14) ya da tek öğretmen (eski sürüm)
    const prevIds = Array.isArray(body.previousTeacherIds)
      ? uniqIds(body.previousTeacherIds)
      : typeof body.previousTeacherId === 'string' && body.previousTeacherId
        ? [body.previousTeacherId]
        : null;
    const curIds = currentList.map((t) => t.id);
    if (prevIds) {
      for (const id of prevIds.filter((id) => !curIds.includes(id))) push('etut-unassigned', await resolveEtutTeacher(id, null));
      for (const t of currentList) {
        if (!prevIds.includes(t.id)) push('etut-assigned', t);
        else if (changes.length) push('etut-changed', t);
      }
    } else if (changes.length) currentList.forEach((t) => push('etut-changed', t));
  }
  const sender = await resolveSender(caller, { etutYonetim: true }); // Aşama 601
  const summary = await deliver(sender, caller, items, deadline);
  return { ok: true, total: items.length, teachers: notes, ...summary };
}

// ----------------------------------------------------------------------------- Soru hedefi (Aşama 10)
function addDaysYmd(ymd, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days));
  return d.toISOString().slice(0, 10);
}
function questionTargetView(row) {
  const d = row && row.data && typeof row.data === 'object' ? row.data : {};
  const start = row.week_start_date || d.weekStartDate || '';
  const days = Math.max(1, Math.min(366, Math.round(Number(d.targetDays) || 7)));
  const end = /^\d{4}-\d{2}-\d{2}$/.test(String(d.weekEndDate || '')) ? d.weekEndDate : addDaysYmd(start, days - 1);
  const total = Math.max(0, Math.round(Number(d.targetQuestions || d.weeklyTarget) || 0));
  const daily = Math.max(0, Math.round(Number(d.dailyTarget) || (total && days ? total / days : 0)));
  let subjects = [];
  if (Array.isArray(d.subjectTargets)) subjects = d.subjectTargets.map((x) => [clean(x && x.subject), Number(x && x.target) || 0]);
  else if (d.subjectTargets && typeof d.subjectTargets === 'object') subjects = Object.entries(d.subjectTargets).map(([k, v]) => [clean(k), Number(v) || 0]);
  subjects = subjects.filter(([k, v]) => k && v > 0).slice(0, 20);
  return {
    id: row.id,
    isClass: row.target_type === 'class' || (!row.student_id && !!row.class_id),
    studentId: row.student_id || null,
    classId: row.class_id || null,
    className: clean(d.className),
    start,
    end,
    days,
    total,
    daily,
    subject: clean(d.subject),
    subjects,
    notes: clean(d.notes).slice(0, 400),
    ownerName: clean(d.assignedByTeacherName || (d.assignedBy && d.assignedBy !== 'Öğretmen' ? d.assignedBy : '')),
    createdBy: row.created_by || null,
  };
}
function questionTargetMail(t, student, teacherName, url, updated) {
  const scope = t.subject ? `${t.subject} ` : '';
  const subject = `${updated ? 'Soru hedefin güncellendi' : 'Yeni soru hedefin'}: ${t.total} ${scope}soru (${trDate(t.start).split(' ').slice(0, 2).join(' ')} – ${trDate(t.end).split(' ').slice(0, 2).join(' ')})`;
  const body = layout({
    heading: updated ? 'Soru hedefin güncellendi' : 'Yeni bir soru hedefin var',
    greeting: `Merhaba ${clean(student.name)},`,
    intro: `${teacherName} öğretmenin senin için ${t.days} günlük bir ${t.subject ? `${t.subject} ` : ''}soru çözme hedefi belirledi. Çözdüğün soruları her gün sisteme girmeyi unutma.`,
    rows: [
      ['Başlangıç', trDate(t.start)],
      ['Bitiş', trDate(t.end)],
      ['Toplam hedef', `${t.total} soru`],
      ['Günlük hedef', t.daily ? `${t.daily} soru/gün` : ''],
      ['Ders', t.subject || 'Tüm dersler'],
      ['Ders hedefleri', t.subjects.map(([k, v]) => `${k}: ${v}`).join(', ')],
      ['Sınıf', t.isClass ? t.className : ''],
      ['Öğretmen notu', t.notes],
      ['Hedefi veren', teacherName],
    ],
    buttonLabel: 'Soru takibini aç',
    url,
  });
  return { subject, ...body };
}

async function actionQuestionTarget(caller, body, req, deadline) {
  const row = await fetchVisible('question_targets', body.targetId, caller.token);
  const t = questionTargetView(row);
  // Hedefin e-postasını yalnızca hedefi veren öğretmen (veya yönetici) gönderebilir
  if (t.createdBy && t.createdBy !== caller.authId && !(await managesTeacher(caller, { authId: t.createdBy }))) {
    throw new HttpError(403, 'Bu hedefin e-postasını yalnızca hedefi veren öğretmen gönderebilir.');
  }
  if (!t.start || !t.total) throw new HttpError(400, 'Hedef bilgisi eksik.');
  // Süresi bitmiş hedef duyurulmaz
  if (t.end && t.end < istanbulDate(0)) {
    return { ok: true, total: 0, expired: true, sent: 0, failed: 0, skipped: 0, noEmail: 0, remaining: 0, errors: [] };
  }
  const students = t.isClass
    ? t.classId
      ? await studentsByClasses([t.classId], caller.token)
      : []
    : t.studentId
      ? await studentsByIds([t.studentId], caller.token)
      : [];
  const url = appUrl(req);
  const teacherName = t.ownerName || caller.name;
  // Aynı içerik tekrar kaydedilirse e-posta yeniden gitmez; içerik değişirse yeni e-posta gider
  const sig = crypto
    .createHash('sha1')
    .update(JSON.stringify([t.start, t.end, t.total, t.daily, t.subject, t.subjects, t.notes]))
    .digest('hex')
    .slice(0, 12);
  const updated = body.mode === 'updated';
  const items = students.map((s) => ({
    event: 'question-target',
    refId: `${t.id}#${sig}`,
    refTitle: `Soru hedefi: ${t.total} soru${t.subject ? ` (${t.subject})` : ''}`,
    to: s.email,
    toName: s.name,
    role: 'ogrenci',
    studentId: s.id,
    ...questionTargetMail(t, s, teacherName, url, updated),
  }));
  const sender = await resolveSender(caller);
  const summary = await deliver(sender, caller, items, deadline);
  return { ok: true, total: students.length, ...summary };
}

// ----------------------------------------------------------------------------- Öğretmen hesap bildirimleri (Aşama 11)
async function teacherAccessSummary(t) {
  if (t.is_admin) return { classes: 'Yönetici olarak tüm sınıflar', students: '' };
  if (!t.auth_user_id) return { classes: 'Henüz yetki verilmedi', students: '' };
  const authId = encodeURIComponent(t.auth_user_id);
  let classNames = [];
  let studentCount = 0;
  try {
    const cls = await rest(`teacher_class_access?select=class_id&teacher_auth_id=eq.${authId}`, { token: 'service' });
    const ids = (cls || []).map((r) => r.class_id).filter(Boolean);
    if (ids.length) {
      const rows = await rest(`classes?select=id,name&id=in.${inList(ids)}`, { token: 'service' });
      classNames = (rows || []).map((r) => clean(r.name)).filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr'));
    }
    const st = await rest(`teacher_student_access?select=student_id&teacher_auth_id=eq.${authId}`, { token: 'service' });
    studentCount = (st || []).length;
  } catch {}
  return {
    classes: classNames.length ? classNames.join(', ') : 'Sınıf yetkisi yok',
    students: studentCount ? `${studentCount} öğrenci (sınıf dışında ayrıca)` : '',
  };
}

function teacherMail(kind, t, ctx) {
  const { url, adminName, password, changes, access } = ctx;
  const loginRows = [
    ['Giriş adresi', url],
    ['Giriş', 'Giriş ekranında "Öğretmen" sekmesini seçin'],
    ['Kullanıcı adı', t.username],
    ['Şifre', password],
  ];
  const pwFooter = password
    ? 'Güvenliğiniz için ilk girişten sonra profil menüsünden şifrenizi değiştirin. Bu e-postayı kimseyle paylaşmayın.'
    : undefined;
  const greeting = `Merhaba ${clean(t.name)},`;
  if (kind === 'created') {
    return {
      subject: 'Öğretmen hesabınız açıldı',
      ...layout({
        heading: 'Öğretmen hesabınız açıldı',
        greeting,
        intro: `${adminName} sizin için biliredu'da bir öğretmen hesabı açtı. Giriş bilgileriniz aşağıdadır.`,
        rows: [...loginRows, ['Branş', t.branch]],
        buttonLabel: 'Sisteme giriş yap',
        url,
        footer: pwFooter,
      }),
    };
  }
  if (kind === 'updated') {
    const rows = (changes || []).map((c) => [c.label, c.value]);
    if (password) rows.push(['Yeni şifre', password]);
    if (password || (changes || []).some((c) => c.login)) rows.push(['Kullanıcı adı', t.username], ['Giriş adresi', url]);
    return {
      subject: password ? 'Hesap bilgileriniz ve şifreniz güncellendi' : 'Hesap bilgileriniz güncellendi',
      ...layout({
        heading: 'Hesap bilgileriniz güncellendi',
        greeting,
        intro: `${adminName} hesap bilgilerinizde değişiklik yaptı. Güncel bilgiler aşağıdadır. Bu değişikliği beklemiyorsanız yöneticinizle görüşün.`,
        rows,
        buttonLabel: 'Sisteme giriş yap',
        url,
        footer: pwFooter,
      }),
    };
  }
  if (kind === 'access') {
    return {
      subject: 'Sınıf ve öğrenci erişim yetkileriniz güncellendi',
      ...layout({
        heading: 'Erişim yetkileriniz güncellendi',
        greeting,
        intro: `${adminName} sistemde görebileceğiniz sınıfları ve öğrencileri güncelledi. Değişiklik bir sonraki girişinizde (en geç 1 saat içinde) tamamen geçerli olur.`,
        rows: [
          ['Yetkili sınıflar', access && access.classes],
          ['Ek öğrenciler', access && access.students],
        ],
        buttonLabel: 'Sisteme giriş yap',
        url,
      }),
    };
  }
  if (kind === 'role') {
    const admin = !!t.is_admin;
    return {
      subject: admin ? 'Size yönetici yetkisi verildi' : 'Yönetici yetkiniz kaldırıldı',
      ...layout({
        heading: admin ? 'Yönetici yetkisi verildi' : 'Yönetici yetkiniz kaldırıldı',
        greeting,
        intro: admin
          ? `${adminName} hesabınıza yönetici yetkisi verdi. Artık kullanıcı yönetimi ve tüm sınıflara erişim dahil yönetici işlemlerini yapabilirsiniz.`
          : `${adminName} hesabınızdaki yönetici yetkisini kaldırdı. Öğretmen olarak, size verilen sınıf ve öğrencilerle çalışmaya devam edebilirsiniz.`,
        rows: [['Yeni rol', admin ? 'Yönetici' : 'Öğretmen']],
        buttonLabel: 'Sisteme giriş yap',
        url,
      }),
    };
  }
  if (kind === 'suspended') {
    return {
      subject: 'Hesabınız geçici olarak askıya alındı',
      ...layout({
        heading: 'Hesabınız askıya alındı',
        greeting,
        intro: `${adminName} hesabınızı geçici olarak askıya aldı. Hesap yeniden açılana kadar sisteme giriş yapamazsınız. Bilgi için yöneticinizle görüşün.`,
        rows: [['Durum', 'Askıda']],
      }),
    };
  }
  return {
    subject: 'Hesabınız yeniden açıldı',
    ...layout({
      heading: 'Hesabınız yeniden açıldı',
      greeting,
      intro: `${adminName} hesabınızı yeniden etkinleştirdi. Kullanıcı adınız ve şifrenizle tekrar giriş yapabilirsiniz.`,
      rows: [['Durum', 'Aktif'], ['Kullanıcı adı', t.username]],
      buttonLabel: 'Sisteme giriş yap',
      url,
    }),
  };
}

function oldEmailNoticeMail(t, newEmail, adminName) {
  return {
    subject: 'Hesabınızın e-posta adresi değiştirildi',
    ...layout({
      heading: 'E-posta adresiniz değiştirildi',
      greeting: `Merhaba ${clean(t.name)},`,
      intro: `${adminName}, okul sistemindeki öğretmen hesabınızın e-posta adresini değiştirdi. Bundan sonraki bildirimler yeni adrese gidecek. Bu değişikliği beklemiyorsanız yöneticinizle görüşün.`,
      rows: [['Yeni adres', newEmail]],
    }),
  };
}

async function actionTeacherAccount(caller, body, req, deadline) {
  if (!caller.isAdmin && !caller.isKurumAdmin) throw new HttpError(403, 'Öğretmen hesap e-postalarını yalnızca yönetici gönderebilir.');
  const kind = String(body.kind || '');
  const event = TEACHER_EVENTS[kind];
  if (!event) throw new HttpError(400, 'Geçersiz bildirim türü.');
  const id = String(body.teacherId || '');
  if (!id || id.length > 120 || id.startsWith('__')) throw new HttpError(400, 'Geçersiz öğretmen kimliği.');
  const rows = await rest(`teachers?select=id,name,username,email,branch,is_admin,status,auth_user_id&id=eq.${encodeURIComponent(id)}`, {
    token: 'service',
  });
  const t = rows && rows[0];
  if (!t) throw new HttpError(404, 'Öğretmen bulunamadı.');
  if (!caller.isAdmin && (t.is_admin || !(await managesTeacher(caller, { teacherId: t.id })))) {
    throw new HttpError(403, 'Bu öğretmenin hesap e-postasını gönderme yetkiniz yok.');
  }
  const empty = { ok: true, total: 0, sent: 0, failed: 0, skipped: 0, noEmail: 0, remaining: 0, errors: [] };
  // Yönetici kendi hesabını düzenliyorsa kendisine e-posta gönderilmez
  if (t.auth_user_id && t.auth_user_id === caller.authId) return { ...empty, teacher: { status: 'self', name: t.name } };

  const url = appUrl(req);
  const password = (kind === 'created' || kind === 'updated') && typeof body.password === 'string' ? body.password.trim().slice(0, 100) : '';
  const changes = (Array.isArray(body.changes) ? body.changes : [])
    .slice(0, 12)
    .map((c) => ({ label: clean(c && c.label).slice(0, 60), value: clean(c && c.value).slice(0, 200), login: !!(c && c.login) }))
    .filter((c) => c.label);
  if (kind === 'updated' && !changes.length && !password) return { ...empty, unchanged: true };
  const access = kind === 'access' ? await teacherAccessSummary(t) : null;
  const ctx = { url, adminName: caller.name, password, changes, access };

  const items = [];
  let teacherResult;
  if (isEmail(t.email)) {
    items.push({
      event,
      refId: t.id,
      refTitle: `${t.name} – ${kind}`,
      to: t.email,
      toName: t.name,
      role: 'ogretmen',
      repeatLimit: TEACHER_REPEAT_LIMIT,
      ...teacherMail(kind, t, ctx),
    });
    teacherResult = { status: 'queued', name: t.name };
  } else {
    teacherResult = { status: 'no-email', name: t.name };
  }
  // E-posta adresi değiştiyse eski adrese yalnızca kısa bir bilgi gider (şifre ve diğer bilgiler gitmez)
  const prev = typeof body.previousEmail === 'string' ? body.previousEmail.trim() : '';
  if (kind === 'updated' && isEmail(prev) && isEmail(t.email) && prev.toLowerCase() !== t.email.trim().toLowerCase()) {
    items.push({
      event: 'teacher-email-changed',
      refId: t.id,
      refTitle: `${t.name} – eski adres bilgisi`,
      to: prev,
      toName: t.name,
      role: 'ogretmen',
      repeatLimit: TEACHER_REPEAT_LIMIT,
      ...oldEmailNoticeMail(t, t.email, caller.name),
    });
  }
  if (!items.length) return { ...empty, total: 1, teacher: teacherResult };
  const sender = await resolveSender(caller);
  const summary = await deliver(sender, caller, items, deadline);
  return { ok: true, total: items.length, teacher: teacherResult, ...summary };
}

function istanbulDate(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

async function actionReminders(req, deadline) {
  const tomorrow = istanbulDate(1);
  // Son teslim yerel ("2026-10-05T23:59") veya UTC ("2026-10-04T21:30:00Z") kaydedilmiş olabilir
  const candidates = [];
  for (const day of [tomorrow, istanbulDate(0)]) {
    const part = await rest(`homeworks?select=*&due_date=like.${day}*`, {
      token: 'service',
    });
    candidates.push(...(part || []));
  }
  const seenIds = new Set();
  const hws = candidates.filter((h) => {
    if (!h || typeof h.id !== 'string' || h.id.startsWith('__') || seenIds.has(h.id)) return false;
    seenIds.add(h.id);
    return toIstanbulLocal(h.due_date).startsWith(tomorrow);
  });
  const url = appUrl(req);
  let total = null;
  const perHomework = [];
  let leftover = 0;
  for (const hw of hws) {
    if (Date.now() > deadline) {
      leftover++;
      continue;
    }
    try {
      const students = await homeworkStudents(hw, 'service');
      if (!students.length) continue;
      // Aşama 709 (B14-01): tek kural (api/_odevKural.js): gerçek teslim, "Yaptı" ve "İzinli" hatırlatma almaz; boş teslim alır
      const subs = await rest(
        `homework_submissions?select=*&homework_id=eq.${encodeURIComponent(hw.id)}`,
        { token: 'service' },
      );
      const done = new Set(
        (subs || [])
          .filter((s) => !hatirlatmaGerekir(s))
          .map((s) => s.student_id),
      );
      const pending = students.filter((s) => !done.has(s.id));
      if (!pending.length) continue;
      let teacher = {
        authId: hw.teacher_auth_id || null,
        name: hw.teacher_name || 'Öğretmen',
        email: '',
      };
      if (hw.teacher_auth_id) {
        const t = await rest(`teachers?select=name,email&auth_user_id=eq.${hw.teacher_auth_id}`, { token: 'service' });
        if (t && t[0])
          teacher = {
            authId: hw.teacher_auth_id,
            name: t[0].name,
            email: t[0].email || '',
          };
      }
      hw.resources_titles = Array.isArray(hw.meta && hw.meta.resources)
        ? hw.meta.resources.map((r) => r && r.title).filter(Boolean)
        : [];
      const items = pending.map((s) => ({
        event: 'homework-reminder',
        refId: `${hw.id}@${tomorrow}`, // Aşama 714 (B14-03): son teslim ertelenince yeni tarihe de hatırlatma (bir kez)
        refTitle: hw.title,
        to: s.email,
        toName: s.name,
        role: 'ogrenci',
        studentId: s.id,
        ...homeworkMail(hw, s, teacher.name, url, true),
      }));
      const sender = await resolveSender(teacher);
      const summary = await deliver(sender, teacher, items, deadline);
      perHomework.push({
        id: hw.id,
        title: hw.title,
        sent: summary.sent,
        failed: summary.failed,
        skipped: summary.skipped,
        noEmail: summary.noEmail,
      });
      total = mergeSummaries(total, summary);
    } catch (err) {
      console.error('[mail] hatırlatma hatası', hw.id, err && err.message);
      total = mergeSummaries(total, {
        sent: 0,
        failed: 0,
        skipped: 0,
        noEmail: 0,
        remaining: 0,
        errors: [`${hw.title}: ${err && err.message}`],
      });
    }
  }
  return {
    ok: true,
    date: tomorrow,
    homeworks: perHomework,
    leftoverHomeworks: leftover,
    ...(total || {
      sent: 0,
      failed: 0,
      skipped: 0,
      noEmail: 0,
      remaining: 0,
      errors: [],
    }),
  };
}

// ----------------------------------------------------------------------------- Giriş noktası
// ============================================================================
// HAFTALIK PLAN: E-POSTA, İŞARETLEME BAĞLANTISI VE ÖĞRETMEN RAPORU (Aşama 22)
//  * plan-group : öğretmen planı gönderirken bir "gönderim grubu" açar (tek öğrenci / seçili öğrenciler / sınıf).
//  * plan-mail  : öğrenciye planı e-postayla (gövdede tablo + PDF eki) gönderir; e-postada kişisel işaretleme bağlantısı vardır.
//  * plan-get / plan-mark : giriş gerektirmeyen işaretleme sayfası (imzalı bağlantı).
//  * Zamanlanmış görev: planın son görev günü saat 20:00'de öğretmene rapor (sınıfa verildiyse toplu karne).
//    Öğrencilere e-posta gönderilmemiş gruplar için rapor gitmez.
//  * Aşama 441: plan-veli : öğretmen "Velilere de e-posta" işaretlediyse plan her öğrencinin kayıtlı velilerine gider
//    (yalnız kendi çocuğunun planı; işaretleme bağlantısı yok). Aynı grubun 20:00 raporu velilere de gider
//    (öğrenci başına, yalnız kendi çocuğu). İşaretlenmezse veliye hiçbir şey gitmez (otomatik veli kopyası kapalı).
// ============================================================================
const PLAN_DAY_NAMES = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const PLAN_DAY_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
// Esnek hafta başlangıcı: plan Pazartesi dışında bir günde başlayabilir; gün adı gerçek tarihten hesaplanır.
// "day" = planın başlangıcından itibaren gün sırası (Pazartesi başlayan eski planlarda 0 = Pazartesi).
function planDowIndex(weekStart, day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(addDaysYmd(weekStart, day));
  if (!m) return ((Number(day) % 7) + 7) % 7;
  return (new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay() + 6) % 7; // Pazartesi = 0 … Pazar = 6
}
const planDayName = (weekStart, day) => PLAN_DAY_NAMES[planDowIndex(weekStart, day)];
const planDayShort = (weekStart, day) => PLAN_DAY_SHORT[planDowIndex(weekStart, day)];
// Aşama 779 (Mustafa, 18 Ara): sonuç raporu planın SON GÜNÜNDEN (hafta başı + 6) sonraki gün sabah 08:00'de gider.
// Eskiden görev verilen son gün 20:00'de gidiyordu (öğrencinin son gün akşam işaretledikleri rapora girmiyordu).
const PLAN_REPORT_MINUTE = 8 * 60;
const PLAN_LINK_EXTRA_DAYS = 21; // işaretleme bağlantısı hafta bittikten sonra 3 hafta daha açılır
const PLAN_PDF_MAX_BYTES = 3 * 1024 * 1024;
const PLAN_MAX_STUDENTS = 80;

const planIdOf = (studentId, weekStart) => `plan-${studentId}-${weekStart}`;
const isWeekStart = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
function planDateText(weekStart, day) {
  const d = addDaysYmd(weekStart, day);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  return m ? `${+m[3]} ${AYLAR[+m[2] - 1]}` : d;
}
function planWeekText(weekStart) {
  const end = addDaysYmd(weekStart, 6);
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(weekStart);
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(end);
  if (!a || !b) return weekStart;
  return a[2] === b[2] ? `${+a[3]}–${+b[3]} ${AYLAR[+b[2] - 1]} ${b[1]}` : `${+a[3]} ${AYLAR[+a[2] - 1]} – ${+b[3]} ${AYLAR[+b[2] - 1]} ${b[1]}`;
}
function planKey(base) {
  const b = base || linkBases()[0]; // Aşama 402: imzalama yeni anahtarla; doğrulama readPlanToken'da ikisini de dener
  return crypto.createHash('sha256').update(`study-plan:${b}`).digest();
}
function makePlanToken(planId, studentId, weekStart) {
  const end = Date.parse(`${addDaysYmd(weekStart, 7)}T00:00:00Z`) || Date.now();
  const payload = b64u(JSON.stringify({ p: String(planId), s: String(studentId), x: Math.floor(end / 1000) + PLAN_LINK_EXTRA_DAYS * 86400 }));
  const sig = b64u(crypto.createHmac('sha256', planKey()).update(payload).digest());
  return `${payload}.${sig}`;
}
function planMarkUrl(base, planId, studentId, weekStart) {
  if (!base) return '';
  return `${String(base).replace(/\/+$/, '')}/?plan=${makePlanToken(planId, studentId, weekStart)}`;
}
function readPlanToken(token) {
  const bad = 'Plan bağlantısı geçersiz. Bağlantıyı e-postadan eksiksiz açtığınızdan emin olun.';
  if (typeof token !== 'string' || token.length > 800 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new HttpError(400, bad);
  const [payload, sig] = token.split('.');
  const a = Buffer.from(sig);
  const imzaDogru = linkBases().some((base) => {
    const b = Buffer.from(b64u(crypto.createHmac('sha256', planKey(base)).update(payload).digest()));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (!imzaDogru) throw new HttpError(400, bad);
  let data;
  try {
    data = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    throw new HttpError(400, bad);
  }
  if (!data || typeof data.p !== 'string' || typeof data.s !== 'string') throw new HttpError(400, bad);
  if (!(Number(data.x) > Date.now() / 1000)) throw new HttpError(410, 'Bu plan bağlantısının süresi dolmuş.');
  return { planId: data.p, studentId: data.s };
}
// Aşama 164: yalnız GÖNDERİLMİŞ görevler (sent_at); groupId verilirse yalnız o gönderimin (öğretmenin) görevleri
async function planItemsFor(planIds, groupId) {
  if (!planIds.length) return [];
  const out = [];
  const byGroup = groupId ? `&group_id=eq.${encodeURIComponent(groupId)}` : '';
  for (let i = 0; i < planIds.length; i += 60) {
    const rows = await rest(
      `study_plan_items?select=id,plan_id,student_id,day,subject,book,note,position,created_by_name,done_at,mailed_at&plan_id=in.${inList(planIds.slice(i, i + 60))}&sent_at=not.is.null${byGroup}&order=day.asc,position.asc`,
      { token: 'service' },
    );
    out.push(...(rows || []));
  }
  return out;
}
const sortPlanItems = (items) =>
  [...items].sort((x, y) => x.day - y.day || (x.position || 0) - (y.position || 0) || String(x.subject).localeCompare(String(y.subject), 'tr'));

// ----------------------------------------------------------------------------- Öğrenciye giden plan e-postası
function planTableBlock(weekStart, items, withStatus) {
  const days = PLAN_DAY_NAMES.map((_, d) => ({ name: planDayName(weekStart, d), d, list: sortPlanItems(items.filter((i) => i.day === d)) })).filter((x) => x.list.length);
  const html = days
    .map(
      (x) =>
        `<p style="margin:16px 0 6px;font-size:13px;font-weight:700;color:#1f2a44">${esc(x.name)} · ${esc(planDateText(weekStart, x.d))}</p>` +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e6ef;border-radius:10px;border-collapse:separate;overflow:hidden">` +
        x.list
          .map(
            (i) =>
              `<tr><td style="padding:8px 10px;border-bottom:1px solid #eef0f5;font-size:13px;color:#0f172a;vertical-align:top;width:34%"><strong>${esc(i.subject)}</strong>${i.book ? `<br><span style="color:#64748b;font-size:12px">${esc(i.book)}</span>` : ''}</td>` +
              `<td style="padding:8px 10px;border-bottom:1px solid #eef0f5;font-size:13px;color:#334155;vertical-align:top">${esc(i.note || '-').replace(/\n/g, '<br>')}</td>` +
              (withStatus
                ? `<td style="padding:8px 10px;border-bottom:1px solid #eef0f5;font-size:13px;font-weight:700;white-space:nowrap;vertical-align:top;width:92px;text-align:right;color:${i.done_at ? '#047857' : '#b91c1c'}">${i.done_at ? '✓ Yaptı' : '✗ Yapmadı'}</td>`
                : ''),
          )
          .join('') +
        `</table>`,
    )
    .join('');
  const text = days
    .map((x) => `${x.name} (${planDateText(weekStart, x.d)}):\n${x.list.map((i) => `  - ${i.subject}${i.book ? ` / ${i.book}` : ''}: ${i.note || '-'}${withStatus ? (i.done_at ? ' [YAPTI]' : ' [YAPMADI]') : ''}`).join('\n')}`)
    .join('\n\n');
  return { html, text };
}
function planStudentMail(weekStart, items, student, teacherName, markUrl) {
  const block = planTableBlock(weekStart, items, false);
  const { html, text } = layout({
    heading: `Haftalık çalışma planın (${planWeekText(weekStart)})`,
    greeting: `Merhaba ${clean(student.name)},`,
    intro: `${teacherName} öğretmenin bu hafta için sana gün gün çalışma planı hazırladı. Planın aşağıda ve ekteki PDF dosyasında. Her görevi yaptıkça aşağıdaki düğmeden "yaptım" diye işaretle; öğretmenin hangi görevleri yaptığını görecek.`,
    extraHtml: block.html,
    extraText: block.text,
    buttonLabel: 'Planımı aç ve işaretle',
    url: markUrl,
    footer: 'Bu bağlantı sana özeldir; başkasıyla paylaşma. Görevlerini uygulamaya girerek ana sayfandan da işaretleyebilirsin.',
  });
  return { subject: `Haftalık çalışma planın: ${planWeekText(weekStart)}`, html, text };
}

async function actionPlanGroup(caller, body, req) {
  const weekStart = String(body.weekStart || '');
  if (!isWeekStart(weekStart)) throw new HttpError(400, 'Hafta bilgisi geçersiz.');
  const ids = uniqIds(arr(body.studentIds).map(String)).slice(0, PLAN_MAX_STUDENTS + 1);
  if (!ids.length) throw new HttpError(400, 'Öğrenci seçilmedi.');
  if (ids.length > PLAN_MAX_STUDENTS) throw new HttpError(400, `Bir seferde en fazla ${PLAN_MAX_STUDENTS} öğrenciye gönderilebilir.`);
  // Öğretmen bu öğrencilerin planlarını görebiliyor mu? (veritabanı kuralları öğretmenin oturumuyla denetlenir)
  // Aşama 164: gönderim grubu yalnız ÇAĞIRANIN gönderilmiş görevlerini kapsar (başka öğretmenin görevi e-postaya girmez)
  const planIds = ids.map((sid) => planIdOf(sid, weekStart));
  if (!caller.authId) throw new HttpError(403, 'Oturum bulunamadı.');
  const mine = await rest(
    `study_plan_items?select=plan_id,student_id&plan_id=in.${inList(planIds)}&sent_at=not.is.null&created_by=eq.${encodeURIComponent(caller.authId)}`,
    { token: caller.token },
  );
  const seen = new Set();
  const ok = [];
  for (const r of mine || []) {
    if (seen.has(r.plan_id)) continue;
    seen.add(r.plan_id);
    ok.push({ id: r.plan_id, student_id: r.student_id });
  }
  if (!ok.length) throw new HttpError(404, 'Gönderilmiş görev bulunamadı. Önce görevlerinizi öğrenciye gönderin.');
  const students = await studentsByIds(ok.map((p) => p.student_id), caller.token);
  let kind = ['student', 'students', 'class'].includes(body.kind) ? body.kind : ok.length === 1 ? 'student' : 'students';
  if (ok.length === 1) kind = 'student';
  let label = '';
  let classId = null;
  if (kind === 'class' && typeof body.classId === 'string' && body.classId) {
    const cls = await rest(`classes?select=id,name&id=eq.${encodeURIComponent(body.classId)}`, { token: caller.token });
    if (cls && cls[0]) {
      classId = cls[0].id;
      label = clean(cls[0].name).slice(0, 120);
    } else kind = 'students';
  } else if (kind === 'class') kind = 'students';
  if (kind === 'student') label = clean((students[0] && students[0].name) || '').slice(0, 120);
  if (kind === 'students') label = `Seçili öğrenciler (${ok.length})`;
  const groupId = `pg-${crypto.randomUUID()}`;
  await rest('study_plan_groups', {
    token: 'service',
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id: groupId,
      week_start: weekStart,
      kind,
      class_id: classId,
      label,
      teacher_id: caller.teacherId,
      teacher_auth_id: caller.authId,
      teacher_name: clean(caller.name).slice(0, 120),
      mail_students: !!body.mailStudents,
      mail_parents: !!body.mailParents, // Aşama 441
    },
  });
  // Aşama 164: grup görev satırına yazılır (iki öğretmenin gönderimi birbirini ezmez)
  for (let i = 0; i < ok.length; i += 60) {
    await rest(
      `study_plan_items?plan_id=in.${inList(ok.slice(i, i + 60).map((p) => p.id))}&sent_at=not.is.null&created_by=eq.${encodeURIComponent(caller.authId)}`,
      { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { group_id: groupId } },
    );
  }
  const base = appUrl(req);
  const links = {};
  for (const p of ok) links[p.student_id] = planMarkUrl(base, p.id, p.student_id, weekStart);
  const byId = new Map(students.map((s) => [s.id, s]));
  return {
    ok: true,
    groupId,
    kind,
    label,
    links,
    students: ok.map((p) => ({ id: p.student_id, hasEmail: isEmail((byId.get(p.student_id) || {}).email) })),
    skipped: ids.length - ok.length,
  };
}

async function actionPlanMail(caller, body, req, deadline) {
  const groupId = String(body.groupId || '');
  const studentId = String(body.studentId || '');
  if (!/^pg-[\w-]{8,64}$/.test(groupId) || !studentId) throw new HttpError(400, 'Eksik bilgi.');
  const groups = await rest(`study_plan_groups?select=*&id=eq.${encodeURIComponent(groupId)}`, { token: 'service' });
  const group = groups && groups[0];
  if (!group) throw new HttpError(404, 'Gönderim bulunamadı.');
  if (group.teacher_auth_id !== caller.authId && !caller.isAdmin) throw new HttpError(403, 'Bu gönderimi yalnızca planı gönderen öğretmen kullanabilir.');
  const planId = planIdOf(studentId, group.week_start);
  // Öğretmenin bu öğrenciye erişimi hâlâ var mı? (kendi oturumuyla)
  const vis = await rest(`study_plans?select=id&id=eq.${encodeURIComponent(planId)}`, { token: caller.token });
  const plan = vis && vis[0];
  if (!plan) throw new HttpError(404, 'Bu öğrencinin planı bulunamadı.');
  const students = await studentsByIds([studentId], caller.token);
  const student = students[0];
  if (!student) throw new HttpError(404, 'Öğrenci bulunamadı.');
  // Aşama 164: e-postada yalnız bu gönderimin (gönderen öğretmenin) gönderilmiş görevleri
  const items = await planItemsFor([planId], groupId);
  if (!items.length) throw new HttpError(409, 'Görevler geri çekilmiş ya da bu gönderimde değil; önce yeniden gönderin.');
  let attachments;
  if (typeof body.pdf === 'string' && body.pdf) {
    const buf = Buffer.from(body.pdf.replace(/^data:application\/pdf;[^,]*,/, ''), 'base64');
    if (buf.length > PLAN_PDF_MAX_BYTES) throw new HttpError(413, 'PDF dosyası çok büyük.');
    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(400, 'Ek bir PDF dosyası değil.');
    const safe = clean(student.name)
      .replace(/ı/g, 'i') // Aşama 154: "ı" eskiden siliniyordu
      .replace(/İ/g, 'I')
      .normalize('NFKD')
      .replace(/[^\w ]+/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 40);
    attachments = [{ filename: `Haftalik-Plan-${safe || 'ogrenci'}-${group.week_start}.pdf`, contentType: 'application/pdf', content: buf }];
  }
  const markUrl = planMarkUrl(appUrl(req), planId, studentId, group.week_start);
  const mail = planStudentMail(group.week_start, items, student, caller.name, markUrl);
  const sender = await resolveSender(caller);
  const summary = await deliver(
    sender,
    caller,
    [
      {
        event: 'plan-sent',
        refId: planId,
        refTitle: `Haftalık plan ${group.week_start}`,
        to: student.email,
        toName: student.name,
        role: 'ogrenci',
        studentId: student.id || studentId,
        noVeliCopy: true, // Aşama 441: veliye yalnız öğretmen işaretlerse (plan-veli)
        repeatLimit: 3,
        attachments,
        ...mail,
      },
    ],
    deadline,
  );
  if (summary.sent > 0) {
    await rest(`study_plan_items?plan_id=eq.${encodeURIComponent(planId)}&group_id=eq.${encodeURIComponent(groupId)}&sent_at=not.is.null`, {
      token: 'service',
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { mailed_at: new Date().toISOString() },
    });
  }
  return { ok: true, markUrl, ...summary };
}

// ----------------------------------------------------------------------------- Aşama 441: plan velilere
function planVeliMail(weekStart, items, student, teacherName, rapor) {
  const block = planTableBlock(weekStart, items, rapor);
  const done = items.filter((i) => i.done_at).length;
  const { html, text } = layout({
    heading: rapor ? `Haftalık plan sonucu: ${clean(student.name)}` : `Haftalık çalışma planı: ${clean(student.name)}`,
    greeting: 'Değerli Velimiz,',
    intro: rapor
      ? `${clean(student.name)} öğrencimizin ${planWeekText(weekStart)} haftası çalışma planının son durumu aşağıdadır. "Yaptı" işaretlerini öğrenci kendisi koyar.`
      : `${clean(teacherName)} öğretmen, ${clean(student.name)} öğrencimiz için ${planWeekText(weekStart)} haftasına gün gün çalışma planı hazırladı. Planı birlikte takip edebilirsiniz; haftanın son günü akşamı sonucu da size gönderilir.`,
    rows: rapor ? [['Tamamlanan', `${done} / ${items.length} görev (%${pctOf(done, items.length)})`]] : [],
    extraHtml: block.html,
    extraText: block.text,
    footer: 'Bu e-posta yalnız öğrencinin kayıtlı velisine gönderilmiştir.',
  });
  return {
    subject: rapor
      ? `[Veli] Plan sonucu: ${clean(student.name)} – ${done}/${items.length} görev`
      : `[Veli] Haftalık çalışma planı: ${clean(student.name)} (${planWeekText(weekStart)})`,
    html,
    text,
  };
}
// Bir gönderimin bütün öğrencileri için velilere e-posta öğeleri (yalnız kendi çocuğunun görevleri)
async function planVeliItems(group, items, rapor) {
  const byStudent = new Map();
  for (const it of items) (byStudent.get(it.student_id) || byStudent.set(it.student_id, []).get(it.student_id)).push(it);
  const ids = Array.from(byStudent.keys());
  const [parents, students] = await Promise.all([studentParentsMap(ids), studentsByIds(ids, 'service')]);
  const out = [];
  let noParentEmail = 0;
  for (const st of students) {
    const list = sortPlanItems(byStudent.get(st.id) || []);
    if (!list.length) continue;
    const p = parents.get(String(st.id)) || { parents: [] };
    const seen = new Set();
    const mail = planVeliMail(group.week_start, list, st, group.teacher_name || 'Öğretmen', rapor);
    for (const v of pickParents(p.parents, null)) {
      const em = String((v && v.email) || '').trim().toLowerCase();
      if (!isEmail(em) || seen.has(em)) continue;
      seen.add(em);
      out.push({
        event: rapor ? 'plan-report-veli' : 'plan-veli',
        refId: `${group.id}-${st.id}`,
        refTitle: `${rapor ? 'Plan sonucu' : 'Haftalık plan'} ${group.week_start}`,
        to: em,
        toName: `${String((v && v.name) || '').trim() || 'Sayın Veli'} (${clean(st.name)} velisi)`.slice(0, 120),
        role: 'veli',
        studentId: st.id,
        repeatLimit: 3,
        ...mail,
      });
    }
    if (!seen.size) noParentEmail++;
  }
  return { items: out, noParentEmail };
}
// Öğretmenin isteğiyle (gönderirken ya da sonradan) planı velilere gönderir
async function actionPlanVeli(caller, body, req, deadline) {
  const groupId = String(body.groupId || '');
  if (!/^pg-[\w-]{8,64}$/.test(groupId)) throw new HttpError(400, 'Eksik bilgi.');
  const groups = await rest(`study_plan_groups?select=*&id=eq.${encodeURIComponent(groupId)}`, { token: 'service' });
  const group = groups && groups[0];
  if (!group) throw new HttpError(404, 'Gönderim bulunamadı.');
  if (group.teacher_auth_id !== caller.authId && !caller.isAdmin) throw new HttpError(403, 'Bu gönderimi yalnızca planı gönderen öğretmen kullanabilir.');
  const all = await rest(
    `study_plan_items?select=id,plan_id,student_id,day,subject,book,note,position,done_at&group_id=eq.${encodeURIComponent(groupId)}&sent_at=not.is.null&order=day.asc,position.asc&limit=5000`,
    { token: 'service' },
  );
  if (!all || !all.length) throw new HttpError(409, 'Görevler geri çekilmiş ya da bu gönderimde değil; önce yeniden gönderin.');
  // Öğretmen bu öğrencilerin planlarını hâlâ görebiliyor mu? (kendi oturumuyla)
  const planIds = Array.from(new Set(all.map((i) => i.plan_id)));
  const gorunen = new Set();
  for (let i = 0; i < planIds.length; i += 60) {
    const r = await rest(`study_plans?select=id&id=in.${inList(planIds.slice(i, i + 60))}`, { token: caller.token });
    for (const x of r || []) gorunen.add(x.id);
  }
  const items = all.filter((i) => gorunen.has(i.plan_id));
  if (!items.length) throw new HttpError(404, 'Bu öğrencilerin planı bulunamadı.');
  const { items: mails, noParentEmail } = await planVeliItems({ ...group, teacher_name: caller.name || group.teacher_name }, items, false);
  await rest(`study_plan_groups?id=eq.${encodeURIComponent(groupId)}`, { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { mail_parents: true } });
  if (!mails.length) return { ok: true, sent: 0, failed: 0, skipped: 0, noParentEmail, errors: [] };
  const sender = await resolveSender(caller);
  const summary = await deliver(sender, caller, mails, deadline);
  if (summary.sent > 0)
    await rest(`study_plan_groups?id=eq.${encodeURIComponent(groupId)}`, { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { veli_mailed_at: new Date().toISOString() } });
  return { ok: true, ...summary, noParentEmail };
}

// ----------------------------------------------------------------------------- Aşama 47: deneme karnesi
// Yalnızca Deneme Analizi yetkisi olan yönetici, kendi kapsamındaki (sonucunu görebildiği) öğrenciye gönderebilir.
// Alıcı her zaman sunucuda veritabanından bulunur; tarayıcıdan e-posta adresi kabul edilmez.
// Aşama 119: alıcı seçilebilir (öğrenci ve/veya veli); metin "Değerli Velimiz …" kalıbında, gönderim saatine göre
// "Hayırlı günler" (06:00-17:59) ya da "Hayırlı geceler" (18:00-05:59, İstanbul saati). audience gelmezse eski davranış (öğrenci).
// Veli seçildiyse veliye ayrı e-posta gider ("deneme-karne-veli"; öğretmenin açık seçimi, SMS karne linkiyle aynı kural)
// ve bildirim izinlerindeki otomatik veli kopyası bu e-postada atlanır (veliye iki kez gitmez).
const istanbulHour = () => new Date(Date.now() + 3 * 3600000).getUTCHours();
const karneSelam = () => {
  const h = istanbulHour();
  return h >= 6 && h < 18 ? 'Hayırlı günler 🙂' : 'Hayırlı geceler 🙂';
};
// Aşama 143: kişiye özel izinlerle karne / duyuru yetkisi. 143 SQL'i kurulmamışsa eski kurala düşer.
const rpcMissing = (err) => !!err && (err.code === 'PGRST202' || err.code === '42883' || err.status === 404);
async function karneCanSend(token) {
  try {
    return (await rest('rpc/karne_can_send', { token, method: 'POST', body: {} })) === true;
  } catch (err) {
    if (!rpcMissing(err)) throw err;
    return (await rest('rpc/deneme_can_manage', { token, method: 'POST', body: {} })) === true;
  }
}
// Aşama 764: branş gizliliği veritabanında. Kısıtlı öğretmen deneme_results'ı doğrudan okuyamaz; o zaman süzülmüş yolla
// (deneme_ogrenci_gorunur) bakılır. İşlev kurulu değilse eskisi gibi yalnız doğrudan okuma geçerlidir.
async function denemeSonucuGorunur(token, studentId) {
  const vis = await rest(`deneme_results?select=id&student_id=eq.${encodeURIComponent(studentId)}&limit=1`, { token });
  if (vis && vis.length) return true;
  try {
    return (await rest('rpc/deneme_ogrenci_gorunur', { token, method: 'POST', body: { p_student_id: studentId } })) === true;
  } catch {
    return false;
  }
}
async function actionDenemeKarne(caller, body, req, deadline) {
  const studentId = String(body.studentId || '');
  if (!studentId || studentId.length > 120) throw new HttpError(400, 'Eksik bilgi.');
  const au = body.audience && typeof body.audience === 'object' ? body.audience : { ogrenci: true };
  const toStudent = au.ogrenci === true;
  const toVeli = au.veli === true;
  if (!toStudent && !toVeli) throw new HttpError(400, 'Alıcı seçin (öğrenci ve/veya veli).');
  if (!(await karneCanSend(caller.token))) throw new HttpError(403, 'Deneme karnesi göndermek için yetkiniz yok.');
  // Yöneticinin bu öğrencinin sonucunu görme yetkisi var mı? (kendi oturumuyla; veritabanı kuralları denetler)
  if (!(await denemeSonucuGorunur(caller.token, studentId))) throw new HttpError(404, 'Bu öğrencinin size açık bir deneme sonucu yok.');
  const rows = await withStudentEmails(await rest(`students?select=id,name,status&id=eq.${encodeURIComponent(studentId)}`, { token: 'service' }));
  const student = rows && rows[0];
  if (!student || (student.status && student.status !== 'active')) throw new HttpError(404, 'Öğrenci bulunamadı.');
  if (typeof body.pdf !== 'string' || !body.pdf) throw new HttpError(400, 'Karne PDF dosyası eksik.');
  const buf = Buffer.from(body.pdf.replace(/^data:application\/pdf;[^,]*,/, ''), 'base64');
  if (buf.length > PLAN_PDF_MAX_BYTES) throw new HttpError(413, 'PDF dosyası çok büyük.');
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(400, 'Ek bir PDF dosyası değil.');
  const title = clean(String(body.title || 'Deneme karnesi')).slice(0, 120);
  const examName = clean(String(body.examName || '')).slice(0, 160) || title;
  const name = clean(student.name);
  const safe = name
    .replace(/ı/g, 'i') // Aşama 154: "ı" eskiden siliniyordu
    .replace(/İ/g, 'I')
    .normalize('NFKD')
    .replace(/[^\w ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 40);
  const selam = karneSelam();
  const url = appUrl(req);
  const attachments = [{ filename: `Deneme-Karnesi-${safe || 'ogrenci'}.pdf`, contentType: 'application/pdf', content: buf }];
  const items = [];
  if (toStudent) {
    const { html, text } = layout({
      heading: title,
      greeting: `Değerli Öğrencimiz ${name},`,
      intro: `Yapmış olduğun "${examName}" sonuç karnesi ek mevcuttur. ${selam}`,
      buttonLabel: 'Uygulamayı aç',
      url,
      footer: 'Bu e-posta yalnızca sana gönderilmiştir; karnende kişisel bilgilerin bulunur, başkasıyla paylaşma.',
    });
    items.push({
      event: 'deneme-karne',
      refId: `deneme-${studentId}`,
      refTitle: title,
      to: student.email,
      toName: student.name,
      role: 'ogrenci',
      studentId: student.id || studentId,
      noVeliCopy: toVeli,
      repeatLimit: 5,
      attachments,
      subject: title,
      html,
      text,
    });
  }
  let noParentEmail = 0;
  let noVeliMatch = 0; // Aşama 134: seçilen yakınlık / veli bu öğrencide yok
  if (toVeli) {
    const st = (await studentParentsMap([studentId])).get(studentId) || { parents: [] };
    const vf = parentFilter(au);
    const chosen = pickParents(st.parents, vf);
    if (vf && !chosen.length) noVeliMatch = 1;
    const { html, text } = layout({
      heading: title,
      greeting: `Değerli Velimiz,`,
      intro: `${name} öğrencimizin yapmış olduğu "${examName}" sonuç karnesi ek mevcuttur. ${selam}`,
      buttonLabel: 'Uygulamayı aç',
      url,
      footer: 'Bu e-posta yalnızca öğrencinin kayıtlı velisine gönderilmiştir; karnede kişisel bilgiler bulunur, başkasıyla paylaşmayın.',
    });
    const seen = new Set();
    for (const p of chosen) {
      const em = String((p && p.email) || '').trim().toLowerCase();
      if (!isEmail(em) || seen.has(em)) continue;
      seen.add(em);
      const who = String((p && p.name) || '').trim() || 'Sayın Veli';
      items.push({
        event: 'deneme-karne-veli',
        refId: `deneme-${studentId}`,
        refTitle: title,
        to: em,
        toName: `${who} (${name} velisi)`.slice(0, 120),
        role: 'veli',
        studentId: student.id || studentId,
        repeatLimit: 5,
        attachments,
        subject: `[Veli] ${title}`.slice(0, 250),
        html,
        text,
      });
    }
    if (!seen.size && !noVeliMatch) noParentEmail = 1;
  }
  if (!items.length) return { ok: true, sent: 0, failed: 0, skipped: 0, noEmail: toStudent ? 1 : 0, noParentEmail, noVeliMatch, remaining: 0, errors: [] };
  const sender = await resolveSender(caller);
  const summary = await deliver(sender, caller, items, deadline);
  return { ok: true, ...summary, noParentEmail, noVeliMatch };
}

// ----------------------------------------------------------------------------- Aşama 101: karne linki (SMS)
// Öğretmen "Tümüne SMS" der; tarayıcı her öğrencinin karnesini (seçili tür) üretip buraya gönderir.
// PDF gizli depoya konur, 30 gün geçerli girişsiz link öğrenciye ve/veya veliye SMS ile gider.
// Yetki: Deneme Analizi yetkisi + öğrencinin sonucunu kendi oturumuyla görebilmek (actionDenemeKarne ile aynı).
// Telefonlar yalnızca sunucuda okunur; SMS'te ad, numara, puan yazmaz.
let karneLinkModCache;
async function karneLinkMod() {
  if (karneLinkModCache === undefined) {
    try {
      karneLinkModCache = await import('./_karneLink.js');
    } catch (err) {
      console.error('[mail] api/_karneLink.js yüklenemedi:', err && err.message);
      karneLinkModCache = null;
    }
  }
  return karneLinkModCache;
}
const KARNE_TURLERI = new Set(['genel', 'kazanim', 'plan', 'oncelik', 'veli']);
const karneDay = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10); // İstanbul günü

async function actionKarneSms(caller, body, req) {
  const fatal = (status, msg) => new HttpError(status, msg, { fatal: true });
  const sm = await smsMod();
  const kl = await karneLinkMod();
  if (!sm || !kl) throw fatal(503, 'Sunucu dosyaları eksik (api/_sms.js, api/_karneLink.js). Dosyaları GitHub\'da api klasörüne yükleyin.');
  if (!sm.smsConfigured()) throw fatal(400, 'SMS ayarları eksik: Vercel ortam değişkenlerinde SMS sağlayıcı bilgileri tanımlı değil.');
  const e = env();
  if (!e.service) throw fatal(503, 'Sunucu ayarları eksik (SUPABASE_SERVICE_ROLE_KEY).');
  const studentId = String(body.studentId || '');
  if (!studentId || studentId.length > 120) throw new HttpError(400, 'Eksik bilgi.');
  const au = body.audience && typeof body.audience === 'object' ? body.audience : {};
  const toStudent = au.ogrenci === true;
  const toVeli = au.veli === true;
  if (!toStudent && !toVeli) throw fatal(400, 'Alıcı seçin (öğrenci ve/veya veli).');
  const tur = String(body.tur || 'genel');
  if (!KARNE_TURLERI.has(tur)) throw fatal(400, 'Karne türü geçersiz.');
  const examIds = Array.isArray(body.examIds) ? body.examIds.map(String).filter((x) => x && x.length <= 120).slice(0, 60) : [];
  if (!examIds.length) throw fatal(400, 'Deneme seçilmedi.');
  if (!(await karneCanSend(caller.token))) throw fatal(403, 'Karne göndermek için yetkiniz yok.');
  if (!(await denemeSonucuGorunur(caller.token, studentId))) throw new HttpError(404, 'Bu öğrencinin size açık bir deneme sonucu yok.');
  const st = (await rest(`students?select=id,status&id=eq.${encodeURIComponent(studentId)}`, { token: 'service' })) || [];
  if (!st[0] || (st[0].status && st[0].status !== 'active')) throw new HttpError(404, 'Öğrenci bulunamadı.');
  if (typeof body.pdf !== 'string' || !body.pdf) throw new HttpError(400, 'Karne PDF dosyası eksik.');
  const buf = Buffer.from(body.pdf.replace(/^data:application\/pdf;[^,]*,/, ''), 'base64');
  if (buf.length > PLAN_PDF_MAX_BYTES) throw new HttpError(413, 'PDF dosyası çok büyük.');
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(400, 'Ek bir PDF dosyası değil.');

  // Telefonlar (öğrenci kaydı / veliler); geçerli numara yoksa link de oluşturulmaz (depo boşuna dolmaz)
  const c = (await studentParentsMap([studentId])).get(studentId) || { phone: '', parents: [] };
  const targets = [];
  if (toStudent && sm.normPhone(c.phone)) targets.push({ role: 'ogrenci', phone: c.phone });
  // Aşama 134: yalnız seçilen veliler (seçim yoksa hepsi)
  const vf = toVeli ? parentFilter(au) : null;
  const chosen = toVeli ? pickParents(c.parents, vf) : [];
  const noVeliMatch = toVeli && vf && !chosen.length ? 1 : 0;
  for (const p of chosen) if (sm.normPhone(p.phone)) targets.push({ role: 'veli', phone: p.phone });
  if (!targets.length) return { ok: true, noPhone: noVeliMatch && !toStudent ? 0 : 1, noVeliMatch, sent: 0, dry: 0, skipped: 0, limited: 0, failed: 0 };

  // Aynı gün aynı öğrenci + tür + denemeler: mevcut link kullanılır (kod linkin kimliğinden yeniden türetilir)
  const key = kl.linkKey(e.secretKey || e.service);
  const ek = kl.examKey(examIds);
  const day = karneDay();
  const nowIso = new Date().toISOString();
  const findSame = async () =>
    ((await rest(
      `karne_links?select=id&student_id=eq.${encodeURIComponent(studentId)}&tur=eq.${encodeURIComponent(tur)}&exam_key=eq.${ek}&day=eq.${day}&revoked_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}&limit=1`,
      { token: 'service' }
    )) || [])[0];
  let link = await findSame();
  const reused = !!link;
  if (!link) {
    const id = crypto.randomUUID();
    const path = `${String(caller.kurumId || 'genel').replace(/[^\w-]/g, '')}/${id}.pdf`;
    await kl.storagePut(e, path, buf);
    try {
      await rest('karne_links', {
        token: 'service',
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          id,
          token_hash: kl.hashToken(kl.linkToken(key, id)),
          student_id: studentId,
          kurum_id: caller.kurumId || null,
          tur,
          exam_key: ek,
          day,
          storage_path: path,
          created_by: caller.authId || null,
          expires_at: new Date(Date.now() + kl.KARNE_LINK_DAYS * 86400000).toISOString(),
        },
      });
      link = { id };
    } catch (err) {
      // aynı anda iki istek: diğerinin linki kullanılır, bu dosya silinir
      await kl.storageRemove(e, [path]).catch(() => {});
      link = await findSame();
      if (!link) throw err;
    }
  }
  const url = `${appUrl(req)}/k/${kl.linkToken(key, link.id)}`;
  // Aşama 137: tek denemede adı (çağıranın oturumuyla, yalnız görebildiği deneme); birden çokta "son N deneme karnesi"
  let exams = [];
  if (examIds.length === 1) exams = (await rest(`deneme_exams?select=name,publisher&id=eq.${encodeURIComponent(examIds[0])}&limit=1`, { token: caller.token }).catch(() => [])) || [];
  const etiket = kl.karneDenemeEtiketi ? kl.karneDenemeEtiketi(exams, examIds.length) : '';
  const jobs = targets.map((t) => ({ event: 'deneme-karne-link', refId: `karne-${link.id}`, once: true, role: t.role, phone: t.phone, text: kl.karneSmsText(t.role, url, etiket) }));
  const r = await sm.dispatchSms(rest, jobs);
  if (r.errors.length) console.error('[sms] karne', r.errors.join(' | '));
  return { ok: true, sent: r.sent, dry: r.dry, skipped: r.skipped, limited: r.limited, failed: r.failed, reused: reused ? 1 : 0, noPhone: 0, errors: r.errors.slice(0, 2) };
}

/** Sınıfın geçerli karne linklerini kapatır ve PDF'leri siler (öğrenciler çağıranın oturumuyla okunur) */
async function actionKarneLinkRevoke(caller, body) {
  const kl = await karneLinkMod();
  if (!kl) throw new HttpError(503, 'Sunucu dosyası eksik (api/_karneLink.js).');
  const e = env();
  // Aşama 119: "Tüm sınıflar" için classIds (en çok 200 sınıf); tek sınıf için eskisi gibi classId
  const classIds = (Array.isArray(body.classIds) ? body.classIds : [body.classId]).map((x) => String(x || '')).filter((x) => x && x.length <= 120).slice(0, 200);
  if (!classIds.length) throw new HttpError(400, 'Sınıf seçilmedi.');
  if (!(await karneCanSend(caller.token))) throw new HttpError(403, 'Karne linklerini iptal etmek için yetkiniz yok.');
  const ids = [];
  for (let i = 0; i < classIds.length; i += 20) {
    const sts = (await rest(`students?select=id&class_id=in.${inList(classIds.slice(i, i + 20))}`, { token: caller.token })) || [];
    for (const st of sts) ids.push(String(st.id));
  }
  const nowIso = new Date().toISOString();
  let revoked = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    const rows = await rest(`karne_links?select=id,storage_path&student_id=in.${inList(part)}&revoked_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}`, {
      token: 'service',
      method: 'PATCH',
      prefer: 'return=representation',
      body: { revoked_at: nowIso },
    });
    revoked += (rows || []).length;
    await kl.storageRemove(e, (rows || []).map((r) => r.storage_path)).catch((err) => console.error('[karne] dosya silinemedi', err && err.message));
  }
  return { ok: true, revoked };
}

/** SMS'teki /k/<kod> adresi: geçerliyse PDF'e 60 sn'lik imzalı yönlendirme, değilse kısa sayfa */
async function karneLinkOpen(res, token) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const kl = await karneLinkMod();
  const sm = await smsMod();
  const appName = sm ? sm.smsEnv().appName : 'biliredu';
  const gone = () => res.status(410).setHeader('Content-Type', 'text/html; charset=utf-8').send(kl ? kl.expiredPage(appName) : 'Bağlantı geçersiz.');
  const e = env();
  if (!kl || !e.service || !kl.isTokenShape(token)) return gone();
  const rows = await rest(`karne_links?select=id,storage_path,expires_at,revoked_at,open_count,kurum_id,student_id&token_hash=eq.${kl.hashToken(token)}&limit=1`, { token: 'service' });
  const row = rows && rows[0];
  if (!row || row.revoked_at || Date.parse(row.expires_at) <= Date.now()) return gone();
  // Aşama 368: kurum dondurulmuşsa karne açılmaz (bağlantı silinmez; etkinleştirince süresi içindeyse yine açılır)
  if ((await dondurma.kurumDondurulmus(okuServis, row.kurum_id)) || (!row.kurum_id && (await dondurma.ogrenciDondurulmus(okuServis, row.student_id))))
    return res.status(410).setHeader('Content-Type', 'text/html; charset=utf-8').send(dondurma.DONDURMA_SAYFA_YAZI);
  let signed;
  try {
    signed = await kl.storageSign(e, row.storage_path);
  } catch (err) {
    console.error('[karne] imzalı adres alınamadı', err && err.message);
    return gone();
  }
  try {
    await rest(`karne_links?id=eq.${encodeURIComponent(row.id)}`, { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { open_count: (row.open_count || 0) + 1, last_opened_at: new Date().toISOString() } });
  } catch {
    // sayaç yazılamasa da karne açılır
  }
  res.setHeader('Location', signed);
  return res.status(302).end();
}

/** Günlük görev: süresi dolan / iptal edilen linkleri ve PDF'lerini siler (100'erli) */
async function cleanupKarneLinks(deadline) {
  const kl = await karneLinkMod();
  if (!kl) return 0;
  const e = env();
  let removed = 0;
  for (let round = 0; round < 50 && Date.now() < deadline; round++) {
    const nowIso = new Date().toISOString();
    let rows;
    try {
      rows = await rest(`karne_links?select=id,storage_path&or=(expires_at.lt.${encodeURIComponent(nowIso)},revoked_at.not.is.null)&limit=100`, { token: 'service' });
    } catch (err) {
      if (!/karne_links/i.test(String(err && err.message))) console.error('[karne] temizlik okunamadı', err && err.message);
      return removed; // 101 SQL'i çalışmadıysa sessizce geçilir
    }
    if (!rows || !rows.length) break;
    await kl.storageRemove(e, rows.map((r) => r.storage_path)).catch((err) => console.error('[karne] dosya silinemedi', err && err.message));
    await rest(`karne_links?id=in.${inList(rows.map((r) => r.id))}`, { token: 'service', method: 'DELETE', prefer: 'return=minimal' });
    removed += rows.length;
    if (rows.length < 100) break;
  }
  return removed;
}

// ----------------------------------------------------------------------------- Aşama 367: veli görünümü
// Okul (yönetici; ayara göre rehberlik / öğretmenler) öğrencinin kayıtlı velisine girişsiz, yalnız okunur haftalık özet
// bağlantısı gönderir. Yetki veritabanında: veli_durumum() (bölüm açık mı, kişi gönderebilir mi) + öğrencinin çağıranın
// kendi oturumuyla görünmesi. Bağlantı tablosu yalnız sunucu anahtarıyla okunur. Telefon / e-posta yalnız sunucuda okunur.
let veliModCache;
async function veliMod() {
  if (veliModCache === undefined) {
    try {
      veliModCache = await import('./_veli.js');
    } catch (err) {
      console.error('[mail] api/_veli.js yüklenemedi:', err && err.message);
      veliModCache = null;
    }
  }
  return veliModCache;
}
const VELI_EN_COK_OGRENCI = 60;
const veliKey = (vm) => {
  const e = env();
  return vm.linkKey(e.secretKey || e.service);
};

async function veliYetki(caller) {
  let d;
  try {
    d = await rest('rpc/veli_durumum', { token: caller.token, method: 'POST', body: {} });
  } catch (err) {
    if (rpcMissing(err)) throw new HttpError(400, 'Veli görünümü için 367 numaralı SQL dosyası çalıştırılmalı.', { fatal: true });
    throw err;
  }
  if (!d || !d.acik) throw new HttpError(403, 'Veli görünümü bu kurumda kapalı.', { fatal: true });
  if (!d.gonderebilir) throw new HttpError(403, 'Veli bağlantısı göndermek için yetkiniz yok.', { fatal: true });
  return { kurumId: String(d.kurum_id), ayar: d.ayar || {} };
}

/** Çağıranın kendi oturumuyla görebildiği, kurumdaki etkin öğrenciler (veritabanı kuralları süzer) */
async function veliOgrencileri(caller, kurumId, ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map((x) => String(x || '')).filter((x) => x && x.length <= 120))].slice(0, VELI_EN_COK_OGRENCI);
  if (!list.length) throw new HttpError(400, 'Öğrenci seçilmedi.');
  const rows = (await rest(`students?select=id,name,class_name,status,kurum_id&id=in.${inList(list)}`, { token: caller.token })) || [];
  return rows.filter((s) => String(s.kurum_id || '') === kurumId && (!s.status || s.status === 'active'));
}

async function veliBaglantiSatirlari(ids) {
  if (!ids.length) return [];
  return (
    (await rest(
      `veli_baglantilari?select=id,student_id,veli_sira,created_at,expires_at,revoked_at,son_gonderim_at,son_kanal,acilma,son_acilis_at&student_id=in.${inList(ids)}&order=created_at.desc&limit=2000`,
      { token: 'service' }
    )) || []
  );
}
const veliAcikMi = (b) => !!b && !b.revoked_at && Date.parse(b.expires_at) > Date.now();

/** Bağlantıları açar (açık olan varsa onu kullanır); döner: Map("öğrenci|sıra" → { id, url, bitis }) */
async function veliBaglantiAc(vm, caller, kurumId, ayar, ciftler, yenile, req) {
  const key = veliKey(vm);
  const liste = ciftler.map((c) => {
    const id = crypto.randomUUID();
    return { student_id: c.studentId, veli_sira: c.sira, id, hash: vm.hashToken(vm.linkToken(key, id)) };
  });
  const bitis = vm.bitisTarihi(ayar.sure).toISOString();
  const r = liste.length
    ? (await rest('rpc/veli_baglanti_ac', { token: 'service', method: 'POST', body: { p_kurum: kurumId, p_liste: liste, p_bitis: bitis, p_olusturan: caller.authId || null, p_yenile: !!yenile } })) || []
    : [];
  const out = new Map();
  const ids = r.map((x) => String(x.id));
  const bitisler = new Map();
  if (ids.length) for (const b of (await rest(`veli_baglantilari?select=id,expires_at&id=in.${inList(ids)}`, { token: 'service' })) || []) bitisler.set(String(b.id), b.expires_at);
  for (const x of r) {
    const id = String(x.id);
    out.set(`${x.student_id}|${x.veli_sira}`, { id, url: `${appUrl(req)}/v/${vm.linkToken(key, id)}`, bitis: bitisler.get(id) || bitis });
  }
  return out;
}
async function veliGonderildi(ids, kanal) {
  if (!ids.length) return;
  await rest(`veli_baglantilari?id=in.${inList(ids)}`, { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { son_gonderim_at: new Date().toISOString(), son_kanal: kanal } });
}
/** Gönderimden sonra yalnız GERÇEKTEN giden bağlantılar işaretlenir (kayıt defterinden: e-posta mail_log, SMS sms_log).
 *  Yarıda kalan (sınır, süre) bir gönderimde kalanlar "gönderilmedi" kalır; sonraki tur yalnız onları gönderir. */
async function veliGidenleriIsaretle(linkIds, kanal, basIso) {
  const giden = new Set();
  const tablo = kanal === 'sms' ? 'sms_log' : 'mail_log';
  for (let i = 0; i < linkIds.length; i += 50) {
    const refs = linkIds.slice(i, i + 50).map((id) => `veli-${id}`);
    const rows = await rest(
      `${tablo}?select=ref_id&event=eq.veli-gorunum&status=eq.sent&ref_id=in.${inList(refs)}&created_at=gte.${encodeURIComponent(basIso)}`,
      { token: 'service' },
    );
    for (const r of rows || []) giden.add(String(r.ref_id).slice(5));
  }
  await veliGonderildi([...giden], kanal);
  return giden.size;
}
/** "Eksiklere gönder"de dolmasına bu kadar gün kalan açık bağlantı yenilenip yeniden gönderilir
 *  (7 günlük geçerlilikte 2 gün; yoksa yeni gönderilen bağlantı da hemen "doluyor" sayılırdı) */
const veliYenileGun = (ayar) => (String((ayar && ayar.sure) || '30') === '7' ? 2 : 7);

async function actionVeli(caller, body, req, deadline) {
  const vm = await veliMod();
  if (!vm) throw new HttpError(503, "Sunucu dosyası eksik (api/_veli.js). Dosyayı GitHub'da api klasörüne yükleyin.", { fatal: true });
  if (!env().service) throw new HttpError(503, 'Sunucu ayarları eksik (SUPABASE_SERVICE_ROLE_KEY).', { fatal: true });
  const { kurumId, ayar } = await veliYetki(caller);
  const op = String(body.op || '');
  const ids = op === 'kopya' || (op === 'iptal' && body.studentId) ? [body.studentId] : body.studentIds;
  const ogrenciler = await veliOgrencileri(caller, kurumId, ids);
  const idList = ogrenciler.map((s) => String(s.id));
  if (!idList.length) throw new HttpError(404, 'Öğrenci bulunamadı ya da bu öğrenciyi göremiyorsunuz.');
  const iletisim = await studentParentsMap(idList);
  const veliler = (id) => vm.veliListesi((iletisim.get(id) || {}).parents);
  const sira = Number.isInteger(body.veliSira) && body.veliSira >= 0 && body.veliSira <= 2 ? body.veliSira : null;

  if (op === 'durum') {
    const satirlar = await veliBaglantiSatirlari(idList);
    const sonGelen = new Map();
    for (const b of satirlar) {
      const k = `${b.student_id}|${b.veli_sira}`;
      if (!sonGelen.has(k)) sonGelen.set(k, b); // en yenisi önce
    }
    return {
      ok: true,
      sure: String(ayar.sure || '30'),
      yenileGun: veliYenileGun(ayar),
      smsHazir: !!(await smsMod())?.smsConfigured?.(),
      ogrenciler: ogrenciler.map((s) => ({
        id: String(s.id),
        veliler: veliler(String(s.id)).map((p, i) => {
          const b = sonGelen.get(`${s.id}|${i}`);
          return {
            sira: i,
            yakinlik: clean(p.relation || '').slice(0, 30),
            ad: clean(p.name || '').slice(0, 80),
            tel: vm.telMaske(p.phone),
            eposta: isEmail(String(p.email || '')) ? vm.epostaMaske(p.email) : '',
            baglanti: b
              ? {
                  durum: veliAcikMi(b) ? 'acik' : b.revoked_at ? 'iptal' : 'dolmus',
                  bitis: b.expires_at,
                  acilma: b.acilma || 0,
                  sonAcilis: b.son_acilis_at || null,
                  sonGonderim: b.son_gonderim_at || null,
                  sonKanal: b.son_kanal || null,
                }
              : null,
          };
        }),
      })),
    };
  }

  if (op === 'iptal') {
    let q = `veli_baglantilari?student_id=in.${inList(idList)}&kurum_id=eq.${encodeURIComponent(kurumId)}&revoked_at=is.null`;
    if (sira !== null) q += `&veli_sira=eq.${sira}`;
    const rows = await rest(q, { token: 'service', method: 'PATCH', prefer: 'return=representation', body: { revoked_at: new Date().toISOString() } });
    return { ok: true, revoked: (rows || []).length };
  }

  if (op === 'kopya') {
    const sid = idList[0];
    if (sira === null || !veliler(sid)[sira]) throw new HttpError(400, 'Veli seçilmedi.');
    const m = await veliBaglantiAc(vm, caller, kurumId, ayar, [{ studentId: sid, sira }], false, req);
    const l = m.get(`${sid}|${sira}`);
    if (!l) throw new HttpError(500, 'Bağlantı açılamadı.');
    await veliGonderildi([l.id], 'kopya');
    return { ok: true, url: l.url, bitis: l.bitis };
  }

  if (op !== 'gonder') throw new HttpError(400, 'Bilinmeyen işlem.');
  const kanal = body.kanal === 'eposta' ? 'eposta' : body.kanal === 'sms' ? 'sms' : '';
  if (!kanal) throw new HttpError(400, 'Gönderim yolu seçilmedi.');
  const sm = kanal === 'sms' ? await smsMod() : null;
  if (kanal === 'sms' && (!sm || !sm.smsConfigured())) throw new HttpError(400, 'SMS ayarları eksik: Vercel ortam değişkenlerinde SMS sağlayıcı bilgileri tanımlı değil.', { fatal: true });
  // yalnız eksikler: açık bağlantısı olup daha önce gönderilmiş veliler atlanır; dolmasına veliYenileGun günden az
  // kalanlar yenilenip yeniden gönderilir (öbürleri yenilenmez)
  const onceki = body.yalnizEksik ? await veliBaglantiSatirlari(idList) : [];
  const yakinSinir = Date.now() + veliYenileGun(ayar) * 86400000;
  const gitti = new Set();
  const dolacak = new Set();
  for (const b of onceki) {
    if (!veliAcikMi(b) || !b.son_gonderim_at) continue;
    const k = `${b.student_id}|${b.veli_sira}`;
    if (Date.parse(b.expires_at) <= yakinSinir) dolacak.add(k);
    else gitti.add(k);
  }
  const ciftler = [];
  let iletisimYok = 0;
  let atlandi = 0;
  for (const s of ogrenciler) {
    const sid = String(s.id);
    veliler(sid).forEach((p, i) => {
      if (idList.length === 1 && Array.isArray(body.veliSira) && !body.veliSira.includes(i)) return;
      if (gitti.has(`${sid}|${i}`)) return void atlandi++;
      const var_ = kanal === 'sms' ? !!sm.normPhone(p.phone) : isEmail(String(p.email || '').trim());
      if (!var_) return void iletisimYok++;
      ciftler.push({ studentId: sid, sira: i, ad: s.name, veli: p });
    });
  }
  if (!ciftler.length) return { ok: true, sent: 0, failed: 0, dry: 0, skipped: 0, limited: 0, atlandi, iletisimYok, errors: [] };
  const basIso = new Date(Date.now() - 5000).toISOString();
  const yenilenecek = ciftler.filter((c) => !!body.yenile || dolacak.has(`${c.studentId}|${c.sira}`));
  const kalan = ciftler.filter((c) => !yenilenecek.includes(c));
  const linkler = new Map([
    ...(await veliBaglantiAc(vm, caller, kurumId, ayar, yenilenecek, true, req)),
    ...(await veliBaglantiAc(vm, caller, kurumId, ayar, kalan, false, req)),
  ]);
  const hedef = ciftler.map((c) => ({ ...c, l: linkler.get(`${c.studentId}|${c.sira}`) })).filter((c) => c.l);

  if (kanal === 'sms') {
    const r = await sm.dispatchSms(
      rest,
      hedef.map((c) => ({ event: 'veli-gorunum', refId: `veli-${c.l.id}`, once: false, role: 'veli', phone: c.veli.phone, text: vm.smsMetni(c.l.url, c.l.bitis) }))
    );
    if (r.errors.length) console.error('[sms] veli', r.errors.join(' | '));
    await veliGidenleriIsaretle(hedef.map((c) => c.l.id), 'sms', basIso);
    return { ok: true, sent: r.sent, dry: r.dry, skipped: r.skipped, limited: r.limited, failed: r.failed, atlandi, iletisimYok, errors: r.errors.slice(0, 2) };
  }

  const items = hedef.map((c) => {
    const ad = clean(c.ad);
    const bitis = vm.bitisYazi(c.l.bitis);
    const { html, text } = layout({
      heading: 'Haftalık okul özeti',
      greeting: 'Değerli Velimiz,',
      intro: `${ad} öğrencimizin devam, ödev, soru çözümü, etüt ve deneme bilgilerini içeren haftalık özetine aşağıdaki bağlantıdan ulaşabilirsiniz. Sayfa her açılışta güncel kayıtlardan hazırlanır; giriş gerekmez.`,
      buttonLabel: 'Özeti aç',
      url: c.l.url,
      footer: `Bu bağlantı ${bitis} tarihine kadar geçerlidir ve yalnızca öğrencinin kayıtlı velisine gönderilmiştir; lütfen başkasıyla paylaşmayın.`,
    });
    return {
      event: 'veli-gorunum',
      refId: `veli-${c.l.id}`,
      to: String(c.veli.email || '').trim(),
      toName: `${clean(c.veli.name) || 'Sayın Veli'} (${ad} velisi)`.slice(0, 120),
      role: 'veli',
      studentId: c.studentId,
      noVeliCopy: true,
      repeatLimit: 3,
      subject: `[Veli] ${ad} · haftalık okul özeti`.slice(0, 250),
      html,
      text,
    };
  });
  const sender = await resolveSender(caller);
  const summary = await deliver(sender, caller, items, deadline);
  await veliGidenleriIsaretle(hedef.map((c) => c.l.id), 'eposta', basIso);
  return { ok: true, ...summary, atlandi, iletisimYok };
}

/** /v/<kod>: velinin sayfası (giriş gerektirmez) */
async function veliSayfaAc(req, res, token) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const vm = await veliMod();
  if (!vm) return res.status(503).send('Sayfa şu an açılamıyor.');
  if (!env().service || !vm.isTokenShape(token)) return res.status(410).send(vm.bilgiSayfasi('', vm.GECERSIZ_YAZI));
  // Aşama 368: kurum dondurulmuşsa sayfa açılmaz (açılış sayılmaz); etkinleştirince süresi dolmamış bağlantı yeniden açılır
  if ((await dondurma.dondurulmusKurumlar(okuServis)).size) {
    const l = await rest(`veli_baglantilari?select=kurum_id&token_hash=eq.${vm.hashToken(token)}&limit=1`, { token: 'service' }).catch(() => []);
    if (l && l[0] && (await dondurma.kurumDondurulmus(okuServis, l[0].kurum_id))) return res.status(410).send(vm.bilgiSayfasi('', dondurma.DONDURMA_SAYFA_YAZI));
  }
  const now = Date.now();
  const h = vm.haftalar(vm.istanbulYmd(now));
  let v;
  try {
    v = await rest('rpc/veli_sayfa_verisi', {
      token: 'service',
      method: 'POST',
      body: { p_token_hash: vm.hashToken(token), p_bas: h.gecen.bas, p_bit: h.bu.bit, p_say: !vm.onizlemeBotu(req.headers && req.headers['user-agent']) },
    });
  } catch (err) {
    console.error('[veli] sayfa verisi okunamadı', err && err.message);
    return res.status(503).send(vm.bilgiSayfasi('', 'Sayfa şu an hazırlanamadı. Lütfen biraz sonra yeniden deneyin.'));
  }
  if (!v || v.durum === 'yok') return res.status(410).send(vm.bilgiSayfasi('', vm.GECERSIZ_YAZI));
  if (v.durum === 'kapali') return res.status(410).send(vm.bilgiSayfasi(v.kurum, vm.KAPALI_YAZI));
  return res.status(200).send(vm.veliSayfasi(v, now));
}

/** Günlük görev: süresi dolalı ya da iptal edileli 30 gün geçen bağlantılar silinir */
async function cleanupVeliBaglantilari() {
  const sinir = new Date(Date.now() - 30 * 86400000).toISOString();
  try {
    const rows = await rest(`veli_baglantilari?or=(expires_at.lt.${encodeURIComponent(sinir)},revoked_at.lt.${encodeURIComponent(sinir)})`, {
      token: 'service',
      method: 'DELETE',
      prefer: 'return=representation',
    });
    return (rows || []).length;
  } catch (err) {
    if (!/veli_baglantilari/i.test(String(err && err.message))) console.error('[veli] temizlik', err && err.message);
    return 0; // 367 SQL'i kurulmadıysa sessizce geçilir
  }
}

// ----------------------------------------------------------------------------- İşaretleme sayfası (giriş gerektirmez)
async function loadPlanByToken(token) {
  const { planId, studentId } = readPlanToken(token);
  const rows = await rest(`study_plans?select=id,student_id,week_start,sent_at,sent_by_name&id=eq.${encodeURIComponent(planId)}`, { token: 'service' });
  const plan = rows && rows[0];
  if (!plan || plan.student_id !== studentId) throw new HttpError(404, 'Plan bulunamadı ya da silinmiş.');
  if (!plan.sent_at) throw new HttpError(410, 'Öğretmenin bu planı geri çekmiş.');
  if (await dondurma.ogrenciDondurulmus(okuServis, plan.student_id)) throw new HttpError(410, dondurma.DONDURMA_SAYFA_YAZI); // Aşama 368
  return plan;
}
async function actionPlanGet(body) {
  const plan = await loadPlanByToken(body.token);
  const st = await rest(`students?select=name,class_name&id=eq.${encodeURIComponent(plan.student_id)}`, { token: 'service' });
  const items = sortPlanItems(await planItemsFor([plan.id]));
  return {
    ok: true,
    studentName: clean((st && st[0] && st[0].name) || ''),
    className: clean((st && st[0] && st[0].class_name) || ''),
    weekStart: plan.week_start,
    weekLabel: planWeekText(plan.week_start),
    teacherName: clean(plan.sent_by_name || ''),
    today: istanbulNow().date,
    items: items.map((i) => ({
      id: i.id,
      day: i.day,
      date: addDaysYmd(plan.week_start, i.day),
      subject: clean(i.subject),
      book: clean(i.book || ''),
      note: String(i.note || '').slice(0, 1000),
      doneAt: i.done_at || null,
    })),
  };
}
async function actionPlanMark(body) {
  const plan = await loadPlanByToken(body.token);
  const itemId = String(body.itemId || '');
  if (!itemId || itemId.length > 120) throw new HttpError(400, 'Görev bulunamadı.');
  const filter = `id=eq.${encodeURIComponent(itemId)}&plan_id=eq.${encodeURIComponent(plan.id)}&sent_at=not.is.null`; // Aşama 164
  // Aşama 516: e-postadaki bağlantıdan işaret de uygulamadaki gibi soru kaydına aktarılır (işaret + soru tek işlem).
  // Görev bu planın mı, önce bakılır; işlev öğrenci + görev ile çalışır.
  const own = await rest(`study_plan_items?select=id,student_id&${filter}`, { token: 'service' });
  if (!own || !own.length) throw new HttpError(404, 'Görev bulunamadı ya da silinmiş.');
  try {
    const r = await rest('rpc/zz516_isaretle', {
      token: 'service',
      method: 'POST',
      body: { p_sid: own[0].student_id, p_item_id: itemId, p_done: !!body.done },
    });
    return { ok: true, itemId, doneAt: (r && r.doneAt) || null };
  } catch (err) {
    // 516 SQL'i henüz kurulmadıysa eski yol (yalnız işaret)
    if (!(err && (err.code === 'PGRST202' || err.status === 404))) throw err;
  }
  const doneAt = body.done ? new Date().toISOString() : null;
  const rows = await rest(`study_plan_items?${filter}`, {
    token: 'service',
    method: 'PATCH',
    prefer: 'return=representation',
    body: { done_at: doneAt },
  });
  if (!rows || !rows.length) throw new HttpError(404, 'Görev bulunamadı ya da silinmiş.');
  return { ok: true, itemId, doneAt: rows[0].done_at || null };
}

// ----------------------------------------------------------------------------- Aşama 381: Oyunlar (api/_oyun.js)
// Herkese açık oyun işlemleri ('oyun-play': imzalı bağlantıyla; cevap ve puan sunucuda) ve öğretmen işlemleri ('oyun':
// oyun hazırla, bağlantılar, kapat / aç / uzat / sil / sıfırla; yetki oyun_yetkili() + çağıranın kendi oturumuyla okuma).
let oyunApiCache;
async function oyunApiGet() {
  if (!oyunApiCache) {
    let m;
    try {
      m = await import('./_oyun.js');
    } catch (err) {
      console.error('[mail] api/_oyun.js yüklenemedi:', err && err.message);
      throw new HttpError(503, "Sunucu dosyası eksik (api/_oyun.js). Dosyayı GitHub'da api klasörüne yükleyin.", { fatal: true });
    }
    oyunApiCache = m.oyunApi({ rest, env, HttpError, inList, appUrl, clean });
  }
  return oyunApiCache;
}

/** Aşama 385: giriş yapmış ÖĞRENCİ (öğretmen işlemleri getCaller ile kalır; öğrenci yalnız kendi oyun listesini alır) */
async function getOgrenciCaller(req) {
  if (!env().service) throw new HttpError(503, 'Sunucu ayarları eksik.');
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'Oturum bulunamadı. Lütfen yeniden giriş yapın.');
  const user = await getAuthUser(token);
  if (!user || !user.id) throw new HttpError(401, 'Oturum süresi dolmuş. Lütfen yeniden giriş yapın.');
  if (await ikiAdimEksik(user, token)) throw new HttpError(403, IKI_ADIM_MESAJ); // Aşama 440: await
  // Aşama 387 (HIZ): dondurma denetimi ve öğrenci kaydı aynı anda okunur
  const [donmus, r] = await Promise.all([
    dondurma.kisiDondurulmus(okuServis, user.id, token),
    rest(`students?select=id,name,class_id,kurum_id,status&auth_user_id=eq.${encodeURIComponent(user.id)}`, { token: 'service' }),
  ]);
  if (donmus) throw new HttpError(403, dondurma.DONDURMA_MESAJ, { code: 'donduruldu' });
  const s = r && r[0];
  if (!s) throw new HttpError(403, 'Bu işlem yalnız öğrenci hesabıyla yapılır.');
  if (s.status && s.status !== 'active') throw new HttpError(403, 'Öğrenci hesabı etkin değil.');
  return s;
}

// ----------------------------------------------------------------------------- Öğretmene rapor (son akşam 20:00)
const pctOf = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const pctColor = (p) => (p >= 80 ? '#047857' : p >= 50 ? '#b45309' : '#b91c1c');
function planReportMail(group, students, plans, items) {
  const week = planWeekText(group.week_start);
  const byPlan = new Map();
  for (const it of items) {
    if (!byPlan.has(it.plan_id)) byPlan.set(it.plan_id, []);
    byPlan.get(it.plan_id).push(it);
  }
  const rows = plans
    .map((p) => {
      const s = students.find((x) => x.id === p.student_id) || { name: p.student_id, class_name: '' };
      const list = sortPlanItems(byPlan.get(p.id) || []);
      const done = list.filter((i) => i.done_at).length;
      return { plan: p, student: s, list, done, total: list.length, pct: pctOf(done, list.length) };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => String(a.student.name).localeCompare(String(b.student.name), 'tr'));
  const allDone = rows.reduce((n, r) => n + r.done, 0);
  const allTotal = rows.reduce((n, r) => n + r.total, 0);

  if (group.kind === 'student' && rows.length === 1) {
    const r = rows[0];
    const block = planTableBlock(group.week_start, r.list, true);
    const { html, text } = layout({
      heading: `Haftalık plan raporu: ${clean(r.student.name)}`,
      greeting: `Sayın ${clean(group.teacher_name || 'Öğretmenim')},`,
      intro: `${week} haftası için gönderdiğiniz çalışma planının son durumu aşağıdadır. Öğrencinin "yaptım" işaretleri (uygulamadan ya da e-postadaki bağlantıdan) esas alınmıştır.`,
      rows: [
        ['Öğrenci', `${clean(r.student.name)}${r.student.class_name ? ` (${clean(r.student.class_name)})` : ''}`],
        ['Hafta', week],
        ['Tamamlanan', `${r.done} / ${r.total} görev (%${r.pct})`],
        ['E-posta', r.plan.mailed_at ? 'Plan öğrenciye e-postayla gönderildi' : group.mail_students ? 'Öğrencinin e-posta adresi yok; plan yalnız uygulamada görüldü' : 'Plan uygulamadan gönderildi'], // Aşama 779
      ],
      extraHtml: block.html,
      extraText: block.text,
    });
    return { subject: `Plan raporu: ${clean(r.student.name)} – ${r.done}/${r.total} görev (%${r.pct})`, html, text };
  }

  // Toplu karne (sınıf ya da seçili öğrenciler)
  const usedDays = PLAN_DAY_NAMES.map((_, d) => d).filter((d) => rows.some((r) => r.list.some((i) => i.day === d)));
  const th = (t) => `<th style="padding:6px 4px;background:#e6eaf2;color:#1f2a44;font-size:11px;font-weight:700;border-bottom:1px solid #cbd5e8;text-align:center">${esc(t)}</th>`;
  const cell = (dn, dt) => {
    if (!dt) return `<td style="padding:6px 4px;font-size:12px;color:#cbd5e1;text-align:center;border-bottom:1px solid #eef0f5">–</td>`;
    const c = dn === dt ? '#047857' : dn === 0 ? '#b91c1c' : '#b45309';
    return `<td style="padding:6px 4px;font-size:12px;font-weight:700;color:${c};text-align:center;border-bottom:1px solid #eef0f5">${dn}/${dt}</td>`;
  };
  const tableHtml =
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border:1px solid #e3e6ef;border-radius:10px;border-collapse:separate;overflow:hidden">` +
    `<tr><th style="padding:6px 8px;background:#e6eaf2;color:#1f2a44;font-size:11px;font-weight:700;border-bottom:1px solid #cbd5e8;text-align:left">Öğrenci</th>${usedDays.map((d) => th(planDayShort(group.week_start, d))).join('')}${th('Toplam')}</tr>` +
    rows
      .map(
        (r) =>
          `<tr><td style="padding:6px 8px;font-size:12px;color:#0f172a;font-weight:600;border-bottom:1px solid #eef0f5">${esc(r.student.name)}</td>` +
          usedDays
            .map((d) => {
              const l = r.list.filter((i) => i.day === d);
              return cell(l.filter((i) => i.done_at).length, l.length);
            })
            .join('') +
          `<td style="padding:6px 6px;font-size:12px;font-weight:800;color:${pctColor(r.pct)};text-align:center;border-bottom:1px solid #eef0f5;white-space:nowrap">${r.done}/${r.total} %${r.pct}</td></tr>`,
      )
      .join('') +
    `</table>`;
  const full = rows.filter((r) => r.done === r.total);
  const none = rows.filter((r) => r.done === 0);
  const missing = rows.filter((r) => r.done > 0 && r.done < r.total);
  const missingHtml = missing.length
    ? `<p style="margin:18px 0 6px;font-size:13px;font-weight:700;color:#0f172a">Eksik kalan görevler</p>` +
      missing
        .slice(0, 40)
        .map((r) => {
          const left = r.list.filter((i) => !i.done_at);
          const txt = left
            .slice(0, 6)
            .map((i) => `${planDayShort(group.week_start, i.day)} ${i.subject}${i.book ? ` (${i.book})` : ''}`)
            .join(', ');
          return `<p style="margin:0 0 4px;font-size:12px;color:#334155"><strong>${esc(r.student.name)}:</strong> ${esc(txt)}${left.length > 6 ? ` … +${left.length - 6}` : ''}</p>`;
        })
        .join('')
    : '';
  const listLine = (title, list) => (list.length ? `<p style="margin:12px 0 0;font-size:12px;color:#334155"><strong>${esc(title)} (${list.length}):</strong> ${esc(list.map((r) => r.student.name).join(', '))}</p>` : '');
  const heading = group.kind === 'class' ? `${clean(group.label)} haftalık plan karnesi` : `Haftalık plan karnesi: ${clean(group.label)}`;
  const { html, text } = layout({
    heading,
    greeting: `Sayın ${clean(group.teacher_name || 'Öğretmenim')},`,
    intro: `${week} haftası için gönderdiğiniz çalışma planlarının son durumu aşağıdadır. Hücrelerde "yapılan / verilen görev" sayısı yazar.`,
    rows: [
      [group.kind === 'class' ? 'Sınıf' : 'Grup', clean(group.label)],
      ['Hafta', week],
      ['Öğrenci', String(rows.length)],
      ['Genel tamamlama', `${allDone} / ${allTotal} görev (%${pctOf(allDone, allTotal)})`],
      ['Tamamını yapan', String(full.length)],
      ['Hiç işaretlemeyen', String(none.length)],
    ],
    extraHtml: tableHtml + listLine('Tamamını yapanlar', full) + listLine('Hiç işaretlemeyenler', none) + missingHtml,
    extraText:
      rows.map((r) => `${r.student.name}: ${r.done}/${r.total} (%${r.pct})`).join('\n') +
      (none.length ? `\n\nHiç işaretlemeyenler: ${none.map((r) => r.student.name).join(', ')}` : ''),
  });
  return { subject: `${heading} – %${pctOf(allDone, allTotal)}`, html, text };
}

// Aşama 546: bir gönderim grubunun gönderilmiş görevleri ve öğrenci planları (otomatik ve elle rapor aynı okumayı kullanır)
async function planGrubuGorevleri(groupId) {
  // Aşama 164: grubun görevleri görev satırından (gönderilmiş olanlar); plan başına e-posta bilgisi görevlerden
  const items =
    (await rest(
      `study_plan_items?select=id,plan_id,student_id,day,subject,book,note,position,created_by_name,done_at,mailed_at&group_id=eq.${encodeURIComponent(groupId)}&sent_at=not.is.null&order=day.asc,position.asc&limit=5000`,
      { token: 'service' },
    )) || [];
  const planMap = new Map();
  for (const it of items) {
    const p = planMap.get(it.plan_id) || { id: it.plan_id, student_id: it.student_id, mailed_at: null };
    if (it.mailed_at && (!p.mailed_at || it.mailed_at > p.mailed_at)) p.mailed_at = it.mailed_at;
    planMap.set(it.plan_id, p);
  }
  return { items, live: Array.from(planMap.values()) };
}
// Aşama 546: sonuç raporunu gönderir: öğretmene (planı gönderen) ve grup "velilere de" ise her öğrencinin velisine.
// 20:00 taraması ve öğretmenin "Sonucu gönder" düğmesi AYNI yolu kullanır. Tek seferlik kayıt (plan-report /
// plan-report-veli) sayesinde raporu almış olana ikinci kez gitmez; yalnız almamış olanlara gider.
async function planRaporuGonder(g, items, live, deadline, veliyeDe) {
  const trows = g.teacher_id ? await rest(`teachers?select=id,name,email,auth_user_id&id=eq.${encodeURIComponent(g.teacher_id)}`, { token: 'service' }) : [];
  const teacher = (trows && trows[0]) || { name: g.teacher_name, email: '', auth_user_id: g.teacher_auth_id };
  const students = await studentsByIds(live.map((p) => p.student_id), 'service');
  const mail = planReportMail({ ...g, teacher_name: teacher.name || g.teacher_name }, students, live, items);
  const owner = { authId: teacher.auth_user_id || g.teacher_auth_id || null, name: teacher.name || g.teacher_name || 'Öğretmen', email: teacher.email || '' };
  const sender = await resolveSender(owner);
  const ogretmen = await deliver(
    sender,
    { authId: null, name: owner.name },
    [{ event: 'plan-report', refId: g.id, refTitle: `Plan raporu ${g.week_start}`, to: owner.email, toName: owner.name, role: 'ogretmen', ...mail }],
    deadline,
  );
  // Aşama 441: öğretmen işaretlediyse aynı rapor velilere (öğrenci başına, yalnız kendi çocuğu)
  let veli = null;
  if ((g.mail_parents || veliyeDe) && Date.now() < deadline) {
    try {
      const v = await planVeliItems({ ...g, teacher_name: owner.name }, items, true);
      veli = v.items.length ? await deliver(sender, { authId: null, name: owner.name }, v.items, deadline) : { sent: 0, failed: 0, skipped: 0, remaining: 0, errors: [] };
      veli.noParentEmail = v.noParentEmail;
    } catch (err) {
      console.error('[plan-report-veli]', err && err.message);
      veli = { sent: 0, failed: 0, skipped: 0, remaining: 0, errors: [String((err && err.message) || err).slice(0, 200)] };
    }
  }
  return { ogretmen, veli };
}

// Aşama 779: e-posta penceresi kullanılmadan ("Gönder", Planlarım'dan gönder, Planı yenile, Deneme'den plana aktar)
// gönderilen planların gönderim grubu yoktu; sonuç raporu hiç hazırlanmıyordu (koçluk öğrencilerinde teşhis: 11 ve 18 Ara
// haftaları grup_var=false). Grubu olmayan gönderilmiş görevler için öğretmen + hafta başına bir grup açılır (öğrenciye ve
// veliye e-posta seçilmemiş: rapor yalnız öğretmene gider). Var olan grubu olan görevlere dokunulmaz.
async function planGrubuAc(authId, weekStart, satirlar) {
  const planlar = new Map();
  for (const r of satirlar) if (r.plan_id && r.student_id) planlar.set(r.plan_id, r.student_id);
  if (!authId || !planlar.size) return null;
  const tr = await rest(`teachers?select=id,name&auth_user_id=eq.${encodeURIComponent(authId)}&limit=1`, { token: 'service' });
  const t = (tr && tr[0]) || null;
  const ogrIds = [...new Set(planlar.values())];
  let label = `Seçili öğrenciler (${ogrIds.length})`;
  if (ogrIds.length === 1) {
    const st = await studentsByIds(ogrIds, 'service');
    label = clean((st && st[0] && st[0].name) || 'Öğrenci').slice(0, 120);
  }
  const groupId = `pg-${crypto.randomUUID()}`;
  await rest('study_plan_groups', {
    token: 'service',
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id: groupId,
      week_start: weekStart,
      kind: ogrIds.length === 1 ? 'student' : 'students',
      class_id: null,
      label,
      teacher_id: t ? t.id : null,
      teacher_auth_id: authId,
      teacher_name: clean((t && t.name) || '').slice(0, 120),
      mail_students: false,
      mail_parents: false,
    },
  });
  const ids = [...planlar.keys()];
  for (let i = 0; i < ids.length; i += 60) {
    await rest(
      `study_plan_items?plan_id=in.${inList(ids.slice(i, i + 60))}&week_start=eq.${encodeURIComponent(weekStart)}&sent_at=not.is.null&group_id=is.null&created_by=eq.${encodeURIComponent(authId)}`,
      { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { group_id: groupId } },
    );
  }
  return groupId;
}
// Raporu gelmiş (son günü geçmiş) haftalarda grubu olmayan gönderilmiş görevler; saatte bir bakılır (tablo taraması hafif kalsın)
async function grupsuzPlanlariGrupla(now, deadline) {
  const out = { acilan: 0 };
  const enGec = addDaysYmd(now.date, now.minutes >= PLAN_REPORT_MINUTE ? -7 : -8); // raporu gelmiş en yeni hafta başı
  const enErken = addDaysYmd(now.date, -14); // daha eskisi gönderilmez (kurulumda geçmiş haftalar yığılmasın)
  if (enGec < enErken) return out;
  const rows =
    (await rest(
      `study_plan_items?select=plan_id,student_id,week_start,created_by&sent_at=not.is.null&group_id=is.null&created_by=not.is.null&week_start=gte.${enErken}&week_start=lte.${enGec}&limit=5000`,
      { token: 'service' },
    )) || [];
  const kume = new Map();
  for (const r of rows) {
    const k = `${r.created_by}|${r.week_start}`;
    if (!kume.has(k)) kume.set(k, []);
    kume.get(k).push(r);
  }
  for (const [k, list] of kume) {
    if (Date.now() > deadline) break;
    const [authId, ws] = k.split('|');
    // PLAN_MAX_STUDENTS'tan fazla öğrenci tek rapora sığmaz: 80'erlik gruplara bölünür
    const planIds = [...new Set(list.map((r) => r.plan_id))];
    for (let i = 0; i < planIds.length; i += PLAN_MAX_STUDENTS) {
      const parca = new Set(planIds.slice(i, i + PLAN_MAX_STUDENTS));
      try {
        if (await planGrubuAc(authId, ws, list.filter((r) => parca.has(r.plan_id)))) out.acilan++;
      } catch (err) {
        console.error('[plan-grup-779]', err && err.message);
      }
    }
  }
  return out;
}

async function actionPlanReports(req, deadline) {
  const now = istanbulNow();
  const out = { groups: 0, due: 0, sent: 0, failed: 0 };
  // Aşama 779: e-postasız gönderilen planlara grup aç (saatin ilk 10 dakikası; zamanlayıcı 10 dakikada bir çağırır)
  if (now.minutes % 60 < 10 || (req && req.query && req.query.task === 'reminders')) {
    try {
      await grupsuzPlanlariGrupla(now, deadline);
    } catch (err) {
      if (!/study_plan_groups|does not exist|schema cache/i.test(String(err && err.message))) console.error('[plan-grup-779]', err && err.message);
    }
  }
  let groups;
  try {
    // Aşama 779: bütün gönderim grupları taranır (yalnız WhatsApp ile ya da e-postasız gönderilenler dahil)
    groups = await rest(
      `study_plan_groups?select=*&report_sent_at=is.null&week_start=gte.${addDaysYmd(now.date, -21)}&week_start=lte.${now.date}&limit=200`,
      { token: 'service' },
    );
  } catch (err) {
    // 21 numaralı SQL çalıştırılmadıysa sessizce geç
    if (/study_plan_groups|does not exist|schema cache/i.test(String(err && err.message))) return out;
    throw err;
  }
  for (const g of groups || []) {
    if (Date.now() > deadline) break;
    // Aşama 779: planın son günü hafta başı + 6; rapor ertesi gün 08:00 (görevlere bakmadan önce: okuma azalır)
    const lastDate = addDaysYmd(g.week_start, 6);
    const raporGunu = addDaysYmd(lastDate, 1);
    const due = now.date > raporGunu || (now.date === raporGunu && now.minutes >= PLAN_REPORT_MINUTE);
    if (!due) continue;
    out.groups++;
    const { items, live } = await planGrubuGorevleri(g.id);
    if (!live.length || !items.length) continue;
    if (now.date > addDaysYmd(lastDate, 7)) {
      // çok eski: artık gönderilmez
      await rest(`study_plan_groups?id=eq.${encodeURIComponent(g.id)}`, { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { report_sent_at: new Date().toISOString() } });
      continue;
    }
    // Rapor için "kilit" al: aynı anda iki çağrı aynı raporu göndermesin
    const claimed = await rest(`study_plan_groups?id=eq.${encodeURIComponent(g.id)}&report_sent_at=is.null`, {
      token: 'service',
      method: 'PATCH',
      prefer: 'return=representation',
      body: { report_sent_at: new Date().toISOString(), report_attempts: (Number(g.report_attempts) || 0) + 1 },
    });
    if (!claimed || !claimed.length) continue;
    out.due++;
    const { ogretmen: summary, veli } = await planRaporuGonder(g, items, live, deadline, false);
    out.sent += summary.sent + (veli ? veli.sent : 0);
    // Aşama 546: veliye gidemediyse (geçici hata ya da süre) de yeniden denenir; eskiden yalnız öğretmen sonucu bakılıyordu
    const ogretmenOlmadi = !summary.sent && !summary.skipped && !summary.noEmail;
    const veliOlmadi = !!veli && (veli.failed > 0 || veli.remaining > 0) && !veli.sent;
    if (ogretmenOlmadi || veliOlmadi) {
      out.failed++;
      // Geçici hata: 3 denemeye kadar sonraki turda yeniden dene (gidenlere tek seferlik kayıt sayesinde ikinci kez gitmez)
      if ((Number(g.report_attempts) || 0) + 1 < 3)
        await rest(`study_plan_groups?id=eq.${encodeURIComponent(g.id)}`, { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { report_sent_at: null } });
    }
  }
  return out;
}

// Aşama 546: öğretmen sonucu ELLE gönderir (20:00 raporu gitmediyse ya da beklemeden). Yalnız kendi gönderimleri.
//  body: { weekStart, studentIds?: string[], veli?: boolean }
//  studentIds verilirse yalnız o öğrencilerin (son) gönderimleri; verilmezse o haftaki bütün gönderimleri.
//  veli: true → grup "velilere de" olarak işaretlenir ve sonuç velilere de gider.
async function actionPlanRapor(caller, body, deadline) {
  const weekStart = String(body.weekStart || '');
  if (!isWeekStart(weekStart)) throw new HttpError(400, 'Hafta bilgisi geçersiz.');
  if (!caller.authId) throw new HttpError(403, 'Oturum bulunamadı.');
  const ids = uniqIds(arr(body.studentIds).map(String)).slice(0, PLAN_MAX_STUDENTS);
  const veliyeDe = body.veli === true;
  let groupIds;
  if (ids.length) {
    // öğrencinin görevleri en son hangi gönderimdeyse o (görev satırı en son gönderimin kimliğini taşır)
    const rows = await rest(
      `study_plan_items?select=group_id&plan_id=in.${inList(ids.map((sid) => planIdOf(sid, weekStart)))}&sent_at=not.is.null&group_id=not.is.null&created_by=eq.${encodeURIComponent(caller.authId)}&limit=5000`,
      { token: caller.token },
    );
    groupIds = [...new Set((rows || []).map((r) => r.group_id).filter(Boolean))];
  } else {
    const rows = await rest(
      `study_plan_groups?select=id&teacher_auth_id=eq.${encodeURIComponent(caller.authId)}&week_start=eq.${encodeURIComponent(weekStart)}&order=created_at.desc&limit=50`,
      { token: 'service' },
    );
    groupIds = (rows || []).map((r) => r.id);
  }
  const out = { ok: true, groups: 0, ogretmen: { sent: 0, skipped: 0, failed: 0 }, veli: { sent: 0, skipped: 0, failed: 0, noParentEmail: 0 }, remaining: 0, errors: [] };
  // Aşama 779: e-postasız gönderilen planlar (grubu yok) da elle raporlanır: gönderim grubu burada açılır
  if (!groupIds.length) {
    const q = ids.length ? `&plan_id=in.${inList(ids.map((sid) => planIdOf(sid, weekStart)))}` : '';
    const satir = await rest(
      `study_plan_items?select=plan_id,student_id&week_start=eq.${encodeURIComponent(weekStart)}&sent_at=not.is.null&group_id=is.null&created_by=eq.${encodeURIComponent(caller.authId)}${q}&limit=5000`,
      { token: caller.token },
    );
    const planIds = [...new Set((satir || []).map((r) => r.plan_id))];
    for (let i = 0; i < planIds.length; i += PLAN_MAX_STUDENTS) {
      const parca = new Set(planIds.slice(i, i + PLAN_MAX_STUDENTS));
      const gid = await planGrubuAc(caller.authId, weekStart, (satir || []).filter((r) => parca.has(r.plan_id)));
      if (gid) groupIds.push(gid);
    }
  }
  if (!groupIds.length) throw new HttpError(404, 'Bu hafta gönderilmiş planınız bulunamadı. Önce görevlerinizi öğrenciye gönderin.');
  for (const gid of groupIds) {
    if (Date.now() > deadline) {
      out.remaining++;
      continue;
    }
    const gs = await rest(`study_plan_groups?select=*&id=eq.${encodeURIComponent(gid)}`, { token: 'service' });
    const g = gs && gs[0];
    if (!g || g.teacher_auth_id !== caller.authId) continue; // yalnız kendi gönderimi
    const { items, live } = await planGrubuGorevleri(g.id);
    if (!items.length) continue;
    out.groups++;
    if (veliyeDe && !g.mail_parents)
      await rest(`study_plan_groups?id=eq.${encodeURIComponent(g.id)}`, { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { mail_parents: true } });
    const r = await planRaporuGonder(g, items, live, deadline, veliyeDe);
    for (const k of ['sent', 'skipped', 'failed']) out.ogretmen[k] += r.ogretmen[k] || 0;
    out.remaining += r.ogretmen.remaining || 0;
    if (r.veli) {
      for (const k of ['sent', 'skipped', 'failed', 'noParentEmail']) out.veli[k] += r.veli[k] || 0;
      out.remaining += r.veli.remaining || 0;
    }
    for (const e of [...(r.ogretmen.errors || []), ...((r.veli && r.veli.errors) || [])]) if (out.errors.length < 3) out.errors.push(e);
    if (r.ogretmen.notConfigured) out.notConfigured = true;
    if (r.ogretmen.authError) out.authError = true;
    // 20:00 taraması bu gönderimi bir daha denemesin (elle gönderildi)
    await rest(`study_plan_groups?id=eq.${encodeURIComponent(g.id)}&report_sent_at=is.null`, { token: 'service', method: 'PATCH', prefer: 'return=minimal', body: { report_sent_at: new Date().toISOString() } });
  }
  return out;
}

// ----------------------------------------------------------------------------- Aşama 262: şifremi unuttum (kendi e-postamız)
// Supabase'in kendi (İngilizce, supabase.co adresli) e-postası yerine biliredu / kurum adıyla Türkçe e-posta gider.
// Bağlantı sitenin kendi adresidir: /?sifre=<tek kullanımlık özet>. Site bu özeti Supabase'de doğrular
// (verifyOtp, type recovery) ve yeni şifre penceresini açar. Supabase'in sıfırlama e-postası artık hiç kullanılmaz.
//  - Kimlik: kullanıcı adı ya da öğretmenin kayıtlı (gerçek) e-posta adresi. Bağlantı yalnız o kayıtlı adrese gider.
//  - Aynı adrese bağlı birden çok hesap (ör. iki kurumda öğretmen) varsa tek e-postada her hesap için ayrı bağlantı.
//  - Yanıt her durumda aynıdır: hesabın var olup olmadığı dışarıdan anlaşılmaz.
//  - Sınır: aynı adrese saatte 3, bütün sisteme 10 dakikada 40 e-posta (mail_log üzerinden).
//  - Aşama 441: öğrenci de ister (tur: 'ogrenci'): numara ya da kayıtlı e-posta; bağlantı öğrencinin kayıtlı e-postasına.
const SIFRE_EVENT = 'sifre-sifirla';
const SIFRE_KIMLIK_RE = /^[A-Za-z0-9._%+@'-]{3,120}$/;
const SIFRE_MAX_HESAP = 4;
const isInternalEmail = (s) => /@okul\.internal\.net$/i.test(String(s || '').trim());
async function authAdmin(path, { method = 'GET', body } = {}) {
  const e = env();
  const headers = { apikey: e.service, 'Content-Type': 'application/json' };
  if (!e.service.startsWith('sb_')) headers.Authorization = `Bearer ${e.service}`;
  const r = await fetch(`${e.url}/auth/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!r.ok) throw new Error(`Giriş sistemi isteği başarısız (${r.status})`);
  return data;
}
async function sifreHesaplari(kimlik) {
  const sel = 'id,name,username,email,auth_user_id,kurum_id,status';
  let rows = [];
  if (kimlik.includes('@')) {
    // kayıtlı iletişim adresi (büyük/küçük harf duyarsız; joker karakterler JS'te elenir)
    rows = (await rest(`teachers?select=${sel}&email=ilike.${encodeURIComponent(kimlik)}&limit=20`, { token: 'service' })) || [];
    rows = rows.filter((t) => String(t.email || '').trim().toLowerCase() === kimlik);
  } else {
    rows = (await rest(`teachers?select=${sel}&username=eq.${encodeURIComponent(kimlik)}&limit=5`, { token: 'service' })) || [];
  }
  return rows.filter((t) => t.auth_user_id && (!t.status || t.status === 'approved') && isEmail(t.email) && !isInternalEmail(t.email)).slice(0, SIFRE_MAX_HESAP);
}
async function sifreSinirAsildi(to) {
  const hourAgo = new Date(Date.now() - 3600000).toISOString();
  const tenAgo = new Date(Date.now() - 600000).toISOString();
  const [kisi, genel] = await Promise.all([
    rest(`mail_log?select=id&event=eq.${SIFRE_EVENT}&recipient=eq.${encodeURIComponent(to)}&created_at=gte.${encodeURIComponent(hourAgo)}&limit=3`, { token: 'service' }),
    rest(`mail_log?select=id&event=eq.${SIFRE_EVENT}&created_at=gte.${encodeURIComponent(tenAgo)}&limit=40`, { token: 'service' }),
  ]);
  return (kisi || []).length >= 3 || (genel || []).length >= 40;
}
function sifreMail(hesaplar, url) {
  const tek = hesaplar.length === 1;
  const btn = (href, label) =>
    `<p style="margin:12px 0 4px"><a href="${esc(href)}" style="display:inline-block;background:#1f2a44;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:10px">${esc(label)}</a></p>`;
  const extraHtml = tek
    ? ''
    : hesaplar.map((h) => `<p style="margin:16px 0 0;font-size:13px;color:#334155"><b>${esc(h.kurum)}</b> · ${esc(h.username)}</p>${btn(h.link, 'Bu hesabın şifresini yenile')}`).join('');
  const extraText = tek ? '' : hesaplar.map((h) => `${h.kurum} (${h.username}): ${h.link}`).join('\n');
  return {
    subject: 'Şifre yenileme bağlantınız',
    ...layout({
      heading: 'Şifrenizi yenileyin',
      greeting: `Merhaba ${clean(hesaplar[0].name)},`,
      intro: tek
        ? 'Hesabınız için şifre yenileme istendi. Aşağıdaki düğmeye basıp yeni şifrenizi belirleyin.'
        : 'Bu e-posta adresine bağlı birden çok hesabınız var. Şifresini yenilemek istediğiniz hesabın düğmesine basın.',
      rows: tek ? [['Kurum', hesaplar[0].kurum], ['Kullanıcı adı', hesaplar[0].username]] : [],
      extraHtml,
      extraText,
      buttonLabel: tek ? 'Yeni şifre belirle' : '',
      url: tek ? hesaplar[0].link : url,
      footer: 'Bağlantı 1 saat geçerlidir ve bir kez kullanılır. Bu isteği siz yapmadıysanız e-postayı yok sayın; şifreniz değişmez.',
    }),
  };
}
// Aşama 441: ÖĞRENCİ — okul numarası ya da kayıtlı e-postası yazılır; bağlantı öğrencinin KAYITLI e-postasına
// (student_contacts) gider. Numara iki kurumda aynıysa her hesap yalnız kendi adresine gider. Yanıt her durumda aynı.
async function sifreOgrenciHesaplari(kimlik) {
  const sel = 'id,name,student_number,auth_user_id,kurum_id,status,class_name';
  let rows = [];
  if (kimlik.includes('@')) {
    const c = (await rest(`student_contacts?select=id,email&email=ilike.${encodeURIComponent(kimlik)}&limit=10`, { token: 'service' }).catch(() => [])) || [];
    const ids = c.filter((x) => String(x.email || '').trim().toLowerCase() === kimlik).map((x) => String(x.id));
    if (ids.length) rows = (await rest(`students?select=${sel}&id=in.${inList(ids)}`, { token: 'service' })) || [];
  } else if (/^[0-9a-z._-]{1,30}$/.test(kimlik)) {
    rows = (await rest(`students?select=${sel}&student_number=eq.${encodeURIComponent(kimlik)}&limit=10`, { token: 'service' })) || [];
  }
  rows = rows.filter((st) => st.auth_user_id && (!st.status || st.status === 'active'));
  if (!rows.length) return [];
  const cmap = await studentContactsMap(rows.map((st) => st.id));
  return rows
    .map((st) => ({ ...st, email: String((cmap.get(String(st.id)) || {}).email || '').trim().toLowerCase() }))
    .filter((st) => isEmail(st.email) && !isInternalEmail(st.email))
    .slice(0, SIFRE_MAX_HESAP);
}
async function actionSifreOgrenci(kimlik, req, deadline) {
  const sonuc = { ok: true };
  const kapali = await dondurma.dondurulmusKurumlar(okuServis);
  const rows = (await sifreOgrenciHesaplari(kimlik)).filter((st) => !st.kurum_id || !kapali.has(String(st.kurum_id)));
  const base = appUrl(req);
  const e = env();
  for (const st of rows) {
    if (Date.now() > deadline) break;
    try {
      if (await sifreSinirAsildi(st.email)) continue;
      const u = await authAdmin(`admin/users/${encodeURIComponent(st.auth_user_id)}`);
      const loginEmail = u && u.email;
      if (!loginEmail) continue;
      const g = await authAdmin('admin/generate_link', { method: 'POST', body: { type: 'recovery', email: loginEmail } });
      const hash = (g && (g.hashed_token || (g.properties && g.properties.hashed_token))) || '';
      if (!hash) continue;
      const brand = st.kurum_id ? await kurumBrandFor(String(st.kurum_id)).catch(() => null) : null;
      const hesap = {
        name: st.name,
        username: `Öğrenci no ${clean(st.student_number)}`,
        kurum: (brand && brand.name) || e.schoolName,
        kurumId: st.kurum_id ? String(st.kurum_id) : null,
        authId: st.auth_user_id,
        link: `${base}/?sifre=${encodeURIComponent(hash)}`,
      };
      let sender = await kurumSender({ kurumId: hesap.kurumId, authId: null, email: '' });
      if (sender) sender = { ...sender, fromName: sender.brandName || e.schoolName, replyTo: null };
      else if (e.gmailUser && e.gmailPass) {
        sender = { via: 'okul', user: e.gmailUser, pass: e.gmailPass, fromName: e.schoolName, replyTo: null };
        if (brand && (brand.name || brand.logo)) sender = { ...sender, brandName: brand.name, brandLogo: brand.logo, brandKid: hesap.kurumId };
      }
      if (!sender) {
        console.error('[sifre-sifirla] gönderen e-posta hesabı yok (GMAIL_USER / kurum e-postası)');
        continue;
      }
      const m = sifreMail([hesap], base);
      const item = { event: SIFRE_EVENT, refId: `${Date.now()}-${st.id}`, refTitle: 'Şifre yenileme', to: st.email, toName: st.name, role: 'ogrenci', studentId: st.id, noVeliCopy: true, ...m };
      const r = await deliver(sender, { authId: null, name: e.schoolName }, [item], deadline);
      if (r.failed) console.error('[sifre-sifirla] öğrenci e-postası gönderilemedi', (r.errors || []).join(' | '));
    } catch (err) {
      console.error('[sifre-sifirla] öğrenci bağlantısı üretilemedi', err && err.message);
    }
  }
  return sonuc;
}

async function actionSifreSifirla(body, req, deadline) {
  const kimlik = String(body.kimlik || '').trim().toLowerCase();
  const sonuc = { ok: true };
  if (body.tur === 'ogrenci') {
    // Aşama 441: öğrenci (numara 1 hane de olabilir; e-posta en çok 120)
    if (!kimlik || kimlik.length > 120 || isInternalEmail(kimlik)) return sonuc;
    return actionSifreOgrenci(kimlik, req, deadline);
  }
  if (!SIFRE_KIMLIK_RE.test(kimlik) || isInternalEmail(kimlik)) return sonuc;
  // Aşama 368: dondurulmuş kurumun hesabına yenileme bağlantısı gönderilmez (yanıt aynı: hesabın varlığı belli olmaz)
  const kapali = await dondurma.dondurulmusKurumlar(okuServis);
  const rows = (await sifreHesaplari(kimlik)).filter((t) => !t.kurum_id || !kapali.has(String(t.kurum_id)));
  if (!rows.length) return sonuc;
  const to = String(rows[0].email).trim().toLowerCase();
  const ayni = rows.filter((t) => String(t.email).trim().toLowerCase() === to);
  if (await sifreSinirAsildi(to)) return sonuc;
  const base = appUrl(req);
  const hesaplar = [];
  for (const t of ayni) {
    try {
      const u = await authAdmin(`admin/users/${encodeURIComponent(t.auth_user_id)}`);
      const loginEmail = u && u.email;
      if (!loginEmail) continue;
      const g = await authAdmin('admin/generate_link', { method: 'POST', body: { type: 'recovery', email: loginEmail } });
      const hash = (g && (g.hashed_token || (g.properties && g.properties.hashed_token))) || '';
      if (!hash) continue;
      const brand = t.kurum_id ? await kurumBrandFor(String(t.kurum_id)).catch(() => null) : null;
      hesaplar.push({
        name: t.name,
        username: clean(t.username) || loginEmail,
        kurum: (brand && brand.name) || env().schoolName,
        kurumId: t.kurum_id ? String(t.kurum_id) : null,
        authId: t.auth_user_id,
        link: `${base}/?sifre=${encodeURIComponent(hash)}`,
      });
    } catch (err) {
      console.error('[sifre-sifirla] bağlantı üretilemedi', err && err.message);
    }
  }
  if (!hesaplar.length) return sonuc;
  // Gönderen: hesabın kurum e-postası bağlıysa o (kurum adı ve logosuyla), yoksa sistemin e-postası
  const e = env();
  const ilk = hesaplar[0];
  let sender = await kurumSender({ kurumId: ilk.kurumId, authId: ilk.authId, email: '' });
  if (sender) sender = { ...sender, fromName: sender.brandName || e.schoolName, replyTo: null };
  else if (e.gmailUser && e.gmailPass) {
    sender = { via: 'okul', user: e.gmailUser, pass: e.gmailPass, fromName: e.schoolName, replyTo: null };
    const brand = ilk.kurumId ? await kurumBrandFor(ilk.kurumId).catch(() => null) : null;
    if (brand && (brand.name || brand.logo)) sender = { ...sender, brandName: brand.name, brandLogo: brand.logo, brandKid: ilk.kurumId };
  }
  if (!sender) {
    console.error('[sifre-sifirla] gönderen e-posta hesabı yok (GMAIL_USER / kurum e-postası)');
    return sonuc;
  }
  const m = sifreMail(hesaplar, base);
  const item = { event: SIFRE_EVENT, refId: `${Date.now()}`, refTitle: 'Şifre yenileme', to, toName: ilk.name, role: 'ogretmen', ...m };
  const s = await deliver(sender, { authId: null, name: e.schoolName }, [item], deadline);
  if (s.failed) console.error('[sifre-sifirla] gönderilemedi', (s.errors || []).join(' | '));
  return sonuc;
}

// ----------------------------------------------------------------------------- Aşama 368: kurum dondurma bildirimi
// Sistem sahibi kurumu dondurunca isterse kurum yöneticilerine kısa bir e-posta gider. Neden ve not YAZILMAZ.
async function actionKurumDurumBildir(caller, body, req, deadline) {
  if (!caller.isAdmin) throw new HttpError(403, 'Bu bildirimi yalnız sistem sahibi gönderir.');
  const kurumId = String(body.kurumId || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(kurumId)) throw new HttpError(400, 'Geçersiz kurum.');
  const [k, yoneticiler] = await Promise.all([
    rest(`kurumlar?select=name&id=eq.${kurumId}`, { token: 'service' }),
    rest(`teachers?select=id,name,email,status&kurum_id=eq.${kurumId}&is_admin=is.true`, { token: 'service' }),
  ]);
  if (!k || !k[0]) throw new HttpError(404, 'Kurum bulunamadı.');
  const kurumAd = clean(k[0].name) || 'Kurumunuz';
  const alicilar = (yoneticiler || []).filter((t) => (!t.status || t.status === 'approved') && isEmail(t.email) && !isInternalEmail(t.email));
  if (!alicilar.length) return { ok: true, sent: 0, noEmail: 1 };
  const sender = await resolveSender(caller);
  if (!sender) throw new HttpError(400, 'Gönderen e-posta hesabı yok. Önce E-posta Ayarları\'ndan bir hesap bağlayın.', { code: 'not-configured' });
  const refId = `${kurumId}-${Date.now()}`;
  const items = alicilar.map((t) => {
    const m = layout({
      heading: 'Hesabınız geçici olarak durduruldu',
      greeting: `Merhaba ${clean(t.name)},`,
      intro: `${kurumAd} hesabı şu an kullanıma kapalı. Kayıtlarınız silinmedi; hesap açıldığında kaldığınız yerden devam edersiniz. Bu sürede giriş yapılamaz, otomatik e-posta, SMS ve bildirim gönderilmez.`,
      rows: [['Kurum', kurumAd]],
      footer: 'Bilgi için sistem yöneticinizle görüşün.',
    });
    return { event: 'kurum-durum', refId, refTitle: 'Hesap durumu', to: t.email, toName: t.name, role: 'ogretmen', subject: `${kurumAd} hesabı geçici olarak durduruldu`, ...m };
  });
  const s = await deliver(sender, caller, items, deadline);
  return { ok: true, sent: s.sent, failed: s.failed, errors: s.errors };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const deadline = Date.now() + TIME_BUDGET_MS;
  try {
    if (req.method === 'OPTIONS') return res.status(204).end();

    // Vercel zamanlanmış görev: her gün ödev hatırlatmaları
    if (req.method === 'GET') {
      // Aşama 101: SMS'teki karne linki (/k/<kod> → /api/mail?k=<kod>; giriş gerektirmez)
      const karneK = (req.query && req.query.k) || new URL(req.url, 'http://x').searchParams.get('k');
      if (karneK) return await karneLinkOpen(res, String(karneK));
      // Aşama 156: e-posta başlığındaki kurum logosu. Aşama 372: veli sayfasından ÖNCE bakılır; logo adresi de
      // "v=<logo özeti>" taşıdığı için 367'den beri veli sayfasına düşüyordu (e-postalarda logo görünmüyordu).
      const logoK = (req.query && req.query.logo) || new URL(req.url, 'http://x').searchParams.get('logo');
      if (logoK) return await kurumLogoOpen(res, String(logoK));
      // Aşama 367: velinin haftalık özet sayfası (/v/<kod> → /api/mail?v=<kod>; giriş gerektirmez)
      const veliV = (req.query && req.query.v) || new URL(req.url, 'http://x').searchParams.get('v');
      if (veliV) return await veliSayfaAc(req, res, String(veliV));
      // Aşama 451: veli toplantısı randevu bağlantısı (/r/<bağlantı> → /api/mail?r=…): önizlemede kurum adı + logo
      const randR = (req.query && req.query.r) || new URL(req.url, 'http://x').searchParams.get('r');
      if (randR) return await randevuOnizlemeAc(req, res, String(randR));
      // Aşama 474: randevu "Takvime ekle" dosyası (/api/mail?ics=<bağlantı>; giriş gerektirmez, imza denetlenir)
      const randIcs = (req.query && req.query.ics) || new URL(req.url, 'http://x').searchParams.get('ics');
      if (randIcs) return await randevuIcsAc(req, res, String(randIcs));
      // Aşama 758: bursluluk sonucu (/api/mail?burs=<kod>; giriş gerektirmez)
      const bursK = (req.query && req.query.burs) || new URL(req.url, 'http://x').searchParams.get('burs');
      if (bursK) return await bursSonucAc(res, String(bursK));
      // Aşama 656: öğretmenin ders programı takvim aboneliği (/api/mail?ical=<gizli anahtar>; giriş gerektirmez)
      const dersIcal = (req.query && req.query.ical) || new URL(req.url, 'http://x').searchParams.get('ical');
      if (dersIcal) return await dersIcalAc(req, res, String(dersIcal));
      const task = (req.query && req.query.task) || new URL(req.url, 'http://x').searchParams.get('task');
      const isCron = /vercel-cron/i.test(String(req.headers['user-agent'] || ''));
      if (task !== 'reminders' && task !== 'etut-reminders' && task !== 'etut-veli-sms' && !isCron) return res.status(200).json({ ok: true, service: 'mail' });
      const e = env();
      // Aşama 20: zamanlanmış görevler artık yalnızca CRON_SECRET ile çalışır (secret yoksa kapalı kalır)
      if (!e.cronSecret) {
        return res.status(503).json({ ok: false, error: 'CRON_SECRET tanımlı değil' });
      }
      if (!safeEqual(String(req.headers.authorization || ''), `Bearer ${e.cronSecret}`)) {
        return res.status(401).json({ ok: false, error: 'Yetkisiz' });
      }
      if (!e.service) return res.status(503).json({ ok: false, error: 'SUPABASE_SERVICE_ROLE_KEY eksik' });
      const cronDeadline = Date.now() + CRON_TIME_BUDGET_MS; // Aşama 153
      // Aşama 626: etüt veli SMS'leri (zamanlayıcı her dakika, yalnız gönderilecek iş varken çağırır)
      if (task === 'etut-veli-sms') return res.status(200).json({ ok: true, ...(await actionEtutVeliSms(req, cronDeadline)) });
      // Aşama 19: etüt e-postaları (Supabase zamanlayıcısı her 10 dakikada çağırır); Aşama 22: plan raporları da
      if (task === 'etut-reminders') {
        const er = await actionEtutReminders(req, cronDeadline);
        // Aşama 22: haftalık plan raporları (son görev günü 20:00)
        let pr = null;
        try {
          pr = await actionPlanReports(req, cronDeadline);
        } catch (err) {
          console.error('[mail] plan raporu hatası', err && err.message);
        }
        // Aşama 501: yoklama özetleri (etüt: Müdür Yrd. + Rehberlik; ders: Müdür Yrd. günde iki)
        let eo = null;
        let doz = null;
        try {
          eo = await actionEtutYoklamaOzet(req, cronDeadline);
        } catch (err) {
          console.error('[mail] etüt yoklama özeti hatası', err && err.message);
        }
        try {
          doz = await actionDersYoklamaOzet(req, cronDeadline);
        } catch (err) {
          console.error('[mail] ders yoklama özeti hatası', err && err.message);
        }
        // Aşama 24: etüdü bitmiş ama yoklaması alınmamış etütler için yöneticiye uyarı
        let na = null;
        try {
          na = await actionNoAttendanceAlerts(req, cronDeadline);
        } catch (err) {
          console.error('[mail] yoklama uyarısı hatası', err && err.message);
        }
        // Aşama 221: dersi biten ama yoklaması alınmayan DERSLER için idareye toplu e-posta
        let dg = null;
        try {
          dg = await actionDersYoklamaGecikme(req, cronDeadline);
        } catch (err) {
          console.error('[mail] ders yoklaması gecikme hatası', err && err.message);
        }
        // Aşama 223: veliye gün sonu ders devamsızlığı özeti (izin kapalıysa e-posta / SMS gitmez)
        let dv = null;
        try {
          dv = await actionDersVeliOzet(req, cronDeadline);
        } catch (err) {
          console.error('[mail] veli devamsızlık özeti hatası', err && err.message);
        }
        // Aşama 231: veliye ders sonu devamsızlık bildirimi (kurum ayarı "Ders sonu" / "İkisi"; izin kapalıysa gitmez)
        let dd = null;
        try {
          dd = await actionDersVeliDers(req, cronDeadline);
        } catch (err) {
          console.error('[mail] veli ders sonu bildirimi hatası', err && err.message);
        }
        // Aşama 232: devamsızlık sınırı uyarısı (günde bir kez; idareye özet, veliye izin açıksa)
        let ds = null;
        try {
          ds = await actionDersDevamsizlikSinir(req, cronDeadline);
        } catch (err) {
          console.error('[mail] devamsızlık sınırı uyarısı hatası', err && err.message);
        }
        // Aşama 328: akademik takvim — yaklaşan zümre etkinliği hatırlatması (sabah 08:00'den sonra, etkinlik başına bir kez)
        let at = null;
        try {
          at = await actionAkademikTakvimHatirlat(req, cronDeadline);
        } catch (err) {
          console.error('[mail] akademik takvim hatırlatması hatası', err && err.message);
        }
        // Aşama 375: etkinlik durumu — işaretlenen durumun zümre başkanı + idareye bildirimi ve "yapıldı mı?" sorusu
        let ad = null;
        try {
          const ab = await actionAkademikDurumBildir(req, cronDeadline);
          const as = await actionAkademikDurumSor(req, cronDeadline);
          ad = { sent: (ab ? ab.sent : 0) + (as ? as.sent : 0) };
        } catch (err) {
          console.error('[mail] akademik takvim durum hatası', err && err.message);
        }
        // Aşama 422: rehberliğe 09:30'da etüde yazılmamış öğrenciler · Aşama 423: ders öğretmenine etüt konusu sorusu
        let ee = null;
        try {
          ee = await actionEtutEksik(req, cronDeadline);
        } catch (err) {
          console.error('[mail] etüde yazılmamış öğrenci hatası', err && err.message);
        }
        let ek = null;
        try {
          ek = await actionEtutKonuTara(req, cronDeadline);
        } catch (err) {
          console.error('[mail] etüt konusu sorusu hatası', err && err.message);
        }
        // Aşama 414: toplantıdan 2 gün önce sınıf öğretmenine hatırlatma (öğretmen başına bir kez)
        let vo = null;
        try {
          vo = await actionVeliOgretmenHatirlat(req, cronDeadline);
        } catch (err) {
          console.error('[mail] öğretmen toplantı hatırlatması hatası', err && err.message);
        }
        // Aşama 474: toplantıdan bir gün önce velilere otomatik hatırlatma
        try {
          await actionVeliOtoHatirlat(req, cronDeadline);
        } catch (err) {
          console.error('[mail] veli otomatik hatırlatma hatası', err && err.message);
        }
        // Aşama 621: tekrar arama günü e-postası (öğretmen) ve ay sonu özeti (idare)
        try {
          await actionVeliTekrarEposta(req, cronDeadline);
          await actionVeliAySonu(req, cronDeadline);
        } catch (err) {
          console.error('[mail] veli araması e-postası hatası', err && err.message);
        }
        // Aşama 485: gitmemiş talep bildirimlerini yeniden dene
        try {
          await actionTalepTara(req, cronDeadline);
        } catch (err) {
          console.error('[mail] talep bildirimi tarama hatası', err && err.message);
        }
        // Aşama 511: geri dönen (iletilemeyen) e-postalar — en son, kendi kısa süresiyle (işlev sınırı 60 sn)
        let gd = null;
        try {
          gd = await actionGeriDonusTara(Math.min(cronDeadline + 12000, Date.now() + 12000));
        } catch (err) {
          console.error('[mail] geri dönen e-posta tarama hatası', err && err.message);
        }
        return res.status(200).json({ etutTelafi: er.telafi || 0, geriDonen: gd ? gd.isaretlenen : 0, veliOgretmen: vo ? vo.sent + vo.sms : 0, etutEksik: ee ? ee.sent : 0, etutKonu: ek ? ek.sent : 0, ok: er.ok, date: er.date, scheduled: er.scheduled, due: er.due, leftover: er.leftover, sent: er.sent, failed: er.failed, skipped: er.skipped, noEmail: er.noEmail, planReports: pr ? pr.sent : 0, noAttendance: na ? na.sent : 0, etutOzet: eo ? eo.sent : 0, dersOzet: doz ? doz.sent : 0, dersGecikme: dg ? dg.sent : 0, veliDevamsizlik: dv ? dv.sent : 0, veliDersSonu: dd ? dd.sent : 0, devamsizlikSinir: ds ? ds.sent : 0, akademikTakvim: at ? at.sent : 0, akademikDurum: ad ? ad.sent : 0 });
      }
      const r = await actionReminders(req, cronDeadline);
      // Aşama 716: Silinenler'de 30 günü dolan ödevler (dosyalar ve kayıt)
      try {
        const ct = await odevCopTemizle(cronDeadline);
        if (ct.odev || ct.hata) console.log('[mail] silinenler temizliği', JSON.stringify(ct));
      } catch (err) {
        console.error('[mail] silinenler temizliği hatası', err && err.message);
      }
      // Günlük görevde de bir kez bakılır (10 dakikalık zamanlayıcı kurulmadıysa etüt e-postası hiç kaybolmasın)
      let er = null;
      try {
        er = await actionEtutReminders(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük etüt e-postası hatası', err && err.message);
      }
      let pr = null;
      try {
        pr = await actionPlanReports(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük plan raporu hatası', err && err.message);
      }
      try {
        await actionEtutYoklamaOzet(req, cronDeadline);
        await actionDersYoklamaOzet(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük yoklama özeti hatası', err && err.message);
      }
      let na = null;
      try {
        na = await actionNoAttendanceAlerts(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük yoklama uyarısı hatası', err && err.message);
      }
      // Aşama 328: 10 dakikalık zamanlayıcı kurulmadıysa akademik takvim hatırlatması günlük görevde gider
      let at = null;
      try {
        at = await actionAkademikTakvimHatirlat(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük akademik takvim hatırlatması hatası', err && err.message);
      }
      // Aşama 375: 10 dakikalık zamanlayıcı kurulmadıysa durum bildirimi / sorusu günlük görevde gider
      let ad = null;
      try {
        const ab = await actionAkademikDurumBildir(req, cronDeadline);
        const as = await actionAkademikDurumSor(req, cronDeadline);
        ad = { sent: (ab ? ab.sent : 0) + (as ? as.sent : 0) };
      } catch (err) {
        console.error('[mail] günlük akademik takvim durum hatası', err && err.message);
      }
      // Aşama 422 / 423: 10 dakikalık zamanlayıcı kurulmadıysa günlük görevde de bakılır
      let ee = null;
      try {
        ee = await actionEtutEksik(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük etüde yazılmamış öğrenci hatası', err && err.message);
      }
      let ek = null;
      try {
        ek = await actionEtutKonuTara(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük etüt konusu sorusu hatası', err && err.message);
      }
      // Aşama 414: 10 dakikalık zamanlayıcı kurulmadıysa öğretmen toplantı hatırlatması günlük görevde gider
      try {
        await actionVeliOgretmenHatirlat(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük öğretmen toplantı hatırlatması hatası', err && err.message);
      }
      // Aşama 474: 10 dakikalık zamanlayıcı kurulmadıysa veli hatırlatması günlük görevde gider
      try {
        await actionVeliOtoHatirlat(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük veli otomatik hatırlatma hatası', err && err.message);
      }
      // Aşama 621: 10 dakikalık zamanlayıcı kurulmadıysa veli araması e-postaları günlük görevde gider
      try {
        await actionVeliTekrarEposta(req, cronDeadline);
        await actionVeliAySonu(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük veli araması e-postası hatası', err && err.message);
      }
      // Aşama 485: 10 dakikalık zamanlayıcı kurulmadıysa talep bildirimi tekrar denemesi günlük görevde gider
      try {
        await actionTalepTara(req, cronDeadline);
      } catch (err) {
        console.error('[mail] günlük talep bildirimi tarama hatası', err && err.message);
      }
      // Aşama 101: süresi dolan karne linkleri ve PDF'leri
      let karneCleaned = 0;
      try {
        karneCleaned = await cleanupKarneLinks(cronDeadline);
      } catch (err) {
        console.error('[mail] karne linki temizliği hatası', err && err.message);
      }
      // Aşama 367: eski veli bağlantıları
      let veliCleaned = 0;
      try {
        veliCleaned = await cleanupVeliBaglantilari();
      } catch (err) {
        console.error('[mail] veli bağlantısı temizliği hatası', err && err.message);
      }
      // Aşama 759: KVKK — bursluluk dış adaylarının kişisel verisi sınavdan 1 yıl sonra anonimleşir (sql/759 yoksa sessizce geçilir)
      let bursAnonim = 0;
      try {
        bursAnonim = Number(await rest('rpc/burs_anonimlestir', { token: 'service', method: 'POST', body: { p_limit: 2000 } })) || 0;
      } catch (err) {
        if (!rpcMissing(err)) console.error('[mail] bursluluk anonimleştirme hatası', err && err.message);
      }
      // Zamanlanmış görev yanıtında kişi/ödev adı verilmez (yalnızca sayılar)
      return res.status(200).json({
        karneCleaned,
        veliCleaned,
        bursAnonim,
        noAttendance: na ? na.sent : 0,
        akademikTakvim: at ? at.sent : 0,
        akademikDurum: ad ? ad.sent : 0,
        etutEksik: ee ? ee.sent : 0,
        etutKonu: ek ? ek.sent : 0,
        etutSent: er ? er.sent : 0,
        planReports: pr ? pr.sent : 0,
        ok: r.ok,
        date: r.date,
        homeworks: r.homeworks.length,
        sent: r.sent,
        failed: r.failed,
        skipped: r.skipped,
        noEmail: r.noEmail,
        leftoverHomeworks: r.leftoverHomeworks,
      });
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
    // Aşama 16: e-postadaki yoklama bağlantısı (giriş gerektirmez; imzalı bağlantı denetlenir)
    // Aşama 22: e-postadaki haftalık plan bağlantısı (giriş gerektirmez; imzalı bağlantı denetlenir)
    if (body.action === 'plan-get' || body.action === 'plan-mark') {
      if (!env().service) throw new HttpError(503, 'Sunucu ayarları eksik.');
      const r = body.action === 'plan-get' ? await actionPlanGet(body) : await actionPlanMark(body);
      return res.status(200).json(r);
    }
    // Aşama 381: bağlantıyla oynanan oyun (giriş gerektirmez; imzalı bağlantı denetlenir)
    if (body.action === 'oyun-play') {
      if (!env().service) throw new HttpError(503, 'Sunucu ayarları eksik.');
      // Aşama 386: istemci adresi hız sınırı için (Vercel x-forwarded-for'un ilk değeri gerçek istemcidir)
      const ip = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || '';
      return res.status(200).json(await (await oyunApiGet()).play(body, ip));
    }
    // Aşama 385: öğrencinin kendi oturumuyla açık oyunları (ana sayfa › Bana gelenler › Oyun)
    if (body.action === 'oyun-ogrenci') {
      const st = await getOgrenciCaller(req);
      return res.status(200).json(await (await oyunApiGet()).ogrenci(st, body));
    }
    if (body.action === 'attendance-get' || body.action === 'attendance-save') {
      if (!env().service) throw new HttpError(503, 'Sunucu ayarları eksik.');
      const r = body.action === 'attendance-get' ? await actionAttendanceGet(body) : await actionAttendanceSave(body);
      return res.status(200).json(r);
    }
    // Aşama 423: e-postadaki etüt konusu bağlantısı (giriş gerektirmez; imzalı bağlantı denetlenir)
    if (body.action === 'etut-konu-get' || body.action === 'etut-konu-save' || body.action === 'etut-konu-geri-al') {
      if (!env().service) throw new HttpError(503, 'Sunucu ayarları eksik.');
      // Aşama 729: etut-konu-geri-al = öğrenci taşımasını geri alma
      const r =
        body.action === 'etut-konu-get'
          ? await actionEtutKonuGet(body)
          : body.action === 'etut-konu-geri-al'
            ? await actionEtutKonuGeriAl(body, req, deadline)
            : await actionEtutKonuSave(body, req, deadline);
      return res.status(200).json(r);
    }
    // Aşama 410: veli toplantısı randevu sayfası (giriş gerektirmez; imzalı bağlantı denetlenir)
    if (body.action === 'veli-randevu-get' || body.action === 'veli-randevu-save' || body.action === 'veli-randevu-birak' || body.action === 'veli-randevu-tercih') {
      if (!env().service) throw new HttpError(503, 'Sunucu ayarları eksik.');
      if (body.action === 'veli-randevu-birak') return res.status(200).json(await actionRandevuBirak(body)); // Aşama 474
      if (body.action === 'veli-randevu-tercih') return res.status(200).json(await actionRandevuTercih(body)); // Aşama 476
      return res.status(200).json(body.action === 'veli-randevu-get' ? await actionRandevuGet(body) : await actionRandevuSave(body));
    }
    // Aşama 262: şifremi unuttum (giriş gerektirmez; yanıt her durumda aynı)
    if (body.action === 'sifre-sifirla') {
      if (!env().service) throw new HttpError(503, 'Sunucu ayarları eksik.');
      // Aşama 550: robot doğrulaması (TURNSTILE_SECRET_KEY girildiyse). Robotun başkası adına sürekli bağlantı isteyip
      // gerçek bağlantıyı geçersiz kılması ve sistemin 10 dakikalık e-posta sınırını doldurması önlenir.
      if (!(await robotGecerli(body.robot, istemciIp(req)))) return res.status(400).json({ ok: false, robot: true });
      return res.status(200).json(await actionSifreSifirla(body, req, deadline));
    }
    const caller = await getCaller(req);
    let result;
    switch (body.action) {
      case 'status':
        result = await actionStatus(caller);
        break;
      case 'connect-gmail':
        result = await actionConnectGmail(caller, body);
        break;
      case 'disconnect-gmail':
        result = await actionDisconnectGmail(caller);
        break;
      case 'test':
        result = await actionTest(caller, body, req);
        break;
      case 'veli-randevu-linkler': // Aşama 410
        result = await actionRandevuLinkler(caller, body, req);
        break;
      case 'veli-randevu-gonder': // Aşama 411
        result = await actionRandevuGonder(caller, body, req, deadline);
        break;
      case 'veli-toplanti-bitti': // Aşama 412
        result = await actionVeliToplantiBitti(caller, body, deadline);
        break;
      case 'talep': // Aşama 456
        result = await actionTalep(caller, body, req, deadline);
        break;
      case 'kurum-durum-bildir': // Aşama 368
        result = await actionKurumDurumBildir(caller, body, req, deadline);
        break;
      case 'homework-created':
        result = await actionHomeworkCreated(caller, body, req, deadline);
        break;
      case 'etut-created':
        result = await actionEtutCreated(caller, body, req, deadline);
        break;
      case 'etut-changed':
        result = await actionEtutTeacherOnly('etut-changed', caller, body, req, deadline);
        break;
      case 'etut-cancelled':
        result = await actionEtutTeacherOnly('etut-cancelled', caller, body, req, deadline);
        break;
      case 'etut-attendance-link':
        result = await actionEtutAttendanceLink(caller, body, req, deadline);
        break;
      case 'question-target':
        result = await actionQuestionTarget(caller, body, req, deadline);
        break;
      case 'teacher-account':
        result = await actionTeacherAccount(caller, body, req, deadline);
        break;
      case 'plan-group':
        result = await actionPlanGroup(caller, body, req);
        break;
      case 'plan-mail':
        result = await actionPlanMail(caller, body, req, deadline);
        break;
      case 'plan-veli': // Aşama 441
        result = await actionPlanVeli(caller, body, req, deadline);
        break;
      case 'plan-rapor': // Aşama 546: plan sonucunu elle gönder
        result = await actionPlanRapor(caller, body, deadline);
        break;
      case 'deneme-karne':
        result = await actionDenemeKarne(caller, body, req, deadline);
        break;
      case 'karne-sms':
        result = await actionKarneSms(caller, body, req);
        break;
      case 'karne-link-revoke':
        result = await actionKarneLinkRevoke(caller, body);
        break;
      case 'oyun': // Aşama 381: Oyunlar (öğretmen işlemleri)
        result = await (await oyunApiGet()).ogretmen(caller, body, req);
        break;
      case 'veli': // Aşama 367: veli görünümü bağlantısı (durum / gönder / kopyala / iptal)
        result = await actionVeli(caller, body, req, deadline);
        break;
      case 'credentials-send': // Aşama 142
        result = await actionCredentialsSend(caller, body, req, deadline);
        break;
      case 'burs-sonuc': // Aşama 758: bursluluk sonucu veliye (bağlantı)
        result = await actionBursSonuc(caller, body, req, deadline);
        break;
      case 'odev-sonuc-veli': // Aşama 624: ödev sonucunu veliye gönder
        result = await actionOdevSonucVeli(caller, body, deadline);
        break;
      case 'parent-announce':
        result = await actionParentAnnounce(caller, body, deadline);
        break;
      case 'kurum-mail-status':
        result = await actionKurumMailStatus(caller, body);
        break;
      case 'kurum-mail-connect':
        result = await actionKurumMailConnect(caller, body);
        break;
      case 'kurum-mail-disconnect':
        result = await actionKurumMailDisconnect(caller, body);
        break;
      case 'kurum-mail-test': // Aşama 401
        result = await actionKurumMailTest(caller, body, req);
        break;
      case 'sms-status':
        result = await actionSmsStatus(caller);
        break;
      case 'sms-test':
        result = await actionSmsTest(caller, body);
        break;
      case 'sms-info':
        result = await actionSmsInfo(caller);
        break;
      case 'sms-log':
        result = await actionSmsLog(caller, body);
        break;
      case 'reminders':
        if (!caller.isAdmin) throw new HttpError(403, 'Hatırlatmaları elle yalnızca yönetici çalıştırabilir.');
        result = await actionReminders(req, deadline);
        break;
      default:
        throw new HttpError(400, 'Bilinmeyen işlem.');
    }
    return res.status(200).json(result);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error('[mail]', err && err.stack ? err.stack : err);
    return res.status(status).json({
      ok: false,
      // Aşama 20: beklenmeyen hatalarda veritabanı ayrıntısı istemciye verilmez (günlükte kalır)
      error: !(err instanceof HttpError) ? 'Beklenmeyen bir sunucu hatası oluştu. Lütfen tekrar deneyin.' : err.message || 'Beklenmeyen hata',
      ...(err.extra || {}),
    });
  }
}
