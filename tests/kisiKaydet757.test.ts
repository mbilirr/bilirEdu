// Aşama 757: öğretmen ek bilgileri tek işlemde (kisi_ogretmen_kaydet); işlev kurulu değilse eski yol (ağ yok; rpc taklit edilir)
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
const k = await import('../src/lib/kisiKaydet');

const H = 'a'.repeat(40);

test('parametreler: verilmeyen parça null (dokunulmaz)', () => {
  assert.deepEqual(k.ekBilgiParametreleri('t1', { tc: { islem: 'yaz', hash: H } }), {
    p_teacher_id: 't1', p_iletisim: false, p_phone: null, p_birth_date: null, p_tc_islem: 'yaz', p_tc_hash: H,
    p_roller: null, p_kademeler: null, p_tum_kademe: null,
  });
  const p = k.ekBilgiParametreleri('t1', { iletisim: { phone: '', birthDate: '' }, tc: { islem: 'sil' }, roller: ['ogretmen'], kademe: { sel: { all: false, grades: [5, 6] }, authId: 'u1' } });
  assert.equal(p.p_iletisim, true);
  assert.equal(p.p_phone, null); // boş = siler
  assert.equal(p.p_tc_islem, 'sil');
  assert.equal(p.p_tc_hash, null);
  assert.deepEqual(p.p_roller, ['ogretmen']);
  assert.deepEqual(p.p_kademeler, [5, 6]);
  assert.equal(p.p_tum_kademe, false);
});

test('boş ek bilgi hiçbir istek göndermez', async () => {
  let cagri = 0;
  (supabase as any).rpc = async () => {
    cagri++;
    return { data: null, error: null };
  };
  assert.deepEqual(await k.ogretmenEkBilgiKaydet('t1', {}), { tekIslem: true });
  assert.equal(cagri, 0);
});

test('tek işlem: tek rpc çağrısı', async () => {
  const adlar: string[] = [];
  (supabase as any).rpc = async (ad: string) => {
    adlar.push(ad);
    return { data: { tc: 'yazildi' }, error: null };
  };
  assert.deepEqual(await k.ogretmenEkBilgiKaydet('t1', { tc: { islem: 'yaz', hash: H }, iletisim: { phone: '05321234567', birthDate: '' } }), { tekIslem: true });
  assert.deepEqual(adlar, ['kisi_ogretmen_kaydet']);
});

test('veritabanı hatası olduğu gibi iletilir (eski yola düşmez)', async () => {
  const adlar: string[] = [];
  (supabase as any).rpc = async (ad: string) => {
    adlar.push(ad);
    return { data: null, error: { code: '23505', message: 'Bu TC kimlik numarasıyla kayıtlı başka bir öğretmen var.' } };
  };
  await assert.rejects(() => k.ogretmenEkBilgiKaydet('t1', { tc: { islem: 'yaz', hash: H } }), /başka bir öğretmen/);
  assert.deepEqual(adlar, ['kisi_ogretmen_kaydet']);
});

test('757 SQL kurulu değilse eski yol: aynı sırayla ayrı çağrılar', async () => {
  const adlar: string[] = [];
  (supabase as any).rpc = async (ad: string) => {
    adlar.push(ad);
    if (ad === 'kisi_ogretmen_kaydet') return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.kisi_ogretmen_kaydet' } };
    return { data: {}, error: null };
  };
  const r = await k.ogretmenEkBilgiKaydet('t1', {
    iletisim: { phone: '05321234567', birthDate: '' },
    tc: { islem: 'yaz', hash: H },
    roller: ['ogretmen'],
    kademe: { sel: { all: false, grades: [5] }, authId: 'u1' },
  });
  assert.deepEqual(r, { tekIslem: false });
  assert.deepEqual(adlar, ['kisi_ogretmen_kaydet', 'set_teacher_contact', 'set_teacher_tc', 'set_teacher_roles', 'set_teacher_grades']);
});
