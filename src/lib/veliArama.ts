// ============================================================================
// Aşama 408: aylık veli araması — saf hesaplar (ekran ve test aynı kuralı kullanır).
//  Satırın durumu yalnız sunucudan gelen o ayki kayıtlardan çıkar; ekran kendi başına sayı uydurmaz.
// ============================================================================
import { altSayfaIste } from './useHistoryState';
import { VELI_SEKME_ANAHTARI } from './veliSekme';

export type AramaSonucu = 'gorusuldu' | 'gorusulemedi';
export type YonlendirmeHedefi = 'idare' | 'rehberlik';

export interface VeliKisi {
  /** student_contacts.parents içindeki sıra (0'dan) */
  sira: number;
  yakinlik: string;
  ad: string;
  /** yalnız rakam ve + */
  tel: string;
  /** Aşama 475: bu numara "hatalı" bildirildi (numara değişince kalkar) */
  hatali?: boolean;
}
export interface AramaKaydi {
  id: string;
  student_id: string;
  class_id: string;
  ay: string;
  durum: AramaSonucu;
  gorusulen: string;
  veli_sira: number | null;
  notu: string;
  tekrar_tarihi: string | null;
  created_at: string;
  updated_at: string;
  duzeltilir: boolean;
  yonlendirme: Array<{ hedef: YonlendirmeHedefi; goruldu: boolean; yanit?: string | null; yanit_at?: string | null; yanitlayan?: string | null }>;
  /** Aşama 409: idare / rehberlik görünümünde kaydı yazan öğretmen */
  ogretmen_ad?: string;
  /** Aşama 412: 'arama' | 'toplanti' */
  kaynak?: 'arama' | 'toplanti';
  /** Aşama 414: toplantı masasında velinin memnun / şikâyetçi olduğu konular */
  memnun?: string[];
  sikayet?: string[];
  /** Aşama 475 */
  konular?: string[];
  takip_tarihi?: string | null;
  numara_hatali?: boolean;
}
export interface AramaOgrenci {
  id: string;
  ad: string;
  /** Aşama 414: öğrenci cinsiyeti (satır rengi); yazılmamışsa null */
  cinsiyet?: Cinsiyet;
  no: string;
  class_id: string;
  veliler: VeliKisi[];
  /** bu ayki kendi kayıtları, eskiden yeniye */
  kayitlar: AramaKaydi[];
}
export interface AramaListesi {
  ay: string;
  bugun: string;
  siniflar: Array<{ id: string; ad: string }>;
  ogrenciler: AramaOgrenci[];
}

/** Ekrandaki durum: önce bugün (ya da günü geçmiş) tekrar aranacaklar, sonra aranmayanlar */
export type SatirDurumu = 'tekrar_bugun' | 'aranmadi' | 'tekrar' | 'gorusuldu';
const SIRA: Record<SatirDurumu, number> = { tekrar_bugun: 0, aranmadi: 1, tekrar: 2, gorusuldu: 3 };

export function satirDurumu(o: AramaOgrenci, bugun: string): { tur: SatirDurumu; son: AramaKaydi | null } {
  const son = o.kayitlar.length ? o.kayitlar[o.kayitlar.length - 1] : null;
  const gorusulen = [...o.kayitlar].reverse().find((k) => k.durum === 'gorusuldu');
  if (gorusulen) return { tur: 'gorusuldu', son: gorusulen };
  if (son?.durum === 'gorusulemedi' && son.tekrar_tarihi) return { tur: son.tekrar_tarihi <= bugun ? 'tekrar_bugun' : 'tekrar', son };
  return { tur: 'aranmadi', son: null };
}

export function aramaOzeti(ogrenciler: AramaOgrenci[], bugun: string) {
  const o = { toplam: ogrenciler.length, gorusuldu: 0, gorusulemedi: 0, aranmadi: 0, bugun: 0 };
  for (const x of ogrenciler) {
    const t = satirDurumu(x, bugun).tur;
    if (t === 'gorusuldu') o.gorusuldu++;
    else if (t === 'aranmadi') o.aranmadi++;
    else {
      o.gorusulemedi++;
      if (t === 'tekrar_bugun') o.bugun++;
    }
  }
  return o;
}

/** Sınıf sırası korunur; sınıf içinde önce yapılacaklar, sonra numara */
export function aramaSirala(ogrenciler: AramaOgrenci[], bugun: string, sinifSirasi: string[]): AramaOgrenci[] {
  const sinif = new Map(sinifSirasi.map((id, i) => [id, i]));
  const no = (s: string) => (/^\d+$/.test(s) ? Number(s) : Number.MAX_SAFE_INTEGER);
  return [...ogrenciler].sort(
    (a, b) =>
      (sinif.get(a.class_id) ?? 99) - (sinif.get(b.class_id) ?? 99) ||
      SIRA[satirDurumu(a, bugun).tur] - SIRA[satirDurumu(b, bugun).tur] ||
      no(a.no) - no(b.no) ||
      a.ad.localeCompare(b.ad, 'tr')
  );
}

/** tel: bağlantısı (Türkiye numarası +90'a çevrilir; çözülemeyen boş döner) */
export function telBaglantisi(tel: string): string {
  const d = tel.replace(/[^\d+]/g, '');
  const r = d.replace(/\D/g, '');
  if (d.startsWith('+') && r.length >= 10) return `tel:+${r}`;
  if (r.length === 12 && r.startsWith('90')) return `tel:+${r}`;
  if (r.length === 11 && r.startsWith('0')) return `tel:+90${r.slice(1)}`;
  if (r.length === 10 && r.startsWith('5')) return `tel:+90${r}`;
  return r.length >= 7 ? `tel:${r}` : '';
}

/** Ekranda kısaltılmış numara: "0532 ••• •• 18" (tahtaya yansıtılırken numara açık görünmesin) */
export function telKisa(tel: string): string {
  let r = tel.replace(/\D/g, '');
  if (r.length === 12 && r.startsWith('90')) r = r.slice(2);
  if (r.length === 10) r = `0${r}`;
  return r.length >= 7 ? `${r.slice(0, 4)} ••• •• ${r.slice(-2)}` : tel;
}

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const AY_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const ymdParca = (ymd: string) => ymd.slice(0, 10).split('-').map(Number);

export const ayAdi = (ay: string) => AYLAR[ymdParca(ay)[1] - 1] || '';

// Aşama 621: ay gezinmesi (öğretmen ve idare aynı kural) · 'YYYY-MM-01' ± n ay
export function ayKaydir(ay: string, n: number): string {
  const [y, m] = ay.slice(0, 7).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
}
/** Aşama 621: geçmiş aylar en çok 11 ay geriye (bu ay + 11 = son 12 ay) */
export const AY_GERI = 11;

/** Aşama 621: "Kaydet ve sıradaki" — listede bu öğrenciden sonraki ilk aranacak öğrenci (yoksa baştan; yoksa null) */
export function sonrakiAranacak(liste: AramaOgrenci[], simdiki: string, bugun: string): AramaOgrenci | null {
  const i = liste.findIndex((o) => o.id === simdiki);
  const sira = i < 0 ? liste : [...liste.slice(i + 1), ...liste.slice(0, i)];
  return sira.find((o) => o.id !== simdiki && satirDurumu(o, bugun).tur !== 'gorusuldu') || null;
}

/** Aşama 621: eğitim yılı dönemleri (1. dönem Eylül–Ocak, 2. dönem Şubat–Ağustos); toplantının dönemi tarihinden */
export type Donem = 1 | 2;
export function donemBul(ymd: string): { yil: number; donem: Donem } {
  const [y, m] = ymdParca(ymd);
  if (m >= 9) return { yil: y, donem: 1 };
  if (m === 1) return { yil: y - 1, donem: 1 };
  return { yil: y - 1, donem: 2 };
}
export function donemAraligi(yil: number, donem: Donem): { bas: string; bit: string } {
  return donem === 1 ? { bas: `${yil}-09-01`, bit: `${yil + 1}-01-31` } : { bas: `${yil + 1}-02-01`, bit: `${yil + 1}-08-31` };
}
export const donemAdi = (yil: number, donem: Donem) => `${yil}–${yil + 1} · ${donem}. dönem`;

export function gunEkle(ymd: string, n: number): string {
  const [y, m, d] = ymdParca(ymd);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export function haftaGunu(ymd: string): number {
  const [y, m, d] = ymdParca(ymd);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
/** Bugünden sonraki ilk pazartesi */
export const gelecekPazartesi = (bugun: string) => gunEkle(bugun, ((8 - haftaGunu(bugun)) % 7) || 7);

/** "1 Aralık Salı" */
export function gunYazi(ymd: string): string {
  const [, m, d] = ymdParca(ymd);
  return `${d} ${AYLAR[m - 1]} ${GUNLER[haftaGunu(ymd)]}`;
}
/** "3 Ara" */
export function kisaGun(ymd: string): string {
  const [, m, d] = ymdParca(ymd);
  return `${d} ${AY_KISA[m - 1]}`;
}
/** Kayıt zamanı Türkiye saatiyle: "30 Kas 14:32" */
export function kayitZamani(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const p = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).formatToParts(t);
  const g = (k: string) => p.find((x) => x.type === k)?.value || '';
  return `${g('day')} ${g('month').replace('.', '')} ${g('hour')}:${g('minute')}`;
}

/** Ayın son günü kalan gün sayısı (bugün dahil değil) */
export function aySonunaGun(bugun: string): number {
  const [y, m, d] = ymdParca(bugun);
  return new Date(Date.UTC(y, m, 0)).getUTCDate() - d;
}

/** "Kiminle görüştünüz" seçenekleri: önce öğrencinin kayıtlı velilerinin yakınlığı, sonra sık olanlar */
export function gorusulenSecenekleri(veliler: VeliKisi[]): string[] {
  const out: string[] = [];
  for (const v of [...veliler.map((x) => x.yakinlik), 'Anne', 'Baba', 'Bakıcı', 'Vasi']) {
    const t = v.trim();
    if (t && !out.some((x) => x.toLocaleLowerCase('tr') === t.toLocaleLowerCase('tr'))) out.push(t);
  }
  return [...out, 'Diğer'];
}

// ---------------------------------------------------------------------------- Aşama 409: özet, okul geneli, yönlendirilenler
/** veli_ozet(): ana sayfalar ve sayfa başlığı için tek kaynak (sql/409). Bölümü olmayan alan null gelir. */
export interface VeliOzet {
  ay: string;
  bugun: string;
  ogretmen: { siniflar: string; toplam: number; gorusuldu: number; gorusulemedi: number; aranmadi: number; bugun_tekrar: number } | null;
  idare: { toplam: number; gorusuldu: number; sinif: number; geride: Array<{ ad: string; oran: number }> } | null;
  gelen: {
    yeni: number;
    son: number;
    liste: Array<{ id: string; hedef: YonlendirmeHedefi; ogrenci: string; sinif: string; ogretmen: string; created_at: string }>;
  } | null;
  hedefler: YonlendirmeHedefi[];
}
export interface OkulSinifi {
  class_id: string;
  ad: string;
  ogretmen_ad: string;
  toplam: number;
  gorusuldu: number;
  gorusulemedi: number;
  aranmadi: number;
  yonlendirilen: number;
}
export interface SinifKaydiOgrenci {
  id: string;
  ad: string;
  no: string;
  durum: SatirDurumu;
  kayitlar: AramaKaydi[];
}
export interface Yonlendirilen {
  id: string;
  hedef: YonlendirmeHedefi;
  goruldu: boolean;
  goruldu_at: string | null;
  goren_ad: string;
  created_at: string;
  ogrenci: { id: string; ad: string; no: string; sinif: string };
  gorusme: AramaKaydi;
}

/** Sayfanın alt görünümleri: kendi sınıfı · okul geneli (idare) · size yönlendirilenler (idare + rehberlik) */
export type VeliGorunum = 'sinifim' | 'okul' | 'gelen';
export function veliGorunumleri(o: VeliOzet | null): VeliGorunum[] {
  if (!o) return [];
  return [o.ogretmen && 'sinifim', o.idare && 'okul', o.hedefler?.length && 'gelen'].filter(Boolean) as VeliGorunum[];
}
/** Ana sayfadan "Aç" ile gelinince açılacak alt sayfa (Aşama 462: menüyle aynı anahtar, lib/veliSekme.ts) */
export function veliGorunumIste(g: VeliGorunum | 'masa'): void {
  altSayfaIste(VELI_SEKME_ANAHTARI, g);
}
/** Yüzde (0–100, tam sayı); toplam 0 ise 0 */
export const oran = (n: number, toplam: number) => (toplam > 0 ? Math.round((100 * n) / toplam) : 0);
/** "Gamze Aksoy" → "G. Aksoy" (dar sütun) */
export function kisaAd(ad: string): string {
  const p = ad.trim().split(/\s+/);
  return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(' ')}` : ad.trim();
}

// ---------------------------------------------------------------------------- Aşama 414: veli satırı rengi
// Mustafa (30 Kas): aranacak / davet gidecek velinin satırı kız öğrencide turuncu, erkek öğrencide yeşil; iş bitince gri.
//  Aylık arama: "Görüşüldü" kaydı yazılınca · Randevu: davet gidince · Masa: kim katıldı seçilip kaydedilince.
//  Cinsiyet yazılmamışsa renk yok (yalnız bitince gri). Görünüm index.css .veli-satir.
export type Cinsiyet = 'K' | 'E' | null;
export type VeliRenk = 'kiz' | 'erkek' | 'tamam' | '';
export function veliRenk(cinsiyet: Cinsiyet | undefined, tamam: boolean): VeliRenk {
  if (tamam) return 'tamam';
  return cinsiyet === 'K' ? 'kiz' : cinsiyet === 'E' ? 'erkek' : '';
}
export function veliRenkSinif(cinsiyet: Cinsiyet | undefined, tamam: boolean): string {
  const r = veliRenk(cinsiyet, tamam);
  return r ? `veli-satir veli-${r}` : '';
}

// ---------------------------------------------------------------------------- Aşama 475: görüşme konuları (sql/475 ile aynı sıra)
export const GORUSME_KONULARI: ReadonlyArray<{ k: string; ad: string }> = [
  { k: 'akademik', ad: 'Akademik' },
  { k: 'devamsizlik', ad: 'Devamsızlık' },
  { k: 'davranis', ad: 'Davranış' },
  { k: 'saglik', ad: 'Sağlık' },
  { k: 'rehberlik', ad: 'Rehberlik' },
  { k: 'olumlu', ad: 'Olumlu bildirim' },
];
export const gorusmeKonuAd = (k: string) => GORUSME_KONULARI.find((x) => x.k === k)?.ad || k;
/** Aşama 475: öğrencinin kısa durumu (son 30 gün; yalnız açık bölümler) */
export interface OgrenciKisa {
  devamsiz?: number;
  odev_eksik?: number;
  deneme?: { ad: string; net: number | null } | null;
}
export function kisaDurumYazi(d: OgrenciKisa | null): string {
  if (!d) return '';
  const p: string[] = [];
  if (d.devamsiz !== undefined) p.push(d.devamsiz ? `${d.devamsiz} derste yok` : 'devamsızlık yok');
  if (d.odev_eksik !== undefined) p.push(d.odev_eksik ? `${d.odev_eksik} ödev teslim edilmedi` : 'eksik ödev yok');
  if (d.deneme) p.push(`son deneme ${d.deneme.net === null || d.deneme.net === undefined ? '—' : String(Math.round(Number(d.deneme.net) * 100) / 100).replace('.', ',')} net`);
  return p.join(' · ');
}

