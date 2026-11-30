// Aşama 447: boş cevap anahtarı / kazanım şablonu — doldurulup yüklenince sistemin okuyucusu hatasız okumalı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { sablonSayfalari, SABLON_BASLIK } from '../src/lib/deneme/anahtarSablon';
import { readKeyExcel } from '../src/lib/deneme/anahtarExcel';
import { LGS_SUBJECTS, subjectsForGrade } from '../src/lib/deneme/lgs';

const BANK = [
  { code: 'T.8.3.5', subject: 'Türkçe', text: 'Metnin konusunu belirler.', konu: 'Okuma' },
  { code: 'M.8.1.1.1', subject: 'Matematik', text: 'Çarpanları bulur.', konu: 'Çarpanlar' },
  { code: 'F.8.1.1.1', subject: 'Fen Bilimleri', text: 'Mevsimleri açıklar.', konu: 'Mevsimler' },
  { code: 'X.1', subject: 'Bilinmeyen', text: 'Atlanır', konu: '' },
];
const HARF = 'ABCD';

function dosya(sayfalar: ReturnType<typeof sablonSayfalari>) {
  const wb = XLSX.utils.book_new();
  for (const s of sayfalar) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.satirlar), s.ad);
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new File([buf], 'sablon.xlsx');
}

test('şablon: dersler ve soru numaraları denemeden, kazanımlar bankadan', () => {
  const s = sablonSayfalari(LGS_SUBJECTS, BANK, '8');
  assert.deepEqual(s.map((x) => x.ad), ['Cevap Anahtarı', 'Kazanımlar', 'Nasıl doldurulur']);
  assert.deepEqual(s[0].satirlar[0], SABLON_BASLIK);
  assert.equal(s[0].satirlar.length, 1 + 90);
  assert.deepEqual(s[0].satirlar[21], ['T.C. İnkılap Tarihi ve Atatürkçülük', 1, '', '', '', '']);
  assert.deepEqual(s[1].satirlar.slice(1).map((r) => r[1]), ['T.8.3.5', 'M.8.1.1.1', 'F.8.1.1.1']);
  assert.equal(sablonSayfalari(subjectsForGrade('6'), [], '6')[0].satirlar.length, 1 + 15 + 10 + 10 + 10 + 15 + 15);
});

test('doldurulmuş şablon cevap, B karşılığı ve kazanım koduyla okunur', async () => {
  const s = sablonSayfalari(LGS_SUBJECTS, BANK, '8');
  s[0].satirlar = s[0].satirlar.map((r, i) => {
    if (i === 0) return r;
    const no = r[1] as number;
    const ders = LGS_SUBJECTS.find((x) => x.name === r[0])!;
    return [r[0], no, HARF[(no + i) % 4], ders.count + 1 - no, ders.key === 'tr' && no === 3 ? 'T.8.3.5' : '', ''];
  });
  const r = await readKeyExcel(dosya(s), LGS_SUBJECTS);
  assert.deepEqual(r.found.sort(), ['din', 'fen', 'ing', 'mat', 'sos', 'tr']);
  for (const d of LGS_SUBJECTS) assert.equal(r.questions[d.key].length, d.count, d.key);
  const satir = s[0].satirlar.findIndex((x) => x[0] === 'Matematik' && x[1] === 7);
  assert.equal(r.questions.mat[6].answer, s[0].satirlar[satir][2]);
  assert.equal(r.questions.mat[6].bNo, 14);
  assert.equal(r.questions.tr[2].srcCode, 'T.8.3.5');
});

test('yalnız kazanım girilen şablon (cevapsız) kazanım listesi olarak okunur', async () => {
  const s = sablonSayfalari(LGS_SUBJECTS, BANK, '8');
  s[0].satirlar = s[0].satirlar.map((r, i) => (i === 0 ? r : [r[0], r[1], '', '', r[0] === 'Türkçe' ? 'T.8.3.5' : '', '']));
  const r = await readKeyExcel(dosya(s), LGS_SUBJECTS);
  assert.ok(r.questions.tr?.length === 20);
  assert.equal(r.questions.tr[0].srcCode, 'T.8.3.5');
});

test('kazanım bankası şablonu doldurulunca bankanın okuyucusu okur; boş şablon hiçbir şey yazmaz', async () => {
  const { bankaSablonSayfalari } = await import('../src/lib/deneme/anahtarSablon');
  const { readKazanimFile } = await import('../src/lib/deneme/kazanimBank');
  const bos = await readKazanimFile(dosya(bankaSablonSayfalari(LGS_SUBJECTS, '8')), '', '8');
  assert.equal(bos.rows.length, 0);
  const s = bankaSablonSayfalari(LGS_SUBJECTS, '8');
  s[0].satirlar.push(['Fen Bilimleri', '', 'F.8.1.1.1', 'Mevsimlerin oluşumuna yönelik tahminlerde bulunur.', 'Mevsimler', 'a) Eksen eğikliği vurgulanır.']);
  s[0].satirlar.push(['Matematik', '8', 'M.8.1.1.1', 'Verilen pozitif tam sayıların çarpanlarını bulur.', 'Çarpanlar ve Katlar', '']);
  s[0].satirlar.push(['Türkçe', '', '', 'Kodsuz satır okunmaz', '', '']);
  const r = await readKazanimFile(dosya(s), '', '8');
  assert.deepEqual(r.rows.map((x) => [x.code, x.subject, x.grade, x.konu]), [
    ['F.8.1.1.1', 'Fen Bilimleri', '8', 'Mevsimler'],
    ['M.8.1.1.1', 'Matematik', '8', 'Çarpanlar ve Katlar'],
  ]);
  assert.equal(r.rows[0].alt?.length, 1);
});

test('kazanım kodu ve metni ayrı ya da aynı hücrede yazılsa da iki şablon okur (Aşama 447)', async () => {
  const { bankaSablonSayfalari } = await import('../src/lib/deneme/anahtarSablon');
  const { readKazanimFile, kodMetinAyir } = await import('../src/lib/deneme/kazanimBank');
  const D: Array<[string, string]> = [
    ['T.8.3.1', 'Metnin konusunu belirler.'],
    ['', 'T.8.3.2. Metnin ana fikrini belirler.'],
    ['T.8.3.3. Metnin yardımcı fikirlerini belirler.', ''],
    ['T.8.3.4', 'T.8.3.4 Metindeki iş ve işlem basamaklarını kavrar.'],
    ['', 'T.8.3.5 - Metnin içeriğini yorumlar.'],
  ];
  const b = bankaSablonSayfalari(LGS_SUBJECTS, '8');
  for (const [k, t] of D) b[0].satirlar.push(['Türkçe', '', k, t, '', '']);
  const rb = await readKazanimFile(dosya(b), '', '8');
  assert.deepEqual(rb.rows.map((x) => x.code), ['T.8.3.1', 'T.8.3.2', 'T.8.3.3', 'T.8.3.4', 'T.8.3.5']);
  assert.ok(rb.rows.every((x) => !/^T\.8/.test(x.text)));
  assert.deepEqual(kodMetinAyir('', '3.5 kat artar.'), { code: '', txt: '3.5 kat artar.' });
  assert.deepEqual(kodMetinAyir('8.1.1.2', 'Bir başka kod 8.1.1.3 değil'), { code: '8.1.1.2', txt: 'Bir başka kod 8.1.1.3 değil' });

  const s = sablonSayfalari(LGS_SUBJECTS, [], '8');
  s[0].satirlar = s[0].satirlar.map((r, i) => (i === 0 ? r : r[0] === 'Türkçe' && (r[1] as number) <= 5 ? [r[0], r[1], 'A', '', D[(r[1] as number) - 1][0], D[(r[1] as number) - 1][1]] : [r[0], r[1], 'B', '', '', '']));
  const r = await readKeyExcel(dosya(s), LGS_SUBJECTS);
  assert.deepEqual(r.questions.tr.slice(0, 5).map((q) => q.srcCode), ['T.8.3.1', 'T.8.3.2', 'T.8.3.3', 'T.8.3.4', 'T.8.3.5']);
  assert.ok(r.questions.tr.slice(0, 5).every((q) => q.srcText && !/^T\.8/.test(q.srcText)));
});
