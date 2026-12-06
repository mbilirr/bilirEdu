import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import * as d from '../api/_dondurma.js';

// D7 (6 Ara): dondurulmuş kurum kuralı (Aşama 368) — kişi, alıcı listesi, öğrenci / öğretmen, geçiş muafiyeti.
// Ağ ve gerçek veritabanı yok; oku() sahte PostgREST yanıtıdır.
const K1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const K2 = 'bbbbbbbb-0000-4000-8000-000000000002';
const T1 = '11111111-0000-4000-8000-000000000001'; // dondurulmuş kurumun öğretmeni
const T2 = '22222222-0000-4000-8000-000000000002'; // açık kurumun öğretmeni
const SID = '99999999-0000-4000-8000-000000000009';

function sahte(opts: { donmus?: string[]; gecis?: boolean; hata?: boolean } = {}) {
  return async (path: string): Promise<any[]> => {
    if (opts.hata) throw new Error('ağ');
    if (path.startsWith('kurum_durumlari')) return (opts.donmus || []).map((k) => ({ kurum_id: k }));
    if (path.startsWith('teachers?select=kurum_id&auth_user_id=eq.' + T1)) return [{ kurum_id: K1 }];
    if (path.startsWith('teachers?select=kurum_id&auth_user_id=eq.' + T2)) return [{ kurum_id: K2 }];
    if (path.startsWith('teachers?select=auth_user_id,kurum_id')) return [{ auth_user_id: T1, kurum_id: K1 }, { auth_user_id: T2, kurum_id: K2 }];
    if (path.startsWith('teachers?select=kurum_id&id=eq.t1')) return [{ kurum_id: K1 }];
    if (path.startsWith('students?select=kurum_id&id=eq.s2')) return [{ kurum_id: K2 }];
    if (path.startsWith('kurum_gecis_oturumlari')) return opts.gecis ? [{ session_id: SID }] : [];
    return [];
  };
}
const jwt = (sid: string) => `x.${Buffer.from(JSON.stringify({ session_id: sid })).toString('base64url')}.y`;

beforeEach(() => d._onbellekSifirla());

test('dondurulmuş kurumdaki kişi durdurulur, açık kurumdaki geçer', async () => {
  assert.equal(await d.kisiDondurulmus(sahte({ donmus: [K1] }), T1, ''), true);
  d._onbellekSifirla();
  assert.equal(await d.kisiDondurulmus(sahte({ donmus: [K1] }), T2, ''), false);
});

test('sistem sahibinin kuruma geçiş oturumu muaftır', async () => {
  assert.equal(await d.kisiDondurulmus(sahte({ donmus: [K1], gecis: true }), T1, jwt(SID)), false);
});

test('alıcı listesinden yalnız dondurulmuş kurumdakiler çıkar', async () => {
  assert.deepEqual(await d.dondurulmusDisinda(sahte({ donmus: [K1] }), [T1, T2]), [T2]);
});

test('öğrenci ve öğretmen kimliğiyle denetim', async () => {
  assert.equal(await d.ogretmenDondurulmus(sahte({ donmus: [K1] }), 't1'), true);
  assert.equal(await d.ogrenciDondurulmus(sahte({ donmus: [K1] }), 's2'), false);
});

test('dondurulmuş kurum yoksa ya da okuma hata verirse hiçbir şey durmaz (güvenli varsayılan)', async () => {
  assert.equal(await d.kisiDondurulmus(sahte({ donmus: [] }), T1, ''), false);
  d._onbellekSifirla();
  assert.equal(await d.kisiDondurulmus(sahte({ hata: true }), T1, ''), false);
  d._onbellekSifirla();
  assert.deepEqual(await d.dondurulmusDisinda(sahte({ hata: true }), [T1]), [T1]);
});
