// Aşama 654: okul geneli program denetimi — kaynak denetimi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('denetim yalnız okur ve programın altında durur', () => {
  const p = oku('src/components/Admin/ProgramDenetimPanel.tsx');
  assert.match(p, /await programDenetimi\(\)/);
  assert.doesNotMatch(p, /Kaydet|kaydet\(|toplu/);
  assert.match(oku('src/components/Admin/DersYonetimi.tsx'), /<ProgramPanel kurumId=\{kurumId\} classes=\{classes\} \/>\n\s*\{\/\* Aşama 654[^\n]*\n\s*<ProgramDenetimPanel kurumId=\{kurumId\} \/>/);
});

test('bilinmeyen tür süzülür; SQL yoksa 654 yazar', () => {
  const s = oku('src/services/dersService.ts');
  assert.match(s, /\.filter\(\(s: any\) => s && s\.tur in DENETIM_AD\)/);
  assert.match(s, /rpc<any>\('ders_program_denetim'\)/);
  assert.match(s, /new Error\(SQL_EKSIK_654\)/);
});
