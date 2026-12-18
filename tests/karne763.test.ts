// Aşama 763: deneme seçimi branş karnesine yansır · Türkçe 'Okuma' yerine kazanım metni + öğrenme alanı · karnelerde branş gizliliği
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LGS_SCORING, LGS_SUBJECTS as S, computeResult, rankAndSummarize, type ExamQuestions } from '../src/lib/deneme/lgs';
import { alanBasliklari, kazanimTracking } from '../src/lib/deneme/kazanimKarne';
import { kazanimClassHeat } from '../src/lib/deneme/sinifKarne';
import { buildStudentKarne } from '../src/lib/deneme/karneBuilder';
import { alanGruplari, bransKarneData, dersOgretmenOzeti, ogrenciBransKarneBlocks, ozetAltYazi } from '../src/lib/deneme/ogrenciBransKarne';
import { bransSuz } from '../src/lib/deneme/karneModel';
import { denemeDersAnahtari, izinliBranslar, karneDersleri, sonucuSuz } from '../src/lib/deneme/karneYetki';
import type { DenemeExam, DenemeResult } from '../src/services/denemeService';

const TR_METIN = ['Bağlamdan yararlanarak bilmediği kelimelerin anlamını tahmin eder.', 'Metnin konusunu belirler.', 'Metnin ana fikrini belirler.', 'Metinle ilgili sorulara cevap verir.', 'Yazdıklarını düzenler.'];
const qs: ExamQuestions = {};
for (const s of S)
  qs[s.key] = Array.from({ length: s.count }, (_, i) => ({
    no: i + 1,
    answer: 'A',
    bNo: s.count - i,
    konu: s.key === 'tr' ? (i % 5 === 4 ? 'Yazma' : 'Okuma') : `Konu ${i % 5}`,
    kazanim: s.key === 'tr' ? TR_METIN[i % 5] : `Kazanım ${i % 5}`,
    kazanimCode: s.key === 'tr' ? `T.8.${i % 5 === 4 ? 4 : 3}.${(i % 5) + 5}` : `${s.short[0]}.8.1.${(i % 5) + 1}`,
  }));
const cevap = (p: number, seed: number) =>
  Object.fromEntries(S.map((s, si) => [s.key, Array.from({ length: s.count }, (_, i) => ([1, 0.85, p, p * 0.6, p * 0.25][i % 5] > (((i + seed + si) * 7) % 10) / 10 ? 'A' : 'B')).join('')]));
const tum: DenemeResult[] = [];
const exams: DenemeExam[] = Array.from({ length: 6 }, (_, ei) => {
  const rs = ['s1', 's2'].map((id, k) => {
    const c = computeResult(cevap(0.1 + ei * 0.16 + k * 0.05, ei * 3 + k), 'A', S, qs, LGS_SCORING);
    return { id: `e${ei}${id}`, examId: `e${ei}`, studentId: id, studentName: id, classId: 'c1', className: '8/A', booklet: 'A', answers: c.answers, stats: c.stats, totalNet: c.totalNet, score: c.score, matchedBy: 'x', optik: {} } as unknown as DenemeResult;
  });
  tum.push(...rs);
  const t = `2026-1${ei < 3 ? 0 : 1}-1${ei}`;
  return { id: `e${ei}`, name: `Deneme ${ei + 1}`, publisher: '', examDate: t, createdAt: t, grade: '8', subjects: S, questions: qs, scoring: LGS_SCORING, summary: rankAndSummarize(rs as never, S, qs), published: true } as unknown as DenemeExam;
});
const s1 = tum.filter((r) => r.studentId === 's1');
const kapsam = (n: number) => {
  const ex = exams.slice(-n);
  const ids = new Set(ex.map((e) => e.id));
  return bransKarneData({ exams: ex, results: s1.filter((r) => ids.has(r.examId)), subs: bransSuz(S, ['tr', 'mat']) })!;
};

test('deneme seçimi branş özetine ve Başardıkların listesine yansır', () => {
  const d3 = kapsam(3);
  const d6 = kapsam(6);
  const m3 = d3.ozet.find((o) => o.subject.key === 'mat')!;
  const m6 = d6.ozet.find((o) => o.subject.key === 'mat')!;
  assert.equal(m3.denemeSayisi, 3);
  assert.equal(m6.denemeSayisi, 6);
  assert.equal(m3.son, m6.son, 'son deneme aynı');
  assert.notEqual(m3.ort, m6.ort, 'ortalama kapsamla değişir');
  assert.notEqual(m3.ilkSon, m6.ilkSon, 'ilk → son kapsamla değişir');
  assert.match(ozetAltYazi(m3), /^3 denemede ort\. /);
  assert.match(ozetAltYazi(m6), /6 denemede/);
  const elle = m6.netler.reduce<number>((a, n) => a + (n ?? 0), 0) / 6;
  assert.ok(Math.abs((m6.ort ?? 0) - elle) < 0.01);
  for (const d of [d3, d6]) for (const b of d.basardiklar) assert.equal(b.rate, b.row.rate, 'başarı seçilen bütün denemelerden');
  const j3 = JSON.stringify(ogrenciBransKarneBlocks(d3, { studentName: 'A', className: '', scopeLabel: 'Son 3 deneme', bransSatiri: null }));
  assert.ok(j3.includes('Seçilen 3 denemede'));
  assert.ok(!j3.includes('Son 3 denemede'));
});

test("Türkçe: 'Okuma' yerine kazanım metni, alan ayrı; ayırt edici konu başlığı olan derste değişmez", () => {
  const t = kazanimTracking(exams, s1, bransSuz(S, ['tr', 'mat']));
  const tr = t.find((x) => x.subject.key === 'tr')!;
  const r = tr.rows.find((x) => x.code === 'T.8.3.5')!;
  assert.equal(r.alan, 'Okuma');
  assert.equal(r.short, `T.8.3.5 ${TR_METIN[0]}`);
  assert.ok(!tr.rows.some((x) => /^T\.8\.\d\.\d+ Okuma$/.test(x.short)), 'kısa ad artık yalnız Okuma değil');
  const yazma = tr.rows.find((x) => x.code === 'T.8.4.9')!;
  assert.equal(yazma.alan, undefined, 'tek kodlu başlık konu sayılır');
  const mat = t.find((x) => x.subject.key === 'mat')!;
  assert.ok(mat.rows.every((x) => !x.alan), 'Matematik konu başlıkları ayırt edici');
  const g = alanGruplari(tr.rows);
  assert.deepEqual(g.map((x) => x.alan), ['Okuma', null]);
  const ok = g[0];
  const tt = ok.rows.reduce((a, x) => a + x.total, 0);
  assert.equal(ok.rate, Math.round((ok.rows.reduce((a, x) => a + x.d, 0) / tt) * 100));
});

test('metin soruda yoksa kazanım bankasından alınır', () => {
  const rows = ['T.8.3.5', 'T.8.3.6', 'T.8.3.7'].map((code) => ({ code, title: 'Okuma', short: `${code} Okuma`, text: undefined }) as never);
  alanBasliklari(rows, [{ code: 'T.8.3.6', subject: 'Türkçe', grade: '8', text: 'Metnin konusunu belirler.', konu: 'Okuma' }]);
  const [a, b] = rows as Array<{ short: string; alan?: string }>;
  assert.equal(b.short, 'T.8.3.6 Metnin konusunu belirler.');
  assert.equal(a.short, 'T.8.3.5 Okuma', 'metin hiç yoksa eski ad kalır');
  assert.equal(a.alan, 'Okuma');
});

test('PDF kazanım takibi: alan başlığı, öğretmen özeti, satırda kazanım metni', () => {
  const d = kapsam(6);
  const j = JSON.stringify(ogrenciBransKarneBlocks(d, { studentName: 'A', className: '', scopeLabel: 'Tümü', bransSatiri: null }));
  assert.match(j, /"Okuma · \d+ kazanım · başarı %\d+"/);
  assert.match(j, /Başarılı \d+ · Tekrar \d+ · Takviye \d+ · Kritik \d+/);
  assert.ok(j.includes(`T.8.3.5 ${TR_METIN[0]}`));
  const oz = dersOgretmenOzeti(d.tracking[0].rows, new Map(), d.tracking[0].subject.key);
  assert.equal(Object.values(oz.seviye).reduce((a, n) => a + n, 0), d.tracking[0].rows.length);
});

test('branş karnesinde sorulmamış kazanım satırı yok (banka yalnız metin için)', () => {
  const bank = [{ code: 'M.8.1.9', subject: 'Matematik', grade: '8', text: 'Sorulmamış kazanım', konu: 'X' }];
  const d = bransKarneData({ exams, results: s1, subs: bransSuz(S, ['mat']), bank })!;
  assert.ok(!d.tracking[0].rows.some((r) => r.status === 'sorulmadi'));
});

test('karne branş yetkisi: idare/rehberlik hepsi, zümre başkanı zümresi, öğretmen kendi branşı', () => {
  assert.equal(karneDersleri({ genis: true, zumreBaskani: false, bransDersleri: ['Matematik'] }), null);
  assert.equal(karneDersleri({ genis: false, zumreBaskani: false, bransDersleri: [], rehberBrans: true }), null);
  assert.deepEqual(karneDersleri({ genis: false, zumreBaskani: false, bransDersleri: ['Matematik'] }), ['mat']);
  assert.deepEqual(karneDersleri({ genis: false, zumreBaskani: false, bransDersleri: ['Fizik'] }), ['fen']);
  assert.deepEqual(karneDersleri({ genis: false, zumreBaskani: true, bransDersleri: ['Fen Bilimleri'] }), ['fen']);
  assert.deepEqual(karneDersleri({ genis: false, zumreBaskani: false, bransDersleri: ['Sosyal Bilgiler'] }), ['sos']);
  assert.deepEqual(karneDersleri({ genis: false, zumreBaskani: false, bransDersleri: ['Türkçe'] }), ['tr']);
  assert.deepEqual(karneDersleri({ genis: false, zumreBaskani: false, bransDersleri: ['Beden Eğitimi'] }), []);
  assert.equal(denemeDersAnahtari('T.C. İnkılap Tarihi'), 'sos');
  assert.deepEqual(izinliBranslar([], ['fen']), ['fen'], 'seçim yoksa izinlilerin hepsi');
  assert.deepEqual(izinliBranslar(['mat', 'fen'], ['fen']), ['fen'], 'izinsiz seçim düşer');
  assert.deepEqual(izinliBranslar([], null), [], 'sınırsızda bugünkü gibi (boş = hepsi)');
  const r = sonucuSuz(s1[0], ['fen']);
  assert.deepEqual(Object.keys(r.answers), ['fen']);
  assert.equal(sonucuSuz(s1[0], null), s1[0]);
});

test('karneler sayfası: kısıtlı kişide bütün dersleri gösteren türler kapalı, sonuçlar süzülür', () => {
  const k = readFileSync('src/components/Deneme/DenemeKarne.tsx', 'utf8');
  assert.ok(k.includes('dataService.karneDersleri()'));
  assert.match(k, /tur: KarneTur = izinli && !\(KISITLI_OGRENCI_TURLERI/);
  assert.match(k, /sinifTur: SinifTur = izinli \? KISITLI_SINIF_TURU/);
  assert.match(k, /setResults\(izinli \? rs\.map\(\(r\) => sonucuSuz\(r, izinli\)\)/);
  assert.ok(k.includes('izinliBranslar(bransKeys, izinli)'));
  const y = readFileSync('src/services/veri/kurumYetki.ts', 'utf8');
  assert.match(y, /public karneDersleri\(\): string\[\] \| null \{\s*if \(!this\.isPlainDenemeViewer\(\)\) return null;/);
});

test("'Okuma' hiçbir karnede kısa ad olarak kalmaz (öğrenci karneleri + sınıflar arası ısı haritası)", () => {
  const kotu = /T\.8\.\d\.\d+ Okuma(?![a-zçğıöşü])/;
  for (const tur of ['genel', 'tek', 'kazanim', 'plan', 'oncelik', 'veli', 'brans'] as const) {
    const k = buildStudentKarne({ tur, exams, scopeLabel: 'x', bank: null, tekExamId: exams[5].id, sinifSonuclari: tum } as never, { id: 's1', name: 'A', className: '8/A' }, s1, { target: 450 } as never);
    assert.ok(!kotu.test(JSON.stringify(k?.blocks)), tur);
  }
  const h = kazanimClassHeat(exams, tum, S);
  const tr = h.subjects.find((x) => x.subject.key === 'tr')!;
  assert.ok(tr.rows.every((r) => !kotu.test(r.short)));
  assert.equal(tr.rows.find((r) => r.code === 'T.8.3.5')?.alan, 'Okuma');
});
