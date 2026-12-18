// ============================================================================
// Aşama 339: HATALI GİRİŞ KAYDI VE HESAP KİLİDİ (sunucu)
// Giriş ekranı Supabase'e doğrudan bağlanır; şifre bu adrese GELMEZ. Bu adres yalnız sonucu işler:
//   POST /api/giris { action: 'hata', tur: 'ogretmen'|'ogrenci', kimlik, robot? }   (oturumsuz)
//        -> hatalı deneme kaydedilir (IP, cihaz, saat). Aynı hesapta 15 dakikada 5 hata: hesap 15 dk kilitli,
//           kurum yöneticilerine (kurumsuz hesapta sistem sahibine) kilit başına BİR kez telefon bildirimi + SMS.
//           Bildirim / SMS, Yönetim > Genel > Giriş güvenliği anahtarlarına uyar (varsayılan ikisi de açık).
//   POST /api/giris { action: 'basari' }  (Authorization: Bearer <yeni oturum>)
//        -> şifre doğruysa: kilit sürüyorsa { kilitli: true } (istemci oturumu kapatır), değilse sayaç sıfırlanır.
//        Aşama 439: ayrıca { uyari: { hatali, hatalar[{t, ip}], yeniAdres, ip } } — önceki girişten bu yana hatalı
//        denemeler ve "bu ağdan ilk kez giriş". Ağ açık saklanmaz: /24 (IPv6 /48) bloğunun gizli anahtarlı parmak izi
//        (anahtar: GIRIS_IZ_ANAHTARI, girilmemişse SUPABASE_SERVICE_ROLE_KEY). SQL 439 kurulu değilse eski 339 yolu.
//   Aşama 455: POST { action: 'adaylar', kimlik } (oturumsuz) -> aynı numaranın '+' ekli öteki öğrenci hesaplarının
//        giriş adresleri (başka kurumda aynı numara). POST { action: 'okul' } (Bearer) -> o hesabın okul adı + sınıfı
//        ("Okulunu seç" penceresi; şifre birden çok hesapta tutarsa).
// Güvenlik:
//   * Veritabanına yalnız service_role yazar (sql/339). Aynı IP'den 10 dakikada en çok 200 kayıt.
//   * Vercel'e TURNSTILE_SECRET_KEY girilirse (Cloudflare Turnstile gizli anahtarı) 'hata' isteği robot jetonu
//     olmadan kabul edilmez: başkası adına sahte "hatalı giriş" gönderip hesabı kilitlemek de robot doğrulaması ister.
//     Girilmezse yalnız IP sınırı geçerlidir.
//   * SMS'te ad, puan yok: yalnız kullanıcı adı / numara, saat ve site adresi.
// Ortam değişkenleri: mevcut SUPABASE_* , VAPID_* , SMS_* (yeni zorunlu ayar yok; TURNSTILE_SECRET_KEY isteğe bağlı).
// Aşama 765: MAİLSİZ ŞİFRE YENİLEME (oturumsuz; sql/765)
//   POST { action: 'pin', kimlik, pin, robot? } -> okul numarası + kurtarma PIN'i doğruysa { ok, sifre: <tek kullanımlık
//        Supabase yenileme özeti> }; istemci /?sifre= ile "Şifremi unuttum" e-postasıyla aynı yeni şifre penceresini açar.
//        Aynı numarada 1 saatte 3 hata: 1 saat kilit + kurum yöneticilerine kilit başına BİR kez bildirim + SMS
//        (giriş kilidiyle aynı alıcılar ve Giriş güvenliği anahtarları). Öğrencinin kendisine de telefon bildirimi gider.
//   POST { action: 'jeton', jeton } -> yetkilinin ürettiği 15 dakikalık QR bağlantısı (bir kez) -> { ok, sifre }.
//   POST { action: 'kimlik', kimlik, tc, dogum, veli: 'anne'|'baba', tel4, robot? } -> yalnız PIN'i OLMAYAN öğrenci:
//        TC (parmak izi) + doğum tarihi + seçilen velinin telefonunun son 4 hanesi. Sayaç/kilit PIN ile ortak.
//        Başarıda seçilen veliye bilgi SMS'i (ad yok) gider; öğrenci girince PIN belirlemesi zorunlu olur.
// ============================================================================

import { bildirimAdresi, pushEnv, sendToUsers } from './push.js'; // Aşama 636: bildirimAdresi ('#yonetim' hiçbir bölüme denk gelmiyordu, ana sayfa açılıyordu)
import { dispatchSms } from './_sms.js';
import { dondurulmusDisinda } from './_dondurma.js'; // Aşama 368
import { createHmac } from 'node:crypto'; // Aşama 439
import { istemciIp, robotGecerli } from './_robot.js'; // Aşama 550

const APP_URL = 'https://www.biliredu.com';

function serviceHeaders(e) {
  return {
    apikey: e.service,
    ...(e.service.startsWith('sb_') ? {} : { Authorization: `Bearer ${e.service}` }),
    'Content-Type': 'application/json',
  };
}

async function readJson(r) {
  const text = await r.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

async function rpc(e, name, args) {
  const r = await fetch(`${e.url}/rest/v1/rpc/${name}`, { method: 'POST', headers: serviceHeaders(e), body: JSON.stringify(args) });
  const data = await readJson(r);
  if (!r.ok) {
    const err = new Error(`rpc ${name} ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return data;
}

// dispatchSms'in beklediği REST yardımcısı (api/push.js rest ile aynı imza; yalnız service)
function smsRest(e) {
  return async (path, { method = 'GET', body, prefer } = {}) => {
    const headers = serviceHeaders(e);
    if (prefer) headers.Prefer = prefer;
    const r = await fetch(`${e.url}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await readJson(r);
    if (!r.ok) throw new Error(`Veritabanı isteği başarısız (${r.status})`);
    return data;
  };
}

// İstemcideki girisYardimci.ts ile AYNI kural (trLoginFold + canonicalAuthEmail)
function trFold(v) {
  return String(v || '')
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c] || c)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}
function sistemAdresi(tur, kimlik) {
  const clean = String(kimlik || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return `${tur === 'ogretmen' ? 'tch' : 'std'}_${clean || 'user'}@okul.internal.net`;
}
function adresler(tur, kimlik) {
  const term = String(kimlik || '').trim().toLowerCase();
  if (term.includes('@')) return [term];
  return Array.from(new Set([sistemAdresi(tur, trFold(kimlik)), sistemAdresi(tur, term)]));
}

// Aşama 455: aynı numara başka kurumda da kullanılıyorsa o hesapların '+' ekli giriş adresleri (std_<no>+xxxxxx@…).
// SQL 455 kurulu değilse boş (eski davranış). Yalnız adres döner; kurum ya da öğrenci adı dönmez.
async function ekAdresler(e, kimlik) {
  const term = String(kimlik || '').trim().toLowerCase();
  if (!term || term.includes('@')) return [];
  const temizler = Array.from(new Set([trFold(kimlik), term].map((v) => v.replace(/[^a-z0-9_-]/g, '')).filter((v) => v && v.length <= 20)));
  const out = [];
  for (const t of temizler) {
    try {
      const d = await rpc(e, 'ogrenci_giris_ek_adresleri', { p_temiz: t });
      if (Array.isArray(d)) out.push(...d.filter((a) => typeof a === 'string'));
    } catch (err) {
      if (!err || err.status !== 404) throw err;
    }
  }
  return Array.from(new Set(out)).slice(0, 10);
}

// shortcut: sınır sunucu örneği başına bellekte; okulda yüzlerce öğrenci aynı IP'den girdiği için geniş tutuldu.
// Bilgi değeri düşük (yalnız "bu numara başka okulda da var"); kötüye kullanım görülürse SQL'de IP sayacına taşınır.
const adayIpSayac = new Map();
function adaySiniriAsildi(ip) {
  const simdi = Date.now();
  if (adayIpSayac.size > 5000) adayIpSayac.clear();
  let r = adayIpSayac.get(ip || '-');
  if (!r || simdi - r.t > 10 * 60 * 1000) adayIpSayac.set(ip || '-', (r = { t: simdi, n: 0 }));
  r.n += 1;
  return r.n > 1500;
}

// Aşama 550: istemciIp ve robotGecerli ortak dosyada (api/_robot.js; şifremi unuttum da kullanır)

function saat() {
  return new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }).format(new Date());
}

// Kilit yeni düştü: yöneticilere bildirim + SMS (her biri kilit başına bir kez)
async function yoneticilereBildir(e, k) {
  const hepsi = Array.isArray(k.alicilar) ? k.alicilar : [];
  // Aşama 368: dondurulmuş kurumun yöneticisine uyarı (bildirim / SMS) gitmez
  const acik = new Set(await dondurulmusDisinda(smsRest(e), hepsi.map((a) => a && a.uid).filter((x) => typeof x === 'string' && x)));
  const alicilar = hepsi.filter((a) => a && (typeof a.uid !== 'string' || !a.uid || acik.has(a.uid)));
  if (!alicilar.length) return;
  const kim = `${k.tur === 'ogrenci' ? 'Öğrenci' : 'Öğretmen'} hesabı "${String(k.kimlik || '').slice(0, 40)}"`;
  // Aşama 765: kurtarma PIN'i kilidi aynı yoldan kendi metni ve olay adıyla gider (giriş kilidi metni değişmedi)
  const pin = k.olay === 'kurtarma-kilit';
  const olay = pin ? 'kurtarma-kilit' : 'giris-kilit';
  const metin = pin
    ? `${kim}: 3 hatalı şifre kurtarma denemesi (${saat()}). PIN / kimlik ile şifre yenileme 1 saat kapatıldı.`
    : `${kim}: 5 hatalı giriş denemesi (${saat()}). Hesap 15 dakika kilitlendi.`;
  const isler = [];
  if (k.bildirim) {
    const uids = alicilar.map((a) => a && a.uid).filter((x) => typeof x === 'string' && x);
    isler.push(
      sendToUsers(uids, { title: pin ? 'Hatalı PIN uyarısı' : 'Hatalı giriş uyarısı', body: metin, url: bildirimAdresi('#/teacher/user_management', { odak: { type: 'yonetim', id: 'guvenlik' } }) /* Aşama 668: kilit listesi Güvenlik'te */, tag: `${olay}-${k.kilit_id}` }, { dedupe: `${olay}:${k.kilit_id}`, deadline: Date.now() + 8000 }).catch(
        (err) => console.error('[giris] bildirim', err && err.message)
      )
    );
  }
  if (k.sms) {
    const jobs = alicilar
      .filter((a) => a && a.tel)
      .map((a) => ({ event: olay, refId: String(k.kilit_id), role: 'ogretmen', phone: a.tel, text: `Güvenlik uyarısı: ${metin} ${APP_URL}`, once: true }));
    if (jobs.length) isler.push(dispatchSms(smsRest(e), jobs).catch((err) => console.error('[giris] sms', err && err.message)));
  }
  await Promise.all(isler);
}

async function actionHata(e, req, body) {
  const tur = body.tur === 'ogrenci' ? 'ogrenci' : body.tur === 'ogretmen' ? 'ogretmen' : '';
  const kimlik = String(body.kimlik || '').trim().slice(0, 80);
  if (!tur || !kimlik) return { status: 400, json: { ok: false, error: 'Eksik bilgi.' } };
  const ip = istemciIp(req);
  if (!(await robotGecerli(body.robot, ip))) return { status: 400, json: { ok: false, error: 'Robot doğrulaması geçmedi.' } };
  // Aşama 455: öğrencide aynı numaralı '+' ekli hesaplar da sayılır (kilit, yazılan numaraya bağlı)
  const ek = tur === 'ogrenci' ? await ekAdresler(e, kimlik).catch(() => []) : [];
  const k = await rpc(e, 'giris_hata_kaydet', {
    p_tur: tur,
    p_kimlik: kimlik,
    p_emails: [...adresler(tur, kimlik), ...ek],
    p_ip: ip || null,
    p_cihaz: String(req.headers['user-agent'] || '').slice(0, 160) || null,
  });
  if (k && k.yeni_kilit) await yoneticilereBildir(e, k);
  return { status: 200, json: { ok: true, kilitli: !!(k && k.kilitli), dakika: (k && k.dakika) || 0 } };
}

// ----------------------------------------------------------------------------- Aşama 765: mailsiz şifre yenileme
// Supabase'in tek kullanımlık şifre yenileme özeti (e-posta GÖNDERİLMEZ; "Şifremi unuttum" e-postasındaki /?sifre= ile aynı)
async function yenilemeOzeti(e, email) {
  const r = await fetch(`${e.url}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: serviceHeaders(e),
    body: JSON.stringify({ type: 'recovery', email }),
  });
  const d = r.ok ? await readJson(r) : null;
  const hash = (d && (d.hashed_token || (d.properties && d.properties.hashed_token))) || '';
  if (!hash) throw new Error(`yenileme özeti üretilemedi (${r.status})`);
  return String(hash);
}

async function actionPin(e, req, body) {
  const kimlik = String(body.kimlik || '').trim().slice(0, 80);
  const pin = String(body.pin || '').trim();
  if (!kimlik || !/^[0-9]{6}$/.test(pin)) return { status: 400, json: { ok: false, error: 'Numara ve 6 haneli PIN gerekli.' } };
  const ip = istemciIp(req);
  if (!(await robotGecerli(body.robot, ip))) return { status: 400, json: { ok: false, robot: true, error: 'Robot doğrulaması geçmedi.' } };
  const ek = await ekAdresler(e, kimlik).catch(() => []);
  const d =
    (await rpc(e, 'kurtarma_pin_dogrula', {
      p_kimlik: kimlik,
      p_emails: [...adresler('ogrenci', kimlik), ...ek],
      p_pin: pin,
      p_ip: ip || null,
      p_cihaz: String(req.headers['user-agent'] || '').slice(0, 160) || null,
    })) || {};
  if (d.yeni_kilit) await yoneticilereBildir(e, { ...d, olay: 'kurtarma-kilit' });
  if (!d.ok) {
    return {
      status: 200,
      json: { ok: false, kalan: Number(d.kalan) || 0, kilitli: !!d.kilitli, dakika: Number(d.dakika) || 0, sinir: !!d.sinir, donduruldu: !!d.donduruldu },
    };
  }
  const sifre = await yenilemeOzeti(e, String(d.email || ''));
  // Hesap sahibine haber: başkası PIN'i biliyorsa öğrenci fark etsin (bildirimi açık cihazlarına)
  if (d.uid) {
    await sendToUsers(
      [String(d.uid)],
      { title: 'Şifre yenileme', body: 'Kurtarma PIN\'inle şifre yenileme başlatıldı. Sen yapmadıysan hemen öğretmenine söyle.', url: '/', tag: `kurtarma-${Date.now()}` },
      { deadline: Date.now() + 5000 }
    ).catch((err) => console.error('[giris] pin bildirimi', err && err.message));
  }
  return { status: 200, json: { ok: true, sifre } };
}

// Aşama 765: PIN'i olmayan öğrenci — TC + doğum tarihi + seçilen velinin (anne / baba) telefonunun son 4 hanesi.
// TC sunucuda yalnız parmak izine çevrilir (api/tc.js ile aynı HMAC); açık TC kaydedilmez, günlüğe yazılmaz.
function tcGecerli(v) {
  const s = String(v || '').replace(/\D/g, '');
  if (!/^[1-9]\d{10}$/.test(s)) return '';
  const d = s.split('').map(Number);
  const tek = d[0] + d[2] + d[4] + d[6] + d[8];
  const cift = d[1] + d[3] + d[5] + d[7];
  if ((((tek * 7 - cift) % 10) + 10) % 10 !== d[9]) return '';
  if (d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 !== d[10]) return '';
  return s;
}

async function actionKimlik(e, req, body) {
  const kimlik = String(body.kimlik || '').trim().slice(0, 80);
  const tc = tcGecerli(body.tc);
  const dogum = String(body.dogum || '').trim();
  const veli = body.veli === 'anne' || body.veli === 'baba' ? body.veli : '';
  const tel4 = String(body.tel4 || '').trim();
  const tarihGecerli = /^\d{4}-\d{2}-\d{2}$/.test(dogum) && !Number.isNaN(Date.parse(`${dogum}T00:00:00Z`)) && new Date(`${dogum}T00:00:00Z`).toISOString().slice(0, 10) === dogum;
  if (!kimlik || !tc || !tarihGecerli || !veli || !/^[0-9]{4}$/.test(tel4)) {
    return { status: 400, json: { ok: false, error: 'Numara, geçerli TC, doğum tarihi, anne / baba seçimi ve telefonun son 4 hanesi gerekli.' } };
  }
  const secret = String(process.env.TC_HASH_SECRET || '');
  if (secret.length < 32) return { status: 501, json: { ok: false, error: 'Bu yol henüz açılmadı.' } };
  const ip = istemciIp(req);
  if (!(await robotGecerli(body.robot, ip))) return { status: 400, json: { ok: false, robot: true, error: 'Robot doğrulaması geçmedi.' } };
  const ek = await ekAdresler(e, kimlik).catch(() => []);
  const d =
    (await rpc(e, 'kurtarma_kimlik_dogrula', {
      p_kimlik: kimlik,
      p_emails: [...adresler('ogrenci', kimlik), ...ek],
      p_tc_hash: createHmac('sha256', secret).update(`tc:${tc}`).digest('hex').slice(0, 40),
      p_dogum: dogum,
      p_veli: veli,
      p_tel4: tel4,
      p_ip: ip || null,
      p_cihaz: String(req.headers['user-agent'] || '').slice(0, 160) || null,
    })) || {};
  if (d.yeni_kilit) await yoneticilereBildir(e, { ...d, olay: 'kurtarma-kilit' });
  if (!d.ok) {
    return {
      status: 200,
      json: { ok: false, kalan: Number(d.kalan) || 0, kilitli: !!d.kilitli, dakika: Number(d.dakika) || 0, sinir: !!d.sinir, donduruldu: !!d.donduruldu },
    };
  }
  const sifre = await yenilemeOzeti(e, String(d.email || ''));
  const isler = [];
  if (d.uid) {
    isler.push(
      sendToUsers(
        [String(d.uid)],
        { title: 'Şifre yenileme', body: 'Kimlik bilgilerinle şifre yenileme başlatıldı. Sen yapmadıysan hemen öğretmenine söyle.', url: '/', tag: `kurtarma-${Date.now()}` },
        { deadline: Date.now() + 5000 }
      ).catch((err) => console.error('[giris] kimlik bildirimi', err && err.message))
    );
  }
  // Seçilen veliye bilgi SMS'i (öğrenci adı yok; yalnız okul numarası)
  if (d.veli_tel) {
    const metin = `biliredu: ${String(kimlik).slice(0, 20)} numaralı öğrencinin şifresi TC ve doğum tarihiyle yenilendi (${saat()}). Siz ya da çocuğunuz yapmadıysa okulla görüşün. ${APP_URL}`;
    isler.push(
      dispatchSms(smsRest(e), [{ event: 'kurtarma-veli', refId: `${d.uid}-${Date.now()}`, role: 'veli', phone: String(d.veli_tel), text: metin, once: true }]).catch((err) =>
        console.error('[giris] veli sms', err && err.message)
      )
    );
  }
  await Promise.all(isler);
  return { status: 200, json: { ok: true, sifre } };
}

// QR bağlantısı: sunucu örneği başına bellekte geniş sınır (jeton 32 karakter rastgele; tahmin edilemez)
const jetonIpSayac = new Map();
async function actionJeton(e, req, body) {
  const jeton = String(body.jeton || '').trim();
  if (!/^[A-Za-z0-9_-]{32}$/.test(jeton)) return { status: 200, json: { ok: false } };
  const ip = istemciIp(req) || '-';
  const simdi = Date.now();
  if (jetonIpSayac.size > 5000) jetonIpSayac.clear();
  let c = jetonIpSayac.get(ip);
  if (!c || simdi - c.t > 10 * 60 * 1000) jetonIpSayac.set(ip, (c = { t: simdi, n: 0 }));
  c.n += 1;
  if (c.n > 300) return { status: 429, json: { ok: false } };
  const d = (await rpc(e, 'sifre_jetonu_kullan', { p_jeton: jeton })) || {};
  if (!d.ok) return { status: 200, json: { ok: false, donduruldu: !!d.donduruldu } };
  return { status: 200, json: { ok: true, sifre: await yenilemeOzeti(e, String(d.email || '')) } };
}

// Aşama 455: öğrenci girişi — numaranın '+' ekli öteki hesapları (oturumsuz; boşsa giriş eskisi gibi)
async function actionAdaylar(e, req, body) {
  const kimlik = String(body.kimlik || '').trim().slice(0, 80);
  if (!kimlik) return { status: 400, json: { ok: false, error: 'Eksik bilgi.' } };
  if (adaySiniriAsildi(istemciIp(req))) return { status: 429, json: { ok: false, adresler: [] } };
  return { status: 200, json: { ok: true, adresler: await ekAdresler(e, kimlik) } };
}

async function oturumKullanici(e, req) {
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return null;
  const ur = await fetch(`${e.url}/auth/v1/user`, { headers: { apikey: e.anon || e.service, Authorization: `Bearer ${token}` } });
  const user = ur.ok ? await readJson(ur) : null;
  return user && user.id ? user : null;
}

// Aşama 455: "Okulunu seç" — şifresi tutan hesabın okul adı ve sınıfı (yalnız o hesabın kendi oturumuyla)
async function actionOkul(e, req) {
  const user = await oturumKullanici(e, req);
  if (!user) return { status: 401, json: { ok: false, error: 'Oturum geçersiz.' } };
  const rest = smsRest(e);
  const st = ((await rest(`students?select=class_name,kurum_id&auth_user_id=eq.${encodeURIComponent(user.id)}&limit=1`)) || [])[0] || null;
  let okul = '';
  if (st && st.kurum_id) {
    const k = ((await rest(`kurumlar?select=name&id=eq.${encodeURIComponent(st.kurum_id)}`)) || [])[0];
    okul = String((k && k.name) || '');
  }
  return { status: 200, json: { ok: true, okul, sinif: String((st && st.class_name) || '') } };
}

async function actionBasari(e, req) {
  const user = await oturumKullanici(e, req); // Aşama 455: ortak yardımcıya alındı (davranış aynı)
  if (!user) return { status: 401, json: { ok: false, error: 'Oturum geçersiz.' } };
  // Aşama 439: uyarılar (hatalı deneme, yeni ağ); işlev yoksa (SQL 439 kurulmadı) eski kilit denetimi
  const ip = istemciIp(req);
  let d;
  try {
    d = await rpc(e, 'giris_basari_uyari', { p_uid: user.id, p_iz: agIzi(e, ip), p_ip: ip || null });
  } catch (err) {
    if (!err || err.status !== 404) throw err;
    d = await rpc(e, 'giris_basari', { p_uid: user.id });
  }
  const kilitli = !!(d && d.kilitli);
  const uyari =
    !kilitli && d && (Number(d.hatali) > 0 || d.yeni_adres)
      ? { hatali: Number(d.hatali) || 0, hatalar: Array.isArray(d.hatalar) ? d.hatalar.slice(0, 3) : [], yeniAdres: !!d.yeni_adres, ip: ip || '' }
      : null;
  return { status: 200, json: { ok: true, kilitli, dakika: (d && d.dakika) || 0, ...(uyari ? { uyari } : {}) } };
}

// Aşama 439: ağ bloğu (IPv4 a.b.c.0/24, IPv6 ilk üç grup /48) — aynı evde / okulda yenilenen adres "yeni" sayılmaz
function agBlogu(ip) {
  const v = String(ip || '').trim().toLowerCase();
  if (!v) return '';
  const v4 = v.match(/^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  if (v.includes(':')) {
    const [bas] = v.split('::');
    const g = bas.split(':').filter(Boolean);
    return `${g.slice(0, 3).join(':')}::/48`;
  }
  return '';
}
function agIzi(e, ip) {
  const blok = agBlogu(ip);
  if (!blok) return null;
  const anahtar = String(process.env.GIRIS_IZ_ANAHTARI || '').trim() || e.service;
  return createHmac('sha256', anahtar).update(`biliredu-giris:${blok}`).digest('hex');
}

export const config = { maxDuration: 15 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Yalnızca POST.' });
  try {
    const e = pushEnv();
    if (!e.service) return res.status(503).json({ ok: false, error: 'Sunucu ayarı eksik.' });
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const r =
      body.action === 'hata' ? await actionHata(e, req, body)
      : body.action === 'basari' ? await actionBasari(e, req)
      : body.action === 'adaylar' ? await actionAdaylar(e, req, body) // Aşama 455
      : body.action === 'okul' ? await actionOkul(e, req) // Aşama 455
      : body.action === 'pin' ? await actionPin(e, req, body) // Aşama 765
      : body.action === 'jeton' ? await actionJeton(e, req, body) // Aşama 765
      : body.action === 'kimlik' ? await actionKimlik(e, req, body) // Aşama 765
      : { status: 400, json: { ok: false, error: 'Bilinmeyen işlem.' } };
    return res.status(r.status).json(r.json);
  } catch (err) {
    // SQL 339 kurulu değilse (404) giriş etkilenmez: istemci kilit yok sayar
    console.error('[giris]', err && err.message);
    return res.status(err && err.status === 404 ? 501 : 500).json({ ok: false, error: 'Giriş kaydı yapılamadı.' });
  }
}
