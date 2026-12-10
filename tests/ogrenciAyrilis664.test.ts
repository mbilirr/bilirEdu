// Aşama 664: Ayrıldı / Nakil — giriş mesajı ve sunucu yanıtlarının okunması (ağ yok; rpc taklit edilir)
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
const { loginErrorMessage, AYRILDI_MESAJI, MEZUN_MESAJI } = await import('../src/services/hataMetinleri');
const { supabase } = await import('../src/lib/supabase');
const s = await import('../src/services/ogrenciAyrilis');
const taklit = (yanit: any) => ((supabase as any).rpc = async () => yanit);

test('giriş kancasının ayrıldı ve mezun yanıtları ayrı metin', () => {
  assert.equal(loginErrorMessage({ message: 'Hook error: BILIREDU_AYRILDI' }, 'student'), AYRILDI_MESAJI);
  assert.equal(loginErrorMessage({ message: 'BILIREDU_MEZUN' }, 'student'), MEZUN_MESAJI);
});

test('ayar: kurulu değilse null, okunamazsa false', async () => {
  taklit({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.ogrenci_ayrildi_acik' } });
  assert.equal(await s.ayrilisAyarOku('k'), null);
  assert.equal(await s.ayrilisAcik(), false);
  taklit({ data: true, error: null });
  assert.equal(await s.ayrilisAcik(), true);
});

test('işaretleme sayısı ve hata metni', async () => {
  taklit({ data: 2, error: null });
  assert.equal(await s.ayrildiIsaretle(['a', 'b'], 'nakil'), 2);
  taklit({ data: null, error: { code: 'P0001', message: 'Bu kurumda "Ayrıldı / Nakil" kapalı. Kurum ayarlarından açılır.' } });
  await assert.rejects(() => s.ayrildiIsaretle(['a'], 'ayrildi'), /kapalı/);
});

test('ayrılanlar listesi alanları', async () => {
  taklit({ data: [{ id: 's1', ad: 'Ali', no: '5', sinif: '5-A', neden: 'nakil', tarih: '2026-12-10T10:00:00Z', kim: 'Müdür', arsivde: false }], error: null });
  const l = await s.ayrilanlariOku();
  assert.equal(l.length, 1);
  assert.equal(l[0].neden, 'nakil');
  assert.equal(s.NEDEN_YAZI[l[0].neden], 'Nakil gitti');
});
