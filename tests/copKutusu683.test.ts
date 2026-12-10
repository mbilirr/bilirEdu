// Aşama 683: kalıcı silme yazılı onayı ve arşiv süresi
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { onayEslesir, arsivGunu, arsivSuresiDoldu, TOPLU_ONAY, ARSIV_GUN } = await import('../src/lib/silmeOnayi');

test('ad yazılmadan onay yok; harf büyüklüğü, Türkçe İ/ı ve boşluk fark etmez', () => {
  assert.equal(onayEslesir('', 'Ayşe Işık'), false);
  assert.equal(onayEslesir('Ayşe', 'Ayşe Işık'), false);
  assert.equal(onayEslesir('  ayşe   ışık ', 'Ayşe Işık'), true);
  assert.equal(onayEslesir('AYŞE IŞIK', 'Ayşe Işık'), true);
  assert.equal(onayEslesir('ali', 'Ali İnce'), false);
  assert.equal(onayEslesir('ali ince', 'Ali İnce'), true);
});

test('toplu silmede SİL; beklenen boşsa onay gerekmez', () => {
  assert.equal(onayEslesir('sil', TOPLU_ONAY), true);
  assert.equal(onayEslesir('SIL', TOPLU_ONAY), false); // noktasız I başka harf
  assert.equal(onayEslesir('', ''), true);
  assert.equal(onayEslesir('x', undefined), true);
});

test('arşiv günü ve 30 gün sınırı', () => {
  const simdi = Date.parse('2026-12-10T12:00:00Z');
  assert.equal(ARSIV_GUN, 30);
  assert.equal(arsivGunu('2026-12-10T08:00:00Z', simdi), 0);
  assert.equal(arsivGunu('2026-11-10T12:00:00Z', simdi), 30);
  assert.equal(arsivSuresiDoldu('2026-11-10T12:00:00Z', simdi), true);
  assert.equal(arsivSuresiDoldu('2026-11-11T12:00:01Z', simdi), false);
  assert.equal(arsivGunu(null, simdi), null);
  assert.equal(arsivSuresiDoldu('bozuk', simdi), false);
});
