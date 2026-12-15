// Aşama 709: ödev tek durum sözlüğü. Bütün ekranlar, raporlar, veli SMS'i ve hatırlatma aynı kuraldan sayar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gecTeslimMi, kayitliSonuc, odevOzeti, smsOnizleme, sonucYazisi, teslimHaritasi } from '../src/lib/odevDurum';
import { readFileSync } from 'node:fs';
import { ozet360 } from '../src/lib/ogrenci360';
// @ts-ignore: sunucu dosyası (JS)
import * as sunucu from '../api/_odevKural.js';
import type { Homework, HomeworkCheckStatus, HomeworkSubmission, Student } from '../src/types';

const st = (id: string, classId = '7A') => ({ id, classId, name: id, className: classId }) as Student;
const hw = (id: string, p: Partial<Homework> = {}) =>
  ({ id, title: id, subject: 'Fen', description: '', dueDate: '2026-12-11T23:00', targetClassIds: ['7A'], ...p }) as Homework;
const sub = (studentId: string, p: Partial<HomeworkSubmission> = {}) =>
  ({ id: `h1-${studentId}`, homeworkId: 'h1', studentId, studentName: '', submittedAt: '', status: 'not_submitted', notes: '', ...p }) as HomeworkSubmission;

test('istemci ve sunucu kuralı birebir aynı (rastgele 5.000 kayıt)', () => {
  let tohum = 709;
  const r = () => (tohum = (tohum * 1103515245 + 12345) % 2147483648) / 2147483648;
  const sec = <T,>(a: T[]): T => a[Math.floor(r() * a.length)];
  const durumlar: Array<HomeworkCheckStatus | undefined> = [undefined, undefined, 'yapti', 'yapmadi', 'eksik', 'getirmedi', 'gelmedi', 'izinli'];
  const notlar = ['', '  ', 'yaptım', 'Ödev tamamlandı', 'Ödev getirilmedi', 'Derse gelmedi'];
  for (let i = 0; i < 5000; i++) {
    const s = sub('s', {
      status: sec(['on_time', 'late', 'not_submitted'] as const),
      checkStatus: sec(durumlar),
      notes: sec(notlar),
      attachmentLink: sec([undefined, '', 'https://x']),
      resources: sec([[], [{ id: 'r' } as any]]),
      ...(r() < 0.5 ? { ogrenciTeslimAt: sec([null, '2026-12-10T10:00:00Z']) } : {}),
    });
    const satir: any = { status: s.status, check_status: s.checkStatus ?? null, notes: s.notes, attachment_link: s.attachmentLink ?? null, resources: s.resources };
    if (s.ogrenciTeslimAt !== undefined) satir.ogrenci_teslim_at = s.ogrenciTeslimAt;
    const d = kayitliSonuc(s);
    assert.equal(sunucu.odevSonucu(satir), d, JSON.stringify(satir));
    assert.equal(sunucu.gecTeslimMi(satir), gecTeslimMi(s));
    if (d) assert.equal(sunucu.odevSonucYazisi(d, gecTeslimMi(s)), sonucYazisi(d, gecTeslimMi(s)));
  }
});

test('hatırlatma: gerçek teslim, Yaptı ve İzinli almaz; boş teslim ve öğretmenin açtığı satır alır', () => {
  assert.equal(sunucu.hatirlatmaGerekir(undefined), true);
  assert.equal(sunucu.hatirlatmaGerekir({ status: 'on_time', notes: '' }), true); // boş teslim (708 öncesi kayıt)
  assert.equal(sunucu.hatirlatmaGerekir({ status: 'on_time', notes: 'yaptım' }), false);
  assert.equal(sunucu.hatirlatmaGerekir({ status: 'not_submitted', check_status: 'izinli' }), false);
  assert.equal(sunucu.hatirlatmaGerekir({ status: 'on_time', check_status: 'yapti', ogrenci_teslim_at: null }), false);
  assert.equal(sunucu.hatirlatmaGerekir({ status: 'not_submitted', check_status: 'gelmedi', ogrenci_teslim_at: null }), true);
});

test('ödev özeti: yalnız hedef öğrenciler, Eksik ayrı, İzinli paydada yok, geç sayısı', () => {
  const ogr = [st('a'), st('b'), st('c'), st('d'), st('e')];
  const harita = teslimHaritasi([
    sub('a', { checkStatus: 'yapti' }),
    sub('b', { status: 'late', notes: 'yaptım' }),
    sub('c', { checkStatus: 'eksik', status: 'on_time', notes: 'yarım' }),
    sub('d', { checkStatus: 'izinli' }),
    sub('x', { status: 'on_time', notes: 'hedef dışı' }), // hedefte olmayan kayıt sayılmaz (B8-02)
  ]);
  const o = odevOzeti('h1', ogr, harita);
  assert.equal(o.hedef, 5);
  assert.equal(o.isaretli, 4);
  assert.equal(o.sayilar.yapti, 2);
  assert.equal(o.sayilar.eksik, 1);
  assert.equal(o.yapti, 2);
  assert.equal(o.gec, 1);
  assert.equal(o.oran, 50); // 2 / (5 - 1 izinli)
});

test('veliye SMS: geç yapılan "GEÇ YAPILDI" (B4-03)', () => {
  const h = hw('h1', { dueDate: '2026-12-11T23:00' });
  assert.match(smsOnizleme([{ hw: h, durum: 'yapti', gec: true }], false, true)[0], /GEÇ YAPILDI/);
  assert.match(smsOnizleme([{ hw: h, durum: 'yapti' }], false, true)[0], /: YAPILDI\./);
  assert.equal(sonucYazisi('eksik', true), 'EKSİK YAPILDI');
});

test('kurum raporu / müdür: oran Ödev kontrolüyle aynı kuraldan, Eksik ayrı, İzinli beklenenden düşer (B16-01)', () => {
  // odevTeslim.ts dataService'i içe aktardığı için (tarayıcı ortamı) kaynak metinden denetlenir
  const src = readFileSync(new URL('../src/lib/odevTeslim.ts', import.meta.url), 'utf8');
  assert.match(src, /const d = kayitliSonuc\(s\);/);
  assert.doesNotMatch(src, /s\.status !== 'on_time'/);
  assert.match(src, /exp - \(izin\.get\(k\) \|\| 0\)/);
  assert.match(src, /g\.eksik \+=/);
});

test('öğrenci 360: öğretmen işareti önce, İzinli oran dışı (B13-02); eski sunucuda teslimden', () => {
  const temel = { bas: '2026-11-01', bit: '2026-11-29', kartlar: ['odev'], ogrenci: { id: 's1', ad: 'E', no: '1', sinif: '8/C' } };
  const odev = [
    { st: 'on_time', cs: 'eksik', ot: true, v: '2026-11-02', son: '2026-11-05' },
    { st: 'on_time', cs: 'yapmadi', ot: false, v: '2026-11-02', son: '2026-11-05' },
    { st: 'late', cs: 'yapti', ot: true, v: '2026-11-02', son: '2026-11-05' },
    { st: 'not_submitted', cs: 'izinli', ot: false, v: '2026-11-02', son: '2026-11-05' },
    { st: null, cs: null, ot: false, v: '2026-11-02', son: '2026-11-05' },
  ];
  const o = ozet360({ ...temel, odev }, '2026-11-29').odev!;
  assert.deepEqual([o.verilen, o.teslim, o.eksik, o.yapmadi, o.gec, o.oran], [5, 1, 1, 1, 1, 25]);
  const eski = ozet360({ ...temel, odev: [{ st: 'on_time', v: '2026-11-02', son: '2026-11-05' }, { st: null, v: '2026-11-02', son: '2026-11-05' }] }, '2026-11-29').odev!;
  assert.deepEqual([eski.teslim, eski.oran], [1, 50]);
});
