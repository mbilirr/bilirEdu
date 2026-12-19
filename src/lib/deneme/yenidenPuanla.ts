// ============================================================================
// Aşama 784: DENEMELERİ TOPLU YENİDEN PUANLAMA (Mustafa 19 Ara) — yönetici ve Ölçme Değerlendirme.
// Netler ve cevaplar değişmez; yalnız puan, puan sırası ve deneme özeti seçilen yöntemle yeniden hesaplanır
// (deneme sayfasındaki "Puan:" seçimiyle aynı yol: planBRemap + rankAndSummarize).
// 'otomatik': Okulistik denemesi (yayınevi adı) → Okulistik puanı; diğerleri → 2026 LGS katsayıları.
// ============================================================================
import { OKULISTIK_YONTEM, LGS_VARSAYILAN_YIL, examScoring, okulistikMi, puanYontemiOf, rankAndSummarize, scoringForYontem, type PuanYontemi } from './lgs';
import { planBRemap } from './bYenidenDuzen';
import type { DenemeExam, DenemeResult } from '../../services/denemeService';

export const OTOMATIK = 'otomatik';

/** Denemeye uygulanacak yöntem */
export function hedefYontem(exam: Pick<DenemeExam, 'publisher'>, secim: string): PuanYontemi {
  if (secim !== OTOMATIK) return secim;
  return okulistikMi(exam.publisher) ? OKULISTIK_YONTEM : String(LGS_VARSAYILAN_YIL);
}

const ort = (rs: DenemeResult[]) => {
  const p = rs.map((r) => r.score).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  return p.length ? Math.round((p.reduce((a, b) => a + b, 0) / p.length) * 100) / 100 : null;
};

export interface YenidenPuanSonuc {
  exam: DenemeExam;
  results: DenemeResult[];
  eskiYontem: PuanYontemi;
  yeniYontem: PuanYontemi;
  eskiOrt: number | null;
  yeniOrt: number | null;
  /** yöntem zaten aynıysa false (kaydetmeye gerek yok) */
  degisir: boolean;
}

/** Saf hesap: denemenin seçilen yöntemle yeni hâli (kaydetmez) */
export function yenidenPuanla(exam: DenemeExam, results: DenemeResult[], secim: string): YenidenPuanSonuc {
  const eski = examScoring(exam);
  const yeniYontem = hedefYontem(exam, secim);
  const sc = scoringForYontem(yeniYontem, exam.grade, exam.subjects, eski.wrongPerCorrect);
  const plan = planBRemap(exam.subjects, exam.questions, exam.questions, results, sc);
  const summary = rankAndSummarize(plan.next, exam.subjects, exam.questions);
  return {
    exam: { ...exam, scoring: sc, summary },
    results: plan.next,
    eskiYontem: puanYontemiOf(eski),
    yeniYontem,
    eskiOrt: ort(results),
    yeniOrt: ort(plan.next),
    degisir: puanYontemiOf(eski) !== yeniYontem || plan.scoreChanged > 0,
  };
}
