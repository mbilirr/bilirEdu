// Aşama 637: genel hedefin 0 yazdığı gün plan/ders hedeflerini sıfırlamaz (Günlük Soru Çözüm tablosu)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTargetDays, gunHedefi } from '../src/utils/targetDays';

const sid = 's1';
const genel: any = { id: 'g', targetType: 'student', studentId: sid, weekStartDate: '2026-11-30', weekEndDate: '2026-12-06', targetDays: 7, targetQuestions: 300,
  dailyTargets: { '2026-11-30': 100, '2026-12-01': 100, '2026-12-02': 100, '2026-12-03': 0, '2026-12-04': 0, '2026-12-05': 0, '2026-12-06': 0 } };
const plan = (ders: string, dt: Record<string, number>): any => ({ id: ders, targetType: 'student', studentId: sid, subject: ders, weekStartDate: '2026-12-04', weekEndDate: '2026-12-10', targetDays: 7,
  dailyTargets: dt, fromPlan: true, notes: 'Haftalık plandan aktarılan soru hedefi.', targetQuestions: Object.values(dt).reduce((a, n) => a + n, 0) });
const logs: any[] = [{ id: 'l', studentId: sid, date: '2026-12-04', totalQuestions: 131, entries: [{ subject: 'Türkçe', questionCount: 96 }, { subject: 'T.C. İnkılap Tarihi', questionCount: 35 }], createdAt: '' }];
const hedefler = [genel, plan('Türkçe', { '2026-12-04': 60, '2026-12-07': 20 }), plan('T.C. İnkılap Tarihi', { '2026-12-04': 35 })];
const rows = hedefler.map((t) => ({ t, res: computeTargetDays(t, sid, logs, '2026-12-09') }));

test('genel hedef 0 olan gün plan hedefleri geçerli', () => {
  const g = gunHedefi('2026-12-04', rows);
  assert.equal(g.goal, 95);
  assert.equal(g.sayilan, 95);
  assert.equal(g.tamam, true);
  assert.equal(g.generalRow, null);
});

test('genel hedef sayı yazdığı günde yine geçerli', () => {
  const g = gunHedefi('2026-12-01', rows);
  assert.equal(g.goal, 100);
  assert.ok(g.generalRow);
});

test('hiçbir hedef yoksa gün hedefsiz', () => {
  assert.equal(gunHedefi('2026-12-05', rows).goal, 0);
});
