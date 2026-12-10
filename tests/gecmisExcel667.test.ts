// Aşama 667: işlem geçmişi Excel satırları ve sayfa sayfa okuma (ağ yok; rpc taklit edilir)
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
const g = await import('../src/services/islemGecmisi');

test('Excel satırı: başlıklar ve tür adı', () => {
  const r = g.gecmisExcelSatirlari([
    { zaman: '2026-12-10T09:05:00Z', kaynak: 1, kid: 1, tur: 'sifre', islem: 'degistir' as any, ogrenciId: 's1', ogrenciAd: 'Ali', sinifAd: '5-A', kimAd: 'Müdür', ayrinti: {} },
  ]);
  assert.deepEqual(Object.keys(r[0]), ['Tarih', 'Saat', 'Tür', 'İşlem', 'Öğrenci', 'Sınıf', 'Yapan kişi']);
  assert.equal(r[0]['Tür'], 'Şifre');
  assert.equal(r[0]['Öğrenci'], 'Ali');
});

test('sayfa sayfa okur, son sayfada durur', async () => {
  let cagri = 0;
  (supabase as any).rpc = async () => {
    cagri++;
    const n = cagri < 3 ? g.GECMIS_SAYFA : 7;
    return { data: Array.from({ length: n }, (_, i) => ({ zaman: '2026-12-10T09:00:00Z', kaynak: 1, kid: cagri * 1000 + i, tur: 'not', islem: 'ekle', ayrinti: {} })), error: null };
  };
  const { satirlar, kesildi } = await g.gecmisTumunuOku({ gun: 30 });
  assert.equal(cagri, 3);
  assert.equal(satirlar.length, g.GECMIS_SAYFA * 2 + 7);
  assert.equal(kesildi, false);
});
