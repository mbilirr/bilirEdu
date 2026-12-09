// Aşama 647: ders türü (normal / grup / soru çözüm) ve "birlikte girer" — ekrandaki taslak kuralı veritabanıyla aynı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { taslakUygula } from '../src/lib/dersProgramTaslak';
import type { DersTuru, ProgramSatiri } from '../src/services/dersService';

const satir = (id: string, sira: number, teacherId: string, tur?: DersTuru): ProgramSatiri => ({
  id, gun: 1, sira, classId: '8A', ders: 'Matematik', teacherId, gecerliBas: '2026-09-08', gecerliBit: null, tur,
});
const imza = (rows: ProgramSatiri[]) => rows.map((p) => `${p.sira}|${p.teacherId}|${p.tur || 'normal'}`).sort();
const DORT = ['T1', 'T2', 'T3', 'T4'];
const birlikteAcik = (c: string, d: string) => (c === '8A' && d === 'Matematik' ? DORT : []);
const birlikteKapali = () => [] as string[];

test('normal saat + birlikte açık: dersin bütün öğretmenleri yazılır (eski kural)', () => {
  const r = taslakUygula([], [{ tur: 'sinif', classId: '8A', gun: 1, sira: 1, ders: 'Matematik', teacherIds: ['T1'], dersTuru: 'normal' }], birlikteAcik);
  assert.deepEqual(imza(r), ['1|T1|normal', '1|T2|normal', '1|T3|normal', '1|T4|normal']);
});

test('normal saat + birlikte kapalı: yalnız seçilen öğretmen', () => {
  const r = taslakUygula([], [{ tur: 'sinif', classId: '8A', gun: 1, sira: 1, ders: 'Matematik', teacherIds: ['T2'], dersTuru: 'normal' }], birlikteKapali);
  assert.deepEqual(imza(r), ['1|T2|normal']);
});

test('grup dersi: birlikte açık olsa da yalnız seçilen öğretmenler, tür grup', () => {
  const r = taslakUygula([], [{ tur: 'sinif', classId: '8A', gun: 1, sira: 2, ders: 'Matematik', teacherIds: ['T1', 'T3'], dersTuru: 'grup' }], birlikteAcik);
  assert.deepEqual(imza(r), ['2|T1|grup', '2|T3|grup']);
});

test('öğretmen görünümü: grup saatine eklenen öğretmen saatin türünü alır, diğerleri eklenmez', () => {
  const kayitli = [satir('a', 3, 'T1', 'soru_cozum'), satir('b', 3, 'T2', 'soru_cozum')];
  const r = taslakUygula(kayitli, [{ tur: 'ogretmen', teacherId: 'T3', gun: 1, sira: 3, classId: '8A', ders: 'Matematik' }], birlikteAcik);
  assert.deepEqual(imza(r), ['3|T1|soru_cozum', '3|T2|soru_cozum', '3|T3|soru_cozum']);
});

test('öğretmen görünümü: grup saatinden çıkan öğretmen yalnız kendisi kalkar', () => {
  const kayitli = [satir('a', 4, 'T1', 'grup'), satir('b', 4, 'T2', 'grup')];
  const r = taslakUygula(kayitli, [{ tur: 'ogretmen', teacherId: 'T1', gun: 1, sira: 4, classId: null, ders: null }], birlikteAcik);
  assert.deepEqual(imza(r), ['4|T2|grup']);
});

test('türü olmayan eski satırlar normal sayılır (ortak kaldırma eskisi gibi)', () => {
  const kayitli = DORT.map((t, i) => satir(String(i), 5, t));
  const r = taslakUygula(kayitli, [{ tur: 'ogretmen', teacherId: 'T1', gun: 1, sira: 5, classId: null, ders: null }], birlikteAcik);
  assert.deepEqual(imza(r), []);
});

test('sınıf hücresi "saat" işlemiyle tür ile birlikte kaydedilir', () => {
  const s = readFileSync(new URL('../src/services/dersService.ts', import.meta.url), 'utf8');
  assert.match(s, /tur: 'saat', class_id: i\.classId[^\n]*ders_turu: i\.dersTuru \|\| 'normal'/);
  assert.match(s, /columns: 'id,gun,sira,class_id,ders,teacher_id,gecerli_bas,gecerli_bit,tur'/);
});
