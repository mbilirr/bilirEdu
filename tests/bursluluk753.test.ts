// Aşama 753: bursluluk yardımcıları (kural kontrolü, dilim, Excel'den aday, eğitim yılı, tarih) ve kayıtlar
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dilimSorunu, kuralKontrol, kurallarTamam } from '../src/lib/bursluluk/kurallar';
import { adaySatirlariniOku, duzeyOku } from '../src/lib/bursluluk/adayExcel';
import { bosSinav, egitimYili, tarihYaz, type BursSayilar } from '../src/lib/bursluluk/tipler';
import { KURUM_MODULES } from '../src/services/kurumTanimlari';

const sayi: BursSayilar = { aday: 0, kurum: 0, salon: 0, yerlesen: 0, geldi: 0, puanli: 0, kvkksiz: 0, iokbs: 0 };
const temel = {
  tur: 'kurum' as const,
  tarih: '2027-01-17',
  valilik_tarih: '2026-12-12',
  valilik_sayi: 'E-123',
  duzeyler: [5, 6, 7, 8],
  dilimler: [{ bas: 1, bit: 1, oran: 100, kapsam: 'Öğrenim ücreti', sure: '1 eğitim yılı' }],
  sayi,
};

test('kuralKontrol: kurallara uyan sınav yalnız "tamam" satırları verir', () => {
  const k = kuralKontrol(temel);
  assert.ok(kurallarTamam(k), JSON.stringify(k));
  assert.ok(k.some((x) => x.metin.includes('12.12.2026 · E-123')));
});

test('kuralKontrol: Ocak-Mart dışı, valilik izni yok, ilkokul ve eksik dilim uyarılır', () => {
  const k = kuralKontrol({ ...temel, tarih: '2027-04-10', valilik_sayi: ' ', duzeyler: [4, 5], dilimler: [{ bas: 1, bit: 3, oran: 50, kapsam: '', sure: '1 yıl' }] });
  const m = k.filter((x) => x.tur === 'uyari').map((x) => x.metin).join('\n');
  assert.match(m, /Ocak, Şubat ve Mart/);
  assert.match(m, /Valilik izninin/);
  assert.match(m, /ilkokulda bursluluk sınavı yapılmaz/);
  assert.match(m, /kapsamı ve süresi/);
});

test('kuralKontrol: salonsuz ve aydınlatma onayı olmayan aday sayısı uyarılır; İOKBS kaydında kontrol yok', () => {
  const k = kuralKontrol({ ...temel, sayi: { ...sayi, aday: 10, yerlesen: 7, kvkksiz: 2 } });
  assert.ok(k.some((x) => x.metin.startsWith('3 adayın salonu yok')));
  assert.ok(k.some((x) => x.metin.startsWith('2 dış adayın')));
  assert.deepEqual(kuralKontrol({ ...temel, tur: 'iokbs' }), []);
});

test('dilimSorunu: çakışma, ters aralık ve geçersiz oran yakalanır', () => {
  const d = (bas: number, bit: number, oran = 50) => ({ bas, bit, oran, kapsam: 'x', sure: 'y' });
  assert.equal(dilimSorunu([d(1, 1, 100), d(2, 5), d(6, 10, 25)]), null);
  assert.match(dilimSorunu([d(1, 3), d(3, 5)]) || '', /çakışıyor: 1–3 ve 3–5/);
  assert.match(dilimSorunu([d(5, 2)]) || '', /bitiş/);
  assert.match(dilimSorunu([d(1, 1, 0)]) || '', /%1 ile %100/);
  assert.equal(dilimSorunu([]), null);
});

test('duzeyOku: baştaki 1-12 sayısı okunur', () => {
  assert.equal(duzeyOku('6'), 6);
  assert.equal(duzeyOku('7. sınıf'), 7);
  assert.equal(duzeyOku('8-A'), 8);
  assert.equal(duzeyOku('12/B'), 12);
  assert.equal(duzeyOku('13'), null);
  assert.equal(duzeyOku('123'), null);
  assert.equal(duzeyOku('Altı'), null);
});

test('adaySatirlariniOku: sütunlar eşlenir, sorunlu satır sebebiyle işaretlenir, TC okunmaz', () => {
  const headers = ['Adı Soyadı', 'Okulu', 'Sınıfı', 'Veli Adı Soyadı', 'Veli Telefonu', 'Veli E-posta', 'TC Kimlik No'];
  const r = (n: number, v: string[]) => ({ rowNumber: n, values: Object.fromEntries(headers.map((h, i) => [h, v[i] ?? ''])) });
  const { satirlar, tcVar } = adaySatirlariniOku(
    headers,
    [
      r(2, ['  Ada   Örnek ', 'Lale OO', '6', 'Ayşe Örnek', '532 111 22 33', '', '12345678901']),
      r(3, ['Can Deneme', 'Gül OO', '9', 'X', '05321112233']),
      r(4, ['Ece Taslak', '', '5', '', '', 'veli@ornek']),
      r(5, ['Ali Kaya', '', '7. sınıf', '', '', 'Veli@Ornek.com']),
      r(6, ['', '', '', '', '']),
    ],
    [5, 6, 7],
  );
  assert.equal(tcVar, true);
  assert.equal(satirlar.length, 4, 'boş satır atlanır');
  assert.deepEqual(
    { ad: satirlar[0].ad_soyad, tel: satirlar[0].veli_tel, sorun: satirlar[0].sorun },
    { ad: 'Ada Örnek', tel: '05321112233', sorun: null },
  );
  assert.equal(satirlar[1].sorun, '9. sınıf bu sınavda yok');
  assert.equal(satirlar[2].sorun, 'Veli e-postası geçersiz');
  assert.equal(satirlar[3].sorun, null);
  assert.equal(satirlar[3].veli_eposta, 'veli@ornek.com');
  assert.ok(!JSON.stringify(satirlar).includes('12345678901'), 'kimlik numarası hiçbir alana geçmez');
});

test('adaySatirlariniOku: ad ve soyad ayrı sütunda olabilir; iletişimsiz aday reddedilir', () => {
  const headers = ['Ad', 'Soyad', 'Sınıf'];
  const { satirlar } = adaySatirlariniOku(headers, [{ rowNumber: 2, values: { Ad: 'Zeynep', Soyad: 'Yıldız', Sınıf: '5' } }], [5]);
  assert.equal(satirlar[0].ad_soyad, 'Zeynep Yıldız');
  assert.equal(satirlar[0].sorun, 'Veli telefonu ya da e-postası yok');
});

test('egitimYili ve bosSinav: 15 Ağustos sınırı, kurum sınavında varsayılan kural ve dilim', () => {
  assert.equal(egitimYili(new Date(2026, 11, 17)), '2026-2027');
  assert.equal(egitimYili(new Date(2027, 2, 1)), '2026-2027');
  assert.equal(egitimYili(new Date(2027, 7, 15)), '2027-2028');
  const k = bosSinav('kurum');
  assert.ok(k.kurallar.includes('ücretsizdir'));
  assert.equal(k.dilimler.length, 1);
  const i = bosSinav('iokbs');
  assert.equal(i.kurallar, '');
  assert.deepEqual(i.dilimler, []);
});

test('tarihYaz: Türkçe uzun tarih, hatalı girişte boş', () => {
  assert.equal(tarihYaz('2027-01-17'), '17 Ocak 2027 Pazar');
  assert.equal(tarihYaz('2027-01-17', false), '17 Ocak 2027');
  assert.equal(tarihYaz(null), '');
  assert.equal(tarihYaz('17.01.2027'), '');
});

test('kayıtlar: bölüm anahtarı, menü, alt sayfalar, yetki ve sayfa yükleyici tek yerde tanımlı', () => {
  assert.ok(KURUM_MODULES.some((m) => m.key === 'bursluluk'));
  const oku = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(oku('src/components/Layout/navItems.ts'), /id: 'bursluluk'/);
  assert.match(oku('src/components/Layout/altSayfalar.ts'), /bursluluk: \(\) => \(\{[\s\S]*?'sinavlar'[\s\S]*?'adaylar'[\s\S]*?'salonlar'/);
  assert.match(oku('src/services/veri/kurumYetki.ts'), /if \(tab === 'bursluluk'\) return this\.burslulukYetkili\(\)/);
  assert.match(oku('src/App.tsx'), /teacherTab === 'bursluluk' && <BurslulukSayfasi \/>/);
  const yeni = oku('src/components/Teacher/bursluluk/BurslulukSayfasi.tsx');
  assert.doesNotMatch(yeni, /React\.lazy|from 'react'.*\blazy\b/);
  assert.doesNotMatch(oku('src/services/burslulukService.ts'), /\.from\('burs_/, 'tablolara doğrudan erişim yok');
});
