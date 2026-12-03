// Aşama 473: portal başlığı (lib/portalBasligi.ts)
import test from 'node:test';
import assert from 'node:assert/strict';
import { portalBasligi, portalFetchYap, portalOkumalariniBirak } from '../src/lib/portalBasligi';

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
  await w('https://x.supabase.co/rest/v1/rpc/my_kurum_state', { method: 'POST' }); // Aşama 473c
  await w('https://x.supabase.co/auth/v1/token');
  await w('https://x.supabase.co/storage/v1/object/x');
  const w2 = portalFetchYap(f, () => null);
  await w2('https://x.supabase.co/rest/v1/etuts');
  for (const c of cagrilar) assert.equal(c.headers.get('x-portal'), null, c.url);
  assert.equal(cagrilar.length, 6);
});

test('portalFetchYap: my_kurum_state başlıksız, benzer adlı işlev başlıklı (473c)', async () => {
  const { f, cagrilar } = sahteFetch();
  const w = portalFetchYap(f, () => 'ogretmen');
  await w('https://x.supabase.co/rest/v1/rpc/my_kurum_state', { method: 'POST' });
  await w('https://x.supabase.co/rest/v1/rpc/my_kurum_baska', { method: 'POST' });
  assert.equal(cagrilar[0].headers.get('x-portal'), null);
  assert.equal(cagrilar[1].headers.get('x-portal'), 'ogretmen');
});

test('portalFetchYap: URL nesnesiyle de çalışır', async () => {
  const { f, cagrilar } = sahteFetch();
  await portalFetchYap(f, () => 'idare')(new URL('https://x.supabase.co/rest/v1/homeworks'));
  assert.equal(cagrilar[0].headers.get('x-portal'), 'idare');
});

// Aşama 500: portal değişince eski portalla başlamış OKUMA istekleri iptal edilir
const askidaFetch = () => {
  const bekleyen: Array<{ url: string; method: string; sinyal: AbortSignal | null | undefined; bitir: () => void }> = [];
  const f = ((input: any, init?: RequestInit) =>
    new Promise<Response>((coz, hata) => {
      const sinyal = init?.signal;
      const kayit = { url: typeof input === 'string' ? input : String(input), method: String(init?.method || 'GET'), sinyal, bitir: () => coz(new Response('{}')) };
      bekleyen.push(kayit);
      sinyal?.addEventListener('abort', () => hata(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })));
    })) as typeof fetch;
  return { f, bekleyen };
};

test('portalOkumalariniBirak: eski portalla başlayan GET iptal edilir, yazma ve rpc iptal edilmez', async () => {
  const { f, bekleyen } = askidaFetch();
  const w = portalFetchYap(f, () => 'idare');
  const get = w('https://x.supabase.co/rest/v1/etuts?select=*');
  const rpc = w('https://x.supabase.co/rest/v1/rpc/etut_shared_schedule', { method: 'POST' });
  const yaz = w('https://x.supabase.co/rest/v1/attendance', { method: 'POST' });
  const sonuc = Promise.allSettled([get, rpc, yaz]);
  assert.equal(portalOkumalariniBirak('idare'), 0); // aynı portal: dokunulmaz
  assert.equal(portalOkumalariniBirak('ogretmen'), 1); // yalnız uçuştaki GET
  bekleyen[1].bitir();
  bekleyen[2].bitir();
  const [a, b, c] = await sonuc;
  assert.equal(a.status, 'rejected');
  assert.equal((a as PromiseRejectedResult).reason.name, 'AbortError');
  assert.equal(b.status, 'fulfilled');
  assert.equal(c.status, 'fulfilled');
});

test('portalFetchYap: yeni portalla ilk istek gelince eski okumalar kendiliğinden bırakılır', async () => {
  const { f, bekleyen } = askidaFetch();
  let p: string | null = null; // sayfa açılışı: seçim yok (tüm roller)
  const w = portalFetchYap(f, () => p);
  const eski = w('https://x.supabase.co/rest/v1/etuts?select=*');
  const eskiSonuc = eski.then(() => 'bitti', (e) => e.name);
  p = 'ogretmen'; // kurum bilgisi gelince hatırlanan portal seçildi
  const yeni = w('https://x.supabase.co/rest/v1/etuts?select=id');
  assert.equal(await eskiSonuc, 'AbortError');
  assert.equal(bekleyen.length, 2);
  bekleyen[1].bitir();
  await yeni;
});

test('portalFetchYap: biten okuma kaydı tutmaz, çağıranın kendi iptal sinyali korunur', async () => {
  const { f, bekleyen } = askidaFetch();
  const w = portalFetchYap(f, () => 'ogretmen');
  const p1 = w('https://x.supabase.co/rest/v1/homeworks');
  bekleyen[0].bitir();
  await p1;
  assert.equal(portalOkumalariniBirak('idare'), 0); // bitmiş istek iptal sayılmaz
  const dis = new AbortController();
  const p2 = w('https://x.supabase.co/rest/v1/homeworks', { signal: dis.signal });
  const s2 = p2.then(() => 'bitti', (e) => e.name);
  dis.abort();
  assert.equal(await s2, 'AbortError');
});
