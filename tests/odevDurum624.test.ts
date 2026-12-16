import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ODEV_DURUM_SIRASI,
  durumSayilari,
  kayitliSonuc,
  odevOgrencileri,
  odevSinifIdleri,
  sinifOzetleri,
  smsOnizleme,
  teslimHaritasi,
  veliAdaylari,
} from '../src/lib/odevDurum';
import type { ClassGroup, Homework, HomeworkSubmission, Student } from '../src/types';

// Aşama 624: ödev odaklı kontrol, getirmedi, veliye gönder adayları ve SMS metni
const cls = (id: string, name: string) => ({ id, name } as ClassGroup);
const st = (id: string, classId: string, name = id) => ({ id, classId, name, className: classId } as Student);
const hw = (id: string, p: Partial<Homework> = {}) => ({ id, title: `Ödev ${id}`, subject: 'Fen Bilimleri', description: '', dueDate: '2026-12-11T23:00', ...p } as Homework);
const sub = (homeworkId: string, studentId: string, p: Partial<HomeworkSubmission> = {}) =>
  ({ id: `${homeworkId}-${studentId}`, homeworkId, studentId, studentName: '', submittedAt: '', status: 'not_submitted', notes: '', ...p } as HomeworkSubmission);

const classes = [cls('7A', '7/A'), cls('7B', '7/B'), cls('7C', '7/C')];
const students = [st('a1', '7A', 'Ayşe'), st('a2', '7A', 'Burak'), st('b1', '7B', 'Cemre'), st('b2', '7B', 'Deniz'), st('c1', '7C', 'Efe')];

test('getirmedi durum sırasında ve kayıtlı sonuç kuralı (teslim = yaptı, işaret önce)', () => {
  assert.deepEqual(ODEV_DURUM_SIRASI, ['yapti', 'yapmadi', 'eksik', 'getirmedi', 'gelmedi', 'izinli']);
  assert.equal(kayitliSonuc(undefined), '');
  assert.equal(kayitliSonuc(sub('h', 's', { status: 'on_time', notes: 'yaptım' })), 'yapti');
  // Aşama 709: boş teslim ve öğretmenin açtığı satır (işareti kalkmış) sayılmaz
  assert.equal(kayitliSonuc(sub('h', 's', { status: 'on_time' })), '');
  assert.equal(kayitliSonuc(sub('h', 's', { status: 'on_time', notes: 'Ödev tamamlandı' })), '');
  assert.equal(kayitliSonuc(sub('h', 's', { status: 'on_time', ogrenciTeslimAt: null, notes: 'yaptım' })), '');
  assert.equal(kayitliSonuc(sub('h', 's', { status: 'late', checkStatus: 'eksik' })), 'eksik');
  assert.equal(kayitliSonuc(sub('h', 's', { checkStatus: 'getirmedi' })), 'getirmedi');
  assert.equal(kayitliSonuc(sub('h', 's')), '');
});

test('çok sınıflı ödev: bütün sınıflar tek listede, sınıf sırasıyla; sınıf özetleri', () => {
  const h = hw('h1', { targetClassIds: ['7B', '7A'] });
  assert.deepEqual(odevSinifIdleri(h, students).sort(), ['7A', '7B']);
  const ogr = odevOgrencileri(h, students, classes);
  assert.deepEqual(ogr.map((s) => s.id), ['a1', 'a2', 'b1', 'b2']);
  const harita = teslimHaritasi([sub('h1', 'a1', { checkStatus: 'yapti' }), sub('h1', 'a2', { checkStatus: 'getirmedi' }), sub('h1', 'b1', { status: 'on_time', notes: 'yaptım' })]);
  assert.deepEqual(
    sinifOzetleri(h, ogr, harita, classes).map((s) => [s.ad, s.isaretli, s.toplam]),
    [['7/A', 2, 2], ['7/B', 1, 2]]
  );
  const say = durumSayilari('h1', ogr, harita);
  assert.equal(say.yapti, 2);
  assert.equal(say.getirmedi, 1);
  assert.equal(say.bos, 1);
});

test('kişiye özel ödev yalnız seçilen öğrenciler; hedefsiz eski ödev hiçbir sınıfın değil (718)', () => {
  assert.deepEqual(odevOgrencileri(hw('h2', { assignedTo: ['b2', 'c1'] }), students, classes).map((s) => s.id), ['b2', 'c1']);
  assert.deepEqual(odevSinifIdleri(hw('h2', { assignedTo: ['b2', 'c1'] }), students).sort(), ['7B', '7C']);
  assert.equal(odevOgrencileri(hw('h3'), students, classes).length, 0); // Aşama 718 (B6-03): veritabanı kuralıyla aynı
});

test('veliye gönder adayları: seçilen sonuç + sınıf; birden çok ödev tek öğrencide toplanır', () => {
  const h1 = hw('h1', { targetClassIds: ['7A', '7B'] });
  const h2 = hw('h2', { targetClassIds: ['7A'], subject: 'Matematik', dueDate: '2026-12-12T23:00' });
  const harita = teslimHaritasi([
    sub('h1', 'a1', { checkStatus: 'yapmadi' }),
    sub('h2', 'a1', { checkStatus: 'eksik' }),
    sub('h1', 'a2', { checkStatus: 'yapti' }),
    sub('h1', 'b1', { checkStatus: 'getirmedi' }),
  ]);
  const ad = veliAdaylari([h1, h2], students, classes, harita, new Set(['yapmadi', 'eksik', 'getirmedi'] as const), new Set(['7A', '7B']));
  assert.deepEqual(ad.map((a) => [a.ogrenci.id, a.sonuclar.map((x) => `${x.hw.id}:${x.durum}`)]), [
    ['a1', ['h1:yapmadi', 'h2:eksik']],
    ['b1', ['h1:getirmedi']],
  ]);
  const yalnizA = veliAdaylari([h1, h2], students, classes, harita, new Set(['getirmedi'] as const), new Set(['7A']));
  assert.equal(yalnizA.length, 0);
});

test('SMS önizleme: öğrenci adı yok, 300 karakteri aşmaz, birleşik / ayrı', () => {
  const h1 = hw('h1');
  const h2 = hw('h2', { subject: 'Matematik', dueDate: '2026-12-12T23:00' });
  const tek = smsOnizleme([{ hw: h1, durum: 'getirmedi' }], false, true);
  assert.equal(tek.length, 1);
  assert.match(tek[0], /^Sayın veli, öğrencinizin Fen Bilimleri dersi 11 Ara son teslimli ödevi kontrol edildi: GETİRİLMEDİ\./);
  assert.match(tek[0], /https:\/\/www\.biliredu\.com$/);
  const bir = smsOnizleme([{ hw: h1, durum: 'yapmadi' }, { hw: h2, durum: 'eksik' }], false, true);
  assert.equal(bir.length, 1);
  assert.match(bir[0], /Fen Bilimleri 11 Ara: YAPILMADI; Matematik 12 Ara: EKSİK YAPILDI/);
  assert.equal(smsOnizleme([{ hw: h1, durum: 'yapmadi' }, { hw: h2, durum: 'eksik' }], false, false).length, 2);
  const cok = smsOnizleme(Array.from({ length: 12 }, (_, i) => ({ hw: hw(`x${i}`, { subject: 'Türkçe Dil Bilgisi Okuma' }), durum: 'yapmadi' as const })), false, true);
  assert.ok(cok.length > 1 && cok.every((t) => t.length <= 300));
  assert.match(smsOnizleme([{ hw: h1, durum: 'yapti' }], true, true)[0], /^Sevgili öğrencimiz, Fen Bilimleri dersi 11 Ara son teslimli ödevin/);
});
