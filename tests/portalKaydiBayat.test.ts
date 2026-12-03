// Aşama 473b: geçersiz kalan portal seçimi sekmeden silinir (kurumTanimlari.portalKaydiBayatMi)
import test from 'node:test';
import assert from 'node:assert/strict';
import { portalKaydiBayatMi } from '../src/services/kurumTanimlari';

test('portal geçerliyse kayıt silinmez', () => {
  assert.equal(portalKaydiBayatMi('ogretmen', 'teacher', true), false);
  assert.equal(portalKaydiBayatMi('yonetici', 'teacher', true), false);
});

test('portal kalmadı ve kurum bilgisi geldiyse kayıt silinir (rol alındı, rol yetkileri kapandı)', () => {
  assert.equal(portalKaydiBayatMi(null, 'teacher', true), true);
});

test('kurum bilgisi gelmeden silinmez (sayfa yenilemesinde seçim kaybolmaz)', () => {
  assert.equal(portalKaydiBayatMi(null, 'teacher', false), false);
});

test('öğretmen oturumu değilse dokunulmaz', () => {
  assert.equal(portalKaydiBayatMi(null, 'student', true), false);
  assert.equal(portalKaydiBayatMi(null, undefined, true), false);
});
