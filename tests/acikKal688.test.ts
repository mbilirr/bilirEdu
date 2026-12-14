// Aşama 688 (Sistem Hızı B1 + B6): "Bu cihazda açık kal" ile yeni sekmede açılış.
// - Öğretmen kaydı bir kez okunur (eskiden durum + bütün satır: iki istek).
// - Oturum sekmeye yazılır yazılmaz kurum / yetki / bölüm okumaları başlatılır (açılış eşitlemesi oturumsuz başlamıştı).
// Davranış tarayıcıda ölçüldü (denetim/sistem-hizi-olcum); burada akışın sırası ve kapıları korunur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const oku = (p: string) => fs.readFileSync(path.join(kok, p), 'utf8');
const gecis = oku('src/lib/kurumGecis.ts');
const govde = gecis.slice(gecis.indexOf('export async function acikKalDevam'), gecis.indexOf('const PERDE_ID'));

test('688: açık kal açılışında öğretmen kaydı bir kez okunur', () => {
  assert.ok(govde.length > 200, 'acikKalDevam bulunamadı');
  assert.equal((govde.match(/from\('teachers'\)/g) || []).length, 1);
  assert.ok(!/teacherOfAuth\(/.test(govde), 'ikinci okuma (teacherOfAuth) kalmamalı');
  assert.match(govde, /teacherFromRow\(authUser, row\)/);
});

test('688: askıdaki / onaysız / kaydı olmayan hesap yine cihazdan çıkar, bağlantı hatası giriş ekranına döner', () => {
  assert.match(govde, /if \(error\) return;/);
  assert.match(govde, /if \(!row \|\| \(row\.status && row\.status !== 'approved'\)\) return void \(await kapat\(\)\);/);
});

test('688: oturum yazıldıktan HEMEN sonra kurum/yetki/bölüm okuması başlar; yenilemede (oturum varken) çalışmaz', () => {
  const yaz = govde.indexOf('window.sessionStorage.setItem(AUTH_KEY');
  const tetik = govde.indexOf('dataService.oturumSonradanYazildi()');
  assert.ok(yaz > 0 && tetik > yaz, 'tetik, oturum yazıldıktan sonra olmalı');
  assert.ok(govde.indexOf('if (window.sessionStorage.getItem(AUTH_KEY)) return;') < yaz, 'sayfa yenilemesi erken dönmeli');
});

test('688: oturumSonradanYazildi şifreli girişteki eşitlemenin oturum isteyen okumalarını çalıştırır', () => {
  const es = oku('src/services/veri/esitleme.ts');
  const i = es.indexOf('public oturumSonradanYazildi(): void {');
  assert.ok(i > 0);
  const g = es.slice(i, es.indexOf('\n  }\n', i));
  for (const f of ['this.authCache = null', 'syncMyTeacherAccess()', 'syncMyKurum()', 'syncStudentBrand()', 'syncOgrenciBolum()', 'syncStudentNotifications()'])
    assert.ok(g.includes(f), f + ' eksik');
  // tam eşitlemeyi yeniden başlatmaz, bekleyen kayıtlara ve aralık kurallarına dokunmaz
  assert.ok(!/fullSyncInFlight|lastFullSyncAt|revalidateAndSyncAll/.test(g));
});
