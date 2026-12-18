// ============================================================================
// Aşama 741: ÖĞRENCİ BRANŞ KARNESİ (A+C düzeni, Mustafa 17 Ara)
// Seçilen branşlar (733 BransSecici; boş = bütün branşlar) için tek karne:
//   1. sayfa: branş özeti, kısa değerlendirme, Başardıkların, "Önce bunlara çalış" 3 adım, haftanın planı
//   2. sayfa: kazanım takibi (öğrencinin kitapçık soru numaraları, sınıf ortalaması, gidiş) + kazanım ısı haritası
// Hesaplar mevcut tek kaynaklardan gelir (kazanimTracking, studySuggestions, topicHeat); burada yalnız birleştirilir.
// Kurallar: girmediği oturum sıfır sayılmaz (627) ve ısı haritasında "girmedi" olarak ayrılır; sıra yok;
// "tahmin" yazısı yok (658); seviye bantları LEVEL_INFO (Başarılı %70+ · Tekrar · Takviye · Kritik %30 altı).
// Not: Aşama 130'un bransKarne.ts'i şube (sınıf) branş gelişim karnesidir; bu dosya öğrencinindir.
// HIZ: öğrenci başına bir kazanimTracking; sınıf ortalaması sınıf başına bir kez hesaplanıp önbellekte tutulur.
// ============================================================================
import type { BankRow, DenemeExam, DenemeResult } from '../../services/denemeService';
import { dersSonucu, fmtNet, markOf, oturumaGirdi, round2, type ExamSubject } from './lgs';
import { LEVEL_INFO, levelOf, topicLabels } from './analiz';
import type { PdfBlock, PdfTone } from './karnePdf';
import type { IsiNoktaData } from './karnePdfB';
import { dateRange, dateTr } from './karneModel';
import { dersRengi, kisaAd } from './tekSayfaKarne';
import { kazanimTracking, kazKey, studySuggestions, topicHeat, type KazRow, type KazSubject, type StudySuggestion } from './kazanimKarne';

/** Başardıkların: seçilen denemelerdeki doğru oranı bu ve üstü (Aşama 763: kapsamla değişir; eskiden son 3 görünüm) */
export const BASARI_ESIK = 85;
/** Başardıkların listesinde en çok kaç kazanım */
export const BASARI_EN_COK = 8;
/** "Önce bunlara çalış" adım sayısı */
export const ADIM_SAYISI = 3;
/** Haftalık plana giren öncelikli kazanım sayısı (ilk 3 adım + 2 ek) */
export const PLAN_KAZANIM = 5;
export const GUNLER = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'] as const;
export type Gun = (typeof GUNLER)[number];

export interface BransDersOzet {
  subject: ExamSubject;
  /** deneme sırasıyla net (oturuma girmediyse ya da ders yoksa null) */
  netler: Array<number | null>;
  son: number | null;
  /** son net − bir önceki (girilen) net */
  degisim: number | null;
  /** Aşama 763: seçilen denemelerin (girdiği oturumlar) ortalama neti — kapsam değişince değişir */
  ort: number | null;
  /** Aşama 763: son net − kapsamdaki ilk net (girdiği oturumlar; en az 2 deneme) */
  ilkSon: number | null;
  /** dersin oturumuna girdiği deneme sayısı */
  denemeSayisi: number;
}

export interface BasariSatiri {
  row: KazRow;
  subject: ExamSubject;
  rate: number;
}

export interface PlanOturum {
  row: KazRow;
  subject: ExamSubject;
  soru: number;
}
export interface PlanGun {
  gun: Gun;
  oturumlar: PlanOturum[];
  /** Pazar: haftanın yanlışlarının tekrarı (soru yükü yok) */
  tekrar?: boolean;
}

/** Isı hücresi: sayı = doğru oranı, null = o denemede sorulmadı, 'girmedi' = dersin oturumuna girmedi (sıfır sayılmaz) */
export type BransIsiHucre = number | null | 'girmedi';
export interface BransIsiDers {
  subject: ExamSubject;
  rows: Array<{ row: KazRow; cells: BransIsiHucre[] }>;
  examRates: BransIsiHucre[];
  /** deneme sırasıyla: dersin oturumuna girmedi mi */
  girmedi: boolean[];
}

/** Değerlendirme cümlesi parçaları (b = kalın) */
export type MesajParca = { t: string; b?: boolean };

export interface BransKarneData {
  /** öğrencinin girdiği denemeler (sırayla) */
  exams: DenemeExam[];
  subs: ExamSubject[];
  tracking: KazSubject[];
  ozet: BransDersOzet[];
  basardiklar: BasariSatiri[];
  adimlar: StudySuggestion[];
  oneriler: StudySuggestion[];
  plan: PlanGun[];
  isi: BransIsiDers[];
  /** sinifOrtAnahtari(ders, kazanım) → sınıf ortalaması (%); sınıf verisi yoksa boş */
  sinifOrt: Map<string, number>;
  mesaj: MesajParca[];
}

export const sinifOrtAnahtari = (subjectKey: string, rowKey: string) => `${subjectKey}|${rowKey}`;

/** Kazanımın son (en çok) n görünümündeki doğru oranı */
export function sonGorunumOrani(row: KazRow, exams: DenemeExam[], n = 3): { rate: number; total: number } | null {
  const aps = exams.map((e) => row.per[e.id]).filter((a): a is NonNullable<typeof a> => !!a);
  const son = aps.slice(-n);
  const d = son.reduce((a, x) => a + x.d, 0);
  const t = son.reduce((a, x) => a + x.total, 0);
  return t ? { rate: Math.round((d / t) * 100), total: t } : null;
}

/**
 * Haftalık plan: öneriler Pzt–Cmt'ye dağıtılır. Bir kazanımın haftalık sorusu 2 ya da 3 oturuma bölünür
 * (30 ve üstü soru 3 oturum); aynı gün aynı kazanım iki kez yazılmaz; her oturum o kazanımın henüz
 * kullanmadığı günlerden en hafif olana konur (eşitlikte kazanıma göre kayan sıra: tekrar haftaya yayılır).
 * Pazar haftanın yanlışlarının tekrarıdır. Oturumların toplamı önerilen haftalık soruya eşittir.
 */
export function haftalikPlan(oneriler: StudySuggestion[]): PlanGun[] {
  const gunler: PlanGun[] = GUNLER.map((g) => (g === 'Paz' ? { gun: g, oturumlar: [], tekrar: true } : { gun: g, oturumlar: [] }));
  const calisma = gunler.slice(0, 6);
  const yuk = calisma.map(() => 0);
  oneriler.forEach((s, si) => {
    const q = Math.max(0, Math.round(s.questions));
    if (!q) return;
    const n = Math.min(q, q >= 30 ? 3 : 2);
    const taban = Math.floor(q / n);
    const kullanilan = new Set<number>();
    for (let pi = 0; pi < n; pi++) {
      const soru = taban + (pi < q - taban * n ? 1 : 0);
      const hedef = (si * 2 + Math.round((pi * 6) / n)) % 6;
      let en = -1;
      for (let k = 0; k < 6; k++) {
        const gi = (hedef + k) % 6;
        if (kullanilan.has(gi)) continue;
        if (en < 0 || yuk[gi] < yuk[en]) en = gi;
      }
      kullanilan.add(en);
      yuk[en] += soru;
      calisma[en].oturumlar.push({ row: s.row, subject: s.subject, soru });
    }
  });
  return gunler;
}

// ----------------------------------------------------------------------------- Sınıf ortalaması (kazanım)
const sinifOnbellek = new WeakMap<DenemeResult[], Map<string, Map<string, number>>>();

/**
 * Sınıfın kazanım başarı ortalaması (doğru / soru; oturuma girmeyenler sayılmaz, 627).
 * sinifSonuclari: bir ya da birçok sınıfın sonuçları; yalnız classId'deki öğrenciler alınır. Sonuç önbellektedir
 * (toplu karnede her öğrenci için yeniden hesaplanmaz).
 */
export function sinifKazanimOrtalamasi(exams: DenemeExam[], sinifSonuclari: DenemeResult[] | null | undefined, subs: ExamSubject[], classId: string | null | undefined): Map<string, number> {
  if (!sinifSonuclari?.length || !classId) return new Map();
  let kova = sinifOnbellek.get(sinifSonuclari);
  if (!kova) {
    kova = new Map();
    sinifOnbellek.set(sinifSonuclari, kova);
  }
  const anahtar = `${classId}|${exams.map((e) => e.id).join(',')}|${subs.map((s) => s.key).join(',')}`;
  const hazir = kova.get(anahtar);
  if (hazir) return hazir;
  const byExam = new Map(exams.map((e) => [e.id, e] as const));
  const sayac = new Map<string, { d: number; t: number }>();
  for (const r of sinifSonuclari) {
    const ex = r.classId === classId ? byExam.get(r.examId) : undefined;
    if (!ex) continue;
    for (const sub of subs) {
      if (!ex.subjects.some((s) => s.key === sub.key) || !oturumaGirdi(r, sub)) continue;
      const ans = r.answers?.[sub.key] || '';
      (ex.questions[sub.key] || []).forEach((q, i) => {
        if (!q.answer) return;
        const code = (q.kazanimCode || '').trim() || undefined;
        const k = sinifOrtAnahtari(sub.key, kazKey(code, topicLabels(q).konu));
        const c = sayac.get(k) || { d: 0, t: 0 };
        c.t++;
        if (markOf(ans[i], q) === 'D') c.d++;
        sayac.set(k, c);
      });
    }
  }
  const out = new Map<string, number>();
  for (const [k, c] of sayac) if (c.t) out.set(k, Math.round((c.d / c.t) * 100));
  kova.set(anahtar, out);
  return out;
}

// ----------------------------------------------------------------------------- Değerlendirme cümlesi
const fmtNetKisa = (n: number) => (Math.round(n * 100) / 100).toLocaleString('tr-TR');
/** Bulunma eki: "Matematik'te", "Fen Bilimleri'nde", "Türkçe'de", "İngilizce'de" */
export function bulunmaEki(ad: string): string {
  const son = ad.trim().toLocaleLowerCase('tr');
  const unlu = [...son].reverse().find((c) => 'aeıioöuü'.includes(c)) || 'e';
  const ince = 'eiöü'.includes(unlu);
  const sert = /[çfhkpsşt]$/.test(son);
  // çok kelimeli ad iyelik ekiyle bitiyorsa (Bilimleri, Bilgisi, Tarihi) araya 'n' girer: "Fen Bilimleri'nde"
  const iyelik = /[ıiuü]$/.test(son) && /\s/.test(son);
  return `${ad}'${iyelik ? 'n' : ''}${sert ? 't' : 'd'}${ince ? 'e' : 'a'}`;
}

export function bransMesaji(ozet: BransDersOzet[], basardiklar: BasariSatiri[], adimlar: StudySuggestion[]): MesajParca[] {
  const p: MesajParca[] = [];
  const artan = ozet.filter((o) => o.degisim !== null && o.degisim >= 0.25).sort((a, b) => (b.degisim ?? 0) - (a.degisim ?? 0))[0];
  if (artan) p.push({ t: `${bulunmaEki(artan.subject.name)} son denemede ` }, { t: `${fmtNetKisa(artan.degisim!)} net`, b: true }, { t: ' arttı. ' });
  const iyi = basardiklar.slice(0, 2);
  if (iyi.length) {
    iyi.forEach((b, i) => {
      if (i) p.push({ t: ' ve ' });
      p.push({ t: b.row.short, b: true });
    });
    p.push({ t: ' güçlü. ' });
  }
  if (adimlar[0]) p.push({ t: `${bulunmaEki(adimlar[0].subject.name)} önce çalışılacak konu ` }, { t: adimlar[0].row.short, b: true }, { t: '.' });
  if (!p.length) p.push({ t: 'Seçilen denemelerde kazanım bilgisi olan soru yok.' });
  return p;
}

/**
 * Branş karnesinin bütün verisi (ekran ve PDF aynı). results: YALNIZ öğrencinin girdiği denemelerin sonuçları.
 * sinifSonuclari verilirse kazanım satırlarına sınıf ortalaması eklenir (öğrencinin kendi sınıfı).
 */
export function bransKarneData(inp: { exams: DenemeExam[]; results: DenemeResult[]; subs: ExamSubject[]; bank?: BankRow[] | null; sinifSonuclari?: DenemeResult[] | null }): BransKarneData | null {
  const rByExam = new Map<string, DenemeResult>();
  for (const r of inp.results) if (!rByExam.has(r.examId)) rByExam.set(r.examId, r);
  const exams = inp.exams.filter((e) => rByExam.has(e.id));
  if (!exams.length) return null;
  const subs = inp.subs.filter((s) => exams.some((e) => e.subjects.some((x) => x.key === s.key)));
  if (!subs.length) return null;
  // Aşama 763: banka yalnız kazanım metni için; branş karnesinde sorulmamış kazanım satırı yok (ekran ve PDF aynı)
  const tracking = kazanimTracking(exams, inp.results, subs, inp.bank).map((st) => ({ ...st, rows: st.rows.filter((r) => r.status !== 'sorulmadi') }));

  const ozet: BransDersOzet[] = subs.map((subject) => {
    const netler = exams.map((e) => {
      if (!e.subjects.some((x) => x.key === subject.key)) return null;
      const n = dersSonucu(rByExam.get(e.id)!, subject)?.net;
      return typeof n === 'number' && Number.isFinite(n) ? round2(n) : null;
    });
    const dolu = netler.filter((n): n is number => n !== null);
    const son = dolu.length ? dolu[dolu.length - 1] : null;
    return {
      subject,
      netler,
      son,
      degisim: dolu.length >= 2 ? round2(dolu[dolu.length - 1] - dolu[dolu.length - 2]) : null,
      ort: dolu.length ? round2(dolu.reduce((a, n) => a + n, 0) / dolu.length) : null,
      ilkSon: dolu.length >= 2 ? round2(dolu[dolu.length - 1] - dolu[0]) : null,
      denemeSayisi: dolu.length,
    };
  });

  const basardiklar: BasariSatiri[] = [];
  for (const st of tracking)
    for (const row of st.rows) {
      // Aşama 763: seçilen bütün denemelerdeki oran (Son 3 / Son 5 / Seçerek değişince liste de değişir)
      if (row.total >= 2 && row.rate >= BASARI_ESIK) basardiklar.push({ row, subject: st.subject, rate: row.rate });
    }
  basardiklar.sort((a, b) => b.rate - a.rate || b.row.questions - a.row.questions);
  const kisa = basardiklar.slice(0, BASARI_EN_COK);

  const oneriler = studySuggestions(tracking, PLAN_KAZANIM);
  const adimlar = oneriler.slice(0, ADIM_SAYISI);

  const isi: BransIsiDers[] = topicHeat(tracking, exams).map((h) => {
    const girmedi = exams.map((e) => e.subjects.some((x) => x.key === h.subject.key) && !oturumaGirdi(rByExam.get(e.id)!, h.subject));
    const hucre = (v: number | null, i: number): BransIsiHucre => (girmedi[i] ? 'girmedi' : v);
    return { subject: h.subject, girmedi, rows: h.rows.map((r) => ({ row: r.row, cells: r.cells.map(hucre) })), examRates: h.examRates.map(hucre) };
  });

  const classId = inp.results.find((r) => r.classId)?.classId ?? null;
  return {
    exams,
    subs,
    tracking,
    ozet,
    basardiklar: kisa,
    adimlar,
    oneriler,
    plan: haftalikPlan(oneriler),
    isi,
    sinifOrt: sinifKazanimOrtalamasi(exams, inp.sinifSonuclari, subs, classId),
    mesaj: bransMesaji(ozet, kisa, adimlar),
  };
}

// ----------------------------------------------------------------------------- Aşama 763: öğretmen görünümü
export interface AlanGrubu {
  /** öğrenme alanı (Türkçe 'Okuma', 'Yazma' …); null = alan yok (konu başlıkları zaten ayırt edici) */
  alan: string | null;
  rows: KazRow[];
  /** gruptaki bütün soruların doğru oranı */
  rate: number;
}
/** Kazanım satırlarını öğrenme alanına göre gruplar (sıra korunur; alan yoksa tek grup) */
export function alanGruplari(rows: KazRow[]): AlanGrubu[] {
  const out: AlanGrubu[] = [];
  const byAlan = new Map<string, AlanGrubu>();
  for (const r of rows) {
    const k = r.alan || '';
    let g = byAlan.get(k);
    if (!g) {
      g = { alan: r.alan || null, rows: [], rate: 0 };
      byAlan.set(k, g);
      out.push(g);
    }
    g.rows.push(r);
  }
  for (const g of out) {
    const t = g.rows.reduce((a, r) => a + r.total, 0);
    g.rate = t ? Math.round((g.rows.reduce((a, r) => a + r.d, 0) / t) * 100) : 0;
  }
  return out;
}
/** Öğretmen için ders özeti: seviye sayıları ve sınıf ortalamasının 10 puandan çok altında kalan kazanım sayısı */
export function dersOgretmenOzeti(rows: KazRow[], sinifOrt: Map<string, number>, subjectKey: string): { seviye: Record<ReturnType<typeof levelOf>, number>; sinifAlti: number } {
  const seviye = { iyi: 0, tekrar: 0, etut: 0, kritik: 0 } as Record<ReturnType<typeof levelOf>, number>;
  let sinifAlti = 0;
  for (const r of rows) {
    seviye[levelOf(r.rate)]++;
    const so = sinifOrt.get(sinifOrtAnahtari(subjectKey, r.key));
    if (so !== undefined && r.rate <= so - SINIF_ALTI_FARK) sinifAlti++;
  }
  return { seviye, sinifAlti };
}
/** Sınıf ortalamasının bu kadar puan ve daha çok altı "sınıfın altında" sayılır */
export const SINIF_ALTI_FARK = 10;
export const ozetSatiri = (o: ReturnType<typeof dersOgretmenOzeti>, sinifVar: boolean) =>
  `Başarılı ${o.seviye.iyi} · Tekrar ${o.seviye.tekrar} · Takviye ${o.seviye.etut} · Kritik ${o.seviye.kritik}${sinifVar ? ` · sınıf ortalamasının ${SINIF_ALTI_FARK}+ puan altında ${o.sinifAlti}` : ''}`;

/** Kazanımın soruları: "D2: 4, 11 · D5: 6" (öğrencinin kendi kitapçık numaraları, 658) */
export function soruNumaralari(row: KazRow, exams: DenemeExam[], son?: number): string {
  const hepsi = exams.map((e, i) => (row.per[e.id]?.questions.length ? `D${i + 1}: ${row.per[e.id].questions.join(', ')}` : null)).filter(Boolean);
  // Aşama 741: 3 adımda yalnız son girilen denemeler ("son 3 denemede" ile aynı pencere; PDF 1. sayfaya sığar)
  return (son ? hepsi.slice(-son) : hepsi).join(' · ');
}

// ============================================================================ PDF (ekranla aynı veri)
export const BRANS_ISI_EN_COK = 8; // ısı haritasında en çok son 8 deneme (HEAT_MAX_EXAMS ile aynı)
const levelTone = (rate: number): PdfTone => LEVEL_INFO[levelOf(rate)].tone;
/** Aşama 763: "%40 (son %20)" — seçilen denemelerin tamamı ve son sorulduğu deneme */
export const adimBasari = (r: KazRow) => (r.lastRate !== null && r.examCount >= 2 && r.lastRate !== r.rate ? `%${r.rate} (son %${r.lastRate})` : `%${r.rate}`);
const isaretli = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : ''}${fmtNet(Math.abs(v))}`;
/** Aşama 763: kutu alt yazısı kapsamla değişir: ortalama, deneme sayısı, ilk → son */
export const ozetAltYazi = (o: BransDersOzet) =>
  o.denemeSayisi < 2 ? 'tek deneme' : `${o.denemeSayisi} denemede ort. ${fmtNet(o.ort ?? 0)} net · ilkten sona ${isaretli(o.ilkSon ?? 0)}`;

/** Isı haritası PDF verisi (Aşama 141 'isiNokta' bloğu; girmediği deneme ayrı işaretlenir) */
export function bransIsiNoktaData(d: BransKarneData): IsiNoktaData | null {
  if (!d.isi.length) return null;
  const n = Math.min(d.exams.length, BRANS_ISI_EN_COK);
  const bas = d.exams.length - n;
  const kes = <T,>(a: T[]) => a.slice(bas);
  const sayi = (v: BransIsiHucre) => (typeof v === 'number' ? v : null);
  return {
    denemeler: kes(d.exams).map((e, i) => ({ no: bas + i + 1, tarih: dateTr(e.examDate).slice(0, 5) })),
    dersler: d.isi.map((h, i) => {
      const t = h.rows.reduce((a, r) => a + r.row.total, 0);
      const dd = h.rows.reduce((a, r) => a + r.row.d, 0);
      return {
        ad: kisaAd(h.subject),
        renk: dersRengi(h.subject.key, i),
        genelOran: t ? Math.round((dd / t) * 100) : 0,
        satirlar: h.rows.map((r) => ({ ad: r.row.short, hucre: kes(r.cells).map(sayi), genel: r.row.rate })),
        genel: kes(h.examRates).map(sayi),
        girmedi: kes(h.girmedi),
      };
    }),
  };
}

export function ogrenciBransKarneBlocks(d: BransKarneData, opts: { studentName: string; className: string; scopeLabel: string; bransSatiri: string | null }): PdfBlock[] {
  const sinifVar = d.sinifOrt.size > 0;
  const blocks: PdfBlock[] = [
    { kind: 'title', text: 'Branş Karnesi', sub: `${opts.studentName}${opts.className ? ` · ${opts.className}` : ''}` },
    {
      kind: 'kv',
      rows: [
        ['Kapsam', `${opts.scopeLabel} (${d.exams.length} deneme)`],
        ['Branş', opts.bransSatiri || 'Bütün branşlar'],
        ['Tarih aralığı', dateRange(d.exams)],
      ],
    },
    {
      kind: 'tiles',
      items: d.ozet.map((o) => ({
        label: o.subject.name,
        value: o.son === null ? '-' : `${fmtNet(o.son)} net`,
        sub: `${o.subject.count} soruda · ${ozetAltYazi(o)}`,
        tone: o.ilkSon === null || Math.abs(o.ilkSon) < 0.005 ? 'muted' : o.ilkSon > 0 ? 'success' : 'warning',
      })),
    },
    { kind: 'callout', title: 'Değerlendirme', tone: 'success', lines: [d.mesaj.map((p) => p.t).join('')] },
    { kind: 'heading', text: 'Başardıkların', sub: `Seçilen ${d.exams.length} denemede %${BASARI_ESIK} ve üstü doğru`, minFollow: 10 },
  ];
  if (d.basardiklar.length) {
    blocks.push({ kind: 'rates', items: d.basardiklar.map((b) => ({ label: b.row.short, sub: b.subject.name, rate: b.rate, tone: 'success' })) });
  } else {
    blocks.push({ kind: 'text', tone: 'muted', text: `Seçilen denemelerde henüz %${BASARI_ESIK} ve üstüne çıkan kazanım yok. Aşağıdaki adımlarla başlanabilir.` });
  }
  blocks.push({ kind: 'heading', text: `Önce bunlara çalış: ${d.adimlar.length || ''} adım`.replace(': adım', ''), sub: 'Deneme başına en çok puan kaybettiren kazanımlar (soru ağırlığı × eksik)', minFollow: 14 });
  if (d.adimlar.length) {
    blocks.push({
      kind: 'table',
      // Aşama 763: başarı seçilen denemelerin tamamından (kapsamla değişir), son deneme ayrıca yazılır
      head: ['Adım', 'Ders', 'Kazanım', 'Başarı', 'Sorular', 'Bu hafta', 'Ne yapmalı?'],
      rows: d.adimlar.map((s, i) => [i + 1, s.subject.short, s.row.label, adimBasari(s.row), soruNumaralari(s.row, d.exams, 3) || '-', `${s.questions} soru`, s.advice]),
      cellTones: d.adimlar.map((s) => [null, null, null, levelTone(s.row.rate), null, null, null]),
      align: ['center', 'left', 'left', 'center', 'left', 'center', 'left'],
      widths: [10, 12, 'auto', 15, 26, 15, 44],
      fontSize: 7.2,
    });
  } else {
    blocks.push({ kind: 'text', tone: 'success', text: 'Seçilen denemelerde puan kaybettiren eksik kazanım bulunmadı. Düzenli tekrar ve deneme çözümüyle devam.' });
  }
  if (d.oneriler.length) {
    blocks.push({ kind: 'heading', text: 'Bu Haftanın Planı', sub: 'Öncelik sırasından üretildi; her gün çözdüğün soruyu yaz. Pazar: haftanın yanlışlarını tekrar et', minFollow: 30 });
    blocks.push({
      kind: 'table',
      head: ['Gün', 'Çalışma', 'Soru', 'Çözdüğüm'],
      // Aşama 741: Pazar satırı başlık notunda (tablo 1. sayfaya sığar)
      rows: d.plan.filter((g) => !g.tekrar).map((g) => [
        g.gun,
        g.tekrar ? 'Haftanın yanlışlarını tekrar et' : g.oturumlar.map((o) => `${o.row.short} (${o.subject.short})`).join(' · ') || '-',
        g.tekrar ? '-' : String(g.oturumlar.reduce((a, o) => a + o.soru, 0) || '-'),
        '',
      ]),
      align: ['center', 'left', 'center', 'center'],
      widths: [12, 'auto', 14, 20],
      fontSize: 7.2,
    });
  }
  blocks.push({ kind: 'pagebreak' });
  blocks.push({
    kind: 'heading',
    text: 'Kazanım Takibi',
    sub: `Denemelerdeki doğru oranı (girmediği oturum sayılmaz)${sinifVar ? ' ve sınıf ortalaması' : ''}; soru numaraları öğrencinin kendi kitapçığına göre`,
  });
  for (const st of d.tracking) {
    const rows = st.rows.filter((r) => r.status !== 'sorulmadi');
    if (!rows.length) continue;
    blocks.push({ kind: 'heading', text: st.subject.name, sub: ozetSatiri(dersOgretmenOzeti(rows, d.sinifOrt, st.subject.key), sinifVar), minFollow: 20 });
    const head = ['#', 'Kazanım', 'Sorular', 'Başarı', ...(sinifVar ? ['Sınıf ort.'] : []), 'Gidiş', 'Durum'];
    const gruplar = alanGruplari(rows);
    let no = 0;
    // Aşama 763: öğrenme alanı varsa (Türkçe Okuma/Yazma …) her alan kendi başlığıyla; satırda kazanım metni
    for (const g of gruplar) {
      if (g.alan) blocks.push({ kind: 'text', text: `${g.alan} · ${g.rows.length} kazanım · başarı %${g.rate}` });
      blocks.push({
        kind: 'table',
        head,
        rows: g.rows.map((r) => {
          const so = d.sinifOrt.get(sinifOrtAnahtari(st.subject.key, r.key));
          return [
            ++no,
            (r.alan ? r.short : r.label) + (r.fewData ? ' (*)' : ''),
            soruNumaralari(r, d.exams) || '-',
            `%${r.rate}`,
            ...(sinifVar ? [so === undefined ? '-' : `%${so}`] : []),
            r.trend === 'up' ? 'Yükseliyor' : r.trend === 'down' ? 'Düşüyor' : r.trend === 'flat' ? 'Sabit' : '-',
            LEVEL_INFO[levelOf(r.rate)].label,
          ];
        }),
        cellTones: g.rows.map((r) => {
          const so = d.sinifOrt.get(sinifOrtAnahtari(st.subject.key, r.key));
          return [null, null, null, levelTone(r.rate), ...(sinifVar ? [so !== undefined && r.rate <= so - SINIF_ALTI_FARK ? ('warning' as const) : null] : []), r.trend === 'up' ? 'success' : r.trend === 'down' ? 'warning' : null, levelTone(r.rate)];
        }),
        align: ['center', 'left', 'left', 'center', ...(sinifVar ? (['center'] as const) : []), 'center', 'center'],
        widths: [7, 'auto', 30, 14, ...(sinifVar ? [15] : []), 18, 16],
        fontSize: 7,
      });
    }
  }
  blocks.push({ kind: 'text', tone: 'muted', text: '(*) 3\'ten az soru sorulan kazanımda sonuç kesin değildir. Başarılı %70+ · Tekrar %50-69 · Takviye %30-49 · Kritik %30 altı.' });
  const isi = bransIsiNoktaData(d);
  if (isi) {
    blocks.push({ kind: 'heading', text: 'Kazanım Isı Haritası', sub: 'Satır kazanım, sütun deneme; dairede doğru oranı (%). Kesikli boş daire: sorulmadı · G: oturuma girmedi (sıfır sayılmaz)' });
    blocks.push({ kind: 'text', tone: 'muted', text: `Sütunlar: ${d.exams.slice(-BRANS_ISI_EN_COK).map((e, i) => `${d.exams.length - Math.min(d.exams.length, BRANS_ISI_EN_COK) + i + 1}) ${e.name}`).join('  ')}` });
    blocks.push({ kind: 'isiNokta', data: isi });
  }
  return blocks;
}
