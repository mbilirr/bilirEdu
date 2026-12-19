// Aşama 784: puan yöntemi — 2025/2026 LGS katsayıları, 5-6-7'de aynı yılın katsayıları soru sayısına göre,
// Okulistik puanı (Okulistik sıralama Excel'lerinden; satırlar isimsiz: yalnız ders netleri ve Okulistik puanı)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LGS_SUBJECTS, LGS_VARSAYILAN_YIL, LGS_YIL_KATSAYILARI, examScoring, karnePuanNotu, lgsScoring, netPuani, okulistikMi, okulistikScoring,
  puanNotu, puanYontemiOf, puanYontemiSecenekleri, scoreOf, scoringForYontem, subjectsForGrade, yilScoring, type ExamSubject, type SubjectStat,
} from '../src/lib/deneme/lgs';

const K = ['tr', 'sos', 'din', 'ing', 'mat', 'fen'];
const st = (nets: number[]): Record<string, SubjectStat> => Object.fromEntries(K.map((k, i) => [k, { d: nets[i], y: 0, b: 0, net: nets[i] }]));
const tam = (subs: ExamSubject[]) => Object.fromEntries(subs.map((s) => [s.key, { d: s.count, y: 0, b: 0, net: s.count }]));
const sifir = (subs: ExamSubject[]) => Object.fromEntries(subs.map((s) => [s.key, { d: 0, y: 0, b: s.count, net: 0 }]));

// Değerlendirme Sınavı 1 (Okulistik, 2026-2027): [ders netleri tr sos din ing mat fen], Okulistik puanı
const OKULISTIK: Record<string, Array<[number[], number]>> = {
  '5': [[[0, 0, 0, 0, -2, 0.666667], 131.9888], [[9.666667, 5.333333, 4, 0, 9.666667, 5.666667], 329.4366], [[13.666667, 8.666667, 10, 10, 12.333333, 13.666667], 461.4634]],
  '6': [[[-0.666667, -3.333333, -1.666667, -0.666667, -1, -2.666667], 102.9408], [[8.333333, 10, 10, 5, 1.333333, 9.666667], 317.3054], [[15, 10, 8.666667, 10, 12.333333, 15], 477.936]],
  '7': [[[-2.666667, 3.333333, -1, -0.666667, -4, 5.666667], 135.029], [[6.666667, 5, 3.666667, 8.666667, 10.666667, 18.666667], 350.9223], [[20, 10, 10, 10, 17.333333, 20], 485.1393]],
  '8': [[[-1.333333, 7.333333, 5.333333, 2.666667, 0, -3.666667], 150.3989], [[10.333333, 10, 9, 7.666667, 0.666667, 14.333333], 316.3272], [[18.666667, 10, 10, 10, 20, 20], 493.3287]],
};

test('Okulistik puanı: dört sınıfta Okulistik karnesiyle aynı (eksi netli öğrenci de)', () => {
  for (const [g, satirlar] of Object.entries(OKULISTIK)) {
    const subs = subjectsForGrade(g);
    const sc = okulistikScoring(g, subs);
    for (const [nets, puan] of satirlar) assert.ok(Math.abs(scoreOf(st(nets), subs, sc).score - puan) < 0.01, `${g}. sınıf ${puan} ≠ ${scoreOf(st(nets), subs, sc).score}`);
    assert.equal(scoreOf(tam(subs), subs, sc).score, 500);
  }
});

test('2025 ve 2026: tam net 500, 0 net taban; eksi net tabanın altına iner ama 100 altına inmez', () => {
  for (const y of [2025, 2026]) {
    const sc = lgsScoring(y);
    assert.equal(scoreOf(tam(LGS_SUBJECTS), LGS_SUBJECTS, sc).score, 500);
    assert.equal(scoreOf(sifir(LGS_SUBJECTS), LGS_SUBJECTS, sc).score, LGS_YIL_KATSAYILARI[y].taban);
    assert.ok(scoreOf(st([-2, 0, 0, 0, -3, 0]), LGS_SUBJECTS, sc).score < LGS_YIL_KATSAYILARI[y].taban);
    assert.equal(scoreOf(st([-20, -10, -10, -10, -20, -20]), LGS_SUBJECTS, sc).score, 100);
  }
  assert.equal(LGS_VARSAYILAN_YIL, 2026);
  // 2026'da 1 Matematik neti 2024'ten daha çok puan eder (4,99 / 4,63)
  assert.ok(netPuani({ key: 'mat', coef: 4 }, lgsScoring(2026)) > netPuani({ key: 'mat', coef: 4 }, lgsScoring(2024)) + 0.3);
});

test('2024 ve öncesi kayıtlar eski kuralla aynı (taban altına inmez)', () => {
  const sc = lgsScoring(2024);
  assert.equal(sc.altSinir, undefined);
  assert.equal(scoreOf(st([-2, 0, 0, 0, -3, 0]), LGS_SUBJECTS, sc).score, 196.62);
});

test('5-6-7: yıl katsayıları soru sayısına göre; tam net 500, 0 net 8. sınıfla aynı', () => {
  for (const g of ['5', '6', '7']) {
    const subs = subjectsForGrade(g);
    const sc = scoringForYontem('2026', g, subs);
    assert.equal(scoreOf(tam(subs), subs, sc).score, 500);
    assert.equal(scoreOf(sifir(subs), subs, sc).score, 187.4);
    const tr = subs.find((s) => s.key === 'tr')!;
    assert.ok(Math.abs(netPuani(tr, sc) - netPuani(tr, lgsScoring(2026)) * (20 / tr.count)) < 1e-3);
    assert.ok(Math.abs(netPuani({ key: 'din', coef: 1 }, sc) - netPuani({ key: 'din', coef: 1 }, lgsScoring(2026))) < 1e-3);
  }
  // 8. sınıfta LGS dersleriyle lgsScoring ile birebir
  assert.deepEqual(scoringForYontem('2026', '8', LGS_SUBJECTS), lgsScoring(2026));
  // yanlış etkisi korunur
  assert.equal(yilScoring(2026, subjectsForGrade('5'), 4).wrongPerCorrect, 4);
});

test('yöntem seçimi kaydedilip geri okunur; eski yöntem ve Okulistik seçenekleri var', () => {
  const subs = subjectsForGrade('6');
  for (const v of ['2026', '2025', 'okulistik', '0']) {
    const sc = scoringForYontem(v, '6', subs);
    assert.equal(puanYontemiOf(examScoring({ scoring: JSON.parse(JSON.stringify(sc)) })), v);
  }
  // yeni denemede yalnız 2026, 2025 ve Okulistik; kayıtlı eski yöntem "(eski)" olarak görünür
  assert.deepEqual(puanYontemiSecenekleri().map((o) => o.v), ['2026', '2025', 'okulistik']);
  assert.deepEqual(puanYontemiSecenekleri('2024').map((o) => o.label), ['2026 LGS ders katsayıları', '2025 LGS ders katsayıları', 'Okulistik puanı', '2024 LGS ders katsayıları (eski)']);
  assert.equal(puanYontemiSecenekleri('0').at(-1)!.label, 'Eski yöntem (tek katsayı)');
  assert.ok(okulistikMi('OKULİSTİK Yayınları') || okulistikMi('Okulistik'));
  assert.ok(okulistikMi('', ['hazir:okulistik168']));
  assert.ok(!okulistikMi('Doğru Tahmin', ['hazir:bes280']));
});

test('karne ve öğretmen açıklamaları: Okulistik ve ara sınıf; veli/öğrenci karnesinde tahmin yok', () => {
  const ok = { grade: '7', scoring: okulistikScoring('7', subjectsForGrade('7')) };
  assert.match(puanNotu(ok), /Okulistik/);
  assert.match(karnePuanNotu(ok), /Okulistik puan yöntemiyle/);
  assert.doesNotMatch(karnePuanNotu(ok), /tahmin|yaklaşık/i);
  assert.match(puanNotu({ grade: '5', scoring: scoringForYontem('2026', '5', subjectsForGrade('5')) }), /2026 LGS ders katsayıları soru sayısına göre/);
});

test('toplu yeniden puanlama: Okulistik denemesi Okulistik puanına, diğeri 2026\'ya; netler aynı kalır', async () => {
  const { yenidenPuanla, hedefYontem, OTOMATIK } = await import('../src/lib/deneme/yenidenPuanla');
  const { computeResult, lgsScoring: ls } = await import('../src/lib/deneme/lgs');
  const subs = subjectsForGrade('8');
  const qs = Object.fromEntries(subs.map((s) => [s.key, Array.from({ length: s.count }, (_, i) => ({ no: i + 1, answer: 'A' }))]));
  const eski = ls(2024);
  const cevap = (d: number) => Object.fromEntries(subs.map((s) => [s.key, 'A'.repeat(Math.min(d, s.count)) + 'B'.repeat(Math.max(0, s.count - d))]));
  const results = [12, 6].map((d, i) => {
    const r = computeResult(cevap(d), 'A', subs, qs as any, eski);
    return { id: `e1:s${i}`, examId: 'e1', studentId: `s${i}`, studentName: '', classId: null, className: null, booklet: 'A', answers: r.answers, stats: r.stats, totalNet: r.totalNet, score: r.score, matchedBy: '', optik: {} } as any;
  });
  const exam: any = { id: 'e1', kurumId: 'k', name: 'D', publisher: 'Okulistik', examDate: '2026-12-01', grade: '8', examType: 'LGS', subjects: subs, questions: qs, scoring: eski, summary: {}, published: false, createdAt: '' };
  assert.equal(hedefYontem(exam, OTOMATIK), 'okulistik');
  assert.equal(hedefYontem({ publisher: 'Doğru Tahmin' }, OTOMATIK), '2026');
  const s = yenidenPuanla(exam, results, OTOMATIK);
  assert.equal(s.eskiYontem, '2024');
  assert.equal(s.yeniYontem, 'okulistik');
  assert.ok(s.degisir);
  assert.equal(s.exam.scoring.yontem, 'okulistik');
  assert.deepEqual(s.results.map((r: any) => r.totalNet), results.map((r: any) => r.totalNet));
  assert.ok(s.yeniOrt !== s.eskiOrt);
  // ikinci kez aynı yöntem: değişiklik yok
  assert.equal(yenidenPuanla(s.exam, s.results, OTOMATIK).degisir, false);
});
