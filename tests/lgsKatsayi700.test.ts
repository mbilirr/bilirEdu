// Aşama 700: 8. sınıf LGS puanı yıl ve ders katsayılarıyla; eski denemeler eski yöntemle aynı kalır
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LGS_SCORING, LGS_SUBJECTS, LGS_YIL_KATSAYILARI, computeResult, examScoring, lgsScoring, netPuani, puanNotu, scoreOf, type SubjectStat } from '../src/lib/deneme/lgs';

const stats = (f: (key: string, count: number) => number): Record<string, SubjectStat> =>
  Object.fromEntries(LGS_SUBJECTS.map((s) => { const d = f(s.key, s.count); return [s.key, { d, y: 0, b: s.count - d, net: d }]; }));

test('tam net 500, sıfır net taban puanı (her yıl)', () => {
  for (const y of Object.keys(LGS_YIL_KATSAYILARI).map(Number)) {
    const sc = lgsScoring(y);
    assert.equal(scoreOf(stats((_k, c) => c), LGS_SUBJECTS, sc).score, 500);
    assert.equal(scoreOf(stats(() => 0), LGS_SUBJECTS, sc).score, Math.round(LGS_YIL_KATSAYILARI[y].taban * 1000) / 1000);
  }
});

test('2024: 1 net Matematik Fen\'den, İnkılap eski yöntemden daha çok puan eder', () => {
  const sc = lgsScoring(2024);
  const mat = netPuani({ key: 'mat', coef: 4 }, sc);
  const fen = netPuani({ key: 'fen', coef: 4 }, sc);
  const ink = netPuani({ key: 'sos', coef: 1 }, sc);
  assert.ok(mat > fen);
  assert.ok(ink > 1.6 && ink < 1.8, String(ink));
  assert.ok(Math.abs(netPuani({ key: 'sos', coef: 1 }, LGS_SCORING) - 1.1305) < 0.001);
  // 10 İnkılap neti: eski ≈ 11,3 puan, 2024 ≈ 17,3 puan
  const s10 = scoreOf(stats((k) => (k === 'sos' ? 10 : 0)), LGS_SUBJECTS, sc).score - sc.base;
  assert.ok(s10 > 17 && s10 < 17.5, String(s10));
});

test('yanlışlar ders katsayısıyla düşer; eksi toplam taban puanın altına inmez', () => {
  const sc = lgsScoring(2024);
  const r = computeResult({ tr: 'B'.repeat(20), sos: ' '.repeat(10), din: ' '.repeat(10), ing: ' '.repeat(10), mat: ' '.repeat(20), fen: ' '.repeat(20) }, 'A', LGS_SUBJECTS,
    Object.fromEntries(LGS_SUBJECTS.map((s) => [s.key, Array.from({ length: s.count }, (_, i) => ({ no: i + 1, answer: 'A' }))])), sc);
  assert.equal(r.score, 196.62);
});

test('eski yöntem (yıl yok) puanları değişmez; kayıtlı katsayılar okunurken korunur', () => {
  const st = stats((k, c) => (k === 'mat' ? 15 : Math.floor(c / 2)));
  const eski = scoreOf(st, LGS_SUBJECTS, LGS_SCORING).score;
  assert.equal(eski, Math.round(Math.min(500, LGS_SCORING.base + (4 * 10 + 1 * 5 * 3 + 4 * 15 + 4 * 10) * LGS_SCORING.perWeighted) * 1000) / 1000);
  const sc = lgsScoring(2024);
  const geri = examScoring({ scoring: JSON.parse(JSON.stringify(sc)) });
  assert.deepEqual(geri, sc);
  assert.match(puanNotu({ grade: '8', scoring: sc }), /2024 LGS ders katsayılarıyla/);
});
