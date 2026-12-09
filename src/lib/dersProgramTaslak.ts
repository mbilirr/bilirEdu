// ============================================================================
// Aşama 643: ders programı taslağı (kaydedilmemiş seçimler) ProgramPanel.tsx'ten buraya taşındı; kod aynen.
// Saf işlev olduğu için birim testiyle denetlenir (tests/dersProgrami643.test.ts).
// ============================================================================
import type { ProgramIslem, ProgramSatiri } from '../services/dersService';

// Kaydedilmemiş seçimleri kayıtlı programın üstüne, veritabanının yapacağı sırayla uygular (ekranda görünen program)
// Aşama 239: ortak ders (sınıfın dersine birden çok öğretmen yazılı) — veritabanıyla aynı kural:
//   öğretmen yazılınca diğer ortak öğretmenler de aynı saate yazılır; öğretmenden kaldırılınca o saat hepsinden kalkar.
export type OrtakBul = (classId: string, ders: string) => string[];
export function taslakUygula(program: ProgramSatiri[], taslak: ProgramIslem[], ortak: OrtakBul): ProgramSatiri[] {
  let rows = program;
  taslak.forEach((i, n) => {
    const ayni = (p: ProgramSatiri) => p.gun === i.gun && p.sira === i.sira;
    const yeni = (classId: string, ders: string, teacherId: string, k: number): ProgramSatiri => ({
      id: `taslak-${n}-${k}`,
      gun: i.gun,
      sira: i.sira,
      classId,
      ders,
      teacherId,
      gecerliBas: '',
      gecerliBit: null,
    });
    const yaz = (classId: string, ders: string, tids: string[]) => {
      tids.forEach((t, k) => {
        if (!rows.some((p) => ayni(p) && p.classId === classId && p.ders === ders && p.teacherId === t)) rows = [...rows, yeni(classId, ders, t, k)];
      });
    };
    if (i.tur === 'ogretmen') {
      const eski = rows.filter((p) => ayni(p) && p.teacherId === i.teacherId);
      for (const e of eski) {
        const hepsi = ortak(e.classId, e.ders).length > 1;
        rows = rows.filter((p) => !(ayni(p) && (hepsi ? p.classId === e.classId && p.ders === e.ders : p.id === e.id)));
      }
      if (i.classId && i.ders) {
        const o = ortak(i.classId, i.ders);
        yaz(i.classId, i.ders, o.includes(i.teacherId) ? [i.teacherId, ...o.filter((t) => t !== i.teacherId)] : [i.teacherId]);
      }
    } else {
      rows = rows.filter((p) => !(ayni(p) && p.classId === i.classId));
      if (i.ders) {
        const o = ortak(i.classId, i.ders);
        yaz(i.classId, i.ders, o.length ? o : i.teacherIds);
      }
    }
  });
  return rows;
}
