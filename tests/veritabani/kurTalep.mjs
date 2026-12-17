// ============================================================================================================
// Aşama 750 (B23-01): talep veritabanı sınaması için YEREL veritabanını kurar (PostgREST gerekmez, yalnız psql).
//   node tests/veritabani/kurTalep.mjs [--pg postgres://postgres:x@127.0.0.1:5432/postgres] [--vt talep_sinama] [--ek <sql klasörü>]
// 1) --vt veritabanını siler ve yeniden açar (YALNIZ 127.0.0.1 / localhost; uzak adres reddedilir)
// 2) talepTemel.sql (Supabase yerine geçen küçük temel)
// 3) supabase/schema.sql'den talep tabloları, dizinleri, işlevleri, tetikleri ve kuralları OLDUĞU GİBİ
// 4) --ek klasöründeki .sql dosyaları ad sırasıyla (henüz şemaya girmemiş paket SQL'leri: 747, 749 …; _geri_al atlanır)
// 3b) tablo yetkileri (ek SQL'lerden önce) · 5) işlev yetkileri (canlıdaki paketlerin kuralı: talep_* idare/öğretmene, bildirim taramaları yalnız sunucuya) + talepTohum.sql
// Ayrıntı: tests/veritabani/OKU.md
// ============================================================================================================
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ifadeler } from './kur.mjs';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (ad, varsayilan) => {
  const i = process.argv.indexOf(`--${ad}`);
  return i > 0 ? process.argv[i + 1] : varsayilan;
};
const PG = arg('pg', process.env.TALEP_VT_PG || 'postgres://postgres:x@127.0.0.1:5432/postgres');
const VT = arg('vt', 'talep_sinama');
const EK = arg('ek', '');
if (!/^[a-z_][a-z0-9_]*$/.test(VT)) throw new Error('Veritabanı adı geçersiz.');
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(new URL(PG).hostname)) throw new Error('Yalnız yerel Postgres kullanılır (canlı veritabanına bağlanılmaz).');
const vtUrl = new URL(PG);
vtUrl.pathname = '/' + VT;

const ortam = { ...process.env, PGOPTIONS: '-c client_min_messages=warning -c check_function_bodies=off' };
const psql = (url, dosya) => execFileSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-f', dosya], { stdio: ['ignore', 'pipe', 'inherit'], env: ortam }).toString();
const komut = (url, sql) => execFileSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-c', sql], { stdio: ['ignore', 'pipe', 'inherit'], env: ortam }).toString();

/** yalnız sunucunun (service_role) çağırdığı talep işlevleri */
export const SUNUCU_ISLEVLERI = ['talep_bildirim_bilgi', 'talep_bildirim_bekleyen', 'talep_hatirlat_tara'];

/** talep bölümünün nesneleri: tablolar, RLS, dizinler, işlevler, tetikler, kurallar */
export function talepNesneleri(sema) {
  const ifs = ifadeler(sema).map((x) => x.replace(/^(--[^\n]*\n|\s*\n)+/, ''));
  const tablolar = ifs.filter((x) => /^CREATE TABLE public\.talep(_[a-z]+)? \(/.test(x));
  const rls = ifs.filter((x) => /^ALTER TABLE public\.talep(_[a-z]+)? ENABLE ROW LEVEL SECURITY;/.test(x));
  const dizinler = ifs.filter((x) => /^CREATE (UNIQUE )?INDEX [a-z0-9_]+ ON public\.talep(_[a-z]+)? /.test(x));
  const islevler = ifs.filter((x) => /^CREATE OR REPLACE FUNCTION public\.(talep_[a-z_]+|zz456_talep_[a-z_]+|zz496_talep_takvim)\(/.test(x));
  const tetikler = ifs.filter((x) => /^CREATE TRIGGER [a-z0-9_]+ .* ON public\.talep /s.test(x));
  const kurallar = ifs.filter((x) => /^CREATE POLICY "[a-z0-9_]+" ON public\.talep(_[a-z]+)? /.test(x));
  return {
    sql: [...tablolar, ...rls, ...dizinler, ...islevler, ...tetikler, ...kurallar].join('\n\n'),
    sayi: { tablo: tablolar.length, dizin: dizinler.length, islev: islevler.length, tetik: tetikler.length, kural: kurallar.length },
  };
}

const YETKI = `
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as imza, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'talep\\_%' or p.proname like 'zz4%\\_talep\\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.imza);
    if f.proname = any(array[${SUNUCU_ISLEVLERI.map((x) => `'${x}'`).join(', ')}]) or f.proname like 'zz%' then
      execute format('grant execute on function %s to service_role', f.imza);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.imza);
    end if;
  end loop;
end $$;`;
// Aşama 760: tablo yetkileri ek SQL'lerden ÖNCE verilir (ek SQL'in verdiği yetkiyi, ör. 760 SELECT, geri almasın)
const TABLO_YETKI = `
revoke all on public.talep, public.talep_ayar, public.talep_yer from public, anon, authenticated;
grant select on public.talep to authenticated;
grant all on public.talep, public.talep_ayar, public.talep_yer to service_role;
grant select, insert, update on public.akademik_takvim, public.canli_sinyal to service_role;`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  komut(PG, `drop database if exists ${VT} with (force)`);
  komut(PG, `create database ${VT}`);
  psql(vtUrl.href, join(kok, 'tests/veritabani/talepTemel.sql'));
  const { sql, sayi } = talepNesneleri(readFileSync(join(kok, 'supabase/schema.sql'), 'utf8'));
  const gecici = join(tmpdir(), `talep-sinama-${process.pid}.sql`);
  writeFileSync(gecici, sql);
  psql(vtUrl.href, gecici);
  komut(vtUrl.href, TABLO_YETKI);
  const ekler = EK ? readdirSync(EK).filter((f) => f.endsWith('.sql') && !/geri_al/.test(f)).sort() : [];
  for (const f of ekler) {
    const s = psql(vtUrl.href, join(EK, f)).trim().split('\n').pop();
    console.log(`ek SQL ${f}: ${s}`);
  }
  komut(vtUrl.href, YETKI);
  psql(vtUrl.href, join(kok, 'tests/veritabani/talepTohum.sql'));
  console.log(`Kuruldu: ${VT} — ${sayi.tablo} talep tablosu, ${sayi.dizin} dizin, ${sayi.islev} işlev, ${sayi.tetik} tetik, ${sayi.kural} kural; ${ekler.length} ek SQL.`);
}
