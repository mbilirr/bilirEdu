// Aşama 659: create-user (Edge Function) kodsuz oturumu ve dondurulmuş kurumu reddeder.
// İşlev sahte Supabase ile çalıştırılır (ağ yok): yetki kapıları geçilirse "Bilinmeyen işlem" (400), geçilmezse 403.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const kaynak = fs
  .readFileSync(path.join(kok, 'supabase/functions/create-user/index.ts'), 'utf8')
  .replace(/^import \{ createClient \} from 'npm:@supabase\/supabase-js@2';/m, 'const createClient = (globalThis as any).__createClient;');
const gecici = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cu659-')), 'cu.ts');
fs.writeFileSync(gecici, kaynak);

type Senaryo = { user: any; token: string; ikiAdimGecerli: boolean; tables: Record<string, any[]> };
let S: Senaryo;
let handler: (r: Request) => Promise<Response>;
const g = globalThis as any;
g.Deno = {
  env: { get: (k: string) => ({ SUPABASE_URL: 'https://yerel.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', SUPABASE_ANON_KEY: 'anon' } as Record<string, string>)[k] || '' },
  serve: (h: typeof handler) => {
    handler = h;
  },
};
const builder = (table: string): any => {
  const sonuc = () => ({ data: S.tables[table] || [], error: null });
  const p: any = new Proxy(
    {},
    {
      get(_, k) {
        if (k === 'then') return (ok: any, no: any) => Promise.resolve(sonuc()).then(ok, no);
        if (k === 'maybeSingle' || k === 'single') return () => Promise.resolve({ data: sonuc().data[0] || null, error: null });
        return () => p;
      },
    }
  );
  return p;
};
g.__createClient = () => ({ auth: { getUser: async () => ({ data: { user: S.user }, error: null }), admin: {} }, from: builder, rpc: async () => ({ data: false, error: null }) });
const eskiFetch = g.fetch;
g.fetch = async () => new Response(JSON.stringify(S.ikiAdimGecerli), { status: 200 });
await import(pathToFileURL(gecici).href);
g.fetch = eskiFetch;

const jwt = (o: object) => `x.${Buffer.from(JSON.stringify(o)).toString('base64url')}.y`;
const F = [{ id: 'f', status: 'verified' }];
const yonetici = { id: 't1', is_admin: true, status: 'approved', kurum_id: 'k1' };
const temel = (): Senaryo => ({
  ikiAdimGecerli: false,
  user: { id: 'a1', email: 'x@y', app_metadata: { role: 'teacher' }, factors: [] },
  token: jwt({ aal: 'aal1', session_id: '11111111-1111-1111-1111-111111111111' }),
  tables: { teachers: [yonetici], kurumlar: [{ modules: {} }], kurum_durumlari: [], kurum_gecis_oturumlari: [], kullanici_gozu_oturumlari: [] },
});
const dene = async (degis: (s: Senaryo) => void) => {
  S = temel();
  degis(S);
  const f = g.fetch;
  g.fetch = async () => new Response(JSON.stringify(S.ikiAdimGecerli), { status: 200 });
  try {
    const r = await handler(new Request('https://f/create-user', { method: 'POST', headers: { Authorization: `Bearer ${S.token}` }, body: '{"action":"deneme_yok"}' }));
    return r.status;
  } finally {
    g.fetch = f;
  }
};

test('iki adımı olmayan hesap eskisi gibi geçer', async () => assert.equal(await dene(() => {}), 400));
test('kod uygulaması olan hesap kodu girilmiş oturumla (aal2) geçer', async () =>
  assert.equal(await dene((s) => ((s.user.factors = F), (s.token = jwt({ aal: 'aal2' })))), 400));
test('kod uygulaması olan hesap kodsuz oturumla REDDEDİLİR', async () => assert.equal(await dene((s) => (s.user.factors = F)), 403));
test('sistem sahibinin geçiş / gözü oturumu (iki_adim_gecerli) geçer', async () =>
  assert.equal(await dene((s) => ((s.user.factors = F), (s.ikiAdimGecerli = true))), 400));
test('doğrulanmamış kod uygulaması sayılmaz', async () => assert.equal(await dene((s) => (s.user.factors = [{ id: 'f', status: 'unverified' }])), 400));
test('sistem sahibi de kodsuz oturumla reddedilir', async () =>
  assert.equal(await dene((s) => ((s.user.email = 'm.bilirr@gmail.com'), (s.user.factors = F), (s.tables.teachers = []))), 403));
test('dondurulmuş kurumun yöneticisi REDDEDİLİR', async () => assert.equal(await dene((s) => (s.tables.kurum_durumlari = [{ kurum_id: 'k1' }])), 403));
test('dondurulmuş kurumda geçiş ve gözüyle bak oturumu geçer', async () => {
  assert.equal(await dene((s) => ((s.tables.kurum_durumlari = [{ kurum_id: 'k1' }]), (s.tables.kurum_gecis_oturumlari = [{ session_id: 's' }]))), 400);
  assert.equal(await dene((s) => ((s.tables.kurum_durumlari = [{ kurum_id: 'k1' }]), (s.tables.kullanici_gozu_oturumlari = [{ session_id: 's' }]))), 400);
});
