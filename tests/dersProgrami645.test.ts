// Aşama 645: öğrenci vekil öğretmeni görür + sınıf öğretmeni kendi sınıfının programını görür (kaynak denetimi)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const govde = (kaynak: string, ad: string) => {
  const bas = kaynak.indexOf(`export async function ${ad}(`);
  assert.ok(bas >= 0, `${ad} bulunamadı`);
  return kaynak.slice(bas, kaynak.indexOf('\n}\n', bas));
};

test('öğrenci programı vekil adını okur', () => {
  assert.match(govde(oku('services/dersService.ts'), 'ogrenciProgrami'), /vekilAd:\s*String\(h\.vekil_ad \|\| ''\)/);
});

test('öğretmen haftası sınıf öğretmeni olduğu sınıfları okur (SQL yoksa boş liste)', () => {
  const g = govde(oku('services/dersService.ts'), 'haftaOku');
  assert.match(g, /Array\.isArray\(r\?\.siniflarim\)/);
  assert.match(g, /siniflarim \}/);
});

test('öğrenci ekranları vekil varsa vekilin adını gösterir', () => {
  assert.match(oku('components/Student/StudentDersProgrami.tsx'), /h\.vekilAd \?/);
  assert.match(oku('components/Student/OgrenciAnaSayfa.tsx'), /h\.vekilAd \? `Vekil: /);
});

test('sınıfımın programı yalnız sınıf öğretmenine çizilir ve erişilebilir tablodur', () => {
  assert.match(oku('components/Teacher/DersProgramim.tsx'), /veri\.siniflarim\.length > 0 && <SinifimProgrami/);
  const s = oku('components/Teacher/SinifimProgrami.tsx');
  assert.match(s, /<caption/);
  assert.match(s, /scope="col"/);
  assert.match(s, /scope="row"/);
  assert.match(s, /haftaOku\(bas, \{ classId: secili \}\)/);
});
