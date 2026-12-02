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
  assert.deepEqual(veliSekmeleri(oz({ ogretmen: ogr }), [], '2026-12-02'), ['sinifim']);
});
test('idare: okul geneli + toplantı; yönlendirme hedefi varsa gelen', () => {
  assert.deepEqual(veliSekmeleri(oz({ idare: idr, hedefler: ['idare'] }), [], '2026-12-02'), ['okul', 'gelen', 'toplanti']);
});
test('toplantı günü ve ertesi gün masa çıkar', () => {
  assert.deepEqual(veliSekmeleri(oz({ ogretmen: ogr }), [top('2026-12-01')], '2026-12-02'), ['sinifim', 'toplanti', 'masa']);
  assert.deepEqual(veliSekmeleri(oz({ ogretmen: ogr }), [top('2026-11-20')], '2026-12-02'), ['sinifim', 'toplanti']);
});
test('özet yok (SQL kurulu değil): yalnız Sınıfım', () => {
  assert.deepEqual(veliSekmeleri(null, [], ''), ['sinifim']);
});
test('görünüm yok ama toplantıya katılıyor: yalnız toplantı', () => {
  assert.deepEqual(veliSekmeleri(oz({}), [top('2026-11-20')], '2026-12-02'), ['toplanti']);
});
