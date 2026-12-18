// Aşama 779: aktarılabilecek yapılmamış haftalık plan görevleri (Yapılmayanları Aktar). Saf işlev (sınanabilir).
import type { PlanItem } from '../services/studyPlanService';

/** Gönderilmiş, yapılmamış, benim branşımda, sınıf planından gelmemiş görevler (kitaplı ya da kitapsız) */
export const yapilmayanGorevler = (items: PlanItem[], canSubject: (s: string) => boolean): PlanItem[] =>
  items.filter((i) => !i.doneAt && !!i.sentAt && !i.kaynakGorev && canSubject(i.subject));
