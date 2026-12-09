// Aşama 643: ders programı — taslak kuralı (ortak ders) ve 1000 satırdan büyük programın sayfalı okunması
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { taslakUygula } from '../src/lib/dersProgramTaslak';
import type { ProgramSatiri } from '../src/services/dersService';

const satir = (id: string, gun: number, sira: number, classId: string, ders: string, teacherId: string): ProgramSatiri => ({
  id, gun, sira, classId, ders, teacherId, gecerliBas: '2026-09-08', gecerliBit: null,
});
const imza = (rows: ProgramSatiri[]) => rows.map((p) => `${p.gun}-${p.sira}|${p.classId}|${p.ders}|${p.teacherId}`).sort();
const ortakYok = () => [] as string[];

test('öğretmene boş saate ders yazılır', () => {
  const r = taslakUygula([], [{ tur: 'ogretmen', teacherId: 'T1', gun: 1, sira: 2, classId: '8A', ders: 'Matematik' }], ortakYok);
  assert.deepEqual(imza(r), ['1-2|8A|Matematik|T1']);
});

test('öğretmenin aynı saatteki eski dersi yenisiyle değişir', () => {
  const kayitli = [satir('a', 1, 2, '8A', 'Matematik', 'T1')];
  const r = taslakUygula(kayitli, [{ tur: 'ogretmen', teacherId: 'T1', gun: 1, sira: 2, classId: '8B', ders: 'Matematik' }], ortakYok);
  assert.deepEqual(imza(r), ['1-2|8B|Matematik|T1']);
});

test('ortak ders: bir öğretmen yazılınca diğer ortak öğretmenler de aynı saate yazılır', () => {
  const ortak = (c: string, d: string) => (c === '8A' && d === 'Matematik' ? ['T1', 'T2', 'T3'] : []);
  const r = taslakUygula([], [{ tur: 'ogretmen', teacherId: 'T2', gun: 3, sira: 1, classId: '8A', ders: 'Matematik' }], ortak);
  assert.deepEqual(imza(r), ['3-1|8A|Matematik|T1', '3-1|8A|Matematik|T2', '3-1|8A|Matematik|T3']);
});

test('ortak ders: öğretmenden kaldırılınca o saat bütün ortak öğretmenlerden kalkar', () => {
  const ortak = (c: string, d: string) => (c === '8A' && d === 'Matematik' ? ['T1', 'T2'] : []);
  const kayitli = [satir('a', 1, 1, '8A', 'Matematik', 'T1'), satir('b', 1, 1, '8A', 'Matematik', 'T2'), satir('c', 1, 2, '8A', 'Matematik', 'T1')];
  const r = taslakUygula(kayitli, [{ tur: 'ogretmen', teacherId: 'T1', gun: 1, sira: 1, classId: null, ders: null }], ortak);
  assert.deepEqual(imza(r), ['1-2|8A|Matematik|T1']);
});

test('sınıf görünümü: saat yeni dersle değişir, boşaltılınca kalkar', () => {
  const kayitli = [satir('a', 2, 4, '7C', 'Fen Bilimleri', 'T5')];
  const degis = taslakUygula(kayitli, [{ tur: 'sinif', classId: '7C', gun: 2, sira: 4, ders: 'Türkçe', teacherIds: ['T6'] }], ortakYok);
  assert.deepEqual(imza(degis), ['2-4|7C|Türkçe|T6']);
  const bos = taslakUygula(kayitli, [{ tur: 'sinif', classId: '7C', gun: 2, sira: 4, ders: null, teacherIds: [] }], ortakYok);
  assert.deepEqual(imza(bos), []);
});

test('sınıf görünümü: ortak derste seçilenden bağımsız bütün ortak öğretmenler yazılır (veritabanı kuralı 239)', () => {
  const ortak = (c: string, d: string) => (c === '7C' && d === 'İngilizce' ? ['T7', 'T8'] : []);
  const r = taslakUygula([], [{ tur: 'sinif', classId: '7C', gun: 5, sira: 6, ders: 'İngilizce', teacherIds: ['T7'] }], ortak);
  assert.deepEqual(imza(r), ['5-6|7C|İngilizce|T7', '5-6|7C|İngilizce|T8']);
});

test('başka saatlere ve başka sınıflara dokunulmaz', () => {
  const kayitli = [satir('a', 1, 1, '8A', 'Türkçe', 'T1'), satir('b', 1, 2, '8B', 'Fen Bilimleri', 'T2')];
  const r = taslakUygula(kayitli, [{ tur: 'sinif', classId: '8A', gun: 1, sira: 3, ders: 'Matematik', teacherIds: ['T3'] }], ortakYok);
  assert.deepEqual(imza(r), ['1-1|8A|Türkçe|T1', '1-2|8B|Fen Bilimleri|T2', '1-3|8A|Matematik|T3']);
});

test('1000 satır sınırı: program ve sınıf ders öğretmenleri sayfalı okunur (tek istek değil)', () => {
  const kaynak = readFileSync(new URL('../src/services/dersService.ts', import.meta.url), 'utf8');
  const govde = (ad: string) => {
    const bas = kaynak.indexOf(`export async function ${ad}(`);
    assert.ok(bas >= 0, `${ad} bulunamadı`);
    return kaynak.slice(bas, kaynak.indexOf('\n}\n', bas));
  };
  for (const ad of ['guncelProgram', 'sinifDersOgretmenleri']) {
    const g = govde(ad);
    assert.match(g, /fetchAllRows\(/, `${ad} sayfalı okumalı`);
    assert.doesNotMatch(g, /supabase\s*\.from\(/, `${ad} tek istekle okumamalı`);
  }
});
