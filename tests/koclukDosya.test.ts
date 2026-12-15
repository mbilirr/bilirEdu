// Aşama 526: koçluk öğrenci dosyası yardımcıları
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aralikSoru, dosyaPlanOzeti, gunAdi, haftaHedefi, odevDurumu, planGunleri, soruSerisi, ymdEkle, type DosyaGorev } from '../src/lib/kocluk';

const g = (id: string, tarih: string, yapildi = false, soru: number | null = null): DosyaGorev => ({ id, tarih, ders: 'Mat', kitap: null, not: null, soru, yapildi: yapildi ? '2026-12-05T10:00:00Z' : null, gonderildi: true, yazan: null });

test('ymdEkle ve gunAdi: ay ve yıl geçişi', () => {
  assert.equal(ymdEkle('2026-12-04', 6), '2026-12-10');
  assert.equal(ymdEkle('2026-12-29', 7), '2027-01-05');
  assert.equal(ymdEkle('2026-12-04', -7), '2026-11-27');
  assert.equal(gunAdi('2026-12-04'), 'Cuma');
});

test('planGunleri: 4–10 Aralık 7 gün, boş gün de var', () => {
  const l = planGunleri({ bas: '2026-12-04', bit: '2026-12-10', plan: [g('a', '2026-12-04'), g('b', '2026-12-06')] });
  assert.equal(l.length, 7);
  assert.deepEqual(l.map((x) => x.gorevler.length), [1, 0, 1, 0, 0, 0, 0]);
});

test('dosyaPlanOzeti: yüzde ve planlı soru', () => {
  assert.deepEqual(dosyaPlanOzeti([g('a', 'x', true, 40), g('b', 'x', false, 20), g('c', 'x', true)]), { toplam: 3, yapilan: 2, oran: 67, soru: 60 });
  assert.deepEqual(dosyaPlanOzeti([]), { toplam: 0, yapilan: 0, oran: 0, soru: 0 });
});

test('haftaHedefi: weeklyTarget ya da targetQuestions; yoksa null', () => {
  assert.equal(haftaHedefi([{ hafta: '2026-12-04', veri: { weeklyTarget: 400 } }]), 400);
  assert.equal(haftaHedefi([{ hafta: '2026-12-04', veri: { targetQuestions: 250 } }]), 250);
  assert.equal(haftaHedefi([{ hafta: '2026-12-04', veri: {} }, { hafta: '2026-11-27', veri: null }]), null);
});

test('soruSerisi: 28 gün eksiksiz, aralikSoru plan haftası', () => {
  const s = soruSerisi([{ t: '2026-12-05', s: 60, d: 0, y: 0, b: 0 }, { t: '2026-12-01', s: 30, d: 0, y: 0, b: 0 }], '2026-12-05');
  assert.equal(s.length, 28);
  assert.equal(s[27].t, '2026-12-05');
  assert.equal(s[0].t, '2026-11-08');
  assert.equal(aralikSoru(s, '2026-12-04', '2026-12-10'), 60);
});

test('odevDurumu: kontrol önce, sonra teslim, sonra tarih', () => {
  assert.equal(odevDurumu({ durum: null, kontrol: 'yapti', son: '2026-12-01' }, '2026-12-05'), 'yapti');
  assert.equal(odevDurumu({ durum: 'on_time', kontrol: null, son: '2026-12-01' }, '2026-12-05'), 'teslim');
  assert.equal(odevDurumu({ durum: null, kontrol: null, son: '2026-12-08' }, '2026-12-05'), 'bekliyor');
  assert.equal(odevDurumu({ durum: null, kontrol: null, son: '2026-12-01' }, '2026-12-05'), 'yapmadi');
  assert.equal(odevDurumu({ durum: null, kontrol: 'gelmedi', son: '2026-12-08' }, '2026-12-05'), 'gelmedi'); // Aşama 709: Gelmedi ayrı (B16-03)
});
