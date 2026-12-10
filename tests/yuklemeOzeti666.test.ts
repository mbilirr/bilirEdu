// Aşama 666: toplu öğrenci yüklemesi önizleme özeti ve yükleme kaydı (ağ yok; rpc taklit edilir)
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
const { yuklemeOzeti, KAYITLI_NUMARA_HATASI } = await import('../src/lib/yuklemeOzeti');
const { supabase } = await import('../src/lib/supabase');
const y = await import('../src/services/ogrenciYukleme');
const taklit = (yanit: any) => ((supabase as any).rpc = async () => yanit);

test('özet: yüklenecek, kayıtlı, hatalı, yeni sınıf (8-B ve 8/B tek sınıf)', () => {
  const o = yuklemeOzeti([
    { isValid: true, isNewClass: true, className: '8-B' },
    { isValid: true, isNewClass: true, className: '8/B' },
    { isValid: true, isNewClass: false, className: '5/A' },
    { isValid: false, validationError: KAYITLI_NUMARA_HATASI },
    { isValid: false, validationError: 'Öğrenci no zorunlu (giriş adı)' },
  ]);
  assert.deepEqual(o, { yuklenecek: 3, kayitli: 1, hatali: 1, yeniSinif: 1 });
});

test('aynı dosya ikinci kez: hepsi kayıtlı, yüklenecek 0', () => {
  assert.deepEqual(yuklemeOzeti([{ isValid: false, validationError: KAYITLI_NUMARA_HATASI }]), { yuklenecek: 0, kayitli: 1, hatali: 0, yeniSinif: 0 });
});

test('yükleme kaydı yazılamazsa sessizce null; boş listede ağa çıkmaz', async () => {
  taklit({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.ogrenci_yukleme_kaydet' } });
  assert.equal(await y.yuklemeKaydet(['s1'], 'a.xlsx'), null);
  assert.equal(await y.yuklemeKaydet([], 'a.xlsx'), null);
  taklit({ data: [{ id: 'u1', tarih: '2026-12-10T10:00:00Z', kim: 'Müdür', dosya: 'a.xlsx', sayi: 3, mevcut: 2, geri_alindi: null }], error: null });
  const l = await y.yuklemeleriOku();
  assert.equal(l[0].mevcut, 2);
  assert.equal(l[0].geriAlindi, null);
});
