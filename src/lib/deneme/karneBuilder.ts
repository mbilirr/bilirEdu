// ============================================================================
// Aşama 101: ÖĞRENCİ KARNESİ ÜRETİCİSİ (tek yer)
// Tek karne PDF'i, öğrenciye e-posta, sınıfa toplu indirme / e-posta / SMS aynı işlevle üretilir;
// böylece her yolda aynı karne çıkar. Yalnızca o öğrencinin sonuçları verilir.
// ============================================================================
import type { KarneTur } from '../../components/Deneme/KarneIleri';
import type { BankRow, DenemeExam, DenemeResult, KarneEtut } from '../../services/denemeService';
import type { StudySuggestion } from './kazanimKarne';
import type { PdfBlock } from './karnePdf';
import { priorityKarne, veliKarneData } from './veliKurumKarne';
import { byExamOrder, sonDeneme, tekSayfaData, type TekSayfaData } from './tekSayfaKarne';
import { bransSuz, bransYazisi, dateTr, kazanimKarneBlocks, oncelikKarneBlocks, studentKarneBlocks, studyPlanKarneBlocks, usedSubjects, veliKarneBlocks } from './karneModel';
import { oturumlarOf } from './lgs';
import { bransKarneData, ogrenciBransKarneBlocks } from './ogrenciBransKarne'; // Aşama 741

export type PdfOrientation = 'portrait' | 'landscape';

export const TUR_TITLE: Record<KarneTur, string> = {
  genel: 'Deneme karnen',
  kazanim: 'Kazanım takip karnen',
  plan: 'Çalışma planı karnen',
  oncelik: 'Öncelikli konu karnen',
  veli: 'Veli bilgilendirme karnesi',
  tek: 'Deneme sonuç karnen', // Aşama 135
  brans: 'Branş karnen', // Aşama 741
};
export const TUR_NAME: Record<KarneTur, string> = {
  genel: 'deneme karnesi',
  kazanim: 'kazanım takip karnesi',
  plan: 'çalışma planı karnesi',
  oncelik: 'öncelikli konu karnesi',
  veli: 'veli bilgilendirme karnesi',
  tek: 'deneme sonuç karnesi', // Aşama 135
  brans: 'branş karnesi', // Aşama 741
};

/** Aşama 502b: examId — tek sayfa karnede karnenin gerçekten ait olduğu deneme (e-posta/SMS adı ve linki bununla) */
export type BuiltKarne = { blocks: PdfBlock[]; footer: string; file: string; title: string; orientation: PdfOrientation; examId?: string };
/** Aşama 135: tekExamId — tek sayfa karnenin denemesi (boşsa kapsamdaki son deneme) */
export type KarneContext = { tur: KarneTur; exams: DenemeExam[]; scopeLabel: string; bank?: BankRow[] | null; teacherName?: string; tekExamId?: string; /** Aşama 733: kazanım takibi ve çalışma planında yalnız bu branşlar (boş = hepsi) */ subjectKeys?: string[]; /** Aşama 741: branş karnesinde kazanım sınıf ortalaması için sınıf(lar)ın sonuçları (öğrencinin sınıfı süzülür) */ sinifSonuclari?: DenemeResult[] | null };
export type KarneStudent = { id: string; name: string; className: string; no?: string };
/** Aşama 424: etutler — veli karnesinin "Aldığı etütler" bölümü */
export type KarneExtra = { target: number | null; detailExamId?: string; veliNote?: string; planPicks?: StudySuggestion[]; etutler?: KarneEtut[] };

/**
 * Aşama 502: öğrenci bu denemeye girdi mi? Optik dosyasında boş form olarak gelen (bütün oturumları boş) satır
 * "girmedi" sayılır: karneye 0 puanlı deneme olarak girmez, "katılmadığı denemeler" notuna düşer.
 */
export function denemeyeGirdi(r: DenemeResult, exam: DenemeExam | undefined): boolean {
  const eksik = r.stats?.missing;
  if (!eksik?.length || !exam) return true;
  return oturumlarOf(exam.subjects).some((o) => !eksik.includes(o));
}

/** Aşama 502: karnenin sonundaki not (seçilen denemelerden öğrencinin girmediği denemeler; ad + tarih) */
export function katilmadigiNotu(exams: DenemeExam[]): string {
  if (!exams.length) return '';
  const ad = (e: DenemeExam) => `${e.name}${e.examDate ? ` (${dateTr(e.examDate)})` : ''}`;
  return exams.length === 1
    ? `Öğrencimiz ${ad(exams[0])} denemesine katılmamıştır. Karne analizinde bu denemenin verileri yoktur.`
    : `Öğrencimiz şu denemelere katılmamıştır: ${exams.map(ad).join(', ')}. Karne analizinde bu denemelerin verileri yoktur.`;
}

/**
 * Aşama 502b: öğrencinin seçilen denemelerdeki kapsamı — girdiği denemelerin sonuçları ve sondaki not.
 * Ekran ve PDF (tek öğrenci, toplu, öğrenci portalı) aynı işlevi kullanır.
 */
export function ogrenciKapsami(exams: DenemeExam[], studentResults: DenemeResult[], studentId: string): { results: DenemeResult[]; not: string } {
  const examById = new Map(exams.map((e) => [e.id, e] as const));
  const results = studentResults.filter((r) => r.studentId === studentId && denemeyeGirdi(r, examById.get(r.examId)));
  const girdigi = new Set(results.map((r) => r.examId));
  return { results, not: results.length ? katilmadigiNotu(exams.filter((e) => !girdigi.has(e.id))) : '' };
}

/**
 * Aşama 502b: tek sayfa karne. Öğrenci seçili denemeye girmediyse karne ondan önce girdiği son denemeden çıkar
 * ve "Değerlendirme" bölümünün başına not düşülür (sayfa tek sayfa kalır). Hiç girmediyse null.
 */
export function tekSayfaKarnesi(
  exams: DenemeExam[],
  secili: DenemeExam | null,
  results: DenemeResult[],
  s: { name: string; className: string; no?: string }
): { data: TekSayfaData; exam: DenemeExam } | null {
  if (!secili) return null;
  const girdi = (e: DenemeExam) => results.some((r) => r.examId === e.id);
  const exam = girdi(secili) ? secili : exams.filter((e) => girdi(e) && byExamOrder(e, secili) < 0).sort(byExamOrder).pop();
  const data = exam ? tekSayfaData(exam, exams, results, s) : null;
  if (!exam || !data) return null;
  if (exam.id === secili.id) return { data, exam };
  const not = `${katilmadigiNotu([secili])} Bu karne katıldığı son deneme olan ${exam.name} içindir.`;
  return { data: { ...data, degerlendirme: [{ tone: 'warning', label: 'Katılmadı:', text: not }, ...data.degerlendirme] }, exam };
}

/**
 * Öğrencinin seçili türdeki karnesi; seçilen denemelerin hiçbirine girmediyse null.
 * Aşama 502/502b: girmediği denemeler atlanır, karne girdiği denemelerle çıkar ve sonuna not düşülür.
 */
export function buildStudentKarne(ctx: KarneContext, s: KarneStudent, studentResults: DenemeResult[], extra: KarneExtra): BuiltKarne | null {
  const { tur, exams, scopeLabel } = ctx;
  const { results, not: kapsamNotu } = ogrenciKapsami(exams, studentResults, s.id);
  if (!results.length) return null;
  const not = tur === 'tek' ? '' : kapsamNotu;
  const base = { studentName: s.name, className: s.className || '' };
  const out = (blocks: PdfBlock[] | null, footer: string, file: string): BuiltKarne | null =>
    blocks && blocks.length
      ? { blocks: not ? notEkle(blocks, not) : blocks, footer: `${s.name} ${footer}`, file: `${file}-${s.name}`, title: TUR_TITLE[tur], orientation: 'portrait' }
      : null;
  // Aşama 135 / 502b: tek sayfa deneme sonuç karnesi (seçili denemeye girmediyse ondan önceki son denemesi + not)
  if (tur === 'tek') {
    const t = tekSayfaKarnesi(exams, exams.find((e) => e.id === ctx.tekExamId) || sonDeneme(exams), results, { name: s.name, className: s.className, no: s.no });
    if (!t) return null;
    // başlık, e-posta konusu ve dosya adı denemenin adıyla: "Hız Denemesi Karnesi"
    return { ...out([{ kind: 'tekSayfa', data: t.data }], t.data.title, t.data.title.replace(/ı/g, 'i').replace(/İ/g, 'I'))!, footer: `${s.name} · ${t.exam.name}`, title: t.data.title, examId: t.exam.id };
  }
  if (tur === 'kazanim') {
    return out(kazanimKarneBlocks({ ...base, exams, results, scopeLabel, bank: ctx.bank, subjectKeys: ctx.subjectKeys }), 'kazanım takip karnesi', 'Kazanim-Takip-Karnesi');
  }
  if (tur === 'brans') {
    // Aşama 741: branş karnesi (A+C): seçilen branşlar, sınıf ortalaması sınıf sonuçlarından
    const tum = usedSubjects(exams.filter((e) => results.some((r) => r.examId === e.id)));
    const d = bransKarneData({ exams, results, subs: bransSuz(tum, ctx.subjectKeys), bank: ctx.bank, sinifSonuclari: ctx.sinifSonuclari });
    return out(d ? ogrenciBransKarneBlocks(d, { ...base, scopeLabel, bransSatiri: bransYazisi(tum, ctx.subjectKeys) }) : null, 'branş karnesi', 'Brans-Karnesi');
  }
  if (tur === 'veli') {
    const d = veliKarneData(exams, results, extra.target, usedSubjects(exams));
    return out(d ? veliKarneBlocks(d, { ...base, note: extra.veliNote || '', teacherName: ctx.teacherName || '', etutler: extra.etutler }) : null, 'veli bilgilendirme karnesi', 'Veli-Karnesi');
  }
  if (tur === 'oncelik') {
    const pk = priorityKarne(exams, results, usedSubjects(exams));
    const used = exams.filter((e) => results.some((r) => r.examId === e.id));
    return out(oncelikKarneBlocks(pk, { ...base, scopeLabel, exams: used }), 'öncelikli konu karnesi', 'Oncelikli-Konular');
  }
  if (tur === 'plan') {
    return out(studyPlanKarneBlocks({ ...base, exams, results, scopeLabel, suggestions: extra.planPicks, subjectKeys: ctx.subjectKeys }), 'çalışma planı karnesi', 'Calisma-Plani-Karnesi');
  }
  return out(studentKarneBlocks({ ...base, exams, results, target: extra.target, scopeLabel, detailExamId: extra.detailExamId }), 'deneme karnesi', 'Deneme-Karnesi');
}

/** Aşama 502: not karnenin sonuna; tek sayfalık veli karnesinde sayfanın içinde (ayrı boş sayfa açılmaz) */
function notEkle(blocks: PdfBlock[], not: string): PdfBlock[] {
  return blocks.map((b) => (b.kind === 'veliSayfa' ? { ...b, data: { ...b.data, katilmadi: not } } : b)).concat(
    blocks.some((b) => b.kind === 'veliSayfa') ? [] : [{ kind: 'callout', title: 'Katılmadığı denemeler', tone: 'warning', lines: [not] }]
  );
}
