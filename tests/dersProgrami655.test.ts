// Aşama 655: program değişince öğrenciye bildirim — kaynak denetimi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allowed } from '../api/_notifyPolicy.js';
import { POLICY_CATEGORIES, defaultPolicy } from '../src/lib/notificationPolicy';

const oku = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('yalnız Yayımla sonrası; vekil ve iptal yolunda yok', () => {
  assert.match(oku('src/components/Admin/ProgramPanel.tsx'), /await programYayimla\(taslak, yururluk\);\n[^\n]*\n\s*programBildir\(degisenSiniflar\(taslak, kayitli\)\);/);
  for (const f of ['src/components/Teacher/VekilMasasi.tsx', 'src/components/Teacher/DersYoklamaModal.tsx']) assert.doesNotMatch(oku(f), /programBildir/);
});

test('sunucu: hedef SQL\'den, öğrenci izni "program"', () => {
  const s = oku('api/push.js');
  assert.match(s, /case 'program-bildir': \/\/ Aşama 655/);
  assert.match(s, /rpc\/ders_program_bildirim_hedef/);
  assert.match(s, /policy: \['program', 'ogrenci'\] \}/);
});

test('izin: varsayılan kapalı, açılınca gider; iki liste aynı', () => {
  assert.equal(allowed(null, 'program', 'ogrenci', 'push'), false);
  assert.equal(allowed({ program: { ogrenci: { push: true } } }, 'program', 'ogrenci', 'push'), true);
  assert.deepEqual(POLICY_CATEGORIES.find((c) => c.id === 'program')?.channels, { ogrenci: ['push'], veli: [], ogretmen: [] });
  assert.equal(defaultPolicy().program.ogrenci.push, false);
});
