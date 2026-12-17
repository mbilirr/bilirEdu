// Aşama 745 (B12-01): "Yüz doğru" rozeti 100 farklı soruyla; ekran sayacı SQL kuruluysa farklı soruyu gösterir
import test from 'node:test';
import assert from 'node:assert/strict';
import { yuzDogruNotu, yuzDogruSayac } from '../src/lib/oyunOzet';

test('sayaç: 745 SQL varsa farklı soru, yoksa eski kural (toplam doğru)', () => {
  assert.equal(yuzDogruSayac({ toplamDogru: 100, farkliDogru: 10 }), 10);
  assert.equal(yuzDogruSayac({ toplamDogru: 100, farkliDogru: null }), 100);
  assert.equal(yuzDogruNotu({ farkliDogru: 3 }), '100 farklı soruyu doğru bil');
  assert.equal(yuzDogruNotu({ farkliDogru: null }), 'Toplam 100 doğru');
});


test('ekran rozet sayacını ve notunu tek yerden okur', async () => {
  const { readFileSync } = await import('node:fs');
  const g = readFileSync('src/components/Student/oyna/Gelisimim.tsx', 'utf8');
  const sv = readFileSync('src/services/oyunOgrenciService.ts', 'utf8');
  assert.ok(g.includes('yuzDogruSayac(g)') && g.includes('yuzDogruNotu(g)'));
  assert.ok(!g.includes('g.toplamDogru, 100'), 'eski sayaç kalmadı');
  assert.ok(sv.includes("yuzDogruSayac({ toplamDogru: g.toplamDogru, farkliDogru: g.farkliDogru ?? null })"));
});
