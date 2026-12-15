// Aşama 699: ölçme kontrolleri — cevap anahtarı şüphesi, kitapçık yanlış kodlama, yükleme özeti, karne puan cümlesi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LGS_SCORING, computeResult, karnePuanNotu, markOf, puanNotu, subjectsForGrade, type ExamQuestions } from '../src/lib/deneme/lgs';
import { anahtarSupheleri, kitapcikFarkEsigi, kitapcikSupheliler, yuklemeOzetiSatirlari } from '../src/lib/deneme/olcmeKontrol';
import type { DenemeResult } from '../src/services/denemeService';

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const H = ['A', 'B', 'C', 'D'];
const SUBS = subjectsForGrade('8');

/** Gerçek anahtar + B sırası (karışık) */
function denemeKur(): ExamQuestions {
  const qs: ExamQuestions = {};
  for (const s of SUBS) {
    const perm = [...Array(s.count).keys()].sort(() => rnd() - 0.5);
    qs[s.key] = Array.from({ length: s.count }, (_, i) => ({ no: i + 1, bNo: perm[i] + 1, answer: H[Math.floor(rnd() * 4)] }));
  }
  return qs;
}

/** Kâğıt (kitapçık sırası); yetenek 0..1 */
function kagit(qs: ExamQuestions, kitap: 'A' | 'B', yetenek: number): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const s of SUBS) {
    const k = Array<string>(s.count).fill(' ');
    qs[s.key].forEach((q) => {
      const c = rnd() < yetenek ? q.answer : rnd() < 0.2 ? ' ' : H[Math.floor(rnd() * 4)];
      k[(kitap === 'B' ? q.bNo! : q.no) - 1] = c;
    });
    raw[s.key] = k.join('');
  }
  return raw;
}

function sonuc(qs: ExamQuestions, i: number, raw: Record<string, string>, kodlanan: 'A' | 'B'): DenemeResult {
  const c = computeResult(raw, kodlanan, SUBS, qs, LGS_SCORING);
  return {
    id: `r${i}`,
    examId: 'e',
    studentId: `s${i}`,
    studentName: `Öğrenci ${i}`,
    classId: 'c1',
    className: '8-A',
    booklet: c.booklet,
    answers: c.answers,
    stats: c.stats,
    totalNet: c.totalNet,
    score: c.score,
    matchedBy: 'numara',
    optik: { number: String(i), kag: raw },
  };
}

test('anahtarsız soruda çift işaret boş sayılır; anahtarlı soruda yanlış', () => {
  assert.equal(markOf('*', { no: 1, answer: '' }), 'B');
  assert.equal(markOf('*', { no: 1, answer: 'A' }), 'Y');
  assert.equal(markOf(' ', { no: 1, answer: 'X' }), 'D'); // iptal herkese doğru (Mustafa, 14 Ara: değişmez)
});

test('veli/öğrenci karnesi puan cümlesinde "yaklaşık", "tahmin" ve formül yok; öğretmen notu aynı kalır', () => {
  const t = karnePuanNotu({ grade: '8', scoring: LGS_SCORING });
  assert.equal(t, 'Puan, LGS puan yöntemiyle hesaplanmıştır (3 yanlış 1 doğruyu götürür).');
  assert.doesNotMatch(t, /yaklaşık|tahmin|194|1,13/i);
  assert.match(puanNotu({ grade: '8', scoring: LGS_SCORING }), /yaklaşık LGS puanıdır/);
});

test('cevap anahtarı yanlış girilen soru işaretlenir, doğru anahtarlı denemede işaret çıkmaz', () => {
  const qs = denemeKur();
  const results = Array.from({ length: 120 }, (_, i) => sonuc(qs, i, kagit(qs, i % 2 ? 'B' : 'A', 0.25 + (i / 120) * 0.7), i % 2 ? 'B' : 'A'));
  assert.equal(anahtarSupheleri(SUBS, qs, results).length, 0, 'doğru anahtarda yanlış alarm');
  // Matematik 5. sorunun anahtarı yanlış girilmiş olsun
  const yanlis: ExamQuestions = JSON.parse(JSON.stringify(qs));
  const q = yanlis.mat[4];
  q.answer = H[(H.indexOf(q.answer) + 1) % 4];
  const bulunan = anahtarSupheleri(SUBS, yanlis, results);
  assert.ok(bulunan.some((a) => a.subject.key === 'mat' && a.no === 5), JSON.stringify(bulunan.map((a) => `${a.subject.key}${a.no}`)));
  assert.ok(bulunan.length <= 2, `fazla işaret: ${bulunan.length}`);
});

test('kitapçığını yanlış kodlayan öğrenci bulunur; doğru kodlayan ve rastgele cevaplayan işaretlenmez', () => {
  const qs = denemeKur();
  const results: DenemeResult[] = [];
  for (let i = 0; i < 40; i++) results.push(sonuc(qs, i, kagit(qs, 'B', 0.8), 'B')); // doğru kodlama
  for (let i = 40; i < 60; i++) results.push(sonuc(qs, i, kagit(qs, 'A', 0), 'A')); // rastgele cevaplayan
  results.push(sonuc(qs, 99, kagit(qs, 'B', 0.85), 'A')); // B kitapçığı, A kodlamış
  const s = kitapcikSupheliler(results, SUBS, qs, LGS_SCORING);
  assert.deepEqual(Array.from(new Set(s.map((x) => x.result.id))), ['r99']);
  assert.ok(s.every((x) => x.mevcut === 'A' && x.oneri === 'B' && x.dOneri - x.dMevcut >= kitapcikFarkEsigi(x.soru)));
});

test('tek kitapçıklı denemede kitapçık uyarısı yok', () => {
  const qs = denemeKur();
  for (const s of SUBS) qs[s.key] = qs[s.key].map(({ bNo: _b, ...q }) => q);
  const r = [sonuc(qs, 1, kagit(qs, 'A', 0.9), 'A')];
  assert.equal(kitapcikSupheliler(r, SUBS, qs, LGS_SCORING).length, 0);
});

test('yükleme özeti satırları sayıları ve atlananları içerir', () => {
  const rows = yuklemeOzetiSatirlari({
    denemeAdi: 'Deneme 1',
    sayilar: { ok: 10, check: 2, none: 1, skip: 1 },
    kaydedilen: 12,
    atlananlar: [{ kaynak: 'SOZEL.txt 4. satır', numara: '123', ad: 'Ali Veli', neden: 'Öğrenci bulunamadı' }],
    uyarilar: [{ ogrenci: 'Ayşe', uyari: 'Kitapçık türü boştu' }],
    anahtar: [],
  });
  const duz = rows.map((r) => r.join('|')).join('\n');
  assert.match(duz, /Kaydedilen öğrenci\|12/);
  assert.match(duz, /SOZEL.txt 4. satır\|123\|Ali Veli\|Öğrenci bulunamadı/);
  assert.doesNotMatch(duz, /TC|T\.C\. Kimlik/);
});
