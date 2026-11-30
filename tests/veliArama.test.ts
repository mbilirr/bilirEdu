import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aramaOzeti,
  aramaSirala,
  aySonunaGun,
  gelecekPazartesi,
  gorusulenSecenekleri,
  gunEkle,
  gunYazi,
  kayitZamani,
  satirDurumu,
  telBaglantisi,
  telKisa,
  type AramaKaydi,
  type AramaOgrenci,
} from '../src/lib/veliArama';

// Aşama 408: aylık veli araması — satır durumu, özet, sıralama, numara ve tarih yardımcıları
const kayit = (k: Partial<AramaKaydi>): AramaKaydi => ({
  id: k.id || Math.random().toString(36).slice(2),
  student_id: 's',
  class_id: 'c',
  ay: '2026-11-01',
  durum: 'gorusuldu',
  gorusulen: 'Anne',
  veli_sira: 0,
  notu: '',
  tekrar_tarihi: null,
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  duzeltilir: false,
  yonlendirme: [],
  ...k,
});
const ogr = (id: string, no: string, kayitlar: AramaKaydi[], class_id = 'c8A'): AramaOgrenci => ({ id, ad: id, no, class_id, veliler: [], kayitlar });
const BUGUN = '2026-11-30';

test('satır durumu: bir kez görüşülünce ay tamam; görüşülemedi tekrar gününe göre', () => {
  assert.equal(satirDurumu(ogr('a', '1', []), BUGUN).tur, 'aranmadi');
  assert.equal(satirDurumu(ogr('a', '1', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: '2026-11-30' })]), BUGUN).tur, 'tekrar_bugun');
  assert.equal(satirDurumu(ogr('a', '1', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: '2026-11-28' })]), BUGUN).tur, 'tekrar_bugun', 'günü geçmiş de bugün sayılır');
  assert.equal(satirDurumu(ogr('a', '1', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: '2026-12-02' })]), BUGUN).tur, 'tekrar');
  // önce görüşüldü, sonra görüşülemedi kaydı girilse de ay tamamdır
  const iki = ogr('a', '1', [kayit({ id: 'g', durum: 'gorusuldu' }), kayit({ id: 'n', durum: 'gorusulemedi', tekrar_tarihi: '2026-12-02' })]);
  assert.deepEqual([satirDurumu(iki, BUGUN).tur, satirDurumu(iki, BUGUN).son?.id], ['gorusuldu', 'g']);
});

test('özet ve sıralama: önce bugün aranacaklar, sonra aranmayanlar; sınıf sırası korunur', () => {
  const list = [
    ogr('gor', '5', [kayit({})]),
    ogr('yarin', '4', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: '2026-12-01' })]),
    ogr('aranmadi2', '12', []),
    ogr('aranmadi1', '3', []),
    ogr('bugun', '9', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: BUGUN })]),
    ogr('b-sinifi', '1', [], 'c8B'),
  ];
  assert.deepEqual(aramaOzeti(list, BUGUN), { toplam: 6, gorusuldu: 1, gorusulemedi: 2, aranmadi: 3, bugun: 1 });
  assert.deepEqual(
    aramaSirala(list, BUGUN, ['c8A', 'c8B']).map((o) => o.id),
    ['bugun', 'aranmadi1', 'aranmadi2', 'yarin', 'gor', 'b-sinifi']
  );
});

test('telefon: tel: bağlantısı +90 ile; ekranda kısaltılmış', () => {
  assert.equal(telBaglantisi('0532 111 22 18'), 'tel:+905321112218');
  assert.equal(telBaglantisi('5321112218'), 'tel:+905321112218');
  assert.equal(telBaglantisi('+90 532 111 22 18'), 'tel:+905321112218');
  assert.equal(telBaglantisi('905321112218'), 'tel:+905321112218');
  assert.equal(telBaglantisi(''), '');
  assert.equal(telBaglantisi('12'), '');
  assert.equal(telKisa('05321112218'), '0532 ••• •• 18');
  assert.equal(telKisa('+905321112218'), '0532 ••• •• 18');
});

test('tarih yardımcıları (Türkiye saati)', () => {
  assert.equal(gunEkle('2026-11-30', 1), '2026-12-01');
  assert.equal(gunEkle('2026-12-31', 1), '2027-01-01');
  assert.equal(gelecekPazartesi('2026-11-30'), '2026-12-07', 'pazartesi gününde bir sonraki pazartesi');
  assert.equal(gelecekPazartesi('2026-12-03'), '2026-12-07');
  assert.equal(gunYazi('2026-12-01'), '1 Aralık Salı');
  assert.equal(aySonunaGun('2026-11-30'), 0);
  assert.equal(aySonunaGun('2026-02-01'), 27);
  assert.equal(kayitZamani('2026-11-30T11:32:00Z'), '30 Kas 14:32');
});

test('kiminle görüşüldü seçenekleri: kayıtlı veliler önce, tekrar yok, en sonda Diğer', () => {
  assert.deepEqual(
    gorusulenSecenekleri([
      { sira: 0, yakinlik: 'Dede', ad: '', tel: '' },
      { sira: 1, yakinlik: 'anne', ad: '', tel: '' },
    ]),
    ['Dede', 'anne', 'Baba', 'Bakıcı', 'Vasi', 'Diğer']
  );
});
