// ============================================================================
// Aşama 367: VELİ GÖRÜNÜMÜ — sunucu tarafı yardımcıları (api/mail.js kullanır)
// Adı "_" ile başladığı için Vercel bunu ayrı bir adres olarak yayınlamaz; yalnızca içe aktarılır (yeni işlev yok).
//   * Bağlantı kodu, bağlantı kaydının kimliğinden gizli anahtarla türetilir (HMAC, 128 bit); veritabanında yalnız
//     kodun sha256 özeti durur. Karne bağlantısıyla aynı yöntem, ayrı anahtar.
//   * Sayfa sunucuda hazırlanır: uygulama indirilmez, betik yok (site güvenlik kuralı satır içi betiğe izin vermez);
//     hafta seçimi yalnız CSS ile çalışır.
//   * Gizlilik: ad soyadın baş harfi, TC / telefon / öğretmen notu / sıralama / başka öğrenci yok. SMS'te ad yok.
// Buradaki hesaplar saf işlevdir (tests/veli.test.ts sınar).
// ============================================================================
import crypto from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function linkKey(secretBase) {
  if (!secretBase) throw new Error('veli bağlantısı anahtarı yok');
  return crypto.createHash('sha256').update(`veli-link:${secretBase}`).digest();
}
export function linkToken(key, linkId) {
  return b64u(crypto.createHmac('sha256', key).update(String(linkId)).digest()).slice(0, 22);
}
export function hashToken(t) {
  return crypto.createHash('sha256').update(String(t)).digest('hex');
}
export function isTokenShape(t) {
  return typeof t === 'string' && /^[A-Za-z0-9_-]{22}$/.test(t);
}

// ----------------------------------------------------------------------------- tarih (İstanbul, UTC+3 sabit)
const IST = 3 * 3600000;
const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const AY3 = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const GUN = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const GUN3 = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export const istanbulYmd = (ms = Date.now()) => new Date(ms + IST).toISOString().slice(0, 10);
const ymdDate = (ymd) => new Date(`${ymd}T00:00:00Z`);
export const addDays = (ymd, n) => new Date(ymdDate(ymd).getTime() + n * 86400000).toISOString().slice(0, 10);
const gunNo = (ymd) => ymdDate(ymd).getUTCDay();
/** Pazartesi başlangıçlı bu hafta ve geçen hafta */
export function haftalar(bugun) {
  const bas = addDays(bugun, -((gunNo(bugun) + 6) % 7));
  return { bu: { bas, bit: addDays(bas, 6) }, gecen: { bas: addDays(bas, -7), bit: addDays(bas, -1) } };
}
const kisaTarih = (ymd) => `${Number(ymd.slice(8, 10))} ${AY3[Number(ymd.slice(5, 7)) - 1]}`;
const uzunTarih = (ymd) => `${Number(ymd.slice(8, 10))} ${AY[Number(ymd.slice(5, 7)) - 1]}`;
function aralikYazi(bas, bit) {
  const ayni = bas.slice(5, 7) === bit.slice(5, 7);
  return ayni ? `${Number(bas.slice(8, 10))}–${Number(bit.slice(8, 10))} ${AY3[Number(bit.slice(5, 7)) - 1]}` : `${kisaTarih(bas)} – ${kisaTarih(bit)}`;
}

/**
 * Bağlantının bitişi. sure: '7' | '30' | 'donem'. Dönem sonu: Ağustos–Ocak arası 31 Ocak, Şubat–Temmuz arası 30 Haziran
 * (İstanbul günü sonu). Dönem sonuna 7 günden az kaldıysa (ör. yaz tatili) 30 gün verilir.
 */
export function bitisTarihi(sure, now = Date.now()) {
  const gun = (n) => new Date(now + n * 86400000);
  if (String(sure) === '7') return gun(7);
  if (String(sure) === 'donem') {
    const t = istanbulYmd(now);
    const y = Number(t.slice(0, 4));
    const m = Number(t.slice(5, 7));
    const son = m >= 8 ? `${y + 1}-01-31` : m === 1 ? `${y}-01-31` : `${y}-06-30`;
    const ms = Date.parse(`${son}T23:59:00+03:00`);
    if (ms - now >= 7 * 86400000 && ms - now <= 190 * 86400000) return new Date(ms);
  }
  return gun(30);
}
export const bitisYazi = (iso) => uzunTarih(istanbulYmd(Date.parse(iso)));

// ----------------------------------------------------------------------------- veli listesi (mail.js pickParents ile aynı sıra)
const temiz = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const bilgiVar = (p) => !!p && typeof p === 'object' && !!(temiz(p.name) || temiz(p.phone) || temiz(p.email));
export function veliListesi(parents) {
  return (Array.isArray(parents) ? parents : []).filter(bilgiVar).slice(0, 3);
}
/** 0532 *** ** 12 */
export function telMaske(v) {
  let d = String(v || '').replace(/\D+/g, '');
  if (d.startsWith('90') && d.length === 12) d = d.slice(2);
  if (d.length === 10) d = `0${d}`;
  return d.length === 11 ? `${d.slice(0, 4)} *** ** ${d.slice(-2)}` : '';
}
/** a***@gmail.com */
export function epostaMaske(v) {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(String(v || '').trim());
  return m ? `${m[1].slice(0, 1)}***@${m[2]}` : '';
}
/** "Ali Yılmaz" → "Ali Y."; "Ali Can Yılmaz" → "Ali Can Y." */
export function kisaAd(ad) {
  const p = temiz(ad).split(' ').filter(Boolean);
  if (p.length < 2) return p[0] || 'Öğrenci';
  return `${p.slice(0, -1).join(' ')} ${p[p.length - 1].slice(0, 1).toLocaleUpperCase('tr-TR')}.`;
}
const basHarf = (ad) =>
  temiz(ad)
    .split(' ')
    .filter((w) => w && /\p{L}/u.test(w[0]))
    .slice(0, 2)
    .map((w) => w[0].toLocaleUpperCase('tr-TR'))
    .join('') || 'B';

// ----------------------------------------------------------------------------- metinler
export function smsMetni(url, bitisIso) {
  return `Değerli velimiz, öğrencimizin haftalık okul özeti: ${url} Bağlantı ${bitisYazi(bitisIso)} tarihine kadar geçerlidir.`;
}

// ----------------------------------------------------------------------------- soru hedefi (src/utils/targetDays.ts ile aynı kural, kısaltılmış)
const DERS_ESLE = { 'Fen Bilgisi': 'Fen Bilimleri', Edebiyat: 'Türk Dili ve Edebiyatı' };
const dersAd = (s) => DERS_ESLE[temiz(s)] || temiz(s);
const dersListesi = (s) => [...new Set(String(s || '').split(',').map(dersAd).filter(Boolean))];
const PLAN_KONU = 'Günlük plandan aktarılan konular';
const PLAN_SORU = 'Haftalık plandan aktarılan soru hedefi.';
const toplamHedef = (t) => Number(t.targetQuestions ?? t.weeklyTarget) || 0;
const esnek = (t) => !!t.dailyTargets && typeof t.dailyTargets === 'object' && Object.keys(t.dailyTargets).length > 0;
const planSoru = (t) => !!t.fromPlan && t.notes === PLAN_SORU && toplamHedef(t) >= 1;
const planKonu = (t) => !!t.fromPlan || String(t.notes || '').startsWith(PLAN_KONU);
function bekleyenPlan(t) {
  const n = toplamHedef(t);
  if (n > 1 || planSoru(t)) return false;
  if (planKonu(t)) return true;
  const konu = !!t.dailyTopics && typeof t.dailyTopics === 'object' && Object.keys(t.dailyTopics).length > 0;
  return konu || esnek(t) || n <= 0;
}
function hedefBitis(t) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(t.weekEndDate || '')) return t.weekEndDate;
  return /^\d{4}-\d{2}-\d{2}$/.test(t.weekStartDate || '') ? addDays(t.weekStartDate, Math.max(1, Number(t.targetDays) || 7) - 1) : t.weekStartDate || '';
}
function gunHedefi(t, ymd) {
  if (!t.weekStartDate || ymd < t.weekStartDate || ymd > hedefBitis(t)) return 0;
  if (esnek(t)) {
    const v = Number(t.dailyTargets[ymd]);
    return Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;
  }
  const top = Math.max(1, toplamHedef(t) || 1);
  return Math.max(1, Number(t.dailyTarget) || Math.round(top / Math.max(1, Number(t.targetDays) || 7)) || 1);
}
const planSayi = (t) => planSoru(t) || (!!t.fromPlan && dersListesi(t.subject).length === 1 && toplamHedef(t) >= 1);
function planAynasi(t, hepsi) {
  if (t.targetType === 'class' || !esnek(t) || planKonu(t)) return false;
  const list = dersListesi(t.subject);
  if (list.length === 1) return false;
  const gunler = Object.entries(t.dailyTargets || {}).filter(([, n]) => (Number(n) || 0) > 0).map(([d]) => d);
  const planlar = hepsi.filter((o) => o !== t && planSayi(o) && o.studentId === t.studentId && (!list.length || list.includes(dersAd(o.subject))));
  return gunler.length > 0 && planlar.length > 0 && gunler.some((d) => planlar.some((o) => gunHedefi(o, d) > 0));
}
/** Bir günün hedefi: genel hedef varsa onun sayısı, yoksa ders hedeflerinin toplamı (weekDayGoal ile aynı) */
export function gunlukHedef(ymd, hedefler) {
  const ayna = new Set(hedefler.filter((t) => planAynasi(t, hedefler)));
  let genel = null;
  for (const t of hedefler) {
    if (t.subject || ayna.has(t)) continue;
    if (ymd < (t.weekStartDate || '') || ymd > hedefBitis(t)) continue;
    const g = gunHedefi(t, ymd);
    if (genel === null || g > genel) genel = g;
  }
  if (genel !== null) return Math.max(0, genel);
  let top = 0;
  for (const t of hedefler) if (t.subject && !ayna.has(t)) top += gunHedefi(t, ymd);
  return top;
}

// ----------------------------------------------------------------------------- özet
const ODEV_SIRA = { bad: 0, n: 1, warn: 2, ok: 3 };
// Aşama 625: öğretmenin kontrol sonucu (check_status) teslim durumundan önce gelir; ekrandaki etiketlerle aynı
// Aşama 709 (tek durum sözlüğü, B15-01/03): renkler ve adlar Ödev kontrolüyle aynı (src/lib/odevDurum.ts ODEV_DURUM);
// Gelmedi nötr (derse gelmeme ödev sonucu değildir); geç yapılan ödev SMS'teki "GEÇ YAPILDI" ile aynı: "Geç yaptı"
const ODEV_KONTROL = { yapmadi: ['bad', 'Yapmadı'], getirmedi: ['bad', 'Getirmedi'], eksik: ['warn', 'Eksik'], gelmedi: ['n', 'Gelmedi'], izinli: ['n', 'İzinli'] };
// Aşama 719 (B15-05/06): sunucu ödevin tam son teslimini de gönderir (son_an, sql/719); saatli ödev o saat geçince
// "Gecikti" olur (eskiden yalnız gün vardı, son gün akşama kadar "Bekliyor" kalıyordu). Kural src/lib/sonTeslim.ts ile
// aynı: İstanbul saati, saniyesiz saat o dakikanın sonuna kadar, yalnız gün o günün sonuna kadar. son_an yoksa eskisi gibi.
export function sonTeslimMsVeli(due) {
  const s = String(due || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return Date.parse(`${m[1]}-${m[2]}-${m[3]}T23:59:59.999+03:00`);
  m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?$/.exec(s);
  if (m) {
    const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}${m[7] || ''}+03:00`);
    return m[6] ? t : t + 59999;
  }
  return Date.parse(s);
}
function odevDurum(o, bugun, now = Date.now()) {
  const k = ODEV_KONTROL[o.kontrol];
  if (k) return { cls: k[0], yazi: k[1] };
  if (o.kontrol === 'yapti') return o.teslim === 'late' ? { cls: 'warn', yazi: 'Geç yaptı' } : { cls: 'ok', yazi: 'Yaptı' };
  if (o.teslim === 'on_time') return { cls: 'ok', yazi: 'Teslim' };
  if (o.teslim === 'late') return { cls: 'warn', yazi: 'Geç teslim' };
  if (o.teslim === 'not_submitted') return { cls: 'bad', yazi: 'Teslim etmedi' };
  const sonAn = o.son_an ? sonTeslimMsVeli(o.son_an) : NaN; // Aşama 719
  const gecti = Number.isFinite(sonAn) ? now > sonAn : !!o.son && o.son < bugun;
  return gecti ? { cls: 'bad', yazi: 'Gecikti' } : { cls: 'n', yazi: 'Bekliyor' };
}
function etutDurum(e, simdiYmd, simdiSaat) {
  const m = { present: ['ok', 'Geldi'], absent: ['bad', 'Gelmedi'], late: ['warn', 'Geç geldi'], excused: ['n', 'İzinli'] }[e.durum];
  if (m) return { cls: m[0], yazi: m[1] };
  const ileride = e.tarih > simdiYmd || (e.tarih === simdiYmd && String(e.saat || '') > simdiSaat);
  return { cls: 'n', yazi: ileride ? 'Planlandı' : 'Yoklama yok' };
}

/**
 * Sunucudan gelen ham veriden (veli_sayfa_verisi) iki haftanın özeti.
 * now: ms (sınama için verilebilir)
 */
export function ozetHesapla(v, now = Date.now()) {
  const bugun = istanbulYmd(now);
  const simdiSaat = new Date(now + IST).toISOString().slice(11, 16);
  const h = haftalar(bugun);
  const kartlar = new Set(Array.isArray(v.kartlar) ? v.kartlar : []);
  const hafta = (w) => {
    const icinde = (d) => !!d && d >= w.bas && d <= w.bit;
    const out = { ...w, yazi: aralikYazi(w.bas, w.bit) };
    if (kartlar.has('devam')) {
      const satir = (v.devam || []).filter((x) => icinde(String(x.tarih || '').slice(0, 10)));
      const gunler = [];
      for (let i = 0; i < 7; i++) {
        const d = addDays(w.bas, i);
        const dersler = satir.filter((x) => String(x.tarih).slice(0, 10) === d).sort((a, b) => (a.sira || 0) - (b.sira || 0));
        if (i < 5 || dersler.length) gunler.push({ gun: GUN3[gunNo(d)], tarih: d, dersler: dersler.map((x) => x.durum) });
      }
      out.devam = {
        ders: satir.length,
        gelmedi: satir.filter((x) => x.durum === 'absent').length,
        gec: satir.filter((x) => x.durum === 'late').length,
        izinli: satir.filter((x) => x.durum === 'excused').length,
        gunler,
      };
    }
    if (kartlar.has('odev')) {
      const list = (v.odev || [])
        .filter((o) => icinde(o.son) || icinde(o.verildi))
        .filter((o) => !o.verildi || o.verildi <= bugun) // ileri tarihli (zamanlanmış) ödev henüz verilmedi
        .map((o) => ({
          baslik: temiz(o.baslik) || 'Ödev',
          ders: temiz(o.ders),
          son: o.son || '',
          ...odevDurum(o, bugun, now),
          // Aşama 712 (B13-01): öğretmenin geri bildirimi ve puanı (sql/712 kurulu değilse alan yok)
          ...(temiz(o.geri) ? { geri: temiz(o.geri).slice(0, 500) } : {}),
          ...(o.puan !== null && o.puan !== undefined && Number.isFinite(Number(o.puan)) ? { puan: Number(o.puan) } : {}),
        }))
        .sort((a, b) => ODEV_SIRA[a.cls] - ODEV_SIRA[b.cls] || a.son.localeCompare(b.son));
      out.odev = { toplam: list.length, satirlar: list.slice(0, 3), kalan: list.slice(3, 40), fazla: Math.max(0, list.length - 3), /* Aşama 714 (B15-07): kalanlar açılır listede */ sorunlu: list.filter((x) => x.cls === 'bad').length }; // Aşama 612: sorunlu = gecikti / teslim etmedi · Aşama 625: + yapmadı / getirmedi
    }
    if (kartlar.has('soru')) {
      const gunluk = new Map();
      const ders = new Map();
      for (const q of v.sorular || []) {
        const d = String(q.tarih || '').slice(0, 10);
        if (!icinde(d)) continue;
        const n = Number(q.toplam) || 0;
        gunluk.set(d, (gunluk.get(d) || 0) + n);
        for (const e of Array.isArray(q.dersler) ? q.dersler : []) {
          const ad = dersAd(e && e.subject);
          if (ad) ders.set(ad, (ders.get(ad) || 0) + (Number(e.questionCount) || 0));
        }
      }
      const hedefler = (v.hedefler || [])
        .map((t) => ({ ...(t.veri && typeof t.veri === 'object' ? t.veri : {}), targetType: t.tur === 'class' ? 'class' : 'student', weekStartDate: t.bas || (t.veri && t.veri.weekStartDate) }))
        .filter((t) => !bekleyenPlan(t));
      let hedef = 0;
      for (let i = 0; i < 7; i++) hedef += gunlukHedef(addDays(w.bas, i), hedefler);
      const cozulen = [...gunluk.values()].reduce((a, b) => a + b, 0);
      const enCok = [...ders.entries()].sort((a, b) => b[1] - a[1])[0] || null;
      out.soru = { cozulen, hedef, yuzde: hedef > 0 ? Math.min(100, Math.round((cozulen / hedef) * 100)) : 0, enCok, gun: gunluk.size };
    }
    if (kartlar.has('etut')) {
      const list = (v.etut || [])
        .filter((e) => icinde(e.tarih))
        .map((e) => ({ ders: temiz(e.ders), konu: temiz(e.konu), gun: GUN[gunNo(e.tarih)], saat: temiz(e.saat).slice(0, 5), ...etutDurum(e, bugun, simdiSaat) }));
      out.etut = { toplam: list.length, satirlar: list.slice(0, 3), fazla: Math.max(0, list.length - 3) };
    }
    return out;
  };
  let deneme;
  if (kartlar.has('deneme')) {
    const d = (v.deneme || [])[0];
    if (d) {
      const netler = d.netler && typeof d.netler === 'object' ? d.netler : {};
      const dersler = Array.isArray(d.dersler) && d.dersler.length ? d.dersler : Object.keys(netler).map((k) => ({ key: k, short: k.toLocaleUpperCase('tr-TR') }));
      const onceki = (v.deneme || [])[1];
      deneme = {
        ad: temiz(d.ad) || 'Deneme',
        tarih: d.tarih ? kisaTarih(String(d.tarih).slice(0, 10)) : '',
        net: d.net === null || d.net === undefined ? null : Number(d.net),
        puan: d.puan === null || d.puan === undefined ? null : Number(d.puan),
        onceki: onceki && onceki.net !== null && onceki.net !== undefined ? Number(onceki.net) : null,
        dersler: dersler
          .filter((x) => x && netler[x.key] && Number.isFinite(Number(netler[x.key].net)))
          .map((x) => ({ ad: temiz(x.name) || temiz(x.short) || x.key, kisa: temiz(x.short) || temiz(x.name), net: Number(netler[x.key].net) })),
      };
    } else deneme = null;
  }
  return { bugun, kartlar: [...kartlar], bu: hafta(h.bu), gecen: hafta(h.gecen), deneme };
}

// ----------------------------------------------------------------------------- sayfa
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sayi = (n, en = 2) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? '—' : Number(n).toLocaleString('tr-TR', { maximumFractionDigits: en }));

// Aşama 603: --subtle 463 değerleri (açık #667184, koyu #8290a9; eski 3,0:1), olumlu çip yazısı --ok-fg (4,7:1), gün adı 11 px
const CSS = `:root{--bg:#f3f5f9;--surface:#fff;--surface-2:#eaeef5;--fg:#0f172a;--muted:#5b6679;--subtle:#667184;--line:#e2e7f0;--line-2:#cdd5e2;--accent:#0f172a;--accent-fg:#fff;--hi:#1f2a44;--ok:#0f8a5f;--ok-fg:#0f7a54;--ok-soft:#dff5ec;--warn:#b45309;--warn-soft:#fdf1dc;--bad:#be123c;--bad-soft:#fde8ee;--gol:0 1px 2px rgb(15 23 42/.04),0 4px 16px -4px rgb(15 23 42/.06);--serif:Georgia,"Times New Roman",serif;--sans:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#0b0f18;--surface:#131926;--surface-2:#1b2333;--fg:#e8edf7;--muted:#93a0b8;--subtle:#8290a9;--line:#212a3b;--line-2:#2e3a50;--accent:#e8edf7;--accent-fg:#0b0f18;--hi:#a9b8d6;--ok:#34d399;--ok-fg:#34d399;--ok-soft:#0f2a22;--warn:#fbbf24;--warn-soft:#2a2210;--bad:#fb7185;--bad-soft:#2b1219;--gol:0 1px 2px rgb(0 0 0/.3),0 8px 24px -8px rgb(0 0 0/.4)}}
*{box-sizing:border-box}html{font-size:15px;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font-family:var(--sans);-webkit-font-smoothing:antialiased;line-height:1.45}
.sayfa{max-width:440px;margin:0 auto;padding:8px 0 24px}
.ust{display:flex;align-items:center;gap:10px;padding:14px 16px 10px}
.logo{width:34px;height:34px;border-radius:10px;background:var(--accent);color:var(--accent-fg);display:grid;place-items:center;font-weight:700;font-size:12px;flex:none}
.ust b{font-size:13px;display:block}.ust small{color:var(--muted);font-size:11px}
.kim{padding:4px 16px 12px}.kim h1{font-family:var(--serif);font-weight:400;font-size:34px;line-height:1.05;margin:0;letter-spacing:-.01em}
.kim p{margin:6px 0 0;color:var(--muted);font-size:12px}
.kim .ozet{margin:10px 0 0;color:var(--fg);font-size:14px;line-height:1.45;font-weight:500}
.radyo{position:absolute;opacity:0;pointer-events:none}
.hafta{display:flex;gap:4px;margin:0 16px 12px;padding:3px;background:var(--surface-2);border-radius:999px}
.hafta label{flex:1;height:30px;border-radius:999px;color:var(--muted);font-size:12px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .2s,color .2s}
#h0:checked~.sayfa label[for=h0],#h1:checked~.sayfa label[for=h1]{background:var(--surface);color:var(--fg);box-shadow:var(--gol)}
#h0:focus-visible~.sayfa label[for=h0],#h1:focus-visible~.sayfa label[for=h1]{outline:2px solid var(--hi);outline-offset:2px}
.w1{display:none}#h1:checked~.sayfa .w0{display:none}#h1:checked~.sayfa .w1{display:block}
.kart{background:var(--surface);border:1px solid var(--line);border-radius:20px;margin:0 12px 10px;padding:14px;box-shadow:var(--gol)}
.bas{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:10px}
.bas h2{margin:0;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:700}
.bas span{font-size:11px;color:var(--subtle)}
.sayilar{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.sayi{background:var(--surface-2);border-radius:12px;padding:8px 10px}
.sayi b{display:block;font-family:var(--serif);font-weight:400;font-size:28px;line-height:1}
.sayi small{font-size:11px;color:var(--muted)}
.sayi.bad b{color:var(--bad)}.sayi.warn b{color:var(--warn)}
.gunler{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:8px;margin-top:10px}
.gun{text-align:center;font-size:11px;color:var(--muted)}
.gun i{display:flex;gap:2px;margin-top:4px;min-height:14px}
.gun u{flex:1;min-width:0;height:14px;border-radius:2px;background:var(--ok);text-decoration:none}
.gun u.absent{background:var(--bad)}.gun u.late{background:var(--warn)}.gun u.excused{background:var(--line-2)}
.gun i:empty{background:var(--surface-2);border-radius:2px}
.gun u{display:grid;place-items:center;color:var(--bg);font-size:9px;font-weight:700;line-height:1}.gun u.absent::after{content:'\\2715'}.gun u.late::after{content:'!'}.gun u.excused::after{content:'i';color:var(--muted)}
.lejant{display:flex;flex-wrap:wrap;gap:4px 12px;margin:8px 0 0;font-size:11px;color:var(--muted)}.lejant span{display:inline-flex;align-items:center;gap:4px}.lejant u{width:10px;height:10px;border-radius:2px;background:var(--ok);display:inline-block}.lejant u.absent{background:var(--bad)}.lejant u.late{background:var(--warn)}.lejant u.excused{background:var(--line-2)}
.not{margin:8px 0 0;font-size:11px;color:var(--muted)}.dahasi summary{margin:8px 0 0;font-size:12px;font-weight:600;color:var(--muted);cursor:pointer;padding:10px 0;list-style-position:inside}
.satir{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--line);font-size:12.5px}
.satir:first-of-type{border-top:0}
.satir .ad{flex:1;min-width:0}
.satir .ad b,.satir .ad small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
.satir .ad small{color:var(--muted);font-size:11px;font-weight:400}
.satir .ad small.geri{white-space:normal;overflow-wrap:anywhere;margin-top:2px} /* Aşama 712 */
.cip{height:22px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:600;display:inline-flex;align-items:center;flex:none}
.cip.ok{background:var(--ok-soft);color:var(--ok-fg)}.cip.bad{background:var(--bad-soft);color:var(--bad)}.cip.warn{background:var(--warn-soft);color:var(--warn)}.cip.n{background:var(--surface-2);color:var(--muted)}
.cubuk{height:8px;border-radius:999px;background:var(--surface-2);overflow:hidden;margin:10px 0 6px}
.cubuk i{display:block;height:100%;background:var(--hi);border-radius:999px}
.buyuk{font-family:var(--serif);font-size:40px;line-height:1}
.buyuk small{font-family:var(--sans);font-size:12px;color:var(--muted);margin-left:6px}
.alt{font-size:12px;color:var(--muted)}
.dersler{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:10px}
.dersler span{background:var(--surface-2);border-radius:10px;padding:6px 8px;font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dersler b{display:block;color:var(--fg);font-size:14px}
.bos{font-size:12px;color:var(--muted);padding:4px 0}
.son{padding:6px 20px 0;font-size:11px;color:var(--muted);text-align:center}.son b{color:var(--fg)}
.tek{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px}
.tek .kart{max-width:360px;margin:0;text-align:center}.tek h1{font-size:16px;margin:0 0 8px}.tek p{font-size:13px;color:var(--muted);margin:0}`;

function kabuk(baslik, govde) {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${esc(baslik)}</title><style>${CSS}</style></head><body>${govde}</body></html>`;
}

/** Süresi dolmuş, iptal edilmiş ya da bölümü kapalı bağlantı */
export function bilgiSayfasi(kurum, metin) {
  const ad = temiz(kurum) || 'biliredu';
  return kabuk(`${ad} · veli`, `<main class="tek"><section class="kart"><h1>${esc(ad)}</h1><p>${esc(metin)}</p></section></main>`);
}
export const GECERSIZ_YAZI = 'Bu bağlantının süresi doldu ya da bağlantı kapatıldı. Yeni bağlantı için okulunuza başvurun.';
export const KAPALI_YAZI = 'Okulunuz veli görünümünü şu an kullanmıyor. Bilgi için okulunuza başvurun.';

function devamKart(d, hf) {
  if (!d.ders) return `<p class="bos">${hf} alınmış ders yoklaması yok.</p>`;
  // Aşama 603: kutular yalnız renkle değil, simge (✕ gelmedi, ! geç, i izinli) ve okunur adla; altında küçük lejant
  const AD = { present: 'Geldi', absent: 'Gelmedi', late: 'Geç', excused: 'İzinli' };
  const gun = d.gunler.map((g) => `<div class="gun">${esc(g.gun)}<i>${g.dersler.map((s) => `<u class="${esc(s)}" role="img" title="${esc(AD[s] || s)}" aria-label="${esc(AD[s] || s)}"></u>`).join('')}</i></div>`).join('');
  const lejant = `<p class="lejant" aria-hidden="true"><span><u></u>geldi</span><span><u class="absent"></u>gelmedi</span><span><u class="late"></u>geç</span>${d.izinli ? '<span><u class="excused"></u>izinli</span>' : ''}</p>`;
  return `<div class="sayilar"><div class="sayi"><b>${d.ders}</b><small>derste</small></div><div class="sayi${d.gelmedi ? ' bad' : ''}"><b>${d.gelmedi}</b><small>gelmedi</small></div><div class="sayi${d.gec ? ' warn' : ''}"><b>${d.gec}</b><small>geç</small></div></div><div class="gunler">${gun}</div>${lejant}${d.izinli ? `<p class="not">${d.izinli} derste izinli.</p>` : ''}`;
}
function listeKart(l, bosYazi, satir) {
  if (!l.toplam) return `<p class="bos">${esc(bosYazi)}</p>`;
  // Aşama 714 (B15-07): "+N tane daha" tıklanamıyordu; kalan satırlar açılır listede (JavaScript gerekmez)
  if (l.fazla && Array.isArray(l.kalan) && l.kalan.length)
    return l.satirlar.map(satir).join('') + `<details class="dahasi"><summary>+${l.fazla} tane daha</summary>${l.kalan.map(satir).join('')}${l.fazla > l.kalan.length ? `<p class="not">+${l.fazla - l.kalan.length} tane daha</p>` : ''}</details>`;
  return l.satirlar.map(satir).join('') + (l.fazla ? `<p class="not">+${l.fazla} tane daha</p>` : '');
}
// Aşama 603: sayının okunuşuna göre iyelik eki ("%23'ü", "%40'ı", "%50'si"; eskiden hep "'i" yazılıyordu)
const EK_BIRLER = ['', "'i", "'si", "'ü", "'ü", "'i", "'sı", "'si", "'i", "'u"];
const EK_ONLAR = ['', "'u", "'si", "'u", "'ı", "'si", "'ı", "'i", "'i", "'ı"];
export function yuzdeEki(n) {
  const x = Math.abs(Math.round(Number(n) || 0));
  if (x === 0) return "'ı";
  if (x % 1000 === 0) return "'i";
  if (x % 100 === 0) return "'ü";
  if (x % 10) return EK_BIRLER[x % 10];
  return EK_ONLAR[(x % 100) / 10];
}
// Aşama 612: haftanın tek cümlelik özeti (veli 5 saniyede anlasın). Yalnız açık kartlardan; veri yoksa boş döner.
export function haftaCumlesi(w) {
  if (!w) return '';
  const p = [];
  if (w.devam && w.devam.ders) p.push(w.devam.gelmedi ? `${w.devam.ders} ders yoklamasında ${w.devam.gelmedi} devamsızlık` : `${w.devam.ders} dersin hepsine katıldı`);
  if (w.odev && w.odev.toplam) p.push(w.odev.sorunlu ? `${w.odev.sorunlu} ödev tamamlanmadı` : 'ödevlerde gecikme yok');
  if (w.soru && (w.soru.cozulen || w.soru.hedef)) p.push(w.soru.hedef ? `${sayi(w.soru.cozulen, 0)} soru çözdü (hedefin %${w.soru.yuzde}${yuzdeEki(w.soru.yuzde)})` : `${sayi(w.soru.cozulen, 0)} soru çözdü`);
  if (!p.length) return '';
  const c = `Bu hafta ${p.join(', ')}.`;
  return c.charAt(0).toLocaleUpperCase('tr-TR') + c.slice(1);
}
function soruKart(s, hf) {
  if (!s.cozulen && !s.hedef) return `<p class="bos">${hf} soru kaydı yok.</p>`;
  const ust = s.hedef ? `<div class="buyuk">${sayi(s.cozulen, 0)}<small>/ ${sayi(s.hedef, 0)} soru</small></div><div class="cubuk" role="img" aria-label="Hedefin yüzde ${s.yuzde}${yuzdeEki(s.yuzde)}"><i style="width:${s.yuzde}%"></i></div>` : `<div class="buyuk">${sayi(s.cozulen, 0)}<small>soru</small></div>`;
  const alt = [s.hedef ? `Hedefin %${s.yuzde}${yuzdeEki(s.yuzde)}` : `${hf} soru hedefi verilmedi`, s.enCok && s.enCok[1] ? `en çok ${esc(s.enCok[0])} (${sayi(s.enCok[1], 0)})` : ''].filter(Boolean).join(' · ');
  return `${ust}<p class="alt" style="margin:${s.hedef ? 0 : '8px 0 0'}">${alt}</p>`;
}
function haftaKartlari(w, gecen) {
  const hf = gecen ? 'Geçen hafta' : 'Bu hafta';
  const kucuk = gecen ? 'geçen hafta' : 'bu hafta';
  const k = [];
  if (w.devam) k.push(`<section class="kart"><div class="bas"><h2>Devam</h2><span>ders yoklaması</span></div>${devamKart(w.devam, hf)}</section>`);
  if (w.odev)
    k.push(
      `<section class="kart"><div class="bas"><h2>Ödevler</h2><span>${kucuk} ${w.odev.toplam}</span></div>${listeKart(w.odev, `${hf} ödev yok.`, (o) => `<div class="satir"><div class="ad"><b>${esc(o.baslik)}</b><small>${esc(o.ders)}${o.son ? ` · son gün ${esc(kisaTarih(o.son))}` : ''}${o.puan !== undefined ? ` · puan ${esc(String(o.puan))}/100` : ''}</small>${o.geri ? `<small class="geri">Öğretmen: ${esc(o.geri)}</small>` : ''}</div><span class="cip ${o.cls}">${esc(o.yazi)}</span></div>`)}</section>`
    );
  if (w.soru) k.push(`<section class="kart"><div class="bas"><h2>Soru çözümü</h2><span>${w.soru.hedef ? 'haftalık hedef' : kucuk}</span></div>${soruKart(w.soru, hf)}</section>`);
  if (w.etut)
    k.push(
      `<section class="kart"><div class="bas"><h2>Etütler</h2><span>${kucuk} ${w.etut.toplam}</span></div>${listeKart(w.etut, `${hf} etüt yok.`, (e) => `<div class="satir"><div class="ad"><b>${esc(e.ders)}${e.konu ? ` · ${esc(e.konu)}` : ''}</b><small>${esc(e.gun)}${e.saat ? ` ${esc(e.saat)}` : ''}</small></div><span class="cip ${e.cls}">${esc(e.yazi)}</span></div>`)}</section>`
    );
  return k.join('');
}
function denemeKart(d) {
  if (d === undefined) return '';
  if (!d) return `<section class="kart"><div class="bas"><h2>Son deneme</h2></div><p class="bos">Açıklanmış deneme sonucu yok.</p></section>`;
  const fark = d.net !== null && d.onceki !== null ? Math.round((d.net - d.onceki) * 100) / 100 : null;
  const dersler = d.dersler.length ? `<div class="dersler">${d.dersler.map((x) => `<span title="${esc(x.ad)}"><b>${sayi(x.net)}</b>${esc(x.kisa)}</span>`).join('')}</div>` : '';
  return `<section class="kart"><div class="bas"><h2>Son deneme</h2><span>${esc(d.tarih)}${d.tarih ? ' · ' : ''}${esc(d.ad)}</span></div><div class="buyuk">${sayi(d.puan)}<small>puan · ${sayi(d.net)} net</small></div>${fark !== null ? `<p class="alt" style="margin:6px 0 0">Önceki denemeye göre ${fark >= 0 ? '+' : ''}${sayi(fark)} net</p>` : ''}${dersler}</section>`;
}

/** Velinin sayfası. v: veli_sayfa_verisi sonucu */
export function veliSayfasi(v, now = Date.now()) {
  const o = ozetHesapla(v, now);
  const kurum = temiz(v.kurum) || 'Okul';
  const ad = kisaAd(v.ogrenci && v.ogrenci.ad);
  const sinif = temiz(v.ogrenci && v.ogrenci.sinif);
  const saat = new Date(now + IST).toISOString().slice(11, 16);
  const haftalik = o.kartlar.some((k) => k !== 'deneme');
  const govde = `<input class="radyo" type="radio" name="h" id="h0" checked aria-label="Bu hafta"><input class="radyo" type="radio" name="h" id="h1" aria-label="Geçen hafta">
<div class="sayfa"><header class="ust"><div class="logo" aria-hidden="true">${esc(basHarf(kurum))}</div><div><b>${esc(kurum)}</b><small>Veli bilgilendirme</small></div></header>
<div class="kim"><h1>${esc(ad)}</h1><p>${sinif ? `${esc(sinif)} · ` : ''}Son güncelleme bugün ${saat}</p>${haftaCumlesi(o.bu) ? `<p class="ozet">${esc(haftaCumlesi(o.bu))}</p>` : ''}</div>
${haftalik ? `<nav class="hafta" aria-label="Hafta"><label for="h0">Bu hafta · ${esc(o.bu.yazi)}</label><label for="h1">Geçen hafta</label></nav><div class="w0">${haftaKartlari(o.bu, false)}</div><div class="w1">${haftaKartlari(o.gecen, true)}</div>` : ''}
${denemeKart(o.deneme)}
${!o.kartlar.length ? `<section class="kart"><p class="bos">Okulunuz bu sayfada gösterilecek bilgi seçmedi.</p></section>` : ''}
<p class="son">Bu bağlantı <b>${esc(bitisYazi(v.bitis))}</b> tarihine kadar geçerlidir; lütfen başkasıyla paylaşmayın.</p></div>`;
  return kabuk(`${ad} · ${kurum}`, govde);
}

/** Bağlantı önizlemesi yapan uygulamalar (WhatsApp, Telegram…) açılma sayısına katılmaz */
export function onizlemeBotu(ua) {
  return /bot\b|crawler|spider|preview|facebookexternalhit|whatsapp|telegram|slack|discord|skype|linkedin|embedly|curl|wget|python|node-fetch|headless/i.test(String(ua || ''));
}

// ---------------------------------------------------------------------------- Aşama 411: veli toplantısı metinleri
// Ekrandaki kopyası src/lib/veliRandevu.ts (tests/veliArama.test.ts ikisini birlikte sınar).
const AYLAR_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const GUNLER_TR = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
/** "2026-12-12" → "12 Aralık Cumartesi" */
export function toplantiGunuTr(ymd) {
  const [y, m, d] = String(ymd || '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  return `${d} ${AYLAR_TR[m - 1]} ${GUNLER_TR[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
}
/** Saatin okunuşuna göre ek: 09:00'da, 10:00'da, 11:00'de, 13:00'te, 20:00'de */
export function saatEki(saat) {
  const h = Number(saat) % 24;
  if (h % 10 === 0) return h === 20 ? 'de' : 'da'; // sıfır, on → da · yirmi → de
  return { 1: 'de', 2: 'de', 3: 'te', 4: 'te', 5: 'te', 6: 'da', 7: 'de', 8: 'de', 9: 'da' }[h % 10];
}
export const saatYaziTr = (saat) => `${String(Number(saat)).padStart(2, '0')}:00`;
/** Mustafa'nın hazır metni (öğrenci adı ve puan yok) */
export function randevuHatirlatmaMetni(tarih, saat) {
  return `Değerli velimiz, ${toplantiGunuTr(tarih)} günü saat ${saatYaziTr(saat)}'${saatEki(saat)} aldığınız veli toplantısı randevusunu hatırlatmak isteriz.`;
}
export function randevuDavetMetni(tarih) {
  return `Değerli velimiz, ${toplantiGunuTr(tarih)} günü yapılacak veli toplantımız için randevu saatinizi aşağıdaki bağlantıdan seçebilirsiniz.`;
}
/** Türkçe karakterleri sadeleştirir (SMS tek parça kalsın: 160 karakter) */
export function asciiTr(s) {
  return String(s || '').replace(/[çÇğĞıİöÖşŞüÜâÂîÎûÛ]/g, (c) => ({ ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U', â: 'a', Â: 'A', î: 'i', Î: 'I', û: 'u', Û: 'U' })[c]);
}
/** Kapanış Türkiye saatiyle kısa: "11 Aralık 19:00" */
export function kapanisKisaTr(iso) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value])
  );
  return `${Number(p.day)} ${AYLAR_TR[Number(p.month) - 1]} ${p.hour}:${p.minute}`;
}
/** SMS daveti (öğrenci adı yok, Türkçe karaktersiz, bağlantılı; tek SMS) */
export function randevuDavetSms(tarih, url, kapanisIso) {
  return asciiTr(`Veli toplantisi ${toplantiGunuTr(tarih)}. Saat secin: ${url} Son gun ${kapanisKisaTr(kapanisIso)}`);
}
/** SMS hatırlatması: Mustafa'nın hazır metni, Türkçe karaktersiz (bağlantısız; tek SMS) */
export function randevuHatirlatmaSms(tarih, saat, mola) {
  // Aşama 477: öğle arasından hemen önceki saat için kısa not (tek SMS kalır: en uzun tarihte 160 karakter)
  const not = mola !== null && mola !== undefined && Number(saat) === Number(mola) - 1 ? ` Ogle arasi ${saatYaziTr(mola)}, lutfen tam saatinde gelin.` : '';
  return asciiTr(randevuHatirlatmaMetni(tarih, saat)) + not;
}
/** Aşama 477: öğle arasından hemen önceki saate randevusu olan veliye not (sql/477 veli_mola_notu ile aynı metin) */
export function molaNotuTr(saat, mola) {
  if (mola === null || mola === undefined || saat === null || saat === undefined || Number(saat) !== Number(mola) - 1) return '';
  return `Öğretmenlerimiz saat ${saatYaziTr(mola)}'${saatEki(mola)} öğle arasına çıkacaktır; toplantıya tam saatinde gelmenizi rica ederiz.`;
}

// Aşama 414: toplantıdan 2 gün önce, velilerine davet giden sınıfların sınıf öğretmenine (Mustafa'nın metni, aynen)
export const OGRETMEN_HATIRLATMA_TR = 'Değerli öğretmenim, veli toplantısı için hatırlatma mesajı göndermeniz rica olunur. Okul Yönetimi';
/** SMS: Türkçe harf yok (tek SMS, 160 karakter altı) */
export function ogretmenHatirlatmaSms() {
  return asciiTr(OGRETMEN_HATIRLATMA_TR);
}

// Aşama 451: randevu bağlantısının önizleme sayfası (/r/<bağlantı>). WhatsApp / iMessage / SMS önizlemesi sayfadaki
// betiği çalıştırmaz, yalnız bu etiketleri okur: başlıkta ve kartta GÖNDEREN KURUMUN adı ve logosu görünür.
// Öğrenci adı yok. Kişiye özel bağlantı olduğu için arama motoru dizinine alınmaz (noindex). Sayfa hemen asıl randevu
// sayfasına geçer (meta yenileme; site güvenlik kuralı satır içi betiğe izin vermez).
export function randevuOnizlemeSayfasi({ kurum, gun, logoUrl, hedef, adres }) {
  const ad = temiz(kurum) || 'biliredu';
  const baslik = `${ad} · Veli toplantısı randevusu`;
  const aciklama = gun ? `${temiz(gun)} veli toplantısı için randevu saatinizi seçin.` : 'Veli toplantısı için randevu saatinizi seçin.';
  const logo = logoUrl ? `<meta property="og:image" content="${esc(logoUrl)}"><meta name="twitter:image" content="${esc(logoUrl)}"><link rel="icon" href="${esc(logoUrl)}">` : '';
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(baslik)}</title><meta name="description" content="${esc(aciklama)}"><meta name="application-name" content="${esc(ad)}"><meta property="og:type" content="website"><meta property="og:locale" content="tr_TR"><meta property="og:site_name" content="${esc(ad)}"><meta property="og:title" content="${esc(baslik)}"><meta property="og:description" content="${esc(aciklama)}">${adres ? `<meta property="og:url" content="${esc(adres)}">` : ''}${logo}<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${esc(baslik)}"><meta name="twitter:description" content="${esc(aciklama)}"><meta http-equiv="refresh" content="0;url=${esc(hedef)}"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f3f5f9;color:#0f172a;font:15px/1.5 system-ui,-apple-system,sans-serif}@media (prefers-color-scheme:dark){body{background:#0b0f18;color:#e8edf7}}a{color:inherit}</style></head><body><p><a href="${esc(hedef)}">${esc(ad)} · randevu sayfasını aç</a></p></body></html>`;
}

// Aşama 474: "Takvime ekle" dosyası (iCalendar). Türkiye saati sabit UTC+3 (2016'dan beri yaz saati yok): saatler UTC
// yazılır, her takvim doğru gösterir. Öğrencinin adı YOK (yalnız kurum, toplantı, sınıf); 1 saat önce uyarı.
const icsKac = (s) => temiz(s).replace(/[\\;,]/g, (c) => `\\${c}`);
export function randevuIcs({ uid, kurum, toplanti, tarih, saat, sinif, url }) {
  const [y, m, d] = String(tarih).slice(0, 10).split('-').map(Number);
  const bas = new Date(Date.UTC(y, m - 1, d, Number(saat) - 3, 0, 0));
  const bit = new Date(bas.getTime() + 3600000);
  const z = (t) => t.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ad = temiz(kurum) || 'Okul';
  const satirlar = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//biliredu//veli toplantisi//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@biliredu.com`,
    `DTSTAMP:${z(new Date())}`,
    `DTSTART:${z(bas)}`,
    `DTEND:${z(bit)}`,
    `SUMMARY:${icsKac(`${ad} · ${temiz(toplanti) || 'Veli toplantısı'}`)}`,
    `LOCATION:${icsKac(ad)}`,
    `DESCRIPTION:${icsKac(`${sinif ? `Sınıf: ${sinif}. ` : ''}Randevu ${saatYaziTr(saat)}–${saatYaziTr(Number(saat) + 1)}. Değiştirmek için: ${url || ''}`)}`,
    ...(url ? [`URL:${url}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Veli toplantısı', 'TRIGGER:-PT1H', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  // satır en çok 75 bayt (iCalendar kuralı): uzun satır katlanır
  const katla = (l) => {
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
  };
  return satirlar.map(katla).join('\r\n') + '\r\n';
}


// ----------------------------------------------------------------------------- Aşama 758: bursluluk sonuç sayfası
// Giriş gerektirmez (SMS / e-postadaki /api/mail?burs=<kod>). Ad baş harfle kısaltılır; okul, iletişim, başka aday yok.
// Veriyi burs_sonuc_oku (yalnız service_role) verir; burada yalnız biçim vardır (tests/bursluluk758 sınar).
const sayiYaz = (n) => (n == null || n === '' ? '—' : String(Number(n)).replace('.', ','));
export function bursSonucSayfasi(v) {
  const kurum = temiz(v && v.kurum) || 'Okul';
  const ad = kisaAd(v && v.ad_soyad);
  const oran = v && v.karar_oran != null ? Number(v.karar_oran) : null;
  const sonuc = oran && oran > 0 ? `%${oran} burs` : 'Burs kazanılamadı';
  const ayrinti = oran && oran > 0 ? [temiz(v.kapsam), temiz(v.sure)].filter(Boolean).join(' · ') : '';
  const tarih = v && v.tarih ? uzunTarih(String(v.tarih).slice(0, 10)) : '';
  const govde = `<div class="sayfa"><header class="ust"><div class="logo" aria-hidden="true">${esc(basHarf(kurum))}</div><div><b>${esc(kurum)}</b><small>Bursluluk sınavı sonucu</small></div></header>
<div class="kim"><h1>${esc(ad)}</h1><p>${esc(temiz(v && v.sinav))}${tarih ? ` · ${esc(tarih)}` : ''} · ${esc(String((v && v.duzey) || ''))}. sınıf · Aday no ${esc(temiz(v && v.aday_no))}</p></div>
<section class="kart"><div class="bas"><h2>Sonuç</h2></div><div class="sayilar"><div class="sayi"><b>${esc(sayiYaz(v && v.puan))}</b><small>puan</small></div><div class="sayi"><b>${esc(sayiYaz(v && v.sira_no))}</b><small>sıra${v && v.toplam ? ` / ${esc(String(v.toplam))}` : ''}</small></div><div class="sayi"><b>${oran && oran > 0 ? `%${esc(String(oran))}` : '—'}</b><small>burs</small></div></div>
<p class="not"><b>${esc(sonuc)}</b>${ayrinti ? ` · ${esc(ayrinti)}` : ''}</p><p class="not">Sıra, aynı sınıf düzeyindeki adaylar arasındadır. Kayıt ve burs koşulları için kurumla görüşün; burs için ücretli bir işlem şartı yoktur.</p></section>
<p class="son">Bu bağlantı <b>${esc(bitisYazi(v && v.bitis))}</b> tarihine kadar geçerlidir; lütfen başkasıyla paylaşmayın.</p></div>`;
  return kabuk(`${ad} · ${kurum}`, govde);
}
/** Aşama 758: SMS'te ad, puan ya da burs yazmaz; yalnız kurum adı ve bağlantı */
export function bursSmsMetni(kurum, url) {
  return `${temiz(kurum).slice(0, 40) || 'Okulunuz'}: bursluluk sınavı sonucu hazır. Sonuç: ${url}`;
}
export function bursKod() {
  return b64u(crypto.randomBytes(16)).slice(0, 22);
}
