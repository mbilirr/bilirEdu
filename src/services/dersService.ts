// ============================================================================
// Aşama 217: DERS PROGRAMI + DERS SAATİ YOKLAMASI — veritabanı işlemleri
// Asıl kurallar ve kurum ayrımı veritabanında (sql/217). Bu dosya yalnız işlevleri çağırır;
// ekranlar her zaman sunucudaki gerçeği gösterir (yerel kopya / localStorage YOK).
// Canlı güncelleme: dersCanliDinle() yalnız açık ekran için, yalnız kendi kurumunun satırlarını dinler.
// ============================================================================
import { supabase } from '../lib/supabase';
import { UZUN_AYRILIK_MS, donusteCalistir } from '../lib/donus';
import { dataService } from './dataService'; // Aşama 349c: ortak canlı kanal
import { fetchAllRows } from './bulutIslemleri'; // Aşama 643: 1000 satırdan büyük program sayfalı okunur
export { trBugun, trSaat } from '../lib/trSaat'; // Aşama 234: Türkiye günü / saati (sunucuya göre)

export const DERS_MAX = 14; // Aşama 646: günde en çok 14 ders (eskiden 10; özel okullarda etüt/ek dersli uzun gün)
export const GUN_ADLARI = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'] as const;
export const GUN_KISA = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'] as const;

export type YoklamaDurum = 'present' | 'absent' | 'late' | 'excused';
export const YOKLAMA_ETIKET: Record<YoklamaDurum, string> = {
  present: 'Geldi',
  absent: 'Gelmedi',
  late: 'Geç',
  excused: 'İzinli',
};

export interface DersSaati {
  bas: string; // "08:30"
  bit: string; // "09:10"
}

export type VeliBildirim = 'gun_sonu' | 'ders_sonu' | 'ikisi'; // Aşama 231

export interface DersAyar {
  kayitli: boolean;
  dersSayisi: number;
  gunler: number[]; // 1 = Pazartesi … 7 = Pazar
  saatler: DersSaati[];
  gecikmeDk: number;
  uyariEpostalari: string[];
  veliBildirim: VeliBildirim; // Aşama 231: veliye devamsızlık bildiriminin zamanı
  devamsizlikSinir: number; // Aşama 232: özürsüz devamsızlık sınırı (gün, 0 = kapalı)
  devamsizlikKala: number; // Aşama 232: sınıra kaç gün kala uyarı
  bugun: string; // YYYY-AA-GG (Türkiye saati)
  simdi: string; // SS:DD (Türkiye saati)
}

export interface Sayilar {
  present?: number;
  absent?: number;
  late?: number;
  excused?: number;
}

export interface OturumOzet {
  id: string;
  alindiAt: string;
  alanAd: string;
  konu: string;
  sayilar: Sayilar;
}

export interface HaftaHucre {
  tarih: string;
  gun: number;
  sira: number;
  classId: string;
  classAd: string;
  ders: string;
  teacherIds: string[];
  teacherAdlari: string[];
  oturum: OturumOzet | null;
  vekilAd: string; // Aşama 232: o güne yazılmış vekil öğretmen ('' = yok)
  benimVekil: boolean; // Aşama 232: bu saate vekil olarak ben yazıldım
  tur: DersTuru; // Aşama 647
  grupEksik: boolean; // Aşama 649: grup saatinde benim grubumun yoklaması eksik (yoklama başka grupta alınmış olsa da)
  zilBas: string | null; // Aşama 650: sınıfın o günkü zili (ek zil yoksa kurum zili; SQL 650 yoksa null)
  zilBit: string | null; // Aşama 650
}

export interface Tatil {
  tarih: string;
  aciklama: string;
}

export interface HaftaVeri {
  ayar: DersAyar | null;
  hucreler: HaftaHucre[];
  tatiller: Tatil[]; // Aşama 231
  siniflarim: { classId: string; classAd: string }[]; // Aşama 645: sınıf öğretmeni olduğum sınıflar (SQL 645 yoksa boş)
}

export interface SinifDersOgretmen {
  id: string;
  classId: string;
  ders: string;
  teacherId: string;
}

// Aşama 647: ders saatinin türü (grup dersi ve soru çözüm saatinde öğretmenler saat başına seçilir)
export type DersTuru = 'normal' | 'grup' | 'soru_cozum';
export const DERS_TURU_AD: Record<DersTuru, string> = { normal: 'Normal', grup: 'Grup dersi', soru_cozum: 'Soru çözüm' };
export const DERS_TURU_KISA: Record<DersTuru, string> = { normal: '', grup: 'Grup', soru_cozum: 'S.Çözüm' };
export const dersTuruOku = (v: unknown): DersTuru => (v === 'grup' || v === 'soru_cozum' ? v : 'normal');

export interface ProgramSatiri {
  id: string;
  gun: number;
  sira: number;
  classId: string;
  ders: string;
  teacherId: string;
  gecerliBas: string;
  gecerliBit: string | null;
  tur?: DersTuru; // Aşama 647 (yoksa normal)
}

export interface YoklamaOgrenci {
  id: string;
  ad: string;
  no: string;
  status: YoklamaDurum | null;
  note: string;
  izin: 'izinli' | 'raporlu' | null; // Aşama 232: gün boyu izin
  bildirildi: boolean; // Aşama 232: veliye ders sonu bildirimi gitti
}

export interface YoklamaGecmis {
  at: string;
  ad: string;
  eski: YoklamaDurum | null;
  yeni: YoklamaDurum | null;
  kim: string;
}

export interface YoklamaAcik {
  classId: string;
  classAd: string;
  tarih: string;
  sira: number;
  ders: string;
  bas: string | null;
  bit: string | null;
  teacherAdlari: string[];
  oturum: OturumOzet | null;
  yazabilir: boolean;
  ogrenciler: YoklamaOgrenci[];
  yonetici: boolean; // Aşama 232
  vekil: { id: string; ad: string } | null; // Aşama 232
  gecmis: YoklamaGecmis[]; // Aşama 232: değişiklik geçmişi (son 50)
  gruplar: YoklamaGrup[]; // Aşama 649: grup saatinde grupların durumu (grup saati değilse ya da SQL 649 yoksa boş)
  grupFiltre: boolean; // Aşama 649: liste yalnız benim grubum
}

/** Aşama 649: grup saatinde bir grubun yoklama durumu */
export interface YoklamaGrup {
  no: number;
  ad: string;
  ogretmen: string;
  sayi: number;
  alindi: boolean;
}

/** Aşama 649: grubun görünen adı (ad boşsa "N. grup") */
export const grupAdi = (g: { no: number; ad: string }) => g.ad.trim() || `${g.no}. grup`;

export interface Bekleyen {
  tarih: string;
  sira: number;
  classId: string;
  classAd: string;
  ders: string;
  bas: string | null;
}

// ---------------------------------------------------------------- hata dili
const SQL_EKSIK = "Ders programı veritabanında henüz kurulu değil. Supabase SQL Editor'de 217 numaralı SQL dosyasını çalıştırın.";

function hata(e: { message?: string; code?: string } | null | undefined): Error {
  const m = e?.message || 'İşlem yapılamadı.';
  if (e?.code === 'PGRST202' || e?.code === '42883' || e?.code === '42P01' || /could not find the function|does not exist|schema cache/i.test(m)) {
    return new Error(SQL_EKSIK);
  }
  if (/Failed to fetch|NetworkError|network/i.test(m)) return new Error('Bağlantı yok. İnternetinizi kontrol edip tekrar deneyin.');
  return new Error(m);
}

async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args || {});
  if (error) throw hata(error);
  return data as T;
}

// ---------------------------------------------------------------- dönüştürücüler
const sayiDizisi = (v: unknown): number[] => (Array.isArray(v) ? v.map((x) => Number(x)).filter((x) => Number.isFinite(x)) : []);
const yaziDizisi = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x ?? '')) : []);

function ayarCevir(a: any): DersAyar | null {
  if (!a || typeof a !== 'object') return null;
  return {
    kayitli: a.kayitli === true,
    dersSayisi: Number(a.ders_sayisi) || 8,
    gunler: sayiDizisi(a.gunler),
    saatler: Array.isArray(a.saatler) ? a.saatler.map((s: any) => ({ bas: String(s?.bas || ''), bit: String(s?.bit || '') })) : [],
    gecikmeDk: Number(a.gecikme_dk) || 40,
    uyariEpostalari: yaziDizisi(a.uyari_epostalari),
    veliBildirim: a.veli_bildirim === 'ders_sonu' || a.veli_bildirim === 'ikisi' ? a.veli_bildirim : 'gun_sonu',
    devamsizlikSinir: Number.isFinite(Number(a.devamsizlik_sinir)) && a.devamsizlik_sinir != null ? Number(a.devamsizlik_sinir) : 10,
    devamsizlikKala: Number.isFinite(Number(a.devamsizlik_kala)) && a.devamsizlik_kala != null ? Number(a.devamsizlik_kala) : 2,
    bugun: String(a.bugun || ''),
    simdi: String(a.simdi || ''),
  };
}

const tatilCevir = (v: unknown): Tatil[] =>
  Array.isArray(v) ? v.map((t: any) => ({ tarih: String(t?.tarih || ''), aciklama: String(t?.aciklama || '') })).filter((t) => t.tarih) : [];

function oturumCevir(o: any): OturumOzet | null {
  if (!o || typeof o !== 'object' || !o.id) return null;
  return {
    id: String(o.id),
    alindiAt: String(o.alindi_at || ''),
    alanAd: String(o.alan_ad || ''),
    konu: String(o.konu || ''),
    sayilar: (o.sayilar && typeof o.sayilar === 'object' ? o.sayilar : {}) as Sayilar,
  };
}

// ---------------------------------------------------------------- tarih yardımcıları (yerel takvim, UTC değil)
export function tarihYaz(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function tarihOku(s: string): Date {
  const [y, m, g] = s.split('-').map((x) => Number(x));
  return new Date(y, (m || 1) - 1, g || 1);
}
export function gunEkle(s: string, n: number): string {
  const d = tarihOku(s);
  d.setDate(d.getDate() + n);
  return tarihYaz(d);
}
/** ISO hafta günü: 1 = Pazartesi … 7 = Pazar */
export function isoGun(s: string): number {
  const g = tarihOku(s).getDay();
  return g === 0 ? 7 : g;
}
export function haftaBasi(s: string): string {
  return gunEkle(s, 1 - isoGun(s));
}
export function tarihUzun(s: string): string {
  const d = tarihOku(s);
  return `${d.getDate()} ${['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'][d.getMonth()]}`;
}

// ---------------------------------------------------------------- kurum ayarı (Aşama 217)
export async function dersAyarOku(): Promise<DersAyar | null> {
  return ayarCevir(await rpc('ders_ayar_oku'));
}

export async function dersAyarKaydet(p: {
  dersSayisi: number;
  gunler: number[];
  saatler: DersSaati[];
  gecikmeDk: number;
  epostalar: string[];
  temizle?: boolean;
}): Promise<{ ok: boolean; cakisan: number; kaldirilan: number }> {
  const r = await rpc<any>('ders_ayar_kaydet', {
    p_ders_sayisi: p.dersSayisi,
    p_gunler: p.gunler,
    p_saatler: p.saatler.slice(0, p.dersSayisi),
    p_gecikme_dk: p.gecikmeDk,
    p_epostalar: p.epostalar,
    p_temizle: p.temizle === true,
  });
  return { ok: r?.ok === true, cakisan: Number(r?.cakisan) || 0, kaldirilan: Number(r?.kaldirilan) || 0 };
}

/** İlk ders, süre ve teneffüse göre saat listesi üretir (öğle arası: verilen dersten sonra ek dakika) */
export function saatleriDoldur(ilk: string, sure: number, teneffus: number, adet: number, ogleSonra = 0, ogleDk = 0): DersSaati[] {
  const dk = (t: string) => {
    const [h, m] = t.split(':').map((x) => Number(x));
    return (h || 0) * 60 + (m || 0);
  };
  const yaz = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  const out: DersSaati[] = [];
  let t = dk(ilk);
  for (let i = 0; i < adet; i++) {
    const b = t;
    const e = b + sure;
    out.push({ bas: yaz(b), bit: yaz(e) });
    t = e + teneffus + (ogleSonra > 0 && i + 1 === ogleSonra ? ogleDk : 0);
  }
  return out;
}

// ---------------------------------------------------------------- sınıf ders öğretmenleri (Aşama 218)
export async function sinifDersOgretmenleri(kurumId: string): Promise<SinifDersOgretmen[]> {
  // Aşama 643: Supabase tek istekte en çok 1000 satır verir; büyük kurumda eşleşmeler eksik kalıyordu
  const { data, error } = await fetchAllRows('sinif_ders_ogretmen', (q) => q.eq('kurum_id', kurumId), {
    columns: 'id,class_id,ders,teacher_id',
    order: 'ders',
  });
  if (error) throw hata(error);
  return (data || []).map((r: any) => ({ id: String(r.id), classId: String(r.class_id), ders: String(r.ders), teacherId: String(r.teacher_id) }));
}

export const BIRLIKTE_OLAY = 'biliredu:ders-birlikte'; // Aşama 647: ayar değişince açık program ekranı yenilensin
// Aşama 647: sınıf-ders "öğretmenler her saate birlikte girer" ayarı (satır yoksa AÇIK). SQL 647 yoksa boş döner (hepsi açık).
export async function sinifDersBirliktelik(kurumId: string): Promise<Map<string, boolean>> {
  const { data, error } = await fetchAllRows('sinif_ders_ayar', (q) => q.eq('kurum_id', kurumId), { columns: 'id,class_id,ders,birlikte' });
  if (error) return new Map();
  return new Map((data || []).map((r: any) => [`${r.class_id}|${r.ders}`, r.birlikte !== false]));
}

export async function sinifDersBirlikteKaydet(classId: string, ders: string, birlikte: boolean): Promise<number> {
  try {
    const r = await rpc<any>('sinif_ders_birlikte_kaydet', { p_class_id: classId, p_ders: ders, p_birlikte: birlikte });
    window.dispatchEvent(new Event(BIRLIKTE_OLAY));
    return Number(r?.eklenen_saat) || 0;
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_647) : e;
  }
}

// ---------------------------------------------------------------- Aşama 648: ders grupları (sabit öğrenci listesi)
export interface DersGrup {
  classId: string;
  ders: string;
  no: number;
  ad: string;
  teacherId: string; // '' = seçilmedi
}
export interface DersGrupUye {
  classId: string;
  ders: string;
  studentId: string;
  grupNo: number;
}
const SQL_EKSIK_648 = "Ders grupları veritabanında henüz kurulu değil. Supabase SQL Editor'de 648 numaralı SQL dosyasını çalıştırın.";

/** Kurumun bütün ders grupları ve üyeleri. SQL 648 kurulu değilse null. */
export async function dersGruplari(kurumId: string): Promise<{ gruplar: DersGrup[]; uyeler: DersGrupUye[] } | null> {
  const [g, u] = await Promise.all([
    fetchAllRows('ders_grup', (q) => q.eq('kurum_id', kurumId), { columns: 'id,class_id,ders,no,ad,teacher_id' }),
    fetchAllRows('ders_grup_ogrenci', (q) => q.eq('kurum_id', kurumId), { columns: 'id,class_id,ders,student_id,grup_no' }),
  ]);
  if (g.error || u.error) {
    const e = g.error || u.error;
    if (/does not exist|could not find|schema cache/i.test(String(e?.message || ''))) return null;
    throw hata(e);
  }
  return {
    gruplar: (g.data || []).map((r: any) => ({ classId: String(r.class_id), ders: String(r.ders), no: Number(r.no), ad: String(r.ad || ''), teacherId: String(r.teacher_id || '') })),
    uyeler: (u.data || []).map((r: any) => ({ classId: String(r.class_id), ders: String(r.ders), studentId: String(r.student_id), grupNo: Number(r.grup_no) })),
  };
}

/** Bir sınıf-dersin gruplarını tek işlemde yazar. Boş ya da tek grup = sınıf bütün (gruplar silinir). */
export async function dersGrupKaydet(
  classId: string,
  ders: string,
  gruplar: { no: number; ad: string; teacherId: string; ogrenciler: string[] }[]
): Promise<void> {
  const p_gruplar = gruplar.length < 2 ? [] : gruplar.map((x) => ({ no: x.no, ad: x.ad, teacher_id: x.teacherId || null, ogrenciler: x.ogrenciler }));
  try {
    await rpc('ders_grup_kaydet', { p_class_id: classId, p_ders: ders, p_gruplar });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_648) : e;
  }
}

// ---------------------------------------------------------------- Aşama 650: ek ziller (güne / kademeye göre, isteğe bağlı)
export interface EkZil {
  ad: string;
  gunler: number[]; // boş = her gün
  seviyeler: number[]; // boş = bütün kademeler
  saatler: DersSaati[];
}
const SQL_EKSIK_650 = "Ek ziller veritabanında henüz kurulu değil. Supabase SQL Editor'de 650 numaralı SQL dosyasını çalıştırın.";

/** Ders hücresinin saati: sınıfın o günkü zili, yoksa kurumun tek zil listesi */
export function hucreSaati(h: { sira: number; zilBas?: string | null; zilBit?: string | null }, ayar: DersAyar | null | undefined): DersSaati {
  if (h.zilBas) return { bas: h.zilBas, bit: h.zilBit || '' };
  return ayar?.saatler[h.sira - 1] || { bas: '', bit: '' };
}

/** Kurumun ek zilleri. Tablo yoksa (SQL 650 kurulu değil) null. */
export async function ekZiller(kurumId: string): Promise<EkZil[] | null> {
  const r = await fetchAllRows('ders_zil_ozel', (q) => q.eq('kurum_id', kurumId), { columns: 'id,sira,ad,gunler,seviyeler,saatler' });
  if (r.error) {
    if (/does not exist|could not find|schema cache/i.test(String(r.error?.message || ''))) return null;
    throw hata(r.error);
  }
  return (r.data || [])
    .slice()
    .sort((a: any, b: any) => Number(a.sira) - Number(b.sira))
    .map((x: any) => ({
      ad: String(x.ad || ''),
      gunler: (Array.isArray(x.gunler) ? x.gunler : []).map(Number),
      seviyeler: (Array.isArray(x.seviyeler) ? x.seviyeler : []).map(Number),
      saatler: (Array.isArray(x.saatler) ? x.saatler : []).map((s: any) => ({ bas: String(s?.bas || ''), bit: String(s?.bit || '') })),
    }));
}

/** Kurumun bütün ek zillerini tek işlemde yazar (boş liste = hepsi silinir, her yer kurum zilinden çalışır) */
export async function ekZilKaydet(liste: EkZil[]): Promise<void> {
  try {
    await rpc('ders_zil_kaydet', { p_liste: liste.map((z) => ({ ad: z.ad.trim(), gunler: z.gunler, seviyeler: z.seviyeler, saatler: z.saatler })) });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_650) : e;
  }
}

// ---------------------------------------------------------------- Aşama 651: nöbet çizelgesi (haftalık sabit)
export interface NobetGorev {
  gun: number; // 1 = Pazartesi … 7 = Pazar
  teacherId: string;
}
export interface NobetYeri {
  ad: string;
  gorevler: NobetGorev[];
}
const SQL_EKSIK_651 = "Nöbet çizelgesi veritabanında henüz kurulu değil. Supabase SQL Editor'de 651 numaralı SQL dosyasını çalıştırın.";

/** Kurumun nöbet çizelgesi (yer sırasıyla). Tablo yoksa (SQL 651 kurulu değil) null. */
export async function nobetCizelgesi(kurumId: string): Promise<NobetYeri[] | null> {
  const [y, g] = await Promise.all([
    fetchAllRows('nobet_yer', (q) => q.eq('kurum_id', kurumId), { columns: 'id,sira,ad' }),
    fetchAllRows('nobet_gorev', (q) => q.eq('kurum_id', kurumId), { columns: 'id,yer_id,gun,teacher_id' }),
  ]);
  if (y.error || g.error) {
    const e = y.error || g.error;
    if (/does not exist|could not find|schema cache/i.test(String(e?.message || ''))) return null;
    throw hata(e);
  }
  return (y.data || [])
    .slice()
    .sort((a: any, b: any) => Number(a.sira) - Number(b.sira))
    .map((r: any) => ({
      ad: String(r.ad || ''),
      gorevler: (g.data || [])
        .filter((x: any) => x.yer_id === r.id)
        .map((x: any) => ({ gun: Number(x.gun), teacherId: String(x.teacher_id) }))
        .sort((a: NobetGorev, b: NobetGorev) => a.gun - b.gun),
    }));
}

/** Öğretmenin haftalık nöbetleri: gün → yer adı (çizelge yoksa boş) */
export async function nobetlerim(kurumId: string, teacherId: string): Promise<Map<number, string>> {
  const m = new Map<number, string>();
  const c = await nobetCizelgesi(kurumId).catch(() => null);
  for (const y of c || []) for (const g of y.gorevler) if (g.teacherId === teacherId) m.set(g.gun, y.ad);
  return m;
}

/** Bütün çizelgeyi tek işlemde yazar (boş liste = çizelge silinir) */
export async function nobetKaydet(liste: NobetYeri[]): Promise<void> {
  try {
    await rpc('nobet_kaydet', { p_cizelge: liste.map((y) => ({ ad: y.ad.trim(), gorevler: y.gorevler.map((g) => ({ gun: g.gun, teacher_id: g.teacherId })) })) });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_651) : e;
  }
}

export async function sinifDersOgretmenEkle(classId: string, ders: string, teacherId: string): Promise<void> {
  await rpc('sinif_ders_ogretmen_ekle', { p_class_id: classId, p_ders: ders, p_teacher_id: teacherId });
}

// Aşama 238: aynı öğretmeni birden çok sınıfa tek işlemde yazar (biri hata verirse hiçbiri yazılmaz; zaten yazılı olan atlanır)
const SQL_EKSIK_238 = "Toplu ekleme veritabanında henüz kurulu değil. Supabase SQL Editor'de 238 numaralı SQL dosyasını çalıştırın.";

export async function sinifDersOgretmenTopluEkle(classIds: string[], ders: string, teacherId: string): Promise<void> {
  const ids = Array.from(new Set(classIds.filter(Boolean)));
  if (!ids.length) return;
  // Aşama 239: tek sınıf da bu yoldan — derse sonradan eklenen öğretmen dersin mevcut program saatlerine de yazılır (ortak ders)
  try {
    await rpc('sinif_ders_ogretmen_toplu_ekle', { p_class_ids: ids, p_ders: ders, p_teacher_id: teacherId });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_238) : e;
  }
}

/** teacherId verilmezse ders bütün öğretmenleriyle kaldırılır. Programdaki bugün ve sonraki saatler de kapanır. */
export async function sinifDersOgretmenCikar(classId: string, ders: string, teacherId?: string | null): Promise<number> {
  const r = await rpc<any>('sinif_ders_ogretmen_cikar', { p_class_id: classId, p_ders: ders, p_teacher_id: teacherId || null });
  return Number(r?.kapanan_saat) || 0;
}

// ---------------------------------------------------------------- Aşama 377: sınıflar ve dersler (öğretmen düzenleme)
const SQL_EKSIK_377 = "Sınıflar ve dersler veritabanında henüz kurulu değil. Supabase SQL Editor'de 377 numaralı SQL dosyasını çalıştırın.";

export type SubeDurum = 'yok' | 'gorur' | 'ders';

/** Şube → sınıf öğretmeni (teachers.id). SQL 377 kurulmamışsa kurulu:false, boş liste. */
export async function sinifOgretmenleri(kurumId: string): Promise<{ kurulu: boolean; harita: Record<string, string> }> {
  const { data, error } = await supabase.from('sinif_ogretmeni').select('class_id,teacher_id').eq('kurum_id', kurumId);
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205' || /sinif_ogretmeni|schema cache|does not exist/i.test(error.message || '')) {
      return { kurulu: false, harita: {} };
    }
    throw hata(error);
  }
  const harita: Record<string, string> = {};
  for (const r of (data || []) as any[]) harita[String(r.class_id)] = String(r.teacher_id);
  return { kurulu: true, harita };
}

export interface OgretmenSiniflariIstek {
  teacherId: string;
  ders: string;
  /** yalnız değişen şubeler */
  siniflar: Array<{ classId: string; durum: SubeDurum }>;
  /** "Değiştir" seçilen şubeler: dersin diğer öğretmenleri çıkar (diğerlerinde ders ortak olur) */
  degistir: string[];
  sinifOgretmeni: Array<{ classId: string; on: boolean }>;
  /** null: kademe değişmedi */
  kademe: { grades: number[]; all: boolean } | null;
}

/** Hepsi tek işlemde (bir şube hata verirse hiçbiri yazılmaz). */
export async function ogretmenSiniflariKaydet(i: OgretmenSiniflariIstek): Promise<void> {
  try {
    await rpc('ogretmen_siniflari_kaydet', {
      p_teacher_id: i.teacherId,
      p_ders: i.ders,
      p_siniflar: i.siniflar.map((x) => ({ class_id: x.classId, durum: x.durum })),
      p_degistir: i.degistir,
      p_sinif_ogretmeni: i.sinifOgretmeni.map((x) => ({ class_id: x.classId, on: x.on })),
      p_kademeler: i.kademe ? i.kademe.grades : null,
      p_tum_kademe: i.kademe ? i.kademe.all : false,
    });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_377) : e;
  }
}

// ---------------------------------------------------------------- program (Aşama 219)
/**
 * Yürürlükteki (ileriye dönük) program: bitiş tarihi olmayan satırlar (yönetici düzenleme ekranı).
 * Aşama 231: başlamış bugünkü ders saati değişince yeni satır yarından başlar, eskisi bugün kapanır;
 * ekran bu yüzden kapanmamış satırları gösterir. bugun parametresi eski çağıranlar için duruyor.
 */
export async function guncelProgram(kurumId: string, bugun?: string): Promise<ProgramSatiri[]> {
  // Aşama 643: sayfalı okuma (1000 satırı geçen programda ızgara, adım kartları ve ana sayfa eksik ders gösteriyordu)
  const { data, error } = await fetchAllRows('ders_programi', (q) => q.eq('kurum_id', kurumId).is('gecerli_bit', null), {
    columns: 'id,gun,sira,class_id,ders,teacher_id,gecerli_bas,gecerli_bit,tur', // Aşama 647: tur
  });
  if (error) throw hata(error);
  return (data || []).map((r: any) => ({
    id: String(r.id),
    gun: Number(r.gun),
    sira: Number(r.sira),
    classId: String(r.class_id),
    ders: String(r.ders),
    teacherId: String(r.teacher_id),
    gecerliBas: String(r.gecerli_bas),
    gecerliBit: r.gecerli_bit ? String(r.gecerli_bit) : null,
    tur: dersTuruOku(r.tur),
  }));
}

export async function programOgretmenAta(teacherId: string, gun: number, sira: number, classId: string | null, ders: string | null): Promise<void> {
  await rpc('ders_programi_ata', { p_teacher_id: teacherId, p_gun: gun, p_sira: sira, p_class_id: classId, p_ders: ders });
}

export async function programSinifAta(classId: string, gun: number, sira: number, ders: string | null, teacherIds: string[]): Promise<void> {
  await rpc('ders_programi_sinif_ata', { p_class_id: classId, p_gun: gun, p_sira: sira, p_ders: ders, p_teacher_ids: teacherIds });
}

// Aşama 237: ekrandaki bütün program değişiklikleri tek Kaydet ile, tek işlemde (biri hata verirse hiçbiri yazılmaz)
export type ProgramIslem =
  | { tur: 'ogretmen'; teacherId: string; gun: number; sira: number; classId: string | null; ders: string | null }
  | { tur: 'sinif'; classId: string; gun: number; sira: number; ders: string | null; teacherIds: string[]; dersTuru?: DersTuru };

const SQL_EKSIK_647 = "Ders türü veritabanında henüz kurulu değil. Supabase SQL Editor'de 647 numaralı SQL dosyasını çalıştırın.";
const SQL_EKSIK_237 = "Toplu kayıt veritabanında henüz kurulu değil. Supabase SQL Editor'de 237 numaralı SQL dosyasını çalıştırın.";

// Aşama 653: işlemlerin veritabanı biçimi (Kaydet ve Yayımla aynı)
const islemYuku = (islemler: ProgramIslem[]) =>
  islemler.map((i) =>
    i.tur === 'ogretmen'
      ? { tur: 'ogretmen', teacher_id: i.teacherId, gun: i.gun, sira: i.sira, class_id: i.classId || '', ders: i.ders || '' }
      : // Aşama 647: sınıf hücresi 'saat' işlemiyle (tür + saatin öğretmenleri) yazılır
        { tur: 'saat', class_id: i.classId, gun: i.gun, sira: i.sira, ders: i.ders || '', teacher_ids: i.teacherIds, ders_turu: i.dersTuru || 'normal' }
  );

export async function programTopluKaydet(islemler: ProgramIslem[]): Promise<void> {
  if (!islemler.length) return;
  const p_islemler = islemYuku(islemler);
  try {
    await rpc('ders_programi_toplu_kaydet', { p_islemler });
  } catch (e: any) {
    if (e?.message === SQL_EKSIK) throw new Error(SQL_EKSIK_237);
    if (/Bilinmeyen işlem/.test(String(e?.message || ''))) throw new Error(SQL_EKSIK_647);
    throw e;
  }
}

// ---------------------------------------------------------------- Aşama 653: taslak ve yürürlük tarihiyle yayımlama
export interface ProgramTaslagi {
  islemler: ProgramIslem[];
  yururluk: string; // '' = hemen (bugünkü kural)
  ad: string; // son saklayan
  at: string;
}
const SQL_EKSIK_653 = "Taslak ve yürürlük tarihi veritabanında henüz kurulu değil. Supabase SQL Editor'de 653 numaralı SQL dosyasını çalıştırın.";
const islemOku = (x: any): ProgramIslem | null => {
  if (!x || typeof x !== 'object' || !Number.isInteger(x.gun) || !Number.isInteger(x.sira)) return null;
  if (x.tur === 'ogretmen' && typeof x.teacherId === 'string') return { tur: 'ogretmen', teacherId: x.teacherId, gun: x.gun, sira: x.sira, classId: x.classId || null, ders: x.ders || null } as ProgramIslem;
  if (x.tur === 'sinif' && typeof x.classId === 'string')
    return { tur: 'sinif', classId: x.classId, gun: x.gun, sira: x.sira, ders: x.ders || null, teacherIds: Array.isArray(x.teacherIds) ? x.teacherIds.map(String) : [], dersTuru: dersTuruOku(x.dersTuru) } as ProgramIslem;
  return null;
};

/** Sunucuda saklı taslak (yoksa ya da SQL 653 kurulu değilse null) */
export async function programTaslagi(kurumId: string): Promise<ProgramTaslagi | null> {
  const { data, error } = await fetchAllRows('ders_program_taslak', (q) => q.eq('kurum_id', kurumId), { columns: 'id,islemler,yururluk,updated_ad,updated_at' });
  if (error || !data?.length) return null;
  const r: any = data[0];
  const islemler = (Array.isArray(r.islemler) ? r.islemler : []).map(islemOku).filter(Boolean) as ProgramIslem[];
  return islemler.length ? { islemler, yururluk: r.yururluk ? String(r.yururluk).slice(0, 10) : '', ad: String(r.updated_ad || ''), at: String(r.updated_at || '') } : null;
}

/** Taslağı sunucuda sakla (boş liste = saklı taslak silinir) */
export async function programTaslakSakla(islemler: ProgramIslem[], yururluk: string): Promise<void> {
  try {
    await rpc('ders_taslak_kaydet', { p_islemler: islemler, p_yururluk: yururluk || null });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_653) : e;
  }
}

/** Yayımla: değişiklikler yürürlük tarihinden ('' = hemen, bugünkü kural) itibaren geçer; saklı taslak silinir */
export async function programYayimla(islemler: ProgramIslem[], yururluk: string): Promise<void> {
  if (!islemler.length) return;
  try {
    await rpc('ders_program_yayimla', { p_islemler: islemYuku(islemler), p_tarih: yururluk || null });
  } catch (e: any) {
    // SQL 653 yoksa tarihsiz yayımlama eski Kaydet yoluyla yapılır
    if (e?.message === SQL_EKSIK && !yururluk) return programTopluKaydet(islemler);
    if (e?.message === SQL_EKSIK) throw new Error(SQL_EKSIK_653);
    if (/Bilinmeyen işlem/.test(String(e?.message || ''))) throw new Error(SQL_EKSIK_647);
    throw e;
  }
}

// ---------------------------------------------------------------- öğretmen Dersler sayfası (Aşama 220)
export async function haftaOku(bas: string, opts?: { teacherId?: string | null; classId?: string | null }): Promise<HaftaVeri> {
  const r = await rpc<any>('ders_programi_hafta', {
    p_bas: bas,
    p_teacher_id: opts?.teacherId || null,
    p_class_id: opts?.classId || null,
  });
  const hucreler: HaftaHucre[] = Array.isArray(r?.hucreler)
    ? r.hucreler.map((h: any) => ({
        tarih: String(h.tarih),
        gun: Number(h.gun),
        sira: Number(h.sira),
        classId: String(h.class_id),
        classAd: String(h.class_ad || h.class_id),
        ders: String(h.ders || ''),
        teacherIds: yaziDizisi(h.teacher_ids),
        teacherAdlari: yaziDizisi(h.teacher_adlari),
        oturum: oturumCevir(h.oturum),
        vekilAd: String(h.vekil_ad || ''),
        benimVekil: h.benim_vekil === true,
        tur: dersTuruOku(h.tur), // Aşama 647
        grupEksik: h.grup_eksik === true, // Aşama 649
        zilBas: h.zil_bas ? String(h.zil_bas) : null, // Aşama 650
        zilBit: h.zil_bit ? String(h.zil_bit) : null,
      }))
    : [];
  // Aşama 645: sınıf öğretmeni olduğum sınıflar
  const siniflarim = Array.isArray(r?.siniflarim)
    ? r.siniflarim.map((x: any) => ({ classId: String(x.class_id), classAd: String(x.class_ad || x.class_id) }))
    : [];
  return { ayar: ayarCevir(r?.ayar), hucreler, tatiller: tatilCevir(r?.tatiller), siniflarim };
}

export async function bekleyenlerim(): Promise<Bekleyen[]> {
  const r = await rpc<any>('ders_bekleyenlerim');
  return Array.isArray(r)
    ? r.map((x: any) => ({
        tarih: String(x.tarih),
        sira: Number(x.sira),
        classId: String(x.class_id),
        classAd: String(x.class_ad || x.class_id),
        ders: String(x.ders || ''),
        bas: x.bas ? String(x.bas) : null,
      }))
    : [];
}

export async function yoklamaAc(classId: string, tarih: string, sira: number): Promise<YoklamaAcik> {
  const r = await rpc<any>('ders_yoklama_ac', { p_class_id: classId, p_tarih: tarih, p_sira: sira });
  return {
    classId: String(r?.class_id || classId),
    classAd: String(r?.class_ad || classId),
    tarih: String(r?.tarih || tarih),
    sira: Number(r?.sira) || sira,
    ders: String(r?.ders || ''),
    bas: r?.bas ? String(r.bas) : null,
    bit: r?.bit ? String(r.bit) : null,
    teacherAdlari: yaziDizisi(r?.teacher_adlari),
    oturum: oturumCevir(r?.oturum),
    yazabilir: r?.yazabilir === true,
    ogrenciler: Array.isArray(r?.ogrenciler)
      ? r.ogrenciler.map((o: any) => ({
          id: String(o.id),
          ad: String(o.ad || ''),
          no: String(o.no || ''),
          status: (['present', 'absent', 'late', 'excused'].includes(o.status) ? o.status : null) as YoklamaDurum | null,
          note: String(o.note || ''),
          izin: o.izin === 'raporlu' ? 'raporlu' : o.izin === 'izinli' ? 'izinli' : null,
          bildirildi: o.bildirildi === true,
        }))
      : [],
    yonetici: r?.yonetici === true,
    vekil: r?.vekil && r.vekil.id ? { id: String(r.vekil.id), ad: String(r.vekil.ad || '') } : null,
    gecmis: Array.isArray(r?.gecmis)
      ? r.gecmis.map((g: any) => ({
          at: String(g.at || ''),
          ad: String(g.ad || ''),
          eski: (DURUMLAR.includes(g.eski) ? g.eski : null) as YoklamaDurum | null,
          yeni: (DURUMLAR.includes(g.yeni) ? g.yeni : null) as YoklamaDurum | null,
          kim: String(g.kim || ''),
        }))
      : [],
    // Aşama 649
    gruplar: Array.isArray(r?.gruplar)
      ? r.gruplar.map((g: any) => ({
          no: Number(g.no) || 0,
          ad: String(g.ad || ''),
          ogretmen: String(g.ogretmen || ''),
          sayi: Number(g.sayi) || 0,
          alindi: g.alindi === true,
        }))
      : [],
    grupFiltre: r?.grup_filtre === true,
  };
}

const DURUMLAR = ['present', 'absent', 'late', 'excused'];

export async function yoklamaKaydet(p: {
  classId: string;
  tarih: string;
  sira: number;
  konu: string;
  kayitlar: Array<{ id: string; status: YoklamaDurum; note?: string }>;
}): Promise<{ sayilar: Sayilar; alanAd: string }> {
  const r = await rpc<any>('ders_yoklama_kaydet', {
    p_class_id: p.classId,
    p_tarih: p.tarih,
    p_sira: p.sira,
    p_konu: p.konu,
    p_kayitlar: p.kayitlar.map((k) => ({ id: k.id, status: k.status, note: k.note || '' })),
  });
  return { sayilar: (r?.sayilar || {}) as Sayilar, alanAd: String(r?.alan_ad || '') };
}

// ---------------------------------------------------------------- canlı güncelleme
export type DersTablo = 'kurum_ders_ayar' | 'sinif_ders_ogretmen' | 'ders_programi' | 'ders_yoklama_oturum' | 'kurum_ders_tatil' | 'ders_vekil' | 'ders_gun_izin'; // 231: tatil · 232: vekil, gün boyu izin

/**
 * Açık ekran için kendi kurumunun ders tablolarını dinler. Değişiklik gelince (kısa beklemeyle tek sefer) onChange çağrılır.
 * Ekran sekmesine dönülünce de çağrılır (kanal kapalıysa ya da uzun ayrılıktan sonra; arada kaçan olaylar için).
 * Dönen işlev dinlemeyi kapatır.
 */
export function dersCanliDinle(kurumId: string | null | undefined, tablolar: DersTablo[], onChange: () => void): () => void {
  if (!kurumId) return () => {};
  let zaman: ReturnType<typeof setTimeout> | null = null;
  const tetik = () => {
    if (zaman) clearTimeout(zaman);
    zaman = setTimeout(() => {
      zaman = null;
      onChange();
    }, 300);
  };
  // Aşama 349c: kanal artık ortak. Tek kanal kuruluysa (sql/349a + 349c) sinyal kişinin kanalından gelir; kurulmadıysa
  // tablo başına tek ortak kanal açılır (eskiden her bileşen kendi kanalını açıyordu). Kanal kopup geri gelince arada
  // kaçan için dinleyiciler bir kez çağrılır (dataService). Kendi kurumunu dinler.
  const birak = dataService.tabloDinle(tablolar, tetik);
  // Aşama 303: kanal açıkken kısa ayrılıklarda değişiklik zaten kanaldan gelir; sekmeye dönüşte yalnız kanal kapalıysa
  // ya da uzun ayrılıktan (kanal kopmuş olabilir) sonra okunur.
  const donusBirak = donusteCalistir((uzakta) => {
    if (!dataService.tablolarCanli(tablolar) || uzakta >= UZUN_AYRILIK_MS) tetik();
  });
  return () => {
    donusBirak();
    birak();
    if (zaman) clearTimeout(zaman);
  };
}

// ============================================================================
// Aşama 221: YOKLAMA TAKİBİ ve KURUM RAPORU (yalnız idare; hepsi sunucuda, kendi kurumunda hesaplanır)
// ============================================================================
const SQL_EKSIK_221 = "Yoklama takibi veritabanında henüz kurulu değil. Supabase SQL Editor'de 221 numaralı SQL dosyasını çalıştırın.";

async function rpc221<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await rpc<T>(fn, args);
  } catch (e: any) {
    if (e?.message === SQL_EKSIK) throw new Error(SQL_EKSIK_221);
    throw e;
  }
}

export type GunDurum = 'alindi' | 'geciken' | 'bekliyor' | 'sonra';

export interface GecikenDers {
  classId: string;
  classAd: string;
  sira: number;
  ders: string;
  bas: string;
  bit: string;
  teacherAdlari: string[];
}

export interface BugunOzet {
  kayitli: boolean;
  gecikmeDk: number;
  gecikenler: GecikenDers[];
  gelmeyen: number;
}

export interface GunHucre {
  classId: string;
  classAd: string;
  sira: number;
  ders: string;
  teacherAdlari: string[];
  durum: GunDurum;
  oturum: { alanAd: string; alindiAt: string; sayilar: Sayilar; gec: boolean } | null;
}

export interface DevamsizlikSatiri {
  studentId: string;
  ad: string;
  no: string;
  classAd: string;
  absent: number;
  late: number;
  excused: number;
  gun: number;
  toplam: number;
}

export interface OgretmenYoklamaSatiri {
  teacherId: string;
  ad: string;
  planli: number;
  alinan: number;
  alinmayan: number;
  gec: number;
}

/** İdare ana sayfası: bugün geciken dersler + bugün (derste) gelmeyen öğrenci sayısı. İdare değilse null. */
export async function ozetBugun(): Promise<BugunOzet | null> {
  const r = await rpc221<any>('ders_ozet_bugun');
  if (!r || typeof r !== 'object') return null;
  return {
    kayitli: r.kayitli === true,
    gecikmeDk: Number(r.gecikme_dk) || 40,
    gelmeyen: Number(r.gelmeyen) || 0,
    gecikenler: Array.isArray(r.gecikenler)
      ? r.gecikenler.map((g: any) => ({
          classId: String(g.class_id),
          classAd: String(g.class_ad || g.class_id),
          sira: Number(g.sira),
          ders: String(g.ders || ''),
          bas: String(g.bas || ''),
          bit: String(g.bit || ''),
          teacherAdlari: yaziDizisi(g.teacher_adlari),
        }))
      : [],
  };
}

export async function gunTablosu(tarih: string): Promise<{ ayar: DersAyar | null; hucreler: GunHucre[] }> {
  const r = await rpc221<any>('ders_gun_tablosu', { p_tarih: tarih });
  const hucreler: GunHucre[] = Array.isArray(r?.hucreler)
    ? r.hucreler.map((h: any) => ({
        classId: String(h.class_id),
        classAd: String(h.class_ad || h.class_id),
        sira: Number(h.sira),
        ders: String(h.ders || ''),
        teacherAdlari: yaziDizisi(h.teacher_adlari),
        durum: (['alindi', 'geciken', 'bekliyor', 'sonra'].includes(h.durum) ? h.durum : 'sonra') as GunDurum,
        oturum: h.oturum
          ? {
              alanAd: String(h.oturum.alan_ad || ''),
              alindiAt: String(h.oturum.alindi_at || ''),
              sayilar: (h.oturum.sayilar && typeof h.oturum.sayilar === 'object' ? h.oturum.sayilar : {}) as Sayilar,
              gec: h.oturum.gec === true,
            }
          : null,
      }))
    : [];
  return { ayar: ayarCevir(r?.ayar), hucreler };
}

export async function devamsizlikRapor(bas: string, bit: string): Promise<DevamsizlikSatiri[]> {
  const r = await rpc221<any>('ders_devamsizlik_rapor', { p_bas: bas, p_bit: bit });
  return Array.isArray(r?.ogrenciler)
    ? r.ogrenciler.map((x: any) => ({
        studentId: String(x.student_id),
        ad: String(x.ad || ''),
        no: String(x.no || ''),
        classAd: String(x.class_ad || ''),
        absent: Number(x.absent) || 0,
        late: Number(x.late) || 0,
        excused: Number(x.excused) || 0,
        gun: Number(x.gun) || 0,
        toplam: Number(x.toplam) || 0,
      }))
    : [];
}

export async function ogretmenYoklamaRapor(bas: string, bit: string): Promise<OgretmenYoklamaSatiri[]> {
  const r = await rpc221<any>('ders_ogretmen_rapor', { p_bas: bas, p_bit: bit });
  return Array.isArray(r?.ogretmenler)
    ? r.ogretmenler.map((x: any) => ({
        teacherId: String(x.teacher_id),
        ad: String(x.ad || ''),
        planli: Number(x.planli) || 0,
        alinan: Number(x.alinan) || 0,
        alinmayan: Number(x.alinmayan) || 0,
        gec: Number(x.gec) || 0,
      }))
    : [];
}

// ============================================================================
// Aşama 246: DEVAMSIZLIĞI ARTANLAR (müdür ana sayfası) — yalnız idare.
// "Özürsüz gün" = o gün alınan bütün ders yoklamalarında "Gelmedi" (devamsızlık sınırı uyarısıyla aynı tanım).
// Aralıkta en az enAz özürsüz günü olan öğrenciler; her biri için o günler ve eğitim yılı başından bu yana toplam.
// ============================================================================
export interface DevamsizlikArtan {
  studentId: string;
  ad: string;
  sinif: string;
  gunler: string[]; // aralıktaki özürsüz günler (YYYY-AA-GG)
  yilGun: number; // eğitim yılı başından aralığın sonuna kadar özürsüz gün
}
export interface DevamsizlikArtanlar {
  sinir: number; // 0 = sınır kapalı
  kala: number;
  ogrenciler: DevamsizlikArtan[];
}
const SQL_EKSIK_246 = "Müdür ana sayfası veritabanında henüz kurulu değil. Supabase SQL Editor'de 246 numaralı SQL dosyasını çalıştırın.";

export async function devamsizlikArtanlar(bas: string, bit: string, enAz = 2): Promise<DevamsizlikArtanlar> {
  let r: any;
  try {
    r = await rpc<any>('ders_devamsizlik_artanlar', { p_bas: bas, p_bit: bit, p_en_az: enAz });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_246) : e;
  }
  return {
    sinir: Number(r?.sinir) || 0,
    kala: Number(r?.kala) || 0,
    ogrenciler: Array.isArray(r?.ogrenciler)
      ? r.ogrenciler.map((x: any) => ({
          studentId: String(x.student_id),
          ad: String(x.ad || ''),
          sinif: String(x.sinif || ''),
          gunler: yaziDizisi(x.gunler).map((g) => g.slice(0, 10)),
          yilGun: Number(x.yil_gun) || 0,
        }))
      : [],
  };
}

// ============================================================================
// Aşama 249: REHBERLİK ANA SAYFASI — ders yoklamasının YALNIZ OKUNUR özeti (rehberlik ve idare).
// Aralıkta derse gelmeyen / geç gelen öğrencilerin gün gün sayıları, kurumda yoklama alınmış günler,
// eğitim yılı başından özürsüz gün (devamsızlık sınırıyla aynı tanım) ve kurumun sınır ayarı.
// Veritabanı da denetler: kuruma Not-Devamsızlık bölümü kapalıysa hiçbir bilgi dönmez.
// ============================================================================
export interface RehberlikDersGun {
  tarih: string;
  gelmedi: number; // o gün "Gelmedi" yazılan ders sayısı
  gec: number;
  izinli: number;
  ders: number; // o gün öğrenci için alınan ders yoklaması
}
export interface RehberlikDersOgrenci {
  studentId: string;
  yilGun: number;
  kayit: RehberlikDersGun[];
}
export interface RehberlikDersOzet {
  sinir: number; // 0 = sınır kapalı
  kala: number;
  gunler: string[]; // kurumda yoklama alınmış günler
  ogrenciler: RehberlikDersOgrenci[];
}
const SQL_EKSIK_249 = "Rehberlik ana sayfası veritabanında henüz kurulu değil. Supabase SQL Editor'de 249 numaralı SQL dosyasını çalıştırın.";

export async function rehberlikDersOzet(bas: string, bit: string): Promise<RehberlikDersOzet> {
  let r: any;
  try {
    r = await rpc<any>('rehberlik_ders_ozet', { p_bas: bas, p_bit: bit });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_249) : e;
  }
  return {
    sinir: Number(r?.sinir) || 0,
    kala: Number(r?.kala) || 0,
    gunler: yaziDizisi(r?.gunler).map((g) => g.slice(0, 10)),
    ogrenciler: Array.isArray(r?.ogrenciler)
      ? r.ogrenciler.map((x: any) => ({
          studentId: String(x.student_id),
          yilGun: Number(x.yil_gun) || 0,
          kayit: Array.isArray(x.kayit)
            ? x.kayit.map((k: any) => ({
                tarih: String(k?.t || '').slice(0, 10),
                gelmedi: Number(k?.a) || 0,
                gec: Number(k?.l) || 0,
                izinli: Number(k?.e) || 0,
                ders: Number(k?.n) || 0,
              }))
            : [],
        }))
      : [],
  };
}

// ============================================================================
// Aşama 223: ÖĞRENCİNİN KENDİ DERS DEVAMSIZLIĞI (yalnız kendi kayıtları; varsayılan bu eğitim yılı)
// ============================================================================
export interface DevamsizligimKayit {
  tarih: string;
  sira: number;
  ders: string;
  bas: string;
  status: YoklamaDurum;
  note: string;
}
export interface Devamsizligim {
  bas: string;
  bit: string;
  sayilar: Sayilar;
  gun: number;
  kayitlar: DevamsizligimKayit[];
}

/** Ders programı kurulu değilse ya da öğrenci değilse null (ekran bölümü hiç çizilmez) */
export async function devamsizligim(): Promise<Devamsizligim | null> {
  let r: any;
  try {
    r = await rpc<any>('ders_devamsizligim');
  } catch (e: any) {
    if (e?.message === SQL_EKSIK) return null; // 217 / 223 kurulu değil
    throw e;
  }
  if (!r || typeof r !== 'object') return null;
  return {
    bas: String(r.bas || ''),
    bit: String(r.bit || ''),
    sayilar: (r.sayilar && typeof r.sayilar === 'object' ? r.sayilar : {}) as Sayilar,
    gun: Number(r.gun) || 0,
    kayitlar: Array.isArray(r.kayitlar)
      ? r.kayitlar.map((k: any) => ({
          tarih: String(k.tarih || ''),
          sira: Number(k.sira) || 0,
          ders: String(k.ders || ''),
          bas: String(k.bas || ''),
          status: (['present', 'absent', 'late', 'excused'].includes(k.status) ? k.status : 'absent') as YoklamaDurum,
          note: String(k.note || ''),
        }))
      : [],
  };
}

// ============================================================================
// Aşama 231: TATİL GÜNLERİ · VELİ BİLDİRİM ZAMANI · ÖĞRENCİ DERS PROGRAMI · EXCEL'DEN PROGRAM YÜKLEME
// ============================================================================
const SQL_EKSIK_231 = "Bu özellik veritabanında henüz kurulu değil. Supabase SQL Editor'de 231 numaralı SQL dosyasını çalıştırın.";

async function rpc231<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await rpc<T>(fn, args);
  } catch (e: any) {
    if (e?.message === SQL_EKSIK) throw new Error(SQL_EKSIK_231);
    throw e;
  }
}

/** Kurumun tatil günleri (verilen tarihten sonrası; vars. bütün liste) */
export async function tatilListesi(kurumId: string, bas?: string): Promise<Tatil[]> {
  let q = supabase.from('kurum_ders_tatil').select('tarih,aciklama').eq('kurum_id', kurumId);
  if (bas) q = q.gte('tarih', bas);
  const { data, error } = await q.order('tarih');
  if (error) {
    const e = hata(error);
    throw e.message === SQL_EKSIK ? new Error(SQL_EKSIK_231) : e;
  }
  return tatilCevir(data);
}

export async function tatilEkle(bas: string, bit: string, aciklama: string): Promise<number> {
  const r = await rpc231<any>('ders_tatil_ekle', { p_bas: bas, p_bit: bit, p_aciklama: aciklama });
  return Number(r?.gun) || 0;
}

export async function tatilSil(bas: string, bit: string): Promise<number> {
  const r = await rpc231<any>('ders_tatil_sil', { p_bas: bas, p_bit: bit });
  return Number(r?.gun) || 0;
}

export async function veliBildirimKaydet(mod: VeliBildirim): Promise<void> {
  await rpc231('ders_veli_bildirim_kaydet', { p_mod: mod });
}

// ---------------------------------------------------------------- öğrenci
export interface OgrenciHucre {
  tarih: string;
  sira: number;
  ders: string;
  teacherAdlari: string[];
  durum: YoklamaDurum | null; // kendi yoklama durumu (alınmadıysa null)
  vekilAd: string; // Aşama 645: o gün bu derse giren vekil öğretmen ('' = yok)
  tur: DersTuru; // Aşama 647
  zilBas: string | null; // Aşama 650
  zilBit: string | null; // Aşama 650
}
export interface OgrenciProgram {
  ayar: DersAyar | null;
  classAd: string;
  hucreler: OgrenciHucre[];
  tatiller: Tatil[];
}

/** Öğrencinin kendi sınıfının haftası. 231 kurulu değilse ya da öğrenci değilse null (bölüm çizilmez). */
export async function ogrenciProgrami(bas: string): Promise<OgrenciProgram | null> {
  let r: any;
  try {
    r = await rpc<any>('ders_programim', { p_bas: bas });
  } catch (e: any) {
    if (e?.message === SQL_EKSIK) return null;
    throw e;
  }
  if (!r || typeof r !== 'object') return null;
  return {
    ayar: ayarCevir(r.ayar),
    classAd: String(r.class_ad || ''),
    hucreler: Array.isArray(r.hucreler)
      ? r.hucreler.map((h: any) => ({
          tarih: String(h.tarih),
          sira: Number(h.sira),
          ders: String(h.ders || ''),
          teacherAdlari: yaziDizisi(h.teacher_adlari).filter(Boolean),
          durum: (['present', 'absent', 'late', 'excused'].includes(h.durum) ? h.durum : null) as YoklamaDurum | null,
          vekilAd: String(h.vekil_ad || ''), // Aşama 645
          tur: dersTuruOku(h.tur), // Aşama 647
          zilBas: h.zil_bas ? String(h.zil_bas) : null, // Aşama 650
          zilBit: h.zil_bit ? String(h.zil_bit) : null,
        }))
      : [],
    tatiller: tatilCevir(r.tatiller),
  };
}

// ---------------------------------------------------------------- Excel'den program
export interface TopluSatir {
  satir: number; // Excel satır numarası (hata mesajı için)
  classId: string;
  gun: number;
  sira: number;
  ders: string;
  teacherIds: string[];
}
export type TopluSonuc =
  | { ok: true; deneme: boolean; sinif: number; eklenen: number; kaldirilan: number; degismeyen: number; yeniEslesme: number }
  | { ok: false; hatalar: string[]; hataSayisi: number };

/**
 * Dosyadaki her sınıfın programını dosyadakiyle değiştirir (dosyada olmayan sınıflar değişmez).
 * deneme = true: hiçbir şey yazılmaz, yalnız ne olacağı döner. Tek işlem: ya hepsi yazılır ya hiçbiri.
 */
export async function programTopluYukle(satirlar: TopluSatir[], opts: { deneme: boolean; ogretmenEkle?: boolean }): Promise<TopluSonuc> {
  const r = await rpc231<any>('ders_programi_toplu_yukle', {
    p_satirlar: satirlar.map((x) => ({ satir: x.satir, class_id: x.classId, gun: x.gun, sira: x.sira, ders: x.ders, teacher_ids: x.teacherIds })),
    p_ogretmen_ekle: opts.ogretmenEkle !== false,
    p_deneme: opts.deneme,
  });
  if (r?.ok !== true) {
    return { ok: false, hatalar: yaziDizisi(r?.hatalar), hataSayisi: Number(r?.hata_sayisi) || yaziDizisi(r?.hatalar).length };
  }
  return {
    ok: true,
    deneme: r.deneme === true,
    sinif: Number(r.sinif) || 0,
    eklenen: Number(r.eklenen) || 0,
    kaldirilan: Number(r.kaldirilan) || 0,
    degismeyen: Number(r.degismeyen) || 0,
    yeniEslesme: Number(r.yeni_eslesme) || 0,
  };
}

// ============================================================================
// Aşama 232: VEKİL ÖĞRETMEN · GÜN BOYU İZİN · DEVAMSIZLIK SINIRI
// ============================================================================
const SQL_EKSIK_232 = "Bu özellik veritabanında henüz kurulu değil. Supabase SQL Editor'de 232 numaralı SQL dosyasını çalıştırın.";

async function rpc232<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await rpc<T>(fn, args);
  } catch (e: any) {
    if (e?.message === SQL_EKSIK) throw new Error(SQL_EKSIK_232);
    throw e;
  }
}

/** O günün o saatine vekil yazar; teacherId null = vekili kaldırır (yalnız idare). */
export async function vekilAta(classId: string, tarih: string, sira: number, teacherId: string | null, aciklama = ''): Promise<void> {
  await rpc232('ders_vekil_ata', { p_class_id: classId, p_tarih: tarih, p_sira: sira, p_teacher_id: teacherId, p_aciklama: aciklama });
}

// ---------------------------------------------------------------- Aşama 652: vekil masası
export interface VekilAday {
  id: string;
  ad: string;
  sinif: boolean; // bu sınıfa giriyor
  brans: boolean; // aynı dersi veriyor
  hafta: number; // bu hafta yazılmış vekil sayısı
}
export interface VekilMasasiDers {
  sira: number;
  classId: string;
  classAd: string;
  ders: string;
  bas: string;
  bit: string;
  ortak: boolean;
  vekil: { id: string; ad: string; yerine: string } | null;
  adaylar: VekilAday[];
}
const SQL_EKSIK_652 = "Vekil masası veritabanında henüz kurulu değil. Supabase SQL Editor'de 652 numaralı SQL dosyasını çalıştırın.";

/** Gelemeyen öğretmenin o günkü dersleri ve her ders için o saatte boş öğretmenler (yalnız idare) */
export async function vekilMasasi(tarih: string, teacherId: string): Promise<{ tatil: boolean; dersler: VekilMasasiDers[] }> {
  let r: any;
  try {
    r = await rpc<any>('ders_vekil_masasi', { p_tarih: tarih, p_teacher_id: teacherId });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_652) : e;
  }
  return {
    tatil: r?.tatil === true,
    dersler: Array.isArray(r?.dersler)
      ? r.dersler.map((d: any) => ({
          sira: Number(d.sira),
          classId: String(d.class_id),
          classAd: String(d.class_ad || d.class_id),
          ders: String(d.ders || ''),
          bas: String(d.bas || ''),
          bit: String(d.bit || ''),
          ortak: d.ortak === true,
          vekil: d.vekil && d.vekil.id ? { id: String(d.vekil.id), ad: String(d.vekil.ad || ''), yerine: String(d.vekil.yerine || '') } : null,
          adaylar: Array.isArray(d.adaylar)
            ? d.adaylar.map((a: any) => ({ id: String(a.id), ad: String(a.ad || ''), sinif: a.sinif === true, brans: a.brans === true, hafta: Number(a.hafta) || 0 }))
            : [],
        }))
      : [],
  };
}

/** Vekil masasından vekil yaz / kaldır (teacherId null = kaldır); kimin yerine girdiği saklanır */
export async function vekilMasasiAta(classId: string, tarih: string, sira: number, teacherId: string | null, yerine: string): Promise<void> {
  try {
    await rpc('ders_vekil_masasi_ata', { p_class_id: classId, p_tarih: tarih, p_sira: sira, p_teacher_id: teacherId, p_yerine: teacherId ? yerine : null });
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_652) : e;
  }
}

export type IzinTur = 'izinli' | 'raporlu';
export interface GunIzin {
  studentId: string;
  tarih: string;
  tur: IzinTur;
  aciklama: string;
}

/** Aşama 247: kurumun vekil dersleri (tarih aralığı). Okuma izni 232'deki kural: kurumun ders üyeleri. */
export interface VekilKaydi {
  tarih: string;
  sira: number;
  classId: string;
  teacherId: string;
  aciklama: string;
}
export async function vekilListesi(kurumId: string, bas: string, bit: string): Promise<VekilKaydi[]> {
  const { data, error } = await supabase
    .from('ders_vekil')
    .select('tarih,sira,class_id,teacher_id,aciklama')
    .eq('kurum_id', kurumId)
    .gte('tarih', bas)
    .lte('tarih', bit)
    .order('tarih')
    .limit(2000);
  if (error) {
    const e = hata(error);
    throw e.message === SQL_EKSIK ? new Error(SQL_EKSIK_232) : e;
  }
  return (data || []).map((x: any) => ({
    tarih: String(x.tarih),
    sira: Number(x.sira),
    classId: String(x.class_id),
    teacherId: String(x.teacher_id),
    aciklama: String(x.aciklama || ''),
  }));
}

/** Kurumun gün boyu izinleri (verilen tarihten sonrası) */
export async function izinListesi(kurumId: string, bas: string): Promise<GunIzin[]> {
  const { data, error } = await supabase
    .from('ders_gun_izin')
    .select('student_id,tarih,tur,aciklama')
    .eq('kurum_id', kurumId)
    .gte('tarih', bas)
    .order('tarih')
    .limit(2000);
  if (error) {
    const e = hata(error);
    throw e.message === SQL_EKSIK ? new Error(SQL_EKSIK_232) : e;
  }
  return (data || []).map((x: any) => ({
    studentId: String(x.student_id),
    tarih: String(x.tarih),
    tur: x.tur === 'raporlu' ? 'raporlu' : 'izinli',
    aciklama: String(x.aciklama || ''),
  }));
}

/** Seçili öğrencilere tarih aralığında gün boyu izin yazar; o günlerin "Gelmedi"leri "İzinli" olur. */
export async function izinEkle(studentIds: string[], bas: string, bit: string, tur: IzinTur, aciklama: string): Promise<{ gun: number; duzelen: number }> {
  const r = await rpc232<any>('ders_izin_ekle', { p_student_ids: studentIds, p_bas: bas, p_bit: bit, p_tur: tur, p_aciklama: aciklama });
  return { gun: Number(r?.gun) || 0, duzelen: Number(r?.duzelen) || 0 };
}

export async function izinSil(studentId: string, bas: string, bit: string): Promise<number> {
  const r = await rpc232<any>('ders_izin_sil', { p_student_id: studentId, p_bas: bas, p_bit: bit });
  return Number(r?.gun) || 0;
}

export async function sinirKaydet(sinir: number, kala: number): Promise<void> {
  await rpc232('ders_sinir_kaydet', { p_sinir: sinir, p_kala: kala });
}

// ---------------------------------------------------------------- Aşama 654: okul geneli program denetimi (yalnız okuma)
export type DenetimTuru =
  | 'ogretmen_cakisma'
  | 'sinif_cakisma'
  | 'ogretmen_yok'
  | 'sinif_yok'
  | 'eslesme_yok'
  | 'saat_disi'
  | 'programsiz_sinif'
  | 'saatsiz_eslesme';
export const DENETIM_AD: Record<DenetimTuru, string> = {
  ogretmen_cakisma: 'Öğretmen aynı saatte iki sınıfta',
  sinif_cakisma: 'Sınıfta aynı saatte iki ayrı ders',
  ogretmen_yok: 'Öğretmen silinmiş ya da onaysız',
  sinif_yok: 'Sınıf silinmiş ya da arşivde',
  eslesme_yok: 'Sınıf öğretmenleri listesinde yok',
  saat_disi: 'Ders günü ya da ders sayısı dışında',
  programsiz_sinif: 'Programında hiç ders olmayan sınıf',
  saatsiz_eslesme: 'Sınıf öğretmenleri listesinde var, programda saati yok',
};
export const DENETIM_SORUN: DenetimTuru[] = ['ogretmen_cakisma', 'sinif_cakisma', 'ogretmen_yok', 'sinif_yok', 'eslesme_yok', 'saat_disi'];
export interface DenetimSatiri {
  tur: DenetimTuru;
  gun: number | null;
  sira: number | null;
  ogretmen: string;
  sinif: string;
  ders: string;
  siniflar: string[];
}
export interface ProgramDenetimi {
  toplam: number;
  sayilar: Partial<Record<DenetimTuru, number>>;
  satir: number; // denetlenen program satırı
  sorunlar: DenetimSatiri[];
}
const SQL_EKSIK_654 = "Program denetimi veritabanında henüz kurulu değil. Supabase SQL Editor'de 654 numaralı SQL dosyasını çalıştırın.";
export async function programDenetimi(): Promise<ProgramDenetimi> {
  let r: any;
  try {
    r = await rpc<any>('ders_program_denetim');
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_654) : e;
  }
  const sayilar: Partial<Record<DenetimTuru, number>> = {};
  for (const [k, v] of Object.entries(r?.sayilar || {})) if (k in DENETIM_AD) sayilar[k as DenetimTuru] = Number(v) || 0;
  return {
    toplam: Number(r?.toplam) || 0,
    sayilar,
    satir: Number(r?.satir) || 0,
    sorunlar: (Array.isArray(r?.sorunlar) ? r.sorunlar : [])
      .filter((s: any) => s && s.tur in DENETIM_AD)
      .map((s: any) => ({
        tur: s.tur as DenetimTuru,
        gun: s.gun == null ? null : Number(s.gun),
        sira: s.sira == null ? null : Number(s.sira),
        ogretmen: String(s.teacher_ad || s.teacher_id || ''),
        sinif: String(s.class_ad || s.class_id || ''),
        ders: String(s.ders || ''),
        siniflar: yaziDizisi(s.siniflar),
      })),
  };
}

// ---------------------------------------------------------------- Aşama 656: öğretmen takvim aboneliği (iCal)
const SQL_EKSIK_656 = "Takvim bağlantısı veritabanında henüz kurulu değil. Supabase SQL Editor'de 656 numaralı SQL dosyasını çalıştırın.";
const rpc656 = async <T = any>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  try {
    return await rpc<T>(fn, args);
  } catch (e: any) {
    throw e?.message === SQL_EKSIK ? new Error(SQL_EKSIK_656) : e;
  }
};
export interface TakvimDurumu {
  acik: boolean;
  sonOkuma: string | null; // telefon takvimi en son ne zaman çekti
}
export async function takvimDurumu(): Promise<TakvimDurumu> {
  const r = await rpc656<any>('ders_ical_durum');
  return { acik: r?.acik === true, sonOkuma: r?.son_okuma ? String(r.son_okuma) : null };
}
/** Gizli abonelik adresi (yenile = eski adres çalışmaz olur) */
export async function takvimBaglantisi(yenile = false): Promise<string> {
  const a = String((await rpc656<string>('ders_ical_anahtarim', { p_yenile: yenile })) || '');
  if (!/^[0-9a-f]{64}$/.test(a)) throw new Error('Takvim bağlantısı alınamadı.');
  return `${window.location.origin}/api/mail?ical=${a}`;
}
export async function takvimKapat(): Promise<void> {
  await rpc656('ders_ical_kapat');
}
