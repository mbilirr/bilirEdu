// Aşama 646: günde en çok 14 ders
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const oku = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('günlük ders sınırı 14 (ekran ve yoklama hatırlatma)', () => {
  assert.match(oku('src/services/dersService.ts'), /export const DERS_MAX = 14;/);
  assert.match(oku('api/push.js'), /sira < 1 \|\| sira > 14\)/);
});

test('öğretmen haftasında gün çizgisi bütün dersleri gösterir (10 ile kesilmez)', () => {
  const s = oku('src/components/Teacher/DersProgramim.tsx');
  assert.match(s, /hs\.slice\(0, DERS_MAX\)/);
  assert.doesNotMatch(s, /hs\.slice\(0, 10\)/);
});
