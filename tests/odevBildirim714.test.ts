// Aşama 714: ödev H paketi — veliye gönderim onayı ve tekrar koruması (B4-01/02), son teslim bildirimi (B14-03),
// veli kartında tüm ödevler (B15-07), yedek (B20-02/03)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(p, 'utf8');

test('veliye gönder: onaysız gönderim yok, seçim değişince onay düşer', () => {
  const s = oku('src/components/Teacher/odevler/VeliyeGonder.tsx');
  assert.match(s, /if \(!onayBekliyor\) \{\s*setOnayBekliyor\(true\);\s*return;/);
  assert.match(s, /Evet, gönder/);
  assert.match(s, /onChangeCapture=\{\(\) => setOnayBekliyor\(false\)\}/);
});

test('tekrar koruması sonuç + kanal + alıcı türü başına', () => {
  const s = oku('api/mail.js');
  assert.match(s, /gitmemis\(sid, liste, 'sms', role\)/);
  assert.match(s, /gitmemis\(sid, liste, 'eposta', a\.role\)/);
  assert.match(s, /on_conflict=homework_id,student_id,durum,kanal\$\{aliciVar \? ',alici' : ''\}/);
  assert.match(s, /refId: `\$\{hw\.id\}@\$\{tomorrow\}`/);
});

test('veli sayfası: kalan ödevler açılır listede', async () => {
  const s = oku('api/_veli.js');
  assert.match(s, /kalan: list\.slice\(3, 40\)/);
  assert.match(s, /<details class="dahasi"><summary>/);
});

test('son teslim değişince bildirim, hatırlatma anahtarında tarih', () => {
  const p = oku('api/push.js');
  assert.match(p, /case 'homework-due-changed'/);
  assert.match(p, /dedupe: `\$\{c\.key\}:\$\{hw\.id\}:\$\{c\.day\}`/);
  assert.match(oku('src/services/veri/odevEtut.ts'), /bildirimGonder\('push', 'homework-due-changed'/); // Aşama 717: bildirim kutusundan
});

test('yedek: veli gönderim kaydı listede, dosya notu görünür', () => {
  assert.match(oku('src/services/maintenanceService.ts'), /table: 'odev_veli_gonderim'/);
  assert.match(oku('src/components/Admin/AdminMaintenancePanel.tsx'), /Ödev ve teslim dosyaları \(PDF, fotoğraf\) arşive girmez/);
});
