// Aşama 781: erişilebilirlik denetim betiği yalnız geliştirmede, yalnız sahte veriyle çalışır.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const paket = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const betik = fs.readFileSync('scripts/erisilebilirlik/denetim.mjs', 'utf8');
const sahte = fs.readFileSync('scripts/erisilebilirlik/sahte-sunucu.mjs', 'utf8');

test('npm komutu ve geliştirme paketleri tanımlı, uygulama paketlerine girmedi', () => {
  assert.equal(paket.scripts['denetim:erisilebilirlik'], 'node scripts/erisilebilirlik/denetim.mjs');
  assert.ok(paket.devDependencies['axe-core']);
  assert.ok(paket.devDependencies['playwright-core']);
  assert.ok(!paket.dependencies['axe-core'] && !paket.dependencies['playwright-core']);
});

test('derleme sahte adres ve sahte anahtarla yapılır, canlı ortam değişkeni okunmaz', () => {
  assert.match(betik, /VITE_SUPABASE_URL: sahte, VITE_SUPABASE_ANON_KEY: 'sahte-anahtar'/);
  assert.doesNotMatch(betik, /supabase\.co|vercel\.app|process\.env\.VITE_/);
  assert.doesNotMatch(sahte, /supabase\.co|vercel\.app/);
});

test('tarayıcıdan dışarıya istek çıkmaz, yalnız 127.0.0.1', () => {
  assert.match(betik, /ctx\.route\(\/\^https\?:\\\/\\\/\(\?!127\\\.0\\\.0\\\.1\|localhost\)\/, \(r\) => r\.abort\(\)\)/);
});

test('Safari motoru seçilebilir ve yeni bulgu denetimi kırmızı yapar', () => {
  assert.match(betik, /MOTOR === 'webkit'/);
  assert.match(betik, /process\.exitCode = 1/);
});
