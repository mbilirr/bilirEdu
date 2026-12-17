// ============================================================================
// Aşama 381: OYUNLAR — sunucu tarafı (api/mail.js kullanır; adı "_" ile başladığı için ayrı işlev sayılmaz)
//   * Bağlantı: oyun kimliği + (kişisel bağlantıda) öğrenci kimliği, gizli anahtarla imzalı (HMAC, 128 bit).
//     Sınıf bağlantısında öğrenci listeden kendi adını seçer. Bağlantıyı iptal etmek = oyunu kapatmak.
//   * Doğru cevap tarayıcıya HİÇBİR ZAMAN soru sorulurken gitmez; cevap sunucuda denetlenir, puan ve süre sunucuda
//     hesaplanır (tarayıcıdan gelen süre / puan yok sayılır). Şıkların sırası her öğrenci için ayrı karıştırılır.
//   * Modlar: "quiz" (çoktan seçmeli, soru başına süre, hız bonuslu), "cark" (kelime çarkı: çevir, harf seç, çöz),
//     "bulmaca" (Aşama 382: kelime sorularından çengel bulmaca; tahmin, harf ipucu, bitir),
//     "hafiza" (Aşama 398: kelime sorularından eşleştirme; ipucu kartı ile kelime kartı, kartlar sunucuda açılır),
//     "savunma" (Aşama 399: süreli çoktan seçmeli; her yanlış / süre dolması bir can götürür, 3 can bitince oyun biter).
// Buradaki oyun kuralları saf işlevdir (tests/oyun.test.ts sınar); veritabanı işleri oyunApi() içindedir.
// ============================================================================
import crypto from 'node:crypto';
import * as dondurma from './_dondurma.js'; // Aşama 576

const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export const SORU_SN = { en_az: 5, en_cok: 120, varsayilan: 20 };
export const QUIZ_SORU = { en_az: 3, en_cok: 30 };
export const CARK_KELIME = { en_az: 1, en_cok: 10 };
export const GUN_SECENEKLERI = [1, 3, 7, 14, 30];

// Aşama 739 (B18-02, WCAG 2.2.1): öğrenciye özel ek süre. Öğretmen süreli oyunda (Soru yarışı, Savunma) öğrenciyi
// ×1,5 ya da ×2 işaretler; oyunun ayar.ekSure alanında { öğrenciId: çarpan } tutulur (SQL gerekmez). Süre ve hız
// bonusu sunucuda o öğrencinin süresiyle hesaplanır. Yeni oyun, aynı sınıfın son süreli oyunundaki işaretleri devralır.
export const EK_SURE_CARPANLARI = [1.5, 2];
export const SURELI_MODLAR = ['quiz', 'savunma'];
export function ekSureCarpani(o, sid) {
  const m = o && o.ayar && o.ayar.ekSure;
  const c = m && typeof m === 'object' ? Number(m[String(sid)]) : 1;
  return EK_SURE_CARPANLARI.includes(c) ? c : 1;
}
/** Öğrencinin soru süresi (sn) */
export const ogrenciSoruSn = (o, sid) => Math.round(o.soru_sn * ekSureCarpani(o, sid));
/** Gelen ek süre listesini temizler: yalnız verilen öğrenciler ve geçerli çarpanlar */
export function ekSureTemizle(girdi, ogrenciIds) {
  const izin = new Set((ogrenciIds || []).map(String));
  const out = {};
  if (!girdi || typeof girdi !== 'object' || Array.isArray(girdi)) return out;
  for (const [k, v] of Object.entries(girdi)) {
    const c = Number(v);
    if (izin.has(String(k)) && EK_SURE_CARPANLARI.includes(c)) out[String(k)] = c;
  }
  return out;
}
export const CARK_HAK = 6;
export const CARK_DILIMLERI = [100, 150, 200, 250, 300, 400, 500, 'IFLAS'];
export const OGRENCI_GECMIS_GUN = 7; // Aşama 385: süresi dolan oyun öğrencinin listesinde bu kadar gün kalır (oynadıysa)
/** Aşama 389: öğrencinin ana sayfasında gösterilen turnuva en çok bu kadar gün öncesinden olabilir */
const TURNUVA_GECMIS_GUN = 45;
// Aşama 396: öğrencinin kendi oyunu
export const SERBEST_MODLAR = ['calisma', 'quiz', 'cark', 'bulmaca', 'hafiza', 'savunma'];
export const SERBEST_SAYI = {
  calisma: { en_az: 3, en_cok: 20, varsayilan: 10 },
  quiz: { en_az: 3, en_cok: 20, varsayilan: 10 },
  cark: { en_az: 1, en_cok: 10, varsayilan: 5 },
  bulmaca: { en_az: 2, en_cok: 12, varsayilan: 8 },
  hafiza: { en_az: 3, en_cok: 8, varsayilan: 6 },
  savunma: { en_az: 3, en_cok: 20, varsayilan: 10 },
};
const SERBEST_GUNLUK = 80;
const SERBEST_SAKLA_GUN = 30;
const SERBEST_SORU_SN = 20;
export const MOD_ADI = { quiz: 'Soru yarışı', cark: 'Kelime çarkı', bulmaca: 'Bulmaca', calisma: 'Çalışma', hafiza: 'Hafıza', savunma: 'Savunma' };
/** Aşama 398: türün soru tipi ve birimi (tek yerden) */
export const MOD_TUR = { quiz: 'coktan', calisma: 'coktan', cark: 'kelime', bulmaca: 'kelime', hafiza: 'kelime', savunma: 'coktan' };
export const modBirim = (mod) => (MOD_TUR[mod] === 'kelime' ? 'kelime' : 'soru');
export const HARFLER = Array.from('ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZ');
// Aşama 739 (B9-04): çark klavyesi Türk alfabesinin 29 harfi; Q, W, X yalnız oyundaki bir kelimede geçiyorsa eklenir
export const YABANCI_HARFLER = ['Q', 'W', 'X'];
const TR_BUYUK = /^[A-ZÇĞİÖŞÜ]{2,15}$/;

// ----------------------------------------------------------------------------- bağlantı imzası
export function linkKey(secretBase) {
  if (!secretBase) throw new Error('oyun bağlantısı anahtarı yok');
  return crypto.createHash('sha256').update(`oyun-link:${secretBase}`).digest();
}
const uuidBayt = (id) => Buffer.from(String(id).replace(/-/g, ''), 'hex');
const bajtUuid = (buf) => {
  const h = Buffer.from(buf).toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};
const imza = (key, o, s) => b64u(crypto.createHmac('sha256', key).update(`${o}.${s}`).digest()).slice(0, 22);

/** oyun kimliği (uuid) + isteğe bağlı öğrenci kimliği → kısa imzalı kod */
export function makeToken(key, oyunId, studentId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(oyunId))) throw new Error('oyun kimliği geçersiz');
  const o = b64u(uuidBayt(oyunId));
  const s = studentId ? b64u(Buffer.from(String(studentId), 'utf8')) : '';
  return s ? `${o}.${s}.${imza(key, o, s)}` : `${o}.${imza(key, o, '')}`;
}
/** Kodu doğrular: { oyunId, studentId|null } ya da null (biçim / imza hatalı) */
export function readToken(key, token) {
  if (typeof token !== 'string' || token.length > 400 || !/^[A-Za-z0-9_-]{22}(\.[A-Za-z0-9_-]{1,300})?\.[A-Za-z0-9_-]{22}$/.test(token)) return null;
  const p = token.split('.');
  const o = p[0];
  const s = p.length === 3 ? p[1] : '';
  const beklenen = Buffer.from(imza(key, o, s));
  const gelen = Buffer.from(p[p.length - 1]);
  if (beklenen.length !== gelen.length || !crypto.timingSafeEqual(beklenen, gelen)) return null;
  let studentId = null;
  if (s) {
    studentId = fromB64u(s).toString('utf8');
    if (!studentId || studentId.length > 120) return null;
  }
  const raw = fromB64u(o);
  if (raw.length !== 16) return null;
  return { oyunId: bajtUuid(raw), studentId };
}

// ----------------------------------------------------------------------------- yardımcılar
const trUpper = (v) => String(v || '').replace(/i/g, 'İ').replace(/ı/g, 'I').toLocaleUpperCase('tr-TR');
/** "Ali Veli Yılmaz" → "Ali Veli Y." (bağlantıya sahip herkese görünen ad) */
export function kisaAd(ad) {
  const p = String(ad || '').trim().split(/\s+/).filter(Boolean);
  if (p.length <= 1) return p[0] || '';
  return `${p.slice(0, -1).join(' ')} ${p[p.length - 1].charAt(0).toLocaleUpperCase('tr-TR')}.`;
}
export function karistir(liste, rnd = Math.random) {
  const a = liste.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ----------------------------------------------------------------------------- QUIZ
/** Soru başına puan: doğruysa 100 + (kalan süreye göre en çok 50) */
export const QUIZ_TABAN = 100;
export const QUIZ_BONUS = 50;
const QUIZ_TOLERANS_MS = 2500; // ağ gecikmesi payı (cevabın geçerli sayılması için)
// Aşama 740 (B3-03): hız bonusu ağ gecikmesini saymasın. Sayaç soru sunucudan çıkınca başlar; sorunun telefona
// ulaşması ve cevabın geri gelmesi (yavaş ağda ~1 sn) öğrencinin süresinden düşülür. Kayda geçen süre (sure_ms)
// de bu payı düşülmüş süredir: 738 anahtar düzeltmesi bonusu sure_ms'den aynı kuralla yeniden hesaplar.
export const QUIZ_GECIKME_PAYI_MS = 1000;

export function quizBaslat(sorular, rnd = Math.random) {
  const sira = karistir(sorular.map((s) => s.id), rnd);
  const sik = {};
  // Aşama 393: görselli soruda şıklar resimdeki sırayla kalır (A-D resimde yazılı olabilir)
  for (const s of sorular) sik[s.id] = s.gorsel_id ? [0, 1, 2, 3] : karistir([0, 1, 2, 3], rnd);
  return { mod: 'quiz', sira, sik, i: 0, servis: null };
}
export function quizBitti(d) {
  return d.i >= d.sira.length;
}
/** Sıradaki soruyu sunar (süre sayacı ilk sunuşta başlar). Döner: { durum, soru } */
export function quizSoru(d, sorular, sureSn, now) {
  if (quizBitti(d)) return { durum: d, soru: null };
  const s = sorular.find((x) => x.id === d.sira[d.i]);
  const yeni = d.servis ? d : { ...d, servis: now };
  const gecen = now - yeni.servis;
  return {
    durum: yeni,
    soru: {
      no: d.i + 1,
      toplam: d.sira.length,
      metin: s.metin,
      gorselId: s.gorsel_id || null,
      siklar: d.sik[s.id].map((k) => s.siklar[k]),
      sureSn,
      kalanMs: Math.max(0, sureSn * 1000 - gecen),
      // Aşama 739 (B7-01): soru daha önce açılmış ve süresi öğrenci sayfada yokken dolmuş
      ...(d.servis && gecen >= sureSn * 1000 ? { yokkenDoldu: true } : {}),
    },
  };
}
/** Cevabı denetler. secim: gösterilen sıradaki şık (0-3) ya da null (süre doldu / boş). */
export function quizCevapla(d, sorular, no, secim, sureSn, now) {
  if (quizBitti(d)) return { hata: 'Oyun bitti.' };
  if (Number(no) !== d.i + 1) return { hata: 'Soru sırası eşleşmedi, sayfayı yenileyin.' };
  const s = sorular.find((x) => x.id === d.sira[d.i]);
  const perm = d.sik[s.id];
  const gecen = d.servis ? now - d.servis : sureSn * 1000;
  const sureMs = sureSn * 1000;
  // soru hiç sunulmadan (süre sayacı başlamadan) gelen cevap geçersizdir: süre sınırı atlatılamaz
  const gecerli = !!d.servis && Number.isInteger(secim) && secim >= 0 && secim <= 3 && gecen <= sureMs + QUIZ_TOLERANS_MS;
  // Aşama 738: öğretmen "herkese doğru say" dediyse (anahtar düzeltme) soru herkese doğru sayılır
  const dogru = s.herkese === true || (gecerli && perm[secim] === s.dogru);
  const net = gecerli ? Math.max(0, gecen - QUIZ_GECIKME_PAYI_MS) : Math.max(0, gecen); // Aşama 740 (B3-03): pay yalnız süresinde gelen cevapta
  const kazanilan = dogru ? QUIZ_TABAN + Math.floor(QUIZ_BONUS * Math.max(0, 1 - Math.min(net, sureMs) / sureMs)) : 0;
  return {
    durum: { ...d, i: d.i + 1, servis: null },
    sonuc: { dogru, dogruSik: perm.indexOf(s.dogru), aciklama: s.aciklama || '', kazanilan },
    // Aşama 738: secilen = sorunun ASIL sırasıyla seçilen şık (-1 boş / süre doldu); anahtar düzeltmede yeniden puanlanır
    kayit: { soruId: s.id, kazanim: s.kazanim_kodu || null, dogru, puan: kazanilan, sureMs: Math.min(Math.round(net), 3600000), secilen: gecerli ? perm[secim] : -1 },
  };
}

// ----------------------------------------------------------------------------- ÇALIŞMA (Aşama 396)
// Öğrencinin kendi başına oynadığı süresiz tur: yanlışta doğru şık ve açıklama gösterilir, yanlış soru turun sonunda
// bir kez daha sorulur. Sonuç (doğru sayısı) yalnız İLK cevaplardan sayılır; tekrar sorusu kayda geçmez.
export function calismaBaslat(sorular, rnd = Math.random) {
  return { ...quizBaslat(sorular, rnd), mod: 'calisma', tekrar: [] };
}
export function calismaSoru(d, sorular, now) {
  if (quizBitti(d)) return { durum: d, soru: null };
  const s = sorular.find((x) => x.id === d.sira[d.i]);
  const yeni = d.servis ? d : { ...d, servis: now };
  return {
    durum: yeni,
    soru: {
      no: d.i + 1,
      toplam: d.sira.length,
      metin: s.metin,
      gorselId: s.gorsel_id || null,
      siklar: d.sik[s.id].map((k) => s.siklar[k]),
      sureSn: 0,
      kalanMs: 0,
      tekrar: d.i >= sorular.length,
    },
  };
}
/** secim: gösterilen sıradaki şık (0-3) ya da null ("Bilmiyorum") */
export function calismaCevapla(d, sorular, no, secim) {
  if (quizBitti(d)) return { hata: 'Oyun bitti.' };
  if (Number(no) !== d.i + 1) return { hata: 'Soru sırası eşleşmedi, sayfayı yenileyin.' };
  if (!d.servis) return { hata: 'Soru henüz açılmadı, sayfayı yenileyin.' };
  if (secim !== null && !(Number.isInteger(secim) && secim >= 0 && secim <= 3)) return { hata: 'Geçersiz şık.' };
  const s = sorular.find((x) => x.id === d.sira[d.i]);
  const perm = d.sik[s.id];
  const dogru = secim !== null && perm[secim] === s.dogru;
  const ilk = d.i < sorular.length;
  const tekrarla = !dogru && ilk && !d.tekrar.includes(s.id);
  return {
    durum: { ...d, i: d.i + 1, servis: null, sira: tekrarla ? [...d.sira, s.id] : d.sira, tekrar: tekrarla ? [...d.tekrar, s.id] : d.tekrar },
    sonuc: { dogru, dogruSik: perm.indexOf(s.dogru), aciklama: s.aciklama || '', kazanilan: 0, tekrarlanacak: tekrarla },
    kayit: ilk ? { soruId: s.id, kazanim: s.kazanim_kodu || null, dogru, puan: 0, sureMs: 0, secilen: secim === null ? -1 : perm[secim] } : null, // Aşama 738: secilen
  };
}

// ----------------------------------------------------------------------------- SAVUNMA (Aşama 399)
// Soru yarışı kuralları (süre, hız bonusu) + can: her yanlış ya da süresi dolan soru kaleye bir düşman ulaştırır,
// bir can gider. Canlar biterse oyun erken biter (kalan sorular sorulmaz, kayda geçmez). Bütün sorular bitince
// kalan her can SAVUNMA_CAN_PUAN kazandırır.
export const SAVUNMA_CAN = 3;
export const SAVUNMA_CAN_PUAN = 50;
export function savunmaBaslat(sorular, rnd = Math.random) {
  return { ...quizBaslat(sorular, rnd), mod: 'savunma', can: SAVUNMA_CAN };
}
export const savunmaBitti = (d) => quizBitti(d) || d.can <= 0;
export function savunmaCevapla(d, sorular, no, secim, sureSn, now) {
  if (savunmaBitti(d)) return { hata: 'Oyun bitti.' };
  const r = quizCevapla(d, sorular, no, secim, sureSn, now);
  if (r.hata) return r;
  const can = r.sonuc.dogru ? d.can : d.can - 1;
  const durum = { ...r.durum, can };
  const bitti = savunmaBitti(durum);
  const bonus = bitti && can > 0 ? can * SAVUNMA_CAN_PUAN : 0;
  return { durum, sonuc: { ...r.sonuc, can, bonus }, kayit: r.kayit, bitti, bonus };
}

// ----------------------------------------------------------------------------- ÇARK
export function carkBaslat(sorular, rnd = Math.random) {
  return { mod: 'cark', sira: karistir(sorular.map((s) => s.id), rnd), i: 0, harfler: [], hata: 0, tur: 0, asama: 'cevir', deger: 0 };
}
export const carkBitti = (d) => d.i >= d.sira.length;
const kelimeOf = (d, sorular) => trUpper(sorular.find((x) => x.id === d.sira[d.i]).cevap);
/** Tahtadaki görünüm: harfi açılmış yerler harf, kapalı yerler null */
export function carkGorunum(d, sorular) {
  if (carkBitti(d)) return null;
  const s = sorular.find((x) => x.id === d.sira[d.i]);
  const k = kelimeOf(d, sorular);
  return {
    no: d.i + 1,
    toplam: d.sira.length,
    ipucu: s.metin,
    acik: Array.from(k).map((h) => (d.harfler.includes(h) ? h : null)),
    denenen: d.harfler,
    hata: d.hata,
    hak: CARK_HAK,
    ekHarfler: YABANCI_HARFLER.filter((h) => sorular.some((x) => trUpper(x.cevap || '').includes(h))),
    tur: d.tur,
    asama: d.asama,
    deger: d.deger,
  };
}
export function carkCevir(d, rnd = Math.random) {
  if (carkBitti(d)) return { hata: 'Oyun bitti.' };
  if (d.asama !== 'cevir') return { hata: 'Önce bir harf seçin.' };
  const dilim = CARK_DILIMLERI[Math.floor(rnd() * CARK_DILIMLERI.length)];
  if (dilim === 'IFLAS') return { durum: { ...d, tur: 0, asama: 'cevir', deger: 0 }, olay: { tur: 'iflas', dilim: 'IFLAS', kaybedilen: d.tur } };
  return { durum: { ...d, asama: 'harf', deger: dilim }, olay: { tur: 'dilim', dilim } };
}
function kelimeBitir(d, sorular, cozuldu, kazanilanEk) {
  const s = sorular.find((x) => x.id === d.sira[d.i]);
  const kazanilan = cozuldu ? d.tur + kazanilanEk : 0;
  return {
    durum: { ...d, i: d.i + 1, harfler: [], hata: 0, tur: 0, asama: 'cevir', deger: 0 },
    olay: { tur: cozuldu ? 'cozuldu' : 'kaybetti', cevap: kelimeOf(d, sorular), kazanilan, aciklama: s.aciklama || '' },
    kayit: { soruId: s.id, kazanim: s.kazanim_kodu || null, dogru: cozuldu, puan: kazanilan, sureMs: 0 },
  };
}
export function carkHarf(d, sorular, harf) {
  if (carkBitti(d)) return { hata: 'Oyun bitti.' };
  if (d.asama !== 'harf') return { hata: 'Önce çarkı çevirin.' };
  const h = trUpper(harf);
  if (!HARFLER.includes(h)) return { hata: 'Geçersiz harf.' };
  if (d.harfler.includes(h)) return { hata: 'Bu harf zaten denendi.' };
  const k = kelimeOf(d, sorular);
  const adet = Array.from(k).filter((x) => x === h).length;
  const yeni = { ...d, harfler: [...d.harfler, h], asama: 'cevir', deger: 0, tur: d.tur + adet * d.deger, hata: d.hata + (adet ? 0 : 1) };
  if (Array.from(k).every((x) => yeni.harfler.includes(x))) return kelimeBitir(yeni, sorular, true, 100);
  if (yeni.hata >= CARK_HAK) return kelimeBitir(yeni, sorular, false, 0);
  return { durum: yeni, olay: { tur: adet ? 'dogru' : 'yanlis', harf: h, adet, kazanilan: adet * d.deger } };
}
export function carkCoz(d, sorular, tahmin) {
  if (carkBitti(d)) return { hata: 'Oyun bitti.' };
  const t = trUpper(String(tahmin || '').replace(/\s+/g, ''));
  if (!TR_BUYUK.test(t)) return { hata: 'Tahmin yalnız harflerden oluşan tek bir kelime olmalı.' };
  const k = kelimeOf(d, sorular);
  if (t === k) {
    const gizli = Array.from(k).filter((x) => !d.harfler.includes(x)).length;
    return kelimeBitir(d, sorular, true, 100 + 50 * gizli);
  }
  const yeni = { ...d, hata: d.hata + 2 };
  if (yeni.hata >= CARK_HAK) return kelimeBitir(yeni, sorular, false, 0);
  return { durum: yeni, olay: { tur: 'yanlis-tahmin' } };
}

// ----------------------------------------------------------------------------- BULMACA (Aşama 382)
// Kelime sorularından çengel bulmaca kurulur. Yerleşim oyun kimliğinden tohumlanır: herkes aynı bulmacayı görür ve
// yerleşim veritabanında saklanmaz (her istekte aynı sonuç). Tarayıcıya yalnız açılmış harfler gider.
export const BULMACA_KELIME = { en_az: 2, en_cok: 12 };
export const BULMACA_PUAN = 100;
export const BULMACA_YANLIS = 25; // her yanlış tahmin kelimenin puanından düşer
export const BULMACA_IPUCU = 20; // her harf ipucu kelimenin puanından düşer
export const BULMACA_TABAN = 20; // bilinen kelime en az bu kadar kazandırır
export const BULMACA_HAK = 3; // bir kelimede 3 yanlış: kelime açılır, puan yok

/** Tohumlu sözde rastgele sayı (mulberry32); aynı tohum her zaman aynı diziyi verir */
export function tohumluRnd(tohum) {
  let h = 1779033703 ^ String(tohum).length;
  for (const c of String(tohum)) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), (h = (h << 13) | (h >>> 19));
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const anahtar = (x, y) => `${x},${y}`;

function yerlestirmeDene(kelimeler) {
  const hucre = new Map(); // "x,y" → { h: harf, yon: Set }
  const yerler = [];
  let kopuk = 0;
  const kutu = () => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const k of hucre.keys()) {
      const [x, y] = k.split(',').map(Number);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1 };
  };
  const bos = (x, y) => !hucre.has(anahtar(x, y));
  const uygunMu = (w, sx, sy, yon) => {
    const dx = yon === 'y' ? 1 : 0, dy = yon === 'y' ? 0 : 1;
    if (!bos(sx - dx, sy - dy) || !bos(sx + dx * w.length, sy + dy * w.length)) return -1;
    let kesisim = 0;
    for (let j = 0; j < w.length; j++) {
      const x = sx + dx * j, y = sy + dy * j;
      const c = hucre.get(anahtar(x, y));
      if (c) {
        if (c.h !== w[j] || c.yon.has(yon)) return -1;
        kesisim++;
      } else if (!bos(x + dy, y + dx) || !bos(x - dy, y - dx)) return -1; // dik komşular boş olmalı
    }
    return kesisim;
  };
  const koy = (k, sx, sy, yon) => {
    const dx = yon === 'y' ? 1 : 0, dy = yon === 'y' ? 0 : 1;
    for (let j = 0; j < k.w.length; j++) {
      const key = anahtar(sx + dx * j, sy + dy * j);
      const c = hucre.get(key) || { h: k.w[j], yon: new Set() };
      c.yon.add(yon);
      hucre.set(key, c);
    }
    yerler.push({ id: k.id, x: sx, y: sy, yon, n: k.w.length });
  };
  kelimeler.forEach((k, i) => {
    if (i === 0) return koy(k, 0, 0, 'y');
    let en = null;
    const b = kutu();
    for (const [key, c] of hucre) {
      const [x, y] = key.split(',').map(Number);
      for (let j = 0; j < k.w.length; j++) {
        if (k.w[j] !== c.h) continue;
        for (const yon of ['y', 'd']) {
          if (c.yon.has(yon)) continue;
          const sx = yon === 'y' ? x - j : x, sy = yon === 'y' ? y : y - j;
          const kes = uygunMu(k.w, sx, sy, yon);
          if (kes < 1) continue;
          const ex = yon === 'y' ? sx + k.w.length - 1 : sx, ey = yon === 'y' ? sy : sy + k.w.length - 1;
          const alan = (Math.max(b.x1, ex) - Math.min(b.x0, sx) + 1) * (Math.max(b.y1, ey) - Math.min(b.y0, sy) + 1);
          // kare yakın, küçük, çok kesişimli yerleşim tercih edilir
          const gen = Math.max(b.x1, ex) - Math.min(b.x0, sx) + 1, yuk = Math.max(b.y1, ey) - Math.min(b.y0, sy) + 1;
          const puan = kes * 40 - alan - Math.abs(gen - yuk) * 3;
          if (!en || puan > en.puan) en = { sx, sy, yon, puan };
        }
      }
    }
    if (en) return koy(k, en.sx, en.sy, en.yon);
    // kesişemeyen kelime bulmacanın altına ayrı satıra konur (bulmaca yine çözülebilir)
    kopuk++;
    koy(k, b.x0, b.y1 + 2, 'y');
  });
  const b = kutu();
  return { yerler, kopuk, alan: (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1), b };
}

/**
 * Bulmaca yerleşimi: { gen, yuk, kelimeler: [{ id, no, yon: 'y'|'d', x, y, n }] } (sıra: soldan sağa, sonra yukarıdan aşağı)
 * sorular: oyunun soru kopyası (kelime türü); tohum: oyun kimliği
 */
export function bulmacaKur(sorular, tohum) {
  const rnd = tohumluRnd(tohum);
  const temel = sorular.map((s) => ({ id: s.id, w: Array.from(trUpper(s.cevap)) }));
  let en = null;
  for (let deneme = 0; deneme < 40; deneme++) {
    const sira = deneme === 0 ? temel.slice().sort((a, b) => b.w.length - a.w.length) : karistir(temel, rnd);
    const r = yerlestirmeDene(sira);
    const puan = r.kopuk * 10000 + r.alan;
    if (!en || puan < en.puan) en = { ...r, puan };
  }
  const { b } = en;
  const yerler = en.yerler.map((k) => ({ ...k, x: k.x - b.x0, y: k.y - b.y0 }));
  // numara: başlangıç hücresi soldan sağa / yukarıdan aşağı okuma sırasında; aynı hücreden iki kelime aynı numarayı alır
  const baslar = [...new Set(yerler.map((k) => anahtar(k.x, k.y)))]
    .map((k) => k.split(',').map(Number))
    .sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  const no = new Map(baslar.map(([x, y], i) => [anahtar(x, y), i + 1]));
  const kelimeler = yerler
    .map((k) => ({ ...k, no: no.get(anahtar(k.x, k.y)) }))
    .sort((p, q) => (p.yon === q.yon ? p.no - q.no : p.yon === 'y' ? -1 : 1));
  return { gen: b.x1 - b.x0 + 1, yuk: b.y1 - b.y0 + 1, kelimeler };
}

export function bulmacaBaslat() {
  return { mod: 'bulmaca', sonuc: {}, yanlis: {}, ipucu: {} };
}
export const bulmacaBitti = (d, sorular) => sorular.every((s) => d.sonuc[s.id] !== undefined);

/** Açık harfler: çözülen ya da kaçan kelimelerin bütün harfleri + alınan ipuçları (kesişen kelimeye de geçer) */
function acikHucreler(d, duzen, sorular) {
  const acik = new Map();
  for (const k of duzen.kelimeler) {
    const w = Array.from(trUpper(sorular.find((s) => s.id === k.id).cevap));
    const hepsi = d.sonuc[k.id] !== undefined;
    const ip = d.ipucu[k.id] || [];
    w.forEach((h, j) => {
      if (hepsi || ip.includes(j)) acik.set(anahtar(k.yon === 'y' ? k.x + j : k.x, k.yon === 'y' ? k.y : k.y + j), h);
    });
  }
  return acik;
}
const kelimeHarfleri = (k, acik) => Array.from({ length: k.n }, (_, j) => acik.get(anahtar(k.yon === 'y' ? k.x + j : k.x, k.yon === 'y' ? k.y : k.y + j)) || null);
const kelimePuani = (d, id) => Math.max(BULMACA_TABAN, BULMACA_PUAN - (d.yanlis[id] || 0) * BULMACA_YANLIS - (d.ipucu[id] || []).length * BULMACA_IPUCU);

/** Tahta görünümü: ölçü + her kelimenin ipucu, durumu, açık harfleri (cevap yok) */
export function bulmacaGorunum(d, sorular, duzen) {
  const acik = acikHucreler(d, duzen, sorular);
  return {
    gen: duzen.gen,
    yuk: duzen.yuk,
    hak: BULMACA_HAK,
    kelimeler: duzen.kelimeler.map((k, i) => ({
      k: i,
      no: k.no,
      yon: k.yon,
      x: k.x,
      y: k.y,
      n: k.n,
      ipucu: sorular.find((s) => s.id === k.id).metin,
      durum: d.sonuc[k.id] === true ? 'bildi' : d.sonuc[k.id] === false ? 'kacti' : 'acik',
      yanlis: d.yanlis[k.id] || 0,
      deger: kelimePuani(d, k.id),
      harfler: kelimeHarfleri(k, acik),
    })),
  };
}

const kayitYap = (s, dogru, puan) => ({ soruId: s.id, kazanim: s.kazanim_kodu || null, dogru, puan, sureMs: 0 });

/** Kelime tahmini. Döner: { durum, olay, kayit? } ya da { hata } */
export function bulmacaTahmin(d, sorular, duzen, k, tahmin) {
  const yer = duzen.kelimeler[Number(k)];
  if (!yer) return { hata: 'Kelime bulunamadı.' };
  if (d.sonuc[yer.id] !== undefined) return { hata: 'Bu kelime zaten açıldı.' };
  const s = sorular.find((x) => x.id === yer.id);
  const t = trUpper(String(tahmin || '').replace(/\s+/g, ''));
  if (!TR_BUYUK.test(t)) return { hata: 'Tahmin yalnız harflerden oluşan tek bir kelime olmalı.' };
  if (Array.from(t).length !== yer.n) return { hata: `Bu kelime ${yer.n} harfli.` };
  if (t === trUpper(s.cevap)) {
    const puan = kelimePuani(d, yer.id);
    return { durum: { ...d, sonuc: { ...d.sonuc, [yer.id]: true } }, olay: { tur: 'dogru', kazanilan: puan, aciklama: s.aciklama || '' }, kayit: kayitYap(s, true, puan) };
  }
  const yanlis = (d.yanlis[yer.id] || 0) + 1;
  const yeni = { ...d, yanlis: { ...d.yanlis, [yer.id]: yanlis } };
  if (yanlis >= BULMACA_HAK) {
    return { durum: { ...yeni, sonuc: { ...d.sonuc, [yer.id]: false } }, olay: { tur: 'kacti', cevap: trUpper(s.cevap), aciklama: s.aciklama || '' }, kayit: kayitYap(s, false, 0) };
  }
  return { durum: yeni, olay: { tur: 'yanlis', kalanHak: BULMACA_HAK - yanlis } };
}

/** Harf ipucu: kelimenin kapalı bir harfini açar (son kapalı harf verilmez) */
export function bulmacaIpucu(d, sorular, duzen, k, rnd = Math.random) {
  const yer = duzen.kelimeler[Number(k)];
  if (!yer) return { hata: 'Kelime bulunamadı.' };
  if (d.sonuc[yer.id] !== undefined) return { hata: 'Bu kelime zaten açıldı.' };
  const kapali = kelimeHarfleri(yer, acikHucreler(d, duzen, sorular))
    .map((h, j) => (h ? -1 : j))
    .filter((j) => j >= 0);
  if (kapali.length <= 1) return { hata: 'Son harfi sen bul!' };
  const j = kapali[Math.floor(rnd() * kapali.length)];
  return { durum: { ...d, ipucu: { ...d.ipucu, [yer.id]: [...(d.ipucu[yer.id] || []), j] } }, olay: { tur: 'ipucu' } };
}

/** Oyunu bitir: açılmamış kelimeler bilinmemiş sayılır */
export function bulmacaBitir(d, sorular) {
  const kalan = sorular.filter((s) => d.sonuc[s.id] === undefined);
  const sonuc = { ...d.sonuc };
  for (const s of kalan) sonuc[s.id] = false;
  return { durum: { ...d, sonuc }, kayitlar: kalan.map((s) => kayitYap(s, false, 0)) };
}

// ----------------------------------------------------------------------------- HAFIZA (Aşama 398)
// Her kelime sorusu iki kart olur: ipucu kartı (soru metni) ve kelime kartı (cevap). Kartlar kapalı gelir; bir kartın
// yazısı yalnız öğrenci onu açınca sunucudan gelir. İkinci kart açılınca eşleşme sunucuda denetlenir.
// Puan: eşleşen her çift 100; o çiftin kartlarıyla yapılan her yanlış eşleştirme 20 düşer (en az 20). Bir çiftte en çok
// bir yanlış yapıldıysa o kelime "bilindi" sayılır (konu istatistiği için).
export const HAFIZA_CIFT = { en_az: 3, en_cok: 8 };
export const HAFIZA_PUAN = 100;
export const HAFIZA_YANLIS = 20;
export const HAFIZA_TABAN = 20;

export function hafizaBaslat(sorular, rnd = Math.random) {
  const kartlar = karistir(
    sorular.flatMap((s) => [`${s.id}|i`, `${s.id}|k`]),
    rnd
  );
  return { mod: 'hafiza', kartlar, eslesen: [], secili: null, yanlis: {}, hamle: 0 };
}
export const hafizaBitti = (d, sorular) => d.eslesen.length >= sorular.length;
const hafizaKart = (d, sorular, k) => {
  const [sid, y] = d.kartlar[k].split('|');
  const s = sorular.find((x) => String(x.id) === sid);
  return { k, tur: y === 'k' ? 'kelime' : 'ipucu', metin: y === 'k' ? trUpper(s.cevap) : s.metin };
};
const hafizaSid = (d, k) => d.kartlar[k].split('|')[0];
/** Tahta: eşleşen kartlar ve seçili (açık) kart yazılı, diğerleri kapalı */
export function hafizaGorunum(d, sorular) {
  const eslesen = new Set(d.eslesen);
  return {
    kartlar: d.kartlar.map((_, k) => {
      if (eslesen.has(hafizaSid(d, k))) return { ...hafizaKart(d, sorular, k), durum: 'eslesti' };
      if (d.secili === k) return { ...hafizaKart(d, sorular, k), durum: 'acik' };
      return { k, durum: 'kapali' };
    }),
    cift: sorular.length,
    eslesen: d.eslesen.length,
    hamle: d.hamle,
  };
}
/** Kart aç: ilk kart açık kalır; ikinci kartta eşleşme denetlenir */
export function hafizaAc(d, sorular, k) {
  const n = Number(k);
  if (!Number.isInteger(n) || n < 0 || n >= d.kartlar.length) return { hata: 'Kart bulunamadı.' };
  if (d.eslesen.includes(hafizaSid(d, n))) return { hata: 'Bu kart zaten eşleşti.' };
  if (d.secili === n) return { hata: 'Bu kart zaten açık.' };
  if (d.secili === null || d.secili === undefined) {
    return { durum: { ...d, secili: n }, olay: { tur: 'ilk', kart: hafizaKart(d, sorular, n) } };
  }
  const a = d.secili;
  const ka = hafizaKart(d, sorular, a);
  const kb = hafizaKart(d, sorular, n);
  const sa = hafizaSid(d, a);
  const sb = hafizaSid(d, n);
  const hamle = d.hamle + 1;
  if (sa === sb) {
    const hata = d.yanlis[sa] || 0;
    const puan = Math.max(HAFIZA_TABAN, HAFIZA_PUAN - hata * HAFIZA_YANLIS);
    const s = sorular.find((x) => String(x.id) === sa);
    return {
      durum: { ...d, secili: null, hamle, eslesen: [...d.eslesen, sa] },
      olay: { tur: 'eslesti', kartlar: [ka, kb], kazanilan: puan },
      kayit: kayitYap(s, hata <= 1, puan),
    };
  }
  const yanlis = { ...d.yanlis, [sa]: (d.yanlis[sa] || 0) + 1, [sb]: (d.yanlis[sb] || 0) + 1 };
  return { durum: { ...d, secili: null, hamle, yanlis }, olay: { tur: 'yanlis', kartlar: [ka, kb] } };
}
/** Oyunu bitir: eşleşmemiş çiftler bilinmemiş sayılır */
export function hafizaBitir(d, sorular) {
  const eslesen = new Set(d.eslesen);
  const kalan = sorular.filter((s) => !eslesen.has(String(s.id)));
  return { durum: { ...d, secili: null, eslesen: [...d.eslesen, ...kalan.map((s) => String(s.id))] }, kayitlar: kalan.map((s) => kayitYap(s, false, 0)) };
}

/** Öğretmenin hazırlayabildiği türler ve soru sınırları */
export const OGRETMEN_LIM = { quiz: QUIZ_SORU, cark: CARK_KELIME, bulmaca: BULMACA_KELIME, hafiza: HAFIZA_CIFT, savunma: QUIZ_SORU };

// ----------------------------------------------------------------------------- veritabanı işleri
const durumYazi = {
  kapali: 'Bu oyun öğretmen tarafından kapatıldı.',
  doldu: 'Bu oyun bağlantısının süresi dolmuş.',
  gecersiz: 'Oyun bağlantısı geçersiz. Bağlantıyı eksiksiz açtığınızdan emin olun.',
};

// ----------------------------------------------------------------------------- SINIF BAĞLANTISI CİHAZ KİLİDİ (Aşama 736)
/**
 * Sınıf bağlantısında (QR) öğrenci listeden adını seçer; bağlantı kimseye ait değildir. B8-01/B8-02: başkasının adına
 * oynama ve başkasının sonucunu görme kapanır. Oyunu başlatan cihazın rastgele anahtarının izi (SHA-256) deneme
 * durumuna yazılır; o adla devam etmek ve sonucu görmek yalnız aynı cihazda olur. Kişisel ve serbest bağlantılar
 * imzalı olduğundan kilit yalnız sınıf bağlantısında uygulanır.
 */
export const CIHAZ_YAZI = {
  eksik: 'Sayfa eski kaldı. Sayfayı yenileyip tekrar dene.',
  bitirdi: 'Bu ad oyunu bitirdi. Kendi adını seçtiğinden emin ol.',
  baskaCihaz: 'Bu adla başka bir cihazda oyun başlamış. Kendi adını seçtiğinden emin ol; cihaz değiştirdiysen öğretmenin sonucunu sıfırlayabilir.',
};
export function cihazIzi(anahtar) {
  const a = String(anahtar || '');
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(a)) return null;
  return crypto.createHash('sha256').update(`oyun-cihaz:${a}`).digest('base64url').slice(0, 32);
}

/** Aşama 740 (B5-04): bir sınıftan okunan en çok öğrenci (1.000'lik sayfalarla) */
export const SINIF_OGRENCI_SAYFA = 1000;
export const SINIF_OGRENCI_SINIR = 5000;
export const SINIF_SINIR_UYARI = `Bu sınıfta ${SINIF_OGRENCI_SINIR.toLocaleString('tr-TR')}'den fazla öğrenci kaydı var; oyun yalnız ilk ${SINIF_OGRENCI_SINIR.toLocaleString('tr-TR')} öğrenciye kuruldu. Sınıf listesini kontrol edin.`;

// ----------------------------------------------------------------------------- HIZ SINIRI (Aşama 386)
/**
 * Herkese açık oyun isteği için dakikalık sayaç (sunucu örneğinin belleğinde). Bir döngüye giren ya da kötü niyetli
 * istemcinin Vercel / Supabase kotasını tüketmesini önler; gerçek oyunda (öğrenci saniyede en çok bir iki tıklar)
 * sınıra yaklaşılmaz. Sayaç örnek başınadır: Vercel yeni örnek açarsa sayaç sıfırdan başlar (kaba bir fren, kilit değil).
 * Aşama 740 (B3-02): okulda bütün sınıflar TEK IP adresinden çıkar; adres sınırı (dakikada 6.000) 300 öğrencili
 * eşzamanlı çarkta dolup gerçek öğrencileri durdurabiliyordu. Artık imzası doğru bağlantıda sayaç BAĞLANTI ve
 * ÖĞRENCİ başınadır (adres sayılmaz); adres sınırı yalnız imzası geçersiz isteklerde (veritabanına gitmeden reddedilir).
 */
export const OYUN_HIZ = {
  pencereMs: 60_000,
  ogrenci: 150, // bir öğrenci + bir oyun: dakikada en çok (çarkta harf, bulmacada ipucu dahil)
  baglanti: 6000, // bir bağlantı (sınıf bağlantısında bütün sınıf; kişisel bağlantıda tek öğrenci)
  gecersiz: 300, // imzası geçersiz istek: bir IP adresinden dakikada en çok
};
export function hizSayaci(pencereMs = OYUN_HIZ.pencereMs, enCokAnahtar = 20_000) {
  const m = new Map();
  return function say(anahtar, sinir, now = Date.now()) {
    let k = m.get(anahtar);
    if (!k || now - k.bas >= pencereMs) {
      if (m.size >= enCokAnahtar) for (const [a, v] of m) if (now - v.bas >= pencereMs) m.delete(a);
      if (m.size >= enCokAnahtar) m.delete(m.keys().next().value); // en eski anahtar
      k = { bas: now, n: 0 };
      m.set(anahtar, k);
    }
    k.n += 1;
    return k.n <= sinir;
  };
}

export function oyunApi(deps) {
  const { rest, env, HttpError, inList, appUrl, clean } = deps;
  const key = () => {
    const e = env();
    const base = e.secretKey || e.service;
    if (!base) throw new HttpError(503, 'Sunucu ayarları eksik (SUPABASE_SERVICE_ROLE_KEY).');
    return linkKey(base);
  };
  const sv = { token: 'service' };

  async function oyunYukle(oyunId) {
    const r = await rest(`oyun_oyunlari?select=*&id=eq.${encodeURIComponent(oyunId)}`, sv);
    return r && r[0] ? r[0] : null;
  }
  const oyunDurumu = (o) => (o.kapali_at ? 'kapali' : Date.parse(o.bitis) <= Date.now() ? 'doldu' : 'acik');
  // Aşama 740 (B5-04): sınıf öğrencileri eskiden 400 satırla SESSİZCE kesiliyordu (401. öğrenci bağlantı / bildirim
  // almıyordu). Artık 1.000'lik sayfalarla okunur; SINIF_OGRENCI_SINIR'a ulaşılırsa liste.kesildi = true olur ve
  // oyun hazırlayan öğretmene uyarı döner.
  async function sinifOgrencileri(classId, alanlar, yetki) {
    const out = [];
    for (let from = 0; from < SINIF_OGRENCI_SINIR; from += SINIF_OGRENCI_SAYFA) {
      const r = (await rest(`students?select=${alanlar}&class_id=eq.${encodeURIComponent(String(classId))}&order=id&limit=${SINIF_OGRENCI_SAYFA}&offset=${from}`, yetki)) || [];
      out.push(...r);
      if (r.length < SINIF_OGRENCI_SAYFA) return out;
    }
    out.kesildi = true;
    return out;
  }
  const kapsamOgrenciler = (o) => sinifOgrencileri(o.class_id, 'id,name,class_id,class_name,status', sv);

  /** Bağlantıdan oyun + öğrenci çözülür; her halükârda sunucu denetler */
  async function baglam(body, { ogrenciGerek }) {
    const t = readToken(key(), body.token);
    if (!t) throw new HttpError(400, durumYazi.gecersiz);
    const o = await oyunYukle(t.oyunId);
    if (!o) throw new HttpError(404, durumYazi.gecersiz);
    const durum = oyunDurumu(o);
    if (durum !== 'acik') throw new HttpError(410, durumYazi[durum], { code: durum });
    // Oyunlar bölümü kurumda kapatılınca bütün açık bağlantılar çalışmaz (kayıtlar silinmez)
    const kr = await rest(`kurumlar?select=modules&id=eq.${encodeURIComponent(String(o.kurum_id))}`, sv);
    if (!kr || !kr[0] || !kr[0].modules || kr[0].modules.oyun !== true) throw new HttpError(403, 'Oyunlar bu kurumda şu an kapalı.', { code: 'kapali' });
    // Aşama 576: dondurulmuş kurumun girişsiz oyun bağlantısı çalışmaz (veli/karne bağlantısıyla aynı kural)
    if (await dondurma.kurumDondurulmus((p) => rest(p, sv), o.kurum_id)) throw new HttpError(410, dondurma.DONDURMA_SAYFA_YAZI, { code: 'donduruldu' });
    let ogrenci = null;
    if (ogrenciGerek) {
      const sid = t.studentId || clean(body.studentId || '').slice(0, 120);
      if (!sid) throw new HttpError(400, 'Önce adınızı seçin.');
      if (o.kapsam === 'kisisel' && t.studentId !== sid) throw new HttpError(403, durumYazi.gecersiz);
      // Aşama 396: serbest oyun yalnız sahibinin kendi bağlantısıyla oynanır
      if (o.kapsam === 'serbest' && (t.studentId !== sid || String(o.student_id) !== sid)) throw new HttpError(403, durumYazi.gecersiz);
      const r = await rest(`students?select=id,name,class_id,class_name,status&id=eq.${encodeURIComponent(sid)}`, sv);
      const s = r && r[0];
      // sınıf kuruma açılmış (genel yöneticinin) sınıfı olabilir: kurum eşleşmesi aranmaz, sınıf eşleşmesi aranır
      if (!s || String(s.class_id) !== String(o.class_id) || (s.status && s.status !== 'active')) {
        throw new HttpError(403, 'Bu oyun bu öğrenci için açık değil.');
      }
      ogrenci = s;
    }
    return { t, o, ogrenci };
  }

  async function denemeYukle(o, ogrenci, olustur, cihaz = null) {
    const q = `oyun_denemeleri?select=*&oyun_id=eq.${o.id}&student_id=eq.${encodeURIComponent(String(ogrenci.id))}`;
    let r = await rest(q, sv);
    if (r && r[0]) return r[0];
    if (!olustur) return null;
    const durum =
      o.mod === 'cark' ? carkBaslat(o.sorular) : o.mod === 'bulmaca' ? bulmacaBaslat() : o.mod === 'calisma' ? calismaBaslat(o.sorular) : o.mod === 'hafiza' ? hafizaBaslat(o.sorular) : o.mod === 'savunma' ? savunmaBaslat(o.sorular) : quizBaslat(o.sorular);
    await rest('oyun_denemeleri?on_conflict=oyun_id,student_id', {
      ...sv,
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: {
        oyun_id: o.id,
        kurum_id: o.kurum_id,
        student_id: String(ogrenci.id),
        ogrenci_ad: clean(ogrenci.name || '').slice(0, 120),
        toplam: o.sorular.length,
        durum_json: cihaz ? { ...durum, cihaz } : durum, // Aşama 736: sınıf bağlantısında başlatan cihazın izi
      },
    });
    r = await rest(q, sv);
    if (!r || !r[0]) throw new HttpError(500, 'Oyun başlatılamadı. Biraz sonra tekrar deneyin.');
    return r[0];
  }

  // Aşama 735: deneme okumalarında 'sorulan' sütunu (sql/735). Sütun yoksa (SQL kurulmadı) bir kez anlaşılır, eski okumaya düşülür.
  let sorulanYok = false;
  async function denemeOku(yol) {
    if (!sorulanYok) {
      try {
        return await rest(yol(',sorulan'), sv);
      } catch (err) {
        if (!(err && (err.code === '42703' || /sorulan/.test(String(err.message))))) throw err;
        sorulanYok = true;
      }
    }
    return rest(yol(''), sv);
  }

  // Aşama 736: oyun kuralları durumu yeniden kurar; cihaz izi her yazımda korunur
  const cihazKoru = (dn, durum) => (dn.durum_json && dn.durum_json.cihaz && durum && !durum.cihaz ? { ...durum, cihaz: dn.durum_json.cihaz } : durum);
  async function denemeYaz(dn, durum, puan, dogru, bitti) {
    durum = cihazKoru(dn, durum);
    const rows = await rest(`oyun_denemeleri?id=eq.${dn.id}&v=eq.${dn.v}`, {
      ...sv,
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        durum_json: durum,
        puan,
        dogru,
        v: dn.v + 1,
        durum: bitti ? 'bitti' : 'suruyor',
        bitis_at: bitti ? new Date().toISOString() : null,
      },
    });
    if (!rows || !rows.length) throw new HttpError(409, 'Bir önceki işlem sürüyor. Birkaç saniye sonra tekrar deneyin.');
    return rows[0];
  }
  async function cevapYaz(o, dn, kayit) {
    await rest('oyun_cevaplari?on_conflict=deneme_id,soru_id', {
      ...sv,
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: {
        deneme_id: dn.id,
        oyun_id: o.id,
        kurum_id: o.kurum_id,
        student_id: dn.student_id,
        soru_id: kayit.soruId,
        kazanim_kodu: kayit.kazanim,
        dogru: kayit.dogru,
        puan: kayit.puan,
        sure_ms: kayit.sureMs,
      },
    });
  }

  // Aşama 735: hamle tek işlemde (B3-01). Deneme sürümü (v) denetimi + cevap satırları + puan aynı veritabanı
  // işleminde yazılır (sql/735 oyun_hamle_yaz); deneme satırındaki dogru/sorulan cevap satırlarından sayılır.
  // Aynı soruya iki istek gelince yalnız biri yazılır, öteki 409 alır; puan ile kazanım raporu çelişmez.
  // 735 SQL'i kurulu değilse eski yola düşülür ama sıra değişir: ÖNCE kilit (deneme), SONRA cevap.
  let hamleIslevYok = false;
  const islevYok = (err) => !!err && (err.code === 'PGRST202' || err.code === '42883' || err.status === 404);
  async function hamleYaz(o, dn, durum, puan, kayitlar, bitti) {
    durum = cihazKoru(dn, durum);
    if (!hamleIslevYok) {
      try {
        const row = await rest('rpc/oyun_hamle_yaz', {
          ...sv,
          method: 'POST',
          body: {
            p_deneme: dn.id,
            p_v: dn.v,
            p_durum: durum,
            p_puan: puan,
            p_bitti: !!bitti,
            // Aşama 738: secilen yalnız çoktan seçmelide gider (738 SQL'i yoksa işlev bu alanı yok sayar)
            p_cevaplar: kayitlar.map((k) => ({ soruId: k.soruId || null, kazanim: k.kazanim || null, dogru: !!k.dogru, puan: Number(k.puan) || 0, sureMs: Number(k.sureMs) || 0, ...(Number.isInteger(k.secilen) ? { secilen: k.secilen } : {}) })),
          },
        });
        if (!row || typeof row !== 'object' || !row.id) throw new HttpError(409, 'Bir önceki işlem sürüyor. Birkaç saniye sonra tekrar deneyin.');
        return row;
      } catch (err) {
        if (!islevYok(err)) throw err;
        hamleIslevYok = true;
      }
    }
    const dogru = dn.dogru + kayitlar.filter((k) => k.dogru).length;
    const yeni = await denemeYaz(dn, durum, puan, dogru, bitti);
    for (const k of kayitlar) await cevapYaz(o, yeni, k);
    return yeni;
  }

  // Aşama 739: öğrenci biliniyorsa süre onun ek süresiyle yazılır
  const ozet = (o, sid = null) => ({
    ad: o.ad,
    mod: o.mod,
    kapsam: o.kapsam,
    sinif: o.class_ad || '',
    sureSn: sid ? ogrenciSoruSn(o, sid) : o.soru_sn,
    soruSayisi: o.sorular.length,
    bitis: o.bitis,
    ...(o.mod === 'savunma' ? { can: SAVUNMA_CAN } : {}), // Aşama 740 (B2-02): oyun öncesi açıklama kuraldan
  });
  // Aşama 735: sorulan = öğrenciye sorulan soru (savunmada canlar bitince kalan sorular sorulmaz). 735 SQL'i yoksa alan gelmez.
  const sonucOzeti = (dn) => ({ puan: dn.puan, dogru: dn.dogru, toplam: dn.toplam, sorulan: Number.isInteger(dn.sorulan) ? dn.sorulan : null, bitti: dn.durum === 'bitti' });

  /** Oyunun şu anki ekranı (soru ya da çark tahtası) */
  function gorunum(o, dn, now) {
    const d = dn.durum_json;
    if (dn.durum === 'bitti') return { tur: 'bitti', sonuc: sonucOzeti(dn) };
    if (o.mod === 'quiz') {
      const r = quizSoru(d, o.sorular, ogrenciSoruSn(o, dn.student_id), now); // Aşama 739: öğrencinin ek süresiyle
      return { tur: 'quiz', soru: r.soru, puan: dn.puan, yeniDurum: r.durum };
    }
    if (o.mod === 'savunma') {
      const r = quizSoru(d, o.sorular, ogrenciSoruSn(o, dn.student_id), now);
      return { tur: 'savunma', soru: r.soru, puan: dn.puan, can: d.can, canEnCok: SAVUNMA_CAN, yeniDurum: r.durum };
    }
    if (o.mod === 'calisma') {
      const r = calismaSoru(d, o.sorular, now);
      return { tur: 'calisma', soru: r.soru, puan: dn.puan, dogru: dn.dogru, yeniDurum: r.durum };
    }
    if (o.mod === 'bulmaca') return { tur: 'bulmaca', bulmaca: bulmacaGorunum(d, o.sorular, bulmacaKur(o.sorular, o.id)), puan: dn.puan };
    if (o.mod === 'hafiza') return { tur: 'hafiza', hafiza: hafizaGorunum(d, o.sorular), puan: dn.puan };
    return { tur: 'cark', tahta: carkGorunum(d, o.sorular), puan: dn.puan };
  }

  /** Aşama 393: soru görseli (data:image/jpeg) — oyunun kurumuyla eşleşmezse verilmez */
  async function gorselOku(kurumId, id) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
    const r = await rest(`oyun_gorselleri?select=veri&id=eq.${id}&kurum_id=eq.${encodeURIComponent(String(kurumId))}`, sv);
    return (r && r[0] && r[0].veri) || null;
  }

  const hiz = hizSayaci();
  /** Aşama 386: oyun isteği hız sınırı; aşılırsa 429. Aşama 740 (B3-02): bağlantı + öğrenci başına (okul IP'si sayılmaz) */
  function hizDenetle(body, ip) {
    const asil = () => {
      throw new HttpError(429, 'Çok hızlı istek gönderildi. Birkaç saniye bekleyip tekrar dene.', { code: 'hiz' });
    };
    const t = readToken(key(), body.token);
    if (!t) {
      // geçersiz bağlantı zaten veritabanına gitmeden reddedilir; yalnız döngüyü frenlemek için adres başına sayılır
      if (!hiz('g:' + String(ip || '-').slice(0, 64), OYUN_HIZ.gecersiz)) asil();
      return;
    }
    const bag = `${t.oyunId}|${t.studentId || ''}`;
    const ogrenci = `${bag}|${t.studentId || String(body.studentId || '').slice(0, 64)}`;
    if (!hiz('l:' + bag, OYUN_HIZ.baglanti) || !hiz('o:' + ogrenci, OYUN_HIZ.ogrenci)) asil();
  }

  async function play(body, ip) {
    hizDenetle(body, ip);
    const op = String(body.op || '');
    const now = Date.now();
    if (op === 'bilgi') {
      const { t, o } = await baglam(body, { ogrenciGerek: false });
      const out = { ok: true, oyun: ozet(o, t.studentId || null), kisisel: !!t.studentId };
      if (t.studentId) {
        const r = await rest(`students?select=id,name,class_id&id=eq.${encodeURIComponent(t.studentId)}`, sv);
        if (!r || !r[0] || String(r[0].class_id) !== String(o.class_id)) throw new HttpError(403, durumYazi.gecersiz);
        out.ogrenci = { id: String(r[0].id), ad: kisaAd(r[0].name) };
      } else {
        // Aşama 736 (B8-03): listede kimin oynadığı gösterilmez (bağlantı sınıf dışına düşerse yalnız kısaltılmış adlar)
        const ogr = (await kapsamOgrenciler(o)).filter((s) => !s.status || s.status === 'active');
        out.ogrenciler = ogr.map((s) => ({ id: String(s.id), ad: kisaAd(s.name) })).sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
      }
      return out;
    }

    const { t, o: o0, ogrenci } = await baglam(body, { ogrenciGerek: true });
    let o = o0;
    // Aşama 736: sınıf bağlantısında cihaz kilidi (B8-01, B8-02)
    const sinifBag = !t.studentId;
    const iz = sinifBag ? cihazIzi(body.cihaz) : null;
    if (sinifBag && !iz) throw new HttpError(400, CIHAZ_YAZI.eksik, { code: 'cihaz' });
    let dn = await denemeYukle(o, ogrenci, op === 'basla', iz);
    if (!dn) throw new HttpError(404, 'Önce oyunu başlatın.');
    if (sinifBag && dn.durum_json.cihaz !== iz) {
      // 736 öncesi başlamış, süren deneme: ilk gelen cihaz sahiplenir. Bitmiş denemenin sonucu kimseye açılmaz.
      if (dn.durum !== 'bitti' && !dn.durum_json.cihaz) dn = await denemeYaz(dn, { ...dn.durum_json, cihaz: iz }, dn.puan, dn.dogru, false);
      else if (dn.durum === 'bitti') throw new HttpError(409, CIHAZ_YAZI.bitirdi, { code: 'bitirdi' });
      else throw new HttpError(409, CIHAZ_YAZI.baskaCihaz, { code: 'baska-cihaz' });
    }
    const d = dn.durum_json;

    if (op === 'basla' || op === 'durum') {
      const g = gorunum(o, dn, now);
      if (g.yeniDurum && g.yeniDurum !== d) dn = await denemeYaz(dn, g.yeniDurum, dn.puan, dn.dogru, false);
      const { yeniDurum, ...gorunur } = g;
      // Aşama 393: görselli soruda resim yalnız soru ekrana gelirken, sunucudan eklenir
      if (gorunur.soru) {
        const { gorselId, ...soru } = gorunur.soru;
        gorunur.soru = soru;
        if (gorselId) soru.gorsel = await gorselOku(o.kurum_id, gorselId);
      }
      return { ok: true, oyun: ozet(o, ogrenci.id), ogrenci: { id: String(ogrenci.id), ad: kisaAd(ogrenci.name) }, ...gorunur };
    }
    if (dn.durum === 'bitti') throw new HttpError(409, 'Bu oyun zaten tamamlandı.');

    // Aşama 743: cevap, denemeden SONRA yeniden okunan anahtarla puanlanır. Oyun denemeden önce okunduğu için, arada
    // biten bir anahtar düzeltmesinde (738) eski anahtar yeni deneme sürümüyle yazılabiliyordu (yerel veritabanı
    // sınamasında 10 cevaptan 1-5'i). Şimdi düzeltme okumadan önce bittiyse yeni anahtar, sonra biterse sürüm (v) tutmaz.
    if (op === 'cevap' && (o.mod === 'quiz' || o.mod === 'savunma')) {
      const taze = await oyunYukle(o.id);
      if (!taze) throw new HttpError(404, durumYazi.gecersiz);
      o = { ...o, sorular: taze.sorular };
    }

    if (o.mod === 'quiz' && op === 'cevap') {
      const r = quizCevapla(d, o.sorular, body.no, body.secim === null || body.secim === undefined ? null : Number(body.secim), ogrenciSoruSn(o, ogrenci.id), now);
      if (r.hata) throw new HttpError(409, r.hata);
      const bitti = quizBitti(r.durum);
      dn = await hamleYaz(o, dn, r.durum, dn.puan + r.sonuc.kazanilan, [r.kayit], bitti);
      return { ok: true, sonuc: r.sonuc, puan: dn.puan, bitti, ...(bitti ? { ozet: sonucOzeti(dn) } : {}) };
    }
    if (o.mod === 'savunma' && op === 'cevap') {
      const r = savunmaCevapla(d, o.sorular, body.no, body.secim === null || body.secim === undefined ? null : Number(body.secim), ogrenciSoruSn(o, ogrenci.id), now);
      if (r.hata) throw new HttpError(409, r.hata);
      dn = await hamleYaz(o, dn, r.durum, dn.puan + r.sonuc.kazanilan + r.bonus, [r.kayit], r.bitti);
      return { ok: true, sonuc: r.sonuc, puan: dn.puan, can: r.durum.can, bitti: r.bitti, ...(r.bitti ? { ozet: sonucOzeti(dn) } : {}) };
    }
    if (o.mod === 'calisma' && op === 'cevap') {
      const r = calismaCevapla(d, o.sorular, body.no, body.secim === null || body.secim === undefined ? null : Number(body.secim));
      if (r.hata) throw new HttpError(409, r.hata);
      const bitti = quizBitti(r.durum);
      dn = await hamleYaz(o, dn, r.durum, dn.puan, r.kayit ? [r.kayit] : [], bitti);
      return { ok: true, sonuc: r.sonuc, puan: dn.puan, dogru: dn.dogru, bitti, ...(bitti ? { ozet: sonucOzeti(dn) } : {}) };
    }
    if (o.mod === 'cark' && (op === 'cevir' || op === 'harf' || op === 'coz')) {
      const r = op === 'cevir' ? carkCevir(d) : op === 'harf' ? carkHarf(d, o.sorular, body.harf) : carkCoz(d, o.sorular, body.tahmin);
      if (r.hata) throw new HttpError(409, r.hata);
      const bitti = carkBitti(r.durum);
      dn = await hamleYaz(o, dn, r.durum, dn.puan + (r.kayit ? r.kayit.puan : 0), r.kayit ? [r.kayit] : [], bitti);
      return { ok: true, olay: r.olay, puan: dn.puan, tahta: bitti ? null : carkGorunum(r.durum, o.sorular), bitti, ...(bitti ? { ozet: sonucOzeti(dn) } : {}) };
    }
    if (o.mod === 'bulmaca' && (op === 'kelime' || op === 'ipucu' || op === 'bitir')) {
      const duzen = bulmacaKur(o.sorular, o.id);
      let r;
      if (op === 'bitir') {
        const b = bulmacaBitir(d, o.sorular);
        r = { durum: b.durum, olay: { tur: 'bitti' }, kayitlar: b.kayitlar };
      } else {
        r = op === 'kelime' ? bulmacaTahmin(d, o.sorular, duzen, body.k, body.tahmin) : bulmacaIpucu(d, o.sorular, duzen, body.k);
        if (r.hata) throw new HttpError(409, r.hata);
        r.kayitlar = r.kayit ? [r.kayit] : [];
      }
      const bitti = bulmacaBitti(r.durum, o.sorular);
      dn = await hamleYaz(o, dn, r.durum, dn.puan + r.kayitlar.reduce((t, k) => t + k.puan, 0), r.kayitlar, bitti);
      return { ok: true, olay: r.olay, puan: dn.puan, bulmaca: bulmacaGorunum(r.durum, o.sorular, duzen), bitti, ...(bitti ? { ozet: sonucOzeti(dn) } : {}) };
    }
    if (o.mod === 'hafiza' && (op === 'ac' || op === 'bitir')) {
      let r;
      if (op === 'bitir') {
        const b = hafizaBitir(d, o.sorular);
        r = { durum: b.durum, olay: { tur: 'bitti' }, kayitlar: b.kayitlar };
      } else {
        r = hafizaAc(d, o.sorular, body.k);
        if (r.hata) throw new HttpError(409, r.hata);
        r.kayitlar = r.kayit ? [r.kayit] : [];
      }
      const bitti = hafizaBitti(r.durum, o.sorular);
      dn = await hamleYaz(o, dn, r.durum, dn.puan + r.kayitlar.reduce((t, k) => t + k.puan, 0), r.kayitlar, bitti);
      return { ok: true, olay: r.olay, puan: dn.puan, hafiza: hafizaGorunum(r.durum, o.sorular), bitti, ...(bitti ? { ozet: sonucOzeti(dn) } : {}) };
    }
    throw new HttpError(400, 'Bilinmeyen oyun işlemi.');
  }

  // --------------------------------------------------------------------------- öğretmen işlemleri
  async function yetki(caller) {
    let ok;
    try {
      ok = await rest('rpc/oyun_yetkili', { token: caller.token, method: 'POST', body: {} });
    } catch (err) {
      if (err && (err.code === 'PGRST202' || err.code === '42883' || err.status === 404)) throw new HttpError(400, 'Oyunlar için 381 numaralı SQL dosyası çalıştırılmalı.', { fatal: true });
      throw err;
    }
    if (ok !== true) throw new HttpError(403, 'Oyunlar bölümü bu kurumda kapalı ya da yetkiniz yok.', { fatal: true });
  }
  /** Çağıranın kendi oturumuyla görebildiği oyun (kendi oyunu; kurum yöneticisi / Müdür / Müdür Yrd. hepsi) */
  async function oyunum(caller, id) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) throw new HttpError(400, 'Oyun bulunamadı.');
    const r = await rest(`oyun_oyunlari?select=id,kurum_id,kapsam,class_id,bitis,mod,ad&id=eq.${id}`, { token: caller.token });
    if (!r || !r[0]) throw new HttpError(404, 'Oyun bulunamadı ya da bu oyunu görme yetkiniz yok.');
    return r[0];
  }
  async function baglantilar(o, req) {
    const k = key();
    const base = appUrl(req);
    const url = (sid) => `${base}/?oyun=${makeToken(k, o.id, sid)}`;
    if (o.kapsam !== 'kisisel') return { sinif: url(null) };
    const ogr = (await kapsamOgrenciler(o)).filter((s) => !s.status || s.status === 'active');
    return { kisisel: ogr.sort((a, b) => String(a.name).localeCompare(String(b.name), 'tr')).map((s) => ({ id: String(s.id), ad: clean(s.name), url: url(String(s.id)) })) };
  }

  /** Aşama 385: yeni oyun bildirimi (yazma sunucu anahtarıyla; bildirim kimliği oyun + öğrenciye bağlı, tekrar yazılmaz) */
  async function ogrencilereBildir(o, ogr, caller, gun) {
    const birim = modBirim(o.mod);
    const satirlar = ogr
      .map((s) => String(s.id))
      .filter((sid) => sid.length <= 80)
      .map((sid) => ({
        id: `oyun-${o.id}-${sid}`,
        student_id: sid,
        type: 'general',
        title: clean(`Yeni oyun: ${o.ad}`).slice(0, 200),
        message: `${MOD_ADI[o.mod] || 'Oyun'} · ${o.sorular.length} ${birim} · ${gun} gün açık. Ana sayfanda Bana Gelenler › Oyun sekmesinden oynayabilirsin.`,
        source_id: `oyun:${o.id}`,
        source_title: clean(o.ad).slice(0, 300),
        teacher_name: clean(caller.name || '').slice(0, 120) || null,
        link_tab: 'home',
        created_by: caller.authId || null,
      }));
    if (!satirlar.length) return 0;
    try {
      await rest('student_notifications?on_conflict=id', { ...sv, method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: satirlar });
      return satirlar.length;
    } catch (err) {
      console.error('[oyun] bildirim yazılamadı:', err && err.message);
      return 0; // oyun kuruldu; bildirim yazılamaması oyunu bozmaz
    }
  }

  // --------------------------------------------------------------------------- öğrenci (kendi oturumuyla; Aşama 385)
  /**
   * Öğrencinin ana sayfasındaki "Oyun" sekmesi: kendi sınıfındaki açık oyunlar + son 7 günde süresi dolanlar.
   * Oynamak için öğrenciye KENDİ adına imzalı kişisel bağlantı verilir; böylece sınıf bağlantısındaki gibi ad seçmez.
   */
  async function ogrenci(st, body) {
    const op = String(body.op || 'liste');
    if (op === 'serbest-bilgi') return serbestBilgi(st);
    if (op === 'serbest-baslat') return serbestBaslat(st, body);
    if (op === 'serbest-sonuc') return serbestSonuc(st, body);
    if (op === 'gelisim') return gelisim(st);
    if (op !== 'liste') throw new HttpError(400, 'Bilinmeyen işlem.');
    // Aşama 387 (HIZ): kurum bölümleri ve oyunlar aynı anda okunur; kurumlar tablosu en çok bir kez daha okunur
    const modulAcik = (k) => !!(k && k.modules && k.modules.oyun === true);
    const kurumlariOku = async (ids) => {
      const l = [...new Set(ids.filter(Boolean).map(String))];
      return l.length ? (await rest(`kurumlar?select=id,modules&id=in.${inList(l)}`, sv)) || [] : [];
    };
    if (!st.class_id) return { ok: true, acik: false, oyunlar: [] };
    const sinir = new Date(Date.now() - OGRENCI_GECMIS_GUN * 86400000).toISOString();
    let kendiKurum;
    let oyunlar;
    try {
      [kendiKurum, oyunlar] = await Promise.all([
        st.kurum_id ? kurumlariOku([st.kurum_id]) : Promise.resolve([]),
        rest(
          `oyun_oyunlari?select=id,kurum_id,ad,mod,class_ad,bitis,soru_sayisi,olusturan_ad,created_at&class_id=eq.${encodeURIComponent(String(st.class_id))}&kapsam=neq.serbest&kapali_at=is.null&bitis=gt.${encodeURIComponent(sinir)}&order=created_at.desc&limit=30`,
          sv
        ).then((r) => r || []),
      ]);
    } catch (err) {
      if (/soru_sayisi/.test(String(err && err.message))) throw new HttpError(400, 'Oyunlar için 385 numaralı SQL dosyası çalıştırılmalı.', { fatal: true });
      throw err;
    }
    // öğrencinin kendi kurumunda bölüm kapalıysa sekme hiç çıkmaz
    if (st.kurum_id && !kendiKurum.some(modulAcik)) return { ok: true, acik: false, oyunlar: [] };
    const bilinen = new Map(kendiKurum.map((k) => [String(k.id), k]));
    const eksik = oyunlar.map((o) => String(o.kurum_id)).filter((id) => !bilinen.has(id));
    const [ekKurum, dn, turnuva] = await Promise.all([
      kurumlariOku(eksik),
      oyunlar.length
        ? denemeOku((ek) => `oyun_denemeleri?select=oyun_id,durum,puan,dogru,toplam${ek}&student_id=eq.${encodeURIComponent(String(st.id))}&oyun_id=in.${inList(oyunlar.map((o) => o.id))}`).then((r) => r || [])
        : Promise.resolve([]),
      st.kurum_id ? ogrenciTurnuvasi(st) : Promise.resolve(null),
    ]);
    for (const k of ekKurum) bilinen.set(String(k.id), k);
    oyunlar = oyunlar.filter((o) => modulAcik(bilinen.get(String(o.kurum_id))));
    const dm = new Map(dn.map((d) => [String(d.oyun_id), d]));
    const k = key();
    const simdi = Date.now();
    const liste = oyunlar
      .map((o) => {
        const d = dm.get(String(o.id));
        const acik = Date.parse(o.bitis) > simdi;
        const oyna = acik && (!d || d.durum !== 'bitti');
        return {
          id: String(o.id),
          ad: o.ad,
          mod: o.mod,
          sinif: o.class_ad || '',
          soruSayisi: Number(o.soru_sayisi) || 0,
          bitis: o.bitis,
          ogretmen: o.olusturan_ad || '',
          olusturma: o.created_at,
          acik,
          deneme: d ? { durum: d.durum, puan: d.puan, dogru: d.dogru, toplam: d.toplam, sorulan: Number.isInteger(d.sorulan) ? d.sorulan : null } : null,
          ...(oyna ? { token: makeToken(k, o.id, String(st.id)) } : {}),
        };
      })
      // oynanmamış süresi dolmuş oyun listede kalabalık yapmaz
      .filter((o) => o.acik || o.deneme);
    return { ok: true, acik: true, oyunlar: liste, turnuva, serbest: await serbestVarMi(st) };
  }

  // --------------------------------------------------------------------------- öğrenci kendi oynar (Aşama 396)
  /**
   * Serbest oyun: öğrenci ders / konu / zorluk / sayı seçer, sorular kurumun soru bankasından SUNUCUDA seçilir
   * (öğrenci soru tablosunu okuyamaz; doğru cevap oyun sırasında tarayıcıya gitmez). Oyun öğrencinin kendi adına
   * imzalı bağlantıyla, öğretmen oyunlarıyla aynı motorda oynanır. Öğretmen bu oyunları listelerinde görmez.
   * Seri ve rekor oyun bitince veritabanı tetikleyicisiyle yazılır (oyun_ogrenci_ozet).
   */
  const serbestSql = (err) => {
    if (/oyun_serbest|oyun_ogrenci_ozet|student_id|oyo396/.test(String(err && err.message))) throw new HttpError(400, 'Kendin oyna için 396 numaralı SQL dosyası çalıştırılmalı.', { fatal: true });
    throw err;
  };
  /** öğrencinin kurumu oyunlara açık mı; açıksa sınıf düzeyi (soru bankası süzgeci) */
  async function serbestBaglam(st) {
    if (!st.kurum_id || !st.class_id) throw new HttpError(403, 'Kendin oynamak için bir sınıfa kayıtlı olmalısın.', { code: 'kapali' });
    const [kr, sr] = await Promise.all([
      rest(`kurumlar?select=modules&id=eq.${encodeURIComponent(String(st.kurum_id))}`, sv),
      rest(`classes?select=name,level&id=eq.${encodeURIComponent(String(st.class_id))}`, sv),
    ]);
    if (!kr || !kr[0] || !kr[0].modules || kr[0].modules.oyun !== true) throw new HttpError(403, 'Oyunlar bu okulda şu an kapalı.', { code: 'kapali' });
    const c = (sr && sr[0]) || {};
    const lv = Number(c.level) || Number((/\d+/.exec(String(c.name || '')) || [])[0]) || null;
    return { sinif: lv && lv >= 1 && lv <= 12 ? lv : null, sinifAd: clean(c.name || '').slice(0, 60) };
  }
  async function serbestVarMi(st) {
    if (!st.kurum_id) return false;
    try {
      const r = await rest(`oyun_sorulari?select=id&kurum_id=eq.${encodeURIComponent(String(st.kurum_id))}&limit=1`, sv);
      return !!(r && r.length);
    } catch {
      return false;
    }
  }
  async function serbestBilgi(st) {
    const b = await serbestBaglam(st);
    let r;
    try {
      r = await rest('rpc/oyun_serbest_bilgi', { ...sv, method: 'POST', body: { p_kurum: st.kurum_id, p_student: String(st.id), p_sinif: b.sinif } });
    } catch (err) {
      serbestSql(err);
    }
    return { ok: true, ...(r || {}) };
  }

  async function serbestBaslat(st, body) {
    const b = await serbestBaglam(st);
    const sid = String(st.id);
    let mod;
    let sorular;
    let ayar;
    try {
      // kötüye kullanım freni: bir günde en çok SERBEST_GUNLUK oyun
      const gun = new Date(Date.now() - 86400000).toISOString();
      const say = (await rest(`oyun_oyunlari?select=id&kapsam=eq.serbest&student_id=eq.${encodeURIComponent(sid)}&created_at=gt.${encodeURIComponent(gun)}&limit=${SERBEST_GUNLUK + 1}`, sv)) || [];
      if (say.length >= SERBEST_GUNLUK) throw new HttpError(429, 'Bugünlük bu kadar yeter! Yarın yeniden oynayabilirsin.', { code: 'hiz' });

      if (body.tekrarOyunId) {
        // "Yanlışları tekrar": kendi bitmiş serbest oyunundaki yanlışlar; çoktan seçmeli → Çalışma, kelime → Kelime çarkı
        const eski = await serbestOyunum(sid, body.tekrarOyunId);
        const yanlis = new Set(
          ((await rest(`oyun_cevaplari?select=soru_id&oyun_id=eq.${eski.id}&student_id=eq.${encodeURIComponent(sid)}&dogru=eq.false`, sv)) || []).map((x) => String(x.soru_id))
        );
        sorular = eski.sorular.filter((x) => yanlis.has(String(x.id))).slice(0, CARK_KELIME.en_cok);
        if (!sorular.length) throw new HttpError(400, 'Bu oyunda yanlışın yok.');
        mod = sorular[0].tur === 'kelime' ? 'cark' : 'calisma';
        ayar = { ...(eski.ayar || {}), tekrar: true };
      } else {
        mod = SERBEST_MODLAR.includes(body.mod) ? body.mod : '';
        if (!mod) throw new HttpError(400, 'Oyun türünü seç.');
        const ders = clean(body.ders || '').slice(0, 80);
        if (ders.length < 2) throw new HttpError(400, 'Dersi seç.');
        const konu = clean(body.konu || '').slice(0, 300);
        const zorluk = ['kolay', 'orta', 'zor'].includes(body.zorluk) ? body.zorluk : '';
        const lim = SERBEST_SAYI[mod];
        const adet = Math.max(lim.en_az, Math.min(lim.en_cok, Math.round(Number(body.adet) || lim.varsayilan)));
        const tur = MOD_TUR[mod];
        const secilen =
          (await rest('rpc/oyun_serbest_sec', {
            ...sv,
            method: 'POST',
            body: { p_kurum: st.kurum_id, p_student: sid, p_sinif: b.sinif, p_ders: ders, p_konu: konu, p_zorluk: zorluk, p_tur: tur, p_adet: adet },
          })) || [];
        if (secilen.length < lim.en_az) {
          throw new HttpError(400, tur === 'kelime' ? `Bu seçimde yeterli kelime yok (en az ${lim.en_az}). Konuyu ya da zorluğu değiştir.` : `Bu seçimde yeterli soru yok (en az ${lim.en_az}). Konuyu ya da zorluğu değiştir.`);
        }
        sorular = secilen.map((s) => ({
          id: s.id,
          tur: s.tur,
          metin: s.metin,
          siklar: s.tur === 'coktan' ? s.siklar : [],
          dogru: s.tur === 'coktan' ? s.dogru : null,
          cevap: s.tur === 'kelime' ? s.cevap : '',
          aciklama: s.aciklama || '',
          kazanim_kodu: s.kazanim_kodu || null,
          ...(s.tur === 'coktan' && s.gorsel_id ? { gorsel_id: s.gorsel_id } : {}),
        }));
        ayar = { ders, konu, zorluk, adet, mod };
      }
      const ad = clean(`${ayar.ders || 'Oyun'} · ${ayar.tekrar ? 'Yanlışlarım' : ayar.konu || 'Karışık'}`).slice(0, 80);
      const kayit = await rest('oyun_oyunlari', {
        ...sv,
        method: 'POST',
        prefer: 'return=representation',
        body: {
          kurum_id: st.kurum_id,
          olusturan: null,
          olusturan_ad: '',
          ad: ad.length >= 2 ? ad : 'Oyun',
          mod,
          kapsam: 'serbest',
          student_id: sid,
          ayar,
          class_id: String(st.class_id),
          class_ad: b.sinifAd,
          sorular,
          soru_sn: SERBEST_SORU_SN,
          bitis: new Date(Date.now() + 86400000).toISOString(),
        },
      });
      const o = kayit && kayit[0];
      if (!o) throw new HttpError(500, 'Oyun hazırlanamadı. Biraz sonra tekrar dene.');
      // son ayar ("Tekrar oyna") ve eski serbest oyunların temizliği oyunu bekletmez; hata oyunu bozmaz
      await Promise.all([
        ayar.tekrar
          ? null
          : rest('oyun_ogrenci_ozet?on_conflict=student_id', {
              ...sv,
              method: 'POST',
              prefer: 'resolution=merge-duplicates,return=minimal',
              body: { student_id: sid, kurum_id: st.kurum_id, son_ayar: ayar },
            }).catch((e) => console.error('[oyun] son ayar yazılamadı:', e && e.message)),
        rest(`oyun_oyunlari?kapsam=eq.serbest&student_id=eq.${encodeURIComponent(sid)}&created_at=lt.${encodeURIComponent(new Date(Date.now() - SERBEST_SAKLA_GUN * 86400000).toISOString())}`, {
          ...sv,
          method: 'DELETE',
          prefer: 'return=minimal',
        }).catch((e) => console.error('[oyun] eski serbest oyunlar silinemedi:', e && e.message)),
      ]);
      return { ok: true, oyun: { id: String(o.id), ad: o.ad, mod: o.mod, soruSayisi: sorular.length }, token: makeToken(key(), o.id, sid) };
    } catch (err) {
      if (err instanceof HttpError) throw err;
      return serbestSql(err);
    }
  }

  async function serbestOyunum(sid, id) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) throw new HttpError(400, 'Oyun bulunamadı.');
    const r = await rest(`oyun_oyunlari?select=id,mod,ad,ayar,sorular,student_id,kapsam&id=eq.${id}&kapsam=eq.serbest&student_id=eq.${encodeURIComponent(sid)}`, sv);
    if (!r || !r[0]) throw new HttpError(404, 'Oyun bulunamadı.');
    return r[0];
  }

  /** Oyun bitince sonuç ekranı: puan, rekor, seri ve yanlışların doğru cevabı (oyun bittiği için artık gösterilebilir) */
  async function serbestSonuc(st, body) {
    const sid = String(st.id);
    const o = await serbestOyunum(sid, body.oyunId);
    const [dr, cr, zr] = await Promise.all([
      denemeOku((ek) => `oyun_denemeleri?select=id,puan,dogru,toplam,durum${ek}&oyun_id=eq.${o.id}&student_id=eq.${encodeURIComponent(sid)}`),
      rest(`oyun_cevaplari?select=soru_id,dogru&oyun_id=eq.${o.id}&student_id=eq.${encodeURIComponent(sid)}`, sv),
      rest(`oyun_ogrenci_ozet?select=seri,en_uzun_seri,rekor&student_id=eq.${encodeURIComponent(sid)}`, sv),
    ]);
    const dn = dr && dr[0];
    if (!dn || dn.durum !== 'bitti') throw new HttpError(409, 'Oyun henüz bitmedi.');
    const yanlisIds = new Set((cr || []).filter((c) => !c.dogru).map((c) => String(c.soru_id)));
    const yanlislar = o.sorular
      .filter((s) => yanlisIds.has(String(s.id)))
      .map((s) => ({ metin: s.metin, dogru: s.tur === 'kelime' ? s.cevap : (s.siklar || [])[s.dogru] || '', gorselli: !!s.gorsel_id }));
    const z = (zr && zr[0]) || { seri: 0, en_uzun_seri: 0, rekor: {} };
    // Aşama 397: bu oyunda kazanılan rozetler (397 SQL kurulu değilse yok sayılır)
    const yeniRozetler = await rest(`oyun_rozetleri?select=rozet,detay&student_id=eq.${encodeURIComponent(sid)}&deneme_id=eq.${dn.id}`, sv).then(
      (r) => (r || []).map((x) => ({ rozet: x.rozet, detay: x.detay || null })),
      () => []
    );
    const rk = (z.rekor || {})[`${o.mod}:${dn.toplam}`] || null;
    return {
      ok: true,
      oyun: { id: String(o.id), ad: o.ad, mod: o.mod, ayar: o.ayar || null },
      sonuc: { puan: dn.puan, dogru: dn.dogru, toplam: dn.toplam, sorulan: Number.isInteger(dn.sorulan) ? dn.sorulan : null },
      rekor: rk ? { enIyi: Number(rk.p) || 0, yeni: String(rk.d) === String(dn.id), onceki: rk.o === null || rk.o === undefined ? null : Number(rk.o) } : null,
      seri: Number(z.seri) || 0,
      yanlislar,
      yeniRozetler,
    };
  }

  /** Aşama 397: Gelişimim — takvim (28 gün), konular (30 gün), rozetler */
  async function gelisim(st) {
    await serbestBaglam(st);
    try {
      const r = await rest('rpc/oyun_gelisim', { ...sv, method: 'POST', body: { p_student: String(st.id) } });
      return { ok: true, ...(r || {}) };
    } catch (err) {
      if (/oyun_gelisim|oyun_rozetleri/.test(String(err && err.message))) throw new HttpError(400, 'Gelişim için 397 numaralı SQL dosyası çalıştırılmalı.', { fatal: true });
      throw err;
    }
  }

  /**
   * Aşama 389: öğrencinin sınıfının oyunlarından birini içeren EN YENİ turnuva (kendi kurumunda, son 45 gün) ve
   * öğrencinin oradaki sırası. Sıra veritabanındaki tek işlevden gelir (öğretmenin gördüğüyle aynı). Başkalarının adı ve
   * puanı öğrenciye gitmez; yalnız katılımcı sayısı. 389 SQL kurulu değilse turnuva yok sayılır (oyunlar etkilenmez).
   */
  async function ogrenciTurnuvasi(st) {
    try {
      const sinir = new Date(Date.now() - TURNUVA_GECMIS_GUN * 86400000).toISOString();
      const tl =
        (await rest(
          `oyun_turnuvalari?select=id,ad,oyun_ids,olusturan_ad&kurum_id=eq.${encodeURIComponent(String(st.kurum_id))}&created_at=gt.${encodeURIComponent(sinir)}&order=created_at.desc&limit=20`,
          sv
        )) || [];
      if (!tl.length) return null;
      const ids = [...new Set(tl.flatMap((t) => (Array.isArray(t.oyun_ids) ? t.oyun_ids : [])).map(String))];
      const sinifOyunlari = new Set(
        ((await rest(`oyun_oyunlari?select=id&id=in.${inList(ids)}&class_id=eq.${encodeURIComponent(String(st.class_id))}`, sv)) || []).map((o) => String(o.id))
      );
      const t = tl.find((x) => (Array.isArray(x.oyun_ids) ? x.oyun_ids : []).some((id) => sinifOyunlari.has(String(id))));
      if (!t) return null;
      const sira = (await rest('rpc/oyun_turnuva_sira', { ...sv, method: 'POST', body: { p_turnuva: t.id } })) || [];
      const ben = sira.find((r) => String(r.student_id) === String(st.id));
      return {
        id: String(t.id),
        ad: t.ad,
        ogretmen: t.olusturan_ad || '',
        oyunSayisi: t.oyun_ids.length,
        katilan: sira.length,
        ben: ben ? { sira: Number(ben.sira) || 0, puan: Number(ben.puan) || 0, oyun: Number(ben.oyun_sayisi) || 0 } : null,
      };
    } catch (err) {
      if (/oyun_turnuva/.test(String(err && err.message))) return null; // 389 kurulmadı
      console.error('[oyun] turnuva okunamadı:', err && err.message);
      return null; // turnuva okunamaması oyun listesini bozmaz
    }
  }

  async function ogretmen(caller, body, req) {
    if (!env().service) throw new HttpError(503, 'Sunucu ayarları eksik (SUPABASE_SERVICE_ROLE_KEY).', { fatal: true });
    await yetki(caller);
    const op = String(body.op || '');
    if (op === 'olustur') {
      const mod = Object.prototype.hasOwnProperty.call(OGRETMEN_LIM, body.mod) ? body.mod : '';
      if (!mod) throw new HttpError(400, 'Oyun türünü seçin.');
      const kapsam = body.kapsam === 'kisisel' ? 'kisisel' : 'sinif';
      const ad = clean(body.ad || '').slice(0, 80);
      if (ad.length < 2) throw new HttpError(400, 'Oyuna bir ad verin.');
      const sn = Math.round(Number(body.sureSn) || SORU_SN.varsayilan);
      if (sn < SORU_SN.en_az || sn > SORU_SN.en_cok) throw new HttpError(400, `Soru süresi ${SORU_SN.en_az}-${SORU_SN.en_cok} saniye olmalı.`);
      const gun = Number(body.gun);
      if (!GUN_SECENEKLERI.includes(gun)) throw new HttpError(400, 'Geçerlilik süresi seçin.');
      const ids = [...new Set((Array.isArray(body.soruIds) ? body.soruIds : []).map((x) => String(x || '')).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
      const lim = OGRETMEN_LIM[mod];
      if (ids.length < lim.en_az || ids.length > lim.en_cok) throw new HttpError(400, `Bu oyun için ${lim.en_az} ile ${lim.en_cok} arasında soru seçin.`);
      // Sorular ve sınıf çağıranın KENDİ oturumuyla okunur: göremediği sınıf / soru işe yaramaz
      const sorular = (await rest(`oyun_sorulari?select=id,tur,metin,siklar,dogru,cevap,aciklama,kazanim_kodu,ders,konu,zorluk,gorsel_id&id=in.${inList(ids)}`, { token: caller.token })) || [];
      if (sorular.length !== ids.length) throw new HttpError(404, 'Seçilen sorulardan bazıları bulunamadı (silinmiş olabilir).');
      const uygun = MOD_TUR[mod];
      if (sorular.some((s) => s.tur !== uygun)) throw new HttpError(400, uygun === 'coktan' ? `${MOD_ADI[mod]} oyununda yalnız çoktan seçmeli sorular kullanılır.` : `${MOD_ADI[mod]} oyununda yalnız kelime soruları kullanılır.`);
      if ((mod === 'bulmaca' || mod === 'hafiza') && new Set(sorular.map((s) => trUpper(s.cevap))).size !== sorular.length) throw new HttpError(400, `${MOD_ADI[mod]} oyununda aynı cevap iki kez kullanılamaz.`);
      const sinif = ((await rest(`classes?select=id,name&id=eq.${encodeURIComponent(String(body.classId || ''))}`, { token: caller.token })) || [])[0];
      if (!sinif) throw new HttpError(404, 'Sınıf bulunamadı ya da bu sınıfı görme yetkiniz yok.');
      const ham = await sinifOgrencileri(sinif.id, 'id,status', { token: caller.token });
      const ogr = ham.filter((s) => !s.status || s.status === 'active');
      if (!ogr.length) throw new HttpError(400, 'Bu sınıfta etkin öğrenci yok.');
      const siraliSorular = ids.map((id) => {
        const s = sorular.find((x) => x.id === id);
        return {
          id: s.id,
          tur: s.tur,
          metin: s.metin,
          siklar: s.tur === 'coktan' ? s.siklar : [],
          dogru: s.tur === 'coktan' ? s.dogru : null,
          cevap: s.tur === 'kelime' ? s.cevap : '',
          aciklama: s.aciklama || '',
          kazanim_kodu: s.kazanim_kodu || null,
          ...(s.tur === 'coktan' && s.gorsel_id ? { gorsel_id: s.gorsel_id } : {}),
        };
      });
      const bitis = new Date(Date.now() + gun * 86400000).toISOString();
      // Aşama 739: süreli oyunda ek süre (gönderilmediyse sınıfın son süreli oyunundan devralınır)
      const ekSure = SURELI_MODLAR.includes(mod)
        ? ekSureTemizle(body.ekSure && typeof body.ekSure === 'object' ? body.ekSure : await sinifEkSuresi(caller.kurumId, sinif.id), ogr.map((x) => x.id))
        : null;
      const kayit = await rest('oyun_oyunlari', {
        ...sv,
        method: 'POST',
        prefer: 'return=representation',
        body: {
          kurum_id: caller.kurumId,
          olusturan: caller.authId,
          olusturan_ad: clean(caller.name || '').slice(0, 120),
          ad,
          mod,
          kapsam,
          class_id: String(sinif.id),
          class_ad: clean(sinif.name || '').slice(0, 60),
          sorular: siraliSorular,
          soru_sn: sn,
          bitis,
          ...(ekSure ? { ayar: { ekSure } } : {}),
        },
      });
      const o = kayit && kayit[0];
      if (!o) throw new HttpError(500, 'Oyun kaydedilemedi.');
      // Aşama 385: öğrenciye uygulama içi bildirim (Bildirim sekmesi); oyun ana sayfadaki "Oyun" sekmesinde de çıkar
      const bildirim = body.bildir === false ? 0 : await ogrencilereBildir(o, ogr, caller, gun);
      return { ok: true, oyun: { id: o.id, bitis }, bildirim, ...(await baglantilar(o, req)), ...(ham.kesildi ? { uyari: SINIF_SINIR_UYARI } : {}) }; // Aşama 740 (B5-04)
    }
    if (op === 'ek-sure-oku') {
      // Aşama 739: yeni oyun hazırlanırken sınıfın son süreli oyunundaki ek süreler (sınıf çağıranın KENDİ oturumuyla)
      const sinif = ((await rest(`classes?select=id&id=eq.${encodeURIComponent(String(body.classId || ''))}`, { token: caller.token })) || [])[0];
      if (!sinif) throw new HttpError(404, 'Sınıf bulunamadı ya da bu sınıfı görme yetkiniz yok.');
      const ogr = (await sinifOgrencileri(sinif.id, 'id,status', { token: caller.token })).filter((x) => !x.status || x.status === 'active');
      return { ok: true, ekSure: ekSureTemizle(await sinifEkSuresi(caller.kurumId, sinif.id), ogr.map((x) => x.id)) };
    }
    if (op === 'sinif-gelisim') {
      // Aşama 397: sınıf öğretmenin KENDİ oturumuyla okunur (göremediği sınıfın özeti verilmez); özet sunucuda hesaplanır
      const sinif = ((await rest(`classes?select=id,name&id=eq.${encodeURIComponent(String(body.classId || ''))}`, { token: caller.token })) || [])[0];
      if (!sinif) throw new HttpError(404, 'Sınıf bulunamadı ya da bu sınıfı görme yetkiniz yok.');
      const ogr = (await sinifOgrencileri(sinif.id, 'id,name,status', { token: caller.token })).filter((x) => !x.status || x.status === 'active');
      if (!ogr.length) return { ok: true, sinif: { id: String(sinif.id), ad: sinif.name || '' }, ogrenciler: [], zayif: [] };
      let r;
      try {
        r = await rest('rpc/oyun_sinif_gelisim', { ...sv, method: 'POST', body: { p_kurum: caller.kurumId, p_ogrenciler: ogr.map((x) => String(x.id)), p_gun: 7 } });
      } catch (err) {
        if (/oyun_sinif_gelisim/.test(String(err && err.message))) throw new HttpError(400, 'Öğrenci gelişimi için 397 numaralı SQL dosyası çalıştırılmalı.', { fatal: true });
        throw err;
      }
      const ad = new Map(ogr.map((x) => [String(x.id), clean(x.name || '')]));
      const ogrenciler = ((r && r.ogrenciler) || [])
        .map((x) => ({
          id: String(x.id),
          ad: ad.get(String(x.id)) || '',
          soru: Number(x.soru) || 0,
          dogru: Number(x.dogru) || 0,
          // Aşama 742 (K3): pekiştirme (hafıza, çark) hariç cevap / doğru; sql/742 kurulu değilse alan gelmez
          ...(x.olcum !== undefined ? { olcum: Number(x.olcum) || 0, olcumDogru: Number(x.olcumDogru) || 0 } : {}),
          seri: Number(x.seri) || 0,
          rozet: Number(x.rozet) || 0,
        }))
        .sort((a, b) => b.soru - a.soru || a.ad.localeCompare(b.ad, 'tr'));
      return { ok: true, sinif: { id: String(sinif.id), ad: sinif.name || '' }, ogrenciler, zayif: (r && r.zayif) || [], pekistirmeAyri: !!(r && r.pekistirmeAyri) };
    }
    const o = await oyunum(caller, body.oyunId);
    if (op === 'baglantilar') {
      const tam = await oyunYukle(o.id);
      return { ok: true, ...(await baglantilar(tam, req)) };
    }
    if (op === 'kapat' || op === 'ac') {
      await rest(`oyun_oyunlari?id=eq.${o.id}`, { ...sv, method: 'PATCH', prefer: 'return=minimal', body: { kapali_at: op === 'kapat' ? new Date().toISOString() : null } });
      return { ok: true };
    }
    if (op === 'uzat') {
      const gun = Number(body.gun);
      if (!GUN_SECENEKLERI.includes(gun)) throw new HttpError(400, 'Geçerlilik süresi seçin.');
      const bitis = new Date(Date.now() + gun * 86400000).toISOString();
      await rest(`oyun_oyunlari?id=eq.${o.id}`, { ...sv, method: 'PATCH', prefer: 'return=minimal', body: { bitis, kapali_at: null } });
      return { ok: true, bitis };
    }
    if (op === 'sil') {
      await rest(`oyun_oyunlari?id=eq.${o.id}`, { ...sv, method: 'DELETE', prefer: 'return=minimal' });
      // Aşama 385: silinen oyunun "Yeni oyun" bildirimi öğrencide kalmaz
      await rest(`student_notifications?source_id=eq.${encodeURIComponent(`oyun:${o.id}`)}`, { ...sv, method: 'DELETE', prefer: 'return=minimal' }).catch(() => undefined);
      return { ok: true };
    }
    if (op === 'anahtar') return anahtarDuzelt(caller, o, body);
    if (op === 'ek-sure') {
      // Aşama 739: oyunun ek süre listesi değişir; o andan sonraki sorular (süren soru dahil) yeni süreyle sayılır
      if (!SURELI_MODLAR.includes(o.mod)) throw new HttpError(400, 'Ek süre yalnız Soru yarışı ve Savunma oyunlarında verilir.');
      const tam = await oyunYukle(o.id);
      const ogr = (await kapsamOgrenciler(tam)).filter((x) => !x.status || x.status === 'active');
      const ekSure = ekSureTemizle(body.ekSure, ogr.map((x) => x.id));
      await rest(`oyun_oyunlari?id=eq.${o.id}`, { ...sv, method: 'PATCH', prefer: 'return=minimal', body: { ayar: { ...(tam.ayar || {}), ekSure } } });
      return { ok: true, ekSure };
    }
    if (op === 'sifirla') {
      const sid = clean(body.studentId || '').slice(0, 120);
      if (!sid) throw new HttpError(400, 'Öğrenci seçilmedi.');
      await rest(`oyun_denemeleri?oyun_id=eq.${o.id}&student_id=eq.${encodeURIComponent(sid)}`, { ...sv, method: 'DELETE', prefer: 'return=minimal' });
      return { ok: true };
    }
    throw new HttpError(400, 'Bilinmeyen işlem.');
  }

  /** Aşama 739: sınıfın en son hazırlanan süreli oyunundaki ek süre listesi (yoksa boş). Hangi öğretmenin oyunu
   *  olduğu fark etmez: ek süre öğrencinin ihtiyacıdır. Boş liste kaydedilmiş oyun da "kaldırıldı" diye devralınır. */
  async function sinifEkSuresi(kurumId, classId) {
    const r = await rest(
      `oyun_oyunlari?select=ayar&kurum_id=eq.${encodeURIComponent(String(kurumId))}&class_id=eq.${encodeURIComponent(String(classId))}&kapsam=neq.serbest&ayar->ekSure=not.is.null&order=created_at.desc&limit=1`,
      sv
    ).catch(() => null);
    return (r && r[0] && r[0].ayar && r[0].ayar.ekSure) || {};
  }

  // Aşama 738 (B5-02): anahtarı düzelt ve yeniden puanla. Oyunun sahibi / idare (oyunum: çağıranın kendi oturumuyla
  // görebildiği oyun). Önizleme (uygula: false) hiçbir şey yazmaz. Soru kopyası + cevaplar + denemeler + öğrencinin
  // toplam doğrusu tek veritabanı işleminde değişir (sql/738 oyun_anahtar_duzelt). İstenirse soru bankasındaki aslı da
  // çağıranın KENDİ yetkisiyle düzeltilir (başkasının sorusunu yalnız idare düzeltir).
  async function anahtarDuzelt(caller, o, body) {
    if (o.mod !== 'quiz' && o.mod !== 'savunma') throw new HttpError(400, 'Anahtar düzeltme yalnız Soru yarışı ve Savunma oyunlarında yapılır.');
    const soruId = String(body.soruId || '');
    if (!/^[0-9a-f-]{36}$/i.test(soruId)) throw new HttpError(400, 'Soru bulunamadı.');
    const sik = (v) => (Number.isInteger(v) && v >= 0 && v <= 3 ? v : null);
    const eski = sik(body.eski);
    const yeni = sik(body.yeni);
    if (eski === null || yeni === null) throw new HttpError(400, 'Doğru şıkkı seçin.');
    const uygula = body.uygula === true;
    const herkese = body.herkese === true;
    let r;
    try {
      r = await rest('rpc/oyun_anahtar_duzelt', { ...sv, method: 'POST', body: { p_oyun: o.id, p_soru: soruId, p_eski: eski, p_yeni: yeni, p_herkese: herkese, p_uygula: uygula } });
    } catch (err) {
      if (islevYok(err)) throw new HttpError(400, 'Anahtar düzeltme için 738 numaralı SQL dosyası çalıştırılmalı.', { fatal: true });
      const m = /\): (.+)$/.exec(String((err && err.message) || ''));
      if (err && err.code === 'PT409') throw new HttpError(409, 'Bu sorunun anahtarı bu arada değişti. Sayfayı yenileyip yeniden bakın.');
      if (err && (err.code === '22023' || err.code === 'P0002') && m) throw new HttpError(400, m[1]);
      throw err;
    }
    if (!r || typeof r !== 'object') throw new HttpError(500, 'Anahtar düzeltilemedi.');
    let banka = null;
    if (uygula && body.banka === true && yeni !== eski) banka = await bankaDuzelt(caller, o, soruId, eski, yeni);
    return { ok: true, sonuc: r, banka };
  }
  /** Soru bankasındaki asıl soru: yalnız oyundaki kopyayla aynıysa (şıklar ve eski anahtar) düzeltilir */
  async function bankaDuzelt(caller, o, soruId, eski, yeni) {
    try {
      const b = ((await rest(`oyun_sorulari?select=id,tur,sinif,ders,konu,kazanim_kodu,zorluk,metin,siklar,dogru,cevap,aciklama,gorsel_id&id=eq.${soruId}`, { token: caller.token })) || [])[0];
      if (!b) return 'yok';
      const tam = await oyunYukle(o.id);
      const kopya = ((tam && tam.sorular) || []).find((x) => x && x.id === soruId);
      if (b.tur !== 'coktan' || b.dogru !== eski || !kopya || JSON.stringify(b.siklar) !== JSON.stringify(kopya.siklar)) return 'farkli';
      await rest('rpc/oyun_soru_kaydet', { token: caller.token, method: 'POST', body: { p: { ...b, dogru: yeni } } });
      return 'duzeltildi';
    } catch {
      return 'yetki';
    }
  }

  return { play, ogretmen, ogrenci };
}
