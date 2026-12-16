// Aşama 728: ay ızgarası klavye/erişilebilirlik, tek canlı kanal, kapalı bölüm notu, Android Excel türü, öğretmen kapsamı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const oku = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const s = oku('services/akademikTakvimService.ts');
const t = oku('components/Teacher/AkademikTakvim.tsx');

test('ay ızgarası: satırlar, tek sekme durağı, ok tuşları, bugün etiketi', () => {
  const a = oku('components/Teacher/takvim/AyIzgarasi.tsx');
  assert.match(a, /role="row"/);
  assert.match(a, /tabIndex=\{s === durak \? 0 : -1\}/);
  assert.match(a, /ArrowLeft: -1/);
  assert.match(a, /aria-current=\{bugunMu \? 'date' : undefined\}/);
  assert.match(a, /bugunMu \? ', bugün' : ''/);
});

test('takvim kanalı kurum başına tek', () => {
  assert.match(s, /const ortakKanal = new Map/);
  assert.match(s, /function kanalAc\(kurumId: string/);
});

test('bölüm kapatılınca "etkinlik yok" yerine açık not', () => {
  assert.match(s, /export async function takvimBolumuAcik/);
  assert.match(t, /Akademik takvim bu kurumda kapatıldı/);
});

test('Excel seçici türü de bildirir; ayar açıklaması güncel', () => {
  assert.match(oku('components/Teacher/takvim/ExcelPenceresi.tsx'), /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/);
  assert.match(oku('services/kurumTanimlari.ts'), /Kapatınca hatırlatmalar ve talepten takvime aktarım da durur/);
});

test('öğretmen kapsamı: tür, okuma, Excel, pencere, süzgeç', () => {
  assert.match(s, /export type AktKapsam = 'ogrenci' \| 'veli' \| 'ogretmen'/);
  assert.match(s, /kapsam: kapsamCevir\(r\.kapsam\)/);
  assert.match(oku('lib/akademikTakvimExcel.ts'), /ÖĞRETMEN\/\.test/);
  assert.match(oku('components/Teacher/takvim/EtkinlikPenceresi.tsx'), /\{ value: 'ogretmen', label: 'Öğretmen' \}/);
  assert.match(t, /id: 'akt-kapsam-ogretmen'/);
});
