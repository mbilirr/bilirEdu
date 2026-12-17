import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-ignore — düz JavaScript kurulum betiği
import { talepNesneleri, SUNUCU_ISLEVLERI } from './veritabani/kurTalep.mjs';

// Aşama 750 (B23-01): talep veritabanı sınamasının kurulum betiği şemadan talep nesnelerini eksiksiz seçiyor mu.
// Şemadan bir talep tablosu, tetiği ya da kuralı kaybolursa bu test kırılır (yerel sınama sessizce eksik kurulmasın).
const sema = readFileSync('supabase/schema.sql', 'utf8');

test('talep nesneleri: 3 tablo, 6 dizin, 3 tetik, 6 kural ve 31 talep işlevi + 3 tetik işlevi', () => {
  const { sql, sayi } = talepNesneleri(sema);
  assert.deepEqual(sayi, { tablo: 3, dizin: 6, islev: 34, tetik: 3, kural: 6 });
  for (const t of ['talep', 'talep_ayar', 'talep_yer']) assert.match(sql, new RegExp(`CREATE TABLE public\\.${t} \\(`));
  for (const f of ['talep_olustur', 'talep_gelen', 'talep_karar', 'talep_varsayilan_oku', 'zz456_talep_sinyal_ekle', 'zz496_talep_takvim']) assert.match(sql, new RegExp(`FUNCTION public\\.${f}\\(`));
  assert.doesNotMatch(sql, /CREATE TABLE public\.(teachers|kurumlar) /);
});

test('sunucu işlevleri listesi şemadaki işlevlerle uyumlu', () => {
  const { sql } = talepNesneleri(sema);
  for (const f of SUNUCU_ISLEVLERI) assert.match(sql, new RegExp(`FUNCTION public\\.${f}\\(`));
});
