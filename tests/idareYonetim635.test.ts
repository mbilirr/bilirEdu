// Aşama 635: kullanıcı yönetimi girişi Müdür / Müdür Yrd.'ı (İdare portalı, rolle kurum yöneticisi) kilitlememeli.
// Giriş kuralı isTeacherAdmin olmalı; yoneticiKaydi yalnız "kurum yöneticisi" işaretine bakar ve İdare portalında onu gizler.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const kaynak = readFileSync(new URL('../src/components/Admin/kullanicilar/useKullaniciYonetimi.tsx', import.meta.url), 'utf8');
const satir = kaynak.split('\n').find((s) => /const isSuperAdmin\s*=/.test(s)) || '';

test('kullanıcı yönetimi girişi isTeacherAdmin ile denetlenir', () => {
  assert.match(satir, /dataService\.isTeacherAdmin\(currentAdmin\)/);
  assert.match(satir, /canAccessUserManagement\(\)/);
});

test('giriş yoneticiKaydi ile denetlenmez (İdare portalında Müdür kilitleniyordu)', () => {
  assert.doesNotMatch(satir, /yoneticiKaydi/);
});
