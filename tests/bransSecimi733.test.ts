// Aşama 733: öğrenci karnesinde kazanım takibi, çalışma planı ve kazanım ısı haritası branş özelinde (çok seçim)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LGS_SCORING, LGS_SUBJECTS as S, computeResult, rankAndSummarize, type ExamQuestions } from '../src/lib/deneme/lgs';
import { bransSuz, bransYazisi } from '../src/lib/deneme/karneModel';
import { DEFAULT_HEAT_OPTIONS, filterHeat, heatDersleri, kazanimClassHeat } from '../src/lib/deneme/sinifKarne';
import { buildStudentKarne } from '../src/lib/deneme/karneBuilder';
import { bransDugmeYazisi } from '../src/components/Deneme/BransSecici';
import type { DenemeExam, DenemeResult } from '../src/services/denemeService';

const qs: ExamQuestions = {};
for (const s of S) qs[s.key] = Array.from({ length: s.count }, (_, i) => ({ no: i + 1, answer: 'A', bNo: i + 1, konu: `K${i % 3}`, kazanim: `kz${i % 3}`, kazanimCode: `${s.short[0]}.8.1.${(i % 3) + 1}` }));
const cevap = (p: number) => Object.fromEntries(S.map((s) => [s.key, Array.from({ length: s.count }, (_, i) => (i / s.count < p ? 'A' : 'B')).join('')]));
const sonuc = (id: string, p: number): DenemeResult => {
  const c = computeResult(cevap(p), 'A', S, qs, LGS_SCORING);
  return { id: 'e1' + id, examId: 'e1', studentId: id, studentName: id, classId: 'c1', className: '8/A', booklet: 'A', answers: c.answers, stats: c.stats, totalNet: c.totalNet, score: c.score, matchedBy: 'x', optik: {} } as unknown as DenemeResult;
};
const rs = [sonuc('s1', 0.8), sonuc('s2', 0.4)];
const exams = [{ id: 'e1', name: 'e1', publisher: '', examDate: '2026-10-01', createdAt: '2026-10-01', grade: '8', subjects: S, questions: qs, scoring: LGS_SCORING, summary: rankAndSummarize(rs as never, S, qs), published: true } as unknown as DenemeExam];
const ad = (k: string) => S.find((s) => s.key === k)!.name;

test('seçim yoksa bütün branşlar; seçilirse yalnız onlar', () => {
  assert.equal(bransSuz(S, []).length, S.length);
  assert.equal(bransSuz(S, null).length, S.length);
  assert.deepEqual(bransSuz(S, ['mat', 'fen']).map((s) => s.key), S.filter((s) => s.key === 'mat' || s.key === 'fen').map((s) => s.key));
  assert.equal(bransSuz(S, ['yok']).length, S.length, 'kapsamda olmayan branş seçimi karneyi boşaltmaz');
  assert.equal(bransYazisi(S, []), null);
  assert.equal(bransYazisi(S, ['mat']), ad('mat'));
});

test('düğme yazısı: "Branş seçiniz", adlar ya da "N branş"', () => {
  const sec = S.map((s) => ({ key: s.key, name: s.name }));
  assert.equal(bransDugmeYazisi(sec, []), 'Branş seçiniz');
  assert.equal(bransDugmeYazisi(sec, ['mat']), ad('mat'));
  assert.equal(bransDugmeYazisi(sec, ['tr', 'mat', 'fen']), '3 branş');
});

test('kazanım takibi ve çalışma planı karnesi seçili branşlarla', () => {
  const ctx = { exams, scopeLabel: 'Tüm denemeler', bank: null };
  const ogr = { id: 's2', name: 's2', className: '8/A' };
  for (const tur of ['kazanim', 'plan'] as const) {
    const hepsi = buildStudentKarne({ ...ctx, tur }, ogr, rs.filter((r) => r.studentId === 's2'), {})!;
    const iki = buildStudentKarne({ ...ctx, tur, subjectKeys: ['mat', 'fen'] }, ogr, rs.filter((r) => r.studentId === 's2'), {})!;
    // açıklama paragrafları ("Türkçe, Matematik ve Fen 4 katsayılı") sayılmaz
    const metin = (b: Array<{ kind: string }>) => JSON.stringify(b.filter((x) => x.kind !== 'callout'));
    assert.ok(!metin(hepsi.blocks).includes('"Branş"'), `${tur}: seçim yokken Branş satırı yok`);
    assert.ok(metin(iki.blocks).includes(`["Branş","${ad('mat')}, ${ad('fen')}"]`), `${tur}: Branş satırı`);
    // kazanım kodları dersin baş harfiyle (T.8…, M.8…): seçilmeyen dersin kazanımı karneye girmez
    assert.ok(metin(hepsi.blocks).includes('T.8.1.'), `${tur}: seçim yokken Türkçe var`);
    assert.ok(!metin(iki.blocks).includes('T.8.1.'), `${tur}: seçilmeyen branş karneye girmez`);
    assert.ok(metin(iki.blocks).includes('M.8.1.'), `${tur}: seçilen branş karnede`);
  }
});

test('ısı haritası çok branş süzer; eski tek ders ayarı da çalışır', () => {
  const h = kazanimClassHeat(exams, rs, S);
  assert.equal(filterHeat(h, { ...DEFAULT_HEAT_OPTIONS, subjectKeys: [] }).subjects.length, S.length);
  assert.deepEqual(filterHeat(h, { ...DEFAULT_HEAT_OPTIONS, subjectKeys: ['mat', 'tr'] }).subjects.map((s) => s.subject.key).sort(), ['mat', 'tr']);
  assert.deepEqual(filterHeat(h, { ...DEFAULT_HEAT_OPTIONS, subjectKey: 'fen' }).subjects.map((s) => s.subject.key), ['fen']);
  assert.deepEqual(heatDersleri({ subjectKey: 'all' }), []);
});
