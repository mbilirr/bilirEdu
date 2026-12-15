// Aşama 706: "Kontrol ettim" — anahtar ve kitapçık uyarısı o denemede kapanır; anahtar / kitapçık değişirse yeniden çıkar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subjectsForGrade, type ExamQuestions } from '../src/lib/deneme/lgs';
import { anahtarOnayla, kitapcikOnayla, onaysizAnahtar, onaysizKitapcik, type AnahtarSuphesi, type KitapcikSuphesi } from '../src/lib/deneme/olcmeKontrol';
import type { DenemeResult } from '../src/services/denemeService';

const [mat] = subjectsForGrade('8').filter((s) => s.key === 'mat');
const qs: ExamQuestions = { mat: [{ no: 1, answer: 'A' }, { no: 2, answer: 'B' }, { no: 3, answer: 'C' }] };
const suphe = (no: number, answer: string): AnahtarSuphesi => ({ subject: mat, no, answer, rate: 10, topWrong: { option: 'D', pct: 50 }, disc: -0.1, neden: 'x' });

test('anahtar onaylanınca uyarı kalkar, yalnız işaretlenen sorular', () => {
  const s = [suphe(1, 'A'), suphe(3, 'C')];
  const yeni = anahtarOnayla(qs, [s[0]]);
  assert.equal(qs.mat[0].anahtarOnay, undefined, 'eski nesne değişmez');
  assert.deepEqual(onaysizAnahtar(s, yeni).map((a) => a.no), [3]);
  assert.deepEqual(onaysizAnahtar(s, anahtarOnayla(qs, s)), []);
});

test('anahtar sonradan değiştirilirse uyarı yeniden çıkar', () => {
  const onayli = anahtarOnayla(qs, [suphe(1, 'A')]);
  const degisti: ExamQuestions = { mat: onayli.mat.map((q) => (q.no === 1 ? { ...q, answer: 'D' } : q)) };
  assert.deepEqual(onaysizAnahtar([suphe(1, 'D')], degisti).map((a) => a.no), [1]);
});

test('kitapçık onayı öğrenci ve oturuma bağlı; kitapçık değişirse yeniden çıkar', () => {
  const r = { id: 'r1', studentName: 'Ö', optik: { number: '1' } } as unknown as DenemeResult;
  const k: KitapcikSuphesi = { result: r, oturum: 'sayisal', ad: 'Sayısal', mevcut: 'B', oneri: 'A', dMevcut: 3, dOneri: 14, soru: 40 };
  const [onayli] = kitapcikOnayla([k]);
  assert.deepEqual(onayli.optik.kitapOnay, ['sayisal:B']);
  assert.equal(onayli.optik.number, '1', 'optik verisi korunur');
  assert.deepEqual(onaysizKitapcik([{ ...k, result: onayli }]), []);
  assert.equal(onaysizKitapcik([{ ...k, result: onayli, mevcut: 'A', oneri: 'B' }]).length, 1);
});
