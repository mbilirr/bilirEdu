// Aşama 466: kayıtlı sonucun kitapçığını sonradan düzeltme + cevap çizelgesi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LGS_SCORING, LGS_SUBJECTS, computeResult, kitapNo, kitapcikEtiketi, kitapcikOf, rankAndSummarize, recomputeFromAnswers, type ExamQuestions } from '../src/lib/deneme/lgs';
import { planBRemap } from '../src/lib/deneme/bYenidenDuzen';
import { kitapcikDegistir, kitapcikSecenekleri, cevapCizelgesi, KitapcikHatasi } from '../src/lib/deneme/kitapcikDegistir';
import type { DenemeResult } from '../src/services/denemeService';

const SUBS = LGS_SUBJECTS;
const HARF = 'ABCD';

// Her ders: A anahtarı rastgele değil, belirli; B numarası ters sıra (n+1-i), C numarası bir kaydırmalı
function anahtar(cIle = false): ExamQuestions {
  const qs: ExamQuestions = {};
  for (const s of SUBS) {
    qs[s.key] = Array.from({ length: s.count }, (_, i) => ({
      no: i + 1,
      answer: HARF[(i * 7 + s.key.length) % 4],
      bNo: s.count - i,
      ...(cIle ? { cNo: ((i + 1) % s.count) + 1 } : {}),
    }));
  }
  return qs;
}

/** Öğrencinin kâğıdı: gerçek kitapçığında hepsi doğru, son iki soru boş */
function kagit(qs: ExamQuestions, kitap: string): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const s of SUBS) {
    const arr = new Array<string>(s.count).fill(' ');
    qs[s.key].forEach((q, i) => {
      if (i < s.count - 2) arr[kitapNo(q, kitap) - 1] = q.answer;
    });
    raw[s.key] = arr.join('');
  }
  return raw;
}

function sonuc(qs: ExamQuestions, raw: Record<string, string>, isaretlenen: string, kagSakla: boolean): DenemeResult {
  const c = computeResult(raw, isaretlenen, SUBS, qs, LGS_SCORING);
  return {
    id: 'r1',
    examId: 'e1',
    studentId: 's1',
    studentName: 'Deneme Öğrenci',
    classId: 'c1',
    className: '8/A',
    booklet: c.booklet,
    answers: c.answers,
    stats: c.stats,
    totalNet: c.totalNet,
    score: c.score,
    matchedBy: 'no',
    optik: kagSakla ? { number: '12', kag: raw } : { number: '12' },
  };
}

const toplamD = (r: DenemeResult) => SUBS.reduce((t, s) => t + (r.stats.subjects?.[s.key]?.d || 0), 0);
const beklenenD = SUBS.reduce((t, s) => t + s.count - 2, 0);

for (const kagSakla of [true, false]) {
  test(`B kitapçıklı öğrenci A işaretlemiş → B'ye düzeltilince bütün cevaplar doğru (kâğıt sırası ${kagSakla ? 'var' : 'yok'})`, () => {
    const qs = anahtar();
    const yanlis = sonuc(qs, kagit(qs, 'B'), 'A', kagSakla);
    assert.ok(toplamD(yanlis) < beklenenD, 'yanlış kitapçıkla doğru sayısı düşük olmalı');
    const dogru = kitapcikDegistir(yanlis, { sozel: 'B', sayisal: 'B' }, SUBS, qs, LGS_SCORING);
    assert.equal(dogru.booklet, 'B');
    assert.equal(toplamD(dogru), beklenenD);
    // TXT doğru kitapçıkla yüklenseydi çıkacak sonuçla birebir
    const ideal = computeResult(kagit(qs, 'B'), 'B', SUBS, qs, LGS_SCORING);
    assert.deepEqual(dogru.answers, ideal.answers);
    assert.equal(dogru.score, ideal.score);
    assert.equal(dogru.totalNet, ideal.totalNet);
  });
}

test('geri dönüş kayıpsız: A → B → A aynı cevaplar', () => {
  const qs = anahtar();
  const r = sonuc(qs, kagit(qs, 'A'), 'A', false);
  const b = kitapcikDegistir(r, { sozel: 'B', sayisal: 'B' }, SUBS, qs, LGS_SCORING);
  const a = kitapcikDegistir(b, { sozel: 'A', sayisal: 'A' }, SUBS, qs, LGS_SCORING);
  assert.deepEqual(a.answers, r.answers);
  assert.equal(a.score, r.score);
});

test('C kitapçığı da düzeltilir; "tahmin edildi" işareti kalkar', () => {
  const qs = anahtar(true);
  const raw = kagit(qs, 'C');
  const yanlis = sonuc(qs, raw, 'A', false);
  const c = kitapcikDegistir(yanlis, { sozel: 'C', sayisal: 'C' }, SUBS, qs, LGS_SCORING);
  assert.equal(toplamD(c), beklenenD);
  const tahmin = sonuc(qs, raw, '', false); // kitapçık boş → tahmin
  assert.equal(tahmin.stats.bookletGuessed, true);
  assert.equal(tahmin.booklet, 'C');
  const elle = kitapcikDegistir(kitapcikDegistir(tahmin, { sozel: 'A', sayisal: 'A' }, SUBS, qs, LGS_SCORING), { sozel: 'C', sayisal: 'C' }, SUBS, qs, LGS_SCORING);
  assert.equal(elle.stats.bookletGuessed, undefined);
  assert.equal(toplamD(elle), beklenenD);
});

test('seçenekler oturum oturum: gerçek kitapçık en çok doğruyu verir', () => {
  const qs = anahtar();
  const r = sonuc(qs, kagit(qs, 'B'), 'A', false);
  const s = kitapcikSecenekleri(r, SUBS, qs, LGS_SCORING);
  assert.deepEqual(s.map((x) => x.oturum), ['sozel', 'sayisal']);
  for (const o of s) {
    assert.deepEqual(o.secenekler.map((x) => x.kitap), ['A', 'B']);
    const en = o.secenekler.reduce((a, b) => (b.d > a.d ? b : a));
    assert.equal(en.kitap, 'B');
  }
});

test('aynı kitapçık, olmayan kitapçık ve bozuk numara hata verir', () => {
  const qs = anahtar();
  const r = sonuc(qs, kagit(qs, 'A'), 'A', false);
  assert.throws(() => kitapcikDegistir(r, { sozel: 'A', sayisal: 'A' }, SUBS, qs, LGS_SCORING), KitapcikHatasi);
  assert.throws(() => kitapcikDegistir(r, { sozel: 'C' }, SUBS, qs, LGS_SCORING), /C kitapçığının/);
  const bozuk: ExamQuestions = { ...qs, tr: qs.tr.map((q, i) => ({ ...q, bNo: i < 2 ? 1 : q.bNo })) };
  assert.throws(() => kitapcikDegistir(r, { sozel: 'B' }, SUBS, bozuk, LGS_SCORING), /tekrarlı/);
});

test('sıralama yeniden hesaplanır', () => {
  const qs = anahtar();
  const iyi = { ...sonuc(qs, kagit(qs, 'A'), 'A', false), id: 'r2', studentId: 's2' };
  const yanlis = sonuc(qs, kagit(qs, 'B'), 'A', false);
  const once = [yanlis, iyi];
  rankAndSummarize(once, SUBS, qs);
  assert.ok((yanlis.stats.rank?.overall ?? 0) > (iyi.stats.rank?.overall ?? 0));
  const sonra = [kitapcikDegistir(yanlis, { sozel: 'B', sayisal: 'B' }, SUBS, qs, LGS_SCORING), iyi];
  rankAndSummarize(sonra, SUBS, qs);
  assert.equal(sonra[0].stats.rank?.overall, 1);
});

test('cevap çizelgesi öğrencinin kitapçık sırasında; doğru cevap ve durum', () => {
  const qs = anahtar();
  const r = kitapcikDegistir(sonuc(qs, kagit(qs, 'B'), 'A', false), { sozel: 'B', sayisal: 'B' }, SUBS, qs, LGS_SCORING);
  const c = cevapCizelgesi(r, SUBS, qs);
  assert.equal(c.length, SUBS.length);
  const tr = c.find((x) => x.ders.key === 'tr')!;
  assert.deepEqual(tr.sorular.map((s) => s.no), Array.from({ length: 20 }, (_, i) => i + 1));
  // B'nin 1. sorusu A'nın 20. sorusu (ters sıra); son iki A sorusu boş bırakıldı → B'nin 1 ve 2. soruları boş
  assert.equal(tr.sorular[0].aNo, 20);
  assert.equal(tr.sorular[0].durum, 'B');
  assert.equal(tr.sorular[2].durum, 'D');
  assert.equal(tr.sorular[2].verilen, tr.sorular[2].dogru);
});

// ----------------------------------------------------------------------------- oturuma göre kitapçık
/** Sözel B, sayısal A kâğıdı */
function karisik(qs: ExamQuestions) {
  const b = kagit(qs, 'B');
  const a = kagit(qs, 'A');
  const raw: Record<string, string> = {};
  for (const s of SUBS) raw[s.key] = s.session === 'sozel' ? b[s.key] : a[s.key];
  return raw;
}

test('yalnız sözel değiştirilir: sözel B, sayısal A kalır; etiket iki oturumu yazar', () => {
  const qs = anahtar();
  const r = sonuc(qs, karisik(qs), 'A', false);
  assert.ok(toplamD(r) < beklenenD);
  const x = kitapcikDegistir(r, { sozel: 'B' }, SUBS, qs, LGS_SCORING);
  assert.equal(toplamD(x), beklenenD);
  assert.deepEqual(x.stats.kitapcik, { sozel: 'B', sayisal: 'A' });
  assert.equal(kitapcikOf(x, SUBS[0]), 'B');
  assert.equal(kitapcikOf(x, SUBS[5]), 'A');
  assert.equal(kitapcikEtiketi(x), 'Söz. B · Say. A');
  // ikisi aynı olunca oturum kaydı kalkar, etiket tek harf
  const y = kitapcikDegistir(x, { sayisal: 'B' }, SUBS, qs, LGS_SCORING);
  assert.equal(y.stats.kitapcik, undefined);
  assert.equal(kitapcikEtiketi(y), 'B');
  assert.equal(y.booklet, 'B');
});

test('içe aktarma: oturum dosyalarında farklı kitapçık her oturumu kendi kitapçığıyla okur', () => {
  const qs = anahtar();
  const kitapDers = Object.fromEntries(SUBS.map((s) => [s.key, s.session === 'sozel' ? 'B' : 'A']));
  const c = computeResult(karisik(qs), 'B', SUBS, qs, LGS_SCORING, kitapDers);
  assert.equal(SUBS.reduce((t, s) => t + (c.stats.subjects[s.key]?.d || 0), 0), beklenenD);
  assert.deepEqual(c.stats.kitapcik, { sozel: 'B', sayisal: 'A' });
  assert.equal(c.booklet, 'B');
  // kitapçık boşsa her oturum ayrı tahmin edilir
  const t = computeResult(karisik(qs), '', SUBS, qs, LGS_SCORING);
  assert.equal(t.stats.bookletGuessed, true);
  assert.deepEqual(t.stats.kitapcik, { sozel: 'B', sayisal: 'A' });
});

test('yeniden hesaplama ve B eşleşmesi düzeltmesi oturum kitapçığını korur', () => {
  const qs = anahtar();
  const r = kitapcikDegistir(sonuc(qs, karisik(qs), 'A', true), { sozel: 'B' }, SUBS, qs, LGS_SCORING);
  const re = recomputeFromAnswers(r.answers, r.booklet, SUBS, qs, LGS_SCORING, false, r.stats.kitapcik);
  assert.deepEqual(re.stats.kitapcik, { sozel: 'B', sayisal: 'A' });
  // Fen'de iki B numarası yer değiştirsin: sayısal A kitapçıklı öğrencinin Fen cevapları TAŞINMAMALI
  const yeniQs: ExamQuestions = { ...qs, fen: qs.fen.map((q, i) => (i === 0 ? { ...q, bNo: qs.fen[1].bNo } : i === 1 ? { ...q, bNo: qs.fen[0].bNo } : q)) };
  const plan = planBRemap(SUBS, qs, yeniQs, [r], LGS_SCORING);
  assert.equal(plan.nB, 0);
  assert.deepEqual(plan.next[0].answers.fen, r.answers.fen);
  assert.deepEqual(plan.next[0].stats.kitapcik, { sozel: 'B', sayisal: 'A' });
  // Türkçe'de değişirse sözel B kitapçıklı öğrencinin Türkçe cevapları taşınır
  const yeniTr: ExamQuestions = { ...qs, tr: qs.tr.map((q, i) => (i === 0 ? { ...q, bNo: qs.tr[1].bNo } : i === 1 ? { ...q, bNo: qs.tr[0].bNo } : q)) };
  const plan2 = planBRemap(SUBS, qs, yeniTr, [r], LGS_SCORING);
  assert.equal(plan2.nB, 1);
});

