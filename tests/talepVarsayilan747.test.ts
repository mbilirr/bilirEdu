import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Aşama 747: Ayarlar penceresi varsayılan alıcıyı kendisini eleyen öğretmen okumasıyla değil, ayar okumasıyla alır;
// okunamazsa kayıtta varsayılanlara dokunmaz (B6-01: kendisine verilen varsayılan sessizce siliniyordu).
const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const oku = (p: string) => fs.readFileSync(path.join(kok, p), 'utf8');
const ayar = oku('src/components/Teacher/talep/BirimAyari.tsx', 'utf8');
const form = oku('src/components/Teacher/talep/TalepFormu.tsx', 'utf8');
const servis = oku('src/services/talepService.ts', 'utf8');

test('Ayarlar penceresi ayar okumasını kullanır, öğretmen okumasını kullanmaz', () => {
  assert.match(ayar, /talepVarsayilanAyarOku\(\)/);
  assert.doesNotMatch(ayar, /talepVarsayilanOku\(/);
  assert.match(servis, /rpc\('talep_varsayilan_ayar_oku'\)/);
});

test('varsayılanlar okunamadıysa kayıtta yazılmaz ve bölüm gösterilmez', () => {
  assert.match(ayar, /adaylar\.length && varsayilanOk\) await talepVarsayilanYaz/);
  assert.match(ayar, /adaylar\.length > 0 && varsayilanOk && \(/);
});

test('öğretmen formu eski okumayla kalır (kişinin kendisi elenir)', () => {
  assert.match(form, /talepVarsayilanOku\(\)/);
});
