// Aşama 786: sayfa zemini kareli defter + iki renk (turkuaz, limon); mavi/mor ışık yok, tek sabit katman.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync('src/index.css', 'utf8');
const zemin = css.slice(css.indexOf('  body::before {'), css.indexOf('@media print', css.indexOf('  body::before {')));

test('zemin renkleri tek yerde tanımlı ve iki renk kullanılıyor', () => {
  assert.match(css, /--color-zemin-1: #14b8a6;/);
  assert.match(css, /--color-zemin-2: #a3e635;/);
  assert.match(zemin, /var\(--color-zemin-1\)/);
  assert.match(zemin, /var\(--color-zemin-2\)/);
  assert.doesNotMatch(zemin, /--color-brand|--color-info/);
});

test('kare çizgisi gündüz gri, gece mercan kırmızısı', () => {
  assert.match(css, /--color-zemin-cizgi-gece: #f43f5e;/);
  assert.match(css, /:root\[data-theme="dark"\] \{\n    --zemin-cizgi: color-mix\(in oklab, var\(--color-zemin-cizgi-gece\) 22%/);
  assert.match(zemin, /var\(--zemin-cizgi\)/);
});

test('hız: sabit katman, sabit-ekli zemin ve resim yok', () => {
  assert.match(zemin, /position: fixed;/);
  assert.match(zemin, /transform: translateZ\(0\);/);
  assert.doesNotMatch(zemin, /url\(|background-attachment|animation/);
});

test('Odak ana sayfası ortak zemini örtmez', () => {
  const odak = fs.readFileSync('src/components/Home/odakKabuk.css', 'utf8');
  assert.match(odak, /background: transparent; \/\* Aşama 786/);
});
