// ============================================================================
// Aşama 447: BOŞ CEVAP ANAHTARI / KAZANIM ŞABLONU
// Yayınevinin dosyası okunamazsa kurum bu şablonu indirir, doldurur ve "Cevap anahtarı yükle" ile geri yükler.
// Şablon, okuyucunun (anahtarExcel.parseKeySheets) "Ders sütunlu tek tablo" biçimindedir; dersler ve soru numaraları
// denemenin kendisinden dolar. "Kazanımlar" sayfası bu sınıf düzeyinin banka kodlarını listeler (kod kopyalanır;
// okuyucu kodu bankayla birebir eşler). Okuyucu bu iki ek sayfayı tablo saymaz (cevap / soru no sütunu yok).
// Öğrenci bilgisi yok; yalnız ders, soru numarası ve MEB kazanımları.
// Kazanım bankası şablonu: bankanın Excel okuyucusunun (kazanimBank.readKazanimFile) başlık biçimi; örnek satır YOK
// (unutulan örnek satır bankaya yazılırdı).
// ============================================================================
import type { ExamSubject } from './lgs';
import { bankSubjectKey } from './kazanimBank';

export const SABLON_BASLIK = ['Ders', 'Soru No', 'Cevap', 'B Karşılığı', 'Kazanım Kodu', 'Kazanım'];

type BankSatiri = { code: string; subject: string; text: string; konu: string };

export interface SablonSayfasi {
  ad: string;
  satirlar: (string | number)[][];
  genislik: number[];
}

/** Şablonun sayfaları (dosya yazımından bağımsız; test edilebilir) */
export function sablonSayfalari(subjects: ExamSubject[], bank: BankSatiri[], grade: string): SablonSayfasi[] {
  const anahtar: (string | number)[][] = [SABLON_BASLIK];
  for (const s of subjects) for (let i = 1; i <= s.count; i++) anahtar.push([s.name, i, '', '', '', '']);
  const sira = new Map(subjects.map((s, i) => [s.key, i]));
  const kaz = bank
    .map((r) => ({ r, k: bankSubjectKey(r.subject) }))
    .filter((x): x is { r: BankSatiri; k: string } => !!x.k && sira.has(x.k))
    .sort((a, b) => sira.get(a.k)! - sira.get(b.k)! || a.r.code.localeCompare(b.r.code, 'tr', { numeric: true }))
    .map(({ r, k }) => [subjects[sira.get(k)!].name, r.code, r.text, r.konu || '']);
  const nasil = [
    ['Nasıl doldurulur?'],
    [''],
    ['1. "Cevap Anahtarı" sayfasında her sorunun Cevap sütununa A, B, C, D (iptal soru için X) yazın.'],
    ['2. B kitapçığı varsa "B Karşılığı" sütununa sorunun B kitapçığındaki numarasını yazın; yoksa boş bırakın.'],
    ['3. "Kazanım Kodu" sütununa "Kazanımlar" sayfasındaki kodu kopyalayın (ör. T.8.3.5). Kazanım metnini yazmak isteğe bağlıdır.'],
    ['4. Ders adlarını ve soru numaralarını değiştirmeyin, satır silmeyin. Yalnız kazanım girecekseniz Cevap sütununu boş bırakabilirsiniz.'],
    ['5. Dosyayı kaydedip deneme ekranında "Cevap anahtarı yükle (Excel / PDF)" ile yükleyin.'],
    [''],
    [`Sınıf düzeyi: ${grade}. Kazanımlar sayfası kurumun kazanım bankasından gelir${kaz.length ? '' : ' (banka boş: önce "Kazanım bankası" sekmesinden yükleyin)'}.`],
  ];
  return [
    { ad: 'Cevap Anahtarı', satirlar: anahtar, genislik: [30, 9, 8, 12, 16, 60] },
    { ad: 'Kazanımlar', satirlar: [['Ders', 'Kod', 'Kazanım metni', 'Konu'], ...kaz], genislik: [30, 16, 90, 40] },
    { ad: 'Nasıl doldurulur', satirlar: nasil, genislik: [120] },
  ];
}

export const BANKA_BASLIK = ['Ders', 'Sınıf', 'Kazanım Kodu', 'Kazanım', 'Konu', 'Alt Kazanımlar'];

/** Kazanım bankası şablonu: başlık + "Nasıl doldurulur" (okuyucu açıklama sayfasını kazanım saymaz) */
export function bankaSablonSayfalari(subjects: ExamSubject[], grade: string): SablonSayfasi[] {
  return [
    { ad: 'Kazanımlar', satirlar: [BANKA_BASLIK], genislik: [30, 7, 16, 90, 40, 60] },
    {
      ad: 'Nasıl doldurulur',
      satirlar: [
        ['Nasıl doldurulur?'],
        [''],
        ['1. Her satıra bir kazanım yazın. Kazanım Kodu ve Kazanım (metin) zorunludur; kodu olmayan satır okunmaz.'],
        [`2. Ders sütununa dersin adını yazın: ${subjects.map((s) => s.name).join(', ')}.`],
        [`3. Sınıf sütununu boş bırakırsanız ${grade}. sınıf sayılır.`],
        ['4. Konu isteğe bağlıdır (ör. ünite ya da konu adı). Alt kazanımları "a) … b) …" biçiminde aynı hücreye yazabilirsiniz.'],
        ['5. Dosyayı kaydedip Kazanım bankası ekranında Ders: "Bütün dersler" seçip "Excel / CSV yükle" ile yükleyin.'],
      ],
      genislik: [120],
    },
  ];
}

async function xlsxYaz(sayfalar: SablonSayfasi[], dosyaAdi: string): Promise<void> {
  const mod: any = await import('xlsx');
  const XLSX: typeof import('xlsx') = mod && mod.utils ? mod : mod.default;
  const wb = XLSX.utils.book_new();
  for (const s of sayfalar) {
    const ws = XLSX.utils.aoa_to_sheet(s.satirlar);
    ws['!cols'] = s.genislik.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, s.ad);
  }
  XLSX.writeFile(wb, dosyaAdi);
}

/** Kazanım bankası şablonunu indirir */
export async function bankaSablonIndir(subjects: ExamSubject[], grade: string): Promise<void> {
  await xlsxYaz(bankaSablonSayfalari(subjects, grade), `Kazanim_Bankasi_Sablonu_${grade}_sinif.xlsx`);
}

/** Cevap anahtarı şablonunu .xlsx olarak indirir (xlsx yalnız tıklanınca yüklenir; ekranın açılışı hafif kalır) */
export async function sablonIndir(subjects: ExamSubject[], bank: BankSatiri[], grade: string): Promise<void> {
  await xlsxYaz(sablonSayfalari(subjects, bank, grade), `Cevap_Anahtari_Sablonu_${grade}_sinif.xlsx`);
}
