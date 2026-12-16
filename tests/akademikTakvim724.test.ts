// Aşama 724: zümresiz (okul geneli) etkinlik idareye hatırlatılır / sorulur; etkinlik penceresinde kurumun zümreleri
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const oku = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('e-posta metinleri zümresiz etkinlikte "Okul geneli" der, boş zümre yazmaz', () => {
  const m = oku('api/mail.js');
  assert.match(m, /heading: genel \? 'Yaklaşan okul etkinliği' : 'Yaklaşan zümre etkinliği'/);
  assert.match(m, /\['Zümre', zumre \|\| 'Okul geneli'\]/);
  assert.doesNotMatch(m, /smsText = `\$\{zumre\} etkinliği yaklaşıyor/);
});

test('durum bölümü zümresiz etkinlikte idareye açık; pencere kurumun zümrelerini listeler', () => {
  assert.match(oku('src/components/Teacher/takvim/DurumBolumu.tsx'), /!g\.zumre && !yetki && !mevcut && !ertelendiden/);
  assert.match(oku('src/components/Teacher/takvim/EtkinlikPenceresi.tsx'), /hepsi\.map\(\(g\) => buyuk\(g\.zumre\.trim\(\)\)\)/);
  assert.match(oku('src/components/Teacher/AkademikTakvim.tsx'), /\(!!g\.zumre \|\| \(idare && !g\.kontrol\)\) && !iptalMi\(g\)/);
});
