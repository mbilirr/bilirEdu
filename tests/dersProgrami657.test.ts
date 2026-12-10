// Aşama 657: tasarım ve erişilebilirlik turu — kaynak denetimi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('program ızgarası: tablo adı ve satır başlığı; "Kaydet" yerine Yayımla dili', () => {
  const p = oku('src/components/Admin/ProgramPanel.tsx');
  assert.match(p, /<caption className="sr-only">/);
  assert.match(p, /<th scope="row" className="text-center font-bold/);
  assert.doesNotMatch(p, /\(kaydedilmedi\)|'Önce değişiklikleri kaydedin'/);
});

test('vekil masası seçimleri dar ekrana sığar', () => {
  const v = oku('src/components/Teacher/VekilMasasi.tsx');
  assert.match(v, /ui-field w-60 max-w-full/);
  assert.match(v, /ui-field h-8 w-72 max-w-full/);
});
