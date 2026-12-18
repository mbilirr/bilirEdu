import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aşama 782: menüden açılan alt sayfa (ör. Kişiler › Koçluk › grup › Haftalık plan) sayfa yenilenince korunur.
// Bölümün geçmiş kaydı useLayoutEffect ile, sayfanın alt sayfa seçimini yazmasından (useHistoryState, useEffect) önce açılmalı.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('bölüm adresi useLayoutEffect ile yazılır', () => {
  const i = app.indexOf("const hash = `#/${role}${role === 'teacher' ? '/' + teacherTab : ''}`;");
  assert.ok(i > 0, 'adres yazan blok bulunamadı');
  const once = app.slice(Math.max(0, i - 600), i);
  assert.match(once, /useLayoutEffect\(\(\) => \{\s*if \(!authSession\) return;\s*$/);
});

test('alt sayfa seçimi useEffect ile yazılır (bölüm kaydından sonra)', () => {
  const h = readFileSync(new URL('../src/lib/useHistoryState.ts', import.meta.url), 'utf8');
  assert.match(h, /useEffect\(\(\) => \{\s*if \(!bekleyen\.has\(key\)\) return;\s*bekleyen\.delete\(key\);\s*writeUi\(key, valueRef\.current, true\);/);
});
