// Aşama 707: geriye bakışlı (?<= / ?<!) düzenli ifadelerin yerine yazılanlar, eskisiyle BİREBİR aynı sonuç verir
// (Safari 16.4 öncesi geriye bakışı okuyamadığı için). Rastgele metinlerle eski ve yeni karşılaştırılır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { sayfalariOku, birlestir, type Aralik } from '../src/lib/kitapSayfa';

let tohum = 707;
const rnd = () => ((tohum = (tohum * 1103515245 + 12345) % 2147483648) / 2147483648);
const PARCA = ['a', 'B', 'Ç', 'ğ', 'İ', 'ö', 'Ş', 'ü', '1', '2', '9', '0', '83', '.', '.', ';', '!', '?', ',', ' ', ' ', '  ', '\n', '“', '”', '"', '\u0000', '-', '–', 'ile', 've', 'sayfa', 'Sayfa', 'sayfalar', 'sayfası', 's.', 'sf', 'syf.', 'no', 'soru', 'test', 'arası', ':', '/', '&', 'Ali', 'Yanılgı'];
const metin = (n: number) => Array.from({ length: n }, () => PARCA[Math.floor(rnd() * PARCA.length)]).join('');
const ORNEK = Array.from({ length: 4000 }, (_, i) => metin(1 + (i % 40)));

test('okuyucu: cümle bölme eskisiyle aynı', () => {
  for (const t of ORNEK) {
    const eski = t.split(/(?<=[.;!?])\s+(?=[A-ZÇĞİÖŞÜ0-9“"\u0000])/);
    const yeni = t.replace(/([.;!?])\s+(?=[A-ZÇĞİÖŞÜ0-9“"\u0000])/g, '$1\u0002').split('\u0002');
    assert.deepEqual(yeni, eski, JSON.stringify(t));
  }
});

test('rehber: yanılgı ve hazırlık bölmeleri eskisiyle aynı', () => {
  for (const t of ORNEK) {
    assert.deepEqual(t.replace(/([.;])\s+/g, '$1\u0002').split('\u0002'), t.split(/(?<=[.;])\s+/), JSON.stringify(t));
    const eski = t.split(/(?<=[^\d\s]\.)\s+(?=[A-ZÇĞİÖŞÜ0-9])|;\s+/);
    const yeni = t.replace(/([^\d\s]\.)\s+(?=[A-ZÇĞİÖŞÜ0-9])|;\s+/g, (_, n) => (n ? n + '\u0002' : '\u0002')).split('\u0002');
    assert.deepEqual(yeni, eski, JSON.stringify(t));
  }
});

test('kitap sayfası okuma eskisiyle aynı', () => {
  // 701'deki eski (geriye bakışlı) okuyucu, karşılaştırma için
  const SAYI = String.raw`\d{1,4}`;
  const ARA = String.raw`\s*(?:-|–|—|ile)\s*`;
  const P = String.raw`${SAYI}(?:${ARA}${SAYI})?`;
  const AYRAC = String.raw`(?:\s*(?:,|;|/|\bve\b|&|\.)\s*|\s+)`;
  const LISTE = String.raw`${P}(?:${AYRAC}${P})*`;
  const KELIME = String.raw`(?:sayfa\p{L}*|syf\.?|sf\.?|s\.)`;
  const MIKTAR_DEGIL = String.raw`(?!\d)(?![.,]\d)(?!\s*(?:soru|test|dk|dakika|tane|adet|kez|defa))`;
  const ONCE = new RegExp(String.raw`(?<![\p{L}\d])${KELIME}\s*:?\s*(?:no\.?\s*)?(${LISTE})${MIKTAR_DEGIL}`, 'giu');
  const SONRA = new RegExp(String.raw`(?<![\p{L}\d.])(${LISTE})\s*(?:\.\s*${KELIME}|(?:arası\p{L}*\s*)?sayfalar\p{L}*|arası\p{L}*\s*sayfa\p{L}*)`, 'giu');
  const parca = (liste: string, out: Aralik[]) => {
    for (const m of liste.matchAll(new RegExp(String.raw`(${SAYI})(?:${ARA}(${SAYI}))?`, 'giu'))) {
      let a = Number(m[1]);
      let b = m[2] ? Number(m[2]) : a;
      if (a > b) [a, b] = [b, a];
      if (a < 1 || b > 5000 || b - a > 2000) continue;
      out.push([a, b]);
    }
  };
  const eskiOku = (t: string) => {
    const out: Aralik[] = [];
    for (const m of t.matchAll(ONCE)) parca(m[1], out);
    for (const m of t.matchAll(SONRA)) parca(m[1], out);
    return birlestir(out);
  };
  for (const t of ORNEK) assert.deepEqual(sayfalariOku(t), eskiOku(t), JSON.stringify(t));
});

test('uygulama kodunda geriye bakışlı düzenli ifade kalmadı', () => {
  const bul = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? bul(`${dir}/${e.name}`) : /\.(ts|tsx)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  const kalan = bul('src').filter((f) =>
    readFileSync(f, 'utf8')
      .split('\n')
      .some((s) => !/^\s*\/\//.test(s) && /\(\?<[=!]/.test(s))
  );
  assert.deepEqual(kalan, []);
});
