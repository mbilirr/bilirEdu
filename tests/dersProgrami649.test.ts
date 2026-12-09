// Aşama 649: grup yoklaması — kaynak denetimi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('grup adı boşsa "N. grup" yazılır', () => {
  assert.match(oku('services/dersService.ts'), /export const grupAdi = \(g: \{ no: number; ad: string \}\) => g\.ad\.trim\(\) \|\| `\$\{g\.no\}\. grup`;/);
});

test('yoklama penceresi grupları ve filtreyi okur (SQL 649 yoksa boş)', () => {
  const s = oku('services/dersService.ts');
  assert.match(s, /gruplar: Array\.isArray\(r\?\.gruplar\)/);
  assert.match(s, /grupFiltre: r\?\.grup_filtre === true/);
  assert.match(s, /grupEksik: h\.grup_eksik === true/);
});

test('grubumun yoklaması eksikse ders "bekliyor" görünür', () => {
  const s = oku('components/Teacher/DersProgramim.tsx');
  assert.match(s, /if \(h\.oturum && !h\.grupEksik\) return 'alindi'/);
  assert.doesNotMatch(s, /h\.oturum \? 'bg-success'/);
});

test('pencere grupların durumunu erişilebilir listede gösterir', () => {
  const s = oku('components/Teacher/DersYoklamaModal.tsx');
  assert.match(s, /aria-label="Grupların yoklama durumu"/);
  assert.match(s, /listede yalnız sizin grubunuz var/);
});
