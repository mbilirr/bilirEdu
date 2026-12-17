// Aşama 734: vercel.json güvenlik başlığındaki (CSP script-src) tema betiği özeti, index.html'deki satır içi
// tema betiğinin gerçek özetiyle aynı olmalı. Eşleşmezse tarayıcı betiği her sayfada engeller: koyu temada
// açılışta açık renk parlaması + konsol hatası (Oyunlar denetimi B18-04). index.html'deki betik değişirse
// bu test düşer; vercel.json'daki özet aynı pakette güncellenir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

const oku = (p: string) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const satirIciBetikler = (html: string) =>
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

const ozet = (metin: string) => `'sha256-${crypto.createHash('sha256').update(metin, 'utf8').digest('base64')}'`;

const cspScriptSrc = () => {
  const vercel = JSON.parse(oku('vercel.json'));
  const degerler: string[] = [];
  for (const kural of vercel.headers ?? []) {
    for (const b of kural.headers ?? []) {
      if (String(b.key).toLowerCase() === 'content-security-policy') degerler.push(String(b.value));
    }
  }
  assert.ok(degerler.length > 0, 'vercel.json içinde CSP başlığı yok');
  return degerler.map((v) => {
    const m = v.match(/script-src ([^;]*)/);
    assert.ok(m, 'CSP içinde script-src yok');
    return m[1].split(/\s+/).filter(Boolean);
  });
};

test('index.html satır içi betiklerinin her birinin özeti CSP script-src içinde', () => {
  const betikler = satirIciBetikler(oku('index.html'));
  assert.ok(betikler.length > 0, 'index.html içinde satır içi tema betiği bulunamadı');
  for (const kaynaklar of cspScriptSrc()) {
    for (const b of betikler) assert.ok(kaynaklar.includes(ozet(b)), `CSP özeti eksik: ${ozet(b)}`);
  }
});

test('CSP içinde kullanılmayan (eski) betik özeti kalmaz', () => {
  const gecerli = new Set(satirIciBetikler(oku('index.html')).map(ozet));
  for (const kaynaklar of cspScriptSrc()) {
    for (const k of kaynaklar.filter((x) => x.startsWith("'sha256-"))) assert.ok(gecerli.has(k), `eski özet: ${k}`);
  }
});
