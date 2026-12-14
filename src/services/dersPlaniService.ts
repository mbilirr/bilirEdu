import { supabase } from '../lib/supabase';
import { normalizeSubject } from '../lib/subjects';
import { addDaysYmd, cleanQuestionCount, type PlanItemDraft } from './studyPlanService';
import { enYakinPlanHaftasi } from '../lib/planHaftasi'; // Aşama 590

// ============================================================================
// Aşama 538: SINIF PLANI = TEK KAYIT (SQL 536)
//  * Plan, atandığı sınıflar, sınıf dışından eklenen / sınıftan çıkarılan öğrenciler ve görevler kendi tablolarında.
//  * Öğrencilerin görevleri veritabanında kendiliğinden eşitlenir (plan536_esitle); istemci öğrenci satırı YAZMAZ.
//  * Gönder / geri çek = planın gonderildi_at alanı; bütün öğrencilere aynı anda yansır.
// ============================================================================

export interface DersPlaniGorev {
  id: string;
  planId: string;
  day: number;
  subject: string;
  book: string;
  note: string;
  questionCount: number;
  /** null = plandaki herkes; dolu = yalnız bu sınıflar */
  kime: string[] | null;
  position: number;
  /** Aşama 691: görev gönderildi mi (null = taslak; gönderilmiş plana sonradan eklenen görev Gönder'e kadar taslak) */
  gonderildiAt: string | null;
}
export interface DersPlani {
  id: string;
  ad: string;
  weekStart: string;
  gonderildiAt: string | null;
  sahip: string;
  sahipAd: string;
  siniflar: string[];
  ekle: string[];
  cikar: string[];
  gorevler: DersPlaniGorev[];
  updatedAt: string;
}
/** Görevin öğrencideki satırı (yaptı sayısı için) */
export interface DersPlaniSatir {
  id: string;
  gorevId: string;
  studentId: string;
  doneAt: string | null;
  sentAt: string | null;
}
export type OgrenciDurumu = 'alir' | 'koc' | 'kapali' | 'cikar' | 'pasif';

const temiz = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const temizNot = (v: unknown) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 1000);

let kurulu: boolean | null = null;
const eksikTablo = (e: any) => ['42P01', 'PGRST205', 'PGRST200'].includes(String(e?.code || '')) || /does not exist|schema cache|could not find/i.test(String(e?.message || ''));

function hata(e: any, varsayilan: string): never {
  const msg = String(e?.message || '');
  if (/\[plan536\]/.test(msg)) throw new Error(msg.replace(/^.*\[plan536\]\s*/, ''));
  if (/\[plan522\]/.test(msg)) throw new Error(msg.replace(/^.*\[plan522\]\s*/, ''));
  if (eksikTablo(e)) {
    kurulu = false;
    throw new Error('Sınıf planı için 536 numaralı SQL dosyasının Supabase\'te çalıştırılması gerekiyor.');
  }
  if (String(e?.code || '') === '42501' || /row-level security|permission denied/i.test(msg)) {
    throw new Error('Bu işlem için yetkiniz yok. Olası nedenler: sınıf size atanmamış, ders branşınızda değil ya da plan başka öğretmenin.');
  }
  throw new Error(`${varsayilan}${msg ? ` (${msg.slice(0, 120)})` : ''}`);
}

/** SQL 536 kurulu mu (bilinmiyorsa null; ilk okumada öğrenilir) */
export const dersPlaniKurulu = () => kurulu;

const SECIM = '*, ders_plani_siniflari(class_id), ders_plani_ogrencileri(student_id, durum), ders_plani_gorevleri(*)';
function gorevSatiri(r: any): DersPlaniGorev {
  return {
    id: String(r.id),
    planId: String(r.plan_id),
    day: Number(r.day) || 0,
    subject: String(r.subject || ''),
    book: String(r.book || ''),
    note: String(r.note || ''),
    questionCount: cleanQuestionCount(r.question_count),
    kime: Array.isArray(r.kime) && r.kime.length ? r.kime.map(String) : null,
    position: Number(r.position) || 0,
    gonderildiAt: r.gonderildi_at || null,
  };
}
function planSatiri(r: any): DersPlani {
  const ogr = Array.isArray(r.ders_plani_ogrencileri) ? r.ders_plani_ogrencileri : [];
  return {
    id: String(r.id),
    ad: String(r.ad || ''),
    weekStart: String(r.week_start),
    gonderildiAt: r.gonderildi_at || null,
    sahip: String(r.sahip || ''),
    sahipAd: String(r.sahip_ad || ''),
    siniflar: (Array.isArray(r.ders_plani_siniflari) ? r.ders_plani_siniflari : []).map((x: any) => String(x.class_id)).sort(),
    ekle: ogr.filter((x: any) => x.durum === 'ekle').map((x: any) => String(x.student_id)),
    cikar: ogr.filter((x: any) => x.durum === 'cikar').map((x: any) => String(x.student_id)),
    gorevler: (Array.isArray(r.ders_plani_gorevleri) ? r.ders_plani_gorevleri : [])
      .map(gorevSatiri)
      .sort((a: DersPlaniGorev, b: DersPlaniGorev) => a.day - b.day || a.position - b.position || a.subject.localeCompare(b.subject, 'tr')),
    updatedAt: String(r.updated_at || ''),
  };
}

async function benimId(): Promise<string> {
  try {
    return (await supabase.auth.getSession()).data.session?.user?.id || '';
  } catch {
    return '';
  }
}

/** Bu haftanın planlarım (yönetici başka öğretmenin planını Planlarım'dan açabilir: planId verilir) */
export async function haftaninPlanlari(weekStart: string, ekPlanId?: string | null): Promise<DersPlani[]> {
  const uid = await benimId();
  const res = await supabase.from('ders_planlari').select(SECIM).eq('week_start', weekStart).eq('sahip', uid).order('created_at');
  if (res.error) hata(res.error, 'Planlar okunamadı.');
  kurulu = true;
  const list = (res.data || []).map(planSatiri);
  if (ekPlanId && !list.some((p) => p.id === ekPlanId)) {
    const ek = await planOku(ekPlanId).catch(() => null);
    if (ek && ek.weekStart === weekStart) list.push(ek);
  }
  return list;
}
/** Aşama 590: Sınıf moduna geçince açılacak hafta (kendi planlarım; kural studyPlanService.enYakinPlanHaftasi) */
export async function sinifPlanHaftasi(gun: string): Promise<string | null> {
  const uid = await benimId();
  if (!uid) return null;
  const res = await supabase
    .from('ders_planlari')
    .select('week_start')
    .eq('sahip', uid)
    .gte('week_start', addDaysYmd(gun, -6))
    .lte('week_start', addDaysYmd(gun, 13))
    .limit(200);
  if (res.error) return null;
  return enYakinPlanHaftasi((res.data || []).map((r: any) => String(r.week_start)), gun);
}
export async function planOku(id: string): Promise<DersPlani | null> {
  const res = await supabase.from('ders_planlari').select(SECIM).eq('id', id).maybeSingle();
  if (res.error) hata(res.error, 'Plan okunamadı.');
  return res.data ? planSatiri(res.data) : null;
}

/** Görevlerin öğrenci satırları (yaptı / gönderildi sayısı) */
export async function planSatirlari(plan: DersPlani): Promise<DersPlaniSatir[]> {
  const ids = plan.gorevler.map((g) => g.id);
  const out: DersPlaniSatir[] = [];
  for (let i = 0; i < ids.length; i += 60) {
    const res = await supabase.from('study_plan_items').select('id, student_id, kaynak_gorev, done_at, sent_at').in('kaynak_gorev', ids.slice(i, i + 60));
    if (res.error) hata(res.error, 'Görev durumları okunamadı.');
    for (const r of res.data || [])
      out.push({ id: String(r.id), gorevId: String(r.kaynak_gorev), studentId: String(r.student_id), doneAt: r.done_at || null, sentAt: r.sent_at || null });
  }
  return out;
}

/** Plandaki öğrencilerin durumu (alır / koçta / plan kapalı / çıkarıldı) — veritabanının kendi kuralıyla */
export async function ogrenciDurumu(planId: string): Promise<Record<string, OgrenciDurumu>> {
  const res = await supabase.rpc('ders_plani_ogrenci_durumu', { p_plan: planId });
  if (res.error) hata(res.error, 'Öğrenciler okunamadı.');
  const out: Record<string, OgrenciDurumu> = {};
  for (const r of (res.data || []) as any[]) out[String(r.student_id)] = String(r.durum) as OgrenciDurumu;
  return out;
}

export async function planOlustur(weekStart: string, ad: string, siniflar: string[]): Promise<DersPlani> {
  const res = await supabase.from('ders_planlari').insert({ week_start: weekStart, ad: temiz(ad, 80) }).select('id').single();
  if (res.error) hata(res.error, 'Plan oluşturulamadı.');
  const id = String(res.data.id);
  if (siniflar.length) {
    const s = await supabase.from('ders_plani_siniflari').insert(siniflar.map((c) => ({ plan_id: id, class_id: c })));
    if (s.error) {
      await supabase.from('ders_planlari').delete().eq('id', id);
      hata(s.error, 'Sınıflar plana eklenemedi.');
    }
  }
  return (await planOku(id))!;
}

export async function planAdi(id: string, ad: string): Promise<void> {
  const res = await supabase.from('ders_planlari').update({ ad: temiz(ad, 80) }).eq('id', id).select('id');
  if (res.error) hata(res.error, 'Plan adı kaydedilemedi.');
}
// Aşama 696: taslak planı başka haftaya taşır (öğrenci görevleri veritabanında aynı işlemde yeni haftaya geçer: zz536_plan_esitle)
export async function planHaftasiTasi(id: string, hafta: string): Promise<void> {
  const res = await supabase.from('ders_planlari').update({ week_start: hafta }).eq('id', id).select('id');
  if (res.error) hata(res.error, 'Plan haftası değiştirilemedi.');
  if (!(res.data || []).length) throw new Error('Bu planı değiştirme yetkiniz yok.');
}
export async function planSil(id: string): Promise<void> {
  const res = await supabase.from('ders_planlari').delete().eq('id', id).select('id');
  if (res.error) hata(res.error, 'Plan silinemedi.');
  if (!(res.data || []).length) throw new Error('Plan silinemedi (yetkiniz yok ya da plan zaten silinmiş).');
}
/** Gönder / geri çek: bütün öğrencilere veritabanında aynı anda yansır */
// Aşama 691: gönderim öğrenci bazında (sql/691b). ogrenciler verilmezse planın tamamı gönderilir / geri çekilir.
// 691 SQL'i kurulu değilse eski yol (plan bazında) kullanılır; o zaman yalnız seçilenlere gönderilemez.
export async function planGonder(id: string, gonder: boolean, ogrenciler?: string[]): Promise<void> {
  const r = await supabase.rpc(gonder ? 'plan691_gonder' : 'plan691_geri_cek', { p_plan: id, p_students: ogrenciler ?? null });
  if (!r.error) return;
  const m = `${r.error.message || ''} ${(r.error as { code?: string }).code || ''}`;
  if (!/plan691_|PGRST202|42883/.test(m)) hata(r.error, gonder ? 'Plan gönderilemedi.' : 'Plan geri çekilemedi.');
  if (ogrenciler) throw new Error('Seçilen sınıflara ayrı gönderim için 691 veritabanı güncellemesi kurulmalı.');
  const res = await supabase
    .from('ders_planlari')
    .update({ gonderildi_at: gonder ? new Date().toISOString() : null })
    .eq('id', id)
    .select('id');
  if (res.error) hata(res.error, gonder ? 'Plan gönderilemedi.' : 'Plan geri çekilemedi.');
  if (!(res.data || []).length) throw new Error('Bu planı değiştirme yetkiniz yok.');
}

/** Atama: sınıflar ve sınıf dışı / çıkarılan öğrenciler (yalnız farklar yazılır; hepsi tek tek eşitlenir) */
export async function planAta(plan: DersPlani, yeni: { siniflar: string[]; ekle: string[]; cikar: string[] }): Promise<void> {
  const fark = <T,>(a: T[], b: T[]) => a.filter((x) => !b.includes(x));
  const sinifEkle = fark(yeni.siniflar, plan.siniflar);
  const sinifCikar = fark(plan.siniflar, yeni.siniflar);
  const eskiOgr = new Map<string, 'ekle' | 'cikar'>([...plan.ekle.map((s) => [s, 'ekle'] as const), ...plan.cikar.map((s) => [s, 'cikar'] as const)]);
  const yeniOgr = new Map<string, 'ekle' | 'cikar'>([...yeni.ekle.map((s) => [s, 'ekle'] as const), ...yeni.cikar.map((s) => [s, 'cikar'] as const)]);
  const ogrSil = [...eskiOgr.keys()].filter((s) => yeniOgr.get(s) !== eskiOgr.get(s));
  const ogrYaz = [...yeniOgr.entries()].filter(([s, d]) => eskiOgr.get(s) !== d).map(([student_id, durum]) => ({ plan_id: plan.id, student_id, durum }));
  // Sıra: önce eklenir, sonra çıkarılır (yarıda hata olursa öğrenci görevsiz kalmaz)
  if (sinifEkle.length) {
    const r = await supabase.from('ders_plani_siniflari').insert(sinifEkle.map((c) => ({ plan_id: plan.id, class_id: c })));
    if (r.error) hata(r.error, 'Sınıf plana eklenemedi.');
  }
  if (ogrSil.length) {
    const r = await supabase.from('ders_plani_ogrencileri').delete().eq('plan_id', plan.id).in('student_id', ogrSil);
    if (r.error) hata(r.error, 'Öğrenci seçimi kaydedilemedi.');
  }
  if (ogrYaz.length) {
    const r = await supabase.from('ders_plani_ogrencileri').insert(ogrYaz);
    if (r.error) hata(r.error, 'Öğrenci seçimi kaydedilemedi.');
  }
  if (sinifCikar.length) {
    const r = await supabase.from('ders_plani_siniflari').delete().eq('plan_id', plan.id).in('class_id', sinifCikar);
    if (r.error) hata(r.error, 'Sınıf plandan çıkarılamadı.');
  }
}

const gorevYazi = (d: PlanItemDraft, kime: string[] | null) => ({
  day: d.day,
  subject: normalizeSubject(temiz(d.subject, 60)) || temiz(d.subject, 60),
  book: temiz(d.book, 160) || null,
  note: temizNot(d.note) || null,
  question_count: cleanQuestionCount(d.questionCount) || null,
  kime: kime && kime.length ? kime : null,
});

/** Görev ekle (birden çok gün seçildiyse her güne ayrı görev; tek yazma) */
export async function gorevEkle(plan: DersPlani, d: PlanItemDraft, gunler: number[], kime: string[] | null): Promise<number> {
  if (!temiz(d.subject, 60)) throw new Error('Ders seçilmedi.');
  const rows = gunler.map((day) => ({
    plan_id: plan.id,
    ...gorevYazi({ ...d, day }, kime),
    position: plan.gorevler.filter((g) => g.day === day).reduce((m, g) => Math.max(m, g.position + 1), 0),
  }));
  const res = await supabase.from('ders_plani_gorevleri').insert(rows).select('id');
  if (res.error) hata(res.error, 'Görev kaydedilemedi.');
  return (res.data || []).length;
}
export async function gorevGuncelle(id: string, d: PlanItemDraft, kime: string[] | null): Promise<void> {
  if (!temiz(d.subject, 60)) throw new Error('Ders seçilmedi.');
  const res = await supabase.from('ders_plani_gorevleri').update(gorevYazi(d, kime)).eq('id', id).select('id');
  if (res.error) hata(res.error, 'Görev güncellenemedi.');
  if (!(res.data || []).length) throw new Error('Bu görevi değiştirme yetkiniz yok.');
}
export async function gorevSil(id: string): Promise<void> {
  const res = await supabase.from('ders_plani_gorevleri').delete().eq('id', id).select('id');
  if (res.error) hata(res.error, 'Görev silinemedi.');
  if (!(res.data || []).length) throw new Error('Bu görevi silme yetkiniz yok.');
}

/** Planı başka haftaya kopyala: aynı sınıflar, öğrenci seçimi ve görevler; yeni plan taslak başlar */
export async function planKopyala(plan: DersPlani, hedefHafta: string): Promise<DersPlani> {
  const yeni = await planOlustur(hedefHafta, plan.ad, plan.siniflar);
  try {
    const ogr = [...plan.ekle.map((s) => ({ plan_id: yeni.id, student_id: s, durum: 'ekle' })), ...plan.cikar.map((s) => ({ plan_id: yeni.id, student_id: s, durum: 'cikar' }))];
    if (ogr.length) {
      const r = await supabase.from('ders_plani_ogrencileri').insert(ogr);
      if (r.error) hata(r.error, 'Öğrenci seçimi kopyalanamadı.');
    }
    if (plan.gorevler.length) {
      const r = await supabase.from('ders_plani_gorevleri').insert(
        plan.gorevler.map((g) => ({
          plan_id: yeni.id,
          day: g.day,
          subject: g.subject,
          book: g.book || null,
          note: g.note || null,
          question_count: g.questionCount || null,
          kime: g.kime,
          position: g.position,
        }))
      );
      if (r.error) hata(r.error, 'Görevler kopyalanamadı.');
    }
  } catch (e) {
    await supabase.from('ders_planlari').delete().eq('id', yeni.id);
    throw e;
  }
  return (await planOku(yeni.id))!;
}

// ----------------------------------------------------------------------------- Haftalık Planlarım (SQL 538)
export interface PlanOzeti {
  id: string;
  /** Aşama 590: sınıf planı (ders_planlari), gönderilmiş sınıf planının bir öğrencisi (id = plan) ya da öğrenci planı */
  tur: 'sinif' | 'sinif_ogrenci' | 'ogrenci';
  /** Aşama 590: öğrenci satırlarında öğrenci; sınıf planında boş */
  studentId: string;
  ad: string;
  weekStart: string;
  gonderildiAt: string | null;
  siniflar: string;
  ogrenci: number;
  gorev: number;
  satir: number;
  yapilan: number;
  soru: number;
  soruYapilan: number;
  son: string | null;
}
export async function planlarim(from: string | null, to: string | null): Promise<PlanOzeti[]> {
  const res = await supabase.rpc('ders_planlarim', { p_from: from, p_to: to });
  if (res.error) {
    if (eksikTablo(res.error) || ['PGRST202', '42883'].includes(String(res.error.code || ''))) {
      throw new Error('Haftalık Planlarım için 538 numaralı SQL dosyasının Supabase\'te çalıştırılması gerekiyor.');
    }
    hata(res.error, 'Planlar okunamadı.');
  }
  return ((res.data || []) as any[]).map((r) => ({
    id: String(r.id),
    tur: r.tur === 'ogrenci' || r.tur === 'sinif_ogrenci' ? r.tur : 'sinif', // Aşama 590: 590 SQL'i yoksa yalnız sınıf planları gelir
    studentId: r.student_id ? String(r.student_id) : '',
    ad: String(r.ad || ''),
    weekStart: String(r.week_start),
    gonderildiAt: r.gonderildi_at || null,
    siniflar: String(r.siniflar || ''),
    ogrenci: Number(r.ogrenci) || 0,
    gorev: Number(r.gorev) || 0,
    satir: Number(r.satir) || 0,
    yapilan: Number(r.yapilan) || 0,
    soru: Number(r.soru) || 0,
    soruYapilan: Number(r.soru_yapilan) || 0,
    son: r.son ? String(r.son) : null,
  }));
}

/** Planlarım'dan açılış: sınıf görünümü bu planı seçili açar */
const AC_KEY = 'edu_ders_plani_ac_v1';
export const planiAcIste = (planId: string, kopyala: boolean) => {
  try {
    sessionStorage.setItem(AC_KEY, JSON.stringify({ planId, kopyala }));
  } catch {
    /* seçim hatırlanmaz */
  }
};
export const planiAcAl = (): { planId: string; kopyala: boolean } | null => {
  try {
    const v = sessionStorage.getItem(AC_KEY);
    if (!v) return null;
    sessionStorage.removeItem(AC_KEY);
    const o = JSON.parse(v);
    return o && typeof o.planId === 'string' ? { planId: o.planId, kopyala: !!o.kopyala } : null;
  } catch {
    return null;
  }
};
