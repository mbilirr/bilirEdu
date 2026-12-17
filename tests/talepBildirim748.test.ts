import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Aşama 748: talep bildirim akışı (sunucu + arayüz). Tarama kuralları (kapalı bölüm, yanıt beklenen, hafta sonu)
// veritabanında; tests/veritabani/talepVt.test.ts 748 sınamasıyla yerel Postgres'te sınanır.
const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const oku = (p: string) => fs.readFileSync(path.join(kok, p), 'utf8');
const mail = oku('api/mail.js');
const gelen = oku('src/components/Teacher/talep/GelenTalepler.tsx');

test('B15-03: onayda birim e-postası gidemezse karar işareti yazılmaz (zamanlayıcı yeniden dener)', () => {
  assert.match(mail, /!\(op === 'karar' && birim === 'hata'\) && !\(summary\.notConfigured/);
});

test('B12-02: WhatsApp işareti elle e-postayı engellemez; e-posta düğmesi WhatsApp sonrası da görünür', () => {
  assert.match(mail, /if \(b\.birim_at && !\(zorla && b\.birim_kanal === 'whatsapp'\)\) return 'gitti';/);
  assert.match(gelen, /\(!t\.birim_at \|\| t\.birim_kanal === 'whatsapp'\) && !!ayar\?\.birim_eposta/);
});

test('B11-01: yanıt, soruyu soran müdür / yöneticiye de ayrı tek seferlik kayıtla gider', () => {
  assert.match(mail, /b\.soran_uid !== b\.alici_uid && b\.soran_uid !== b\.eden_uid/);
  assert.match(mail, /refId: `\$\{notRef\}\|s`/);
});
