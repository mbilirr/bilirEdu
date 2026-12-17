// Aşama 741: öğrenci branş karnesi (A+C): özet, başardıkların, 3 adım, haftalık plan, ısı haritası, sınıf ortalaması, PDF
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LGS_SCORING, LGS_SUBJECTS as S, computeResult, rankAndSummarize, type ExamQuestions } from '../src/lib/deneme/lgs';
import { buildStudentKarne, TUR_NAME, TUR_TITLE } from '../src/lib/deneme/karneBuilder';
import { bransSuz } from '../src/lib/deneme/karneModel';
import { DERS_ACIK, DERS_KOYU } from '../src/lib/deneme/karneRenk';
import { readFileSync } from 'node:fs';
import { ADIM_SAYISI, BASARI_ESIK, bransIsiNoktaData, bransKarneData, bulunmaEki, haftalikPlan, sinifKazanimOrtalamasi, sinifOrtAnahtari, soruNumaralari } from '../src/lib/deneme/ogrenciBransKarne';
import type { DenemeExam, DenemeResult } from '../src/services/denemeService';

const qs: ExamQuestions = {};
for (const s of S) qs[s.key] = Array.from({ length: s.count }, (_, i) => ({ no: i + 1, answer: 'A', bNo: s.count - i, konu: `K${i % 4}`, kazanim: `kz${i % 4}`, kazanimCode: `${s.short[0]}.8.1.${(i % 4) + 1}` }));
/** kazanım başına doğru oranı: kz0 çok iyi, kz3 zayıf; p denemeye göre değişir */
const cevap = (p: number) =>
  Object.fromEntries(S.map((s) => [s.key, Array.from({ length: s.count }, (_, i) => ((i % 4 === 0 ? 1 : i % 4 === 3 ? p * 0.3 : p) > ((i * 7) % 10) / 10 ? 'A' : 'B')).join('')]));
const sonuc = (exam: string, id: string, p: number, cls = 'c1', booklet = 'A', eksik?: string[]): DenemeResult => {
  const c = computeResult(cevap(p), 'A', S, qs, LGS_SCORING);
  const stats = eksik ? { ...c.stats, missing: eksik } : c.stats;
  return { id: exam + id, examId: exam, studentId: id, studentName: id, classId: cls, className: cls, booklet, answers: c.answers, stats, totalNet: c.totalNet, score: c.score, matchedBy: 'x', optik: {} } as unknown as DenemeResult;
};
const exam = (id: string, tarih: string, rs: DenemeResult[]) =>
  ({ id, name: `Deneme ${id}`, publisher: '', examDate: tarih, createdAt: tarih, grade: '8', subjects: S, questions: qs, scoring: LGS_SCORING, summary: rankAndSummarize(rs as never, S, qs), published: true }) as unknown as DenemeExam;

const r1 = [sonuc('e1', 's1', 0.4), sonuc('e1', 's2', 0.9), sonuc('e1', 's3', 0.6, 'c2')];
// e2: s1 sayısal oturuma girmedi (627)
const r2 = [sonuc('e2', 's1', 0.5, 'c1', 'A', ['sayisal']), sonuc('e2', 's2', 0.8)];
const r3 = [sonuc('e3', 's1', 0.7, 'c1', 'B'), sonuc('e3', 's2', 0.7)];
const exams = [exam('e1', '2026-10-01', r1), exam('e2', '2026-11-01', r2), exam('e3', '2026-12-01', r3)];
const tum = [...r1, ...r2, ...r3];
const s1 = tum.filter((r) => r.studentId === 's1');
const mat = S.find((s) => s.key === 'mat')!;
const fen = S.find((s) => s.key === 'fen')!;

test('veri: seçilen branşlar, özet netleri, girmediği oturum sıfır sayılmaz', () => {
  const d = bransKarneData({ exams, results: s1, subs: bransSuz(S, ['mat', 'fen']) })!;
  assert.deepEqual(d.subs.map((s) => s.key), ['mat', 'fen']);
  assert.deepEqual(d.tracking.map((t) => t.subject.key), ['mat', 'fen'], 'seçilmeyen branş yok');
  const m = d.ozet.find((o) => o.subject.key === 'mat')!;
  assert.equal(m.netler[1], null, 'girmediği oturumun neti boş (0 değil)');
  assert.equal(m.son, m.netler[2]);
  assert.ok(m.degisim !== null, 'değişim girilen iki denemeden');
  const isi = d.isi.find((h) => h.subject.key === 'mat')!;
  assert.deepEqual(isi.girmedi, [false, true, false]);
  assert.ok(isi.rows.every((r) => r.cells[1] === 'girmedi'), 'ısı haritasında girmedi işareti');
  assert.equal(isi.examRates[1], 'girmedi');
  // sözel ders o denemede girildi
  const dT = bransKarneData({ exams, results: s1, subs: bransSuz(S, ['tr']) })!;
  assert.ok(dT.isi[0].girmedi.every((g) => !g));
});

test('başardıkların eşik üstü, 3 adım öncelik sırasıyla, soru numaraları öğrencinin kitapçığına göre', () => {
  const d = bransKarneData({ exams, results: s1, subs: S })!;
  assert.ok(d.basardiklar.every((b) => b.rate >= BASARI_ESIK));
  assert.ok(d.adimlar.length <= ADIM_SAYISI);
  assert.ok(d.adimlar.every((a, i) => i === 0 || d.adimlar[i - 1].priority >= a.priority), 'öncelik sırası');
  assert.ok(!d.adimlar.some((a) => d.basardiklar.some((b) => b.row.key === a.row.key && b.subject.key === a.subject.key)), 'başarılan kazanım adımda yok');
  // e3'te B kitapçığı: soru numarası bNo (count - i)
  const row = d.tracking.find((t) => t.subject.key === 'mat')!.rows.find((r) => r.code === 'M.8.1.1')!;
  const no = soruNumaralari(row, d.exams);
  assert.match(no, /^D1: 1, 5, 9/);
  assert.ok(no.includes(`D3: ${mat.count}`), `B kitapçığı numarası: ${no}`);
  assert.ok(!no.includes('D2'), 'girmediği oturumun soruları yazılmaz');
  assert.equal(soruNumaralari(row, d.exams, 1), no.split(' · ').pop(), 'son N deneme');
});

test('haftalık plan: toplam soru korunur, aynı gün aynı kazanım bir kez, pazar tekrar', () => {
  const d = bransKarneData({ exams, results: s1, subs: S })!;
  const plan = haftalikPlan(d.oneriler);
  assert.equal(plan.length, 7);
  assert.ok(plan[6].tekrar && plan[6].oturumlar.length === 0);
  for (const s of d.oneriler) {
    const top = plan.flatMap((g) => g.oturumlar.filter((o) => o.row.key === s.row.key && o.subject.key === s.subject.key)).reduce((a, o) => a + o.soru, 0);
    assert.equal(top, s.questions, `${s.row.short}: haftalık soru`);
  }
  for (const g of plan) {
    const k = g.oturumlar.map((o) => `${o.subject.key}|${o.row.key}`);
    assert.equal(new Set(k).size, k.length, `${g.gun}: aynı kazanım iki kez`);
  }
  assert.deepEqual(haftalikPlan([]).map((g) => g.oturumlar.length), [0, 0, 0, 0, 0, 0, 0]);
});

test('sınıf ortalaması yalnız öğrencinin sınıfından ve oturuma girenlerden; önbellekli', () => {
  const subs = bransSuz(S, ['mat']);
  const m1 = sinifKazanimOrtalamasi(exams, tum, subs, 'c1');
  const m2 = sinifKazanimOrtalamasi(exams, tum, subs, 'c1');
  assert.equal(m1, m2, 'aynı sınıf için yeniden hesaplanmaz');
  // elle: c1, M.8.1.4 (zayıf kazanım)
  const d = bransKarneData({ exams, results: s1, subs, sinifSonuclari: tum })!;
  const row = d.tracking[0].rows.find((r) => r.code === 'M.8.1.4')!;
  let dd = 0;
  let t = 0;
  for (const r of tum) {
    if (r.classId !== 'c1' || r.stats.missing?.includes('sayisal')) continue;
    const ans = r.answers.mat;
    qs.mat.forEach((q, i) => {
      if (q.kazanimCode !== 'M.8.1.4') return;
      t++;
      if (ans[i] === 'A') dd++;
    });
  }
  assert.equal(d.sinifOrt.get(sinifOrtAnahtari('mat', row.key)), Math.round((dd / t) * 100));
  assert.equal(sinifKazanimOrtalamasi(exams, tum, subs, 'yok').size, 0);
  assert.equal(bransKarneData({ exams, results: s1, subs })!.sinifOrt.size, 0, 'sınıf verisi yoksa çizgi yok');
});

test('PDF: başlık, branş satırı, 2. sayfa, girmedi işareti; tahmin ve sıra yazısı yok', () => {
  const ctx = { tur: 'brans' as const, exams, scopeLabel: 'Tüm denemeler', bank: null, subjectKeys: ['mat', 'fen'], sinifSonuclari: tum };
  const k = buildStudentKarne(ctx, { id: 's1', name: 'Öğrenci Bir', className: '8/A' }, s1, { target: null })!;
  assert.equal(k.title, TUR_TITLE.brans);
  assert.equal(TUR_NAME.brans, 'branş karnesi');
  assert.match(k.file, /^Brans-Karnesi-/);
  const j = JSON.stringify(k.blocks);
  assert.ok(j.includes('"Branş Karnesi"'));
  assert.ok(j.includes(`["Branş","${mat.name}, ${fen.name}"]`));
  assert.ok(k.blocks.some((b) => b.kind === 'pagebreak'), 'ayrıntı 2. sayfada');
  assert.ok(!j.includes('["Paz"'), 'pazar satırı başlık notunda');
  assert.ok(j.includes('Pazar: haftanın yanlışlarını tekrar et'));
  assert.ok(j.includes('Sınıf ort.'), 'sınıf ortalaması sütunu');
  assert.ok(!/tahmin/i.test(j), 'tahmin yazısı yok (658)');
  assert.ok(!/"Sıra"|sıralama|(sınıf|kurum|il|türkiye) sırası/i.test(j), 'sıra yok');
  assert.ok(!j.includes('T.8.1.'), 'seçilmeyen branş yok');
  const isi = k.blocks.find((b) => b.kind === 'isiNokta') as { data: { dersler: Array<{ girmedi?: boolean[] }> } };
  assert.deepEqual(isi.data.dersler[0].girmedi, [false, true, false]);
  // hiç sonucu olmayan öğrenci: karne yok
  assert.equal(buildStudentKarne(ctx, { id: 'yok', name: 'x', className: '' }, [], { target: null }), null);
});

test('ısı haritası PDF\'i en çok son 8 deneme', () => {
  const cok = Array.from({ length: 10 }, (_, i) => exam(`x${i}`, `2026-0${(i % 9) + 1}-01`, [sonuc(`x${i}`, 's1', 0.5)]));
  const rs = cok.map((e) => sonuc(e.id, 's1', 0.5));
  const d = bransKarneData({ exams: cok, results: rs, subs: bransSuz(S, ['mat']) })!;
  const isi = bransIsiNoktaData(d)!;
  assert.equal(isi.denemeler.length, 8);
  assert.equal(isi.denemeler[0].no, 3);
  assert.equal(isi.dersler[0].satirlar[0].hucre.length, 8);
});

test('bulunma eki', () => {
  assert.equal(bulunmaEki('Matematik'), "Matematik'te");
  assert.equal(bulunmaEki('Fen Bilimleri'), "Fen Bilimleri'nde");
  assert.equal(bulunmaEki('Türkçe'), "Türkçe'de");
  assert.equal(bulunmaEki('İngilizce'), "İngilizce'de");
  assert.equal(bulunmaEki('Din Kültürü ve Ahlak Bilgisi'), "Din Kültürü ve Ahlak Bilgisi'nde");
  assert.equal(bulunmaEki('T.C. İnkılap Tarihi ve Atatürkçülük'), "T.C. İnkılap Tarihi ve Atatürkçülük'te");
  assert.equal(bulunmaEki('Sosyal Bilgiler'), "Sosyal Bilgiler'de");
});

test('Matematik lacivert (741); öğrenci menüsünde branş karnesi yok', () => {
  assert.deepEqual(DERS_ACIK.mat, [31, 42, 68]);
  assert.deepEqual(DERS_KOYU.mat, [219, 227, 242]);
  const k = readFileSync('src/components/Deneme/KarneIleri.tsx', 'utf8');
  const menu = k.slice(k.indexOf('KARNE_TURLERI'), k.indexOf('];', k.indexOf('KARNE_TURLERI')));
  assert.ok(menu.length > 0 && !menu.includes("'brans'"));
});
