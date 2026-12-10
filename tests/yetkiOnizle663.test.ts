// Aşama 663: yetki önizlemesinin sunucu yanıtını okuması (ağ yok; rpc taklit edilir)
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
const { yetkiOnizle } = await import('../src/services/yonetimService');
const taklit = (yanit: any) => ((supabase as any).rpc = async () => yanit);

test('sunucu yanıtı alan adlarıyla okunur', async () => {
  taklit({
    data: { giris: true, durum: 'approved', roller_acik: true, idare: false, roller: ['ogretmen'], bolumler: { etuts: false, home: true }, kurum_kapali: ['etuts'], izinler: { duyuru: 'allow' } },
    error: null,
  });
  const o = await yetkiOnizle('t1');
  assert.ok(typeof o === 'object');
  assert.equal(o.rollerAcik, true);
  assert.deepEqual(o.kurumKapali, ['etuts']);
  assert.equal(o.izinler.duyuru, 'allow');
});

test('hesapsız kişi', async () => {
  taklit({ data: { giris: false, durum: 'approved' }, error: null });
  const o = await yetkiOnizle('t2');
  assert.ok(typeof o === 'object' && o.giris === false && o.roller.length === 0);
});

test('işlev kurulu değilse anlaşılır metin', async () => {
  taklit({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.yetki_onizle' } });
  assert.equal(await yetkiOnizle('t3'), 'Önizleme kurulu değil (sql/663).');
  taklit({ data: null, error: { code: '42501', message: 'Bu bilgiyi yalnız kurum yöneticisi ve Müdür görür.' } });
  assert.equal(await yetkiOnizle('t3'), 'Bu bilgiyi yalnız kurum yöneticisi ve Müdür görür.');
});
