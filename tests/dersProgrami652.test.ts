// Aşama 652: vekil masası — kaynak denetimi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('vekil yazılınca vekile bildirim (masa ve yoklama penceresi)', () => {
  assert.match(oku('src/components/Teacher/VekilMasasi.tsx'), /if \(teacherId\) vekilBildir\(d\.classId, tarih, d\.sira\);/);
  assert.match(oku('src/components/Teacher/DersYoklamaModal.tsx'), /if \(teacherId\) vekilBildir\(hedef\.classId, hedef\.tarih, hedef\.sira\);/);
  assert.match(oku('src/lib/push.ts'), /action: 'vekil-bildir'/);
});

test('sunucu: yalnız idare, hedef SQL\'den, aynı ders ve vekil için bir kez', () => {
  const s = oku('api/push.js');
  assert.match(s, /case 'vekil-bildir': \/\/ Aşama 652/);
  assert.match(s, /rpc\/ders_vekil_bildirim_hedef/);
  assert.match(s, /dedupe: `vekil:\$\{classId\}\|\$\{tarih\}\|\$\{sira\}\|\$\{d\.teacher_id\}`/);
  assert.match(s, /policy: \['yoklama', 'ogretmen'\] \}\n  \);\n  return \{ ok: r\.sent > 0, \.\.\.r \};/);
});

test('masa yalnız vekil yazma yetkisi olan idarede; kimin yerine girdiği gönderilir', () => {
  assert.match(oku('src/components/Teacher/DerslerSayfasi.tsx'), /\{dataService\.idareAlan\('ders'\) && <VekilMasasi \/>\}/);
  assert.match(oku('src/services/dersService.ts'), /p_yerine: teacherId \? yerine : null/);
});
