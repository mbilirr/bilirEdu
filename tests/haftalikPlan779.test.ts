// Aşama 779: Haftalık Plan (sürükle-bırak, Seç, toplu sil/düzenle, yapılmayanları aktar) ve plan sonuç maili zamanı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { yapilmayanGorevler } from '../src/lib/planAktar';
import type { PlanItem } from '../src/services/studyPlanService';

const oku = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const it = (o: Partial<PlanItem>): PlanItem =>
  ({ id: 'x', planId: 'p', studentId: 's', weekStart: '2026-12-18', day: 0, subject: 'Matematik', book: '', note: '', position: 0, createdByName: '', doneAt: null, questionCount: 10, sentAt: '2026-12-18T06:00:00Z', createdBy: 'u', mailedAt: null, kaynakGorev: null, ...o }) as PlanItem;

test('yapılmayan görevler: kitapsız görev de aktarılır; yapılan, gönderilmemiş, sınıf planı ve yetkisiz ders aktarılmaz', () => {
  const l = [
    it({ id: 'a' }),
    it({ id: 'b', book: 'Kitap' }),
    it({ id: 'c', doneAt: '2026-12-18T10:00:00Z' }),
    it({ id: 'd', sentAt: null }),
    it({ id: 'e', kaynakGorev: 'g1' }),
    it({ id: 'f', subject: 'Türkçe' }),
  ];
  assert.deepEqual(
    yapilmayanGorevler(l, (s) => s === 'Matematik').map((i) => i.id),
    ['a', 'b']
  );
});

test('sonuç maili: son günden sonraki gün 08:00, bütün gönderim grupları taranır, grubu olmayan plana grup açılır', () => {
  const m = oku('api/mail.js');
  assert.match(m, /const PLAN_REPORT_MINUTE = 8 \* 60;/);
  assert.match(m, /const lastDate = addDaysYmd\(g\.week_start, 6\);/);
  assert.match(m, /const raporGunu = addDaysYmd\(lastDate, 1\);/);
  assert.doesNotMatch(m, /or=\(mail_students\.is\.true,mail_parents\.is\.true\)/);
  assert.match(m, /async function grupsuzPlanlariGrupla\(/);
  assert.match(m, /group_id=is\.null/);
  // öğrenciye e-posta gitmediyse rapor yok kuralı kalktı
  assert.doesNotMatch(m, /!live\.some\(\(p\) => p\.mailed_at\) && !g\.mail_parents/);
});

test('düzenleyici: sürükle-bırak ve Seç yalnız düzenlenebilir görevde', () => {
  const s = oku('src/components/Teacher/PlanHaftaDuzenleyici.tsx');
  assert.match(s, /const tasinir = !!onTasi && g\.editable && !secim;/);
  assert.match(s, /const sec = secim && g\.editable;/);
  assert.match(s, /gorevler\.filter\(\(g\) => g\.editable\)/);
  for (const f of ['src/components/Teacher/StudyPlanManager.tsx', 'src/components/Teacher/SinifPlani.tsx']) {
    const t = oku(f);
    assert.match(t, /onTasi=/, f);
    assert.match(t, /onTopluSil=/, f);
    assert.match(t, /onTopluDuzenle=/, f);
  }
});

test('yapılan görev gri (ders rengi çekilir)', () => {
  const s = oku('src/components/Teacher/StudyPlanManager.tsx');
  assert.match(s, /style=\{it\.doneAt \? undefined : dersStil\(it\.subject\)\}/);
});
