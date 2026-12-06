import type { Student } from '../types';
import { dataService } from '../services/dataService';
import type { PlanItem } from '../services/studyPlanService';
import { supabase } from './supabase';

// ============================================================================
// Haftalık plan → Öğrencinin "Soru Kaydet" formu ve soru hedefleri
//  * Plandaki görevlerin metni (kitap – açıklama) öğrencinin "Soru Kaydet" formundaki "Çalışılan Konu / Test" kutusuna,
//    görevin GÜNÜNE ve DERSİNE yazılır; soru sayısı varsa o derste gün gün soru hedefi oluşur.
//  * Aşama 537: bütün kurallar (ders başına tek kayıt, elle verilen hedefin korunması, kapsayan hedef, kilitli sayılar,
//    çakışan haftaların temizlenmesi) veritabanındadır: sql/537 zz537_esitle. Gönderilmiş görev nasıl değişirse değişsin
//    (öğretmen, sınıf planı, sınıfa yeni öğrenci, sınıf değişimi) aynı işlemde eşitlenir. Bu dosya yalnız onu çağırır.
// ============================================================================

export interface PlanTransferResult {
  subjects: string[]; // konuları / sayıları aktarılan dersler
  days: number; // konu yazılan gün sayısı (ders × gün)
  skippedSubjects: string[]; // öğretmenin yetkisi olmayan dersler
  emptySubjects: string[]; // kitap/açıklama/soru sayısı yazılmamış görevlerin dersleri
  questionSubjects: string[]; // soru hedefi oluşan / güncellenen dersler
  questionTotal: number; // aktarılan toplam soru
  manualKept: string[]; // elle verilmiş / elle değiştirilmiş hedef korunduğu için sayıları aktarılmayan dersler
}

export async function transferPlanTopicsToQuestionEntry(opts: {
  student: Student;
  weekStart: string;
  items?: PlanItem[];
  canSubject?: (subject: string) => boolean;
  /** false: ekrandaki hedefler burada tazelenmez (toplu aktarım sonunda bir kez tazeler) */
  tazele?: boolean;
}): Promise<PlanTransferResult> {
  // Aşama 537: aktarım kuralları TEK YERDE, veritabanında (sql/537 plan537_hedef_esitle). Plan görevi değişince veritabanı
  // zaten aynı işlemde eşitler; buradaki çağrı elle hedef verildikten / "Planı yenile"den sonra yeniden hesaplatır ve
  // ekrandaki hedefleri tazeler. Eski istemci hesabı kaldırıldı (iki öğretmen aynı anda eşitleyince birbirini eziyordu).
  const { student, weekStart } = opts;
  const { data, error } = await supabase.rpc('plan537_hedef_esitle', { p_student: student.id, p_week: weekStart });
  if (error) {
    const m = `${error.message || ''} ${(error as { code?: string }).code || ''}`;
    if (/plan537_hedef_esitle|PGRST202|42883/.test(m) && !/\[plan537\]/.test(m)) throw new Error('Soru hedefi aktarımı için 537 veritabanı güncellemesi kurulmalı.');
    throw new Error((error.message || 'Plan soru hedefine aktarılamadı.').replace(/^\[plan537\]\s*/, ''));
  }
  if (opts.tazele !== false) await dataService.syncQuestionTargetsFromSupabase(true).catch(() => undefined);
  const r = (data || {}) as Partial<PlanTransferResult>;
  return {
    subjects: r.subjects || [],
    days: Number(r.days) || 0,
    skippedSubjects: r.skippedSubjects || [],
    emptySubjects: r.emptySubjects || [],
    questionSubjects: r.questionSubjects || [],
    questionTotal: Number(r.questionTotal) || 0,
    manualKept: r.manualKept || [],
  };
}

// ----------------------------------------------------------------------------- Aşama 53: otomatik eşitleme
// Aynı öğrencinin aynı haftası için eşitlemeler sırayla yapılır (art arda yapılan düzenlemeler birbirini ezmesin).
const queues = new Map<string, Promise<unknown>>();

/**
 * Gönderilmiş planı Soru Kaydet'e yeniden aktarır (plan gönderilmemişse hiçbir şey yapmaz).
 * Planda görev eklendiğinde / değiştirildiğinde / silindiğinde kendiliğinden çağrılır.
 */
export function syncSentPlan(
  student: Student,
  weekStart: string,
  canSubject: (subject: string) => boolean,
  force = false,
  tazele = true
): Promise<PlanTransferResult | null> {
  const key = `${student.id}|${weekStart}`;
  const prev = queues.get(key) || Promise.resolve();
  const run = prev
    .catch(() => undefined)
    .then(async () => {
      // Aşama 537: veritabanı yalnız gönderilmiş görevleri alır ve plan konusu kalmayan dersleri her zaman temizler
      // (geri çekmeden sonra da). force yoksa aktarılan ders olmadığında "aktarılmadı" (null) döner.
      const r = await transferPlanTopicsToQuestionEntry({ student, weekStart, canSubject, tazele });
      return force || r.subjects.length ? r : null;
    });
  queues.set(key, run);
  run.finally(() => {
    if (queues.get(key) === run) queues.delete(key);
  }).catch(() => undefined);
  return run;
}

/**
 * Plan başka öğrencilere / haftaya uygulanıp HEMEN GÖNDERİLDİĞİNDE (ya da sonradan düzenlendiğinde)
 * görevler o öğrencilerin Soru Kaydet bölümüne de aktarılır. Hata gönderimi bozmaz; aktarılan öğrenci sayısını döndürür.
 */
export async function transferPlansForStudents(
  students: Student[],
  weekStart: string,
  canSubject: (subject: string) => boolean,
  onProgress?: (done: number, total: number) => void,
  force = false
): Promise<number> {
  let ok = 0;
  // Aşama 164: öğrenciler 6'şar paralel işlenir (82 öğrencide dakikalarca kilitlenme yerine saniyeler)
  await runPool(students, 6, async (s) => {
    try {
      const r = await syncSentPlan(s, weekStart, canSubject, force, false);
      if (r && r.subjects.length) ok++;
    } catch {
      /* bir öğrencide aktarılamazsa diğerleri sürer; "Planı yenile" ile tekrar aktarılabilir */
    }
  }, onProgress);
  // Aşama 537: hedefler öğrenci başına değil, sonda bir kez tazelenir
  await dataService.syncQuestionTargetsFromSupabase(true).catch(() => undefined);
  return ok;
}

/**
 * Aşama 164: işleri en fazla `limit` tanesi aynı anda olacak şekilde çalıştırır; her biten iş için ilerleme bildirir.
 * Aynı öğrencinin işleri zaten syncSentPlan kuyruğunda sıralıdır; farklı öğrenciler birbirini beklemez.
 */
export async function runPool<T>(list: T[], limit: number, work: (item: T, index: number) => Promise<void>, onProgress?: (done: number, total: number) => void): Promise<void> {
  let next = 0;
  let done = 0;
  const total = list.length;
  onProgress?.(0, total);
  const worker = async () => {
    while (next < total) {
      const i = next++;
      try {
        await work(list[i], i);
      } finally {
        done++;
        onProgress?.(done, total);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, total)) }, worker));
}
