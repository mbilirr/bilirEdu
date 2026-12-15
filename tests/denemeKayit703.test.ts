// Aşama 703: deneme + sonuçlar tek işlemde (deneme_kaydet) ve çakışma kontrolü — istemci tarafı (ağ yok, supabase taklit)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function load(u, c, n) {
      const r = await n(u, c);
      if (r.source && /\\/src\\//.test(u)) r.source = String(r.source).replace(/import\\.meta\\.env/g, '({})');
      return r;
    }`)
);
const { supabase } = await import('../src/lib/supabase');
const { kaydetDeneme, CAKISMA_MSG, isCakisma } = await import('../src/services/denemeService');
// depo.ts'nin ertelenmiş yerel yazımı (yükleme sırasında kurulur) tarayıcı nesnesi ister; Node'da boş taklit (yükledikten sonra)
(globalThis as any).window ??= {};

const exam: any = { id: 'e1', kurumId: 'k1', name: 'D1', publisher: '', examDate: '2026-12-01', grade: '8', examType: 'LGS', subjects: [], questions: {}, scoring: { base: 194.75, perWeighted: 1.13, wrongPerCorrect: 3 }, summary: { count: 1 }, published: false, updatedAt: '2026-12-14T10:00:00.123456+00:00' };
const sonuc: any = { id: 'e1:s1', examId: 'e1', studentId: 's1', studentName: 'A', classId: null, className: null, booklet: 'A', answers: {}, stats: { subjects: {}, weighted: 0 }, totalNet: 1, score: 200, matchedBy: 'numara', optik: {} };
const sb: any = supabase;
const rpcAsil = sb.rpc;
const fromAsil = sb.from;

test('tek çağrıda deneme + sonuçlar gider, beklenen zaman ve tam liste iletilir', async () => {
  let arg: any = null;
  sb.rpc = async (ad: string, a: any) => {
    arg = { ad, ...a };
    return { data: [{ id: 'e1', kurum_id: 'k1', name: 'D1', updated_at: '2026-12-14T10:05:00.5+00:00', subjects: [], questions: {}, scoring: {}, summary: {} }], error: null };
  };
  try {
    const ex = await kaydetDeneme(exam, [sonuc], { beklenen: exam.updatedAt, tamListe: true });
    assert.equal(arg.ad, 'deneme_kaydet');
    assert.equal(arg.p_beklenen, exam.updatedAt);
    assert.equal(arg.p_tam, true);
    assert.equal(arg.p_exam.id, 'e1');
    assert.equal(arg.p_sonuclar.length, 1);
    assert.equal(arg.p_sonuclar[0].student_id, 's1');
    assert.equal(ex.updatedAt, '2026-12-14T10:05:00.5+00:00');
  } finally {
    sb.rpc = rpcAsil;
  }
});

test('çakışmada anlaşılır mesaj, başka yol denenmez', async () => {
  let from = 0;
  sb.rpc = async () => ({ data: null, error: { code: '40001', message: 'DENEME_CAKISMA' } });
  sb.from = () => {
    from++;
    throw new Error('eski yola gidilmemeli');
  };
  try {
    await assert.rejects(kaydetDeneme(exam, [sonuc], { beklenen: exam.updatedAt }), (e: any) => e.message === CAKISMA_MSG && isCakisma(e));
    assert.equal(from, 0);
  } finally {
    sb.rpc = rpcAsil;
    sb.from = fromAsil;
  }
});

test('SQL 703 çalıştırılmamışsa eski yola döner, ama önce çakışmaya bakar', async () => {
  sb.rpc = async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.deneme_kaydet' } });
  const zincir: any = { select: () => zincir, eq: () => zincir, maybeSingle: async () => ({ data: { updated_at: '2026-12-14T11:00:00+00:00' }, error: null }) };
  sb.from = () => zincir;
  try {
    await assert.rejects(kaydetDeneme(exam, [sonuc], { beklenen: exam.updatedAt }), (e: any) => e.message === CAKISMA_MSG);
  } finally {
    sb.rpc = rpcAsil;
    sb.from = fromAsil;
  }
});

test('başka bir veritabanı hatasında eski yola gidilmez (yarım kayıt olmaz)', async () => {
  let from = 0;
  sb.rpc = async () => ({ data: null, error: { code: '23514', message: 'violates check constraint' } });
  sb.from = () => {
    from++;
    throw new Error('eski yola gidilmemeli');
  };
  try {
    await assert.rejects(kaydetDeneme(exam, [sonuc]), (e: any) => /kaydedilemedi/.test(e.message));
    assert.equal(from, 0);
  } finally {
    sb.rpc = rpcAsil;
    sb.from = fromAsil;
  }
});
