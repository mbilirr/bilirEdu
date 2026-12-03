// ============================================================================
// Aşama 456: TALEPLER — ortak tür, biçim ve metin yardımcıları (ekran + ana sayfa kartı aynı yerden okur).
// Talep: öğretmenin idareye yazdığı satın alma, arıza, ders çalışması, etkinlik, gezi ya da diğer isteği.
// Satın alma ve arıza onaylanınca satın alma birimine gider (e-posta otomatik; WhatsApp tek tık).
// ============================================================================

export type TalepTur = 'satin_alma' | 'ariza' | 'ders' | 'etkinlik' | 'gezi' | 'diger';
export type TalepDurum = 'bekliyor' | 'onaylandi' | 'reddedildi' | 'tamamlandi' | 'iptal'; // Aşama 485: iptal = yazan geri çekti

export type TalepOncelik = 'normal' | 'acil'; // Aşama 487: acil yalnız arıza talebinde
export interface TalepEk {
  yol: string;
  ad: string;
  tip: string;
  boyut: number;
}

export interface TalepNot {
  k: 'i' | 'o'; // Aşama 488: i = idarenin sorusu, o = yazanın yanıtı
  uid: string;
  ad: string;
  m: string;
  t: string;
}

export interface TalepUrun {
  ad: string;
  adet: number;
  not: string;
}

export interface Talep {
  id: string;
  tur: TalepTur;
  baslik: string;
  aciklama: string;
  yer: string;
  tarih: string | null;
  urunler: TalepUrun[];
  eden_ad: string;
  zumre: string;
  alici_ad: string;
  oncelik: TalepOncelik; // Aşama 487
  ekler: TalepEk[]; // Aşama 487: en çok 3 dosya (depo 'talep-ekleri')
  notlar: TalepNot[]; // Aşama 488: bilgi iste / yanıtla akışı (en çok 20)
  bilgi_bekliyor: boolean; // Aşama 488: son not idarenin sorusu, yanıt bekleniyor
  teslim_at: string | null; // Aşama 488: yazan "teslim aldım" dedi
  alici_id: string; // Aşama 486: devretme listesinde mevcut alıcı çıkarılır
  bekleme_gun: number | null; // Aşama 486: bekleyen talepte hafta içi gün sayısı; karar verilmişse null
  durum: TalepDurum;
  karar_ad: string;
  karar_notu: string;
  karar_at: string | null;
  birim_at: string | null;
  birim_kanal: '' | 'eposta' | 'whatsapp';
  tamam_ad: string;
  tamam_at: string | null;
  created_at: string;
  benim: boolean;
  karar_verebilir: boolean;
  tamamlanabilir: boolean;
}

export interface TalepAlici {
  id: string;
  ad: string;
  rol: string;
}

export interface TalepOzet {
  idare: boolean;
  gelen: null | { bekleyen: number; tamamlanacak: number; toplam?: number /* Aşama 465 */; son: Array<{ id: string; tur: TalepTur; baslik: string; eden_ad: string; created_at: string; bekleme_gun?: number /* Aşama 486 */; oncelik?: TalepOncelik /* Aşama 487 */ }> };
  benim: { acik: number };
}

export interface TalepAyar {
  birim_ad: string;
  birim_eposta: string;
  birim_telefon: string;
  otomatik: boolean;
}

export const TALEP_TURLERI: Array<{ id: TalepTur; ad: string; ipucu: string }> = [
  { id: 'satin_alma', ad: 'Satın alma', ipucu: 'Okul için almak istediğiniz ürünler' },
  { id: 'ariza', ad: 'Arıza', ipucu: 'Bozuk tahta, projeksiyon, kırık sıra…' },
  { id: 'ders', ad: 'Ders çalışması', ipucu: 'Dersi bahçede ya da başka yerde işlemek' },
  { id: 'etkinlik', ad: 'Etkinlik', ipucu: 'Sergi, gösteri, kutlama…' },
  { id: 'gezi', ad: 'Gezi', ipucu: 'Okul dışı gezi ya da ziyaret' },
  { id: 'diger', ad: 'Diğer', ipucu: 'Başka bir istek ya da öneri' },
];

export const turAdi = (t: TalepTur): string => TALEP_TURLERI.find((x) => x.id === t)?.ad || 'Talep';

/** Satın alma birimine giden türler (onaylanınca) */
export const birimeGiderMi = (t: TalepTur): boolean => t === 'satin_alma' || t === 'ariza';

export const DURUM_AD: Record<TalepDurum, string> = {
  bekliyor: 'Onay bekliyor',
  onaylandi: 'Onaylandı',
  reddedildi: 'Reddedildi',
  tamamlandi: 'Tamamlandı',
  iptal: 'Geri çekildi',
};

/** Durum rozeti (ui-chip tonu) */
export const DURUM_TON: Record<TalepDurum, string> = {
  bekliyor: 'ui-chip-warning',
  onaylandi: 'ui-chip-success',
  reddedildi: 'ui-chip-danger',
  tamamlandi: 'ui-chip-info',
  iptal: 'ui-chip-neutral',
};

/** Onaylı satın alma / arıza talebinde bir sonraki adım (idare ekranında satır altı) */
export function sonrakiAdim(t: Talep): string {
  if (t.durum === 'bekliyor') return 'Karar bekliyor';
  if (t.durum === 'reddedildi') return 'Reddedildi';
  if (t.durum === 'iptal') return 'Talep eden geri çekti'; // Aşama 485
  if (t.durum === 'tamamlandi') return `${t.tur === 'satin_alma' ? 'Ürünler alındı' : 'Arıza giderildi'}${t.teslim_at ? ' · teslim alındı' : ''}`;
  if (!birimeGiderMi(t.tur)) return 'Onaylandı';
  return t.birim_at ? (t.tur === 'satin_alma' ? 'Birime iletildi · alım bekleniyor' : 'Birime iletildi · giderilmesi bekleniyor') : 'Birime henüz iletilmedi';
}

const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
/** 12 Ara 14:30 (Türkiye saati) */
export function talepZamani(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${Number(p.day)} ${AYLAR[Number(p.month) - 1]} ${p.hour}:${p.minute}`;
}
/** 12 Aralık 2026 (yalnız gün) */
export function talepGunu(gun: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(gun || '');
  if (!m) return '';
  return `${Number(m[3])} ${AYLAR[Number(m[2]) - 1]} ${m[1]}`;
}

/** "Ayşe Yılmaz" → "Ayşe Y." (ana sayfa satırında kısa gösterim; tam ad title'da) */
export function talepKisaAd(ad: string): string {
  const p = (ad || '').trim().split(/\s+/);
  if (p.length < 2) return p[0] || '';
  return `${p.slice(0, -1).join(' ')} ${p[p.length - 1][0].toLocaleUpperCase('tr')}.`;
}

export const urunSatiri = (u: TalepUrun): string => `${u.adet} adet ${u.ad}${u.not ? ` (${u.not})` : ''}`;

/** WhatsApp numarası: Türkiye numarasını uluslararası biçime çevirir; geçersizse boş */
export function whatsappNumara(tel: string): string {
  const d = (tel || '').replace(/[^0-9]/g, '');
  if (d.length === 10 && d.startsWith('5')) return `90${d}`;
  if (d.length === 11 && d.startsWith('05')) return `9${d}`;
  if (d.length === 12 && d.startsWith('90')) return d;
  return d.length >= 11 && d.length <= 15 ? d : '';
}

/** Satın alma birimine gidecek mesaj (e-postadaki cümleyle aynı; WhatsApp tek tık için) */
export function birimMesaji(t: Talep, kurumAdi: string, onaylayan: string): string {
  const kimden = `${kurumAdi ? `${kurumAdi} ` : ''}${t.zumre ? `${t.zumre} zümresinden ` : ''}${t.eden_ad} öğretmenimizin`;
  const baslik =
    t.tur === 'satin_alma'
      ? `Satın alma birimine: ${kimden} ihtiyacı olan aşağıdaki ürünlerin alınması rica olunur.`
      : `Birime: ${kimden} bildirdiği aşağıdaki arızanın giderilmesi rica olunur.`;
  const satirlar = [baslik, '', `Talep: ${t.baslik}`];
  if (t.yer) satirlar.push(`Yer: ${t.yer}`);
  if (t.urunler.length) satirlar.push('', ...t.urunler.map((u) => `• ${urunSatiri(u)}`));
  if (t.aciklama) satirlar.push('', t.aciklama.slice(0, 400));
  satirlar.push('', `Onaylayan: ${onaylayan}`);
  return satirlar.join('\n');
}

/** Aşama 486: "N gündür bekliyor" rozeti; 3 iş gününden azsa boş */
export const beklemeYazi = (gun: number | null | undefined): string => (gun != null && gun >= 3 ? `${gun} gündür bekliyor` : '');

/** Aşama 488: bilgi sorusu / yanıt / yeniden açma notu için sınırlar (SQL talep_not_ekle ile aynı) */
export const NOT_SINIR = { min: 3, en: 500 } as const;

/** Aşama 488: gezi okul içi onaydır; il / ilçe MEM izni ayrıca alınır (mevzuat süresi resmî kaynaktan teyit edilmelidir) */
export const GEZI_NOTU = 'Okul içi onaydır; il/ilçe MEM izni ayrıca alınır.';
export const GEZI_ONCEDEN_GUN = 15;

/** Aşama 488: gezi tarihi bugünden {GEZI_ONCEDEN_GUN} günden yakınsa uyarı metni; değilse boş. bugun / tarih: YYYY-AA-GG */
export function geziUyari(tarih: string, bugun: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih) || !/^\d{4}-\d{2}-\d{2}$/.test(bugun)) return '';
  const fark = Math.round((Date.parse(`${tarih}T00:00:00Z`) - Date.parse(`${bugun}T00:00:00Z`)) / 86400000);
  return fark < GEZI_ONCEDEN_GUN ? `Gezi planı en az ${GEZI_ONCEDEN_GUN} gün önce verilmeli; seçtiğiniz tarihe ${Math.max(fark, 0)} gün var.` : '';
}

/** Aşama 498: kurumun yer / derslik listesi sınırları (SQL talep_yer_yaz ile aynı) */
export const YER_LISTE = { en: 300, ad: 40 } as const;

/** Aşama 498: ayar kutusundaki metni (her satıra bir yer; Excel sütunu yapıştırılabilir) listeye çevirir.
 *  Boşluklar sadeleşir, boş satır atılır, aynı ad (büyük/küçük harf farkı) bir kez kalır, ilk yazılan korunur. */
export function yerListesiCoz(metin: string): string[] {
  const gorulen = new Set<string>();
  const out: string[] = [];
  for (const ham of (metin || '').split(/[\r\n\t;]+/)) {
    const ad = ham.replace(/\s+/g, ' ').trim();
    if (!ad) continue;
    const k = ad.toLocaleLowerCase('tr');
    if (gorulen.has(k)) continue;
    gorulen.add(k);
    out.push(ad);
  }
  return out;
}

/** Aşama 485: red için en az bu kadar harflik gerekçe (SQL talep_karar ile aynı) */
export const RED_GEREKCE_MIN = 3;

export const TALEP_SINIR = { baslik: 120, aciklama: 2000, yer: 80, urun: 30, urunAd: 120, urunNot: 120, adet: 9999 } as const;
