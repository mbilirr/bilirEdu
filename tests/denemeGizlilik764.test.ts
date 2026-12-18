// Aşama 764: branş gizliliği veritabanında — kısıtlı öğretmen sonuçları süzülmüş işlevle okur; sınırsız kişi ve
// SQL kurulmamış ortam eski doğrudan okumayla çalışır; karne gönderiminde görünürlük süzülmüş yola da bakar (ağ yok).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
const { dataService } = await import('../src/services/dataService');
const ds = await import('../src/services/denemeService');
// depo.ts'nin ertelenmiş yerel yazımı tarayıcı nesnesi ister; Node'da boş taklit (denemeKayit703 ile aynı)
(globalThis as any).window ??= {};

const SATIR = { id: 'd1:s1', exam_id: 'd1', student_id: 's1', student_name: 'Ayşe', class_id: '8A', class_name: '8/A', booklet: 'A', answers: { mat: 'DCBA' }, stats: { subjects: { tr: { d: 3, y: 1, b: 0, net: 2.67 } }, weighted: 0 }, total_net: 40, score: 450, matched_by: 'no', optik: {} };

type Kayit = { rpc: Array<{ ad: string; p: any }>; from: string[] };
function kur(opt: { izin: string[] | null; rpcHata?: { code: string; message: string } }): Kayit {
  const k: Kayit = { rpc: [], from: [] };
  (dataService as any).karneDersleri = () => opt.izin;
  const zincir = (sonuc: () => any) => {
    const z: any = {};
    for (const m of ['select', 'in', 'eq', 'order', 'not', 'limit']) z[m] = () => z;
    z.range = async () => sonuc();
    return z;
  };
  (supabase as any).rpc = (ad: string, p: any) => {
    k.rpc.push({ ad, p });
    return zincir(() => (opt.rpcHata ? { data: null, error: opt.rpcHata } : { data: [SATIR], error: null }));
  };
  (supabase as any).from = (t: string) => {
    k.from.push(t);
    return zincir(() => ({ data: [{ ...SATIR, answers: { tr: 'ABCD', mat: 'DCBA' } }], error: null }));
  };
  return k;
}

test('kısıtlı öğretmen: üç okuma da süzülmüş işlevden, tabloya doğrudan istek yok', async () => {
  const k = kur({ izin: ['mat'] });
  const a = await ds.listResults('d1');
  const b = await ds.listResultsFor({ examIds: ['d1', 'd2'], classId: '8A' });
  const c = await ds.listResultsLite(['d1']);
  assert.deepEqual(k.from, []);
  assert.deepEqual(k.rpc.map((x) => x.ad), ['deneme_sonuclari_suzulu', 'deneme_sonuclari_suzulu', 'deneme_sonuclari_suzulu']);
  assert.deepEqual(k.rpc[0].p, { p_exam_ids: ['d1'], p_student_id: null, p_class_ids: null });
  assert.deepEqual(k.rpc[1].p, { p_exam_ids: ['d1', 'd2'], p_student_id: null, p_class_ids: ['8A'] });
  assert.deepEqual(a[0].answers, { mat: 'DCBA' });
  assert.equal(b[0].score, 450); // puan / sıra bugünkü gibi
  assert.equal(b[0].stats.subjects.tr.d, 3);
  assert.deepEqual(c[0].answers, {}); // hafif okumada cevap yok
});

test('sınırsız kişi (idare, rehberlik, ölçme): eskisi gibi doğrudan okuma', async () => {
  const k = kur({ izin: null });
  const a = await ds.listResults('d1');
  await ds.listResultsFor({ examIds: ['d1'] });
  assert.deepEqual(k.rpc, []);
  assert.deepEqual(k.from, ['deneme_results', 'deneme_results']);
  assert.deepEqual(a[0].answers, { tr: 'ABCD', mat: 'DCBA' });
});

test('SQL kurulu değilse (işlev yok) doğrudan okumaya düşer ve bir daha denemez', async () => {
  const k = kur({ izin: ['mat'], rpcHata: { code: 'PGRST202', message: 'Could not find the function public.deneme_sonuclari_suzulu' } });
  const a = await ds.listResults('d1');
  await ds.listResults('d1');
  assert.equal(a.length, 1);
  assert.equal(k.rpc.length, 1);
  assert.deepEqual(k.from, ['deneme_results', 'deneme_results']);
});

test('haftam, karne gönderimi ve SMS süzülmüş yolu kullanır', () => {
  const h = readFileSync('src/services/haftamService.ts', 'utf8');
  const f = h.slice(h.indexOf('async function denemeCevaplari'));
  assert.ok(f.indexOf('suzuluOkumaGerekli()') > 0 && f.indexOf('suzuluOkumaGerekli()') < f.indexOf(".from('deneme_results')"));
  const m = readFileSync('api/mail.js', 'utf8');
  assert.equal((m.match(/denemeSonucuGorunur\(caller\.token, studentId\)/g) || []).length, 2);
  assert.equal((m.match(/rest\(`deneme_results\?select=id/g) || []).length, 1); // doğrudan bakış yalnız yardımcıda
  const g = m.slice(m.indexOf('async function denemeSonucuGorunur'), m.indexOf('async function actionDenemeKarne'));
  assert.match(g, /rpc\/deneme_ogrenci_gorunur/);
  assert.match(g, /catch \{\s*return false;/); // işlev yoksa eskisi gibi "açık sonuç yok"
});
