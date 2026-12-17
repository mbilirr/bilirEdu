import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Aşama 749 (B9-01): Gelen talepler sonuçlananlardan en yeni 300'ü taşır; "Daha eski talepler" en eski görünen
// sonuçlanan talepten geriye 300 daha ister. Veritabanı sayfalaması yerelde Postgres'te sınandı (1500 talep, tekrar / eksik yok).
const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const oku = (p: string) => fs.readFileSync(path.join(kok, p), 'utf8');
const gelen = oku('src/components/Teacher/talep/GelenTalepler.tsx');
const servis = oku('src/services/talepService.ts');

test('servis yeni okumayı tarih + kimlikle çağırır', () => {
  assert.match(servis, /rpc\('talep_gelen_eski', \{ p_tarih: son\.created_at, p_id: son\.id \}\)/);
});

test('düğme yalnız Sonuçlanan / Tümü görünümünde ve eksik varken çıkar', () => {
  assert.match(gelen, /bitenSay < sayilar\.biten && \(secili === 'biten' \|\| secili === 'hepsi'\)/);
  assert.match(gelen, /if \(r\.length < ESKI_ADIM\) setEskiBitti\(true\)/);
});

test('yenilemede eklenen eski sayfalar sıfırlanır, aynı talep iki kez listelenmez', () => {
  assert.match(gelen, /setEski\(\[\]\);/);
  assert.match(gelen, /eski\.filter\(\(t\) => !var_\.has\(t\.id\)\)/);
});
