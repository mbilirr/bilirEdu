// Aşama 665: öğretmen devret / ayrıldı — sunucu yanıtları ve özet yazısı (ağ yok; rpc taklit edilir)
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
const taklit = (yanit: any) => ((supabase as any).rpc = async () => yanit);

test('özet yazısı sıfırları atlar', () => {
  assert.deepEqual(d.gorevSatirlari({ ders_saati: 0, sinif_ogretmenligi: 1, sinif_dersi: 2, kocluk: 0 }), ['1 sınıf öğretmenliği', '2 sınıf-ders eşleşmesi']);
  assert.deepEqual(d.gorevSatirlari(null), []);
});

test('kurulu değilse özet null (kutu görünmez)', async () => {
  taklit({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.ogretmen_gorev_ozeti' } });
  assert.equal(await d.gorevOzetiOku('t1'), null);
});

test('devret ve ayrıldı sayıları', async () => {
  taklit({ data: { sinif_ogretmenligi: 1, sinif_dersi: 2, kocluk: 1, kocluk_atlanan: 1 }, error: null });
  assert.deepEqual(await d.ogretmenDevret('t1', 't2'), { sinif_ogretmenligi: 1, sinif_dersi: 2, kocluk: 1, kocluk_atlanan: 1 });
  taklit({ data: { kapanan_saat: 3 }, error: null });
  assert.equal(await d.ogretmenAyrildi('t1'), 3);
  taklit({ data: null, error: { code: '42501', message: 'Kendi hesabınızda bu işlem yapılamaz.' } });
  await assert.rejects(() => d.ogretmenAyrildi('t1'), /Kendi hesabınızda/);
});
