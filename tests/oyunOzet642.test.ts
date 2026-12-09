// Aşama 642: Oyunlar özetleri (Oyunlarım kartları, katılım, okul özeti, soru/kazanım analizi)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cevapOzeti, haftaBasi, kalanGun, katilimHaritasi, okulOzeti, oyunlarimOzeti, type KatilimSatiri, type OzetOyun } from '../src/lib/oyunOzet';

const simdi = new Date('2026-12-09T10:00:00'); // çarşamba
const oyun = (id: string, classId: string, olusturan: string, gunSonra: number, kapali = false): OzetOyun => ({
  id,
  classId,
  classAd: classId,
  olusturan,
  olusturanAd: olusturan === 't1' ? 'Ayşe Kaya' : 'Murat Demir',
  bitis: new Date(simdi.getTime() + gunSonra * 86400000).toISOString(),
  kapaliAt: kapali ? '2026-12-08T00:00:00Z' : null,
});
const satir = (oyunId: string, studentId: string, bitti: boolean, dogru: number, toplam: number, baslangic = '2026-12-08T09:00:00'): KatilimSatiri => ({ oyunId, studentId, bitti, dogru, toplam, baslangic: new Date(baslangic).toISOString() });
const mevcut = (c: string) => ({ '7A': 26, '6B': 20 })[c as '7A'] || 0;

test('haftaBasi pazartesi 00:00', () => {
  const h = haftaBasi(simdi);
  assert.equal(h.getDay(), 1);
  assert.equal(h.getDate(), 7);
  assert.equal(h.getHours(), 0);
});

test('katılım haritası: biten ve süren ayrı, başarı yalnız bitenden', () => {
  const m = katilimHaritasi([satir('a', 's1', true, 8, 10), satir('a', 's2', false, 3, 4), satir('a', 's3', true, 2, 10)]);
  assert.deepEqual(m.get('a'), { bitti: 2, suruyor: 1, dogru: 10, toplam: 20 });
});

test('Oyunlarım kartları: açık oyun, bu hafta oynayan, başarı, oynamayan', () => {
  const oyunlar = [oyun('a', '7A', 't1', 2), oyun('b', '6B', 't1', 5), oyun('c', '7A', 't1', -3), oyun('d', '6B', 't1', 4, true)];
  const satirlar = [
    satir('a', 's1', true, 8, 10),
    satir('a', 's2', false, 1, 2),
    satir('b', 'x1', true, 5, 10),
    satir('c', 's1', true, 7, 10, '2026-11-20T09:00:00'), // geçen ay: haftaya sayılmaz
  ];
  const o = oyunlarimOzeti(oyunlar, satirlar, mevcut, simdi);
  assert.equal(o.acik, 2);
  assert.equal(o.enYakinBitis, oyunlar[0].bitis);
  assert.equal(o.haftaOynayan, 3);
  assert.equal(o.haftaSinif, 2);
  assert.equal(o.haftaMevcut, 46);
  assert.equal(o.basari, Math.round((20 / 30) * 100));
  assert.equal(o.bitenDeneme, 3);
  assert.equal(o.oynamayan, 26 - 2 + (20 - 1)); // yalnız açık oyunlar, süren de başlamış sayılır
});

test('başka öğretmenin satırı kartlara karışmaz', () => {
  const o = oyunlarimOzeti([oyun('a', '7A', 't1', 2)], [satir('a', 's1', true, 5, 10), satir('zz', 's9', true, 10, 10)], mevcut, simdi);
  assert.equal(o.basari, 50);
  assert.equal(o.haftaOynayan, 1);
});

test('okul özeti: öğretmene ve sınıfa göre katılım ve başarı', () => {
  const oyunlar = [oyun('a', '7A', 't1', 2), oyun('b', '6B', 't1', 5), oyun('c', '7A', 't2', 1)];
  const satirlar = [satir('a', 's1', true, 8, 10), satir('a', 's2', true, 6, 10), satir('b', 'x1', true, 5, 10), satir('c', 's1', true, 3, 10), satir('c', 's3', false, 1, 1)];
  const z = okulOzeti(oyunlar, satirlar, mevcut);
  assert.equal(z.oyun, 3);
  assert.equal(z.ogretmen, 2);
  assert.equal(z.katilanOgrenci, 4);
  assert.equal(z.cevaplanan, 41);
  assert.equal(z.basari, Math.round((22 / 40) * 100));
  const ayse = z.ogretmenler.find((x) => x.anahtar === 't1')!;
  assert.equal(ayse.oyun, 2);
  assert.equal(ayse.katilim, Math.round((3 / 46) * 100));
  assert.equal(ayse.basari, Math.round((19 / 30) * 100));
  const a7 = z.siniflar.find((x) => x.anahtar === '7A')!;
  assert.equal(a7.oyun, 2);
  assert.equal(a7.katilim, Math.round((3 / 52) * 100));
  assert.equal(z.siniflar[0].ad, '6B'); // sınıflar ada göre
});

test('okul özeti boş', () => {
  const z = okulOzeti([], [], mevcut);
  assert.equal(z.basari, null);
  assert.equal(z.ogretmenler.length, 0);
});

test('cevap özeti: en çok yanlış yapılan soru ve en zayıf kazanım üstte, süre ortalaması', () => {
  const c = cevapOzeti([
    { soruId: 'q1', kazanim: 'F.7.3.1', dogru: true, sureMs: 10000 },
    { soruId: 'q1', kazanim: 'F.7.3.1', dogru: true, sureMs: 12000 },
    { soruId: 'q2', kazanim: 'F.7.3.2', dogru: false, sureMs: 20000 },
    { soruId: 'q2', kazanim: 'F.7.3.2', dogru: true, sureMs: 0 },
    { soruId: null, kazanim: null, dogru: false, sureMs: 0 },
  ]);
  assert.deepEqual(c.sorular.map((s) => s.soruId), ['q2', 'q1']);
  assert.deepEqual(c.kazanimlar.map((k) => k.kod), ['F.7.3.2', 'F.7.3.1']);
  assert.equal(c.ortSureSn, 14);
  assert.equal(cevapOzeti([]).ortSureSn, null);
});

test('kalan gün yazısı', () => {
  assert.equal(kalanGun(new Date(simdi.getTime() + 3 * 3600000).toISOString(), simdi), 'bugün kapanıyor');
  assert.equal(kalanGun(new Date(simdi.getTime() + 2.5 * 86400000).toISOString(), simdi), '2 gün kaldı');
  assert.equal(kalanGun(new Date(simdi.getTime() - 1000).toISOString(), simdi), '');
});
