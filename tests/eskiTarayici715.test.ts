// Aşama 715 (ACİL): "Tarayıcınız çok eski" uyarısı güncel tarayıcılarda çıkmamalı.
// 707'deki denetim new Function(...) kullanıyordu; sitenin güvenlik kuralı (CSP, 'unsafe-eval' yok) bunu her tarayıcıda
// engellediği için canlıda herkes uyarı gördü. Bu test betiği CSP'li bir ortam gibi (eval kapalı) çalıştırır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const betik = readFileSync('public/eski-tarayici.js', 'utf8');

function calistir(ua: string, eski: 'yok' | 'any' | 'cause' = 'yok', dolu = false) {
  const root = { innerHTML: '', childNodes: dolu ? [1] : [] };
  const P: any = { any: eski === 'any' ? undefined : () => {} };
  const E: any = eski === 'cause' ? function (m: string) { return { message: m }; } : Error;
  const ctx: any = {
    navigator: { userAgent: ua },
    document: { getElementById: (id: string) => (id === 'root' ? root : null) },
    Promise: P,
    String,
    Error: E,
  };
  ctx.window = { WeakRef: function () {} };
  vm.createContext(ctx, { codeGeneration: { strings: false, wasm: false } }); // CSP gibi: eval / new Function yasak
  vm.runInContext(betik, ctx);
  return /çok eski/.test(root.innerHTML);
}

const UA = {
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:133.0) Gecko/20100101 Firefox/133.0',
};

test('güncel tarayıcılar eval kapalıyken uyarı görmez', () => {
  for (const [ad, ua] of Object.entries(UA)) assert.equal(calistir(ua), false, ad);
});

test('gerçekten eski tarayıcı uyarı görür', () => {
  assert.equal(calistir(UA.chrome, 'any'), true);
  assert.equal(calistir('Mozilla/5.0 (iPhone; CPU iPhone OS 14_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.1.2 Mobile/15E148 Safari/604.1', 'cause'), true);
});

test('Chrome / Edge Safari 15 denetimine girmez; açılmış uygulamanın üzerine yazılmaz', () => {
  assert.equal(calistir(UA.chrome, 'cause'), false);
  assert.equal(calistir(UA.edge, 'cause'), false);
  assert.equal(calistir(UA.chrome, 'any', true), false);
});

test('betik kod üretmez (CSP: unsafe-eval yok)', () => {
  assert.ok(!/new Function|eval\(/.test(betik.replace(/^\s*\/\/.*$/gm, '')));
  const v = readFileSync('vercel.json', 'utf8');
  assert.ok(!/unsafe-eval/.test(v));
});
