// Aşama 671: yerel deneme (npm run dev) ortam değişkeni olmadan canlı veritabanına bağlanmaz; yayın derlemesi aynı kalır
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function load(u, c, n) {
      const r = await n(u, c);
      if (r.source && /\\/src\\//.test(u)) r.source = String(r.source).replace(/import\\.meta\\.env/g, '(globalThis.__ENV671 || {})');
      return r;
    }`)
);

const CANLI = 'https://ikkmlahnsnzzuagmaxqg.supabase.co';
const g = globalThis as any;
const yukle = async (env: Record<string, unknown>, n: number) => {
  g.__ENV671 = env;
  const uyari = console.warn;
  console.warn = () => {};
  try {
    return await import(`../src/lib/supabase.ts?d=${n}`);
  } finally {
    console.warn = uyari;
  }
};

test('yerel deneme, ayar yok: canlı adres kullanılmaz', async () => {
  const m = await yukle({ DEV: true, PROD: false }, 1);
  assert.notEqual(m.SUPABASE_URL, CANLI);
  assert.match(m.SUPABASE_URL, /^http:\/\/127\.0\.0\.1/);
  assert.equal(m.isSupabaseConfigured, false);
});

test('yayın derlemesi, ayar yok: eskisi gibi canlı adres', async () => {
  const m = await yukle({ PROD: true }, 2);
  assert.equal(m.SUPABASE_URL, CANLI);
});

test('ayar varsa her iki durumda ayardaki adres', async () => {
  const a = await yukle({ PROD: false, VITE_SUPABASE_URL: 'https://ornek.supabase.co' }, 3);
  const b = await yukle({ PROD: true, VITE_SUPABASE_URL: 'https://ornek.supabase.co' }, 4);
  assert.equal(a.SUPABASE_URL, 'https://ornek.supabase.co');
  assert.equal(b.SUPABASE_URL, 'https://ornek.supabase.co');
});
