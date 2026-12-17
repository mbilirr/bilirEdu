// ============================================================================
// Aşama 753: BURSLULUK — ortak tipler ve sabitler (sql/753 burs_* işlevlerinin döndürdüğü biçim).
//  Kişisel veri sınırı (MEB ÖÖKGM 21.11.2024): ad soyad, okul, sınıf, veli adı ve iletişimi. Fotoğraf, TC, adres yok.
// ============================================================================

export type BursSinavTur = 'kurum' | 'iokbs';
export type BursDurum = 'taslak' | 'yayinda' | 'degerlendirildi' | 'kapandi';
export type BursPuanYontemi = 'dogru' | 'dyd3';
export type BursEsitlik = 'acik_uclu' | 'idare';

/** Burs dilimi: sıra aralığı (her düzeyde ayrı sıralanır) → oran; kapsam ve süre MEB yazısı gereği açık yazılır */
export interface BursDilim {
  bas: number;
  bit: number;
  oran: number;
  kapsam: string;
  sure: string;
}

/** İOKBS takviminin tarihleri (yıl yıl değişir; idare girer) */
export interface IokbsTarihler {
  basvuru_bas?: string;
  basvuru_bit?: string;
  okul_onay?: string;
  sinav?: string;
  sonuc?: string;
}

export interface BursSayilar {
  aday: number;
  kurum: number;
  salon: number;
  yerlesen: number;
  geldi: number;
  puanli: number;
  kvkksiz: number;
  iokbs: number;
}

export interface BursSinav {
  id: string;
  tur: BursSinavTur;
  ad: string;
  yil: string;
  tarih: string | null;
  saat: string | null;
  sure_dk: number | null;
  bina: string;
  duzeyler: number[];
  valilik_tarih: string | null;
  valilik_sayi: string;
  kurallar: string;
  puan_yontemi: BursPuanYontemi;
  esitlik: BursEsitlik;
  dilimler: BursDilim[];
  iokbs: IokbsTarihler;
  durum: BursDurum;
  created_at: string;
  updated_at: string;
  sayi: BursSayilar;
}

export const DURUM_AD: Record<BursDurum, string> = {
  taslak: 'Taslak',
  yayinda: 'Yayında',
  degerlendirildi: 'Değerlendirildi',
  kapandi: 'Kapandı',
};

export const YONTEM_AD: Record<BursPuanYontemi, string> = {
  dogru: 'Doğru sayısı',
  dyd3: 'Doğru − yanlış ÷ 3',
};

export const ESITLIK_AD: Record<BursEsitlik, string> = {
  acik_uclu: 'Açık uçlu puanı',
  idare: 'İdare karar verir',
};

/** Bursluluk sınavı yapılabilen düzeyler (MEB: ilkokulda bursluluk sınavı yapılmaz; 4. sınıf uyarı ile seçilebilir) */
export const DUZEYLER = [4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

/** Belgedeki varsayılan sınav kuralları (kurum değiştirebilir) */
export const VARSAYILAN_KURALLAR = [
  'Sınavdan 30 dakika önce binada olun; ilk 15 dakikadan sonra salona alınmaz.',
  'Kimlik belgenizi ve bu giriş belgesini yanınızda getirin.',
  'Telefon, saat ve çanta salona alınmaz.',
  'Kurşun kalem ve silgi yanınızda olsun.',
  'Sınav ücretsizdir; sonuç yalnız veliye iletilir.',
].join('\n');

export const bosSinav = (tur: BursSinavTur = 'kurum'): Omit<BursSinav, 'id' | 'created_at' | 'updated_at' | 'sayi'> => ({
  tur,
  ad: '',
  yil: egitimYili(new Date()),
  tarih: null,
  saat: tur === 'kurum' ? '10:00' : null,
  sure_dk: tur === 'kurum' ? 100 : null,
  bina: '',
  duzeyler: [],
  valilik_tarih: null,
  valilik_sayi: '',
  kurallar: tur === 'kurum' ? VARSAYILAN_KURALLAR : '',
  puan_yontemi: 'dogru',
  esitlik: 'acik_uclu',
  dilimler: tur === 'kurum' ? [{ bas: 1, bit: 1, oran: 100, kapsam: 'Öğrenim ücreti', sure: '1 eğitim yılı' }] : [],
  iokbs: {},
  durum: 'taslak',
});

/** Eğitim yılı: 15 Ağustos'tan sonra yeni yıl (akademik takvim 727 ile aynı sınır) */
export function egitimYili(d: Date): string {
  const y = d.getFullYear();
  const yeni = d.getMonth() > 7 || (d.getMonth() === 7 && d.getDate() >= 15);
  return yeni ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

/** "2027-01-17" → "17 Ocak 2027 Pazar" */
export function tarihYaz(t: string | null | undefined, gun = true): string {
  if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return '';
  const [y, m, g] = t.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, g));
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', ...(gun ? { weekday: 'long' } : {}), timeZone: 'UTC' });
}

/** Aday (kurum öğrencisi ya da dış aday). Kurum öğrencisinde veli iletişimi kopyalanmaz (bildirimde kayıtlı veliden okunur). */
export interface BursAday {
  id: string;
  aday_no: string;
  student_id: string | null;
  ad_soyad: string;
  okul: string;
  duzey: number;
  sinif: string | null;
  veli_ad: string;
  veli_tel: string;
  veli_eposta: string;
  kvkk_at: string | null;
  salon_id: string | null;
  salon: string | null;
  sira: number | null;
  geldi_at: string | null;
  puan: number | null;
  sira_no: number | null;
  karar_oran: number | null;
  sonuc_at: string | null;
  anonim_at: string | null;
  created_at: string;
}

export interface BursSalon {
  id: string;
  sinav_id: string;
  ad: string;
  kapasite: number;
  duzey: number | null;
  gozetmen: string;
  sira: number;
  dolu: number;
}

export interface BursKurumOgrencisi {
  id: string;
  ad: string;
  sinif: string;
  duzey: number;
  ekli: boolean;
}

export const AYDINLATMA_SURUMU = '1';

// Aşama 754: belge verisi (PDF'e giden alanlar; veli iletişimi belgeye YAZILMAZ)
export const adaySinifi = (a: Pick<BursAday, 'sinif' | 'duzey'>) => a.sinif || `${a.duzey}. sınıf`;

/** Belge sırası: salon sırası, sonra sıra no, salonsuzlar en sonda aday no ile */
export function belgeSirasi<T extends Pick<BursAday, 'salon_id' | 'sira' | 'aday_no'>>(liste: T[], salonSira: Map<string, number>): T[] {
  const sk = (a: T) => (a.salon_id ? (salonSira.get(a.salon_id) ?? 9999) : 99999);
  return [...liste].sort((x, y) => sk(x) - sk(y) || (x.sira ?? 9999) - (y.sira ?? 9999) || Number(x.aday_no) - Number(y.aday_no));
}

/** Dosya adı: Türkçe harfler sadeleşir, boşluk alt çizgi */
export const dosyaAdi = (ad: string) =>
  ad
    .replace(/[çğıöşüÇĞİÖŞÜ]/g, (h) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' })[h] || h)
    .replace(/[^A-Za-z0-9-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'belge';

/** Aşama 758: Sonuçlar sayfasının satırı (burs_sonuclar) */
export interface BursSonucSatiri {
  id: string;
  aday_no: string;
  ad_soyad: string;
  okul: string;
  duzey: number;
  student_id: string | null;
  geldi: boolean;
  d: number | null;
  y: number | null;
  b: number | null;
  acik: number | null;
  puan: number | null;
  sira_no: number | null;
  esit: boolean;
  oneri_oran: number | null;
  karar_oran: number | null;
  karar_at: string | null;
  iletisim: boolean;
  sonuc_at: string | null;
  anonim: boolean;
}

/** Aşama 759: İOKBS takip satırı (burs_iokbs_liste). Adımları idare işaretler; başvuruyu veli e-Okul'dan yapar. */
export interface IokbsAdim {
  basvuru?: boolean;
  belge?: boolean;
  girdi?: boolean;
}
export interface BursIokbsSatiri {
  id: string;
  student_id: string;
  ad: string;
  sinif: string;
  duzey: number | null;
  adim: IokbsAdim;
  puan: number | null;
  burs: boolean | null;
  notu: string;
  updated_at: string;
}
export const IOKBS_ADIMLARI: Array<{ k: keyof IokbsAdim; ad: string }> = [
  { k: 'basvuru', ad: 'Başvurdu' },
  { k: 'belge', ad: 'Belgesi alındı' },
  { k: 'girdi', ad: 'Sınava girdi' },
];
/** İOKBS'ye giren düzeyler (ortaokul 5-7, lise 9-11); SQL burs_iokbs_adaylari ile aynı */
export const IOKBS_DUZEYLERI = [5, 6, 7, 9, 10, 11];

/** Aşama 759: rapor (burs_rapor; yalnız sayılar) */
export interface BursRaporDuzey {
  duzey: number;
  aday: number;
  dis: number;
  geldi: number;
  puanli: number;
  ortalama: number | null;
  en_yuksek: number | null;
  burslu: number;
  tam: number;
  gonderildi: number;
}
export interface BursRapor {
  duzeyler: BursRaporDuzey[];
  okullar: Array<{ okul: string; aday: number; geldi: number; burslu: number }>;
  anonim: number;
  /** Aşama 761: kayda dönüşüm (dış, puanlı adaylar; 761 kurulmadıysa yok) */
  donusum?: BursDonusum;
}

/** Aşama 761: kayda dönüşüm takibi. Boş durum = aranmadı. Yalnız sınava girip puan alan DIŞ adaylar. */
export type KayitDurum = 'gorusuldu' | 'kayit_oldu' | 'vazgecti';
export interface BursKayitSatiri {
  id: string;
  aday_no: string;
  ad_soyad: string;
  okul: string;
  duzey: number;
  puan: number | null;
  sira_no: number | null;
  karar_oran: number | null;
  sonuc_at: string | null;
  veli_ad: string;
  veli_tel: string;
  kayit_durum: KayitDurum | null;
  kayit_not: string;
  kayit_at: string | null;
  kayit_student_id: string | null;
  ogrenci_ad: string | null;
  ogrenci_sinif: string | null;
  anonim: boolean;
}
export interface BursKayitOgrenci {
  id: string;
  ad: string;
  sinif: string;
  bagli: boolean;
}
export interface BursDonusumDuzey {
  duzey: number;
  aday: number;
  burslu: number;
  burslu_kayit: number;
  bursuz_kayit: number;
  kayit: number;
  gorusuldu: number;
  vazgecti: number;
  aranmadi: number;
}
export interface BursDonusum {
  duzeyler: BursDonusumDuzey[];
  oranlar: Array<{ oran: number; aday: number; kayit: number }>;
}
