// Aşama 754: giriş belgesi PDF'i, karekod biçimi, kapı / imza listesi ve belge sırası
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { belgeKodu, girisBelgesiPdf, kuralMaddeleri, salonListesiPdf, type BelgeSinav } from '../src/lib/bursluluk/belgePdf';
import { VARSAYILAN_KURALLAR, adaySinifi, belgeSirasi, dosyaAdi } from '../src/lib/bursluluk/tipler';

const sinav: BelgeSinav = {
  id: '0a1b2c3d-1111-2222-3333-444455556666',
  ad: 'Bursluluk Sınavı 2027',
  yil: '2026-2027',
  tarih: '2027-01-17',
  saat: '10:00:00',
  sure_dk: 100,
  bina: 'Örnek Kampüs',
  kurallar: VARSAYILAN_KURALLAR,
  valilik_tarih: '2026-12-12',
  valilik_sayi: 'E-1',
  bursluluk: true,
};
const aday = (i: number) => ({ aday_no: String(1001 + i), ad_soyad: `Aday Örnek ${i}`, okul: 'Çınar OO', sinif: '6. sınıf', salon: 'S-1', sira: i + 1 });
const sayfaSayisi = (b: ArrayBuffer) => (Buffer.from(b).toString('latin1').match(/\/Type \/Page\b/g) || []).length;

test('belgeKodu: SQL burs_yoklama_no ile aynı biçim (BURS:<8 onaltılık>:<aday no>), kişisel bilgi yok', () => {
  const k = belgeKodu(sinav.id as string, '1001');
  assert.equal(k, 'BURS:0A1B2C3D:1001');
  assert.match(k, /^BURS:[0-9A-F]{8}:\d{1,9}$/);
});

test('kuralMaddeleri: madde işaretleri ve boş satırlar atılır, en çok 8 madde', () => {
  assert.deepEqual(kuralMaddeleri('- Bir\n\n• İki\n3) Üç\n  4. Dört  '), ['Bir', 'İki', 'Üç', 'Dört']);
  assert.equal(kuralMaddeleri(Array.from({ length: 12 }, (_, i) => `m${i}`).join('\n')).length, 8);
  assert.deepEqual(kuralMaddeleri(''), []);
});

test('girisBelgesiPdf: tek aday A5 tek sayfa; beş aday A4 yatayda iki belge → 3 sayfa', async () => {
  const k = { ad: 'Örnek Özel Ortaokulu', logo: '' };
  const tek = (await girisBelgesiPdf(sinav, [aday(0)], k)) as ArrayBuffer;
  assert.equal(sayfaSayisi(tek), 1);
  assert.match(Buffer.from(tek).toString('latin1'), /\/MediaBox \[0 0 419\.5\d* 595\.2\d*\]/, 'A5 dikey');
  const bes = (await girisBelgesiPdf(sinav, [0, 1, 2, 3, 4].map(aday), k)) as ArrayBuffer;
  assert.equal(sayfaSayisi(bes), 3);
  assert.match(Buffer.from(bes).toString('latin1'), /\/MediaBox \[0 0 841\.8\d* 595\.2\d*\]/, 'A4 yatay');
  assert.equal(await girisBelgesiPdf(sinav, [], k), undefined, 'boş listede PDF yok');
});

test('girisBelgesiPdf: kurum içi belge (karekodsuz, bursluluk satırı yok) da üretilir', async () => {
  const b = (await girisBelgesiPdf({ ...sinav, id: undefined, bursluluk: false, valilik_tarih: null }, [aday(0), aday(1)], { ad: 'X', logo: '' })) as ArrayBuffer;
  assert.equal(sayfaSayisi(b), 1);
});

test('salonListesiPdf: her salon yeni sayfada (kapı ve imza listesi)', async () => {
  const salonlar = [
    { ad: 'S-1', gozetmen: 'A. Örnek', adaylar: [aday(0), aday(1)] },
    { ad: 'S-2', gozetmen: '', adaylar: [aday(2)] },
  ];
  for (const tur of ['kapi', 'imza'] as const) {
    const b = (await salonListesiPdf(tur, sinav, salonlar, { ad: 'X', logo: '' })) as ArrayBuffer;
    assert.equal(sayfaSayisi(b), 2, tur);
  }
});

test('belgeSirasi: salon sırası, sonra sıra no; salonsuzlar en sonda aday no ile', () => {
  const l = [
    { aday_no: '1005', salon_id: null, sira: null },
    { aday_no: '1003', salon_id: 'b', sira: 1 },
    { aday_no: '1001', salon_id: 'a', sira: 2 },
    { aday_no: '1004', salon_id: null, sira: null },
    { aday_no: '1002', salon_id: 'a', sira: 1 },
  ];
  assert.deepEqual(
    belgeSirasi(l, new Map([['a', 0], ['b', 1]])).map((x) => x.aday_no),
    ['1002', '1001', '1003', '1004', '1005'],
  );
});

test('dosyaAdi ve adaySinifi', () => {
  assert.equal(dosyaAdi('Bursluluk Sınavı 2027 / Şube Ğ'), 'Bursluluk_Sinavi_2027_Sube_G');
  assert.equal(dosyaAdi('***'), 'belge');
  assert.equal(adaySinifi({ sinif: '6-A', duzey: 6 }), '6-A');
  assert.equal(adaySinifi({ sinif: null, duzey: 7 }), '7. sınıf');
});

test('kayıtlar: Belgeler ve Sınav günü alt sayfaları; kurum içi belge Deneme verisine yazmaz', () => {
  const oku = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(oku('src/components/Layout/altSayfalar.ts'), /\{ id: 'belgeler', title: 'Belgeler' \}[\s\S]*?\{ id: 'gun', title: 'Sınav günü' \}/);
  const ki = oku('src/components/Teacher/bursluluk/KurumIciBelgePenceresi.tsx');
  assert.doesNotMatch(ki, /saveExam|updateExamInfo|deleteExam|saveResults|\.from\(/, 'yalnız okuma');
  assert.match(ki, /listExams\(\)/);
});
