import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aşama 778: Öğrenci Bölümleri — Kaydet'ten önce "Kaydederseniz:" etki özeti
const s = readFileSync(new URL('../src/components/Admin/OgrenciBolumPanel.tsx', import.meta.url), 'utf8');

test('her bölüm için kapanınca ne olduğu yazılı', () => {
  for (const k of ['homework', 'etut', 'questions', 'plan', 'grades', 'messages', 'deneme']) assert.match(s, new RegExp(`\\n  ${k}: '`), k);
});

test('özet yalnız değişiklik varken ve düzenleme yetkisiyle görünür', () => {
  assert.match(s, /\{canEdit && etkiler\.length > 0 && \(/);
  assert.match(s, /if \(!dirty\) return \[\]/);
  assert.match(s, /id="ogrenci-bolum-etki"/);
});

test('kurumda kapalı bölüm özete girmez; kayıt mantığı değişmedi', () => {
  assert.match(s, /if \(capped\(b\) \|\| once\[b\.key\] === sonra\[b\.key\]\) continue;/);
  assert.match(s, /await saveOgrBolum\(kurumId, null, val\)/);
});
