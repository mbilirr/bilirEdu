// ============================================================================
// DENEME ANALİZİ (Aşama 466) — ÖĞRENCİNİN KİTAPÇIĞINI SONRADAN DÜZELTME + CEVAP ÇİZELGESİ
// Öğrenci kitapçık türünü yanlış işaretlemişse (B yerine A gibi) kayıtlı sonuç TXT yeniden yüklenmeden düzeltilir.
// Sonuçlar A sırasında saklanır (çevirme o anki kitapçıkla yapılmıştır). Yeni kitapçığa geçerken:
//   1) Kâğıttaki sıra (optik.kag, Aşama 94) varsa cevaplar doğrudan ondan yeni kitapçıkla A sırasına çevrilir;
//   2) yoksa A sırasındaki cevaplar ESKİ kitapçığın numaralarıyla kâğıttaki sıraya geri konur, sonra YENİ kitapçığın
//      numaralarıyla A sırasına yerleştirilir (bYenidenDuzen.remapSubject ile aynı yöntem).
// Puan, net ve "kitapçık tahmin edildi" işareti yeniden hesaplanır; sıralama çağıran tarafta (rankAndSummarize).
// ============================================================================
import type { DenemeResult } from '../../services/denemeService';
import {
  kitapNo,
  kitapcikHarfi,
  kitapciklarOf,
  markOf,
  recomputeFromAnswers,
  toAOrder,
  type ExamQuestion,
  type ExamQuestions,
  type ExamSubject,
  type Kitapcik,
  type ScoringSettings,
} from './lgs';

/** Kitapçığın numaraları geçerli mi: her numara bir kez ve 1..n arasında */
function gecerliNumaralar(list: ExamQuestion[], n: number, k: string): boolean {
  const gorulen = new Set<number>();
  for (const q of list) {
    const no = kitapNo(q, k);
    if (!(no >= 1 && no <= n) || gorulen.has(no)) return false;
    gorulen.add(no);
  }
  return true;
}

/** Bir dersin A sırasındaki cevaplarını kâğıttaki (kitapçık) sıraya geri koyar */
function kagitSirasi(aSirasi: string, list: ExamQuestion[], kitap: string, n: number): string {
  const kag = new Array<string>(n).fill(' ');
  list.forEach((q, i) => {
    const no = kitapNo(q, kitap) - 1;
    if (no >= 0 && no < n) kag[no] = aSirasi[i] || ' ';
  });
  return kag.join('');
}

export class KitapcikHatasi extends Error {}

/**
 * Sonucu yeni kitapçığa göre yeniden kurar. Kitapçık aynıysa ya da numaralar bozuksa hata verir
 * (bozuk numarayla cevaplar yanlış sorulara taşınırdı).
 */
export function kitapcikDegistir(r: DenemeResult, yeniIn: string, subjects: ExamSubject[], qs: ExamQuestions, scoring: ScoringSettings): DenemeResult {
  const eski = kitapcikHarfi(r.booklet) || 'A';
  const yeni = kitapcikHarfi(yeniIn);
  if (!yeni) throw new KitapcikHatasi('Geçersiz kitapçık.');
  if (!kitapciklarOf(qs).includes(yeni)) throw new KitapcikHatasi(`Bu denemede ${yeni} kitapçığının cevap anahtarı yok.`);
  if (yeni === eski) throw new KitapcikHatasi(`Öğrencinin kitapçığı zaten ${yeni}.`);
  const kag = r.optik?.kag || {};
  const answers: Record<string, string> = { ...r.answers };
  for (const s of subjects) {
    const list = qs[s.key] || [];
    if (!list.length) continue;
    const n = Math.max(s.count, list.length);
    if (kag[s.key]) {
      answers[s.key] = toAOrder(kag[s.key], list, yeni);
      continue;
    }
    if (!gecerliNumaralar(list, n, eski) || !gecerliNumaralar(list, n, yeni)) {
      throw new KitapcikHatasi(`${s.name} dersinde kitapçık numaraları eksik ya da tekrarlı; önce cevap anahtarını düzeltin.`);
    }
    answers[s.key] = toAOrder(kagitSirasi(r.answers[s.key] || '', list, eski, n), list, yeni);
  }
  const re = recomputeFromAnswers(answers, yeni, subjects, qs, scoring, false);
  return { ...r, booklet: yeni, answers: re.answers, stats: { ...re.stats, rank: r.stats.rank }, totalNet: re.totalNet, score: re.score };
}

export interface KitapcikSecenegi {
  kitap: Kitapcik;
  d: number;
  y: number;
  net: number;
  score: number | null;
  /** hesaplanamadı (numaralar bozuk) */
  hata?: string;
}

/** Her kitapçık için "bu kitapçık olsaydı" sonucu (en çok doğru veren, öğrencinin gerçek kitapçığıdır) */
export function kitapcikSecenekleri(r: DenemeResult, subjects: ExamSubject[], qs: ExamQuestions, scoring: ScoringSettings): KitapcikSecenegi[] {
  const simdiki = kitapcikHarfi(r.booklet) || 'A';
  return kitapciklarOf(qs).map((k) => {
    try {
      const x = k === simdiki ? r : kitapcikDegistir(r, k, subjects, qs, scoring);
      let d = 0;
      let y = 0;
      for (const s of subjects) {
        const st = x.stats.subjects?.[s.key];
        if (st) {
          d += st.d;
          y += st.y;
        }
      }
      return { kitap: k, d, y, net: x.totalNet ?? 0, score: x.score };
    } catch (e: any) {
      return { kitap: k, d: 0, y: 0, net: 0, score: null, hata: e?.message || 'Hesaplanamadı.' };
    }
  });
}

export interface CizelgeSorusu {
  /** öğrencinin kitapçığındaki soru numarası (kâğıtta gördüğü) */
  no: number;
  /** A kitapçığındaki numarası */
  aNo: number;
  verilen: string;
  dogru: string;
  durum: 'D' | 'Y' | 'B';
}

/** Ders ders cevap çizelgesi: öğrencinin kitapçığındaki sırayla, verdiği cevap ve doğru cevap */
export function cevapCizelgesi(r: DenemeResult, subjects: ExamSubject[], qs: ExamQuestions): { ders: ExamSubject; sorular: CizelgeSorusu[] }[] {
  const kitap = kitapcikHarfi(r.booklet) || 'A';
  return subjects
    .filter((s) => (qs[s.key] || []).length)
    .map((s) => {
      const list = qs[s.key] || [];
      const a = r.answers[s.key] || '';
      const sorular = list
        .map((q, i) => {
          const verilen = (a[i] || ' ').trim();
          return { no: kitapNo(q, kitap), aNo: q.no, verilen, dogru: (q.answer || '').toUpperCase(), durum: markOf(a[i], q) };
        })
        .sort((x, y) => x.no - y.no);
      return { ders: s, sorular };
    });
}
