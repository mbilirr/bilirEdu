// Aşama 653: program taslağı ve Yayımla — kaynak denetimi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('yayımla yürürlük tarihiyle; SQL yoksa tarihsiz eski yol', () => {
  const s = oku('src/services/dersService.ts');
  assert.match(s, /rpc\('ders_program_yayimla', \{ p_islemler: islemYuku\(islemler\), p_tarih: yururluk \|\| null \}\)/);
  assert.match(s, /if \(e\?\.message === SQL_EKSIK && !yururluk\) return programTopluKaydet\(islemler\);/);
});

test('panel: taslak sunucudan yüklenir, saklanır, yayımlanır', () => {
  const p = oku('src/components/Admin/ProgramPanel.tsx');
  assert.match(p, /await programTaslakSakla\(taslak, yururluk\);/);
  assert.match(p, /await programYayimla\(taslak, yururluk\);/);
  assert.match(p, /max=\{ayar\?\.bugun \? gunEkle\(ayar\.bugun, 180\) : undefined\}/);
  assert.match(p, /if \(!taslak\.length \|\| saklandi\) return;/);
});
