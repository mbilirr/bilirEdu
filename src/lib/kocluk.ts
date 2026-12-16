// ============================================================================
// Aşama 490: KOÇLUK GRUPLARI — saf yardımcılar (ekran ve test ortak kullanır).
// Grup, farklı sınıflardan öğrencilerin yalnız akademik başarı (deneme, soru çözümü) için toplandığı listedir;
// yoklama, ders ve etüt yoktur. Sayılar veritabanında hesaplanır (sql/490 kocluk_sonuc_satirlari / kocluk_uyarilar);
// burada yalnız yazıya çevirme ve süzme vardır.
// ============================================================================
import type { ClassGroup, Student, WeeklyQuestionTarget } from '../types';
import { isPendingPlanTarget, targetEndDate } from '../utils/targetDays';
import { sonTeslimMs } from './sonTeslim'; // Aşama 719

export const GRUP_EN_COK_UYE = 150; // sql/490 ile aynı üst sınır
export const GRUP_AD_EN_COK = 60;

export interface KoclukDuzey {
  duzey: number;
  n: number;
  /** son denemede o düzeyin grup ortalaması (net); deneme yoksa null */
  son_ort: number | null;
  /** bir önceki denemeye göre değişim; yoksa null */
  fark: number | null;
}

export interface KoclukGrup {
  id: string;
  ad: string;
  koc_id: string | null;
  koc_ad: string | null;
  benim: boolean;
  arsiv_at: string | null;
  created_at: string;
  uye_sayisi: number;
  duzeyler: KoclukDuzey[];
  uyari_sayisi: number;
  /** Aşama 515: seçilen kapak deseni (0–5); boş = otomatik (sql/515 yoksa gelmez) */
  kapak?: number | null;
}

export interface KoclukUye {
  id: string;
  ad: string;
  no: string | null;
  sinif: string | null;
  duzey: number | null;
  giris_at: string;
  /** Aşama 499: sınıf kimliği ve kurumu (ders listesi ve öğrenci bazlı bölüm denetimi için; 499 SQL'i yoksa boş) */
  sinif_id?: string | null;
  kurum_id?: string | null;
}

export interface KoclukAday {
  id: string;
  ad: string;
  no: string | null;
  sinif: string | null;
  duzey: number | null;
  /** bu grupta zaten üye */
  grupta: boolean;
  /** başka bir grupta üye (grubun adı gösterilmez) */
  baska: boolean;
}

// Aşama 504: gorus, plan, ozdeg_dusuk, ozdeg_yok (sql/504 kocluk_uyarilar; liste kartı ve sayfa aynı kural)
// Aşama 505: gorusme (görüşme kaydı tutulan grupta 30 gündür görüşülmeyen üye)
export type KoclukUyariKodu = 'dusus' | 'hedef' | 'soru' | 'katilim' | 'gorus' | 'plan' | 'ozdeg_dusuk' | 'ozdeg_yok' | 'gorusme';
export const UYARI_YAZI: Record<KoclukUyariKodu, string> = {
  dusus: 'Son denemelerde art arda düşüş',
  hedef: 'Hedef puanın belirgin altında',
  soru: '14 gündür soru girişi yok',
  katilim: 'Son denemelerin çoğuna katılmadı',
  gorus: 'Bir öğretmen "kötü gidiyor" dedi',
  plan: 'Geçen hafta planın yarısından azını yaptı',
  ozdeg_dusuk: 'Haftasını zor geçti olarak değerlendirdi',
  ozdeg_yok: '2 haftadır öz değerlendirme yok',
  gorusme: 'Hiç görüşme yapılmadı',
};
export const uyariYazisi = (kod: string): string => UYARI_YAZI[kod as KoclukUyariKodu] || kod;

/** 7.8 → "7,8"; null → "–" */
export const netYaz = (x: number | null | undefined): string =>
  x == null || !Number.isFinite(Number(x)) ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** +1,2 / −0,4 / 0,0; null → "–" (eksi işareti gerçek eksi, okunaklı) */
export const farkYaz = (x: number | null | undefined): string => {
  if (x == null || !Number.isFinite(Number(x))) return '–';
  const v = Math.round(Number(x) * 10) / 10;
  if (v === 0) return '0,0';
  const s = Math.abs(v).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return v > 0 ? `+${s}` : `−${s}`;
};

export type FarkYonu = 'yukari' | 'asagi' | 'sabit' | 'yok';
export const farkYonu = (x: number | null | undefined): FarkYonu => {
  if (x == null || !Number.isFinite(Number(x))) return 'yok';
  const v = Math.round(Number(x) * 10) / 10;
  return v > 0 ? 'yukari' : v < 0 ? 'asagi' : 'sabit';
};

export const duzeyAd = (d: number | null | undefined): string => (d == null ? 'Düzey yok' : `${d}. sınıf`);

/** [8, 7] → "7. ve 8. sınıf"; [5,7,8] → "5., 7. ve 8. sınıf"; tek → "8. sınıf"; boş → "" */
export function duzeylerYazisi(duzeyler: Array<number | null | undefined>): string {
  const d = Array.from(new Set(duzeyler.filter((x): x is number => typeof x === 'number'))).sort((a, b) => a - b);
  if (!d.length) return '';
  if (d.length === 1) return `${d[0]}. sınıf`;
  const bas = d.slice(0, -1).map((x) => `${x}.`).join(', ');
  return `${bas} ve ${d[d.length - 1]}. sınıf`;
}

/** "Ayşe Kaya Demir" → "Ayşe K."; tek sözcük aynen */
export function kisaAd(ad: string | null | undefined): string {
  const p = String(ad || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '';
  if (p.length === 1) return p[0];
  const soyad = p[p.length - 1];
  return `${p.slice(0, -1).join(' ')} ${soyad.charAt(0).toLocaleUpperCase('tr-TR')}.`;
}

/** Avatar baş harfleri: "Ayşe Kaya" → "AK" */
export function bas(ad: string | null | undefined): string {
  const p = String(ad || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '?';
  const a = p[0].charAt(0);
  const b = p.length > 1 ? p[p.length - 1].charAt(0) : '';
  return (a + b).toLocaleUpperCase('tr-TR');
}

/** Arama için: küçük harf + Türkçe harfler sadeleşir (sql kocluk_norm ile aynı kural) */
export const norm = (s: string | null | undefined): string =>
  String(s || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/[ıİ]/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');

/** Grup listesini ada ve koça göre süzer (ad, koç adı; Türkçe harf farkı gözetilmez) */
export function filtreleGruplar(liste: KoclukGrup[], q: string): KoclukGrup[] {
  const k = norm(q).trim();
  if (!k) return liste;
  return liste.filter((g) => norm(g.ad).includes(k) || norm(g.koc_ad).includes(k));
}

/** Açık / arşiv ayrımı (veritabanı hepsini döner; istemci ayırır) */
export const aciklar = (liste: KoclukGrup[]): KoclukGrup[] => liste.filter((g) => !g.arsiv_at);
export const arsivler = (liste: KoclukGrup[]): KoclukGrup[] => liste.filter((g) => !!g.arsiv_at);

/** Kart altındaki düzey özeti için: yalnız denemesi olan düzeyler, küçükten büyüğe */
export const duzeyOzetleri = (g: Pick<KoclukGrup, 'duzeyler'>): KoclukDuzey[] =>
  [...(g.duzeyler || [])].sort((a, b) => a.duzey - b.duzey);

export const uyeYazisi = (n: number): string => `${n} öğrenci`;

// ============================================================================
// Aşama 491: GRUP SAYFASI — sayfanın tek okumasından (kocluk_grup_ozet) gelen veriyi yazıya / çizgiye çeviren saf işlevler.
// Sayılar veritabanında hesaplanır; burada yalnız gösterim kuralları vardır (liste ve sayfa AYNI kaynaktan beslenir).
// ============================================================================
export interface KoclukSinav {
  id: string;
  ad: string;
  tarih: string | null;
  /** denemeye giren üye sayısı */
  katilan: number;
  /** girenlerin net ortalaması; kimse girmediyse null */
  ort: number | null;
}
export interface KoclukDuzeyOzeti {
  duzey: number;
  n: number;
  /** eskiden yeniye */
  sinavlar: KoclukSinav[];
}
export interface KoclukUyariKaydi {
  kod: KoclukUyariKodu;
  /** hedef uyarısında hedefe kalan puan */
  fark?: number;
  /** katılım uyarısında girilmeyen deneme sayısı */
  adet?: number;
  /** Aşama 504: görüş uyarısında ders; plan uyarısında yapılan / toplam; öz değerlendirmede en düşük puan */
  ders?: string;
  yapilan?: number;
  toplam?: number;
  puan?: number;
  /** Aşama 505: görüşme uyarısında son görüşmeden bu yana gün (hiç görüşülmediyse yok) */
  gun?: number | null;
  /** Aşama 505: uyarının imzası (son deneme, hafta, görüş kaydı…); "İlgilendim" bu imzaya bağlanır, durum değişince uyarı yeniden açılır */
  imza?: string;
}
export interface KoclukOgrenci {
  id: string;
  ad: string;
  sinif: string | null;
  duzey: number | null;
  /** düzeyin son denemeleri, eskiden yeniye; girmediği deneme null */
  net: Array<number | null>;
  puan: number | null;
  hedef: number | null;
  /** son 14 günde çözülen soru; soru takibi kapalıysa null */
  soru: number | null;
  uyarilar: KoclukUyariKaydi[];
}
export interface KoclukZayif {
  duzey: number;
  ders: string;
  kod: string | null;
  ad: string | null;
  dogru: number;
  yanlis: number;
  bos: number;
  ogrenci: number;
}
export interface KoclukOzet {
  deneme_acik: boolean;
  soru_acik: boolean;
  duzeyler: KoclukDuzeyOzeti[];
  ogrenciler: KoclukOgrenci[];
  zayif: KoclukZayif[];
}
export interface KoclukAyrintiSinav {
  id: string;
  ad: string;
  tarih: string | null;
  net: number | null;
  puan: number | null;
}
export interface KoclukHedefBilgisi {
  /** öğretmen adı, öğrencinin kendisiyse 'Öğrenci'; bilinmiyorsa null */
  kim: string | null;
  at: string | null;
  benim: boolean;
}
export interface KoclukAyrinti {
  id: string;
  ad: string;
  sinif: string | null;
  duzey: number | null;
  deneme_acik: boolean;
  soru_acik: boolean;
  /** yeniden eskiye */
  sinavlar: KoclukAyrintiSinav[];
  hedef: number | null;
  /** Aşama 507 (sql/507 yoksa gelmez): hedefi en son kim, ne zaman yazdı; ben miyim */
  hedef_bilgi?: KoclukHedefBilgisi | null;
  /** Aşama 509: şimdiki düzey dışındaki denemeleri (sınıf atladıysa geçen yılın), yeniden eskiye; sql/509 yoksa gelmez */
  onceki?: Array<KoclukAyrintiSinav & { duzey: number | null }>;
  soru: { son14: number; dogru: number; yanlis: number; bos: number; hafta: number[] } | null;
  uyarilar: KoclukUyariKaydi[];
}

const sayiMi = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const trSirala = (a: string, b: string) => a.localeCompare(b, 'tr');

/** 420 → "420"; 420,5 → "420,5" */
export const puanYaz = (x: number | null | undefined): string =>
  x == null || !Number.isFinite(Number(x)) ? '–' : Number(x).toLocaleString('tr-TR', { maximumFractionDigits: 1 });

/** "2026-10-05" → "5 Eki" */
export function kisaTarih(ymd: string | null | undefined): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(ymd || '')) return '';
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Girdiği son net (eskiden yeniye dizide sondan ilk dolu); yoksa null */
export function sonNet(net: Array<number | null>): number | null {
  for (let i = net.length - 1; i >= 0; i--) if (sayiMi(net[i])) return net[i] as number;
  return null;
}

/** Son iki girdiği deneme arasındaki fark (son − önceki); en az iki deneme yoksa null */
export function netDegisimi(net: Array<number | null>): number | null {
  const v = net.filter(sayiMi);
  return v.length >= 2 ? Math.round((v[v.length - 1] - v[v.length - 2]) * 100) / 100 : null;
}

/** Hedefe kalan puan (artı = henüz ulaşmadı, eksi = aştı); hedef ya da puan yoksa null */
export const hedefeKalan = (o: Pick<KoclukOgrenci, 'puan' | 'hedef'>): number | null =>
  sayiMi(o.puan) && sayiMi(o.hedef) ? Math.round((o.hedef - o.puan) * 10) / 10 : null;
export const hedefteMi = (o: Pick<KoclukOgrenci, 'puan' | 'hedef'>): boolean => {
  const k = hedefeKalan(o);
  return k !== null && k <= 0;
};
/** Hedef çubuğunun doluluğu 0–1 */
export const hedefOrani = (o: Pick<KoclukOgrenci, 'puan' | 'hedef'>): number =>
  sayiMi(o.puan) && sayiMi(o.hedef) && o.hedef > 0 ? Math.max(0, Math.min(1, o.puan / o.hedef)) : 0;

/** Düzeyin grup ortalaması: son deneme, bir önceki ve fark (iki deneme yoksa fark null) */
export function grupOrtalamasi(d: KoclukDuzeyOzeti | undefined): { son: number | null; onceki: number | null; fark: number | null; sinav: KoclukSinav | null } {
  const dolu = (d?.sinavlar || []).filter((s) => sayiMi(s.ort));
  const son = dolu[dolu.length - 1];
  const onceki = dolu[dolu.length - 2];
  return {
    son: son ? (son.ort as number) : null,
    onceki: onceki ? (onceki.ort as number) : null,
    fark: son && onceki ? Math.round(((son.ort as number) - (onceki.ort as number)) * 10) / 10 : null,
    sinav: son || null,
  };
}

export interface OzetSayilari {
  n: number;
  hedefli: number;
  hedefte: number;
  soruCozen: number;
  dikkat: number;
  ikiVeUstu: number;
}
export function ozetSayilari(liste: KoclukOgrenci[]): OzetSayilari {
  let hedefli = 0;
  let hedefte = 0;
  let soruCozen = 0;
  let dikkat = 0;
  let ikiVeUstu = 0;
  for (const o of liste) {
    if (hedefeKalan(o) !== null) {
      hedefli++;
      if (hedefteMi(o)) hedefte++;
    }
    if (sayiMi(o.soru) && o.soru > 0) soruCozen++;
    if (o.uyarilar.length) dikkat++;
    if (o.uyarilar.length >= 2) ikiVeUstu++;
  }
  return { n: liste.length, hedefli, hedefte, soruCozen, dikkat, ikiVeUstu };
}

/** Uyarısı olanlar: çok uyarılı önce, eşitse ada göre (karşılaştırma değil, ilgilenme sırası) */
export const dikkatSirasi = (liste: KoclukOgrenci[]): KoclukOgrenci[] =>
  liste.filter((o) => o.uyarilar.length).sort((a, b) => b.uyarilar.length - a.uyarilar.length || trSirala(a.ad, b.ad));

/** Tablo sırası: sınıf, sonra ad (sıralama listesi değil) */
export const tabloSirasi = (liste: KoclukOgrenci[]): KoclukOgrenci[] =>
  [...liste].sort((a, b) => trSirala(a.sinif || '', b.sinif || '') || trSirala(a.ad, b.ad));

/** 0 = uyarı yok, 1 = tek uyarı, 2 = iki ve üstü (rozet rengi) */
export const rozetSeviyesi = (adet: number): 0 | 1 | 2 => (adet <= 0 ? 0 : adet === 1 ? 1 : 2);

/** Uyarının ekrandaki açıklaması (kuralın sayısal ayrıntısıyla) */
export function uyariAciklamasi(u: KoclukUyariKaydi): string {
  if (u.kod === 'hedef' && sayiMi(u.fark)) return `Hedef puanın ${puanYaz(u.fark)} puan altında`;
  if (u.kod === 'katilim' && sayiMi(u.adet)) return `Son 3 denemeden ${u.adet} tanesine girmedi`;
  if (u.kod === 'gorus' && u.ders) return `${u.ders} öğretmeni "kötü gidiyor" dedi`;
  if (u.kod === 'plan' && sayiMi(u.yapilan) && sayiMi(u.toplam)) return `Geçen hafta planın ${u.toplam} görevinden ${u.yapilan} tanesini yaptı`;
  if (u.kod === 'ozdeg_dusuk' && sayiMi(u.puan)) return `Haftasını ${u.puan}/5 olarak değerlendirdi`;
  if (u.kod === 'gorusme' && sayiMi(u.gun)) return `Son görüşme ${u.gun} gün önce`;
  return uyariYazisi(u.kod);
}

/** Küçük çizgi grafiği (sparkline): boşluklarda çizgi kopar. Tek nokta varsa yalnız nokta. */
export function sparkCiz(net: Array<number | null>, w = 64, h = 22): { d: string; son: { x: number; y: number } | null; yon: FarkYonu } {
  const v = net.filter(sayiMi);
  if (!v.length) return { d: '', son: null, yon: 'yok' };
  const mn = Math.min(...v) - 1;
  const mx = Math.max(...v) + 1;
  const x = (i: number) => (net.length <= 1 ? w / 2 : 2 + ((w - 4) * i) / (net.length - 1));
  const y = (n: number) => h - 2 - ((h - 4) * (n - mn)) / (mx - mn);
  let d = '';
  let kalem = false;
  let sonNokta: { x: number; y: number } | null = null;
  net.forEach((n, i) => {
    if (!sayiMi(n)) {
      kalem = false;
      return;
    }
    const px = Math.round(x(i) * 10) / 10;
    const py = Math.round(y(n) * 10) / 10;
    d += `${kalem ? 'L' : 'M'}${px} ${py}`;
    kalem = true;
    sonNokta = { x: px, y: py };
  });
  return { d, son: sonNokta, yon: farkYonu(netDegisimi(net)) };
}

/** Zayıf kazanımın doğru yüzdesi (boş da başarısız sayılır) */
export function zayifOran(z: Pick<KoclukZayif, 'dogru' | 'yanlis' | 'bos'>): number {
  const t = z.dogru + z.yanlis + z.bos;
  return t > 0 ? Math.round((z.dogru / t) * 100) : 0;
}
export const duzeyinZayiflari = (ozet: KoclukOzet | null, duzey: number): KoclukZayif[] => (ozet?.zayif || []).filter((z) => z.duzey === duzey);

/** Grafik: düzeyin sinavlari + her sınavda girenlerin en düşük / en yüksek neti (öğrenci dizisinden) */
export interface EgriNoktasi {
  sinav: KoclukSinav;
  ort: number | null;
  en: number | null;
  cok: number | null;
}
export function egriNoktalari(d: KoclukDuzeyOzeti | undefined, ogr: KoclukOgrenci[]): EgriNoktasi[] {
  return (d?.sinavlar || []).map((s, i) => {
    const v = ogr.map((o) => o.net[i]).filter(sayiMi);
    return { sinav: s, ort: sayiMi(s.ort) ? s.ort : null, en: v.length ? Math.min(...v) : null, cok: v.length ? Math.max(...v) : null };
  });
}

// ---------------------------------------------------------------------------- Aşama 499
// Koç, grubundaki öğrenciye (sınıfı başka olsa da) soru hedefi ve haftalık plan verir. Var olan "Soru hedefi ver"
// penceresi ve "Haftalık plan" ekranı kullanılır; onlara grup üyeleri öğrenci listesi olarak verilir.
// İletişim bilgisi yoktur (e-posta, telefon, veli alanları boş kalır).

/** Grup üyesini ortak ekranların beklediği öğrenci biçimine çevirir */
export function uyeOgrencisi(u: KoclukUye): Student {
  return {
    id: u.id,
    name: u.ad,
    username: '',
    classId: u.sinif_id || '',
    className: u.sinif || '',
    gradeLevel: u.duzey != null ? String(u.duzey) : undefined,
    studentNumber: u.no || undefined,
    createdAt: u.giris_at,
    status: 'active',
  };
}

/** Üyelerin sınıfları (tekrarsız; ders listesi düzeyden, bölüm denetimi kurumdan) */
export function uyeSiniflari(uyeler: KoclukUye[]): ClassGroup[] {
  const m = new Map<string, ClassGroup>();
  for (const u of uyeler) {
    if (!u.sinif_id || m.has(u.sinif_id)) continue;
    m.set(u.sinif_id, { id: u.sinif_id, name: u.sinif || '', gradeLevel: u.duzey != null ? String(u.duzey) : undefined, branch: '', academicYear: '', kurumId: u.kurum_id ?? null });
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
}

const gunEkle = (ymd: string, n: number) => {
  const [y, a, g] = ymd.split('-').map(Number);
  const d = new Date(y, a - 1, g + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Koçun bu öğrenciye verdiği gerçek soru hedefleri (plandan gelen konu kayıtları hariç); bitişi son 30 günde ya da ileride olanlar, yeniden eskiye */
export function kocHedefleri(hepsi: WeeklyQuestionTarget[], ogrenciId: string, benimMi: (t: WeeklyQuestionTarget) => boolean, bugun: string): WeeklyQuestionTarget[] {
  const sinir = gunEkle(bugun, -30);
  return hepsi
    .filter((t) => t.targetType !== 'class' && t.studentId === ogrenciId && !isPendingPlanTarget(t) && benimMi(t) && targetEndDate(t) >= sinir)
    .sort((a, b) => (b.weekStartDate || '').localeCompare(a.weekStartDate || '') || (b.id || '').localeCompare(a.id || ''));
}

/** Hedeflerin ilerlemesi için okunacak soru kaydı aralığı (en çok 400 gün; veritabanı sınırı) */
export function kayitAraligi(hedefler: WeeklyQuestionTarget[], bugun: string): { bas: string; bit: string } | null {
  if (!hedefler.length) return null;
  let bas = hedefler.reduce((m, t) => (t.weekStartDate && t.weekStartDate < m ? t.weekStartDate : m), bugun);
  let bit = hedefler.reduce((m, t) => { const e = targetEndDate(t); return e > m ? e : m; }, bas);
  if (bit > bugun) bit = bugun;
  if (bit < bas) bit = bas;
  const enErken = gunEkle(bit, -400);
  if (bas < enErken) bas = enErken;
  return { bas, bit };
}

/** Bugünün içinde olduğu hafta (başlangıç günü: 0 Pazar … 1 Pazartesi); "Soru hedefi ver" penceresinin varsayılan aralığı */
export function haftaAraligi(bugun: string, baslangicGunu = 1): { bas: string; bit: string } {
  const [y, a, g] = bugun.split('-').map(Number);
  const geri = (new Date(y, a - 1, g).getDay() - baslangicGunu + 7) % 7;
  const bas = gunEkle(bugun, -geri);
  return { bas, bit: gunEkle(bas, 6) };
}

// ---------------------------------------------------------------------------- Aşama 504
// Öğretmenden görüş (iyi / dikkat / kötü), öğrencinin haftalık öz değerlendirmesi (1–5), plan uyumu (gönderilmiş
// görevlerin işaretlenme oranı). Sayılar veritabanında (sql/504); burada yalnız yazıya çevirme.

export interface KoclukPlanUyumu {
  bu_y: number;
  bu_t: number;
  gecen_y: number;
  gecen_t: number;
}
export interface KoclukGrupEkiOgrenci {
  id: string;
  /** Ödev bölümü kapalıysa null */
  plan: KoclukPlanUyumu | null;
  ozdeg: { bu: number | null; gecen: number | null };
  gorus_bekleyen: number;
  /** Aşama 509: öğrencinin koça yazıp koçun okumadığı mesaj sayısı (yalnız koç için; sql/509 yoksa gelmez) */
  mesaj_yeni?: number;
}
export interface KoclukGrupEki {
  plan_acik: boolean;
  /** bu haftanın Pazartesisi (YYYY-AA-GG) */
  hafta: string;
  ogrenciler: KoclukGrupEkiOgrenci[];
}
export interface KoclukOzdegKaydi {
  hafta: string;
  puan: number;
  ders: string | null;
  not: string | null;
}
export type KoclukGorusYaniti = 'iyi' | 'dikkat' | 'kotu';
export interface KoclukGorus {
  id: string;
  ogretmen: string;
  ders: string;
  durum: 'bekliyor' | 'yanitlandi';
  yanit: KoclukGorusYaniti | null;
  not: string | null;
  istek_at: string;
  yanit_at: string | null;
  koc: string;
}
export interface KoclukOgrenciEki {
  /** yalnız grubun koçu (açık grupta) görüş ister */
  gorus_isteyebilir: boolean;
  /** son 6 hafta, yeniden eskiye */
  ozdeg: KoclukOzdegKaydi[];
  /** öğretmen başına en yeni istek (son 90 gün); bekleyenler önce */
  gorusler: KoclukGorus[];
  /** Aşama 505 (sql/505 yoksa boş / false): bu gruptaki görüşmeler (son 20) ve kapatılan uyarılar (son 90 gün) */
  gorusme_yazabilir: boolean;
  kapatabilir: boolean;
  gorusmeler: KoclukGorusme[];
  kapanislar: KoclukUyariKapanis[];
  /** sql/505 kurulu mu (görüşmeler bölümü yalnız kuruluysa çizilir) */
  ek505: boolean;
  /** Aşama 506 (sql/506 yoksa false / boş): koç bu öğrenciye not yazabilir; koçun bu öğrenciye son 5 notu */
  not_yazabilir: boolean;
  notlar: KoclukNot[];
  /** Aşama 509 (sql/509 yoksa boş): öğrencinin bu gruba (koça) yazdıkları; yalnız koç görür */
  ogrenci_mesajlari: KoclukOgrenciMesaji[];
}
export interface KoclukGorusAdayi {
  ogretmen_id: string;
  ad: string;
  ders: string;
  /** bu koçun bu öğretmene bu öğrenci için son isteği */
  son_istek: string | null;
}
export interface KoclukGorusIstegi {
  id: string;
  ogrenci: string;
  sinif: string | null;
  koc: string;
  ders: string;
  istek_at: string;
}
export interface KoclukOzdegDurum {
  acik: boolean;
  hafta: string;
  koclar: string[];
  kayit: { puan: number; ders: string | null; not: string | null; updated_at?: string } | null;
  dersler: string[];
  /** Aşama 506: son görüşme tarihi, sonraki görüşme ve son alınan karar (görüşme notu öğrenciye gelmez) */
  gorusme: KoclukOgrenciGorusmesi | null;
  /** Aşama 509: öğrencinin koça yazdıklarının son 3'ü; sql/509 yoksa yazabilir false (bölüm çizilmez) */
  yazabilir: boolean;
  yazdiklarim: Array<{ metin: string; at: string; okundu: boolean }>;
}

export const GORUS_TEKRAR_GUN = 7; // sql/504 ile aynı: aynı öğretmene aynı öğrenci için 7 günde bir
export const OZDEG_NOT_EN_COK = 300;
export const GORUS_NOT_EN_COK = 300;

export const YANIT_YAZI: Record<KoclukGorusYaniti, string> = { iyi: 'İyi gidiyor', dikkat: 'Dikkat', kotu: 'Kötü gidiyor' };
export const yanitTonu = (y: KoclukGorusYaniti | null): 'success' | 'warning' | 'danger' | 'neutral' =>
  y === 'iyi' ? 'success' : y === 'dikkat' ? 'warning' : y === 'kotu' ? 'danger' : 'neutral';

/** Öz değerlendirme puanının adı (1 çok zor … 5 çok iyi) */
export const PUAN_YAZI: Record<number, string> = { 1: 'Çok zor', 2: 'Zor', 3: 'Orta', 4: 'İyi', 5: 'Çok iyi' };
export const puanAdi = (p: number | null | undefined): string => (p != null && PUAN_YAZI[p] ? PUAN_YAZI[p] : '–');
export const puanTonu = (p: number | null | undefined): 'success' | 'warning' | 'danger' | 'neutral' =>
  p == null ? 'neutral' : p <= 2 ? 'danger' : p === 3 ? 'warning' : 'success';

/** Plan uyumu yüzdesi; görev yoksa null */
export const uyumYuzde = (yapilan: number, toplam: number): number | null => (toplam > 0 ? Math.round((yapilan / toplam) * 100) : null);
export const uyumTonu = (yuzde: number | null): 'success' | 'warning' | 'danger' | 'neutral' =>
  yuzde == null ? 'neutral' : yuzde >= 75 ? 'success' : yuzde >= 50 ? 'warning' : 'danger';
/** Tablodaki plan hücresi: önce bu hafta (görev varsa), yoksa geçen hafta */
export function planOzeti(p: KoclukPlanUyumu | null | undefined): { yuzde: number | null; etiket: string; ayrinti: string } {
  if (!p) return { yuzde: null, etiket: '–', ayrinti: '' };
  const bu = uyumYuzde(p.bu_y, p.bu_t);
  const gecen = uyumYuzde(p.gecen_y, p.gecen_t);
  const ayrinti = [p.bu_t ? `Bu hafta ${p.bu_y}/${p.bu_t}` : 'Bu hafta görev yok', p.gecen_t ? `geçen hafta ${p.gecen_y}/${p.gecen_t}` : 'geçen hafta görev yok'].join(' · ');
  if (bu != null) return { yuzde: bu, etiket: `%${bu}`, ayrinti };
  if (gecen != null) return { yuzde: gecen, etiket: `%${gecen}`, ayrinti };
  return { yuzde: null, etiket: '–', ayrinti };
}

/** "2026-11-30" → "30 Kas haftası" */
export const haftaYazisi = (ymd: string | null | undefined): string => {
  const t = kisaTarih(ymd);
  return t ? `${t} haftası` : '';
};

/** Görüş isteği bu öğretmene yeniden gönderilebilir mi (son istekten 7 gün geçti mi) */
export function gorusIstenebilir(sonIstek: string | null, simdi: number = Date.now()): boolean {
  if (!sonIstek) return true;
  const t = Date.parse(sonIstek);
  return !Number.isFinite(t) || simdi - t >= GORUS_TEKRAR_GUN * 864e5;
}

/** "3 Ara" ya da "bugün" / "dün" (görüş ve istek tarihleri) */
export function gunYazisi(iso: string | null | undefined, simdi: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const gun = (x: Date) => Math.floor((Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 864e5);
  const fark = gun(simdi) - gun(d);
  if (fark === 0) return 'bugün';
  if (fark === 1) return 'dün';
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

// ============================================================================
// Aşama 505: görüşme kayıtları ve uyarıyı kapatma ("İlgilendim")
// ============================================================================
export type KoclukGorusmeTuru = 'yuz' | 'tel' | 'cevrim';
export const GORUSME_TUR_YAZI: Record<KoclukGorusmeTuru, string> = { yuz: 'Yüz yüze', tel: 'Telefon', cevrim: 'Çevrim içi' };
export const GORUSME_NOT_EN_COK = 1000;
export const GORUSME_KARAR_EN_COK = 300;
export const KAPANIS_EN_COK = 300;
/** sql/505 ile aynı: sonraki görüşme en çok 180 gün sonrası */
export const SONRAKI_EN_COK_GUN = 180;

export interface KoclukGorusme {
  id: string;
  tarih: string;
  tur: KoclukGorusmeTuru;
  not: string | null;
  karar: string | null;
  sonraki: string | null;
  koc: string;
  /** yazan koç ben miyim (düzelt / sil) */
  benim: boolean;
}
export interface KoclukUyariKapanis {
  id: string;
  uyari: KoclukUyariKaydi;
  sonuc: string;
  kapatan: string;
  at: string;
  benim: boolean;
}
export interface KoclukGorusmeGirdisi {
  id?: string;
  tarih: string;
  tur: KoclukGorusmeTuru;
  not: string;
  karar: string;
  sonraki: string;
}

/** İstanbul saatine göre bugünün tarihi "YYYY-MM-DD" (görüşme formu varsayılanı; veritabanı aynı günü kullanır) */
export function bugunYmd(simdi: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(simdi);
}
/** Görüşme formu denetimi (veritabanı aynı kuralları uygular); hata yoksa null */
export function gorusmeHatasi(g: KoclukGorusmeGirdisi, bugun: string = bugunYmd()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.tarih)) return 'Görüşme tarihini seçin.';
  if (g.tarih > bugun) return 'Görüşme tarihi ileri bir gün olamaz.';
  if (g.tarih < gunEkle(bugun, -365)) return 'Görüşme tarihi son bir yıl içinde olmalı.';
  if (!g.not.trim() && !g.karar.trim()) return 'Not ya da alınan karar yazın.';
  if (g.not.trim().length > GORUSME_NOT_EN_COK) return `Not en çok ${GORUSME_NOT_EN_COK} harf olabilir.`;
  if (g.karar.trim().length > GORUSME_KARAR_EN_COK) return `Karar en çok ${GORUSME_KARAR_EN_COK} harf olabilir.`;
  if (g.sonraki) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(g.sonraki)) return 'Sonraki görüşme tarihi geçersiz.';
    if (g.sonraki <= g.tarih) return 'Sonraki görüşme, görüşmeden sonra olmalı.';
    if (g.sonraki > gunEkle(g.tarih, SONRAKI_EN_COK_GUN)) return 'Sonraki görüşme en çok 6 ay sonrası olabilir.';
  }
  return null;
}
/** Uyarı kapatılabilir mi (imzası olmalı; sql/505 yoksa imza gelmez) */
export const uyariKapatilir = (u: KoclukUyariKaydi): boolean => typeof u.imza === 'string' && u.imza.length > 0;

// ============================================================================
// Aşama 506: koçtan öğrenciye not, toplu çağrı ve öğrencide "Koçum" kartı
// ============================================================================
export const NOT_BASLIK_EN_COK = 80;
export const NOT_METIN_EN_COK = 1500;
/** sql/506 ile aynı: tek seferde en çok 150 öğrenci */
export const NOT_ALICI_EN_COK = 150;

export interface KoclukNot {
  id: string;
  baslik: string;
  metin: string;
  at: string;
}
export interface KoclukOgrenciGorusmesi {
  tarih: string | null;
  sonraki: string | null;
  karar: string | null;
  karar_tarih: string | null;
}
export interface KoclukNotSablonu {
  ad: string;
  baslik: string;
  metin: string;
}
/** Koç notu hazır metinleri (koç gönderemeden önce düzeltebilir) */
export const NOT_SABLONLARI: KoclukNotSablonu[] = [
  { ad: 'Görüşme çağrısı', baslik: 'Görüşmeye bekliyorum', metin: 'Bu hafta seninle kısa bir görüşme yapmak istiyorum. Uygun olduğun zamanı bana yaz ya da yanıma gel.' },
  { ad: 'Plan hatırlatma', baslik: 'Haftalık planın', metin: 'Bu haftaki plan görevlerini işaretlemeyi unutma. Takıldığın yer olursa yaz.' },
  { ad: 'Öz değerlendirme', baslik: 'Haftan nasıl geçti?', metin: 'Ana sayfandaki "Haftam Nasıl Geçti?" kartını doldurur musun? Kısa sürer.' },
  { ad: 'Tebrik', baslik: 'Tebrikler', metin: 'Bu haftaki çalışman için seni kutluyorum. Böyle devam!' },
];

/** Koç notu formu denetimi (veritabanı aynı kuralları uygular); hata yoksa null */
export function notHatasi(baslik: string, metin: string, alici: number): string | null {
  const b = baslik.trim();
  const m = metin.trim();
  if (!b) return 'Başlık yazın.';
  if (b.length > NOT_BASLIK_EN_COK) return `Başlık en çok ${NOT_BASLIK_EN_COK} harf olabilir.`;
  if (!m) return 'Mesajı yazın.';
  if (m.length > NOT_METIN_EN_COK) return `Mesaj en çok ${NOT_METIN_EN_COK} harf olabilir.`;
  if (alici < 1) return 'En az bir öğrenci seçin.';
  if (alici > NOT_ALICI_EN_COK) return `Tek seferde en çok ${NOT_ALICI_EN_COK} öğrenciye gönderilir.`;
  return null;
}
/** Sonraki görüşme yazısı: "bugün", "yarın", "5 Ara" ya da geçmişse null (öğrenci kartında yalnız gelecek gösterilir) */
export function sonrakiGorusmeYazisi(ymd: string | null | undefined, bugun: string = bugunYmd()): string | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd) || ymd < bugun) return null;
  if (ymd === bugun) return 'bugün';
  if (ymd === gunEkle(bugun, 1)) return 'yarın';
  return kisaTarih(ymd);
}

// ============================================================================
// Aşama 507: hedef puanı kim yazdı ("son değiştiren"); başkasının hedefini değiştirirken onay
// ============================================================================
/** "Hedefi siz yazdınız · 2 Ara" / "Hedefi Rana R. yazdı · dün"; bilgi yoksa boş */
export function hedefKimYazisi(b: KoclukHedefBilgisi | null | undefined, simdi: Date = new Date()): string {
  if (!b) return '';
  const ne = gunYazisi(b.at, simdi);
  const kim = b.benim ? 'Hedefi siz yazdınız' : b.kim ? `Hedefi ${b.kim === 'Öğrenci' ? 'öğrenci' : kisaAd(b.kim)} yazdı` : 'Hedef başka bir ekrandan yazıldı';
  return ne ? `${kim} · ${ne}` : kim;
}
/** Başkasının yazdığı hedef değişecekse onay sorulur (aynı puan yeniden yazılıyorsa sorulmaz) */
export function hedefOnayGerekir(b: KoclukHedefBilgisi | null | undefined, eski: number | null, yeni: number | null): boolean {
  return !!b && !b.benim && eski !== null && eski !== yeni;
}

// ============================================================================
// Aşama 509: öğrenci koçuna yazar
// ============================================================================
export const KOCA_YAZI_EN_COK = 500;
export interface KoclukOgrenciMesaji {
  id: string;
  metin: string;
  at: string;
  okundu: boolean;
}
export interface KoclukYazismaSatiri {
  id: string;
  yon: 'koc' | 'ogrenci';
  baslik: string | null;
  metin: string;
  at: string;
  okundu?: boolean;
}
/** Koçun notları ve öğrencinin yazdıkları tek akışta, yeniden eskiye */
export function yazismaAkisi(notlar: KoclukNot[], mesajlar: KoclukOgrenciMesaji[]): KoclukYazismaSatiri[] {
  const a: KoclukYazismaSatiri[] = [
    ...notlar.map((n) => ({ id: 'n-' + n.id, yon: 'koc' as const, baslik: n.baslik, metin: n.metin, at: n.at })),
    ...mesajlar.map((m) => ({ id: 'm-' + m.id, yon: 'ogrenci' as const, baslik: null, metin: m.metin, at: m.at, okundu: m.okundu })),
  ];
  return a.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
}

// ============================================================================
// Aşama 512: deneme sonrası öneri (grup sayfası) ve koçun haftalık özeti (öğretmen ana sayfası)
// ============================================================================
/** Son deneme bu kadar gün içindeyse "deneme sonrası" kartı çıkar */
export const DENEME_SONRASI_GUN = 14;
/** Öğrencinin bir önceki girdiği denemesine göre belirgin değişim (net) */
export const NET_DEGISIM_ESIGI = 3;
export interface DenemeSonrasi {
  sinav: KoclukSinav;
  /** önceki girdiği denemeye göre en az eşik kadar düşenler, en çok düşen önce */
  dusen: KoclukOgrenci[];
  /** son denemeye girmeyenler */
  girmeyen: KoclukOgrenci[];
  /** en az eşik kadar yükselenler, en çok yükselen önce */
  yukselen: KoclukOgrenci[];
}
/** Seçili düzeyin son denemesi (yakın tarihli) için düşen / girmeyen / yükselen öğrenciler; deneme yoksa ya da eskiyse null */
export function denemeSonrasi(d: KoclukDuzeyOzeti | undefined, ogr: KoclukOgrenci[], bugun: string = bugunYmd()): DenemeSonrasi | null {
  const sinavlar = d?.sinavlar || [];
  const i = sinavlar.length - 1;
  const sinav = sinavlar[i];
  if (!sinav || !sinav.tarih || sinav.katilan < 1) return null;
  const t = String(sinav.tarih).slice(0, 10);
  if (t > bugun || t < gunEkle(bugun, -DENEME_SONRASI_GUN)) return null;
  const degisim = new Map<string, number>();
  const girmeyen: KoclukOgrenci[] = [];
  for (const o of ogr) {
    const son = o.net[i];
    if (!sayiMi(son)) {
      girmeyen.push(o);
      continue;
    }
    const onceki = o.net.slice(0, i).filter(sayiMi);
    if (onceki.length) degisim.set(o.id, Math.round((son - onceki[onceki.length - 1]) * 10) / 10);
  }
  const fark = (o: KoclukOgrenci) => degisim.get(o.id) as number;
  const dusen = ogr.filter((o) => degisim.has(o.id) && fark(o) <= -NET_DEGISIM_ESIGI).sort((a, b) => fark(a) - fark(b) || trSirala(a.ad, b.ad));
  const yukselen = ogr.filter((o) => degisim.has(o.id) && fark(o) >= NET_DEGISIM_ESIGI).sort((a, b) => fark(b) - fark(a) || trSirala(a.ad, b.ad));
  return { sinav, dusen, girmeyen: girmeyen.sort((a, b) => trSirala(a.ad, b.ad)), yukselen };
}
/** "Ali K., Ayşe D. ve 3 kişi daha"; boşsa "" */
export function adlarYazisi(liste: Array<{ ad: string }>, en: number = 2): string {
  if (!liste.length) return '';
  const ilk = liste.slice(0, en).map((o) => kisaAd(o.ad)).join(', ');
  return liste.length > en ? `${ilk} ve ${liste.length - en} kişi daha` : ilk;
}
export type DenemeSonrasiTuru = 'dusen' | 'girmeyen' | 'yukselen';
/** Karttaki düğmenin açtığı not penceresine yazılacak hazır metin (koç düzeltebilir) */
export function denemeSonrasiSablonu(tur: DenemeSonrasiTuru, sinavAd: string): { baslik: string; metin: string } {
  const ad = sinavAd.trim().slice(0, 60);
  if (tur === 'yukselen') return { baslik: 'Tebrikler', metin: `${ad} sonucunda netini artırdın. Çalışman karşılığını veriyor, böyle devam!` };
  if (tur === 'girmeyen') return { baslik: 'Son denemeye girmedin', metin: `${ad} sınavına giremediğini gördüm. Kısa bir görüşme yapalım; bir sonrakine birlikte hazırlanalım.` };
  return { baslik: 'Görüşmeye bekliyorum', metin: `${ad} sonrasında seninle kısa bir görüşme yapmak istiyorum. Uygun olduğun zamanı bana yaz ya da yanıma gel.` };
}

export interface KoclukHaftalikOzet {
  grup: number;
  ogrenci: number;
  hafta?: string;
  plan_acik?: boolean;
  /** geçen hafta: yapılan / toplam plan görevi (ödev bölümü kapalıysa yok) */
  plan?: { yapilan: number; toplam: number } | null;
  /** bu hafta ve geçen hafta öz değerlendirme yapan öğrenci */
  ozdeg?: { bu: number; gecen: number };
  /** önümüzdeki 7 günde planlanan ve tarihi geçmiş sonraki görüşmeler */
  gorusme?: { yakin: number; gecikti: number };
  /** öğrencilerin koça yazıp okunmamış mesajları */
  mesaj_yeni?: number;
}
export interface HaftalikHucre {
  id: 'plan' | 'ozdeg' | 'gorusme' | 'mesaj';
  e: string;
  deger: string;
  alt: string;
  /** dikkat isteyen durum (gecikmiş görüşme, okunmamış mesaj, düşük uyum) */
  vurgu: boolean;
}
/** Ana sayfa kartındaki "Bu hafta" hücreleri (sabit sayı; liste büyümez). Plan kapalıysa plan hücresi çıkmaz. */
export function haftalikHucreler(o: KoclukHaftalikOzet | null | undefined): HaftalikHucre[] {
  if (!o || !o.grup || !o.ogrenci) return [];
  const h: HaftalikHucre[] = [];
  if (o.plan_acik && o.plan) {
    const y = o.plan.toplam > 0 ? Math.round((o.plan.yapilan / o.plan.toplam) * 100) : null;
    h.push({ id: 'plan', e: 'Plan uyumu', deger: y === null ? '–' : `%${y}`, alt: y === null ? 'geçen hafta plan yok' : `geçen hafta ${o.plan.yapilan}/${o.plan.toplam} görev`, vurgu: y !== null && y < 50 });
  }
  const oz = o.ozdeg || { bu: 0, gecen: 0 };
  h.push({ id: 'ozdeg', e: 'Öz değerlendirme', deger: `${oz.bu}/${o.ogrenci}`, alt: `bu hafta · geçen hafta ${oz.gecen}`, vurgu: false });
  const g = o.gorusme || { yakin: 0, gecikti: 0 };
  h.push({ id: 'gorusme', e: 'Görüşme', deger: String(g.yakin), alt: g.gecikti ? `7 gün içinde · ${g.gecikti} gecikti` : '7 gün içinde planlı', vurgu: g.gecikti > 0 });
  const m = Number(o.mesaj_yeni) || 0;
  h.push({ id: 'mesaj', e: 'Öğrenci mesajı', deger: String(m), alt: m ? 'okunmadı' : 'okunmamış yok', vurgu: m > 0 });
  return h;
}

// ============================================================================
// Aşama 526: KOÇLUK ÖĞRENCİ DOSYASI (kocluk_ogrenci_dosya): plan, soru, deneme dersleri, ödev, etüt, devamsızlık.
// Veri yalnız koçun kurumundan ve (öğrencinin sınıfı iki kurumda tanımlıysa) diğer kurumdan gelir; sunucu süzer.
// ============================================================================
export interface DosyaGorev { id: string; tarih: string; ders: string; kitap: string | null; not: string | null; soru: number | null; yapildi: string | null; gonderildi: boolean; yazan: string | null }
export interface DosyaHedef { hafta: string; veri: { weeklyTarget?: number; targetQuestions?: number; targetDays?: number; dailyTargets?: Record<string, number> } | null }
export interface DosyaSoruGunu { t: string; s: number; d: number; y: number; b: number }
export interface DosyaSoruDersi { ders: string; s: number; d: number; y: number; b: number }
export interface DosyaDenemeDersi { key: string; ad: string; net: number | null; d: number | null; y: number | null; b: number | null }
export interface DosyaDeneme { id: string; ad: string; tarih: string | null; net: number | null; puan: number | null; sira: { overall?: number; overallCount?: number; cls?: number; clsCount?: number } | null; dersler: DosyaDenemeDersi[] }
export interface DosyaOdev { id: string; baslik: string; ders: string; son: string; son_an?: string | null /* Aşama 719: tam son teslim (sql/719) */; ogretmen: string | null; durum: string | null; kontrol: string | null; puan: number | null; teslim: string | null }
export interface DosyaEtut { id: string; tarih: string; saat: string; ders: string; konu: string; ogretmen: string | null; durum: string | null }
export interface DosyaDevamSayisi { ders: number; gelmedi: number; gec: number; izinli: number }
export interface DosyaDevam { son30: DosyaDevamSayisi; yil: DosyaDevamSayisi; kayitlar: Array<{ tarih: string; sira: number; ders: string; durum: string }> }
export interface KoclukDosya {
  bugun: string; bas: string; bit: string; ortak: boolean;
  plan_acik: boolean; plan: DosyaGorev[]; hedefler: DosyaHedef[];
  soru_acik: boolean; soru: { gunler: DosyaSoruGunu[]; dersler: DosyaSoruDersi[] } | null;
  deneme_acik: boolean; denemeler: DosyaDeneme[];
  odev_acik: boolean; odevler: DosyaOdev[];
  etut_acik: boolean; etutler: DosyaEtut[];
  devam_acik: boolean; devam: DosyaDevam | null;
}

export function ymdEkle(ymd: string, gun: number): string {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + gun)).toISOString().slice(0, 10);
}
const GUN_ADI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export function gunAdi(ymd: string): string {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return GUN_ADI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** Planın günleri (bas..bit), her gün görevleriyle; boş gün de listede */
export function planGunleri(d: Pick<KoclukDosya, 'bas' | 'bit' | 'plan'>): Array<{ tarih: string; gorevler: DosyaGorev[] }> {
  const gunler: Array<{ tarih: string; gorevler: DosyaGorev[] }> = [];
  for (let t = d.bas; t <= d.bit && gunler.length < 14; t = ymdEkle(t, 1)) gunler.push({ tarih: t, gorevler: d.plan.filter((g) => g.tarih === t) });
  return gunler;
}

/** Plan özeti: görev, yapılan, yüzde, planlanan soru */
export function dosyaPlanOzeti(plan: DosyaGorev[]): { toplam: number; yapilan: number; oran: number; soru: number } {
  const yapilan = plan.filter((g) => !!g.yapildi).length;
  return { toplam: plan.length, yapilan, oran: plan.length ? Math.round((yapilan / plan.length) * 100) : 0, soru: plan.reduce((a, g) => a + (g.soru || 0), 0) };
}

/** Plan haftasındaki soru hedefi (en yakın başlangıçlı öğrenci hedefi); yoksa null */
export function haftaHedefi(hedefler: DosyaHedef[]): number | null {
  for (const h of hedefler) {
    const n = Number(h.veri?.weeklyTarget ?? h.veri?.targetQuestions);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  return null;
}

/** Plan haftasında çözülen soru (soru günlerinden) */
export function aralikSoru(gunler: DosyaSoruGunu[], bas: string, bit: string): number {
  return gunler.filter((g) => g.t >= bas && g.t <= bit).reduce((a, g) => a + (g.s || 0), 0);
}

/** Son 28 günü (bugün dahil) eksiksiz dizer; kaydı olmayan gün 0 */
export function soruSerisi(gunler: DosyaSoruGunu[], bugun: string, gun = 28): DosyaSoruGunu[] {
  const m = new Map(gunler.map((g) => [g.t, g]));
  const l: DosyaSoruGunu[] = [];
  for (let i = gun - 1; i >= 0; i--) {
    const t = ymdEkle(bugun, -i);
    l.push(m.get(t) || { t, s: 0, d: 0, y: 0, b: 0 });
  }
  return l;
}

// Aşama 709 (B16-03): Gelmedi ve Getirmedi ayrı (Ödev kontrolü, veli sayfası ve öğrenci rozetiyle aynı sözlük)
export type OdevDurumu = 'yapti' | 'eksik' | 'yapmadi' | 'getirmedi' | 'gelmedi' | 'bekliyor' | 'teslim' | 'izinli';
/** Ödevin öğrenci için durumu: öğretmen kontrolü önce, sonra teslim; son tarih geçmeden teslim yoksa bekliyor */
export function odevDurumu(o: Pick<DosyaOdev, 'durum' | 'kontrol' | 'son'> & { son_an?: string | null }, bugun: string, simdi: number = Date.now()): OdevDurumu {
  if (o.kontrol === 'yapti') return 'yapti';
  if (o.kontrol === 'eksik') return 'eksik';
  if (o.kontrol === 'izinli') return 'izinli';
  if (o.kontrol === 'yapmadi') return 'yapmadi';
  if (o.kontrol === 'getirmedi') return 'getirmedi';
  if (o.kontrol === 'gelmedi') return 'gelmedi';
  if (o.durum === 'on_time' || o.durum === 'late') return 'teslim';
  // Aşama 719 (B16-06): saatli ödev o saat geçince biter (sql/719 kurulu değilse son_an yok, eskisi gibi gün sonu)
  if (o.son_an) {
    const t = sonTeslimMs(o.son_an);
    if (Number.isFinite(t)) return simdi > t ? 'yapmadi' : 'bekliyor';
  }
  return o.son >= bugun ? 'bekliyor' : 'yapmadi';
}
export const ODEV_DURUM_ADI: Record<OdevDurumu, string> = { yapti: 'Yaptı', eksik: 'Eksik', yapmadi: 'Yapmadı', getirmedi: 'Getirmedi', gelmedi: 'Gelmedi', bekliyor: 'Bekliyor', teslim: 'Teslim etti', izinli: 'İzinli' };

export const YOKLAMA_ADI: Record<string, string> = { present: 'Geldi', absent: 'Gelmedi', late: 'Geç geldi', excused: 'İzinli' };

// ---------------------------------------------------------------------------
// Aşama 534: Koçluk sayfası › "Öğrenciler" seçimi. Açık gruplardaki bütün öğrenciler tek listede;
// birden çok grupta olan öğrenci bir kez yazılır (gruplar adıyla), dosya ilk grubunun yetkisiyle açılır.
export interface KoclukSecimOgrenci {
  id: string;
  ad: string;
  no: string | null;
  sinif: string | null;
  duzey: number | null;
  gruplar: Array<{ id: string; ad: string }>;
  /** dosyayı açan grubun üye kaydı (soru hedefi için sınıf bilgisi) */
  uye: KoclukUye;
}

export function secimListesi(gruplar: Array<{ id: string; ad: string; uyeler: KoclukUye[] }>): KoclukSecimOgrenci[] {
  const m = new Map<string, KoclukSecimOgrenci>();
  for (const g of gruplar) {
    for (const u of g.uyeler) {
      const var_ = m.get(u.id);
      if (var_) {
        if (!var_.gruplar.some((x) => x.id === g.id)) var_.gruplar.push({ id: g.id, ad: g.ad });
        continue;
      }
      m.set(u.id, { id: u.id, ad: u.ad, no: u.no, sinif: u.sinif, duzey: u.duzey, gruplar: [{ id: g.id, ad: g.ad }], uye: u });
    }
  }
  return [...m.values()].sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
}

export function secimSuz(liste: KoclukSecimOgrenci[], q: string): KoclukSecimOgrenci[] {
  const k = norm(q).trim();
  if (!k) return liste;
  return liste.filter((o) => norm(o.ad).includes(k) || norm(o.no).includes(k) || norm(o.sinif).includes(k) || o.gruplar.some((g) => norm(g.ad).includes(k)));
}
