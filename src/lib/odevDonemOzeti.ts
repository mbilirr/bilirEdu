// =====================================================================================================================
// Aşama 712 (B13-03): DÖNEM ÖDEV ÖZETİ. Bir sınıfın seçilen dönemdeki ödevleri öğrenci başına sayılır (Ödev kontrolüyle
// aynı tek kural: kayitliSonuc; öğrenciler ödevin dondurulmuş listesinden). "Önerilen ödev notu" yalnız öneridir;
// öğretmen not çizelgesine kendisi yazar. Kural: Yaptı 100, geç yaptı 85, eksik 50, yapmadı / getirmedi / gelmedi 0;
// izinli sayılmaz; işaretsiz (sonuç girilmemiş) ödev sayılmaz.
// =====================================================================================================================
import type { ClassGroup, Homework, HomeworkSubmission, Student } from '../types';
import { gecTeslimMi, kayitliSonuc, odevOgrencileri, teslimAnahtari } from './odevDurum';
import { egitimYiliBasi } from '../services/kayitKurallari';

export type Donem = '1' | '2' | 'yil';
export const DONEM_ADI: Record<Donem, string> = { '1': '1. dönem', '2': '2. dönem', yil: 'Bütün yıl' };

/** Dönemin gün aralığı (YYYY-MM-DD): 1. dönem 1 Ağustos-31 Ocak, 2. dönem 1 Şubat-31 Temmuz */
export function donemAraligi(d: Donem, bugun: Date = new Date()): { bas: string; bit: string } {
  const yb = egitimYiliBasi(bugun); // YYYY-08-01
  const y = Number(yb.slice(0, 4));
  if (d === '1') return { bas: yb, bit: `${y + 1}-01-31` };
  if (d === '2') return { bas: `${y + 1}-02-01`, bit: `${y + 1}-07-31` };
  return { bas: yb, bit: `${y + 1}-07-31` };
}

/** Bugünün dönemi */
export const buDonem = (bugun: Date = new Date()): Donem => (bugun.getMonth() >= 1 && bugun.getMonth() <= 6 ? '2' : '1');

export interface DonemSatiri {
  ogrenci: Student;
  verilen: number;
  yapti: number;
  gec: number;
  eksik: number;
  yapmadi: number; // yapmadı + getirmedi
  gelmedi: number;
  izinli: number;
  isaretsiz: number;
  oran: number | null; // yaptı / (sonucu girilmiş − izinli)
  oneri: number | null; // önerilen ödev notu (0-100)
}

export const ONERI_KURALI = 'Önerilen not: yaptı 100, geç yaptı 85, eksik 50, yapmadı / getirmedi / gelmedi 0; izinli ve işaretsiz ödev sayılmaz.';

export function donemOzeti(
  homeworks: Homework[],
  submissions: Map<string, HomeworkSubmission>,
  students: Student[],
  classes: ClassGroup[],
  sinifId: string,
  aralik: { bas: string; bit: string },
  ders?: string
): { satirlar: DonemSatiri[]; odevSayisi: number } {
  const odevler = homeworks.filter((h) => {
    const g = (h.dueDate || '').slice(0, 10);
    return g >= aralik.bas && g <= aralik.bit && (!ders || h.subject === ders);
  });
  const sinifta = students.filter((s) => s.classId === sinifId);
  const m = new Map<string, DonemSatiri>(
    sinifta.map((s) => [s.id, { ogrenci: s, verilen: 0, yapti: 0, gec: 0, eksik: 0, yapmadi: 0, gelmedi: 0, izinli: 0, isaretsiz: 0, oran: null, oneri: null }])
  );
  let odevSayisi = 0;
  for (const hw of odevler) {
    let say = false;
    for (const s of odevOgrencileri(hw, students, classes)) {
      const r = m.get(s.id);
      if (!r || s.classId !== sinifId) continue;
      say = true;
      r.verilen++;
      const sub = submissions.get(teslimAnahtari(hw.id, s.id));
      const d = kayitliSonuc(sub);
      if (d === 'yapti') {
        r.yapti++;
        if (gecTeslimMi(sub)) r.gec++;
      } else if (d === 'eksik') r.eksik++;
      else if (d === 'yapmadi' || d === 'getirmedi') r.yapmadi++;
      else if (d === 'gelmedi') r.gelmedi++;
      else if (d === 'izinli') r.izinli++;
      else r.isaretsiz++;
    }
    if (say) odevSayisi++;
  }
  for (const r of m.values()) {
    const payda = r.yapti + r.eksik + r.yapmadi + r.gelmedi;
    r.oran = payda > 0 ? Math.round((r.yapti / payda) * 100) : null;
    r.oneri = payda > 0 ? Math.round(((r.yapti - r.gec) * 100 + r.gec * 85 + r.eksik * 50) / payda) : null;
  }
  const tr = new Intl.Collator('tr').compare;
  return { satirlar: Array.from(m.values()).sort((a, b) => tr(a.ogrenci.name, b.ogrenci.name)), odevSayisi };
}

/** Excel'in Türkçe ayarıyla açılan CSV (noktalı virgül, UTF-8 BOM) */
export function donemOzetiCsv(satirlar: DonemSatiri[]): string {
  const h = ['Öğrenci', 'No', 'Verilen', 'Yaptı', 'Geç', 'Eksik', 'Yapmadı/Getirmedi', 'Gelmedi', 'İzinli', 'İşaretsiz', 'Yapma oranı %', 'Önerilen not'];
  const q = (v: unknown) => {
    const t = v === null || v === undefined ? '' : String(v);
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const rows = satirlar.map((r) =>
    [r.ogrenci.name, r.ogrenci.studentNumber || '', r.verilen, r.yapti, r.gec, r.eksik, r.yapmadi, r.gelmedi, r.izinli, r.isaretsiz, r.oran ?? '', r.oneri ?? ''].map(q).join(';')
  );
  return '﻿' + [h.join(';'), ...rows].join('\r\n') + '\r\n';
}
