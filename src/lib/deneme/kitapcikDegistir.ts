// ============================================================================
// DENEME ANALİZİ (Aşama 466) — ÖĞRENCİNİN KİTAPÇIĞINI SONRADAN DÜZELTME + CEVAP ÇİZELGESİ
// Öğrenci kitapçık türünü yanlış işaretlemişse (B yerine A gibi) kayıtlı sonuç TXT yeniden yüklenmeden düzeltilir.
// Kitapçık OTURUMA göredir: sözel ve sayısal ayrı ayrı değiştirilir (sözel A, sayısal B olabilir).
// Sonuçlar A sırasında saklanır (çevirme o anki kitapçıkla yapılmıştır). Bir oturumu yeni kitapçığa geçirirken o oturumun
// her dersinde:
//   1) kâğıttaki sıra (optik.kag, Aşama 94) varsa cevaplar doğrudan ondan yeni kitapçıkla A sırasına çevrilir;
//   2) yoksa A sırasındaki cevaplar ESKİ kitapçığın numaralarıyla kâğıttaki sıraya geri konur, sonra YENİ kitapçığın
//      numaralarıyla A sırasına yerleştirilir (bYenidenDuzen.remapSubject ile aynı yöntem).
// Puan, net ve "kitapçık tahmin edildi" işareti yeniden hesaplanır; sıralama çağıran tarafta (rankAndSummarize).
// ============================================================================
import type { DenemeResult } from '../../services/denemeService';
import {
  kitapNo,
  kitapcikHarfi,
  kitapcikOf,
  kitapciklarOf,
  markOf,
  oturumKitapciklari,
  oturumlarOf,
  recomputeFromAnswers,
  toAOrder,
  OTURUM_ADI,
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
 * Sonucu yeni oturum kitapçıklarına göre yeniden kurar. degisim: { sozel: 'B' } gibi; verilmeyen oturum aynı kalır.
 * Hiçbir oturum değişmiyorsa ya da numaralar bozuksa hata verir (bozuk numarayla cevaplar yanlış sorulara taşınırdı).
 */
export function kitapcikDegistir(r: DenemeResult, degisim: Record<string, string>, subjects: ExamSubject[], qs: ExamQuestions, scoring: ScoringSettings): DenemeResult {
  const mevcut = oturumKitapciklari(r, subjects);
  const kitaplar = kitapciklarOf(qs);
  const yeniK: Record<string, string> = { ...mevcut };
  let degisen = 0;
  for (const [o, v] of Object.entries(degisim)) {
    if (!(o in mevcut)) continue;
    const yeni = kitapcikHarfi(v);
    if (!yeni) throw new KitapcikHatasi('Geçersiz kitapçık.');
    if (!kitaplar.includes(yeni)) throw new KitapcikHatasi(`Bu denemede ${yeni} kitapçığının cevap anahtarı yok.`);
    if (yeni !== mevcut[o]) degisen++;
    yeniK[o] = yeni;
  }
  if (!degisen) throw new KitapcikHatasi('Kitapçık değişmedi.');
  const kag = r.optik?.kag || {};
  const answers: Record<string, string> = { ...r.answers };
  for (const s of subjects) {
    const eski = mevcut[s.session];
    const yeni = yeniK[s.session];
    if (eski === yeni) continue;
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
  const ilk = yeniK[subjects[0]?.session] || 'A';
  // Tahmin işareti: değiştirilmeyen oturumların kitapçığı hâlâ tahminse kalır (ancak hepsi elle seçilince kalkar)
  const tahminKalir = !!r.stats.bookletGuessed && oturumlarOf(subjects).some((o) => !(o in degisim));
  const re = recomputeFromAnswers(answers, ilk, subjects, qs, scoring, tahminKalir, yeniK);
  return { ...r, booklet: ilk, answers: re.answers, stats: { ...re.stats, rank: r.stats.rank }, totalNet: re.totalNet, score: re.score };
}

export interface KitapcikSecenegi {
  kitap: Kitapcik;
  d: number;
  y: number;
  net: number;
  /** hesaplanamadı (numaralar bozuk) */
  hata?: string;
}

export interface OturumSecenekleri {
  oturum: string;
  ad: string;
  /** kayıtlı kitapçık */
  kitap: Kitapcik;
  secenekler: KitapcikSecenegi[];
}

/**
 * Her oturum için "bu kitapçık olsaydı" sonucu (o oturumun dersleri). En çok doğru veren, öğrencinin gerçek
 * kitapçığıdır. Oturumlar birbirinden bağımsız hesaplanır.
 */
export function kitapcikSecenekleri(r: DenemeResult, subjects: ExamSubject[], qs: ExamQuestions, scoring: ScoringSettings): OturumSecenekleri[] {
  const mevcut = oturumKitapciklari(r, subjects);
  return oturumlarOf(subjects).map((o) => {
    const ders = subjects.filter((s) => s.session === o);
    const secenekler = kitapciklarOf(qs).map((k): KitapcikSecenegi => {
      try {
        const x = k === mevcut[o] ? r : kitapcikDegistir(r, { [o]: k }, subjects, qs, scoring);
        let d = 0;
        let y = 0;
        let net = 0;
        for (const s of ders) {
          const st = x.stats.subjects?.[s.key];
          if (st) {
            d += st.d;
            y += st.y;
            net += st.net;
          }
        }
        return { kitap: k, d, y, net };
      } catch (e: any) {
        return { kitap: k, d: 0, y: 0, net: 0, hata: e?.message || 'Hesaplanamadı.' };
      }
    });
    return { oturum: o, ad: OTURUM_ADI[o] || o, kitap: mevcut[o], secenekler };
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

/** Ders ders cevap çizelgesi: dersin oturum kitapçığındaki sırayla, verdiği cevap ve doğru cevap */
export function cevapCizelgesi(r: DenemeResult, subjects: ExamSubject[], qs: ExamQuestions): { ders: ExamSubject; kitap: Kitapcik; sorular: CizelgeSorusu[] }[] {
  return subjects
    .filter((s) => (qs[s.key] || []).length)
    .map((s) => {
      const kitap = kitapcikOf(r, s);
      const list = qs[s.key] || [];
      const a = r.answers[s.key] || '';
      const sorular = list
        .map((q, i) => ({ no: kitapNo(q, kitap), aNo: q.no, verilen: (a[i] || ' ').trim(), dogru: (q.answer || '').toUpperCase(), durum: markOf(a[i], q) }))
        .sort((x, y) => x.no - y.no);
      return { ders: s, kitap, sorular };
    });
}
