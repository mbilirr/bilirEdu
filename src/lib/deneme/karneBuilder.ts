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
import { sonDeneme, tekSayfaData } from './tekSayfaKarne';
import { dateTr, kazanimKarneBlocks, oncelikKarneBlocks, studentKarneBlocks, studyPlanKarneBlocks, usedSubjects, veliKarneBlocks } from './karneModel';
import { oturumlarOf } from './lgs';

export type PdfOrientation = 'portrait' | 'landscape';

export const TUR_TITLE: Record<KarneTur, string> = {
  genel: 'Deneme karnen',
  kazanim: 'Kazanım takip karnen',
  plan: 'Çalışma planı karnen',
  oncelik: 'Öncelikli konu karnen',
  veli: 'Veli bilgilendirme karnesi',
  tek: 'Deneme sonuç karnen', // Aşama 135
};
export const TUR_NAME: Record<KarneTur, string> = {
  genel: 'deneme karnesi',
  kazanim: 'kazanım takip karnesi',
  plan: 'çalışma planı karnesi',
  oncelik: 'öncelikli konu karnesi',
  veli: 'veli bilgilendirme karnesi',
  tek: 'deneme sonuç karnesi', // Aşama 135
};

export type BuiltKarne = { blocks: PdfBlock[]; footer: string; file: string; title: string; orientation: PdfOrientation };
/** Aşama 135: tekExamId — tek sayfa karnenin denemesi (boşsa kapsamdaki son deneme) */
export type KarneContext = { tur: KarneTur; exams: DenemeExam[]; scopeLabel: string; bank?: BankRow[] | null; teacherName?: string; tekExamId?: string };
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
 * Öğrencinin seçili türdeki karnesi; seçilen denemelerin hiçbirine girmediyse null.
 * Aşama 502: girmediği denemeler atlanır, karne girdiği denemelerle çıkar ve sonuna not düşülür (tek sayfa karne hariç:
 * o karne tek denemenindir, öğrenci o denemeye girmediyse karnesi yoktur).
 */
export function buildStudentKarne(ctx: KarneContext, s: KarneStudent, studentResults: DenemeResult[], extra: KarneExtra): BuiltKarne | null {
  const { tur, exams, scopeLabel } = ctx;
  const examById = new Map(exams.map((e) => [e.id, e] as const));
  const results = studentResults.filter((r) => r.studentId === s.id && denemeyeGirdi(r, examById.get(r.examId)));
  if (!results.length) return null;
  const girdigi = new Set(results.map((r) => r.examId));
  const not = tur === 'tek' ? '' : katilmadigiNotu(exams.filter((e) => !girdigi.has(e.id)));
  const base = { studentName: s.name, className: s.className || '' };
  const out = (blocks: PdfBlock[] | null, footer: string, file: string): BuiltKarne | null =>
    blocks && blocks.length
      ? { blocks: not ? notEkle(blocks, not) : blocks, footer: `${s.name} ${footer}`, file: `${file}-${s.name}`, title: TUR_TITLE[tur], orientation: 'portrait' }
      : null;
  // Aşama 135: tek sayfa deneme sonuç karnesi (öğrenci o denemeye girmediyse karne yok; toplu çıktıda atlanır)
  if (tur === 'tek') {
    const exam = exams.find((e) => e.id === ctx.tekExamId) || sonDeneme(exams);
    const data = exam ? tekSayfaData(exam, exams, results, { name: s.name, className: s.className, no: s.no }) : null;
    // başlık, e-posta konusu ve dosya adı denemenin adıyla: "Hız Denemesi Karnesi"
    return data ? { ...out([{ kind: 'tekSayfa', data }], data.title, data.title.replace(/ı/g, 'i').replace(/İ/g, 'I'))!, footer: `${s.name} · ${exam!.name}`, title: data.title } : null;
  }
  if (tur === 'kazanim') {
    return out(kazanimKarneBlocks({ ...base, exams, results, scopeLabel, bank: ctx.bank }), 'kazanım takip karnesi', 'Kazanim-Takip-Karnesi');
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
    return out(studyPlanKarneBlocks({ ...base, exams, results, scopeLabel, suggestions: extra.planPicks }), 'çalışma planı karnesi', 'Calisma-Plani-Karnesi');
  }
  return out(studentKarneBlocks({ ...base, exams, results, target: extra.target, scopeLabel, detailExamId: extra.detailExamId }), 'deneme karnesi', 'Deneme-Karnesi');
}

/** Aşama 502: not karnenin sonuna; tek sayfalık veli karnesinde sayfanın içinde (ayrı boş sayfa açılmaz) */
function notEkle(blocks: PdfBlock[], not: string): PdfBlock[] {
  return blocks.map((b) => (b.kind === 'veliSayfa' ? { ...b, data: { ...b.data, katilmadi: not } } : b)).concat(
    blocks.some((b) => b.kind === 'veliSayfa') ? [] : [{ kind: 'callout', title: 'Katılmadığı denemeler', tone: 'warning', lines: [not] }]
  );
}
