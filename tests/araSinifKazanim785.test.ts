// Aşama 785: Denemeler › "Cevap Anahtarı ve Kazanımlar" penceresinde 5-6-7. sınıf kazanımları eşleşmiyordu.
// Neden: pencere AnahtarEditor'a sınıfı vermiyordu, varsayılan '8' ile banka 8. sınıfa süzülüyordu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseKeySheets } from '../src/lib/deneme/anahtarExcel';
import { bankForGrade, bankSubjectKey, buildSubjectIndex, matchQuestion } from '../src/lib/deneme/kazanimBank';
import { subjectsForGrade } from '../src/lib/deneme/lgs';

// Okulistik "Konu dağılımı" Excel'inin biçimi (yalnız kazanım bilgisi; öğrenci bilgisi yok)
const NBSP = '\u00a0';
const satir = (ders: string, kod: string, metin: string, no: number, cevap: string) => ['6. Sınıf', 'Değerlendirme Sınavı 2 - 6. Sınıf', ders + NBSP, kod, metin, no, no, cevap];
const rows: unknown[][] = [
  ['', '', '', '', '', '', '', ''],
  ['Uygulama No', 'Uygulama Adı', 'Ders Adı', 'Kazanım/Süreç Bileşeni Kodu', 'Kazanım/Süreç Bileşeni', 'Soru No - Kitapçık A', 'Soru No - Kitapçık B', 'Anahtar'],
  satir('Türkçe', 'T.O.6.5.a.', 'Metinde geçen anlamını bilmediği söz varlığı unsurlarının anlamını tahmin edebilmeMetnin bağlamından ipuçlarını belirler.', 1, 'A'),
  satir('Sosyal Bilgiler', 'SB.6.1.1.a.', 'Dâhil olduğu grupların ve rollerinin değişebileceğine ilişkin çıkarım yapabilme', 1, 'C'),
  satir('Din K. ve Ahl. B.', 'DKAB.6.1.1.a.', 'Peygamberlerin insanlara rehber olarak gönderilmesi hakkında bilgi toplayabilme', 1, 'B'),
  satir('Matematik', 'MAT.6.1.1.ç.', 'Bir doğal sayının çarpan ve katlarına yönelik muhakeme yapabilme', 1, 'B'),
  satir('Fen Bilimleri', 'FB.6.1.1.a.', 'Güneş sistemindeki gezegenleri niteliklerine göre sınıflandırabilme', 1, 'B'),
];

const banka = [
  { code: 'T.O.6.5', subject: 'Türkçe', grade: '6', text: 'Söz varlığı unsurlarının anlamını tahmin edebilme', konu: 'Okuma' },
  { code: 'SB.6.1.1', subject: 'Sosyal Bilgiler', grade: '6', text: 'Dâhil olduğu grupların rollerine ilişkin çıkarım yapabilme', konu: 'Birlikte Yaşamak' },
  { code: 'DKAB.6.1.1', subject: 'Din Kültürü ve Ahlak Bilgisi', grade: '6', text: 'Peygamberler hakkında bilgi toplayabilme', konu: 'Peygamber İnancı' },
  { code: 'MAT.6.1.1', subject: 'Matematik', grade: '6', text: 'Çarpan ve katlara yönelik muhakeme yapabilme', konu: 'Sayılar' },
  { code: 'FB.6.1.1', subject: 'Fen Bilimleri', grade: '6', text: 'Gezegenleri sınıflandırabilme', konu: 'Güneş Sistemi' },
  { code: 'F.8.1.1.1', subject: 'Fen Bilimleri', grade: '8', text: 'Mevsimlerin oluşumuna yönelik tahminlerde bulunur.', konu: 'Mevsimler' },
  { code: 'T.8.3.5', subject: 'Türkçe', grade: '8', text: 'Bağlamdan yararlanarak bilmediği kelimelerin anlamını tahmin eder.', konu: 'Okuma' },
];

// bankEslestir.matchQuestionsWithBank'in kod adımı (o dosya Supabase istemcisini yüklediği için burada aynı adımlar)
function eslestir(grade: string) {
  const subjects = subjectsForGrade('6');
  const key = parseKeySheets([{ name: 'Sayfa1', rows }], subjects);
  const bank = bankForGrade(banka, grade);
  const kodlar: Record<string, string | undefined> = {};
  for (const s of ['tr', 'sos', 'din', 'mat', 'fen']) {
    const opt = bank.filter((r) => bankSubjectKey(r.subject) === s).map((r) => ({ code: r.code, text: r.text, konu: r.konu, alt: [] }));
    const q = key.questions[s]?.[0];
    assert.ok(q && (q.srcCode || q.srcText), `${s} kaynağı okunmalı`);
    const m = matchQuestion({ code: q.srcCode, text: q.srcText }, buildSubjectIndex(opt));
    kodlar[s] = m && m.kind === 'kazanim' ? m.code : undefined;
  }
  return kodlar;
}

test('6. sınıf Okulistik anahtarı 6. sınıf bankasıyla kodla eşleşir (harfli süreç bileşeni kodları dahil)', () => {
  assert.deepEqual(eslestir('6'), { tr: 'T.O.6.5', sos: 'SB.6.1.1', din: 'DKAB.6.1.1', mat: 'MAT.6.1.1', fen: 'FB.6.1.1' });
});

test('eski hata: sınıf 8 sanılınca hiçbiri eşleşmez (sınıf mutlaka verilmeli)', () => {
  const k = eslestir('8');
  assert.ok(Object.values(k).every((v) => !v || !v.includes('.6.')));
});

test('Denemeler › Cevap Anahtarı penceresi denemenin sınıfını verir; AnahtarEditor sınıfı zorunlu ister', () => {
  const sonuc = readFileSync('src/components/Deneme/DenemeSonuclar.tsx', 'utf8');
  for (const m of sonuc.match(/<AnahtarEditor[^>]*>/g) || []) assert.match(m, /grade=\{exam\.grade\}/);
  const ed = readFileSync('src/components/Deneme/AnahtarEditor.tsx', 'utf8');
  assert.doesNotMatch(ed, /grade = '8'/);
  assert.match(ed, /\n  grade: string;\n/);
});
