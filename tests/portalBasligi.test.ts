// Aşama 473: portal başlığı (lib/portalBasligi.ts)
import test from 'node:test';
import assert from 'node:assert/strict';
import { portalBasligi, portalFetchYap } from '../src/lib/portalBasligi';

const sahteFetch = () => {
  const cagrilar: Array<{ url: string; headers: Headers }> = [];
  const f = (async (input: any, init?: RequestInit) => {
    cagrilar.push({ url: typeof input === 'string' ? input : input.url ?? String(input), headers: new Headers(init?.headers) });
    return new Response('{}');
  }) as typeof fetch;
  return { f, cagrilar };
};

test('portalBasligi: yalnız başlıklı portallar döner; yönetici portalı / seçimsiz null', () => {
  assert.equal(portalBasligi(() => ({ p: 'ogretmen' })), 'ogretmen');
  assert.equal(portalBasligi(() => ({ p: 'idare' })), 'idare');
  assert.equal(portalBasligi(() => ({ p: 'yonetici' })), null);
  assert.equal(portalBasligi(() => ({ p: 'bilinmeyen' })), null);
  assert.equal(portalBasligi(() => null), null);
  assert.equal(portalBasligi(() => { throw new Error('x'); }), null);
});

test('portalFetchYap: veri isteğine x-portal eklenir', async () => {
  const { f, cagrilar } = sahteFetch();
  const w = portalFetchYap(f, () => 'ogretmen');
  await w('https://x.supabase.co/rest/v1/etuts?select=*', { headers: { apikey: 'k' } });
  assert.equal(cagrilar[0].headers.get('x-portal'), 'ogretmen');
  assert.equal(cagrilar[0].headers.get('apikey'), 'k'); // eski başlıklar korunur
});

test('portalFetchYap: my_kurum, auth ve başlıksız portalda başlık eklenmez', async () => {
  const { f, cagrilar } = sahteFetch();
  const w = portalFetchYap(f, () => 'ogretmen');
  await w('https://x.supabase.co/rest/v1/rpc/my_kurum', { method: 'POST' });
  await w('https://x.supabase.co/rest/v1/rpc/student_my_kurum?x=1', { method: 'POST' });
  await w('https://x.supabase.co/auth/v1/token');
  await w('https://x.supabase.co/storage/v1/object/x');
  const w2 = portalFetchYap(f, () => null);
  await w2('https://x.supabase.co/rest/v1/etuts');
  for (const c of cagrilar) assert.equal(c.headers.get('x-portal'), null, c.url);
  assert.equal(cagrilar.length, 5);
});

test('portalFetchYap: URL nesnesiyle de çalışır', async () => {
  const { f, cagrilar } = sahteFetch();
  await portalFetchYap(f, () => 'idare')(new URL('https://x.supabase.co/rest/v1/homeworks'));
  assert.equal(cagrilar[0].headers.get('x-portal'), 'idare');
});
