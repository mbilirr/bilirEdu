// Aşama 540: doğru/yanlış girilmeyen sorular "boş" sayılmaz (503 soruda 479 boş hatası)
import test from 'node:test';
import assert from 'node:assert/strict';
import { girdiSonucu, kayitSonucu, computeWeeklyAnalytics } from '../src/utils/questionAnalytics';

test('sonuçsuz satır boş sayılmaz', () => {
  assert.deepEqual(girdiSonucu({ questionCount: 30, correctCount: 0, wrongCount: 0 }), { soru: 30, sonuclu: 0, dogru: 0, yanlis: 0, bos: 0, sonucsuz: 30 });
  assert.deepEqual(girdiSonucu({ questionCount: 30, correctCount: 22, wrongCount: 2 }), { soru: 30, sonuclu: 30, dogru: 22, yanlis: 2, bos: 6, sonucsuz: 0 });
});

test('haftalık toplamlar tek kaynaktan', () => {
  const log = (date: string, entries: any[]) => ({ id: date, studentId: 's', studentName: 'A', classId: 'c', className: 'C', date, entries, totalQuestions: entries.reduce((a, e) => a + e.questionCount, 0), totalEmpty: 999, createdAt: '' });
  const logs = [log('2026-12-01', [{ subject: 'Matematik', questionCount: 100 }]), log('2026-12-02', [{ subject: 'Fizik', questionCount: 24, correctCount: 22, wrongCount: 2 }])];
  assert.equal(kayitSonucu(logs[0]).sonucsuz, 100);
  const a = computeWeeklyAnalytics(logs as any, 's', 'A', 'C', new Date(2026, 11, 2), 1);
  assert.equal(a.totalQuestions, 124);
  assert.equal(a.totalScored, 24);
  assert.equal(a.totalEmpty, 0);
  assert.equal(a.totalCorrect, 22);
});
