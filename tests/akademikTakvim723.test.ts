// Aşama 723: iptal edilen etkinlik çakışmaya / sayılara katılmaz, üstü çizili görünür, ana sayfada gizlenir
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const oku = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('takvim sayfası: iptal çakışma, hafta, ay ve kontrol sayısına girmez', () => {
  const s = oku('components/Teacher/AkademikTakvim.tsx');
  assert.match(s, /const iptalKeys = useMemo/);
  assert.match(s, /!iptalKeys\.has\(g\.key\) &&\s*gunleri\(g\)/);
  for (const k of ['hafta', 'ay', 'kontrol']) assert.match(s, new RegExp(`${k}: \\(g\\) => !iptalMi\\(g\\)`));
  assert.match(s, /line-through/);
  assert.match(s, /useAktDurumlar\(!!kurumId, yilAraligi\(yil\)\.bas\)/);
});

test('ay ızgarası iptali çizer; ana sayfa kancası iptali gizler', () => {
  assert.match(oku('components/Teacher/takvim/AyIzgarasi.tsx'), /iptal\?\.has\(g\.key\) && 'line-through/);
  assert.match(oku('components/Teacher/HaftaninFaaliyetleri.tsx'), /durum\?\.durum !== 'iptal'/);
});
