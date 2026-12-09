import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aşama 639: (1) öğretmen geçmiş yılları isteyince pencere kalkar, çıkışta / portal değişince kapanır
// (2) soru kaydet'te bütün dersler açık (614'ün gizlemesi yok) (3) ölçme kartında "Yeni deneme" var
const oku = (y: string) => readFileSync(new URL('../src/' + y, import.meta.url), 'utf8');

test('yıl penceresi: geçmiş yıllar açıkken uygulanmaz; portal değişince ve çıkışta kapanır', () => {
  const e = oku('services/veri/esitleme.ts');
  const govde = e.slice(e.indexOf('protected yilPenceresi('), e.indexOf('protected soruIsaretiIlerlet('));
  assert.match(govde, /if \(this\.getAuthSession\(\)\?\.role === 'student'\) return undefined;/);
  assert.match(govde, /if \(this\.gecmisYillarAcik\) return undefined;/);
  const portal = e.slice(e.indexOf('protected portalVerisiniDegistir('));
  assert.match(portal.slice(0, 400), /this\.gecmisYillariKapat\(\);/);
  assert.match(oku('services/veri/hesaplar.ts'), /this\.gecmisYillariKapat\(\);/);
});

test('geçmiş yıl satırı Mesajlar ve Dersler › Notlar sayfasında', () => {
  assert.match(oku('components/Teacher/TeacherMessages.tsx'), /<GecmisYillarSeridi tablolar=\{\['messages'\]\}/);
  assert.match(oku('components/Teacher/DerslerSayfasi.tsx'), /<GecmisYillarSeridi tablolar=\{\['grades', 'attendance'\]\}/);
});

test('soru kaydet: dersler gizlenmez', () => {
  const s = oku('components/Student/soruModulu/SoruGirisFormu.tsx');
  assert.doesNotMatch(s, /gorunurSatir|qe-diger-dersler/);
});

test('ölçme ana sayfası: sonuçlu deneme yokken "Yeni deneme" düğmesi', () => {
  const s = oku('components/Home/OlcmeAnaSayfa.tsx');
  assert.match(s, /id="olcme-kart-yeni-deneme" onClick=\{\(\) => denemeAc\('yeni'\)\}/);
});

test('"Başkalarına / başka haftaya uygula": hemen gönder kutusu baştan boş', () => {
  assert.match(oku('components/Teacher/StudyPlanManager.tsx'), /const \[send, setSend\] = useState\(false\); \/\/ Aşama 639/);
});
