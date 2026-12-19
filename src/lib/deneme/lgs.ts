// ============================================================================
// DENEME ANALİZİ (Aşama 47) — DERSLER, CEVAP ANAHTARI, NET VE LGS PUANI
// Bütün analizler A kitapçığı soru sırasıyla yapılır: B kitapçığı cevapları
// cevap anahtarındaki "B karşılığı" ile A sırasına çevrilir.
// ============================================================================

export interface ExamSubject {
  key: string; // tr, sos, din, ing, mat, fen
  name: string;
  short: string;
  count: number; // soru sayısı
  coef: number; // LGS katsayısı
  session: 'sozel' | 'sayisal';
}

export interface ExamQuestion {
  no: number; // A kitapçığındaki soru numarası
  answer: string; // A, B, C, D (X = iptal: herkes doğru sayılır)
  bNo?: number | null; // B kitapçığındaki karşılığı
  cNo?: number | null; // Aşama 336: C kitapçığındaki karşılığı (4 kitapçıklı denemeler)
  dNo?: number | null; // Aşama 336: D kitapçığındaki karşılığı
  kazanimCode?: string;
  kazanim?: string; // MEB kazanım metni
  konu?: string; // konu (yapay zekâ ya da öğretmen)
  alt?: string; // alt kazanım (yapay zekâ ya da öğretmen)
  kazanimCode2?: string; // Aşama 48: ikincil kazanım (yalnızca bilgi; analizde birincil kullanılır)
  kazanim2?: string;
  ai?: string; // Aşama 48: kazanımı yapay zekâ önerdiyse sağlayıcının adı (gemini / mistral)
  srcCode?: string; // Aşama 48d: yayınevi Excel'indeki kazanım kodu (yalnızca bankayla eşleştirmek için; analizde kullanılmaz)
  srcText?: string; // Aşama 48d: yayınevi Excel'indeki kazanım/konu metni (yalnızca eşleştirme için)
  /** Aşama 706: öğretmen "Kontrol ettim, anahtar doğru" dedi; o andaki anahtar harfi (anahtar değişirse uyarı yeniden çıkar) */
  anahtarOnay?: string;
  konuCode?: string; // Aşama 128: bankadaki konu kodu (F.8.1.1). Kazanım seçilmeyip yalnız konu atanan sorularda da dolu
  /**
   * Aşama 658: ek kitapçık sırası yayınevi dosyasında yoktu, cevap harflerinden kuruldu (tahmini). Kurulan numara
   * burada da saklanır; numara elle / kitapçıkla değişince işaret kendiliğinden geçersiz olur (bkz. tahminiKitapciklar).
   */
  tahminNo?: Partial<Record<'B' | 'C' | 'D', number>>;
}

export type ExamQuestions = Record<string, ExamQuestion[]>;

// ----------------------------------------------------------------------------- Aşama 336: A-B-C-D kitapçık
// Sorular A sırasıyla tutulur; her ek kitapçık için A sorusunun o kitapçıktaki numarası saklanır
// (B: bNo, C: cNo, D: dNo). Numara yoksa o kitapçık A ile aynı sıradadır.
export type Kitapcik = 'A' | 'B' | 'C' | 'D';
export type EkKitapcik = 'B' | 'C' | 'D';
export const EK_KITAPCIKLAR: EkKitapcik[] = ['B', 'C', 'D'];
export const NO_ALANI = { B: 'bNo', C: 'cNo', D: 'dNo' } as const;

/** Geçerli kitapçık harfi (A-D) ya da '' */
export const kitapcikHarfi = (v: string | null | undefined): Kitapcik | '' => {
  const k = (v || '').trim().toUpperCase();
  return k === 'A' || k === 'B' || k === 'C' || k === 'D' ? k : '';
};

/** A sorusunun verilen kitapçıktaki numarası */
export function kitapNo(q: ExamQuestion, k: string): number {
  if (k === 'B' || k === 'C' || k === 'D') return q[NO_ALANI[k]] || q.no;
  return q.no;
}

/** Denemede C/D eşleşmesi girilmiş mi? (yoksa yalnız A/B) */
export function kitapciklarOf(qs: ExamQuestions): Kitapcik[] {
  const all = Object.values(qs || {}).flat();
  const out: Kitapcik[] = ['A', 'B'];
  if (all.some((q) => q && q.cNo)) out.push('C');
  if (all.some((q) => q && q.dNo)) out.push('D');
  return out;
}

// ----------------------------------------------------------------------------- Aşama 658: kitapçık sırasının durumu
/** Dersin ek kitapçık sırası: girilmedi (A ile aynı sayılır), tahmini (harflerden), A ile aynı, A'nın tersi, karışık */
export type SiraDurumu = 'girilmedi' | 'tahmini' | 'ayni' | 'ters' | 'karisik';

/** Kitapçık sırası harflerden kurulmuş ve sonradan değiştirilmemiş mi */
export function siraTahmini(list: ExamQuestion[], k: EkKitapcik): boolean {
  const f = NO_ALANI[k];
  return list.length > 0 && list.every((q) => !!q.tahminNo?.[k] && q.tahminNo[k] === q[f]);
}

/** Tahmini sırası olan ek kitapçıklar */
export function tahminiKitapciklar(list: ExamQuestion[]): EkKitapcik[] {
  return EK_KITAPCIKLAR.filter((k) => siraTahmini(list, k));
}

export function siraDurumu(list: ExamQuestion[], k: EkKitapcik, count: number): SiraDurumu {
  const f = NO_ALANI[k];
  if (!list.length || list.every((q) => !q[f])) return 'girilmedi';
  if (siraTahmini(list, k)) return 'tahmini';
  if (list.every((q) => (q[f] || q.no) === q.no)) return 'ayni';
  if (list.every((q) => q[f] === count + 1 - q.no)) return 'ters';
  return 'karisik';
}

/** Tahmin işaretini kaldırır (sıra elle / kitapçıkla doğrulandı) */
export function tahminSil(q: ExamQuestion, k: EkKitapcik): ExamQuestion {
  if (!q.tahminNo?.[k]) return q;
  const t = { ...q.tahminNo };
  delete t[k];
  const n = { ...q };
  if (Object.keys(t).length) n.tahminNo = t;
  else delete n.tahminNo;
  return n;
}

export const SIRA_ADI: Record<SiraDurumu, string> = {
  girilmedi: 'sırası girilmedi (A ile aynı sayılıyor)',
  tahmini: 'sırası cevap harflerinden tahmin edildi',
  ayni: 'A ile aynı sıra',
  ters: "A'nın tersi",
  karisik: 'soru soru eşleşme',
};

export interface ScoringSettings {
  base: number; // hiç net yokken puan
  perWeighted: number; // ağırlıklı net başına puan
  wrongPerCorrect: number; // kaç yanlış bir doğruyu götürür
  /** Aşama 700: ders → 1 netin puanı (LGS yıl katsayıları). Yoksa her ders coef × perWeighted (eski yöntem). */
  dersPuan?: Record<string, number>;
  /** Aşama 700: katsayıların alındığı LGS yılı (yalnız bilgi ve açıklama için) */
  yil?: number;
  /** Aşama 784: 'okulistik' = Okulistik'in puan formülü (yayınevi karnesiyle birebir) */
  yontem?: 'okulistik';
  /**
   * Aşama 784: puanın alt sınırı. Gerçek LGS'de (ve Okulistik'te) netleri eksi olan öğrenci 0 net puanının altına iner
   * (en düşük 100). Yoksa eski kural: puan 0 net puanının altına inmez (eski kayıtlar değişmesin diye).
   */
  altSinir?: number;
}

export interface SubjectStat {
  d: number;
  y: number;
  b: number;
  net: number;
}

export interface ResultStats {
  subjects: Record<string, SubjectStat>;
  weighted: number;
  /** Aşama 704: gizli = kurum öğrenciye sırayı göstermiyor (yalnız öğrenci ekranında işaretlenir, kaydedilmez) */
  rank?: { overall: number; overallCount: number; cls: number; clsCount: number; gizli?: boolean };
  missing?: string[]; // girmediği oturumlar (sozel / sayisal)
  bookletGuessed?: boolean;
  /**
   * Aşama 466: oturuma göre kitapçık ({ sozel: 'A', sayisal: 'B' }). YALNIZ oturumlarda kitapçık farklıysa yazılır;
   * yoksa bütün dersler result.booklet ile okunur (eski kayıtlar değişmez). Farklıysa result.booklet ilk oturumunkidir.
   */
  kitapcik?: Record<string, string>;
}

export const OTURUM_ADI: Record<string, string> = { sozel: 'Sözel', sayisal: 'Sayısal' };

/** Aşama 466: dersin okunduğu kitapçık (oturum kitapçığı yoksa öğrencinin kitapçığı; o da yoksa A) */
export function kitapcikOf(r: { booklet?: string | null; stats?: { kitapcik?: Record<string, string> } | null }, sub: Pick<ExamSubject, 'session'>): Kitapcik {
  return kitapcikHarfi(r.stats?.kitapcik?.[sub.session]) || kitapcikHarfi(r.booklet) || 'A';
}

/** Aşama 466: denemedeki oturumlar (ders sırasıyla) */
export const oturumlarOf = (subjects: ExamSubject[]): string[] => Array.from(new Set(subjects.map((s) => s.session)));

/** Aşama 466: oturum → kitapçık (bütün oturumlar) */
export function oturumKitapciklari(r: { booklet?: string | null; stats?: { kitapcik?: Record<string, string> } | null }, subjects: ExamSubject[]): Record<string, Kitapcik> {
  const out: Record<string, Kitapcik> = {};
  for (const s of subjects) if (!out[s.session]) out[s.session] = kitapcikOf(r, s);
  return out;
}

/** Aşama 466: ekranda / PDF'te kitapçık yazısı: tek harf ya da oturumlar farklıysa "Söz. A · Say. B" */
export function kitapcikEtiketi(r: { booklet?: string | null; stats?: { kitapcik?: Record<string, string> } | null }, uzun = false): string {
  const k = r.stats?.kitapcik;
  const harfler = k ? Object.entries(k).filter(([, v]) => kitapcikHarfi(v)) : [];
  if (harfler.length > 1 && new Set(harfler.map(([, v]) => v)).size > 1) {
    return harfler.map(([o, v]) => `${uzun ? OTURUM_ADI[o] || o : (OTURUM_ADI[o] || o).slice(0, 3) + '.'} ${v}`).join(' · ');
  }
  return kitapcikHarfi(r.booklet) || '';
}

/** Oturum kitapçıkları farklıysa stats.kitapcik'e yazılacak hâli; aynıysa undefined */
function farkliysa(m: Record<string, string> | undefined): Record<string, string> | undefined {
  if (!m) return undefined;
  const e = Object.entries(m).filter(([, v]) => kitapcikHarfi(v));
  return e.length > 1 && new Set(e.map(([, v]) => v)).size > 1 ? Object.fromEntries(e) : undefined;
}

// LGS: Türkçe, Matematik, Fen 20 soru ×4; İnkılap, Din, Yabancı Dil 10 soru ×1 (en çok 270 ağırlıklı net)
export const LGS_SUBJECTS: ExamSubject[] = [
  { key: 'tr', name: 'Türkçe', short: 'TÜR', count: 20, coef: 4, session: 'sozel' },
  { key: 'sos', name: 'T.C. İnkılap Tarihi ve Atatürkçülük', short: 'İNK', count: 10, coef: 1, session: 'sozel' },
  { key: 'din', name: 'Din Kültürü ve Ahlak Bilgisi', short: 'DİN', count: 10, coef: 1, session: 'sozel' },
  { key: 'ing', name: 'Yabancı Dil', short: 'YDL', count: 10, coef: 1, session: 'sozel' },
  { key: 'mat', name: 'Matematik', short: 'MAT', count: 20, coef: 4, session: 'sayisal' },
  { key: 'fen', name: 'Fen Bilimleri', short: 'FEN', count: 20, coef: 4, session: 'sayisal' },
];

// Yaklaşık LGS puanı: 194,75 + ağırlıklı net × 1,1305 (270 ağırlıklı net = 500 puan).
// Gerçek LGS puanı Türkiye geneli ortalamalarla hesaplanır; bu değer tahmindir ve ayarlardan değiştirilebilir.
export const LGS_SCORING: ScoringSettings = { base: 194.752082, perWeighted: 305.247918 / 270, wrongPerCorrect: 3 };

// ----------------------------------------------------------------------------- Aşama 700: yıla göre ders katsayıları
// MEB, LGS'de 1 netin kaç puan ettiğini YAYIMLAMAZ; puan Türkiye geneli ortalama ve standart sapmayla hesaplanır.
// Aşağıdaki değerler o yılın sonuçlarından geriye doğru hesaplanmış, yaygın kullanılan değerlerdir (kaynak:
// denetim/deneme-asama2-arastirma-2026-12-14.md, [3]). Tam net tam 500 olsun diye ders puanları aynı oranla ölçeklenir
// (2024'te toplam 499,96 → 500). Yeni yıl gelince yalnız bu tabloya bir satır eklenir.
// Aşama 784 (Mustafa 19 Ara): 2025 ve 2026 eklendi. Kaynaklar (MEB yayımlamaz; sonuçlardan hesaplanmış değerler):
//   2025: Salim Ünsal (egitim.net.tr "2025 LGS'de 1 soru kaç puan getirdi"); 2026: lgsfencepte.com "LGS'de 1 net kaç puan".
//   Taban, tam net 500 olacak biçimde değerlerden hesaplandı (500 − Σ soru × 1 net puanı); 2 haneli kaynak: ±0,5 puan.
//   Yöntem MEB 2026 Merkezî Sınav Raporu ile aynı: ders neti → standart puan (ort. 50, ss 10) → ×4/×1 → 100-500.
export const LGS_YIL_KATSAYILARI: Record<number, { taban: number; puan: Record<string, number> }> = {
  2026: { taban: 187.4, puan: { tr: 4.19, mat: 4.99, fen: 3.83, sos: 1.7, din: 1.92, ing: 1.62 } },
  2025: { taban: 177.8, puan: { tr: 4.53, mat: 4.65, fen: 4.12, sos: 1.94, din: 1.99, ing: 1.69 } },
  2024: { taban: 196.62, puan: { tr: 4.107, mat: 4.632, fen: 3.889, sos: 1.729, din: 1.818, ing: 1.531 } },
  2023: { taban: 194.752, puan: { tr: 4.348, mat: 4.253, fen: 4.123, sos: 1.666, din: 1.899, ing: 1.507 } },
};
export const LGS_VARSAYILAN_YIL = 2026; // Aşama 784 (eskiden 2024)
/** Aşama 784: 2025 ve sonrası yeni kural (alt sınır 100); 2023-2024 kayıtları eski kuralla aynı kalsın */
const YENI_KURAL_YILI = 2025;
export const lgsYillari = (): number[] => Object.keys(LGS_YIL_KATSAYILARI).map(Number).sort((a, b) => b - a);

/** O yılın LGS katsayılarıyla puan ayarı (yalnız 8. sınıf LGS dersleri). Yıl tabloda yoksa eski yöntem. */
export function lgsScoring(yil: number, wrongPerCorrect = 3): ScoringSettings {
  const k = LGS_YIL_KATSAYILARI[yil];
  if (!k) return { ...LGS_SCORING, wrongPerCorrect };
  const tam = LGS_SUBJECTS.reduce((a, s) => a + (k.puan[s.key] || 0) * s.count, 0);
  const f = tam > 0 ? (500 - k.taban) / tam : 1;
  const dersPuan = Object.fromEntries(LGS_SUBJECTS.map((s) => [s.key, Math.round((k.puan[s.key] || 0) * f * 1e6) / 1e6]));
  return { base: k.taban, perWeighted: (500 - k.taban) / maxWeighted(LGS_SUBJECTS), wrongPerCorrect, dersPuan, yil, ...(yil >= YENI_KURAL_YILI ? { altSinir: 100 } : {}) };
}

/**
 * Aşama 784: dersin 1 netinin puanı soru sayısına göre ölçeklenir (8. sınıfta 20 soruluk dersin 1 neti, 15 soruluk
 * derste 20/15 katı). Böylece tam net her sınıfta 500, 0 net puanı 8. sınıfla aynı olur (Okulistik de böyle yapar).
 */
function soruSayisinaGore(dp: Record<string, number>, subjects: ExamSubject[]): Record<string, number> {
  const lgsSayi = Object.fromEntries(LGS_SUBJECTS.map((s) => [s.key, s.count]));
  return Object.fromEntries(
    subjects.map((s) => [s.key, Math.round(((dp[s.key] || 0) * (lgsSayi[s.key] || s.count)) / Math.max(1, s.count) * 1e6) / 1e6])
  );
}

/** Aşama 784: 5-6-7 (ve soru sayısı farklı 8) denemesi için o yılın LGS katsayılarıyla puan ayarı */
export function yilScoring(yil: number, subjects: ExamSubject[], wrongPerCorrect = 3): ScoringSettings {
  const sc = lgsScoring(yil, wrongPerCorrect);
  if (!sc.dersPuan) return scoringFor(subjects, wrongPerCorrect);
  return { ...sc, perWeighted: (500 - sc.base) / Math.max(1, maxWeighted(subjects)), dersPuan: soruSayisinaGore(sc.dersPuan, subjects) };
}

// ----------------------------------------------------------------------------- Aşama 784: Okulistik puanı
// Okulistik'in sıralama Excel'lerinden (2 deneme, 342 + 336 öğrenci; deneme analiz/okulistik-ornek) doğrusal uyumla
// çıkarıldı: puan = taban + Σ ders neti × 1 net puanı, sapma 0,000. İki denemede de aynı (Türkiye ortalamaları farklıyken):
// Okulistik sabit formül kullanıyor. 5-6 aynı tablo; 7 ayrı tablo; 8 ayrı tablo. Netlerde açık uçlu puan (0 / 0,5 / 1) dahil.
export const OKULISTIK_KATSAYILARI: Record<'56' | '7' | '8', { taban: number; puan: Record<string, number>; sayi: Record<string, number> }> = {
  '56': { taban: 142.19489, puan: { tr: 6.673219, sos: 1.968861, din: 2.320227, ing: 1.761855, mat: 7.113903, fen: 6.03259 }, sayi: { tr: 15, sos: 10, din: 10, ing: 10, mat: 15, fen: 15 } },
  '7': { taban: 142.077771, puan: { tr: 5.227565, sos: 1.542336, din: 1.817584, ing: 1.380175, mat: 5.572781, fen: 4.725718 }, sayi: { tr: 20, sos: 10, din: 10, ing: 10, mat: 20, fen: 20 } },
  '8': { taban: 142.136401, puan: { tr: 5.003491, sos: 1.96939, din: 2.32085, ing: 1.762328, mat: 5.340009, fen: 4.523396 }, sayi: { tr: 20, sos: 10, din: 10, ing: 10, mat: 20, fen: 20 } },
};

/** Aşama 784: Okulistik puan ayarı. Soru sayısı tablodakinden farklıysa (iptal / farklı yapı) tam net yine 500 olur. */
export function okulistikScoring(grade: unknown, subjects: ExamSubject[], wrongPerCorrect = 3): ScoringSettings {
  const g = sinifNo(grade);
  const t = OKULISTIK_KATSAYILARI[g === '5' || g === '6' ? '56' : g === '7' ? '7' : '8'];
  const ham = Object.fromEntries(subjects.map((s) => [s.key, ((t.puan[s.key] || 0) * (t.sayi[s.key] || s.count)) / Math.max(1, s.count)]));
  const tam = subjects.reduce((a, s) => a + (ham[s.key] || 0) * s.count, 0);
  const f = tam > 0 ? (500 - t.taban) / tam : 1;
  const dersPuan = Object.fromEntries(subjects.map((s) => [s.key, Math.round((ham[s.key] || 0) * f * 1e6) / 1e6]));
  return { base: t.taban, perWeighted: (500 - t.taban) / Math.max(1, maxWeighted(subjects)), wrongPerCorrect, dersPuan, yontem: 'okulistik', altSinir: 100 };
}

/** Aşama 784: puan yöntemi seçimi ('2026', '2025' …, 'okulistik', '0' = eski yöntem) */
export type PuanYontemi = string;
export const OKULISTIK_YONTEM = 'okulistik';
export function puanYontemiOf(sc: Partial<ScoringSettings> | null | undefined): PuanYontemi {
  if (sc?.yontem === 'okulistik') return OKULISTIK_YONTEM;
  return sc?.dersPuan && sc.yil ? String(sc.yil) : '0';
}
/** Aşama 784 (Mustafa 19 Ara): yeni denemede seçilebilenler: 2026 ve 2025 LGS katsayıları, Okulistik (2023-2024 ve eski yöntem kaldırıldı) */
export const SECILEBILIR_YONTEMLER: PuanYontemi[] = ['2026', '2025', OKULISTIK_YONTEM];
/**
 * Seçenek listesi. Eski yıl katsayıları ve eski yöntem yeni denemede SEÇİLEMEZ; kayıtlı deneme onlardan biriyle
 * hesaplanmışsa (mevcut) listede "(eski)" olarak görünür ki puan değişmeden kalsın.
 */
export function puanYontemiSecenekleri(mevcut?: PuanYontemi): Array<{ v: PuanYontemi; label: string }> {
  const ad = (v: PuanYontemi) => (v === OKULISTIK_YONTEM ? 'Okulistik puanı' : v === '0' ? 'Eski yöntem (tek katsayı)' : `${v} LGS ders katsayıları`);
  const list = SECILEBILIR_YONTEMLER.map((v) => ({ v, label: ad(v) }));
  if (mevcut && !SECILEBILIR_YONTEMLER.includes(mevcut)) list.push({ v: mevcut, label: mevcut === '0' ? ad(mevcut) : `${ad(mevcut)} (eski)` });
  return list;
}
/** Aşama 784: seçilen yöntemin puan ayarı (8. sınıf LGS dersleriyle aynıysa lgsScoring ile birebir) */
export function scoringForYontem(yontem: PuanYontemi, grade: unknown, subjects: ExamSubject[], wrongPerCorrect = 3): ScoringSettings {
  if (yontem === OKULISTIK_YONTEM) return okulistikScoring(grade, subjects, wrongPerCorrect);
  const yil = Number(yontem) || 0;
  const ayni = subjects.length === LGS_SUBJECTS.length && LGS_SUBJECTS.every((l) => subjects.some((s) => s.key === l.key && s.count === l.count && s.coef === l.coef));
  if (yil && LGS_YIL_KATSAYILARI[yil]) return ayni ? lgsScoring(yil, wrongPerCorrect) : yilScoring(yil, subjects, wrongPerCorrect);
  return isLgsGrade(grade) && ayni ? { ...LGS_SCORING, wrongPerCorrect } : scoringFor(subjects, wrongPerCorrect);
}
/** Okulistik denemesi mi (yayınevi adı ya da Okulistik optik formatı) */
export const okulistikMi = (publisher?: string | null, formatIds: string[] = []) =>
  /okulistik/i.test(publisher || '') || formatIds.some((x) => /okulistik/i.test(x));

/** Bir dersin 1 netinin puanı (yıl katsayısı varsa o, yoksa katsayı × ağırlıklı net başına puan) */
export const netPuani = (sub: Pick<ExamSubject, 'key' | 'coef'>, s: ScoringSettings = LGS_SCORING): number =>
  s.dersPuan && typeof s.dersPuan[sub.key] === 'number' ? s.dersPuan[sub.key] : sub.coef * s.perWeighted;

// ----------------------------------------------------------------------------- Aşama 271: sınıf düzeyi (5-6-7-8)
// Bir deneme tek sınıf düzeyine aittir (deneme_exams.grade). Ders anahtarları her sınıfta aynıdır; "sos" 8'de
// T.C. İnkılap Tarihi, 5-7'de Sosyal Bilgiler'dir. Soru sayıları denemeye kaydedilir (exam.subjects), bu yüzden
// kayıtlı her deneme kendi ders listesiyle okunur; aşağıdaki listeler yalnız YENİ deneme için başlangıçtır.
export const DENEME_SINIFLARI = ['5', '6', '7', '8'] as const;

/** "8", "8. sınıf", 8 → "8"; sayı değilse olduğu gibi (ör. "Mezun") */
export const sinifNo = (g: unknown): string => {
  const t = String(g ?? '').trim();
  const n = parseInt(t, 10);
  return Number.isNaN(n) ? t : String(n);
};

/** LGS'ye (8. sınıf) ait deneme mi? Sınıf boşsa eski kayıt sayılır (8) */
export const isLgsGrade = (g: unknown) => {
  const s = sinifNo(g);
  return !s || s === '8';
};

/** Yeni denemenin başlangıç dersleri: 8 = LGS; 5-6 = Türkçe/Mat/Fen 15 soru; 7 = 20 soru; diğerleri 10 soru */
export function subjectsForGrade(grade: unknown): ExamSubject[] {
  if (isLgsGrade(grade)) return LGS_SUBJECTS.map((s) => ({ ...s }));
  const big = sinifNo(grade) === '7' ? 20 : 15;
  return LGS_SUBJECTS.map((s) =>
    s.key === 'sos' ? { ...s, name: 'Sosyal Bilgiler', short: 'SOS' } : s.coef === 4 ? { ...s, count: big } : { ...s }
  );
}

/** Ders listesindeki en yüksek ağırlıklı net (LGS: 270) */
export const maxWeighted = (subjects: ExamSubject[]) => subjects.reduce((a, s) => a + s.coef * s.count, 0);

/**
 * Aşama 271: 5-6-7 puanı. MEB'in bu sınıflar için resmî puanı yoktur; yayınevleri LGS yöntemini kullanır
 * (Türkçe, Matematik, Fen ×4; diğerleri ×1; 3 yanlış 1 doğruyu götürür; tavan 500). Aynı taban (194,75) ile
 * ağırlıklı net başına puan, denemenin en yüksek ağırlıklı netine göre ölçeklenir: tam net her sınıfta 500.
 * 8. sınıfta (270 ağırlıklı net) sonuç LGS_SCORING ile birebir aynıdır.
 */
export function scoringFor(subjects: ExamSubject[], wrongPerCorrect = LGS_SCORING.wrongPerCorrect): ScoringSettings {
  const max = maxWeighted(subjects);
  if (max === 270 && wrongPerCorrect === LGS_SCORING.wrongPerCorrect) return { ...LGS_SCORING };
  return { base: LGS_SCORING.base, perWeighted: max > 0 ? (500 - LGS_SCORING.base) / max : LGS_SCORING.perWeighted, wrongPerCorrect };
}

/** Denemenin kayıtlı puan ayarı (eski kayıtlarda LGS) */
export const examScoring = (exam: { scoring?: Partial<ScoringSettings> | null } | null | undefined): ScoringSettings =>
  exam?.scoring && typeof exam.scoring.base === 'number' && typeof exam.scoring.perWeighted === 'number'
    ? {
        base: exam.scoring.base,
        perWeighted: exam.scoring.perWeighted,
        wrongPerCorrect: typeof exam.scoring.wrongPerCorrect === 'number' ? exam.scoring.wrongPerCorrect : 3,
        // Aşama 700: yıl katsayıları korunur
        ...(exam.scoring.dersPuan && typeof exam.scoring.dersPuan === 'object' ? { dersPuan: exam.scoring.dersPuan } : {}),
        ...(typeof exam.scoring.yil === 'number' ? { yil: exam.scoring.yil } : {}),
        ...(exam.scoring.yontem === 'okulistik' ? { yontem: 'okulistik' as const } : {}), // Aşama 784
        ...(typeof exam.scoring.altSinir === 'number' ? { altSinir: exam.scoring.altSinir } : {}),
      }
    : LGS_SCORING;

/**
 * Denemelerde gerçekten bulunan dersler: sıra LGS sırası, ad ve soru sayısı denemenin kendi kaydından
 * (sonraki deneme önceliklidir). 8'de LGS_SUBJECTS ile aynı sonucu verir; 5-7'de "Sosyal Bilgiler" ve 15 soru gelir.
 */
export function subjectsOfExams(exams: Array<{ subjects?: ExamSubject[] | null; examDate?: string }>): ExamSubject[] {
  const byKey = new Map<string, ExamSubject>();
  const sorted = exams.slice().sort((a, b) => String(a.examDate || '').localeCompare(String(b.examDate || '')));
  for (const e of sorted) for (const s of e.subjects || []) if (s && s.key) byKey.set(s.key, s);
  const order = LGS_SUBJECTS.map((s) => s.key);
  return Array.from(byKey.values()).sort((a, b) => (order.indexOf(a.key) + 1 || 99) - (order.indexOf(b.key) + 1 || 99));
}

/** Puanın adı: 8'de "LGS puanı", 5-7'de "Puan" */
export const puanAdi = (grade: unknown) => (isLgsGrade(grade) ? 'LGS puanı' : 'Puan');

/** Karnelerdeki puan açıklaması */
export function puanNotu(exam: { grade?: string; scoring?: Partial<ScoringSettings> | null } | null | undefined): string {
  const w = examScoring(exam).wrongPerCorrect;
  const ceza = w > 0 ? `${w} yanlış 1 doğruyu götürür` : 'yanlış doğruyu götürmez';
  const sc = examScoring(exam);
  if (sc.yontem === 'okulistik') return `Puan Okulistik'in puan formülüyle hesaplanır (${ceza}; Okulistik karnesindeki puanla aynı; tam net 500).`; // Aşama 784
  if (isLgsGrade(exam?.grade) && sc.dersPuan && sc.yil) return `Puanlar yaklaşık LGS puanıdır (${ceza}; ${sc.yil} LGS ders katsayılarıyla, tam net 500).`;
  if (sc.dersPuan && sc.yil) return `Puan LGS yöntemiyle hesaplanır (${ceza}; ${sc.yil} LGS ders katsayıları soru sayısına göre; bütün sorular doğruysa 500). MEB'in bu sınıf için resmî puanı yoktur.`; // Aşama 784
  if (isLgsGrade(exam?.grade)) return `Puanlar yaklaşık LGS puanıdır (${ceza}; ağırlıklı net × 1,13 + 194,75).`;
  return `Puan LGS yöntemiyle hesaplanır (${ceza}; Türkçe, Matematik ve Fen ×4, diğer dersler ×1; bütün sorular doğruysa 500). MEB'in bu sınıf için resmî puanı yoktur.`;
}

/**
 * Aşama 699: öğrenci ve veli karnesindeki puan açıklaması. "Yaklaşık", "tahmin" ve formül yazılmaz
 * (Mustafa, 10 Ara: veli/öğrenci karnesinde tahmin yazısı olmaz). Formüllü açıklama yalnız öğretmen ekranında (puanNotu).
 */
export function karnePuanNotu(exam: { grade?: string; scoring?: Partial<ScoringSettings> | null } | null | undefined): string {
  const w = examScoring(exam).wrongPerCorrect;
  const ceza = w > 0 ? `${w} yanlış 1 doğruyu götürür` : 'yanlış doğruyu götürmez';
  if (examScoring(exam).yontem === 'okulistik') return `Puan, Okulistik puan yöntemiyle hesaplanmıştır (${ceza}).`; // Aşama 784
  return `Puan, LGS puan yöntemiyle hesaplanmıştır (${ceza}).`;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const fmtNet = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? '-' : (Math.round(n * 100) / 100).toLocaleString('tr-TR'));
/** Aşama 630: ortalama puanın adı ("Ort. LGS puanı", "Ort. deneme puanı"): kısaltma (LGS) büyük harf kalır */
export const ortPuanAdi = (grade: unknown) => {
  const ad = puanAdi(grade);
  return `Ort. ${/^[A-ZÇĞİÖŞÜ]{2,}/.test(ad) ? ad : ad.charAt(0).toLocaleLowerCase('tr-TR') + ad.slice(1)}`;
};
/** Aşama 630: ortalama net her yerde puan gibi 2 hane (45,80 · 48,00); tek öğrencinin neti fmtNet ile kalır */
export const fmtOrtNet = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(n) ? '-' : n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtScore = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(n) ? '-' : n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Ders listesinde olmayan soru dizilerini temizler, eksik soruları boş anahtarla tamamlar */
export function normalizeQuestions(subjects: ExamSubject[], qs: ExamQuestions): ExamQuestions {
  const out: ExamQuestions = {};
  for (const s of subjects) {
    const list = (qs[s.key] || []).slice().sort((a, b) => a.no - b.no);
    const arr: ExamQuestion[] = [];
    for (let i = 1; i <= s.count; i++) {
      const q = list.find((x) => x.no === i);
      arr.push(q ? { ...q, answer: (q.answer || '').toUpperCase().slice(0, 1) } : { no: i, answer: '' });
    }
    out[s.key] = arr;
  }
  return out;
}

/** Kitapçık sırasındaki cevapları A sırasına çevirir */
export function toAOrder(raw: string, qs: ExamQuestion[], booklet: string): string {
  return qs
    .map((q) => {
      const idx = kitapNo(q, booklet) - 1;
      const ch = raw[idx];
      return ch && ch !== ' ' ? ch : ' ';
    })
    .join('');
}

/** Tek bir sorunun sonucu: D (doğru), Y (yanlış), B (boş) */
export function markOf(given: string | undefined, q: ExamQuestion): 'D' | 'Y' | 'B' {
  const key = (q.answer || '').toUpperCase();
  if (key === 'X') return 'D'; // iptal edilen soru herkes için doğru
  if (!given || given === ' ') return 'B';
  if (!key) return 'B'; // anahtarı girilmemiş soru değerlendirmeye girmez (Aşama 699: çift işaret de boş)
  if (given === '*') return 'Y'; // birden fazla işaretleme yanlış sayılır
  return given === key ? 'D' : 'Y';
}

export function gradeSubject(aOrder: string, qs: ExamQuestion[], s: ScoringSettings = LGS_SCORING): SubjectStat {
  let d = 0;
  let y = 0;
  let b = 0;
  qs.forEach((q, i) => {
    const m = markOf(aOrder[i], q);
    if (m === 'D') d++;
    else if (m === 'Y') y++;
    else b++;
  });
  const net = round2(d - (s.wrongPerCorrect > 0 ? y / s.wrongPerCorrect : 0));
  return { d, y, b, net };
}

/** Aşama 289: dersin yuvarlanmamış neti (doğru/yanlış sayısından); sayılar yoksa kayıtlı net */
const hamNet = (st: SubjectStat, s: ScoringSettings) =>
  typeof st.d === 'number' && typeof st.y === 'number' ? st.d - (s.wrongPerCorrect > 0 ? st.y / s.wrongPerCorrect : 0) : st.net;

// Aşama 289: puan, 2 haneye yuvarlanmış ders netlerinden değil gerçek netten hesaplanır (1 yanlışta 9,67 değil
// 9,6667); yayınevi karnesiyle ikinci ondalıkta fark kalmaz. Gösterilen ders neti yine 2 hanedir.
export function scoreOf(stats: Record<string, SubjectStat>, subjects: ExamSubject[], s: ScoringSettings = LGS_SCORING): { weighted: number; score: number; totalNet: number } {
  let weighted = 0;
  let totalNet = 0;
  let puan = 0; // Aşama 700: ders katsayılarıyla puan (yıl katsayısı yoksa weighted × perWeighted ile aynı)
  for (const sub of subjects) {
    const st = stats[sub.key];
    if (!st) continue;
    const net = hamNet(st, s);
    weighted += sub.coef * net;
    totalNet += net;
    if (s.dersPuan) puan += netPuani(sub, s) * net;
  }
  weighted = Math.max(0, weighted);
  // Aşama 784: altSinir varsa (2025+ LGS katsayıları, Okulistik) eksi net 0 net puanının altına indirir (en az altSinir)
  const score =
    s.dersPuan && typeof s.altSinir === 'number'
      ? Math.min(500, Math.max(s.altSinir, s.base + puan))
      : Math.min(500, Math.max(0, s.base + (s.dersPuan ? Math.max(0, puan) : weighted * s.perWeighted)));
  return { weighted: round2(weighted), score: Math.round(score * 1000) / 1000, totalNet: round2(totalNet) };
}

/** Kitapçık türü boşsa: denemenin kitapçıklarından hangisinin anahtarıyla en çok doğru varsa o seçilir (eşitlikte A) */
export function guessBooklet(raw: Record<string, string>, subjects: ExamSubject[], qs: ExamQuestions): Kitapcik {
  let best: Kitapcik = 'A';
  let bestD = -1;
  for (const k of kitapciklarOf(qs)) {
    let d = 0;
    for (const sub of subjects) {
      const list = qs[sub.key] || [];
      d += gradeSubject(toAOrder(raw[sub.key] || '', list, k), list).d;
    }
    if (d > bestD) [best, bestD] = [k, d];
  }
  return best;
}

export interface ComputedResult {
  booklet: string;
  answers: Record<string, string>; // A sırasında
  stats: ResultStats;
  totalNet: number;
  score: number;
}

/**
 * Bir öğrencinin optik cevaplarından (kitapçık sırasında) sonucu hesaplar.
 * Aşama 466: kitapDers (ders → kitapçık; o dersin cevabını veren TXT satırının kitapçığı) verilirse her OTURUM kendi
 * kitapçığıyla okunur (sözel A, sayısal B olabilir). Oturumun kitapçığı bilinmiyorsa yalnız o oturumun dersleriyle
 * tahmin edilir. kitapDers yoksa eskisi gibi tek kitapçık.
 */
export function computeResult(
  raw: Record<string, string>,
  bookletIn: string,
  subjects: ExamSubject[],
  qs: ExamQuestions,
  s: ScoringSettings = LGS_SCORING,
  kitapDers?: Record<string, string>
): ComputedResult {
  const genel = kitapcikHarfi(bookletIn);
  const oturumK: Record<string, string> = {};
  let bookletGuessed = false;
  for (const o of oturumlarOf(subjects)) {
    const ders = subjects.filter((x) => x.session === o);
    let k: string = ders.map((x) => kitapcikHarfi(kitapDers?.[x.key])).find(Boolean) || genel;
    if (!k) {
      k = guessBooklet(raw, ders, qs);
      bookletGuessed = true;
    }
    oturumK[o] = k;
  }
  const answers: Record<string, string> = {};
  for (const sub of subjects) answers[sub.key] = toAOrder(raw[sub.key] || '', qs[sub.key] || [], oturumK[sub.session]);
  const ilk = oturumK[subjects[0]?.session] || genel || 'A';
  return recomputeFromAnswers(answers, ilk, subjects, qs, s, bookletGuessed, oturumK);
}

/** Kayıtlı (A sırasındaki) cevaplardan yeniden hesaplar (cevap anahtarı düzeltilince) */
export function recomputeFromAnswers(
  answers: Record<string, string>,
  booklet: string,
  subjects: ExamSubject[],
  qs: ExamQuestions,
  s: ScoringSettings = LGS_SCORING,
  bookletGuessed = false,
  /** Aşama 466: oturum kitapçıkları (farklıysa stats.kitapcik olarak saklanır; kayıtlı sonuçta r.stats.kitapcik verilir) */
  kitapcik?: Record<string, string>
): ComputedResult {
  const subjStats: Record<string, SubjectStat> = {};
  const sessionAnswered: Record<string, boolean> = {};
  for (const sub of subjects) {
    const a = answers[sub.key] || '';
    subjStats[sub.key] = gradeSubject(a, qs[sub.key] || [], s);
    if (/[A-E*]/.test(a)) sessionAnswered[sub.session] = true;
  }
  const missing = Array.from(new Set(subjects.map((x) => x.session))).filter((ss) => !sessionAnswered[ss]);
  const sc = scoreOf(subjStats, subjects, s);
  const stats: ResultStats = { subjects: subjStats, weighted: sc.weighted };
  if (missing.length) stats.missing = missing;
  if (bookletGuessed) stats.bookletGuessed = true;
  const fk = farkliysa(kitapcik);
  if (fk) stats.kitapcik = fk;
  return { booklet, answers, stats, totalNet: sc.totalNet, score: sc.score };
}

// ----------------------------------------------------------------------------- Özet ve sıralama
export interface ExamSummary {
  count: number;
  avgScore: number;
  maxScore: number;
  avgNet: Record<string, number>;
  avgTotalNet: number;
  classes: Record<string, { name: string; count: number; avgScore: number; avgNet: Record<string, number>; avgTotalNet: number; tam?: number }>;
  questionRates?: Record<string, number[]>; // ders → her sorunun doğru oranı (0-100)
  tam?: number; // Aşama 289: bütün oturumlara giren öğrenci sayısı (sıralama ve puan ortalaması bunlar üzerinden)
  surum?: number; // Aşama 289: özetin hesap kuralı (2 = eksik oturum hesap dışı)
}

/** Aşama 289: özet ve sıralamanın hesap kuralı; eski kayıtlar (surum yok) "Yeniden hesapla" ile güncellenir */
export const OZET_SURUM = 2;

interface RankableResult {
  studentId: string;
  classId: string | null;
  className: string | null;
  score: number | null;
  totalNet: number | null;
  answers: Record<string, string>;
  stats: ResultStats;
}

type OturumBilgisi = { stats?: { missing?: string[] } | null };

/**
 * Aşama 289: öğrenci bu dersin oturumuna girdi mi? Girmediği oturumun dersleri o öğrenci için HESAP DIŞIDIR:
 * ders ortalamasına 0 net olarak girmez, soru doğru oranının paydasında sayılmaz, kazanım analizinde "boş" olmaz.
 */
export const oturumaGirdi = (r: OturumBilgisi, sub: { session: string }) => !r.stats?.missing?.includes(sub.session);

/**
 * Aşama 289: bütün oturumlara girdi mi? Eksik oturumlu öğrencinin puanı yarım sınavın puanıdır; sıralamaya ve
 * puan / toplam net ortalamasına girmez (yayınevlerinin uygulaması). Kendi karnesinde puanı yine görünür.
 */
export const tamOturum = (r: OturumBilgisi) => !r.stats?.missing?.length;

// Aşama 627: karnelerin tek kapısı. Bütün karne üreticileri dersin sonucunu ve ortalamaya girecek puanı bu iki
// işlevle okur; girmediği oturumun dersi hiçbir karnede 0 net / "hepsi boş" sayılmaz (kural 289'un karnelere uygulanması).
type DersSonucBilgisi = { stats?: { missing?: string[]; subjects?: Record<string, SubjectStat> } | null };
/** Dersin sonucu; öğrenci o dersin oturumuna girmediyse undefined */
export const dersSonucu = (r: DersSonucBilgisi, sub: { key: string; session: string }): SubjectStat | undefined =>
  oturumaGirdi(r, sub) ? r.stats?.subjects?.[sub.key] : undefined;
/** Ortalamaya / değişime giren puan: bütün oturumlara girdiyse puanı, değilse null (yarım puan karnede görünür, ortalamaya girmez) */
export const ortalamaPuani = (r: OturumBilgisi & { score?: number | null }): number | null =>
  tamOturum(r) && typeof r.score === 'number' && Number.isFinite(r.score) ? r.score : null;
/** Ortalamaya giren toplam net (ortalamaPuani ile aynı kural) */
export const ortalamaNeti = (r: OturumBilgisi & { totalNet?: number | null }): number | null =>
  tamOturum(r) && typeof r.totalNet === 'number' && Number.isFinite(r.totalNet) ? r.totalNet : null;

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const sayilar = (xs: Array<number | null | undefined>) => xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));

/** Sıralamaları sonuçlara yazar ve kişisel bilgi içermeyen özeti döndürür */
export function rankAndSummarize<T extends RankableResult>(results: T[], subjects: ExamSubject[], qs: ExamQuestions): ExamSummary {
  const byScore = (a: T, b: T) => (b.score ?? 0) - (a.score ?? 0) || (b.totalNet ?? 0) - (a.totalNet ?? 0);
  // Aşama 289: sıralama yalnız bütün oturumlara giren ve puanı olan öğrenciler arasında yapılır
  const siralanir = (r: T) => tamOturum(r) && typeof r.score === 'number' && Number.isFinite(r.score);
  const all = results.filter(siralanir).sort(byScore);
  const rankIn = (list: T[]) => {
    const ranks = new Map<string, number>();
    let prev: number | null = null;
    let rank = 0;
    list.forEach((r, i) => {
      const s = r.score ?? 0;
      if (prev === null || s !== prev) rank = i + 1;
      prev = s;
      ranks.set(r.studentId, rank);
    });
    return ranks;
  };
  const overall = rankIn(all);
  const byClass = new Map<string, T[]>(); // sınıftaki bütün öğrenciler (katılım)
  const byClassTam = new Map<string, T[]>(); // sıralamaya girenler (puana göre dizili)
  for (const r of results) {
    const k = r.classId || '-';
    if (!byClass.has(k)) byClass.set(k, []);
    byClass.get(k)!.push(r);
  }
  for (const r of all) {
    const k = r.classId || '-';
    if (!byClassTam.has(k)) byClassTam.set(k, []);
    byClassTam.get(k)!.push(r);
  }
  const classRanks = new Map<string, Map<string, number>>();
  byClassTam.forEach((list, k) => classRanks.set(k, rankIn(list)));
  for (const r of results as RankableResult[]) {
    const k = r.classId || '-';
    const { rank: _eski, ...rest } = r.stats;
    void _eski;
    const o = overall.get(r.studentId);
    r.stats = o
      ? { ...rest, rank: { overall: o, overallCount: all.length, cls: classRanks.get(k)?.get(r.studentId) || 0, clsCount: byClassTam.get(k)?.length || 0 } }
      : rest; // sıralama dışı: sıra yazılmaz (ekran ve karneler "—" gösterir)
  }
  // Ders ortalaması: yalnız o dersin oturumuna girenler
  const netAvg = (list: T[]) => {
    const o: Record<string, number> = {};
    for (const s of subjects) o[s.key] = round2(avg(sayilar(list.filter((r) => oturumaGirdi(r, s)).map((r) => r.stats.subjects[s.key]?.net))));
    return o;
  };
  const puanOrt = (list: T[]) => round2(avg(sayilar(list.filter(tamOturum).map((r) => r.score))));
  const netOrt = (list: T[]) => round2(avg(sayilar(list.filter(tamOturum).map((r) => r.totalNet))));
  const classes: ExamSummary['classes'] = {};
  byClass.forEach((list, k) => {
    classes[k] = {
      name: list[0]?.className || 'Sınıfsız',
      count: list.length,
      avgScore: puanOrt(list),
      avgNet: netAvg(list),
      avgTotalNet: netOrt(list),
      tam: list.filter(tamOturum).length,
    };
  });
  const questionRates: Record<string, number[]> = {};
  for (const s of subjects) {
    const list = qs[s.key] || [];
    const girenler = results.filter((r) => oturumaGirdi(r, s));
    questionRates[s.key] = list.map((q, i) => {
      if (!girenler.length) return 0;
      const ok = girenler.filter((r) => markOf((r.answers[s.key] || '')[i], q) === 'D').length;
      return Math.round((ok / girenler.length) * 100);
    });
  }
  return {
    count: results.length,
    avgScore: puanOrt(results),
    maxScore: round2(Math.max(0, ...sayilar(all.map((r) => r.score)))),
    avgNet: netAvg(results),
    avgTotalNet: netOrt(results),
    classes,
    questionRates,
    tam: results.filter(tamOturum).length,
    surum: OZET_SURUM,
  };
}

/** Elle yazılan cevap anahtarı ("CDCDCCAB…") → soru listesi (B karşılığı seçilen kurala göre) */
export function questionsFromKeyString(key: string, count: number, bRule: 'reverse' | 'same', prev: ExamQuestion[] = []): ExamQuestion[] {
  const clean = (key || '').toUpperCase().replace(/[^A-EX]/g, '');
  const out: ExamQuestion[] = [];
  for (let i = 1; i <= count; i++) {
    const old = prev.find((q) => q.no === i);
    out.push({ ...(old || {}), no: i, answer: clean[i - 1] || '', bNo: bRule === 'reverse' ? count + 1 - i : i });
  }
  return out;
}
