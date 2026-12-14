// Aşama 697 (Sistem Hızı B2) + 698: sayfa yenilemede önce açık sayfanın dayandığı listeler, sonra ağır listeler;
// 698: yalnız açık sayfanın okumadığı liste bekler (hiçbir bölüm yavaşlamaz).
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
const temel = govde.slice(govde.indexOf('const temel = Promise.allSettled(['), govde.indexOf('const agir: Array'));
const agir = govde.slice(govde.indexOf('const agir: Array'));

const TEMEL = ['syncTombstonesFromCloud()', 'syncClassesFromSupabase(', 'syncStudentsFromSupabase(', 'syncEtutsFromSupabase(',
  'syncHomeworksFromSupabase(', 'syncTeachersFromSupabase(', 'syncMyTeacherAccess()', 'syncMyKurum()', 'syncStudentBrand()',
  'syncOgrenciBolum()', 'syncPlanWeekStarts()', 'syncStudentNotifications()'];
// Aşama 698: yalnız açık sayfanın okumadığı ağır listeler bekletilir; mesaj ve belge hiç beklemez (menü sayaçları)
const AGIR: Record<string, string> = {
  'syncSubmissionsFromSupabase(': "['teslim']",
  'syncAttendanceFromSupabase(': "['yoklama']",
  'syncGradesFromSupabase(': "['not']",
  'syncQuestionLogsAndTargetsFromSupabase(': "['soru', 'hedef']",
};
const HEMEN = ['syncMessagesFromSupabase(', 'syncTeacherDocumentsFromSupabase('];

test('697: her liste tam eşitlemede yine tam bir kez okunur', () => {
  assert.ok(bas > 0 && temel.length > 100 && agir.length > 100);
  for (const f of [...TEMEL, ...Object.keys(AGIR), ...HEMEN]) assert.equal(govde.split(f).length - 1, 1, f);
});

test('697/698: sayfanın dayandığı listeler hemen; ağır liste yalnız açık sayfa okumuyorsa bekler', () => {
  for (const f of TEMEL) assert.ok(temel.includes(f), f + ' temel grupta olmalı');
  for (const [f, konu] of Object.entries(AGIR)) {
    assert.ok(!temel.includes(f), f + ' temel grupta olmamalı');
    const i = agir.indexOf(f);
    const satir = agir.slice(agir.lastIndexOf('\n', i), agir.indexOf('\n', i));
    assert.ok(satir.includes('konular: ' + konu), f + ' konusu ' + konu);
  }
  for (const f of HEMEN) {
    const i = agir.indexOf(f);
    assert.ok(agir.slice(agir.lastIndexOf('\n', i), i).includes('konular: null'), f + ' hiç beklememeli');
  }
  // bekleyenler: temel + hemen başlayanlar bitince ya da süre dolunca; açık sayfa isterse hemen
  assert.match(agir, /for \(const x of agir\) \(!x\.konular \|\| this\.konuGerekli\(x\.konular\) \? hemen\.push\(x\.f\(\)\) : bekleyen\.push\(x\)\);/);
  assert.match(agir, /Promise\.allSettled\(\[temel, \.\.\.hemen\]\)/);
  assert.match(agir, /\.\.\.bekleyen\.map\(\(x\) => this\.konuSirasi\(x\.konular!, agirBasla\)\.then\(x\.f\)\)/);
});

test('697: ağır grup temel grubu sonsuza dek beklemez; şifreli listeler yine kilidi bekler', () => {
  assert.match(govde, /Promise\.race\(\[\s*Promise\.allSettled\(\[temel, \.\.\.hemen\]\),\s*new Promise<void>\(\(r\) => setTimeout\(r, EsitlemeKatmani\.AGIR_BEKLEME_MS\)\)/);
  assert.match(es, /public static AGIR_BEKLEME_MS = 8000;/);
  for (const f of ['syncAttendanceFromSupabase(', 'syncGradesFromSupabase(', 'syncMessagesFromSupabase('])
    assert.ok(agir.includes('kilitSonra(() => this.' + f), f + ' kilidi beklemeli');
  // yoklama / not 10 dakika kuralı eşitleme başında bir kez sorulur
  assert.match(govde, /const attendanceDue = this\.backgroundDue\('attendance', isBackground\);/);
  assert.match(govde, /const gradesDue = this\.backgroundDue\('grades', isBackground\);/);
});

test('698: açık sayfa bilinmiyorsa (ana sayfa, öğrenci) hiçbir liste beklemez; sayfa geçince bekleyen hemen başlar', () => {
  const k = es.slice(es.indexOf('protected konuSirasi('), es.indexOf('protected konuSirasi(') + 700);
  assert.match(es, /return !this\.acikKonular \|\| konular\.some\(\(k\) => this\.acikKonular!\.has\(k\)\);/);
  assert.match(k, /if \(gerekli\(\)\) return Promise\.resolve\(\);/);
  const a = es.slice(es.indexOf('protected static adrestenKonular()'), es.indexOf('public acikSayfaKonulari('));
  assert.match(a, /if \(p\[0\] !== 'teacher' \|\| !p\[1\] \|\| p\[1\] === 'home'\) return null;/);
  assert.match(es, /public acikSayfaKonulari\(k: ReadonlySet<VeriKonusu> \| null\): void \{\s*this\.acikKonular = k;\s*for \(const f of Array\.from\(this\.konuBekleyenler\)\) f\(\);/);
  const app = fs.readFileSync(path.join(kok, 'src/App.tsx'), 'utf8');
  assert.match(app, /dataService\.acikSayfaKonulari\(authSession && role === 'teacher' && teacherTab !== 'home' \? sayfaKonuRef\.current : null\);/);
});
