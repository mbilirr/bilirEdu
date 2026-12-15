// Aşama 705 (Sistem Hızı): Ödev Kontrol şerit özetleri sıralamadan hesaplanır. Eski yolla (odevOgrencileri +
// sinifOzetleri, odevSinifIdleri) BİREBİR aynı sonuç: aynı sınıflar, aynı sıra, aynı ad, aynı sayılar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  odevDizini,
  odevOgrencileri,
  odevSinifIdleri,
  odevSinifIdleriHizli,
  odevSinifOzetleriHizli,
  sinifOzetleri,
  teslimAnahtari,
  teslimDizini,
} from '../src/lib/odevDurum';
import type { ClassGroup, Homework, HomeworkSubmission, Student } from '../src/types';

let tohum = 699;
const r = () => (tohum = (tohum * 1103515245 + 12345) % 2147483648) / 2147483648;
const sec = <T,>(a: T[]): T => a[Math.floor(r() * a.length)];
const ADLAR = ['Çağla', 'Cem', 'İlker', 'Ilgın', 'Şule', 'Selin', 'Ömer', 'Oya', 'Ümit', 'Ulaş', 'Ali', 'ali', 'Ayşe', 'Ayse', ''];

function veri(n: number) {
  const classes: ClassGroup[] = Array.from({ length: 12 }, (_, i) => ({ id: 'c' + i, name: sec(['8-A', '8-B', '7-Ç', '7-C', '6-İ', '6-I', '5-Ş']) }) as ClassGroup);
  classes.push({ id: 'c1', name: 'kopya kimlik' } as ClassGroup); // aynı kimlik iki kez
  const sinifKimlik = [...classes.map((c) => c.id), 'silinmis1', 'silinmis2', '', 'class-default'];
  const students: Student[] = Array.from({ length: n }, (_, i) => ({
    id: 's' + (r() < 0.03 ? Math.floor(r() * n) : i), // ara sıra yinelenen kimlik
    name: sec(ADLAR) + (r() < 0.5 ? ' ' + sec(ADLAR) : ''),
    classId: sec(sinifKimlik),
    className: sec(['', 'Eski 8-A', 'Eski Sınıf']),
  }) as Student);
  const homeworks: Homework[] = Array.from({ length: 60 }, (_, i) => {
    const t = r();
    const hw: any = { id: 'h' + i, title: 'Ödev ' + i };
    if (t < 0.25) hw.assignedTo = Array.from({ length: 1 + Math.floor(r() * 40) }, () => 's' + Math.floor(r() * (n + 5)));
    else if (t < 0.55) hw.targetClassIds = Array.from({ length: 1 + Math.floor(r() * 4) }, () => sec(sinifKimlik));
    else if (t < 0.8) hw.classId = sec(sinifKimlik);
    return hw as Homework;
  });
  const harita = new Map<string, HomeworkSubmission>();
  for (const hw of homeworks)
    for (const s of students)
      if (r() < 0.2)
        harita.set(teslimAnahtari(hw.id, s.id), { homeworkId: hw.id, studentId: s.id, status: sec(['on_time', 'late', 'pending']), checkStatus: r() < 0.5 ? sec(['yapti', 'eksik', '']) : undefined } as any);
  return { classes, students, homeworks, harita };
}

for (const n of [0, 1, 7, 150, 900]) {
  test(`705: şerit özetleri eskisiyle birebir aynı (${n} öğrenci)`, () => {
    for (let tekrar = 0; tekrar < 3; tekrar++) {
      const { classes, students, homeworks, harita } = veri(n);
      const d = odevDizini(students, classes);
      const tDizin = teslimDizini(harita.values());
      for (const hw of homeworks) {
        assert.deepEqual(odevSinifIdleriHizli(hw, d), odevSinifIdleri(hw, students), 'sınıf kimlikleri ' + hw.id);
        const eski = sinifOzetleri(hw, odevOgrencileri(hw, students, classes), harita, classes);
        assert.deepEqual(odevSinifOzetleriHizli(hw, d, harita), eski, 'özet ' + hw.id);
        assert.deepEqual(odevSinifOzetleriHizli(hw, d, harita, tDizin), eski, 'özet (teslim dizini) ' + hw.id);
      }
    }
  });
}
