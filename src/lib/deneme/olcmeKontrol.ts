// ============================================================================
// DENEME ANALİZİ (Aşama 699) — ÖLÇME KONTROLLERİ (yalnız öğretmen / idare ekranları)
//  * anahtarSupheleri: cevap anahtarı yanlış girilmiş olabilecek sorular. Hesap Aşama 54'ün soru analizindedir
//    (itemAnalysis: üst %27 − alt %27 ayırt edicilik); burada yalnız güçlü işaretler seçilir ki Sonuçlar ekranının
//    başında ve sihirbazın kayıt adımında gösterilebilsin.
//  * kitapcikSupheliler: kitapçık harfini yanlış kodlamış olabilecek öğrenciler (öbür kitapçığın anahtarıyla belirgin
//    biçimde daha çok doğru). Hesap Aşama 466'nın kitapçık değiştirme seçenekleriyle yapılır; hiçbir şey değiştirilmez.
//  * yuklemeOzeti: yükleme özeti (Excel). TC yazılmaz.
// Veli ve öğrenci karnelerinde bu uyarıların hiçbiri gösterilmez (Mustafa, 10 Ara).
// ============================================================================
import type { DenemeExam, DenemeResult } from '../../services/denemeService';
import { itemAnalysis } from './kazanimKarne';
import { kitapcikSecenekleri } from './kitapcikDegistir';
import { kitapciklarOf, type ExamQuestions, type ExamSubject, type Kitapcik, type ScoringSettings } from './lgs';

export interface AnahtarSuphesi {
  subject: ExamSubject;
  no: number;
  answer: string;
  /** doğru oranı % */
  rate: number;
  /** en çok seçilen yanlış şık */
  topWrong: { option: string; pct: number } | null;
  disc: number | null;
  neden: string;
}

/**
 * Cevap anahtarı şüphesi: (1) ayırt edicilik eksi (başarılı öğrenciler daha çok yanlış yapmış) ya da
 * (2) tek bir yanlış şık doğru cevabın en az iki katı ve öğrencilerin en az %30'u tarafından seçilmiş.
 * Ayırt edicilik için derste en az 10 öğrenci gerekir (itemAnalysis); az öğrencide yalnız (2) bakılır.
 */
export function anahtarSupheleri(subjects: ExamSubject[], questions: ExamQuestions, results: DenemeResult[]): AnahtarSuphesi[] {
  if (!results.length) return [];
  const exam = { subjects, questions } as unknown as DenemeExam;
  const out: AnahtarSuphesi[] = [];
  for (const it of itemAnalysis(exam, results, results)) {
    for (const q of it.items) {
      if (q.cancelled || !q.answer || !q.n) continue;
      const eksi = q.disc !== null && q.disc < 0;
      const celdirici = !!q.topWrong && q.topWrong.pct >= 30 && q.topWrong.pct >= 2 * q.rate;
      if (!eksi && !celdirici) continue;
      const neden = [
        eksi ? 'başarılı öğrenciler daha çok yanlış yapmış' : '',
        celdirici && q.topWrong ? `öğrencilerin %${q.topWrong.pct}'i ${q.topWrong.option} şıkkını seçmiş, anahtardaki ${q.answer} şıkkını %${q.rate}` : '',
      ]
        .filter(Boolean)
        .join('; ');
      out.push({ subject: it.subject, no: q.no, answer: q.answer, rate: q.rate, topWrong: q.topWrong ? { option: q.topWrong.option, pct: q.topWrong.pct } : null, disc: q.disc, neden });
    }
  }
  return out;
}

export interface KitapcikSuphesi {
  result: DenemeResult;
  oturum: string;
  ad: string;
  mevcut: Kitapcik;
  oneri: Kitapcik;
  dMevcut: number;
  dOneri: number;
  soru: number;
}

/** Fark eşiği: oturumdaki soru sayısının %20'si, en az 5 doğru (LGS sözel 50 soru → 10, sayısal 40 → 8) */
export const kitapcikFarkEsigi = (soru: number) => Math.max(5, Math.ceil(soru * 0.2));

/**
 * Kitapçığını yanlış kodlamış olabilecek öğrenciler. Tek kitapçıklı denemede boş liste döner.
 * Rastgele cevaplayan öğrenci iki kitapçıkta da benzer doğru yapar; işaret çıkmaz.
 */
export function kitapcikSupheliler(results: DenemeResult[], subjects: ExamSubject[], qs: ExamQuestions, scoring: ScoringSettings): KitapcikSuphesi[] {
  if (kitapciklarOf(qs).length < 2) return [];
  const out: KitapcikSuphesi[] = [];
  for (const r of results) {
    let secenekler;
    try {
      secenekler = kitapcikSecenekleri(r, subjects, qs, scoring);
    } catch {
      continue;
    }
    for (const o of secenekler) {
      const soru = subjects.filter((s) => s.session === o.oturum).reduce((a, s) => a + (qs[s.key]?.length || 0), 0);
      const mevcut = o.secenekler.find((x) => x.kitap === o.kitap);
      if (!mevcut || mevcut.hata) continue;
      let en = mevcut;
      for (const x of o.secenekler) if (!x.hata && x.d > en.d) en = x;
      if (en.kitap !== o.kitap && en.d - mevcut.d >= kitapcikFarkEsigi(soru)) {
        out.push({ result: r, oturum: o.oturum, ad: o.ad, mevcut: o.kitap, oneri: en.kitap, dMevcut: mevcut.d, dOneri: en.d, soru });
      }
    }
  }
  return out;
}

// ----------------------------------------------------------------------------- Yükleme özeti
export interface YuklemeOzetiGirdi {
  denemeAdi: string;
  sayilar: { ok: number; check: number; none: number; skip: number };
  kaydedilen: number;
  /** atlanan / eşleşmeyen satırlar */
  atlananlar: Array<{ kaynak: string; numara: string; ad: string; neden: string }>;
  uyarilar: Array<{ ogrenci: string; uyari: string }>;
  anahtar: AnahtarSuphesi[];
}

/** Excel'e yazılacak satırlar (saf işlev; test edilebilir). TC alanı hiç yoktur. */
export function yuklemeOzetiSatirlari(g: YuklemeOzetiGirdi): Array<Array<string | number>> {
  const rows: Array<Array<string | number>> = [
    [`${g.denemeAdi} — yükleme özeti`],
    [],
    ['Kaydedilen öğrenci', g.kaydedilen],
    ['Kesin eşleşen satır', g.sayilar.ok],
    ['Kontrol edilen satır', g.sayilar.check],
    ['Eşleşmeyen satır', g.sayilar.none],
    ['Atlanan satır', g.sayilar.skip],
    [],
    ['ATLANAN / EŞLEŞMEYEN SATIRLAR'],
    ['Kaynak', 'Numara', 'Ad soyad', 'Neden'],
    ...g.atlananlar.map((a) => [a.kaynak, a.numara, a.ad, a.neden]),
    [],
    ['ÖĞRENCİ UYARILARI'],
    ['Öğrenci', 'Uyarı'],
    ...g.uyarilar.map((u) => [u.ogrenci, u.uyari]),
    [],
    ['CEVAP ANAHTARI ŞÜPHESİ'],
    ['Ders', 'Soru (A)', 'Anahtar', 'Neden'],
    ...g.anahtar.map((a) => [a.subject.name, a.no, a.answer, a.neden]),
  ];
  return rows;
}

export async function yuklemeOzetiIndir(g: YuklemeOzetiGirdi, dosyaAdi: string): Promise<void> {
  const mod: any = await import('xlsx');
  const XLSX = mod.utils ? mod : mod.default;
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(yuklemeOzetiSatirlari(g));
  ws['!cols'] = [{ wch: 34 }, { wch: 14 }, { wch: 28 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Yükleme Özeti');
  XLSX.writeFile(wb, `${dosyaAdi.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'yukleme-ozeti'}.xlsx`);
}

// ----------------------------------------------------------------------------- Aşama 706: "Kontrol ettim" (uyarıyı kapatma)
// Öğretmen anahtarı / kitapçığı kontrol edip doğru bulursa uyarı o denemede bir daha çıkmaz. Onay o andaki anahtar harfine
// (ya da öğrencinin kitapçığına) bağlıdır: anahtar ya da kitapçık değişirse uyarı yeniden değerlendirilir.

/** Onaylanmamış anahtar uyarıları */
export function onaysizAnahtar(supheler: AnahtarSuphesi[], qs: ExamQuestions): AnahtarSuphesi[] {
  return supheler.filter((a) => {
    const q = (qs[a.subject.key] || []).find((x) => x.no === a.no);
    return !(q && q.anahtarOnay && q.anahtarOnay === q.answer);
  });
}

/** Uyarılı soruların anahtarı "doğru" diye işaretlenmiş soru listesi (yeni nesne) */
export function anahtarOnayla(qs: ExamQuestions, supheler: AnahtarSuphesi[]): ExamQuestions {
  const out: ExamQuestions = {};
  for (const k of Object.keys(qs)) {
    out[k] = qs[k].map((q) => (supheler.some((a) => a.subject.key === k && a.no === q.no) ? { ...q, anahtarOnay: q.answer } : q));
  }
  return out;
}

const kitapAnahtari = (k: KitapcikSuphesi) => `${k.oturum}:${k.mevcut}`;

/** Onaylanmamış kitapçık uyarıları */
export function onaysizKitapcik(supheler: KitapcikSuphesi[]): KitapcikSuphesi[] {
  return supheler.filter((k) => !(k.result.optik?.kitapOnay || []).includes(kitapAnahtari(k)));
}

/** Uyarılı öğrencilerin kitapçık kodlaması "doğru" diye işaretlenmiş sonuçları (yalnız değişenler) */
export function kitapcikOnayla(supheler: KitapcikSuphesi[]): DenemeResult[] {
  const byId = new Map<string, DenemeResult>();
  for (const k of supheler) {
    const r = byId.get(k.result.id) || k.result;
    const onay = Array.from(new Set([...(r.optik?.kitapOnay || []), kitapAnahtari(k)]));
    byId.set(r.id, { ...r, optik: { ...(r.optik || {}), kitapOnay: onay } });
  }
  return Array.from(byId.values());
}
