import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aşama 772: her pencere boyunu açıkça söyler; denetim kuralı yeni boysuz pencereyi yakalar
const denetim = readFileSync(new URL('../scripts/tasarim-denetimi.mjs', import.meta.url), 'utf8');
const oku = (f: string) => readFileSync(new URL('../src/components/' + f, import.meta.url), 'utf8');

test('denetimde pencere boyu kuralı var', () => {
  assert.match(denetim, /function pencereBoyuDenetimi/);
  assert.match(denetim, /pencereBoyuDenetimi\(rel, metin, hatalar\)/);
});

test('önceden boysuz pencereler artık açık boylu (md: görünüm aynı)', () => {
  for (const f of ['Auth/PortalSecimi.tsx', 'Auth/HesapSecimi.tsx', 'Layout/Kisayollar.tsx', 'Teacher/KitapGorevAktar.tsx', 'Teacher/StudyPlanBooksModal.tsx', 'Teacher/StudyPlanTaskModal.tsx', 'Teacher/takvim/EtkinlikPenceresi.tsx', 'Teacher/ogrenciler/CakisanOgrenciPenceresi.tsx', 'Teacher/ogrenciler/SinifFormPenceresi.tsx', 'Teacher/oyunlar/AnahtarDuzelt.tsx']) {
    assert.match(oku(f), /<Modal size="md"/, f);
  }
});
