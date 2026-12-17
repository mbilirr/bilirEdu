import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-ignore — düz JavaScript kurulum betiği
import { ifadeler, oyunNesneleri } from './veritabani/kur.mjs';

// Aşama 743 (B20-01): veritabanı sınamasının kurulum betiği şemadan oyun nesnelerini doğru seçiyor mu.
// Şema değişip oyun tablosu / tetiği kaybolursa (ya da dışarıda kalması gereken nesne girerse) bu test kırılır.
const sema = readFileSync('supabase/schema.sql', 'utf8');

test('şema ifadelere bölünürken işlev gövdeleri bölünmez', () => {
  const l = ifadeler('select 1;\ncreate function f() returns int as $function$\nbegin\n  return 1;\nend $function$;\nselect 2;\n');
  assert.equal(l.length, 3);
  assert.match(l[1], /return 1;\nend \$function\$;/);
});

test('oyun nesneleri: 8 tablo, özet tetiği ve işlevleri; canlı sinyal ve yetki işlevi dışarıda', () => {
  const { sql, sayi } = oyunNesneleri(sema);
  assert.equal(sayi.tablo, 8);
  for (const t of ['oyun_oyunlari', 'oyun_denemeleri', 'oyun_cevaplari', 'oyun_sorulari', 'oyun_ogrenci_ozet', 'oyun_rozetleri', 'oyun_turnuvalari', 'oyun_gorselleri']) assert.match(sql, new RegExp(`CREATE TABLE public\\.${t} \\(`));
  assert.match(sql, /CREATE TRIGGER zz396_ozet /);
  assert.match(sql, /FUNCTION public\.oyun_sinif_gelisim\(/);
  assert.doesNotMatch(sql, /zz386_/);
  assert.doesNotMatch(sql, /FUNCTION public\.oyun_yetkili\(/);
  assert.match(sql, /create sequence if not exists public\.oyun_cevaplari_id_seq;/);
  // başvurulan tablo önce kurulur
  assert.ok(sql.indexOf('CREATE TABLE public.oyun_oyunlari (') < sql.indexOf('CREATE TABLE public.oyun_denemeleri ('));
  assert.ok(sql.indexOf('CREATE TABLE public.oyun_denemeleri (') < sql.indexOf('CREATE TABLE public.oyun_cevaplari ('));
});
