// Aşama 725: telefon düzeni (tek sıra kart, süzgeç düğmesi, ay şeridi kayması, telefonda çakışma/durum yazısı)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('../src/components/Teacher/AkademikTakvim.tsx', import.meta.url), 'utf8');

test('telefonda kartlar tek sıra, süzgeçler düğme altında', () => {
  assert.match(s, /grid-flow-col auto-cols-\[46%\] overflow-x-auto snap-x/);
  assert.match(s, /id="akt-suzgec"/);
  assert.match(s, /\(!telefon \|\| suzgecAcik\) &&/);
});

test('ay şeridi seçili aya kayar; telefonda çakışma ve bekleyen durum yazıyla', () => {
  assert.match(s, /kap\.scrollLeft = btn\.offsetLeft/);
  assert.match(s, /<span className="ui-chip ui-chip-warning">Çakışıyor<\/span>/);
});
