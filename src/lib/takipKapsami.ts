import { useMemo, useSyncExternalStore } from 'react';
import { dataService } from '../services/dataService';
import { gradeOf } from './teacherGrades';
import type { ClassGroup, Etut, Student } from '../types';

// ============================================================================
// Aşama 459: TAKİP KAPSAMI (Müdür Yardımcısı ve Rehberlik)
// Yönetimde kişiye "takip ettiği sınıf düzeyleri" seçilir (sql/459 takip_duzey). Sayfalar varsayılan olarak yalnız bu
// düzeylerin sınıflarını gösterir; "Tüm okul" tek dokunuşla açılır. Seçim bütün sayfalarda TEK (ana sayfadaki sayı ile
// ilgili sayfadaki sayı aynı süzgeçten gelir) ve oturum boyunca hatırlanır. Yetkiye dokunmaz: veri aynen okunur,
// yalnız ekranda süzülür (ek sorgu yok). Düzeyi okunamayan / sınıfsız kayıt yalnız "Tüm okul"da görünür.
// ============================================================================

const KEY = 'edu_takip_tum_okul_v1';
let tumOkul = (() => {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();
const dinleyen = new Set<() => void>();
const abone = (f: () => void) => {
  dinleyen.add(f);
  return () => dinleyen.delete(f);
};

export function setTumOkul(v: boolean) {
  if (tumOkul === v) return;
  tumOkul = v;
  try {
    sessionStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* özel pencere: yalnız bu sekmede tutulur */
  }
  dinleyen.forEach((f) => f());
}

/** "5–6. sınıflar", "5, 7. sınıflar" */
export function duzeyYazi(d: number[]): string {
  const l = [...d].sort((a, b) => a - b);
  if (!l.length) return 'Tüm okul';
  const ardisik = l.every((x, i) => i === 0 || x === l[i - 1] + 1);
  return `${l.length > 1 && ardisik ? `${l[0]}–${l[l.length - 1]}` : l.join(', ')}. sınıflar`;
}

export interface TakipKapsami {
  /** kişinin takip düzeyleri (boş = kapsam yok, her şey görünür) */
  duzeyler: number[];
  /** şu an süzülüyor mu (kapsam var ve "Tüm okul" seçili değil) */
  aktif: boolean;
  tumOkul: boolean;
  sinifta: (classId?: string | null) => boolean;
}

export function useTakipKapsami(classes: ClassGroup[]): TakipKapsami {
  const tum = useSyncExternalStore(abone, () => tumOkul);
  const duzeyler = dataService.takipDuzeyleri();
  const anahtar = duzeyler.join(',');
  return useMemo(() => {
    const d = anahtar ? anahtar.split(',').map(Number) : [];
    const aktif = d.length > 0 && !tum;
    const ids = new Set(
      aktif
        ? classes.filter((c) => {
            const g = gradeOf(c);
            return g !== null && d.includes(g);
          }).map((c) => c.id)
        : []
    );
    return { duzeyler: d, aktif, tumOkul: tum, sinifta: (id) => !aktif || (!!id && ids.has(id)) };
  }, [anahtar, tum, classes]);
}

/**
 * Sayfanın aldığı öğrenci / sınıf / etüt listelerini kapsama göre süzer (kapsam yoksa aynı diziler döner).
 * Etüt, öğrencilerinden biri kapsamdaysa (ya da "bütün öğrenciler" etüdüyse) görünür.
 */
export function useKapsamliListeler(students: Student[], classes: ClassGroup[], etuts: Etut[] = []) {
  const k = useTakipKapsami(classes);
  return useMemo(() => {
    if (!k.aktif) return { kapsam: k, students, classes, etuts };
    const ogr = students.filter((s) => k.sinifta(s.classId));
    const ogrIds = new Set(ogr.map((s) => s.id));
    return {
      kapsam: k,
      students: ogr,
      classes: classes.filter((c) => k.sinifta(c.id)),
      etuts: etuts.filter((e) => e.assignedStudentIds === 'all' || e.assignedStudentIds.some((id) => ogrIds.has(id))),
    };
  }, [k, students, classes, etuts]);
}
