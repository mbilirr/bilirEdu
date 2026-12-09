// ============================================================================
// Aşama 643: ders programı taslağı (kaydedilmemiş seçimler) ProgramPanel.tsx'ten buraya taşındı; kod aynen.
// Saf işlev olduğu için birim testiyle denetlenir (tests/dersProgrami643.test.ts).
// ============================================================================
import type { DersTuru, ProgramIslem, ProgramSatiri } from '../services/dersService';

// Kaydedilmemiş seçimleri kayıtlı programın üstüne, veritabanının yapacağı sırayla uygular (ekranda görünen program)
// Aşama 239: ortak ders (sınıfın dersine birden çok öğretmen yazılı) — veritabanıyla aynı kural:
//   öğretmen yazılınca diğer ortak öğretmenler de aynı saate yazılır; öğretmenden kaldırılınca o saat hepsinden kalkar.
// Aşama 647: ortak kural yalnız NORMAL saatte ve sınıf-ders "birlikte girer" açıkken (OrtakBul kapalı derste boş döner).
//   Grup dersi / soru çözüm saatinde öğretmenler o saat için seçilir; aynı saate sonradan eklenen öğretmen saatin türünü alır.
export type OrtakBul = (classId: string, ders: string) => string[];
const turu = (p: ProgramSatiri): DersTuru => p.tur || 'normal';
export function taslakUygula(program: ProgramSatiri[], taslak: ProgramIslem[], ortak: OrtakBul): ProgramSatiri[] {
  let rows = program;
  taslak.forEach((i, n) => {
    const ayni = (p: ProgramSatiri) => p.gun === i.gun && p.sira === i.sira;
    const yeni = (classId: string, ders: string, teacherId: string, k: number, tur: DersTuru): ProgramSatiri => ({
      id: `taslak-${n}-${k}`,
      gun: i.gun,
      sira: i.sira,
      classId,
      ders,
      teacherId,
      gecerliBas: '',
      gecerliBit: null,
      tur,
    });
    const yaz = (classId: string, ders: string, tids: string[], tur: DersTuru) => {
      tids.forEach((t, k) => {
        if (!rows.some((p) => ayni(p) && p.classId === classId && p.ders === ders && p.teacherId === t)) rows = [...rows, yeni(classId, ders, t, k, tur)];
      });
    };
    if (i.tur === 'ogretmen') {
      const eski = rows.filter((p) => ayni(p) && p.teacherId === i.teacherId);
      for (const e of eski) {
        const hepsi = ortak(e.classId, e.ders).length > 1 && turu(e) === 'normal';
        rows = rows.filter((p) => !(ayni(p) && (hepsi ? p.classId === e.classId && p.ders === e.ders : p.id === e.id)));
      }
      if (i.classId && i.ders) {
        const var_ = rows.find((p) => ayni(p) && p.classId === i.classId && p.ders === i.ders);
        const tur = var_ ? turu(var_) : 'normal';
        const o = tur === 'normal' ? ortak(i.classId, i.ders) : [];
        yaz(i.classId, i.ders, o.includes(i.teacherId) ? [i.teacherId, ...o.filter((t) => t !== i.teacherId)] : [i.teacherId], tur);
      }
    } else {
      rows = rows.filter((p) => !(ayni(p) && p.classId === i.classId));
      if (i.ders) {
        const tur = i.dersTuru || 'normal';
        const o = tur === 'normal' ? ortak(i.classId, i.ders) : [];
        yaz(i.classId, i.ders, o.length ? o : i.teacherIds, tur);
      }
    }
  });
  return rows;
}
