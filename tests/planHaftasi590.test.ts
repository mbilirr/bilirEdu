import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enYakinPlanHaftasi, yondekiPlanHaftasi } from '../src/lib/planHaftasi';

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

// Aşama 593: hafta ileri / geri — planın başlangıç günü farklı olsa da o haftanın planı
test('ileri: Pazar planından sonraki Cuma planına', () => {
  assert.equal(yondekiPlanHaftasi(['2026-11-29', '2026-12-04'], '2026-11-29', 1), '2026-12-04');
});
test('geri: Pazar planından Ekim Pazartesi planına (6 gün içinde)', () => {
  assert.equal(yondekiPlanHaftasi(['2026-10-26'], '2026-11-01', -1), '2026-10-26');
});
test('yakın olan seçilir; aynı plana takılmaz; 6 günden uzak plan seçilmez', () => {
  assert.equal(yondekiPlanHaftasi(['2026-12-05', '2026-12-07'], '2026-11-29', 1), '2026-12-07'); // eşit uzaklık: ileri yöndeki
  assert.equal(yondekiPlanHaftasi(['2026-11-29'], '2026-11-29', 1), null);
  assert.equal(yondekiPlanHaftasi(['2026-12-20'], '2026-11-29', 1), null);
  assert.equal(yondekiPlanHaftasi(['2026-11-23', '2026-11-21'], '2026-11-29', -1), '2026-11-21'); // 22'ye eşit uzak: geri yöndeki
});
