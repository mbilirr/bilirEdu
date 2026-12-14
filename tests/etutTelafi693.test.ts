// Aşama 693: tarayıcıdan gitmeyen "yeni etüt" e-postasının zamanlayıcıyla telafisi (api/_etutMail.js)
import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error: düz JavaScript sunucu dosyası
import { anindaTelafiAdayi } from '../api/_etutMail.js';

const NOW = Date.parse('2026-12-14T07:20:00Z'); // 10:20 İstanbul
const DK = 10 * 60 + 20;
const ctx = (kayitli: string[] = []) => ({ nowMs: NOW, nowMinutes: DK, kayitliIdler: new Set(kayitli) });
const etut = (o: Record<string, unknown> = {}) => ({
  id: 'e1',
  anindaMail: true,
  mailMode: '',
  createdAt: '2026-12-14T07:07:00Z', // 13 dk önce
  time: '15:15',
  duration: 40,
  ...o,
});

test('tarayıcı ulaşamadıysa aday', () => assert.equal(anindaTelafiAdayi(etut(), ctx()), true));
test('e-posta kaydı varsa (tarayıcı ulaştı) aday değil', () => assert.equal(anindaTelafiAdayi(etut(), ctx(['e1'])), false));
test('e-posta gönder seçilmediyse aday değil', () => assert.equal(anindaTelafiAdayi(etut({ anindaMail: false }), ctx()), false));
test('eski etüt (işaretsiz) aday değil', () => assert.equal(anindaTelafiAdayi(etut({ anindaMail: undefined }), ctx()), false));
test('zamanlı / kapalı etüt aday değil', () => {
  assert.equal(anindaTelafiAdayi(etut({ mailMode: 'scheduled' }), ctx()), false);
  assert.equal(anindaTelafiAdayi(etut({ mailMode: 'off' }), ctx()), false);
});
test('3 dakikadan yeni: tarayıcıya pay', () => assert.equal(anindaTelafiAdayi(etut({ createdAt: '2026-12-14T07:18:30Z' }), ctx()), false));
test('2 saatten eski: toplu eski e-posta yok', () => assert.equal(anindaTelafiAdayi(etut({ createdAt: '2026-12-14T05:00:00Z' }), ctx()), false));
test('bitmiş etüde gitmez', () => assert.equal(anindaTelafiAdayi(etut({ time: '09:00', duration: 40 }), ctx()), false));
test('süren etüde gider', () => assert.equal(anindaTelafiAdayi(etut({ time: '10:00', duration: 40 }), ctx()), true));
test('tarih okunamazsa aday değil', () => assert.equal(anindaTelafiAdayi(etut({ createdAt: null }), ctx()), false));
