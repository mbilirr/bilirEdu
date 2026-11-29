// ============================================================================
// Aşama 436: öğretmen etkinliği sayımı (ödev, etüt, etüt yoklaması yok, not) — TEK YER.
// Kurum raporu › Öğretmenler (221) ve öğretmen çalışma karnesi aynı işlevi kullanır; sayılar iki ekranda aynıdır.
// Kod Kurum raporundaki döngülerin aynısıdır (Aşama 221), yalnız buraya taşındı.
// ============================================================================
import type { Etut, GradeRecord, Homework } from '../types';
import { dataService } from '../services/dataService';
import { hasEtutAttendance } from './etutTiming';

export interface EtkinlikSatiri {
  odev: number;
  etut: number;
  etutYok: number;
  not: number;
}

/** rows: öğretmen kimliği → satır (yerinde artırılır). byAuth: giriş kimliği → öğretmen kimliği (not kaydı için). */
export function etkinlikSay(
  rows: Map<string, EtkinlikSatiri>,
  byAuth: Map<string, string>,
  homeworks: Homework[],
  etuts: Etut[],
  grades: GradeRecord[],
  bas: string,
  bit: string,
  bugun: string
): void {
  const sonMs = Date.parse(`${bit}T23:59:59`);
  const basMs = Date.parse(`${bas}T00:00:00`);
  for (const h of homeworks) {
    const at = new Date(h.createdAt || h.assignedDate || 0).getTime();
    if (!(at >= basMs && at <= sonMs)) continue;
    const r = rows.get(dataService.homeworkOwner(h).id);
    if (r) r.odev++;
  }
  const enGec = bit < bugun ? bit : bugun;
  for (const e of etuts) {
    if (e.date < bas || e.date > enGec) continue;
    const ids = new Set<string>([...(e.teacherIds || []), ...(e.teacherId ? [e.teacherId] : [])]);
    const alindi = hasEtutAttendance(e);
    ids.forEach((id) => {
      const r = rows.get(id);
      if (!r) return;
      r.etut++;
      if (!alindi) r.etutYok++;
    });
  }
  for (const g of grades) {
    const d = (g.date || '').slice(0, 10);
    if (d < bas || d > bit) continue;
    const r = rows.get(byAuth.get(g.createdBy || '') || '');
    if (r) r.not++;
  }
}
