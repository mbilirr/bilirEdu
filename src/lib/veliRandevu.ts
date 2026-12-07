// ============================================================================
// Aşama 410: veli toplantısı randevusu — saf hesaplar (ekran ve test). Karar her zaman veritabanındadır
// (sql/410 veli_saat_acik / veli_randevu_al); buradaki kopya yalnız ekranı çizmek ve testte iki kuralı eşlemek içindir.
// ============================================================================

export interface ToplantiSinif {
  id: string;
  ad: string;
  /** davet / hatırlatma gönderebilir mi (idare ya da sınıf öğretmeni) */
  gonderir: boolean;
}
export interface Toplanti {
  id: string;
  ad: string;
  tarih: string;
  bas_saat: number;
  bit_saat: number;
  /** Aşama 414: ek saatlerin sınırı (13:00'den sonra açılan saatler bu saate kadar) */
  son_saat?: number;
  kapasite: number;
  kapanis_at: string;
  kapandi: boolean;
  durum: 'acik' | 'iptal';
  olusturan_ad: string;
  siniflar: ToplantiSinif[];
  /** Aşama 474: bir gün önce velilere otomatik hatırlatma */
  oto_hatirlatma?: OtoHatirlatma;
  /** Aşama 477: öğle arası (saat; yoksa null) */
  mola_saat?: number | null;
}
export type OtoHatirlatma = 'yok' | 'eposta' | 'eposta_sms';
export const OTO_HATIRLATMA_AD: Record<OtoHatirlatma, string> = { eposta: 'E-posta', eposta_sms: 'E-posta + SMS', yok: 'Gönderme' };
export interface SaatDurum {
  saat: number;
  dolu: number;
  kapasite: number;
  acik: boolean;
  /** Aşama 414: 13:00'den sonraki ek saat */
  ek?: boolean;
}
export interface RandevuOgrenci {
  id: string;
  ad: string;
  no: string;
  davet_id: string | null;
  saat: number | null;
  saat_secildi_at: string | null;
  davet_at: string | null;
  iptal: boolean;
  /** Aşama 474: veli "Katılamayacağım" dedi (isteğe bağlı neden) */
  katilmayacak?: boolean;
  katilmama_neden?: string;
  /** Aşama 476 */
  telefonla?: boolean;
}
export interface RandevuTablosu {
  gonderir: boolean;
  saatler: SaatDurum[];
  ogrenciler: RandevuOgrenci[];
}
/** Veli sayfası (girişsiz): isim yok, yalnız boş yer sayıları */
export interface VeliRandevuSayfa {
  kurum: string;
  toplanti: string;
  tarih: string;
  kapanis_at: string;
  kapandi: boolean;
  ogrenci: string;
  sinif: string;
  saat: number | null;
  saatler: Array<{ saat: number; bos: number; acik: boolean }>;
  /** Aşama 474 */
  katilmayacak?: boolean;
  /** Aşama 476: telefonla görüşme tercihi; aynı velinin bu toplantıdaki diğer çocukları (yalnız sınıf + saat) */
  telefonla?: boolean;
  kardesler?: Array<{ sinif: string; saat: number | null }>;
  /** Aşama 477: öğle arası saati ve (öğle arasından hemen önceki saatteyse) veliye not */
  mola?: number | null;
  mola_notu?: string | null;
}

/**
 * Aşama 414 (sql/414 veli_saat_acik ile aynı): taban saatlerin (09:00–13:00) hepsi baştan açık; tabanda
 * taban × kapasite − 1 randevu olunca (39.) ilk ek saat (13:00) açılır; her ek saat önceki ek saat %100 dolunca açılır.
 * İçinde randevu olan saat kapanmaz; dolu saat seçilemez.
 */
export function saatAcik(dolu: number[], kapasite: number, taban: number, i: number, mola: number | null = null): boolean {
  // Aşama 477 (sql/477 veli_saat_acik_m ile aynı): öğle arası (mola = saat sırası) hiç açılmaz ve atlanır
  if (mola !== null && i === mola) return false;
  const d = dolu[i] || 0;
  if (d >= kapasite) return false;
  if (i < taban || d > 0) return true;
  const ilkEk = mola !== null && mola === taban ? taban + 1 : taban;
  if (i === ilkEk) {
    let top = 0;
    for (let j = 0; j < taban; j++) if (mola === null || j !== mola) top += dolu[j] || 0;
    return top >= (taban - (mola !== null && mola < taban ? 1 : 0)) * kapasite - 1;
  }
  if (i < ilkEk) return false;
  const onceki = mola !== null && i - 1 === mola ? i - 2 : i - 1;
  return (dolu[onceki] || 0) >= kapasite;
}
/** Aşama 477: görünen saatlerin arasına "Öğle arası" satırı (yalnız sonrasında görünen saat varsa) */
export function ogleArasiyla<T extends { saat: number }>(gorunen: T[], mola: number | null | undefined): Array<T | { ogle: true; saat: number }> {
  const liste = gorunen.filter((s) => s.saat !== mola);
  if (mola === null || mola === undefined || !liste.some((s) => s.saat > mola)) return liste;
  const i = liste.findIndex((s) => s.saat > mola);
  return [...liste.slice(0, i), { ogle: true as const, saat: mola }, ...liste.slice(i)];
}
/** Aşama 477: öğle arasından hemen önceki saate randevusu olan veliye not (sql/477 veli_mola_notu ile aynı) */
export function molaNotu(saat: number | null | undefined, mola: number | null | undefined): string {
  if (mola === null || mola === undefined || saat === null || saat === undefined || saat !== mola - 1) return '';
  return `Öğretmenlerimiz saat ${saatYazi(mola)}'${saatEki(mola)} öğle arasına çıkacaktır; toplantıya tam saatinde gelmenizi rica ederiz.`;
}
/** Ekranda gösterilecek saat: taban saatler hep; ek saat yalnız açıksa ya da içinde randevu varsa */
export const saatGorunur = (s: SaatDurum) => !s.ek || s.acik || s.dolu > 0;

/** Aşama 414: masada veli memnuniyeti (isteğe bağlı, çoklu) */
export const KONULAR = [
  { k: 'egitim', ad: 'Eğitim' },
  { k: 'idare', ad: 'İdare' },
  { k: 'yemek', ad: 'Yemekler' },
  { k: 'servis', ad: 'Servis' },
  { k: 'degerler', ad: 'Değerler Eğitimi' },
] as const;
export type Konu = (typeof KONULAR)[number]['k'];
export const konuAd = (k: string) => KONULAR.find((x) => x.k === k)?.ad || k;

export const saatYazi = (s: number) => `${String(s).padStart(2, '0')}:00`;
export const saatAraligi = (s: number) => `${saatYazi(s)} – ${saatYazi(s + 1)}`;

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
/** "12 Aralık Cumartesi" */
export function toplantiGunu(ymd: string): string {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return `${d} ${AYLAR[m - 1]} ${GUNLER[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
}
/** Kapanış Türkiye saatiyle: "11 Aralık Cuma 19:00" */
export function kapanisYazi(iso: string): string {
  const t = new Date(iso);
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(t);
  const g = (k: string) => p.find((x) => x.type === k)?.value || '';
  return `${toplantiGunu(`${g('year')}-${g('month')}-${g('day')}`)} ${g('hour')}:${g('minute')}`;
}
/** Ad baş harfleri: "Ahmet Can Yılmaz" → "A.C.Y." (pano dar) */
export const basHarf = (ad: string) =>
  ad
    .trim()
    .split(/\s+/)
    .map((p) => `${p.charAt(0).toLocaleUpperCase('tr')}.`)
    .join('');

// ---------------------------------------------------------------------------- Aşama 411: gönderim metinleri
// Sunucudaki kopyası api/_veli.js (tests/veliArama.test.ts ikisini birlikte sınar).
/** Saatin okunuşuna göre ek: 09:00'da, 10:00'da, 11:00'de, 13:00'te, 20:00'de */
export function saatEki(saat: number): string {
  const h = saat % 24;
  if (h % 10 === 0) return h === 20 ? 'de' : 'da';
  return ({ 1: 'de', 2: 'de', 3: 'te', 4: 'te', 5: 'te', 6: 'da', 7: 'de', 8: 'de', 9: 'da' } as Record<number, string>)[h % 10];
}
/** Mustafa'nın hazır hatırlatma metni (öğrenci adı ve puan yok) */
export const randevuHatirlatmaMetni = (tarih: string, saat: number) =>
  `Değerli velimiz, ${toplantiGunu(tarih)} günü saat ${saatYazi(saat)}'${saatEki(saat)} aldığınız veli toplantısı randevusunu hatırlatmak isteriz.`;
export const randevuDavetMetni = (tarih: string) =>
  `Değerli velimiz, ${toplantiGunu(tarih)} günü yapılacak veli toplantımız için randevu saatinizi aşağıdaki bağlantıdan seçebilirsiniz.`;
/** WhatsApp mesajı (öğretmenin kendi WhatsApp'ında açılır): metin + bağlantı */
export const whatsappMesaji = (metin: string, url: string, kapanis?: string) => `${metin}\n${url}${kapanis ? `\nSon gün: ${kapanis}` : ''}`;
/** WhatsApp bağlantısı: Türkiye numarası +90'a çevrilir; numara çözülemezse numarasız (kişi seçilir) */
export function whatsappUrl(tel: string, mesaj: string): string {
  let r = tel.replace(/\D/g, '');
  if (r.length === 11 && r.startsWith('0')) r = `90${r.slice(1)}`;
  else if (r.length === 10 && r.startsWith('5')) r = `90${r}`;
  const ok = r.length >= 11 && r.length <= 15;
  return `https://api.whatsapp.com/send?${ok ? `phone=${r}&` : ''}text=${encodeURIComponent(mesaj)}`;
}

export interface GonderimVelisi {
  sira: number;
  yakinlik: string;
  ad: string;
  tel: string;
  /** e-postası kayıtlı mı (adres ekrana gelmez) */
  eposta: boolean;
}
export interface GonderimOgrenci {
  id: string;
  ad: string;
  /** Aşama 414: satır rengi */
  cinsiyet?: import('./veliArama').Cinsiyet;
  no: string;
  davet_id: string | null;
  saat: number | null;
  /** Aşama 474 */
  katilmayacak?: boolean;
  veliler: GonderimVelisi[];
  gonderimler: Array<{ veli_sira: number; tur: 'davet' | 'hatirlatma'; kanal: 'eposta' | 'whatsapp'; durum: string; at: string }>;
}
/** Velinin son davet / hatırlatma zamanı (yoksa null) */
export function sonGonderim(o: GonderimOgrenci, sira: number, tur: 'davet' | 'hatirlatma'): string | null {
  const g = o.gonderimler.find((x) => x.veli_sira === sira && x.tur === tur && x.durum === 'gonderildi');
  return g ? g.at : null;
}

// ---------------------------------------------------------------------------- Aşama 412: öğretmen masası
export interface MasaOgrenci {
  id: string;
  ad: string;
  /** Aşama 414: satır rengi */
  cinsiyet?: import('./veliArama').Cinsiyet;
  no: string;
  class_id: string;
  saat: number | null;
  /** Aşama 474 */
  katilmayacak?: boolean;
  /** Aşama 476 */
  telefonla?: boolean;
  veliler: string[];
  /** yalnız bu öğretmenin notu (başkasınınki hiç gelmez) */
  not: import('./veliArama').AramaKaydi | null;
}
export interface Masa {
  acik: boolean;
  bitti_at: string | null;
  siniflar: Array<{ id: string; ad: string }>;
  ogrenciler: MasaOgrenci[];
}
export interface ToplantiDurum {
  siniflar: Array<{ id: string; ad: string; ogrenci: number; randevulu: number; gelen: number }>;
  ogretmenler: Array<{ ad: string; gorusme: number; bitti_at: string | null }>;
}
/** Masa sekmesi: toplantı günü ve sonraki 7 gün (Türkiye saati) · Aşama 621: ertesi gün → 7 gün (sql/621 ile aynı) */
export const MASA_GUN = 7;
export const masaGunu = (t: Toplanti, bugun: string) => t.durum === 'acik' && bugun >= t.tarih && bugun <= gunSonra(t.tarih, MASA_GUN);
function gunSonra(ymd: string, n: number) {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------- Aşama 411: SMS önizlemesi (sunucu: api/_veli.js)
const TR_ASCII: Record<string, string> = { ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U', â: 'a', Â: 'A', î: 'i', Î: 'I', û: 'u', Û: 'U' };
export const asciiTr = (s: string) => s.replace(/[çÇğĞıİöÖşŞüÜâÂîÎûÛ]/g, (c) => TR_ASCII[c]);
/** "11 Aralık 19:00" (Türkiye saati) */
export function kapanisKisa(iso: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const g = (k: string) => p.find((x) => x.type === k)?.value || '';
  return `${Number(g('day'))} ${AYLAR[Number(g('month')) - 1]} ${g('hour')}:${g('minute')}`;
}
export const randevuDavetSms = (tarih: string, url: string, kapanisIso: string) =>
  asciiTr(`Veli toplantisi ${toplantiGunu(tarih)}. Saat secin: ${url} Son gun ${kapanisKisa(kapanisIso)}`);
export const randevuHatirlatmaSms = (tarih: string, saat: number) => asciiTr(randevuHatirlatmaMetni(tarih, saat));
