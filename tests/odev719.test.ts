// Aşama 719: ödev denetiminin son paketi (öğrenci ekranları, veli / koçluk son teslim saati, idare oranı, karne,
// öğrenci notu, küçük yazı, SMS parça sayısı, 400'lük parçalar, sunucu ile önizleme metninin aynılığı)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as v from '../api/_veli.js';
import { odevSmsMetinleri, odevKisaTarih } from '../api/mail.js';
import { sonTeslimMs } from '../src/lib/sonTeslim';
import { odevDurumu } from '../src/lib/kocluk';
import { kisaTarih, smsOnizleme, smsParcaTahmini } from '../src/lib/odevDurum';
import { ogrenciNotu as getStudentNote } from '../src/lib/odevTeslimZamani';

const oku = (p: string) => readFileSync(p, 'utf8');
const IST = (s: string) => Date.parse(`${s}+03:00`);

test('veli sayfası: son teslim okuması istemcideki kuralla aynı', () => {
  for (const d of ['2026-12-16', '2026-12-16T10:00', '2026-12-16T23:59', '2026-12-16T10:00:30', '2026-12-16 08:15'])
    assert.equal(v.sonTeslimMsVeli(d), sonTeslimMs(d), d);
});

test('veli sayfası: saatli ödev o saat geçince "Gecikti" (son_an); son_an yoksa gün sonuna kadar bekler', () => {
  const veri = (o: any) => ({ durum: 'ok', kurum: 'K', ogrenci: { ad: 'A', sinif: '8/A' }, bitis: '2027-01-01T00:00:00Z', kartlar: ['odev'], odev: [o] });
  const o = { baslik: 'A', ders: 'Fen', son: '2026-12-16', verildi: '2026-12-15', teslim: null, kontrol: null };
  const yazi = (x: any, an: string) => v.ozetHesapla(veri(x), IST(an)).bu.odev.satirlar[0].yazi;
  assert.equal(yazi({ ...o, son_an: '2026-12-16T10:00' }, '2026-12-16T09:59:30'), 'Bekliyor');
  assert.equal(yazi({ ...o, son_an: '2026-12-16T10:00' }, '2026-12-16T10:01'), 'Gecikti');
  assert.equal(yazi(o, '2026-12-16T22:00'), 'Bekliyor'); // sql/719 kurulmadan: eskisi gibi
  assert.equal(yazi({ ...o, son_an: '2026-12-16T10:00', teslim: 'on_time' }, '2026-12-16T12:00'), 'Teslim');
});

test('koçluk dosyası: saatli ödevde durum saate göre', () => {
  const o = { durum: null, kontrol: null, son: '2026-12-16', son_an: '2026-12-16T10:00' };
  assert.equal(odevDurumu(o, '2026-12-16', IST('2026-12-16T09:00')), 'bekliyor');
  assert.equal(odevDurumu(o, '2026-12-16', IST('2026-12-16T10:05')), 'yapmadi');
  assert.equal(odevDurumu({ ...o, son_an: undefined }, '2026-12-16', IST('2026-12-16T10:05')), 'bekliyor');
  assert.equal(odevDurumu({ ...o, kontrol: 'yapti' }, '2026-12-16', IST('2026-12-16T10:05')), 'yapti');
});

test('idare ana sayfası: son teslimi gelmemiş bugünkü ödev bu haftanın oranına girmez', () => {
  // odevTeslimGruplari dataService'e bağlı (sınamada açılamaz): kural kaynaktan denetlenir
  const t = oku('src/lib/odevTeslim.ts');
  assert.ok(t.includes('simdi?: number') && t.includes('sonTeslimMs(h.dueDate) <= simdi'));
  assert.ok(oku('src/components/Home/MudurAnaSayfa.tsx').includes("'gun', w === 0 ? Date.now() : undefined"));
});

test('öğrencinin "Ödev tamamlandı" notu kaybolmaz; öğretmenin otomatik notu gizli kalır', () => {
  const sub = (x: any) => ({ id: 'x', homeworkId: 'h', studentId: 's', status: 'on_time', ...x }) as any;
  assert.equal(getStudentNote(sub({ notes: 'Ödev tamamlandı', ogrenciTeslimAt: null, checkStatus: 'yapti' })), ''); // öğretmenin açtığı satır
  assert.equal(getStudentNote(sub({ notes: 'Ödev tamamlandı', ogrenciTeslimAt: '2026-12-15T10:00:00Z', checkStatus: null })), 'Ödev tamamlandı');
  assert.equal(getStudentNote(sub({ notes: 'Ödev tamamlandı', ogrenciTeslimAt: '2026-12-15T10:00:00Z', checkStatus: 'eksik' })), 'Ödev tamamlandı');
  assert.equal(getStudentNote(sub({ notes: 'Eksik ödev', ogrenciTeslimAt: '2026-12-15T10:00:00Z', checkStatus: 'eksik' })), '');
  assert.equal(getStudentNote(sub({ notes: 'Sayfa 12 bitti', ogrenciTeslimAt: '2026-12-15T10:00:00Z', checkStatus: 'yapti' })), 'Sayfa 12 bitti');
});

test('SMS parça tahmini (GSM 160/153, Türkçe harfte 70/67)', () => {
  assert.deepEqual(smsParcaTahmini('a'.repeat(160)), { karakter: 160, parca: 1, turkce: false });
  assert.equal(smsParcaTahmini('a'.repeat(161)).parca, 2);
  assert.equal(smsParcaTahmini('ş'.repeat(70)).parca, 1);
  assert.equal(smsParcaTahmini('ş'.repeat(71)).parca, 2);
  assert.equal(smsParcaTahmini('ğ'.repeat(135)).parca, 3);
  assert.equal(smsParcaTahmini('Öğrenci ÇÜÖ').turkce, true); // ğ
  assert.equal(smsParcaTahmini('Ödev ÇÜÖ üö').turkce, false); // GSM alfabesinde (küçük ç değil)
  assert.equal(smsParcaTahmini('{'.repeat(81)).parca, 2); // genişletilmiş harf 2 sayılır
});

test('SMS önizlemesi sunucunun gönderdiği metinle birebir aynı (sözleşme)', () => {
  const ornek = ['2026-12-16T10:00', '2026-01-05', '', '2026-03-31T23:59'];
  for (const d of ornek) assert.equal(kisaTarih(d), odevKisaTarih(d), d);
  const durumlar = ['yapmadi', 'eksik', 'getirmedi', 'yapti', 'izinli', 'gelmedi'] as const;
  const hw = (i: number): any => ({ id: `h${i}`, subject: ['Matematik', 'Fen Bilimleri', 'Türkçe', 'İngilizce'][i % 4], dueDate: ornek[i % 4], title: 'Ö' });
  for (const n of [1, 2, 7, 14])
    for (const ogrenciye of [false, true])
      for (const birlestir of [false, true]) {
        const sonuclar = Array.from({ length: n }, (_, i) => ({ hw: hw(i), durum: durumlar[i % 6], gec: i % 6 === 3 && i % 2 === 1 }));
        const sunucu = odevSmsMetinleri(
          sonuclar.map((s) => ({ hw: s.hw.id, ders: (s.hw.subject || 'Ödev').slice(0, 40), tarih: odevKisaTarih(s.hw.dueDate), durum: s.durum, ...(s.gec ? { gec: true } : {}) })),
          ogrenciye,
          birlestir,
        ).map((m: any) => m.text);
        assert.deepEqual(smsOnizleme(sonuclar as any, ogrenciye, birlestir), sunucu, `${n} ${ogrenciye} ${birlestir}`);
      }
});

test('veliye gönder: 400 öğrencilik parçalar sunucu sınırıyla aynı; sonuçsuz ve deneme kipi yazılır', () => {
  const vg = oku('src/components/Teacher/odevler/VeliyeGonder.tsx');
  const sinir = /const ANNOUNCE_MAX_STUDENTS = (\d+);/.exec(oku('api/mail.js'));
  assert.ok(sinir && vg.includes(`const PARCA = ${sinir[1]};`));
  assert.ok(vg.includes('r.sonucsuz') && vg.includes('Deneme kipinde, SMS gitmedi'));
  assert.ok(vg.includes('smsParcaTahmini(t)'));
});

test('ödev ekranlarında en küçük yazı 12 px (denetim kuralı) ve karne adları', () => {
  assert.ok(oku('scripts/tasarim-denetimi.mjs').includes('KUCUK_YAZI_YASAK'));
  for (const f of ['src/components/Teacher/HomeworkDetailModal.tsx', 'src/components/Teacher/odevler/OdevKontrol.tsx', 'src/components/Common/HomeworkResourceViewer.tsx'])
    assert.ok(!/\btext-(2xs|3xs)\b/.test(oku(f)), f);
  const karne = oku('src/components/Teacher/OgretmenKarnesiPencere.tsx');
  assert.ok(karne.includes('Kontrol bekleyen') && !karne.includes('Değerlendirme bekleyen'));
  const k360 = oku('src/components/Teacher/ogrenciler/Ogrenci360Pencere.tsx');
  assert.ok(k360.includes('e="Yapmadı"') && k360.includes('Öğretmenin kontrol ettiği'));
});

test('öğrenci ekranı: sekmeler, saatli son teslim, teslim oranı ve öğretmen işareti', () => {
  const p = oku('src/components/Student/StudentPortal.tsx');
  assert.ok(p.includes('ogr-odev-sekme') && p.includes('homeworkStateFor'));
  const a = oku('src/components/Student/OgrenciAnaSayfa.tsx');
  assert.ok(a.includes('ogr-teslim-orani') && a.includes('ogretmenIsareti'));
});
