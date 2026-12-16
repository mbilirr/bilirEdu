import type { ClassGroup, Homework, HomeworkSubmission, Student } from '../types';
import { dataService } from '../services/dataService';
import { kayitliSonuc } from './odevDurum';
import { odevHedefIdleri } from '../services/satirDonusumleri'; // Aşama 710
import { sonTeslimMs } from './sonTeslim'; // Aşama 719

// ============================================================================
// Aşama 246: ÖDEV TESLİM HESABI — tek yer.
// Kurum raporu (Ödevler bölümü) ve müdür ana sayfası (Haftanın nabzı) aynı hesabı kullanır:
// teslim tarihi aralıkta olan ödevlerde beklenen öğrenci sayısı ve zamanında / geç teslim edenler.
// ============================================================================

export interface OdevTeslimGrup {
  ad: string;
  odev: number;
  exp: number;
  done: number;
  /** Aşama 709: "Eksik" işaretliler ayrı (oran yalnız Yaptı'dan) */
  eksik: number;
}

/**
 * by = 'sinif' | 'ogretmen': satırlar sınıfa ya da öğretmene göre toplanır.
 * by = 'gun': satırlar teslim gününe (YYYY-AA-GG) göre toplanır (ad = gün).
 */
export function odevTeslimGruplari(
  homeworks: Homework[],
  submissions: HomeworkSubmission[],
  students: Student[],
  classes: ClassGroup[],
  bas: string,
  bit: string,
  by: 'sinif' | 'ogretmen' | 'gun',
  /** Aşama 719 (B16-04): verilirse son teslim anı henüz gelmemiş ödev paydaya girmez (bu haftanın canlı oranı) */
  simdi?: number,
): Map<string, OdevTeslimGrup> {
  const classOf = new Map<string, string>();
  const size = new Map<string, number>();
  for (const s of students) {
    classOf.set(s.id, s.classId);
    size.set(s.classId, (size.get(s.classId) || 0) + 1);
  }
  // Aşama 709 (B16-01, tek durum sözlüğü): Ödev kontrolüyle aynı kural (kayitliSonuc): öğretmen işareti varsa o,
  // yoksa öğrencinin gerçek teslimi. Yaptı oranı yalnız "Yaptı"dan; Eksik ayrı; İzinli beklenen sayısından düşer.
  // Eskiden yalnız teslim durumuna bakılıyordu ("Eksik" ve Yaptı→Yapmadı düzeltilenler teslim sayılıyordu).
  const done = new Map<string, number>();
  const eksik = new Map<string, number>();
  const izin = new Map<string, number>();
  const ekle = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) || 0) + 1);
  for (const s of submissions) {
    const d = kayitliSonuc(s);
    if (!d) continue;
    const k = `${s.homeworkId}|${classOf.get(s.studentId) || ''}`;
    if (d === 'yapti') ekle(done, k);
    else if (d === 'eksik') ekle(eksik, k);
    else if (d === 'izinli') ekle(izin, k);
  }
  const grp = new Map<string, OdevTeslimGrup>();
  const cName = new Map(classes.map((c) => [c.id, c.name] as const));
  for (const h of homeworks) {
    const d = (h.dueDate || '').slice(0, 10);
    if (!d || d < bas || d > bit) continue;
    if (simdi !== undefined && !(sonTeslimMs(h.dueDate) <= simdi)) continue; // Aşama 719
    const expBy = new Map<string, number>();
    const hedef = odevHedefIdleri(h); // Aşama 710: dondurulmuş liste (sonradan gelen öğrenci sayılmaz)
    if (hedef) {
      for (const sid of hedef) {
        const c = classOf.get(sid);
        if (c) expBy.set(c, (expBy.get(c) || 0) + 1);
      }
    } else {
      const ids = h.targetClassIds && h.targetClassIds.length ? h.targetClassIds : h.classId ? [h.classId] : [];
      for (const c of new Set(ids)) if (size.get(c)) expBy.set(c, size.get(c)!);
    }
    if (!expBy.size) continue;
    const o = by === 'ogretmen' ? dataService.homeworkOwner(h) : null;
    expBy.forEach((exp, c) => {
      const key = by === 'sinif' ? c : by === 'ogretmen' ? o!.id : d;
      const ad = by === 'sinif' ? cName.get(c) || '' : by === 'ogretmen' ? o!.name : d;
      if (!ad) return;
      const g = grp.get(key) || { ad, odev: 0, exp: 0, done: 0, eksik: 0 };
      const k = `${h.id}|${c}`;
      const beklenen = Math.max(0, exp - (izin.get(k) || 0));
      g.odev++;
      g.exp += beklenen;
      g.done += Math.min(beklenen, done.get(k) || 0);
      g.eksik += Math.min(beklenen, eksik.get(k) || 0);
      grp.set(key, g);
    });
  }
  return grp;
}
