// Aşama 718: öğretmen ödev ekranları ve küçük bulgular (belge, kazanım tekrarı, dosya imzası, eski ödev hedefi, dokunma)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { kazanimlariBirlestir } from '../src/lib/odevDurum';
import { odevBelgesiHtml, odevEgitimYili, odevHedefYazisi } from '../src/lib/odevBelgesi';
import { dosyaImzasiUygun } from '../src/lib/dosyaImzasi';

const oku = (p: string) => readFileSync(p, 'utf8');
const hw = (x: any = {}): any => ({ id: 'h', title: 'Ödev', subject: 'Fen Bilimleri', description: '', dueDate: '2026-12-20T23:59', createdAt: '2026-10-01T09:00:00Z', assignedTo: 'all', ...x });

test('kazanımlar tekrar etmez (kod + metin)', () => {
  assert.deepEqual(kazanimlariBirlestir(['F.8.1.1 Hücre bölünmesini açıklar.'], ['F.8.1.1', 'F.8.1.2']), ['F.8.1.1 Hücre bölünmesini açıklar.', 'F.8.1.2']);
  assert.deepEqual(kazanimlariBirlestir([], ['F.8.1.1']), ['F.8.1.1']);
  assert.deepEqual(kazanimlariBirlestir(['F.8.1.1'], ['F.8.1.1 Uzun metin']), ['F.8.1.1 Uzun metin']);
  assert.deepEqual(kazanimlariBirlestir(['  ', 'A'], ['A']), ['A']);
});

test('ödev belgesi: yıl ödevden, kurum adı, HTML kaçışı, doğru hedef', () => {
  assert.equal(odevEgitimYili(hw({ createdAt: '2027-03-01T09:00:00Z' })), '2026-2027');
  assert.equal(odevEgitimYili(hw({ assignedDate: '2027-09-10T09:00:00Z' })), '2027-2028');
  const h = odevBelgesiHtml(hw({ title: 'a < b & "c"', description: '<script>x</script>\nikinci', outcomes: ['F.1 <b>'], learningOutcomes: ['F.1'] }), {
    sinifAdlari: ['7-A'],
    ogrenciSayisi: 30,
    kurumAdi: 'Örnek Okul',
  });
  assert.ok(h.includes('a &lt; b &amp; &quot;c&quot;') && !h.includes('<script>'));
  assert.ok(h.includes('&lt;script&gt;x&lt;/script&gt;<br/>ikinci'));
  assert.ok(h.includes('<h2>Örnek Okul</h2>') && !h.includes('MİLLÎ EĞİTİM BAKANLIĞI'));
  assert.ok(h.includes('2026-2027 EĞİTİM-ÖĞRETİM YILI'));
  assert.equal((h.match(/<li>/g) || []).length, 1, 'kazanım bir kez');
  assert.equal(odevHedefYazisi(hw({ assignedTo: ['s1'] }), ['7-A']), '7-A (seçili öğrenciler)');
  assert.equal(odevHedefYazisi(hw(), []), 'Belirtilmemiş');
  for (const f of ['src/components/Teacher/odevler/useOdevYonetimi.tsx', 'src/components/Teacher/HomeworkDetailModal.tsx']) {
    assert.ok(!oku(f).includes('2026-2027'), `${f}: sabit yıl kalmadı`);
    assert.ok(!oku(f).includes('Tüm Şubeler'), `${f}: yanlış hedef yazısı kalmadı`);
  }
});

test('dosya imzası: uzantı değil içerik', async () => {
  const b = (...x: (number | string)[]) => new Blob([new Uint8Array(x.flatMap((v) => (typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [v])))]);
  assert.equal(await dosyaImzasiUygun(b('%PDF-1.7', 10), 'pdf'), true);
  assert.equal(await dosyaImzasiUygun(b(0xef, 0xbb, 0xbf, '%PDF-1.4'), 'pdf'), true);
  assert.equal(await dosyaImzasiUygun(b('abcd'), 'pdf'), false);
  assert.equal(await dosyaImzasiUygun(b(0xff, 0xd8, 0xff, 0xe0), 'image'), true);
  assert.equal(await dosyaImzasiUygun(b(0x89, 'PNG', 13, 10), 'image'), true);
  assert.equal(await dosyaImzasiUygun(b('RIFF', 0, 0, 0, 0, 'WEBP'), 'image'), true);
  assert.equal(await dosyaImzasiUygun(b(0, 0, 0, 24, 'ftypheic'), 'image'), true);
  assert.equal(await dosyaImzasiUygun(b('%PDF-1.7'), 'image'), false);
});

test('Tüm ödevler: tek oluştur düğmesi, tek sıfırlama, yetkisiz düzenle gizli, sıralama, sınıf yazısı', () => {
  const t = oku('src/components/Teacher/odevler/TumOdevler.tsx');
  assert.ok(!t.includes('<span>Yeni Ödev Oluştur</span>'), 'B1-08');
  assert.ok(t.includes('show: duzenleyebilir') && t.includes('canEditHomework(hw)'), 'B2-04');
  assert.ok(!/: 'Tüm Sınıflar'/.test(t), 'B2-03');
  assert.ok(t.includes('id="hw-sort"'), 'B2-12');
  assert.ok(!t.includes('border-l-slate'), 'B2-10 ham renk yok');
  assert.ok(!oku('src/components/Teacher/odevler/OdevlerUst.tsx').includes('Ödev oluşturun, teslimleri kontrol edin'), 'B1-09');
  assert.ok(oku('src/components/Teacher/odevler/useOdevYonetimi.tsx').includes('disableForReducedMotion: true'), 'B1-12');
});

test('ödev kontrolü: öğretmen süzgeci, aramaya uyan toplu işaret, dokunma hedefi', () => {
  const k = oku('src/components/Teacher/odevler/OdevKontrol.tsx');
  assert.ok(k.includes('id="tracker-teacher-select"'), 'B3-12');
  assert.ok(k.includes('Aramadaki işaretsiz'), 'B3-08');
  assert.ok(k.includes('dokunma-44'), 'B3-05');
  assert.ok(oku('src/index.css').includes('@media (pointer: coarse)') && oku('src/index.css').includes('.dokunma-44 { min-height: 44px; }'));
});
