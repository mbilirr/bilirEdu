import { test } from 'node:test';
import assert from 'node:assert/strict';
import { veliSekmeleri } from '../src/lib/veliSekme';
import type { VeliOzet } from '../src/lib/veliArama';
import type { Toplanti } from '../src/lib/veliRandevu';

// Aşama 462: Veli İletişimi alt sayfaları (eski iki sıra sekmenin kuralı)
const oz = (p: Partial<VeliOzet>): VeliOzet => ({ ay: '2026-12', bugun: '2026-12-02', ogretmen: null, idare: null, gelen: null, hedefler: [], ...p });
const ogr = { siniflar: '8/A', toplam: 3, gorusuldu: 0, gorusulemedi: 0, aranmadi: 3, bugun_tekrar: 0 };
const idr = { toplam: 3, gorusuldu: 0, sinif: 2, geride: [] };
const top = (tarih: string): Toplanti => ({ id: 't', tarih, durum: 'acik' } as unknown as Toplanti);

test('sınıf öğretmeni: yalnız Sınıfım', () => {
  assert.deepEqual(veliSekmeleri(oz({ ogretmen: ogr }), [], '2026-12-02'), ['sinifim', 'notlar']);
});
test('idare: okul geneli + toplantı; yönlendirme hedefi varsa gelen', () => {
  assert.deepEqual(veliSekmeleri(oz({ idare: idr, hedefler: ['idare'] }), [], '2026-12-02'), ['okul', 'gelen', 'toplanti', 'notlar']);
});
// Aşama 621: masa toplantı günü ve sonraki 7 gün açık
test('toplantı günü ve sonraki 7 gün masa çıkar', () => {
  assert.deepEqual(veliSekmeleri(oz({ ogretmen: ogr }), [top('2026-12-01')], '2026-12-02'), ['sinifim', 'toplanti', 'masa', 'notlar']);
  assert.deepEqual(veliSekmeleri(oz({ ogretmen: ogr }), [top('2026-11-25')], '2026-12-02'), ['sinifim', 'toplanti', 'masa', 'notlar']);
  assert.deepEqual(veliSekmeleri(oz({ ogretmen: ogr }), [top('2026-11-24')], '2026-12-02'), ['sinifim', 'toplanti', 'notlar']);
});
test('özet yok (SQL kurulu değil): yalnız Sınıfım', () => {
  assert.deepEqual(veliSekmeleri(null, [], ''), ['sinifim']);
});
test('görünüm yok ama toplantıya katılıyor: yalnız toplantı', () => {
  assert.deepEqual(veliSekmeleri(oz({}), [top('2026-11-20')], '2026-12-02'), ['toplanti', 'notlar']);
});

// Aşama 621: özet yokken notlar çıkmaz (SQL kurulu değil)
test('özet yok: Toplantı notları yok', () => {
  assert.ok(!veliSekmeleri(null, [], '').includes('notlar'));
});
