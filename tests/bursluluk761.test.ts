// Aşama 761: kayda dönüşüm takibi — süzgeç, özet, telefon bağlantısı, sekme ve yedek sütunları
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KAYIT_DURUMLARI, KAYIT_SUZGECLERI, kayitDurumu, kayitOzeti, kayitSuz, telBag } from '../src/lib/bursluluk/kayit';
import type { BursKayitSatiri } from '../src/lib/bursluluk/tipler';

const a = (x: Partial<BursKayitSatiri>): BursKayitSatiri => ({
  id: 'x', aday_no: '1001', ad_soyad: 'Aday', okul: '', duzey: 5, puan: 10, sira_no: 1, karar_oran: null, sonuc_at: null,
  veli_ad: '', veli_tel: '', kayit_durum: null, kayit_not: '', kayit_at: null, kayit_student_id: null, ogrenci_ad: null, ogrenci_sinif: null, anonim: false, ...x,
});

test('durumlar SQL ile aynı; boş durum "Aranmadı"', () => {
  assert.deepEqual(KAYIT_DURUMLARI.map((d) => d.k), [null, 'gorusuldu', 'kayit_oldu', 'vazgecti']);
  assert.equal(kayitDurumu(null).ad, 'Aranmadı');
  assert.equal(kayitDurumu('kayit_oldu').ad, 'Kayıt oldu');
});

test('süzgeç ve özet: burslu kayıt oranı, bursuz kayıt ayrı, anonim aranmadı sayılmaz', () => {
  const l = [
    a({ id: '1', karar_oran: 100, kayit_durum: 'kayit_oldu' }),
    a({ id: '2', karar_oran: 50, kayit_durum: 'vazgecti' }),
    a({ id: '3', karar_oran: 25 }),
    a({ id: '4', karar_oran: 25, anonim: true }),
    a({ id: '5', karar_oran: 0, kayit_durum: 'kayit_oldu' }),
    a({ id: '6', karar_oran: null }),
  ];
  assert.deepEqual(kayitOzeti(l), { burslu: 4, burslu_kayit: 1, bursuz_kayit: 1, aranmadi: 1, oran: 25 });
  assert.deepEqual(l.filter((x) => kayitSuz(x, 'burslu')).map((x) => x.id), ['1', '2', '3', '4']);
  assert.deepEqual(l.filter((x) => kayitSuz(x, 'aranmadi')).map((x) => x.id), ['3', '4', '6']);
  assert.equal(l.filter((x) => kayitSuz(x, 'hepsi')).length, 6);
  assert.equal(kayitOzeti([a({ karar_oran: 0 })]).oran, null);
  assert.equal(KAYIT_SUZGECLERI[0].k, 'burslu', 'varsayılan görünüm burs kazananlar');
});

test('telefon bağlantısı yalnız rakam ve +', () => {
  assert.equal(telBag('0 (533) 000-00 01'), 'tel:05330000001');
  assert.equal(telBag('+90 533 000 00 01'), 'tel:+905330000001');
  assert.equal(telBag(''), null);
  assert.equal(telBag('12'), null);
});

test('sekme menüde ve sayfada; yedek kayıt sütunlarını okur, 761 yoksa eski sütunlara döner', () => {
  const alt = readFileSync(new URL('../src/components/Layout/altSayfalar.ts', import.meta.url), 'utf8');
  assert.match(alt, /\{ id: 'sonuclar', title: 'Sonuçlar' \}, \/\/ Aşama 758\n\s+\{ id: 'kayit', title: 'Kayıt takibi' \}/);
  const sayfa = readFileSync(new URL('../src/components/Teacher/bursluluk/BurslulukSayfasi.tsx', import.meta.url), 'utf8');
  assert.match(sayfa, /'sonuclar', 'kayit', 'iokbs'/);
  const yedek = readFileSync(new URL('../src/services/maintenanceService.ts', import.meta.url), 'utf8');
  assert.match(yedek, /kayit_durum,kayit_not,kayit_student_id,kayit_at,kayit_veren'/);
  assert.match(yedek, /def\.eskiColumns && e\?\.code === '42703'/);
  assert.doesNotMatch(yedek, /sonuc_kod_ozet/, 'sonuç bağlantı özeti yedeğe girmez');
});
