// ============================================================================================================
// Aşama 743 (B20-01): oyun veritabanı sınaması için YEREL veritabanını kurar.
//   node tests/veritabani/kur.mjs [--pg postgres://postgres:x@127.0.0.1:5432/postgres] [--vt oyun_sinama] [--ek <sql klasörü>]
// 1) --vt veritabanını siler ve yeniden açar (YALNIZ 127.0.0.1 / localhost; uzak adres reddedilir)
// 2) tests/veritabani/temel.sql (Supabase yerine geçen küçük temel)
// 3) supabase/schema.sql'den oyun tabloları, dizinleri, işlevleri ve tetikleri OLDUĞU GİBİ
// 4) --ek klasöründeki .sql dosyaları ad sırasıyla (henüz şemaya girmemiş paket SQL'leri: 735, 737, 738, 742 …)
// 5) sınamanın rolleri için yetkiler. Gereken: psql (Postgres 16). Ayrıntı: tests/veritabani/OKU.md
// ============================================================================================================
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (ad, varsayilan) => {
  const i = process.argv.indexOf(`--${ad}`);
  return i > 0 ? process.argv[i + 1] : varsayilan;
};
const PG = arg('pg', process.env.OYUN_VT_PG || 'postgres://postgres:x@127.0.0.1:5432/postgres');
const VT = arg('vt', 'oyun_sinama');
const EK = arg('ek', '');
if (!/^[a-z_][a-z0-9_]*$/.test(VT)) throw new Error('Veritabanı adı geçersiz.');
const u = new URL(PG);
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(u.hostname)) throw new Error('Yalnız yerel Postgres kullanılır (canlı veritabanına bağlanılmaz).');
const vtUrl = new URL(PG);
vtUrl.pathname = '/' + VT;

const ortam = { ...process.env, PGOPTIONS: '-c client_min_messages=warning' };
const psql = (url, dosya) => execFileSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-f', dosya], { stdio: ['ignore', 'pipe', 'inherit'], env: ortam }).toString();
const komut = (url, sql) => execFileSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-c', sql], { stdio: ['ignore', 'pipe', 'inherit'], env: ortam }).toString();

/** schema.sql ifadelere bölünür ($function$ gövdeleri bölünmez) */
export function ifadeler(metin) {
  const out = [];
  let parca = [];
  let govde = false;
  for (const satir of metin.split('\n')) {
    parca.push(satir);
    const n = (satir.match(/\$function\$/g) || []).length;
    if (n % 2 === 1) govde = !govde;
    if (!govde && /;\s*$/.test(satir)) {
      out.push(parca.join('\n'));
      parca = [];
    }
  }
  return out;
}

/** oyun bölümünün nesneleri: tablolar, dizinler, işlevler (gövdesi oyun tablolarına dokunan), tetikler */
export function oyunNesneleri(sema) {
  const ifs = ifadeler(sema).map((x) => x.replace(/^(--[^\n]*\n|\s*\n)+/, ''));
  const disarida = new Set(['oyun_yetkili', 'zz386_oyun_sinyal']); // yetki temel.sql'de; canlı sinyal tablosu sınamada yok
  const islevler = new Map();
  for (const x of ifs) {
    const m = x.match(/^CREATE OR REPLACE FUNCTION public\.([a-z0-9_]+)\(/);
    if (m && !disarida.has(m[1]) && /oyun_/.test(x)) islevler.set(m[1], x);
  }
  const tablolar = ifs.filter((x) => /^CREATE TABLE public\.oyun_[a-z_]+ \(/.test(x));
  const diziler = [...new Set(tablolar.join('\n').match(/nextval\('([a-z0-9_]+)'/g) || [])].map((x) => x.slice(9, -1));
  const dizinler = ifs.filter((x) => /^CREATE (UNIQUE )?INDEX [a-z0-9_]+ ON public\.oyun_/.test(x));
  const tetikler = ifs.filter((x) => {
    const m = x.match(/^CREATE (CONSTRAINT )?TRIGGER [a-z0-9_]+ .* ON public\.oyun_[a-z_]+ .*EXECUTE FUNCTION (public\.)?([a-z0-9_]+)\(/s);
    return !!m && islevler.has(m[3]);
  });
  // tablolar birbirine başvurur: başvurulan önce
  const sira = [];
  const kalan = [...tablolar];
  while (kalan.length) {
    const i = kalan.findIndex((t) => [...t.matchAll(/REFERENCES (oyun_[a-z_]+)\(/g)].every((r) => sira.some((s) => s.includes(`CREATE TABLE public.${r[1]} (`)) || t.includes(`CREATE TABLE public.${r[1]} (`)));
    if (i < 0) throw new Error('Oyun tablolarının başvuru sırası çözülemedi.');
    sira.push(kalan.splice(i, 1)[0]);
  }
  return {
    sql: [
      ...diziler.map((d) => `create sequence if not exists public.${d};`),
      ...sira,
      ...dizinler,
      ...islevler.values(),
      ...tetikler,
    ].join('\n\n'),
    sayi: { tablo: sira.length, dizin: dizinler.length, islev: islevler.size, tetik: tetikler.length },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  komut(PG, `drop database if exists ${VT} with (force)`);
  komut(PG, `create database ${VT}`);
  psql(vtUrl.href, join(kok, 'tests/veritabani/temel.sql'));
  const { sql, sayi } = oyunNesneleri(readFileSync(join(kok, 'supabase/schema.sql'), 'utf8'));
  const gecici = join(tmpdir(), `oyun-sinama-${process.pid}.sql`);
  writeFileSync(gecici, sql);
  psql(vtUrl.href, gecici);
  const ekler = EK ? readdirSync(EK).filter((f) => f.endsWith('.sql') && !/geri_al/.test(f)).sort() : [];
  for (const f of ekler) {
    const s = psql(vtUrl.href, join(EK, f)).trim().split('\n').pop();
    console.log(`ek SQL ${f}: ${s}`);
  }
  komut(
    vtUrl.href,
    `grant all on all tables in schema public to service_role;
     grant all on all sequences in schema public to service_role;
     grant select on public.oyun_oyunlari, public.oyun_sorulari, public.oyun_denemeleri, public.oyun_cevaplari, public.classes, public.students to authenticated;
     grant all on public.oyun_turnuvalari, public.student_notifications to authenticated;`
  );
  console.log(`Kuruldu: ${VT} — ${sayi.tablo} oyun tablosu, ${sayi.dizin} dizin, ${sayi.islev} işlev, ${sayi.tetik} tetik; ${ekler.length} ek SQL.`);
}
