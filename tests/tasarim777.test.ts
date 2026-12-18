import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aşama 777: öğrenci ana sayfası "Bana Gelenler" başında "Bugün" sekmesi (tek liste, en acili üstte)
const s = readFileSync(new URL('../src/components/Student/OgrenciAnaSayfa.tsx', import.meta.url), 'utf8');

test('Bugün sekmesi ilk sırada ve her zaman açık', () => {
  assert.match(s, /\{ id: 'bugun', ad: 'Bugün', icon: ListChecks, on: true, n: 0 \}/);
  const i = s.indexOf("id: 'bugun'"); const j = s.indexOf("id: 'odev', ad: 'Ödev'");
  assert.ok(i > 0 && i < j);
});

test('sıra: gecikmiş ödev, bugün ödev, bugün etüt, yarın ödev, yarın etüt, mesaj, oyun, bildirim', () => {
  assert.match(s, /sira: st === 'overdue' \? 0 : c\.c === 'bad' \? 1 : 3/);
  assert.match(s, /sira: e\.date === bugun \? 2 : 4/);
  assert.match(s, /bugunIsler\.sort\(\(a, b\) => a\.sira - b\.sira\)/);
});

test('Bugün sekmesi görüldü işaretlemez; başlık özeti onu saymaz', () => {
  assert.match(s, /bugun: \[\] as string\[\]/);
  assert.match(s, /sekmeler\.filter\(\(s\) => s\.id !== 'bugun'\)\.map/);
});
