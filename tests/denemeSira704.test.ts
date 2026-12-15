// Aşama 704: "Öğrenciye sıra göster" kapalıyken karne sıra yerine sınıf ortalamasına göre fark ve kurum içi yüzdelik gösterir
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LGS_SCORING, computeResult, rankAndSummarize, subjectsForGrade, type ExamQuestions } from '../src/lib/deneme/lgs';
import { examKarneData, siraGizle, siraSatirlari, sinifFarki } from '../src/lib/deneme/karneDetay';
import { averageKarneData } from '../src/lib/deneme/karneOrtalama';
import { examKarneBlocks, gelisimPanoData } from '../src/lib/deneme/karneModel';
import type { DenemeExam, DenemeResult } from '../src/services/denemeService';

const SUBS = subjectsForGrade('8');
const H = ['A', 'B', 'C', 'D'];

function deneme(id: string, tarih: string, seed: number): { exam: DenemeExam; results: DenemeResult[] } {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const qs: ExamQuestions = {};
  for (const s of SUBS) qs[s.key] = Array.from({ length: s.count }, (_, i) => ({ no: i + 1, answer: H[Math.floor(rnd() * 4)] }));
  const results: DenemeResult[] = Array.from({ length: 12 }, (_, i) => {
    const raw: Record<string, string> = {};
    for (const s of SUBS) raw[s.key] = qs[s.key].map((q) => (rnd() < 0.3 + i * 0.05 ? q.answer : H[Math.floor(rnd() * 4)])).join('');
    const c = computeResult(raw, 'A', SUBS, qs, LGS_SCORING);
    return { id: `${id}r${i}`, examId: id, studentId: `s${i}`, studentName: `Öğrenci ${i}`, classId: i % 2 ? 'c1' : 'c2', className: i % 2 ? '8-A' : '8-B', booklet: 'A', answers: c.answers, stats: c.stats, totalNet: c.totalNet, score: c.score, matchedBy: 'numara', optik: {} };
  });
  const summary = rankAndSummarize(results, SUBS, qs);
  const exam: DenemeExam = { id, kurumId: 'k', name: `Deneme ${id}`, publisher: 'Y', examDate: tarih, grade: '8', examType: 'LGS', subjects: SUBS, questions: qs, scoring: LGS_SCORING, summary, published: true, createdAt: tarih };
  return { exam, results };
}

const a = deneme('e1', '2026-11-01', 3);
const b = deneme('e2', '2026-11-15', 9);
const ogr = (d: { results: DenemeResult[] }) => d.results.find((r) => r.studentId === 's5')!;

test('sıra açıkken karne aynen sınıf ve kurum sırasını gösterir', () => {
  const k = examKarneData(a.exam, ogr(a));
  const satir = siraSatirlari(k, false, false, '-');
  assert.deepEqual(satir.map((s) => s[0]), ['Sınıf sırası', 'Kurum sırası', 'Kurum içi yüzdelik']);
  assert.equal(satir[0][1], `${k.rank!.cls} / ${k.rank!.clsCount}`);
});

test('sıra gizliyken sıra yazılmaz; sınıf ortalamasına göre fark ve yüzdelik yazılır', () => {
  const [r] = siraGizle([ogr(a)]);
  assert.equal(ogr(a).stats.rank!.gizli, undefined, 'asıl sonuç değişmez');
  const k = examKarneData(a.exam, r);
  const satir = siraSatirlari(k, false, false, '-');
  assert.deepEqual(satir.map((s) => s[0]), ['Sınıf ortalamasına göre', 'Kurum içi yüzdelik']);
  assert.equal(satir[0][1], sinifFarki(k.score, k.clsAvgScore, false, '-'));
  assert.match(satir[0][1], /^[+-]\d+,\d\d puan$|^0$/);
  // PDF: başlık bandında sıra yok
  const json = JSON.stringify(examKarneBlocks(k, 'Öğrenci 5', '8-A'));
  assert.ok(!/Sınıf sırası|Kurum sırası/.test(json));
  assert.ok(json.includes('Sınıf ortalamasına göre'));
});

test('ortalama karne ve gelişim panosu da gizliliği taşır', () => {
  const exams = [a.exam, b.exam];
  const gizli = siraGizle([ogr(a), ogr(b)]);
  const ort = averageKarneData(exams, gizli, 'Seçilen', '')!;
  assert.equal(ort.rank?.gizli, true);
  assert.deepEqual(siraSatirlari(ort, true, false, '-').map((s) => s[0]), ['Sınıf ortalamasına göre (ort.)', 'Kurum içi yüzdelik']);
  const g = gelisimPanoData(exams, new Map(gizli.map((r) => [r.examId, r])), SUBS, null, null);
  assert.equal(g.siraGizli, true);
  for (const d of g.denemeler) {
    assert.ok(!d.sinifSira.includes('/'), d.sinifSira);
    assert.match(d.kurumSira, /^%\d+$/);
  }
  const acik = gelisimPanoData(exams, new Map([ogr(a), ogr(b)].map((r) => [r.examId, r])), SUBS, null, null);
  assert.equal(acik.siraGizli, false);
  assert.match(acik.denemeler[0].sinifSira, /^\d+\/\d+$/);
});

test('yarım puanda sınıfla kıyas yapılmaz', () => {
  assert.equal(sinifFarki(300, 280, true, '-'), '-');
  assert.equal(sinifFarki(null, 280, false, '-'), '-');
  assert.equal(sinifFarki(280, 280, false, '-'), '0');
  assert.equal(sinifFarki(300.5, 280, false, '-', ''), '+20,50');
});
