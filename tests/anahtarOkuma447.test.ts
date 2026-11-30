// Aşama 447: yayınevi cevap anahtarı okuma düzeltmeleri (Nitelik PDF + K12 Excel şablonu)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyFromPdfItems, parseKeySheets } from '../src/lib/deneme/anahtarExcel';
import * as D from '../src/lib/deneme/anahtarDuzen';
import { guessSubjectKey } from '../src/lib/deneme/optik';
import { LGS_SUBJECTS } from '../src/lib/deneme/lgs';

test('ders kısaltmaları: TCA ve "Sözel (TAR)" İnkılap sayılır', () => {
  assert.equal(guessSubjectKey('TCA'), 'sos');
  assert.equal(guessSubjectKey('Sözel (TAR)'), 'sos');
  assert.equal(guessSubjectKey('Sözel (TÜR)'), 'tr');
  assert.equal(guessSubjectKey('Sayısal (MAT)'), 'mat');
});

test('PDF: yan yana tablolar satır satır kaysa da hiçbir hücre düşmez', () => {
  const dersler: Array<[string, string, number]> = [['TÜRKÇE', 'BCCBADCBAADBBABCBADD', 0], ['TCA', 'CAACABDDBD', 1.25], ['DİN', 'DBACBCACDA', 1.6]];
  const items: any[] = [];
  dersler.forEach(([ad, cevap, kayma], d) => {
    const x = 30 + d * 60;
    items.push({ str: ad, x, y: 545, w: 30, h: 7 }, { str: 'SORU NO', x, y: 530, w: 20, h: 7 }, { str: 'DOĞRU CEVAP', x: x + 25, y: 530, w: 25, h: 7 });
    [...cevap].forEach((c, i) => {
      const y = 512 - i * 10 - i * kayma * 0.9; // her satırda biraz daha aşağı (Nitelik PDF'i gibi)
      items.push({ str: String(i + 1), x: x + 8, y: y + 0.3, w: 4, h: 7 }, { str: c, x: x + 34, y: y - 0.3, w: 5, h: 7 });
    });
  });
  const r = keyFromPdfItems(D as any, [items], LGS_SUBJECTS);
  for (const [ad, cevap] of dersler) {
    const k = guessSubjectKey(ad)!;
    assert.equal((r.questions[k] || []).map((q) => q.answer).join(''), cevap, ad);
  }
});

test('K12 Excel: "Açıklama Test Adı vs." sütunu, B soru no ve birleşik kazanım okunur', () => {
  const rows: unknown[][] = [
    ['SINAV ADI', '', 'NİTELİK YAY. 8. SINIF LGS 1. DENEME'],
    ['Sınav Türü', '', 8],
    ['CEVAP ANAHTARI'],
    ['Test No', 'Açıklama Test Adı vs.', 'A Soru No', 'B Soru No', 'Doğru Cevap', 'Kazanım Kodu veya Kazanım Metni', 'C Soru No', 'D Soru No', 'Kısa Cevap'],
    [1, 'Sözel (TÜR)', 1, 5, 'B', 'T.8.3.5. Bağlamdan yararlanarak bilmediği kelimelerin anlamını tahmin eder.'],
    [1, 'Sözel (TÜR)', 2, 6, 'C', 'T.8.3.5. Bağlamdan yararlanarak bilmediği kelimelerin anlamını tahmin eder.'],
    [2, 'Sözel (TAR)', 1, 7, 'C', 'İTA.8.1.1. Avrupa’daki gelişmelerin yansımalarını açıklar.'],
    [6, 'Sayısal (FEN)', 1, 3, 'A', '8.1.1.1. Mevsimlerin oluşumuna yönelik tahminlerde bulunur.'],
  ];
  const r = parseKeySheets([{ name: 'Sayfa1', rows }], LGS_SUBJECTS);
  assert.deepEqual(r.found.sort(), ['fen', 'sos', 'tr']);
  assert.deepEqual(r.questions.tr.map((q) => [q.no, q.bNo, q.answer, q.srcCode]), [[1, 5, 'B', 'T.8.3.5'], [2, 6, 'C', 'T.8.3.5']]);
  assert.equal(r.questions.sos[0].srcCode, 'İTA.8.1.1');
  assert.match(r.questions.fen[0].srcText || '', /^Mevsimlerin/);
});
