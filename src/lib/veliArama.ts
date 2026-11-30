// ============================================================================
// Aşama 408: aylık veli araması — saf hesaplar (ekran ve test aynı kuralı kullanır).
//  Satırın durumu yalnız sunucudan gelen o ayki kayıtlardan çıkar; ekran kendi başına sayı uydurmaz.
// ============================================================================

export type AramaSonucu = 'gorusuldu' | 'gorusulemedi';
export type YonlendirmeHedefi = 'idare' | 'rehberlik';

export interface VeliKisi {
  /** student_contacts.parents içindeki sıra (0'dan) */
  sira: number;
  yakinlik: string;
  ad: string;
  /** yalnız rakam ve + */
  tel: string;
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
  yonlendirme: Array<{ hedef: YonlendirmeHedefi; goruldu: boolean }>;
}
export interface AramaOgrenci {
  id: string;
  ad: string;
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
