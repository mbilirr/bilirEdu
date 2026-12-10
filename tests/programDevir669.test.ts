// Aşama 669: ders programı ve etüt devri — sunucu yanıtları ve özet yazısı (ağ yok; rpc taklit edilir)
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
const d = await import('../src/services/ogretmenDevir');
let son: any = null;
const taklit = (yanit: any) => ((supabase as any).rpc = async (ad: string, arg: any) => ((son = { ad, arg }), yanit));

test('kurulu değilse önizleme null (bölüm görünmez); diğer hatalar atılır', async () => {
  taklit({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.ogretmen_devir_onizle' } });
  assert.equal(await d.devirOnizle('t1', 't2', '2026-12-14'), null);
  taklit({ data: null, error: { code: 'P0001', message: 'Başlangıç tarihi bugün ya da sonrası olmalı (en çok 1 yıl).' } });
  await assert.rejects(() => d.devirOnizle('t1', 't2', '2026-12-01'), /Başlangıç tarihi/);
});

test('önizleme satırları ve parametreler', async () => {
  taklit({
    data: {
      baslangic: '2026-12-14',
      idare: false,
      program: [
        { gun: 1, sira: 1, sinif: '5-A', ders: 'Mat', ilk: '2026-12-14', cakisma: null },
        { gun: 3, sira: 2, sinif: '5-B', ders: 'Mat', ilk: '2026-12-14', cakisma: '5-A · Tr' },
      ],
      etut: [{ tarih: '2026-12-21', saat: '14:00', ders: 'Mat', cakisma: true }],
    },
    error: null,
  });
  const o = await d.devirOnizle('t1', 't2', '2026-12-14');
  assert.deepEqual(son, { ad: 'ogretmen_devir_onizle', arg: { p_from: 't1', p_to: 't2', p_bas: '2026-12-14' } });
  assert.equal(o?.program.length, 2);
  assert.equal(o?.program[0].cakisma, null);
  assert.equal(o?.program[1].cakisma, '5-A · Tr');
  assert.equal(o?.etut[0].cakisma, true);
  assert.equal(d.gunKisa(3), 'Çar');
});

test('devret sonucu ve yazısı', async () => {
  taklit({ data: { program: 3, program_atlanan: 1, sinif_dersi_eklenen: 1, etut: 2, etut_atlanan: 1, ilk_hata: null }, error: null });
  const s = await d.programDevret('t1', 't2', '2026-12-14');
  assert.equal(s.program, 3);
  assert.equal(d.programDevirYazisi(s), '3 ders saati, 2 etüt devredildi · 1 ders saati, 1 etüt çakıştığı için atlandı');
  assert.equal(d.programDevirYazisi({ program: 0, program_atlanan: 0, sinif_dersi_eklenen: 0, etut: 0, etut_atlanan: 0, ilk_hata: null }), 'Devredilecek ders saati ya da etüt yoktu');
  taklit({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.ogretmen_program_devret' } });
  await assert.rejects(() => d.programDevret('t1', 't2', '2026-12-14'), /669_program_etut_devri/);
});
