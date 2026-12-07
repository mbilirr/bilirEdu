import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artimliPencere } from '../src/services/listeBirlestirme';

// Aşama 595: artımlı pencere, eski tam okumanın sonucuyla aynı olmalı.
const k = (id: string, v = 1) => ({ id, v });

test('değişen satır yeni hâliyle, değişmeyen yerel kopyayla gelir; silinen düşer; yeni görünür olan eksik sayılır', () => {
  const yerel = new Map([['a', k('a')], ['b', k('b')], ['sil', k('sil')]]);
  const degisen = new Map([['b', k('b', 2)], ['yeni', k('yeni')]]); // b değişti, 'yeni' eklendi
  const kimlikler = ['a', 'b', 'yeni', 'gorunur']; // 'sil' sunucuda yok, 'gorunur' yetkiyle yeni göründü
  const { satirlar, eksik } = artimliPencere(kimlikler, degisen, yerel);
  assert.deepEqual(satirlar.map((x) => `${x.id}:${x.v}`), ['a:1', 'b:2', 'yeni:1']);
  assert.deepEqual(eksik, ['gorunur']);
});

test('hiçbir şey değişmediyse pencere yerel kayıtlarla aynı kalır', () => {
  const yerel = new Map([['a', k('a')], ['b', k('b')]]);
  const { satirlar, eksik } = artimliPencere(['a', 'b'], new Map(), yerel);
  assert.deepEqual(satirlar, [yerel.get('a'), yerel.get('b')]);
  assert.deepEqual(eksik, []);
});
