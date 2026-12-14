// Aşama 697 (Sistem Hızı B2): sayfa yenilemede önce açık sayfanın dayandığı listeler, sonra ağır listeler.
// Okunan veri aynı kalır; yalnız başlama sırası değişir. Süre tarayıcıda ölçüldü (denetim/sistem-hizi-olcum).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const es = fs.readFileSync(path.join(kok, 'src/services/veri/esitleme.ts'), 'utf8');
const bas = es.indexOf('protected async runFullSync(isBackground: boolean)');
const govde = es.slice(bas, es.indexOf('this.lastFullSyncAt = Date.now();', bas));
const temel = govde.slice(govde.indexOf('const temel = Promise.allSettled(['), govde.indexOf('const agirBasla'));
const agir = govde.slice(govde.indexOf('const agirSonra'));

const TEMEL = ['syncTombstonesFromCloud()', 'syncClassesFromSupabase(', 'syncStudentsFromSupabase(', 'syncEtutsFromSupabase(',
  'syncHomeworksFromSupabase(', 'syncTeachersFromSupabase(', 'syncMyTeacherAccess()', 'syncMyKurum()', 'syncStudentBrand()',
  'syncOgrenciBolum()', 'syncPlanWeekStarts()', 'syncStudentNotifications()'];
const AGIR = ['syncSubmissionsFromSupabase(', 'syncAttendanceFromSupabase(', 'syncGradesFromSupabase(', 'syncMessagesFromSupabase(',
  'syncQuestionLogsAndTargetsFromSupabase(', 'syncTeacherDocumentsFromSupabase('];

test('697: her liste tam eşitlemede yine tam bir kez okunur', () => {
  assert.ok(bas > 0 && temel.length > 100 && agir.length > 100);
  for (const f of [...TEMEL, ...AGIR]) assert.equal(govde.split(f).length - 1, 1, f);
});

test('697: sayfanın dayandığı listeler hemen, ağır listeler temel gruptan sonra başlar', () => {
  for (const f of TEMEL) assert.ok(temel.includes(f), f + ' temel grupta olmalı');
  for (const f of AGIR) {
    assert.ok(!temel.includes(f), f + ' temel grupta olmamalı');
    assert.match(agir, new RegExp('agirSonra\\(\\(\\) => (kilitSonra\\(\\(\\) => )?this\\.' + f.replace('(', '\\(')), f);
  }
});

test('697: ağır grup temel grubu sonsuza dek beklemez; şifreli listeler yine kilidi bekler', () => {
  assert.match(govde, /Promise\.race\(\[\s*temel,\s*new Promise<void>\(\(r\) => setTimeout\(r, EsitlemeKatmani\.AGIR_BEKLEME_MS\)\)/);
  assert.match(es, /public static AGIR_BEKLEME_MS = 3000;/);
  for (const f of ['syncAttendanceFromSupabase(', 'syncGradesFromSupabase(', 'syncMessagesFromSupabase('])
    assert.ok(agir.includes('kilitSonra(() => this.' + f), f + ' kilidi beklemeli');
  // yoklama / not 10 dakika kuralı eşitleme başında bir kez sorulur
  assert.match(govde, /const attendanceDue = this\.backgroundDue\('attendance', isBackground\);/);
  assert.match(govde, /const gradesDue = this\.backgroundDue\('grades', isBackground\);/);
});
