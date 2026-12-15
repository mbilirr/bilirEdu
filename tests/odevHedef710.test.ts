// Aşama 710: ödevin dondurulmuş öğrenci listesi (homeworks.hedef_ogrenciler). Sonradan sınıfa gelen öğrenci eski ödevi
// almaz; sınıf değiştiren öğrenci eski ödevinde kalır; liste yoksa eski kural (seçili öğrenciler / sınıf) aynen sürer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { odevHedefIdleri } from '../src/services/satirDonusumleri';
import {
  odevDizini,
  odevOgrencileri,
  odevSinifIdleri,
  odevSinifIdleriHizli,
  odevSinifOzetleriHizli,
  sinifOzetleri,
  teslimHaritasi,
  teslimDizini,
} from '../src/lib/odevDurum';
import { odevHedefListesi } from '../api/_odevKural.js';
import type { ClassGroup, Homework, HomeworkSubmission, Student } from '../src/types';

const classes = [
  { id: 'c1', name: '8-A' },
  { id: 'c2', name: '8-B' },
] as ClassGroup[];
const students = [
  { id: 's1', name: 'Ali', classId: 'c1' },
  { id: 's2', name: 'Ayşe', classId: 'c1' },
  { id: 'yeni', name: 'Cem', classId: 'c1' }, // sonradan geldi
  { id: 'tasinan', name: 'Oya', classId: 'c2' }, // c1'den c2'ye geçti
  { id: 's5', name: 'Ümit', classId: 'c2' },
] as Student[];

test('odevHedefIdleri: liste > seçili öğrenciler > sınıf (null)', () => {
  assert.deepEqual(odevHedefIdleri({ hedefOgrenciler: ['a'], assignedTo: ['b'] } as Homework), ['a']);
  assert.deepEqual(odevHedefIdleri({ hedefOgrenciler: [], targetClassIds: ['c1'] } as unknown as Homework), []); // boş liste: kimse
  assert.deepEqual(odevHedefIdleri({ assignedTo: ['b'] } as Homework), ['b']);
  assert.equal(odevHedefIdleri({ assignedTo: 'all', targetClassIds: ['c1'] } as Homework), null);
  assert.equal(odevHedefIdleri({ assignedTo: [] as string[] } as Homework), null);
});

test('dondurulmuş liste: yeni gelen yok, taşınan var; liste yoksa eski kural', () => {
  const hw = { id: 'h1', assignedTo: 'all', targetClassIds: ['c1'], hedefOgrenciler: ['s1', 's2', 'tasinan'] } as Homework;
  assert.deepEqual(odevOgrencileri(hw, students, classes).map((s) => s.id), ['s1', 's2', 'tasinan']);
  const eski = { id: 'h2', assignedTo: 'all', targetClassIds: ['c1'] } as Homework;
  assert.deepEqual(odevOgrencileri(eski, students, classes).map((s) => s.id), ['s1', 's2', 'yeni']);
});

test('hızlı yol eski yolla aynı (dondurulmuş listeyle)', () => {
  const subs = [
    { homeworkId: 'h1', studentId: 'tasinan', checkStatus: 'yapti', status: 'on_time' },
    { homeworkId: 'h1', studentId: 's1', status: 'not_submitted' },
  ] as HomeworkSubmission[];
  const harita = teslimHaritasi(subs);
  const d = odevDizini(students, classes);
  const hws = [
    { id: 'h1', assignedTo: 'all', targetClassIds: ['c1'], hedefOgrenciler: ['s1', 's2', 'tasinan', 'silinmis'] },
    { id: 'h3', assignedTo: ['s5'], targetClassIds: ['c2'], hedefOgrenciler: [] },
    { id: 'h4', assignedTo: ['s5', 's1'], targetClassIds: ['c2'] },
  ] as unknown as Homework[];
  for (const hw of hws) {
    assert.deepEqual(odevSinifIdleriHizli(hw, d), odevSinifIdleri(hw, students), hw.id);
    assert.deepEqual(odevSinifOzetleriHizli(hw, d, harita, teslimDizini(subs)), sinifOzetleri(hw, odevOgrencileri(hw, students, classes), harita, classes), hw.id);
  }
  assert.deepEqual(odevSinifOzetleriHizli(hws[0], d, harita).map((o) => [o.id, o.toplam, o.isaretli]), [['c1', 2, 0], ['c2', 1, 1]]);
});

test('sunucu kopyası aynı kural', () => {
  assert.deepEqual(odevHedefListesi({ hedef_ogrenciler: ['a', null, 'b'] }), ['a', 'b']);
  assert.equal(odevHedefListesi({ target_student_ids: ['a'] }), null);
  const mail = readFileSync(new URL('../api/mail.js', import.meta.url), 'utf8');
  const push = readFileSync(new URL('../api/push.js', import.meta.url), 'utf8');
  assert.ok((mail.match(/odevHedefListesi\(/g) || []).length >= 2, 'mail.js: veliye gönder + öğrenci listesi');
  assert.ok((push.match(/odevHedefListesi\(/g) || []).length >= 2, 'push.js: hatırlatma + yeni ödev');
});

test('istemci listeyi veritabanına yazmaz, kopyada taşımaz', () => {
  const satir = readFileSync(new URL('../src/services/satirDonusumleri.ts', import.meta.url), 'utf8');
  assert.ok(!/hedef_ogrenciler/.test(satir));
  const odevEtut = readFileSync(new URL('../src/services/veri/odevEtut.ts', import.meta.url), 'utf8');
  assert.ok(/hedefOgrenciler: undefined/.test(odevEtut));
});
