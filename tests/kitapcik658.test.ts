// Aşama 658: A/B kitapçık — tahmini sıra işareti, sıra kontrolü, karnede öğrencinin kendi kitapçık numaraları
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LGS_SCORING, computeResult, markOf, rankAndSummarize, siraDurumu, siraTahmini, tahminiKitapciklar, type ExamQuestions, type ExamSubject } from '../src/lib/deneme/lgs';
import { applyBKeys, inferBMap, siraUygula } from '../src/lib/deneme/anahtarDuzen';
import { kitapSiraKontrolu, siraOnayiGerekir, siraRiskli } from '../src/lib/deneme/bKitapcik';
import { applyMatch } from '../src/lib/deneme/kitapcikEslestir';
import { examKarneData } from '../src/lib/deneme/karneDetay';
import { tekSayfaData } from '../src/lib/deneme/tekSayfaKarne';
import type { DenemeExam, DenemeResult } from '../src/services/denemeService';

// 5. sınıf Fen, 15 soru (denetim raporundaki örnek)
const FEN: ExamSubject = { key: 'fen', name: 'Fen Bilimleri', short: 'FEN', count: 15, coef: 1, session: 'sayisal' };
const SUBS = [FEN];
const A_KEY = 'ABCDACBDABCDABC';
const GERCEK_B = [7, 12, 1, 15, 3, 9, 5, 14, 2, 11, 6, 13, 4, 10, 8]; // A'nın i. sorusu B'de kaçıncı
const B_KEY = (() => {
  const b = new Array<string>(15).fill(' ');
  GERCEK_B.forEach((n, i) => (b[n - 1] = A_KEY[i]));
  return b.join('');
})();

const sorular = (bNos?: number[]): ExamQuestions => ({
  fen: A_KEY.split('').map((answer, i) => ({ no: i + 1, answer, kazanim: `Kazanım ${i + 1}`, konu: `Konu ${i + 1}`, ...(bNos ? { bNo: bNos[i] } : {}) })),
});

/** B öğrencisi: kendi kitapçığında 1-5. soruları yanlış, kalanı doğru */
const B_KAGIT = B_KEY.split('')
  .map((c, j) => (j < 5 ? (c === 'A' ? 'B' : 'A') : c))
  .join('');

function sinav(qs: ExamQuestions): DenemeExam {
  return { id: 'd1', kurumId: null, name: 'Deneme 1', publisher: '', examDate: '2026-12-01', grade: '5', examType: 'deneme', subjects: SUBS, questions: qs, scoring: LGS_SCORING, summary: {}, published: true, createdAt: '' };
}

function sonuc(qs: ExamQuestions, raw: string, kitap: string, id = 's1'): DenemeResult {
  const c = computeResult({ fen: raw }, kitap, SUBS, qs, LGS_SCORING);
  return { id: `d1:${id}`, examId: 'd1', studentId: id, studentName: id, classId: null, className: null, booklet: c.booklet, answers: c.answers, stats: c.stats, totalNet: c.totalNet, score: c.score, matchedBy: 'no' } as DenemeResult;
}

test('harflerden kurulan B sırası tahmini olarak işaretlenir, elle değişince işaret düşer', () => {
  const r = applyBKeys(SUBS, sorular(), { fen: B_KEY });
  assert.equal(r.modes.fen, 'harf');
  const list = r.questions.fen;
  assert.ok(siraTahmini(list, 'B'));
  assert.deepEqual(tahminiKitapciklar(list), ['B']);
  assert.equal(siraDurumu(list, 'B', 15), 'tahmini');
  // tek soruda elle başka numara → artık tahmini değil
  const elle = list.map((q, i) => (i === 0 ? { ...q, bNo: q.bNo === 1 ? 2 : 1 } : q));
  assert.equal(siraTahmini(elle, 'B'), false);
  // kesin numara yazılınca işaret silinir
  const kesin = list.map((q, i) => siraUygula(q, 'B', GERCEK_B[i], false));
  assert.equal(kesin.some((q) => q.tahminNo), false);
  assert.equal(siraDurumu(kesin, 'B', 15), 'karisik');
});

test('A ile aynı ya da ters harfler tahmini sayılmaz', () => {
  const ters = A_KEY.split('').reverse().join('');
  const r = applyBKeys(SUBS, sorular(), { fen: ters });
  assert.equal(r.modes.fen, 'reverse');
  assert.equal(siraDurumu(r.questions.fen, 'B', 15), 'ters');
  assert.equal(siraTahmini(r.questions.fen, 'B'), false);
});

test('kitapçıkla eşleştirme tahmin işaretini kaldırır', () => {
  const list = applyBKeys(SUBS, sorular(), { fen: B_KEY }).questions.fen;
  const yeni = applyMatch(list, { subject: FEN, pairs: GERCEK_B.map((b, i) => ({ aNo: i + 1, bNo: b, sim: 90, status: 'kesin' as const, oldBNo: list[i].bNo || i + 1 })), sure: 15, changed: 0, letterCheck: true } as never);
  assert.equal(yeni.some((q) => q.tahminNo), false);
  assert.deepEqual(yeni.map((q) => q.bNo), GERCEK_B);
});

test('sıra kontrolü: B öğrencisi varken sıra girilmedi / tahmini / kesin', () => {
  const bos = sorular();
  const rows0 = kitapSiraKontrolu([sonuc(bos, B_KAGIT, 'B'), sonuc(bos, A_KEY, 'A', 's2')], SUBS, bos);
  assert.equal(rows0.length, 1);
  assert.equal(rows0[0].durum, 'girilmedi');
  assert.equal(rows0[0].ogrenci, 1);
  assert.ok(siraRiskli(rows0[0]));
  assert.ok(siraOnayiGerekir(rows0));

  const tahmin = applyBKeys(SUBS, sorular(), { fen: B_KEY }).questions;
  const rows1 = kitapSiraKontrolu([sonuc(tahmin, B_KAGIT, 'B')], SUBS, tahmin);
  assert.equal(rows1[0].durum, 'tahmini');

  const kesin = sorular(GERCEK_B);
  const rows2 = kitapSiraKontrolu([sonuc(kesin, B_KAGIT, 'B')], SUBS, kesin);
  assert.equal(rows2[0].durum, 'karisik');
  assert.equal(siraRiskli(rows2[0]), false);
  assert.equal(siraOnayiGerekir(rows2), false); // dosyadan soru soru gelen sıra onay istemez

  // yalnız A kitapçıklı öğrenci: kontrol satırı yok
  assert.equal(kitapSiraKontrolu([sonuc(kesin, A_KEY, 'A')], SUBS, kesin).length, 0);
});

test('denetim örneği: gerçek B sırasıyla net ve kazanımlar doğru, tahmini sırada net doğru', () => {
  const kesin = sorular(GERCEK_B);
  const r = sonuc(kesin, B_KAGIT, 'B');
  assert.equal(r.stats.subjects.fen.d, 10);
  assert.equal(r.stats.subjects.fen.y, 5);
  const yanlisKazanim = kesin.fen.filter((q, i) => markOf(r.answers.fen[i], q) === 'Y').map((q) => q.no);
  assert.deepEqual(yanlisKazanim, [3, 5, 7, 9, 13]); // B'de 1-5. sorular = A'da 3, 9, 5, 13, 7

  const inf = inferBMap(A_KEY, B_KEY);
  const tahmini = sonuc(sorular(inf.bNos), B_KAGIT, 'B');
  assert.equal(tahmini.stats.subjects.fen.net, r.stats.subjects.fen.net);
});

test('karne: B öğrencisi kendi kitapçığının numaralarını kendi sırasıyla görür; kazanım A sorusundan', () => {
  const qs = sorular(GERCEK_B);
  const exam = sinav(qs);
  const rB = sonuc(qs, B_KAGIT, 'B');
  const rA = sonuc(qs, A_KEY, 'A', 's2');
  exam.summary = rankAndSummarize([rB, rA], SUBS, qs);

  const k = examKarneData(exam, rB);
  const cells = k.subjects[0].answers;
  assert.deepEqual(
    cells.map((c) => c.no),
    Array.from({ length: 15 }, (_, i) => i + 1)
  );
  // kendi kitapçığında 1-5 yanlış, 6-15 doğru
  assert.deepEqual(
    cells.map((c) => c.mark).join(''),
    'YYYYYDDDDDDDDDD'
  );
  // B'nin 1. sorusu A'nın 3. sorusu (GERCEK_B[2] = 1): anahtar ve sıra A'dan
  assert.equal(cells[0].aIndex, 2);
  assert.equal(cells[0].key, A_KEY[2]);
  // konu satırındaki numara öğrencinin kitapçığına göre
  const konu3 = k.topics.find((t) => t.konu.startsWith('Kazanım 3 '))!;
  assert.deepEqual(konu3.questions, [1]);
  assert.equal(konu3.y, 1);

  // A öğrencisinde değişiklik yok
  const kA = examKarneData(exam, rA);
  assert.deepEqual(
    kA.subjects[0].answers.map((c) => c.no),
    Array.from({ length: 15 }, (_, i) => i + 1)
  );
  assert.deepEqual(kA.topics.find((t) => t.konu.startsWith('Kazanım 3 '))!.questions, [3]);

  // tek sayfa karne: numara B'ye göre, kazanım doğru A sorusundan
  const t = tekSayfaData(exam, [exam], [rB], { name: 'Öğrenci', className: '5/A' })!;
  const s1 = t.dersler[0].sorular[0];
  assert.equal(s1.no, 1);
  assert.equal(s1.kazanim, 'Kazanım 3');
  assert.equal(s1.mark, 'Y');
});
