import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEACHER_NAV } from '../src/components/Layout/navItems';

// Aşama 438: sol menüde her simgenin altında kısa ad; menü enine sığsın diye en çok 9 harf
test('her menü öğesinin kısa adı var ve kısa', () => {
  for (const i of TEACHER_NAV) {
    assert.ok(i.kisa && i.kisa.trim().length > 0, i.id);
    assert.ok(i.kisa.length <= 9, `${i.id}: ${i.kisa}`);
  }
  assert.equal(new Set(TEACHER_NAV.map((i) => i.kisa)).size, TEACHER_NAV.length);
});
