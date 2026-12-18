// ============================================================================
// Aşama 430: Haftam — haftalık ders planı (sql/430). Okuma ve yazma yalnız bu dosyadan.
//  • Liste yalnız küçük özet sütunlarını okur (plan başına ~0,3 KB); tam plan karta dokununca iner.
//  • Kim neyi görür veritabanında hesaplanır (ders ataması + düzey); ekran ayrıca süzmez, yalnız gösterir.
//  • Yazma işlevleri yetkiyi kendileri denetler; tabloya doğrudan yazma izni yoktur.
// ============================================================================
import { supabase } from '../lib/supabase';
import type { DersPlani } from '../lib/dersPlani/okuyucu';
import type { PlanOzetVeri } from '../lib/dersPlani/hafta';
import { getExamsFull, listExams, suzuluOkumaGerekli, suzuluSonuclar } from './denemeService'; // Aşama 764: süzülmüş okuma
import { bankSubjectKey } from '../lib/deneme/kazanimBank';
import { ilgiliBasari, type IlgiCevap, type IlgiSonuc } from '../lib/dersPlani/denemeIlgi';

const KURULU_DEGIL = "Haftam için veritabanı kurulu değil. Supabase SQL Editor'de sql/430_haftam_ders_plani.sql dosyasını çalıştırın.";
const kuruluDegil = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42P01' || e.code === 'PGRST205' || /haftam_|haftalik_ders_plani/.test(e.message || ''));
function hata(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (kuruluDegil(e) && !/^[A-ZÇĞİÖŞÜ]/.test(e?.message || '')) return new Error(KURULU_DEGIL);
  return new Error(e?.message || yedek);
}

export type PlanKaynak = 'idare' | 'kisisel';
export interface HaftamPlanSatir {
  id: string;
  kaynak: PlanKaynak;
  ders: string;
  ders_anahtar: string;
  sinif_duzeyi: number;
  hafta_bas: string;
  hafta_bit: string;
  yukleyen: string;
  yukleyen_ad: string;
  dosya_adi: string;
  ozet: PlanOzetVeri;
  updated_at: string;
}
export interface HaftamDersim {
  ders: string;
  anahtar: string;
  duzey: number;
  siniflar: Array<{ id: string; ad: string }>;
}
export interface HaftamBenim {
  yil_bas: string;
  bugun: string;
  dersler: HaftamDersim[];
}
export interface HaftamAtama {
  ders: string;
  anahtar: string;
  duzey: number;
  ogretmenler: Array<{ id: string; ad: string }>;
}
export interface HaftamDagitim {
  yil_bas: string;
  bugun: string;
  yazar: boolean;
  atamalar: HaftamAtama[];
}
export interface SubeIlerleme {
  id: string;
  ad: string;
  islenen: number;
  son: string | null;
  program: Array<{ gun: number; sira: number; bas: string | null }>;
}
export interface PlanGirdi {
  ders: string;
  sinif_duzeyi: number;
  hafta_bas: string;
  hafta_bit: string;
  dosya_adi: string;
  ozet: PlanOzetVeri;
  plan: DersPlani;
}

const SUTUN = 'id,kaynak,ders,ders_anahtar,sinif_duzeyi,hafta_bas,hafta_bit,yukleyen,yukleyen_ad,dosya_adi,ozet,updated_at';

/** Görebildiği planların özeti (idare: kurumun hepsi; öğretmen: dersine/düzeyine gelenler + kendi planları) */
export async function haftamPlanlari(): Promise<HaftamPlanSatir[]> {
  const out: HaftamPlanSatir[] = [];
  for (let bas = 0; bas < 20000; bas += 1000) {
    const { data, error } = await supabase.from('haftalik_ders_plani').select(SUTUN).order('hafta_bas').order('id').range(bas, bas + 999);
    if (error) throw hata(error, 'Planlar okunamadı.');
    out.push(...((data || []) as unknown as HaftamPlanSatir[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Tam plan (yalnız açılınca) */
export async function haftamPlanGetir(id: string): Promise<DersPlani> {
  const { data, error } = await supabase.from('haftalik_ders_plani').select('plan').eq('id', id).maybeSingle();
  if (error) throw hata(error, 'Plan okunamadı.');
  if (!data) throw new Error('Plan bulunamadı ya da artık size açık değil.');
  return (data as { plan: DersPlani }).plan;
}

export async function haftamBenim(): Promise<HaftamBenim | null> {
  const { data, error } = await supabase.rpc('haftam_benim');
  if (error) throw hata(error, 'Haftam bilgisi okunamadı.');
  return (data as HaftamBenim | null) || null;
}

export async function haftamDagitim(): Promise<HaftamDagitim | null> {
  const { data, error } = await supabase.rpc('haftam_dagitim');
  if (error) throw hata(error, 'Dağıtım bilgisi okunamadı.');
  return (data as HaftamDagitim | null) || null;
}

export async function haftamIlerleme(ders: string, duzey: number, bas: string, bit: string): Promise<SubeIlerleme[]> {
  const { data, error } = await supabase.rpc('haftam_ilerleme', { p_ders: ders, p_duzey: duzey, p_bas: bas, p_bit: bit });
  if (error) throw hata(error, 'Şube ilerlemesi okunamadı.');
  return (data as SubeIlerleme[] | null) || [];
}

/** Öğretmenin kendi planı (yalnız kendi dersi ve düzeyi; veritabanı denetler) */
export async function haftamKendiPlanim(g: PlanGirdi): Promise<{ id: string; degisti: boolean }> {
  const { data, error } = await supabase.rpc('haftam_plan_kaydet', { p: { ...g, kaynak: 'kisisel' } });
  if (error) throw hata(error, 'Plan kaydedilemedi.');
  return data as { id: string; degisti: boolean };
}

/**
 * İdare: toplu gönderim. Büyük istek tek seferde gitmesin diye 8'erli gruplar (her plan ≤ 60 KB).
 * Hatalı plan atlanır, nedeni döner; diğerleri kaydedilir.
 */
export async function haftamTopluGonder(
  satirlar: PlanGirdi[],
  ilerle?: (biten: number) => void
): Promise<{ eklendi: number; degisti: number; hatalar: Array<{ dosya: string; mesaj: string }> }> {
  const sonuc = { eklendi: 0, degisti: 0, hatalar: [] as Array<{ dosya: string; mesaj: string }> };
  for (let i = 0; i < satirlar.length; i += 8) {
    const grup = satirlar.slice(i, i + 8);
    const { data, error } = await supabase.rpc('haftam_plan_toplu', { p_satirlar: grup });
    if (error) throw hata(error, 'Planlar gönderilemedi.');
    const d = data as typeof sonuc;
    sonuc.eklendi += d.eklendi || 0;
    sonuc.degisti += d.degisti || 0;
    sonuc.hatalar.push(...(d.hatalar || []));
    ilerle?.(Math.min(satirlar.length, i + grup.length));
  }
  return sonuc;
}

export async function haftamPlanSil(id: string): Promise<void> {
  const { error } = await supabase.rpc('haftam_plan_sil', { p_id: id });
  if (error) throw hata(error, 'Plan kaldırılamadı.');
}

// ----------------------------------------------------------------------------- Aşama 431: ders sonu notu, kendi notlarım, ana sayfa
const KURULU_DEGIL_431 = "Ders sonu notu için veritabanı kurulu değil. Supabase SQL Editor'de sql/431_haftam_ders_notu.sql dosyasını çalıştırın.";
function hata431(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42P01' || e.code === 'PGRST205') && /haftam_(ders_notu|ek|not_|bu_hafta)/.test(e.message || ''))
    return new Error(KURULU_DEGIL_431);
  return new Error(e?.message || yedek);
}
export type DersKaldi = 'tamam' | 'yarim' | 'kapanis_yok';
export type KilitSonuc = 'hepsi' | 'cogu' | 'yarisi' | 'az';
export interface HaftamDersNotu {
  id: string;
  plan_id: string;
  class_id: string;
  ders_no: number;
  tarih: string;
  ogretmen: string;
  kaldi: DersKaldi;
  notu: string;
  zorlananlar: string[];
  /** Aşama 482: kilit soru kaç öğrenciye doğru geldi (yoksa boş) */
  kilit_sonuc?: KilitSonuc | null;
  updated_at: string;
}
export interface HaftamEk {
  id: string;
  plan_id: string;
  ders_no: number;
  tur: 'soru' | 'etkinlik' | 'deney' | 'not';
  baslik: string;
  metin: string;
  cevap: string;
  kaynak: 'elle' | 'yapay_zeka';
}
/** Bir planın ders sonu notları (öğretmen yalnız kendininkini okur; RLS) */
export async function haftamNotlari(planId: string, ogretmen: string): Promise<HaftamDersNotu[]> {
  // Aşama 482: kilit_sonuc sütunu SQL 482 ile gelir; henüz kurulmadıysa sütunsuz okunur (sayfa yine çalışır)
  const oku = (sutun: string) => supabase.from('haftam_ders_notu').select(sutun).eq('plan_id', planId).eq('ogretmen', ogretmen).order('ders_no').limit(500);
  let { data, error } = await oku('id,plan_id,class_id,ders_no,tarih,ogretmen,kaldi,notu,zorlananlar,kilit_sonuc,updated_at');
  if (error && /kilit_sonuc/.test(error.message || '')) ({ data, error } = await oku('id,plan_id,class_id,ders_no,tarih,ogretmen,kaldi,notu,zorlananlar,updated_at'));
  if (error) {
    if (hata431(error, '').message === KURULU_DEGIL_431) return []; // 431 kurulmadan sayfa yine çalışır
    throw hata431(error, 'Ders notları okunamadı.');
  }
  return (data || []) as unknown as HaftamDersNotu[];
}
export async function haftamNotKaydet(g: { plan_id: string; class_id: string; ders_no: number; kaldi: DersKaldi; notu: string; zorlananlar: string[]; kilit_sonuc?: KilitSonuc | null }): Promise<void> {
  const { error } = await supabase.rpc('haftam_not_kaydet', { p: g });
  if (error) throw hata431(error, 'Ders notu kaydedilemedi.');
}
export async function haftamEkler(planId: string, ogretmen: string): Promise<HaftamEk[]> {
  const { data, error } = await supabase
    .from('haftam_ek')
    .select('id,plan_id,ders_no,tur,baslik,metin,cevap,kaynak')
    .eq('plan_id', planId)
    .eq('ogretmen', ogretmen)
    .order('created_at')
    .limit(300);
  if (error) {
    if (hata431(error, '').message === KURULU_DEGIL_431) return [];
    throw hata431(error, 'Notlarınız okunamadı.');
  }
  return (data || []) as HaftamEk[];
}
export async function haftamEkEkle(planId: string, dersNo: number, satirlar: Array<Pick<HaftamEk, 'tur' | 'baslik' | 'metin' | 'cevap' | 'kaynak'>>): Promise<number> {
  const { data, error } = await supabase.rpc('haftam_ek_ekle', { p_plan: planId, p_ders_no: dersNo, p_satirlar: satirlar });
  if (error) throw hata431(error, 'Not eklenemedi.');
  return Number(data) || 0;
}
export async function haftamEkSil(id: string): Promise<void> {
  const { error } = await supabase.rpc('haftam_ek_sil', { p_id: id });
  if (error) throw hata431(error, 'Not kaldırılamadı.');
}
// Ana sayfa "Bu hafta" satırı ve plana gitme: services/haftamAnaSayfa.ts (ana sayfaya okuyucu kodu inmesin diye ayrı)
export { haftamAcilacak, haftamAcilacakOku, haftamBuHafta, type HaftamBuHaftaSatir } from './haftamAnaSayfa';

// ----------------------------------------------------------------------------- Aşama 432: deneme başarısı ve rehberliğe etüt önerisi

const DENEME_ONBELLEK = new Map<string, { zaman: number; sonuc: IlgiSonuc | null }>();
/**
 * Planın konusuyla ilgili son 3 denemenin şube / öğrenci başarısı (karnelerle aynı hesap, denemeIlgi.ts).
 * Hız: sınav listesi özet okunur; yalnız seçilen 3 sınavın soruları ve öğretmenin şubelerindeki cevaplar (öğrenci başına
 * ~200 bayt) iner. Sonuç oturum boyunca 10 dk saklanır (deneme seyrek değişir).
 */
export async function haftamDenemeOzeti(satir: HaftamPlanSatir, sinifIdleri: string[], planKodlari: string[], bugun: string): Promise<IlgiSonuc | null> {
  const dersKey = bankSubjectKey(satir.ders);
  if (!dersKey || !sinifIdleri.length) return null;
  const anahtar = `${satir.id}|${sinifIdleri.join(',')}`;
  const o = DENEME_ONBELLEK.get(anahtar);
  if (o && Date.now() - o.zaman < 10 * 60_000) return o.sonuc;
  const liste = (await listExams())
    .filter((e) => String(e.grade || '') === String(satir.sinif_duzeyi) && (!e.examDate || e.examDate <= bugun) && e.subjects.some((s) => s.key === dersKey))
    .sort((a, b) => (b.examDate || '').localeCompare(a.examDate || ''))
    .slice(0, 3);
  if (!liste.length) {
    DENEME_ONBELLEK.set(anahtar, { zaman: Date.now(), sonuc: null });
    return null;
  }
  const ids = liste.map((e) => e.id);
  const [tam, cevap] = await Promise.all([getExamsFull(ids), denemeCevaplari(ids, sinifIdleri)]);
  const sonuc = ilgiliBasari(
    tam.map((e) => ({ id: e.id, name: e.name, examDate: e.examDate || '', subjects: e.subjects, questions: e.questions })),
    cevap,
    dersKey,
    planKodlari
  );
  DENEME_ONBELLEK.set(anahtar, { zaman: Date.now(), sonuc });
  return sonuc;
}
async function denemeCevaplari(examIds: string[], sinifIdleri: string[]): Promise<IlgiCevap[]> {
  const out: IlgiCevap[] = [];
  if (suzuluOkumaGerekli()) {
    // Aşama 764: kısıtlı öğretmen tabloyu doğrudan okuyamaz; yalnız kendi branşının cevapları gelir
    const rows = await suzuluSonuclar({ examIds, classIds: sinifIdleri });
    if (rows) {
      for (const r of rows)
        out.push({ examId: r.exam_id, studentId: r.student_id, studentName: r.student_name || '', classId: r.class_id, answers: r.answers && typeof r.answers === 'object' ? r.answers : {} });
      return out;
    }
  }
  for (let bas = 0; bas < 20000; bas += 1000) {
    const { data, error } = await supabase
      .from('deneme_results')
      .select('exam_id,student_id,student_name,class_id,answers')
      .in('exam_id', examIds)
      .in('class_id', sinifIdleri)
      .order('id')
      .range(bas, bas + 999);
    if (error) throw new Error(error.message || 'Deneme sonuçları okunamadı.');
    for (const r of (data || []) as Array<{ exam_id: string; student_id: string; student_name: string; class_id: string | null; answers: Record<string, string> }>)
      out.push({ examId: r.exam_id, studentId: r.student_id, studentName: r.student_name || '', classId: r.class_id, answers: r.answers && typeof r.answers === 'object' ? r.answers : {} });
    if (!data || data.length < 1000) break;
  }
  return out;
}

export type OneriDurum = 'acik' | 'etut_yazildi' | 'kapatildi';
export interface EtutOnerisi {
  id: string;
  plan_id: string | null;
  ders: string;
  konu: string;
  student_id: string;
  class_id: string;
  neden: string;
  oneren: string;
  oneren_ad: string;
  notu: string;
  durum: OneriDurum;
  etut_id: string | null;
  created_at: string;
}
const ONERI_SUTUN = 'id,plan_id,ders,konu,student_id,class_id,neden,oneren,oneren_ad,notu,durum,etut_id,created_at';
const KURULU_DEGIL_432 = "Rehberliğe öneri için veritabanı kurulu değil. Supabase SQL Editor'de sql/432_haftam_rehberlige_oneri.sql dosyasını çalıştırın.";
const kuruluDegil432 = (e: { code?: string; message?: string } | null) => !!e && ['PGRST202', '42883', '42P01', 'PGRST205'].includes(e.code || '') && /etut_onerisi|haftam_oneri/.test(e.message || '');
/** Öğretmenin bu plandaki önerileri (durumlarıyla) */
export async function haftamOnerilerim(planId: string, oneren: string): Promise<EtutOnerisi[]> {
  const { data, error } = await supabase.from('etut_onerisi').select(ONERI_SUTUN).eq('plan_id', planId).eq('oneren', oneren).order('created_at', { ascending: false }).limit(500);
  if (error) {
    if (kuruluDegil432(error)) return [];
    throw new Error(error.message || 'Öneriler okunamadı.');
  }
  return (data || []) as EtutOnerisi[];
}
export async function haftamOneriGonder(planId: string, satirlar: Array<{ student_id: string; class_id: string; neden: string }>, notu: string): Promise<number> {
  const { data, error } = await supabase.rpc('haftam_oneri_gonder', { p_plan: planId, p_satirlar: satirlar, p_not: notu });
  if (error) throw new Error(kuruluDegil432(error) ? KURULU_DEGIL_432 : error.message || 'Öneri gönderilemedi.');
  return Number(data) || 0;
}
/** Rehberlik / idare: kurumdaki açık öneriler (en yeni 300) */
export async function kurumEtutOnerileri(): Promise<EtutOnerisi[]> {
  const { data, error } = await supabase.from('etut_onerisi').select(ONERI_SUTUN).eq('durum', 'acik').order('created_at', { ascending: false }).limit(300);
  if (error) return [];
  return (data || []) as EtutOnerisi[];
}
export async function haftamOneriKapat(ids: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('haftam_oneri_kapat', { p_ids: ids });
  if (error) throw new Error(kuruluDegil432(error) ? KURULU_DEGIL_432 : error.message || 'Öneri kapatılamadı.');
  return Number(data) || 0;
}


// ----------------------------------------------------------------------------- Aşama 484: öğrenci tarafı (sql/484)
export interface HaftamOgrenciDers { no: number; ad: string; hedef: string; kitap: string; hazirlik: string; isledi: boolean; kilit: string }
export interface HaftamOgrenciHafta { id: string; ders: string; hafta_bas: string; hafta_bit: string; tema: string; dersler: HaftamOgrenciDers[] }

/** Planın öğrenciyle paylaşılıp paylaşılmadığı (sütun yoksa = 484 kurulu değil → false) */
export async function haftamPaylasimDurumu(planId: string): Promise<boolean> {
  const { data, error } = await supabase.from('haftalik_ders_plani').select('ogrenci_acik').eq('id', planId).maybeSingle();
  if (error) return false;
  return !!(data as { ogrenci_acik?: boolean } | null)?.ogrenci_acik;
}

export async function haftamOgrenciPaylas(planId: string, acik: boolean, ozet: unknown): Promise<boolean> {
  const { data, error } = await supabase.rpc('haftam_ogrenci_paylas', { p_plan: planId, p_acik: acik, p_ozet: acik ? ozet : null });
  if (error) throw hata(error, 'Paylaşım kaydedilemedi.');
  return data === true;
}

/** Öğrencinin bu haftası (yalnız kendi sınıfı, yalnız paylaşılan planlar; kurulu değilse boş) */
export async function haftamOgrenciBuHafta(): Promise<HaftamOgrenciHafta[]> {
  const { data, error } = await supabase.rpc('haftam_ogrenci_bu_hafta');
  if (error) return [];
  return Array.isArray(data) ? (data as HaftamOgrenciHafta[]) : [];
}
