// Aşama 711: büyük kurumda ödev verisi (B21-01/02/03, B5-03). Kaynak metni denetimleri (eşitleme katmanı tarayıcıya bağlı).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const oku = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('öğretmen / idare: teslimlerin yalnız durum sütunları ve bu yıl', () => {
  const s = oku('../src/services/veri/esitleme.ts');
  const hafif = /TESLIM_HAFIF =\s*'([^']+)'/.exec(s)?.[1] || '';
  for (const c of ['id', 'homework_id', 'student_id', 'status', 'check_status', 'updated_at', 'ogrenci_teslim_at', 'kontrol_at']) assert.ok(hafif.split(',').includes(c), c);
  for (const c of ['notes', 'resources', 'attachment_link']) assert.ok(!hafif.split(',').includes(c), c);
  assert.ok(/teslimHafifYok = true/.test(s), 'sql/708 yoksa eski yol');
  assert.ok(/odevPenceresi\(\)/.test(s) && /teslimPenceresi\(\)/.test(s));
  assert.ok(/role === 'student' \|\| this\.gecmisYillarAcik\) return undefined/.test(s), 'öğrenci ve geçmiş yıllar açıkken pencere yok');
  assert.ok(/id\.like\.\\\\_\\\\_\*/.test(s), 'sistem satırları (silinenler listesi) pencereye takılmaz');
  assert.ok(/syncHomeworksFromSupabase\(false\);\s*await this\.syncSubmissionsFromSupabase\(false\)/.test(s), 'Geçmiş yıllar ödevleri de indirir');
});

test('teslim penceresi ayrıntıyı açılınca okur; liste düğmesi gerçek teslime bakar', () => {
  const m = oku('../src/components/Teacher/SubmissionViewModal.tsx');
  assert.ok(/teslimAyrintisiniGetir/.test(m));
  assert.ok(/sub\.ayrintiYok \? ogrenciTeslimEtti\(sub\)/.test(m));
});

test('form: seçim hesabı tuşta yeniden yapılmaz', () => {
  const f = oku('../src/components/Teacher/FormParts.tsx');
  assert.ok(/export const StudentPicker = React\.memo\(StudentPickerIc\)/.test(f));
  const h = oku('../src/components/Teacher/HomeworkFormModal.tsx');
  assert.ok(!/classStudents\.some\(/.test(h));
});
