// ============================================================================
// DENEME ANALİZİ (Aşama 50) — TEK DENEME KARNESİ VERİSİ
// Bir öğrencinin tek bir denemedeki ayrıntılı karnesi: puan ve sıralar, ders ders D/Y/B/net,
// sınıf ve kurum ortalamaları, soru soru cevap çizelgesi, konu/kazanım başarısı (kurum başarısıyla).
// Yalnızca kaydedilmiş sonuç ve deneme özetinden hesaplanır; başka öğrencinin bilgisi kullanılmaz
// (sınıf/kurum değerleri denemenin kişisel bilgi içermeyen özetindendir).
// ============================================================================
import type { DenemeExam, DenemeResult } from '../../services/denemeService';
import { fmtScore, kitapcikOf, kitapNo, markOf, oturumaGirdi, round2, subjectsOfExams, type ExamSubject } from './lgs';
import { topicLabels } from './analiz';

export type Mark = 'D' | 'Y' | 'B';

export interface AnswerCell {
  /** Aşama 658: öğrencinin KENDİ kitapçığındaki soru numarası (B kitapçıklıda B numarası) */
  no: number;
  /** Aşama 658: sorunun A sırasındaki yeri (exam.questions dizisindeki index); çizelge öğrencinin kitapçık sırasıyla dizilir */
  aIndex: number;
  key: string; // doğru cevap (X = iptal)
  given: string; // öğrencinin cevabı (boş = '')
  mark: Mark;
  kurumRate: number | null; // kurumda bu soruyu doğru yapanların yüzdesi
}

export interface SubjectRow {
  subject: ExamSubject;
  count: number;
  d: number;
  y: number;
  b: number;
  net: number;
  rate: number; // doğru / soru (%)
  clsAvgNet: number | null;
  kurumAvgNet: number | null;
  answers: AnswerCell[];
}

export interface TopicRow {
  subject: ExamSubject;
  konu: string;
  alt: string | null;
  questions: number[]; // Aşama 658: öğrencinin kendi kitapçığındaki soru numaraları (küçükten büyüğe)
  d: number;
  y: number;
  b: number;
  rate: number;
  kurumRate: number | null;
}

export interface ExamKarneData {
  exam: DenemeExam;
  result: DenemeResult;
  subjects: SubjectRow[];
  topics: TopicRow[];
  score: number | null;
  totalNet: number | null;
  clsAvgScore: number | null;
  kurumAvgScore: number | null;
  kurumMaxScore: number | null;
  totals: { count: number; d: number; y: number; b: number };
  rank: { cls: number; clsCount: number; overall: number; overallCount: number; gizli?: boolean } | null;
}

const avgOf = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export function examKarneData(exam: DenemeExam, result: DenemeResult): ExamKarneData {
  const subs = subjectsOfExams([exam]); // Aşama 271: denemenin kendi dersleri (5-7'de ad / soru sayısı farklı)
  const cls = result.classId ? (exam.summary.classes || {})[result.classId] : undefined;
  const qRates = exam.summary.questionRates || {};
  const subjects: SubjectRow[] = [];
  const topicMap = new Map<string, TopicRow>();
  const totals = { count: 0, d: 0, y: 0, b: 0 };

  for (const s of subs) {
    const qs = exam.questions[s.key] || [];
    // Aşama 627: girmediği oturumun dersi karnede yer almaz (veli karnesiyle aynı; 0 net / boş sayılmaz)
    if (!qs.length || !oturumaGirdi(result, s)) continue;
    const ans = result.answers[s.key] || '';
    const rates = qRates[s.key] || [];
    // Aşama 658: hesap A sırasıyla (anahtar ve kazanım A'nın); gösterilen numara ve sıra öğrencinin kitapçığına göre
    const kit = kitapcikOf(result, s);
    const aSirasi: AnswerCell[] = qs.map((q, i) => {
      const g = (ans[i] || ' ').trim();
      const r = rates[i];
      return { no: kitapNo(q, kit), aIndex: i, key: (q.answer || '').toUpperCase(), given: g, mark: markOf(g || ' ', q), kurumRate: typeof r === 'number' ? r : null };
    });
    const answers = aSirasi.slice().sort((a, b) => a.no - b.no);
    const st = result.stats.subjects?.[s.key];
    const d = answers.filter((a) => a.mark === 'D').length;
    const y = answers.filter((a) => a.mark === 'Y').length;
    const b = answers.length - d - y;
    totals.count += answers.length;
    totals.d += d;
    totals.y += y;
    totals.b += b;
    subjects.push({
      subject: s,
      count: answers.length,
      d,
      y,
      b,
      net: st ? st.net : round2(d - y / 3),
      rate: answers.length ? Math.round((d / answers.length) * 100) : 0,
      clsAvgNet: cls && typeof cls.avgNet?.[s.key] === 'number' ? cls.avgNet[s.key] : null,
      kurumAvgNet: typeof exam.summary.avgNet?.[s.key] === 'number' ? (exam.summary.avgNet as Record<string, number>)[s.key] : null,
      answers,
    });

    // Konu / alt kazanım (kazanımı girilmemiş sorular "Konusu belirtilmemiş" altında)
    qs.forEach((q, i) => {
      if (!q.answer) return;
      const { konu, alt } = topicLabels(q);
      const k = `${s.key}|${konu}`;
      let t = topicMap.get(k);
      if (!t) {
        t = { subject: s, konu, alt: null, questions: [], d: 0, y: 0, b: 0, rate: 0, kurumRate: null };
        topicMap.set(k, t);
      }
      if (alt && !t.alt) t.alt = alt;
      t.questions.push(aSirasi[i].no);
      const m = aSirasi[i].mark;
      if (m === 'D') t.d++;
      else if (m === 'Y') t.y++;
      else t.b++;
    });
  }

  for (const t of topicMap.values()) t.questions.sort((a, b) => a - b);
  const topics = Array.from(topicMap.values()).map((t) => {
    const s = subjects.find((x) => x.subject.key === t.subject.key);
    const rs = (s?.answers || []).filter((a) => t.questions.includes(a.no)).map((a) => a.kurumRate).filter((x): x is number => x !== null);
    return { ...t, rate: Math.round((t.d / Math.max(1, t.questions.length)) * 100), kurumRate: avgOf(rs) };
  });

  return {
    exam,
    result,
    subjects,
    topics,
    score: result.score,
    totalNet: result.totalNet,
    clsAvgScore: cls ? cls.avgScore : null,
    kurumAvgScore: typeof exam.summary.avgScore === 'number' ? exam.summary.avgScore : null,
    kurumMaxScore: typeof exam.summary.maxScore === 'number' ? exam.summary.maxScore : null,
    totals,
    rank: result.stats.rank || null,
  };
}

/** Yüzdelik dilim (kurum içi): 1. olan %0'a yakın, sonuncu %100 */
export function percentile(rank: { overall: number; overallCount: number } | null): number | null {
  if (!rank || !rank.overallCount) return null;
  return Math.max(1, Math.round((rank.overall / rank.overallCount) * 100));
}

/**
 * Aşama 704: karne başlığının yanındaki sıra satırları (ekran ve PDF aynı).
 * Kurum öğrenciye sırayı göstermiyorsa (rank.gizli) sıra yerine sınıf ortalamasına göre fark ve kurum içi yüzdelik yazılır.
 * yarim: bir oturuma girmediği deneme sınıfla kıyaslanmaz (Aşama 627).
 */
export function siraSatirlari(
  d: { rank: ExamKarneData['rank']; score: number | null; clsAvgScore: number | null },
  ort: boolean,
  yarim: boolean,
  bos: string
): Array<[string, string]> {
  const { rank } = d;
  const pct = percentile(rank);
  const out: Array<[string, string]> = rank?.gizli
    ? [[ort ? 'Sınıf ortalamasına göre (ort.)' : 'Sınıf ortalamasına göre', sinifFarki(d.score, d.clsAvgScore, yarim, bos)]]
    : [
        [ort ? 'Ort. sınıf sırası' : 'Sınıf sırası', rank ? `${rank.cls} / ${rank.clsCount}` : bos],
        [ort ? 'Ort. kurum sırası' : 'Kurum sırası', rank ? `${rank.overall} / ${rank.overallCount}` : bos],
      ];
  if (pct !== null) out.push(['Kurum içi yüzdelik', `%${pct}`]);
  return out;
}

/** Aşama 704: puanın sınıf ortalamasına göre farkı ("+12,40 puan") */
export function sinifFarki(puan: number | null, sinifOrt: number | null, yarim: boolean, bos: string, birim = ' puan'): string {
  if (yarim || puan === null || sinifOrt === null) return bos;
  const f = puan - sinifOrt;
  return Math.abs(f) < 0.005 ? '0' : `${f > 0 ? '+' : '-'}${fmtScore(Math.abs(f))}${birim}`;
}

/** Aşama 704: kurum öğrenciye sırayı göstermiyorsa sonuçların sırası "gizli" işaretlenir (yalnız öğrenci ekranında) */
export function siraGizle<T extends { stats: { rank?: unknown } }>(results: T[]): T[] {
  return results.map((r) => (r.stats.rank ? { ...r, stats: { ...r.stats, rank: { ...(r.stats.rank as object), gizli: true } } } : r));
}
