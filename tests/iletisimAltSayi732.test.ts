// Aşama 732: İletişim menüsünde alt sayfa sayıları rozetle aynı kaynaktan (kaynak metinden; tarayıcı gerekmez)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const oku = (p: string) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const app = oku('App.tsx');
const alt = oku('components/Layout/altSayfalar.ts');
const sol = oku('components/Layout/SolMenu.tsx');
const alttan = oku('components/Layout/BottomNav.tsx');
const etut = oku('components/Teacher/etutNotlari.ts');

test('rozet = Gelen mesajlar + Etüt notları (aynı işlevler)', () => {
  assert.match(app, /okunmamisMesaj = useVeriSecici\(\['mesaj'\], \(\) => dataService\.okunmamisMesajlar\(\)\.length\)/);
  assert.match(app, /unreadMessagesCount = okunmamisMesaj \+ \(authSession\?\.role === 'teacher' \? etutNoteUnseen : 0\)/);
  assert.match(alt, /id: 'inbox', title: 'Gelen mesajlar', yeni: \(\) => dataService\.okunmamisMesajlar\(\)\.length/);
  assert.match(alt, /id: 'etutNotes', title: 'Etüt notları', yeni: \(\) => gorulmemisEtutNotuSayisi\(\)/);
  // kanca ve menü aynı sayım işlevini kullanır
  assert.match(etut, /useVeriSecici\(\['etut'\], \(\) => gorulmemisEtutNotuSayisi\(seen\)\)/);
});

test('rozete girmeyen alt sayfada sayı yok', () => {
  const blok = /messages: \(\) => \(\{[\s\S]*?\}\),/.exec(alt)?.[0] || '';
  assert.equal((blok.match(/yeni:/g) || []).length, 2);
});

test('üç menü de sayıyı ve kırmızıyı çizer', () => {
  assert.match(sol, /title: x\.title, yeni: x\.yeni/);
  assert.match(sol, /data-yeni=\{altYeniVar\(a\) \|\| undefined\}/);
  assert.equal((alttan.match(/<AltSayfaAdi a=\{a\} \/>/g) || []).length, 2);
  assert.equal((alttan.match(/altYeniVar\(a\)/g) || []).length, 2);
});
