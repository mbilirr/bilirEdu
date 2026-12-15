// Aşama 712: öğretmen geri bildirimi (B13-01) ve dönem ödev özeti (B13-03)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buDonem, donemAraligi, donemOzeti, donemOzetiCsv } from '../src/lib/odevDonemOzeti';
import { teslimHaritasi } from '../src/lib/odevDurum';
import type { ClassGroup, Homework, HomeworkSubmission, Student } from '../src/types';

test('dönem aralığı', () => {
  const d = new Date('2026-12-15T10:00:00');
  assert.deepEqual(donemAraligi('1', d), { bas: '2026-08-01', bit: '2027-01-31' });
  assert.deepEqual(donemAraligi('2', d), { bas: '2027-02-01', bit: '2027-07-31' });
  assert.equal(buDonem(d), '1');
  assert.equal(buDonem(new Date('2027-03-02T10:00:00')), '2');
});

test('öğrenci başına sayım ve önerilen not', () => {
  const classes = [{ id: 'c1', name: '8-A' }, { id: 'c2', name: '8-B' }] as ClassGroup[];
  const students = [
    { id: 'a', name: 'Ali', classId: 'c1' },
    { id: 'b', name: 'Banu', classId: 'c1' },
    { id: 'z', name: 'Zeki', classId: 'c2' },
  ] as Student[];
  const hw = (id: string, due: string, extra: Partial<Homework> = {}) => ({ id, title: id, subject: 'Fen', dueDate: due, assignedTo: 'all', targetClassIds: ['c1'], ...extra }) as Homework;
  const homeworks = [hw('h1', '2026-10-01'), hw('h2', '2026-11-01'), hw('h3', '2026-12-01'), hw('h4', '2026-12-05'), hw('eski', '2026-03-01'), hw('h5', '2026-12-10', { hedefOgrenciler: ['b'] })];
  const s = (h: string, st: string, d: any, late = false) => ({ id: h + st, homeworkId: h, studentId: st, checkStatus: d, status: late ? 'late' : 'on_time', ogrenciTeslimAt: late ? '2026-10-02' : null }) as HomeworkSubmission;
  const subs = [s('h1', 'a', 'yapti'), s('h2', 'a', 'yapti', true), s('h3', 'a', 'eksik'), s('h4', 'a', 'izinli'), s('h1', 'b', 'yapmadi'), s('eski', 'a', 'yapti')];
  const r = donemOzeti(homeworks, teslimHaritasi(subs), students, classes, 'c1', { bas: '2026-08-01', bit: '2027-01-31' });
  assert.equal(r.odevSayisi, 5);
  const a = r.satirlar.find((x) => x.ogrenci.id === 'a')!;
  assert.deepEqual([a.verilen, a.yapti, a.gec, a.eksik, a.izinli, a.isaretsiz], [4, 2, 1, 1, 1, 0]);
  assert.equal(a.oran, 67); // 2 / 3
  assert.equal(a.oneri, Math.round((100 + 85 + 50) / 3));
  const b = r.satirlar.find((x) => x.ogrenci.id === 'b')!;
  assert.deepEqual([b.verilen, b.yapmadi, b.isaretsiz, b.oneri], [5, 1, 4, 0]);
  const csv = donemOzetiCsv(r.satirlar);
  assert.ok(csv.startsWith('﻿Öğrenci;'));
  assert.equal(csv.trim().split('\r\n').length, 3);
});

test('geri bildirim: öğrenci puansız geri bildirimi de görür; veli sayfası metni gösterir', () => {
  const p = readFileSync(new URL('../src/components/Student/StudentPortal.tsx', import.meta.url), 'utf8');
  assert.ok(/\|\| !!mySubmission\?\.feedback\)/.test(p));
  const v = readFileSync(new URL('../api/_veli.js', import.meta.url), 'utf8');
  assert.ok(/class="geri">Öğretmen: \$\{esc\(o\.geri\)\}/.test(v));
  const o = readFileSync(new URL('../src/services/veri/odevEtut.ts', import.meta.url), 'utf8');
  assert.ok(/rpc\('odev_geri_bildirim_kaydet'/.test(o));
});
