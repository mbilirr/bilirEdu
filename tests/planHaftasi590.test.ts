import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enYakinPlanHaftasi } from '../src/lib/planHaftasi';

// Aşama 590: öğrenci / sınıf seçilince açılacak hafta: bugünü kapsayan (en geç başlayan), yoksa en yakın gelecek
test('bugünü kapsayan plan, başlangıç günü farklı olsa da bulunur', () => {
  assert.equal(enYakinPlanHaftasi(['2026-12-02'], '2026-12-07'), '2026-12-02'); // Çarşamba başlangıçlı
});
test('birden çok kapsayan varsa en geç başlayan', () => {
  assert.equal(enYakinPlanHaftasi(['2026-12-01', '2026-12-05', '2026-12-05'], '2026-12-07'), '2026-12-05');
});
test('kapsayan yoksa en yakın gelecek plan', () => {
  assert.equal(enYakinPlanHaftasi(['2026-12-20', '2026-12-10'], '2026-12-07'), '2026-12-10');
});
test('kapsayan gelecekten önce gelir; biten plan açılmaz', () => {
  assert.equal(enYakinPlanHaftasi(['2026-12-09', '2026-12-04'], '2026-12-07'), '2026-12-04');
  assert.equal(enYakinPlanHaftasi(['2026-11-30'], '2026-12-07'), null);
  assert.equal(enYakinPlanHaftasi(['bozuk', ''], '2026-12-07'), null);
});
