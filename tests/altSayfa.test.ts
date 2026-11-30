// Aşama 448: menüden alt sayfa isteği (useHistoryState ortak deposu)
import { test } from 'node:test';
import assert from 'node:assert/strict';

// tarayıcı yok: olay ve geçmiş için küçük bir taklit
const w = new EventTarget() as EventTarget & { history: { state: unknown; pushState: () => void; replaceState: () => void } };
w.history = { state: null, pushState: () => undefined, replaceState: () => undefined };
(globalThis as unknown as { window: unknown }).window = w;

const { altSayfaIste, guncelDeger } = await import('../src/lib/useHistoryState');

test('istek, sayfa açılana kadar bekler ve güncel değer olarak görünür', () => {
  assert.equal(guncelDeger('students.tab'), undefined);
  altSayfaIste('students.tab', 'classes');
  assert.equal(guncelDeger('students.tab'), 'classes');
});

test('istek açık sayfaya olayla duyurulur', () => {
  let duyulan: string | null = null;
  w.addEventListener('edu-ui-state', (e) => {
    duyulan = (e as CustomEvent<string>).detail;
  });
  altSayfaIste('hw.tab', 'plan');
  assert.equal(duyulan, 'hw.tab');
  assert.equal(guncelDeger('hw.tab'), 'plan');
});
