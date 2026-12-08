import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LGS_SCORING, LGS_SUBJECTS as S, computeResult, ortalamaPuani, rankAndSummarize, type ExamQuestions } from '../src/lib/deneme/lgs';
import { itemAnalysis, kazanimTracking, selectedAverages } from '../src/lib/deneme/kazanimKarne';
import { classCombined, kazanimClassHeat } from '../src/lib/deneme/sinifKarne';
import { averageKarneData } from '../src/lib/deneme/karneOrtalama';
import { examKarneData } from '../src/lib/deneme/karneDetay';
import { gelisimPanoData } from '../src/lib/deneme/karneModel';
import { bransGelisim } from '../src/lib/deneme/bransKarne';
import type { DenemeExam, DenemeResult } from '../src/services/denemeService';

// Aşama 627: bir oturuma girmeyen öğrencinin o oturumdaki dersleri hiçbir karnede 0 net / "hepsi boş" sayılmaz,
// yarım puanı ortalamaya ve değişime girmez (kural 289 karnelere de uygulanır).
const qs: ExamQuestions = {};
for (const s of S) qs[s.key] = Array.from({ length: s.count }, (_, i) => ({ no: i + 1, answer: 'A', bNo: i + 1, konu: `K${i % 3}`, kazanim: `kz${i % 3}`, kazanimCode: `${s.short[0]}.8.1.${(i % 3) + 1}` }));
const cevap = (p: number) => Object.fromEntries(S.map((s) => [s.key, Array.from({ length: s.count }, (_, i) => (i / s.count < p ? 'A' : 'B')).join('')]));
const sonuc = (examId: string, id: string, raw: Record<string, string>): DenemeResult => {
  const c = computeResult(raw, 'A', S, qs, LGS_SCORING);
  return { id: examId + id, examId, studentId: id, studentName: id, classId: 'c1', className: '8/A', booklet: 'A', answers: c.answers, stats: c.stats, totalNet: c.totalNet, score: c.score, matchedBy: 'x', optik: {} } as unknown as DenemeResult;
};
const exams: DenemeExam[] = [];
const all: DenemeResult[] = [];
['e1', 'e2'].forEach((id, i) => {
  const eksik = cevap(0.8);
  if (id === 'e2') {
    eksik.mat = '';
    eksik.fen = '';
  }
  const rs = [sonuc(id, 's1', cevap(0.8)), sonuc(id, 's2', cevap(0.6)), sonuc(id, 's3', eksik)];
  const summary = rankAndSummarize(rs as never, S, qs);
  exams.push({ id, name: id, publisher: '', examDate: `2026-10-0${i + 1}`, createdAt: `2026-10-0${i + 1}`, grade: '8', subjects: S, questions: qs, scoring: LGS_SCORING, summary, published: true } as unknown as DenemeExam);
  all.push(...rs);
});
const s3 = all.filter((r) => r.studentId === 's3');
const MAT_NET = 16 - 4 / 3; // girdiği tek denemedeki matematik neti

test('623: yarım puan ortalamaya girmez', () => {
  assert.equal(ortalamaPuani(s3[1]), null);
  assert.equal(typeof ortalamaPuani(s3[0]), 'number');
});

test('623: seçili denemeler ortalaması girilmeyen dersi 0 saymaz', () => {
  const a = selectedAverages(exams, s3, S)!;
  const mat = a.rows.find((r) => r.subject.key === 'mat')!;
  assert.equal(mat.n, 1);
  assert.ok(Math.abs(mat.net - MAT_NET) < 0.01);
  assert.equal(a.score, s3[0].score !== null ? Math.round(s3[0].score * 100) / 100 : null);
});

test('623: kazanım takibinde girilmeyen oturum "boş" değil', () => {
  const mat = kazanimTracking(exams, s3, S).find((k) => k.subject.key === 'mat')!;
  for (const r of mat.rows.filter((x) => x.total)) {
    assert.equal(r.b, 0);
    assert.equal(r.examCount, 1);
    assert.notEqual(r.status, 'eksik');
  }
});

test('623: tek deneme karnesinde girilmeyen ders yok, ortalama karnede 0 yok', () => {
  assert.ok(!examKarneData(exams[1], s3[1]).subjects.some((x) => x.subject.key === 'mat'));
  const ak = averageKarneData(exams, s3, 'x', 'y')!;
  const mat = ak.subjects.find((x) => x.subject.key === 'mat')!;
  assert.ok(Math.abs(mat.net - MAT_NET) < 0.01);
  assert.equal(ak.score, s3[0].score !== null ? Math.round(s3[0].score * 100) / 100 : null);
});

test('623: gelişim panosu çizgide boşluk, tabloda "girmedi"', () => {
  const g = gelisimPanoData(exams, new Map(s3.map((r) => [r.examId, r])), S, null, null);
  assert.equal(g.denemeler[1].tam, false);
  assert.equal(g.denemeler[1].netler[S.findIndex((s) => s.key === 'mat')], 'girmedi');
  assert.equal(g.dersler.find((d) => d.kisa === 'MAT')!.netler[1], null);
});

test('623: sınıf birleştirilmiş karnesi deneme özetiyle aynı ortalama, yarım puan "düşen" değil', () => {
  const cc = classCombined(exams, all, S)!;
  cc.perExam.forEach((p) => assert.equal(p.avgScore, p.exam.summary.classes.c1.avgScore));
  const s = cc.students.find((x) => x.studentId === 's3')!;
  assert.equal(s.scores[1], null);
  assert.ok(!cc.fallers.some((x) => x.studentId === 's3'));
});

test('623: ısı haritası, branş karnesi ve soru analizi girmeyeni saymaz', () => {
  const h = kazanimClassHeat(exams, all, S);
  const satir = h.subjects.find((x) => x.subject.key === 'mat')!.rows[0];
  assert.equal(satir.kurum.b, 0);
  const b = bransGelisim(exams, all, { key: 'mat', name: 'Matematik', short: 'MAT' }, '8/A')!;
  assert.equal(b.rows.find((r) => r.studentId === 's3')!.nets[1], null);
  const e2 = all.filter((r) => r.examId === 'e2');
  const ia = itemAnalysis(exams[1], e2, e2).find((x) => x.subject.key === 'mat')!;
  assert.equal(ia.items[0].n, 2);
});
