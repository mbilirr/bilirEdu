import { test } from 'node:test';
import assert from 'node:assert/strict';
import { veliKonulari } from '../src/lib/deneme/veliKurumKarne';
import { LGS_SUBJECTS } from '../src/lib/deneme/lgs';

// Aşama 442: aynı başlıklı ("Okuma") iki kazanım, biri %100 biri %0 → veliye TEK konu, iki listeye birden düşmez
const tr = LGS_SUBJECTS.find((s) => s.key === 'tr')!;
const row = (code: string, d: number, total: number, title = 'Okuma', ex = 'x1') => ({
  key: code, subjectKey: 'tr', code, label: `${code} ${title}`, short: title, title, text: `${code} kazanım metni`,
  questions: total, d, y: total - d, b: 0, total, rate: Math.round((d / total) * 100),
  per: { [ex]: { examId: ex, questions: [], d, y: total - d, b: 0, total, rate: 0 } },
  examCount: 1, firstRate: null, lastRate: null, lastExamId: ex, trend: null, status: 'gelisiyor' as const,
  lostNet: total - d, lostPoints: (total - d) * 4, perExamLoss: 0, fewData: false,
});

test('aynı adlı kazanımlar birleşir; çelişki yok', () => {
  const t = [{ subject: tr, rows: [row('T.8.3.1', 3, 3), row('T.8.3.5', 0, 3)], counts: {} as any, asked: 2, all: 2, pctAsked: 0, pctAll: null, bankUsed: false }];
  const k = veliKonulari(t as any, 'x1');
  const adlar = (l: { name: string }[]) => l.map((x) => x.name);
  assert.deepEqual(adlar(k.strong), []);
  assert.deepEqual(adlar(k.improve), []); // 6 soruda 3 doğru = %50: ne güçlü ne zayıf
});

test('tek soruya dayanan sonuç veliye yazılmaz; kanıt yazılır', () => {
  const t = [{ subject: tr, rows: [row('T.8.3.6', 0, 1, 'Sözcükte Anlam'), row('T.8.3.28', 1, 5, 'Yazım ve Noktalama')], counts: {} as any, asked: 2, all: 2, pctAsked: 0, pctAll: null, bankUsed: false }];
  const k = veliKonulari(t as any, 'x1');
  assert.equal(k.improve.length, 1);
  assert.equal(k.improve[0].name, 'Yazım ve Noktalama');
  assert.match(k.improve[0].hint, /^5 soruda 1 doğru/);
});

test('Türkçe "Okuma" gibi geniş başlıkta kazanımın kendisi yazılır', () => {
  const r = (code: string, text: string, d: number, total: number) => ({ ...row(code, d, total), text });
  const t = [{ subject: tr, rows: [r('T.8.3.5', 'Metindeki söz sanatlarını tespit eder.', 4, 4), r('T.8.3.14', 'Metnin konusunu ve ana fikrini belirler.', 0, 4), r('T.8.3.1', 'Okuduğu metindeki anlatım biçimlerini belirler.', 2, 4)], counts: {} as any, asked: 3, all: 3, pctAsked: 0, pctAll: null, bankUsed: false }];
  const k = veliKonulari(t as any, 'x1');
  assert.deepEqual(k.strong.map((x) => x.name), ['Metindeki söz sanatlarını tespit eder']);
  assert.deepEqual(k.improve.map((x) => x.name), ['Metnin konusunu ve ana fikrini belirler']);
});
