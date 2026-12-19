import React, { Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { lazyNamed } from '../../lib/lazyLoad'; // Aşama 370: yeni sürümde eksik parça → sayfa bir kez yenilenir
import { ArrowLeft, CheckCheck, Download, Eye, EyeOff, KeyRound, KeySquare, Trash2, Upload } from 'lucide-react';
import { downloadKarnePdf, type PdfBlock } from '../../lib/deneme/karnePdf';
import { Modal, Segmented, StatCard, cx } from '../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../ui/Durum'; // Aşama 305
import { geriAlGoster } from '../../lib/geriAl'; // Aşama 306
import { getExam, listResults, kaydetDeneme, setExamPublished, deleteExam, type DenemeExam, type DenemeResult } from '../../services/denemeService';
import { LGS_SCORING, OZET_SURUM, puanYontemiOf, puanYontemiSecenekleri, scoringForYontem, fmtNet, fmtScore, kitapcikEtiketi, normalizeQuestions, oturumKitapciklari, rankAndSummarize, recomputeFromAnswers, tamOturum, type ExamQuestions } from '../../lib/deneme/lgs';
import { dateTr } from '../../lib/deneme/karneModel';
import { AnahtarEditor } from './AnahtarEditor';
import { MaddeAnalizi } from './MaddeAnalizi';
import { BOOKLET_MIN, bookletConsistency, keyBProblems, kitapSiraKontrolu, siraRiskli } from '../../lib/deneme/bKitapcik';
import { planBRemap, type BChange, type BRemapPlan } from '../../lib/deneme/bYenidenDuzen';
import { kitapcikDegistir } from '../../lib/deneme/kitapcikDegistir'; // Aşama 466
import { anahtarOnayla, anahtarSupheleri, kitapcikOnayla, kitapcikSupheliler, onaysizAnahtar, onaysizKitapcik } from '../../lib/deneme/olcmeKontrol'; // Aşama 699 · 706

/** Aşama 336: eşleşmesi değişen kitapçıklar ("B", "B / C") */
const kitapListesi = (ch: BChange[]) => Array.from(new Set(ch.map((c) => c.kitapcik))).sort().join(' / ');
import { useHistoryState } from '../../lib/useHistoryState';
import { usePagedList, ShowMoreBar, useMediaQuery } from '../../lib/listPaging';
import { matchTurkishSearch } from '../../utils/turkishSearch';
import { useBildirimKanali } from '../../lib/bildirim'; // Aşama 353

// Aşama 91: A / B anahtarı penceresi yalnızca açılınca yüklenir (deneme ekranı hafif kalır)
const CevapAnahtariModal = lazyNamed<React.ComponentProps<typeof import('./CevapAnahtariModal').CevapAnahtariModal>>(() => import('./CevapAnahtariModal'), 'CevapAnahtariModal');
// Aşama 466: öğrencinin cevapları + kitapçık düzeltme (yalnız açılınca yüklenir)
const CevapPaneli = lazyNamed<React.ComponentProps<typeof import('./CevapPaneli').CevapPaneli>>(() => import('./CevapPaneli'), 'CevapPaneli');

// Aşama 59: "Denemelere dön" belirgin düğme (marka renginde çerçeveli; üzerine gelince dolu)
const BACK_BTN =
  'ui-btn ui-btn-lg border border-brand/40 bg-brand-soft text-brand-fg shadow-sm hover:bg-brand hover:text-white hover:border-brand focus-visible:ring-2 focus-visible:ring-brand/40';

// ============================================================================
// Deneme ayrıntısı (Aşama 47): sonuç listesi, soru analizi, öğrencilere açma, anahtar düzeltme.
// ============================================================================

export const DenemeSonuclar: React.FC<{
  examId: string;
  onBack: () => void;
  onUploadMore: (exam: DenemeExam) => void;
  onDeleted: () => void;
  /** Aşama 82: salt okunur (Rehberlik / Öğretmen / Zümre Başkanı) — düzenleme düğmeleri gizlenir */
  readOnly?: boolean;
  /** Aşama 102: öğretmen — yalnızca puan sıralaması (soru analizi ve A/B anahtarı gizli) */
  limited?: boolean;
}> = ({ examId, onBack, onUploadMore, onDeleted, readOnly = false, limited = false }) => {
  const [exam, setExam] = useState<DenemeExam | null>(null);
  const [results, setResults] = useState<DenemeResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const setNotice = useBildirimKanali(); // Aşama 353: ortak bildirim
  const [classFilter, setClassFilter] = useState('');
  const [rawView, setView] = useHistoryState<'list' | 'questions'>('deneme.results.view', 'list'); // Aşama 52: geri tuşu
  const view = limited ? 'list' : rawView;
  const [keyOpen, setKeyOpen] = useState(false);
  const [keyView, setKeyView] = useState(false); // Aşama 91: A / B anahtarı görüntüleme ve indirme
  const [remap, setRemap] = useState<{ plan: BRemapPlan; qs: ExamQuestions } | null>(null); // Aşama 92: B eşleşmesi onayı
  const [draftKey, setDraftKey] = useState<ExamQuestions>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<DenemeResult | null>(null);
  const [cevapId, setCevapId] = useState<string | null>(null); // Aşama 466: cevapları açık öğrenci
  const [busy, setBusy] = useState(false);
  // Aşama 306: "Geri al" sonradan bittiğinde ekran hâlâ bu denemede mi (kapandıysa null)
  const acikDeneme = useRef<string | null>(examId);
  acikDeneme.current = examId;
  useEffect(() => {
    acikDeneme.current = examId;
    return () => {
      acikDeneme.current = null;
    };
  }, [examId]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ex, rs] = await Promise.all([getExam(examId), listResults(examId)]);
      setExam(ex);
      setResults(rs);
    } catch (e: any) {
      setError(e?.message || 'Deneme yüklenemedi.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId]);

  const classes = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of results) m.set(r.classId || '-', r.className || 'Sınıfsız');
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1], 'tr', { numeric: true }));
  }, [results]);
  const shown = useMemo(
    () => results.filter((r) => !classFilter || (r.classId || '-') === classFilter).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)),
    [results, classFilter]
  );
  // Aşama 111: öğrenci adı / numarası ile arama ve 50'lik sayfa (telefonda ilk 15); PDF'ler yine tüm listeyi kullanır
  const phone = useMediaQuery('(max-width: 639px)');
  const [q, setQ] = useState('');
  const term = useDeferredValue(q.trim());
  const rows = useMemo(
    () => (term ? shown.filter((r) => matchTurkishSearch(r.studentName, term) || (r.optik?.number || '').includes(term)) : shown),
    [shown, term]
  );
  const pagedRows = usePagedList(rows, `${classFilter}|${term}`, 50, phone ? 15 : undefined);
  // Aşama 62: B kitapçığı uyum kontrolü (A ve B kitapçıklı öğrencilerin soru soru doğru oranları)
  const bCheck = useMemo(() => (exam && results.length ? bookletConsistency(exam, results) : null), [exam, results]);
  const [bOpen, setBOpen] = useState(false);
  // Aşama 658: B / C / D sırası girilmemiş ya da harflerden tahmin edilmiş dersler (yalnız öğretmen ekranında)
  const siraRisk = useMemo(() => (exam && results.length ? kitapSiraKontrolu(results, exam.subjects, exam.questions).filter(siraRiskli) : []), [exam, results]);
  // Aşama 699: cevap anahtarı şüphesi ve kitapçığı yanlış kodlamış olabilecek öğrenciler (yalnız düzenleyebilenler görür)
  // Aşama 706: "Kontrol ettim" denenler gösterilmez (anahtar / kitapçık değişirse yeniden çıkar)
  const anahtarSuphe = useMemo(
    () => (exam && results.length && !readOnly && !limited ? onaysizAnahtar(anahtarSupheleri(exam.subjects, exam.questions, results), exam.questions) : []),
    [exam, results, readOnly, limited]
  );
  const kitapSuphe = useMemo(
    () => (exam && results.length && !readOnly ? onaysizKitapcik(kitapcikSupheliler(results, exam.subjects, exam.questions, exam.scoring && exam.scoring.base ? exam.scoring : LGS_SCORING)) : []),
    [exam, results, readOnly]
  );

  if (loading) return <Yukleniyor satir={6} />;
  if (error || !exam)
    return (
      <div className="space-y-3">
        <button type="button" className={BACK_BTN} onClick={onBack} id="deneme-geri">
          <ArrowLeft /> Denemelere dön
        </button>
        <YuklemeHatasi mesaj={error || 'Deneme bulunamadı.'} onTekrar={error ? load : undefined} />
      </div>
    );

  const subs = exam.subjects;
  const sum = exam.summary;
  const clsSum = classFilter ? (sum.classes || {})[classFilter] : undefined;
  // Aşama 289
  const eksikSayi = results.filter((r) => !tamOturum(r)).length;
  const eskiOzet = eksikSayi > 0 && (sum.surum ?? 0) < OZET_SURUM;
  const enYuksek = (list: DenemeResult[]) => Math.max(0, ...list.filter(tamOturum).map((r) => r.score ?? 0));

  const togglePublish = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const updatedAt = await setExamPublished(exam.id, !exam.published);
      setExam({ ...exam, published: !exam.published, updatedAt }); // Aşama 703
      setNotice(!exam.published ? 'Sonuçlar öğrencilere açıldı: her öğrenci yalnızca kendi sonucunu ve karnesini görür.' : 'Sonuçlar öğrencilerden gizlendi.');
    } catch (e: any) {
      setNotice(e?.message || 'Değiştirilemedi.');
    } finally {
      setBusy(false);
    }
  };

  // Cevap anahtarı düzeltilince bütün sonuçlar kayıtlı cevaplardan yeniden hesaplanır.
  // Aşama 92: B numarası değiştiyse B kitapçıklı öğrencilerin cevapları yeni eşleşmeye göre yeniden düzenlenir (önce onay).
  const saveKey = async (override?: ExamQuestions) => {
    setNotice(null);
    try {
      const qs = normalizeQuestions(subs, override || draftKey);
      const missing = subs.filter((s) => (qs[s.key] || []).some((q) => !q.answer));
      if (missing.length) throw new Error(`Cevap anahtarı eksik: ${missing.map((s) => s.name).join(', ')}`);
      // Aşama 62: B kitapçığı eşleşmesi geçerli olmalı
      const bp = keyBProblems(subs, qs);
      if (bp.length) throw new Error(`Kitapçık eşleşmesinde sorun var: ${bp[0]}${bp.length > 1 ? ` (+${bp.length - 1} sorun daha)` : ''}`);
      const plan = planBRemap(subs, exam.questions, qs, results, exam.scoring && exam.scoring.base ? exam.scoring : LGS_SCORING);
      if (plan.changes.length && plan.nB) {
        setRemap({ plan, qs });
        return;
      }
      await commitKey(qs, plan);
    } catch (e: any) {
      setNotice(e?.message || 'Kaydedilemedi.');
    }
  };

  const commitKey = async (qs: ExamQuestions, plan: BRemapPlan) => {
    setBusy(true);
    setNotice(null);
    try {
      const next = plan.next;
      const summary = rankAndSummarize(next, subs, qs);
      const saved = await kaydetDeneme({ ...exam, questions: qs, summary }, next, { beklenen: exam.updatedAt }); // Aşama 703: tek işlem + çakışma kontrolü
      setExam(saved);
      setResults(next);
      setKeyOpen(false);
      setRemap(null);
      setNotice(
        plan.changes.length && plan.nB
          ? `Cevap anahtarı kaydedildi; ${plan.nB} ${kitapListesi(plan.changes)} kitapçıklı öğrencinin cevapları yeni eşleşmeye göre düzenlendi${plan.scoreChanged ? `, ${plan.scoreChanged} öğrencinin puanı değişti` : ', puanlar değişmedi'}.`
          : 'Cevap anahtarı kaydedildi ve bütün sonuçlar yeniden hesaplandı.'
      );
    } catch (e: any) {
      setNotice(e?.message || 'Kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  // ----------------------------------------------------------------------------- Aşama 50: sonuç listesi PDF
  // toplu: tüm öğrenciler tek liste (kurum sırası) · siniflar: her sınıf ayrı sayfada (sınıf sırası) · sinif: yalnızca seçili sınıf
  const resultsPdf = async (mode: 'toplu' | 'siniflar' | 'sinif') => {
    setBusy(true);
    setNotice(null);
    try {
      // Aşama 92: puan ve kurum sırası netlerden önce; satırlar bir beyaz bir açık turuncu
      const toplu = mode === 'toplu';
      const head = [toplu ? 'Kurum sırası' : 'Sınıf sırası', 'Öğrenci', 'Sınıf', 'Kit.', 'Puan', toplu ? 'Sınıf sırası' : 'Kurum sırası', ...subs.map((s) => `${s.short} D/Y/N`), 'Top. net'];
      const align = ['center', 'left', 'left', 'center', 'center', 'center', ...subs.map(() => 'center' as const), 'center'] as Array<'left' | 'center' | 'right'>;
      const rowOf = (r: DenemeResult, rank: number | undefined) => [
        rank ?? '-',
        r.studentName,
        r.className || '-',
        kitapcikEtiketi(r) || '-', // Aşama 466: oturumlarda farklıysa "Söz. A · Say. B"
        fmtScore(r.score),
        toplu ? (r.stats.rank ? `${r.stats.rank.cls}/${r.stats.rank.clsCount}` : '-') : r.stats.rank ? `${r.stats.rank.overall}/${r.stats.rank.overallCount}` : '-',
        ...subs.map((s) => {
          const x = r.stats.subjects?.[s.key];
          return x ? `${x.d}/${x.y}/${fmtNet(x.net)}` : '-';
        }),
        fmtNet(r.totalNet),
      ];
      const STRIPE: [number, number, number] = [255, 237, 213];
      const sorted = results.slice().sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || (b.totalNet ?? 0) - (a.totalNet ?? 0));
      const info = [exam.publisher, dateTr(exam.examDate), `${exam.grade}. sınıf ${exam.examType}`].filter(Boolean).join(' · ');
      const classBlock = (id: string, name: string, list: DenemeResult[]): PdfBlock[] => {
        const c = (sum.classes || {})[id];
        return [
          { kind: 'title', text: `${exam.name} — ${name}`, sub: info },
          {
            kind: 'kv',
            rows: [
              ['Öğrenci', String(list.length)],
              ['Ortalama puan', fmtScore(c?.avgScore)],
              ['Ortalama net', fmtNet(c?.avgTotalNet)],
              ['En yüksek puan', fmtScore(enYuksek(list))],
              ...subs.map((s) => [`${s.short} ort. net`, fmtNet(c?.avgNet?.[s.key])] as [string, string]),
            ],
          },
          { kind: 'table', head, rows: list.map((r) => rowOf(r, r.stats.rank?.cls)), align, fontSize: 7.4, stripe: STRIPE },
        ];
      };
      let blocks: PdfBlock[] = [];
      let file = `Sonuc-Listesi-${exam.name}`;
      if (mode === 'toplu') {
        blocks = [
          { kind: 'title', text: `${exam.name} — Sonuç listesi`, sub: info },
          {
            kind: 'kv',
            rows: [
              ['Öğrenci', String(results.length)],
              ['Ortalama puan', fmtScore(sum.avgScore)],
              ['Ortalama net', fmtNet(sum.avgTotalNet)],
              ['En yüksek puan', fmtScore(sum.maxScore)],
            ],
          },
          { kind: 'table', head, rows: sorted.map((r) => rowOf(r, r.stats.rank?.overall)), align, fontSize: 7.2, stripe: STRIPE },
        ];
      } else if (mode === 'siniflar') {
        classes.forEach(([id, name], i) => {
          const list = sorted.filter((r) => (r.classId || '-') === id);
          if (!list.length) return;
          if (i > 0 && blocks.length) blocks.push({ kind: 'pagebreak' });
          blocks.push(...classBlock(id, name, list));
        });
        file = `Sonuc-Listesi-Sinif-Sinif-${exam.name}`;
      } else {
        const name = classes.find(([id]) => id === classFilter)?.[1] || 'Sınıf';
        blocks = classBlock(classFilter, name, sorted.filter((r) => (r.classId || '-') === classFilter));
        file = `Sonuc-Listesi-${name}-${exam.name}`;
      }
      await downloadKarnePdf(blocks, `${exam.name} sonuç listesi`, file, 'landscape');
    } catch (e: any) {
      setNotice(e?.message || 'PDF hazırlanamadı.');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await deleteExam(exam.id);
      onDeleted();
    } catch (e: any) {
      setNotice(e?.message || 'Silinemedi.');
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  // Aşama 289: eski kuralla (eksik oturum 0 net sayılarak) kaydedilmiş özet ve sıralama, kayıtlı cevaplardan
  // yeni kuralla yeniden hesaplanır. Cevaplar ve anahtar değişmez; yalnız özet, sıra ve puan yenilenir.
  const yenidenHesapla = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const plan = planBRemap(subs, exam.questions, exam.questions, results, exam.scoring && exam.scoring.base ? exam.scoring : LGS_SCORING);
      const summary = rankAndSummarize(plan.next, subs, exam.questions);
      const saved = await kaydetDeneme({ ...exam, summary }, plan.next, { beklenen: exam.updatedAt }); // Aşama 703: tek işlem + çakışma kontrolü
      setExam(saved);
      setResults(plan.next);
      setNotice('Ortalamalar ve sıralama yeniden hesaplandı: girilmeyen oturumlar hesap dışı.');
    } catch (e: any) {
      setNotice(e?.message || 'Yeniden hesaplanamadı.');
    } finally {
      setBusy(false);
    }
  };

  // Aşama 700: 8. sınıf denemesinde puan katsayıları (yıl) değiştirilir; bütün puanlar ve sıralar yeniden hesaplanıp kaydedilir.
  // Netler değişmez. Eski yönteme dönmek aynı listeden yapılır.
  // Aşama 784: bütün sınıflarda; yöntem '2026' … yıl katsayıları, 'okulistik' ya da '0' (eski yöntem)
  const puanYontemi = async (yontem: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const wpc = exam.scoring && typeof exam.scoring.wrongPerCorrect === 'number' ? exam.scoring.wrongPerCorrect : 3;
      const sc = scoringForYontem(yontem, exam.grade, subs, wpc);
      const plan = planBRemap(subs, exam.questions, exam.questions, results, sc);
      const summary = rankAndSummarize(plan.next, subs, exam.questions);
      const saved = await kaydetDeneme({ ...exam, scoring: sc, summary }, plan.next, { beklenen: exam.updatedAt }); // Aşama 703: tek işlem + çakışma kontrolü
      setExam(saved);
      setResults(plan.next);
      setNotice(
        sc.yontem === 'okulistik'
          ? "Puanlar Okulistik'in puan formülüyle yeniden hesaplandı."
          : sc.yil
            ? `Puanlar ${sc.yil} LGS ders katsayılarıyla yeniden hesaplandı.`
            : 'Puanlar eski yöntemle (tek katsayı) yeniden hesaplandı.'
      );
    } catch (e: any) {
      setNotice(e?.message || 'Puanlar yeniden hesaplanamadı.');
    } finally {
      setBusy(false);
    }
  };

  // Aşama 466: öğrencinin kitapçığını düzelt (oturuma göre: sözel ve sayısal ayrı). Cevaplar yeni kitapçığa göre yeniden
  // sıralanır; özet ve bütün sıralama yeniden hesaplanıp kaydedilir (denemeden çıkarmadaki gibi). 10 sn içinde "Geri al":
  // deneme ve sonuçlar sunucudan TAZE okunur, öğrencinin oturum kitapçıkları eskisine döndürülür.
  // Aşama 706: öğretmen anahtarı kontrol edip doğru bulduysa uyarı bu denemede kapanır (puan ve sonuçlar değişmez)
  const anahtarKontrolEdildi = async () => {
    if (busy || !anahtarSuphe.length) return;
    setBusy(true);
    try {
      const saved = await kaydetDeneme({ ...exam, questions: anahtarOnayla(exam.questions, anahtarSuphe) }, [], { beklenen: exam.updatedAt });
      setExam(saved);
      setNotice(`Anahtar kontrol edildi olarak kaydedildi (${anahtarSuphe.length} soru); bu uyarı bu denemede bir daha çıkmaz.`);
    } catch (e: any) {
      setNotice(e?.message || 'Kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };
  const kitapcikKontrolEdildi = async () => {
    if (busy || !kitapSuphe.length) return;
    setBusy(true);
    try {
      const onayli = kitapcikOnayla(kitapSuphe);
      const saved = await kaydetDeneme(exam, onayli, { beklenen: exam.updatedAt });
      setExam(saved);
      setResults((cur) => cur.map((x) => onayli.find((o) => o.id === x.id) || x));
      setNotice('Kitapçık kodlamaları kontrol edildi olarak kaydedildi; bu uyarı bu denemede bir daha çıkmaz.');
    } catch (e: any) {
      setNotice(e?.message || 'Kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const kitapcikKaydet = async (r: DenemeResult, degisim: Record<string, string>) => {
    setBusy(true);
    try {
      const sc = exam.scoring && exam.scoring.base ? exam.scoring : LGS_SCORING;
      const eski = oturumKitapciklari(r, subs);
      const eskiYazi = kitapcikEtiketi(r, true) || 'A';
      const yeniR = kitapcikDegistir(r, degisim, subs, exam.questions, sc);
      const next = results.map((x) => (x.id === r.id ? yeniR : x));
      const summary = rankAndSummarize(next, subs, exam.questions);
      const saved = await kaydetDeneme({ ...exam, summary }, next, { beklenen: exam.updatedAt }); // Aşama 703: tek işlem + çakışma kontrolü
      setExam(saved);
      setResults(next);
      const yeniYazi = kitapcikEtiketi(yeniR, true);
      setNotice(`${r.studentName}: kitapçık ${eskiYazi} → ${yeniYazi}; puan ve sıralamalar yeniden hesaplandı.`);
      const id = exam.id;
      geriAlGoster(`${r.studentName} kitapçığı değişti (${yeniYazi})`, async () => {
        const [ex, rs] = await Promise.all([getExam(id), listResults(id)]);
        const sc2 = ex.scoring && ex.scoring.base ? ex.scoring : LGS_SCORING;
        const geri = rs.map((x) => {
          if (x.id !== r.id) return x;
          try {
            return kitapcikDegistir(x, eski, ex.subjects, ex.questions, sc2);
          } catch {
            return x; // arada zaten eskiye döndürülmüş
          }
        });
        const ozet = rankAndSummarize(geri, ex.subjects, ex.questions);
        const kayitli = await kaydetDeneme({ ...ex, summary: ozet }, geri, { beklenen: ex.updatedAt }); // Aşama 703: tek işlem + çakışma kontrolü
        if (acikDeneme.current !== id) return;
        setExam(kayitli);
        setResults(geri);
        setNotice(`${r.studentName}: kitapçık yeniden ${eskiYazi}.`);
      });
    } catch (e: any) {
      setNotice(e?.message || 'Kitapçık değiştirilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const doRemoveResult = async () => {
    if (!removeTarget) return;
    setBusy(true);
    try {
      const rest = results.filter((r) => r.id !== removeTarget.id);
      const summary = rankAndSummarize(rest, subs, exam.questions);
      // Aşama 703: sonucun silinmesi ve yeni özet aynı işlemde (tam liste: listede olmayan sonuç silinir)
      const saved = await kaydetDeneme({ ...exam, summary }, rest, { beklenen: exam.updatedAt, tamListe: true });
      setExam(saved);
      setResults(rest);
      setNotice(`${removeTarget.studentName} bu denemeden çıkarıldı; sıralamalar yeniden hesaplandı.`);
      // Aşama 306: çıkarılan sonuç 10 sn içinde geri eklenebilir. Arada başka değişiklik olmuş olabileceği için
      // deneme ve sonuçlar sunucudan TAZE okunur, öğrenci eklenir, sıralama ve özet bütün listeyle yeniden hesaplanır.
      const silinen: DenemeResult = { ...removeTarget };
      const id = exam.id;
      geriAlGoster(`${silinen.studentName} denemeden çıkarıldı`, async () => {
        const [ex, rs] = await Promise.all([getExam(id), listResults(id)]);
        const hepsi = rs.some((r) => r.studentId === silinen.studentId) ? rs : [...rs, silinen];
        const ozet = rankAndSummarize(hepsi, ex.subjects, ex.questions);
        const kayitli = await kaydetDeneme({ ...ex, summary: ozet }, hepsi, { beklenen: ex.updatedAt }); // Aşama 703: tek işlem + çakışma kontrolü
        if (acikDeneme.current !== id) return;
        setExam(kayitli);
        setResults(hepsi);
        setNotice(`${silinen.studentName} denemeye geri eklendi; sıralamalar yeniden hesaplandı.`);
      });
    } catch (e: any) {
      setNotice(e?.message || 'Çıkarılamadı.');
    } finally {
      setBusy(false);
      setRemoveTarget(null);
    }
  };

  return (
    <div className="space-y-4" id="deneme-detail">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={BACK_BTN} onClick={onBack} id="deneme-geri">
          <ArrowLeft /> Denemelere dön
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-fg break-words sm:truncate">{exam.name}</h2>
          <p className="text-xs text-muted">
            {[exam.publisher, dateTr(exam.examDate), `${exam.grade}. sınıf ${exam.examType}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <span className={cx('ui-chip', exam.published ? 'ui-chip-success' : 'ui-chip-neutral')}>{exam.published ? 'Öğrencilere açık' : 'Öğrencilere kapalı'}</span>
      </div>

      {readOnly && (
        <p className="text-xs font-semibold text-info-fg bg-info-soft rounded-xl px-3 py-2" id="deneme-readonly-note">
          {limited
            ? 'Bu denemede yalnızca puan sıralamasını görüntüleyebilirsiniz.'
            : 'Bu denemeyi yalnızca görüntüleyebilirsiniz; optik yükleme, cevap anahtarı ve silme işlemlerini Ölçme Değerlendirme ve yöneticiler yapar.'}
        </p>
      )}
      {readOnly && !limited && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setKeyView(true)} id="anahtar-goster">
            <KeySquare /> A / B anahtarı
          </button>
        </div>
      )}
      {!readOnly && (
      <div className="flex flex-wrap gap-2 max-sm:[&_.ui-btn]:min-h-11" /* Aşama 699: telefonda 44 px dokunma alanı */>
        <button type="button" className={cx('ui-btn ui-btn-sm', exam.published ? 'ui-btn-secondary' : 'ui-btn-success')} disabled={busy} onClick={() => void togglePublish()}>
          {exam.published ? <EyeOff /> : <Eye />} {exam.published ? 'Öğrencilerden gizle' : 'Öğrencilere aç'}
        </button>
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={() => onUploadMore(exam)}>
          <Upload /> Optik yükle (ek / düzeltme)
        </button>
        <button
          type="button"
          className="ui-btn ui-btn-secondary ui-btn-sm"
          disabled={busy}
          onClick={() => {
            setDraftKey(exam.questions);
            setKeyOpen(true);
          }}
        >
          <KeyRound /> Cevap anahtarı ve kazanımlar
        </button>
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setKeyView(true)} id="anahtar-goster">
          <KeySquare /> A / B anahtarı
        </button>
        {/* Aşama 784: puan yöntemi bütün sınıflarda (yıl katsayıları / Okulistik / eski) */}
        <label className="inline-flex items-center gap-1.5 text-xs text-muted" title="Her dersin 1 netinin kaç puan ettiği (MEB yayımlamaz; o yılın sonuçlarından hesaplanmış değerler) ya da Okulistik'in puan formülü">
          Puan:
          <select
            id="deneme-puan-yili"
            className="ui-input h-8 max-sm:h-11 w-auto text-xs cursor-pointer"
            value={puanYontemiOf(exam.scoring)}
            disabled={busy}
            onChange={(e) => void puanYontemi(e.target.value)}
          >
            {puanYontemiSecenekleri(puanYontemiOf(exam.scoring)).map((o) => (
              <option key={o.v} value={o.v}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="ui-btn ui-btn-danger-soft ui-btn-sm" disabled={busy} onClick={() => setConfirmDelete(true)}>
          <Trash2 /> Denemeyi sil
        </button>
      </div>
      )}

      {/* Aşama 289: eski kuralla hesaplanmış deneme (oturuma girmeyen öğrenci 0 net sayılmış) */}
      {!readOnly && eskiOzet && (
        <div role="status" id="deneme-yeniden-hesapla" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning-fg">
          <p className="font-semibold">
            {eksikSayi} öğrenci bir oturuma girmemiş; bu denemenin ortalamaları ve sıralaması onları 0 net sayarak hesaplanmış.
          </p>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm w-36 justify-center" disabled={busy} onClick={() => void yenidenHesapla()}>
            Yeniden hesapla
          </button>
        </div>
      )}

      {!readOnly && bCheck && bCheck.issues.length > 0 && (
        <div role="alert" id="b-kitapcik-uyum" className="rounded-xl border border-warning/40 bg-warning-soft px-3 py-2.5 text-xs text-warning-fg space-y-1.5">
          <p className="font-bold">
            B kitapçığı uyum kontrolü: {bCheck.issues.length} soruda A ve B kitapçıklı öğrencilerin doğru oranları çok farklı. B eşleşmesi yanlış girilmiş olabilir.
          </p>
          {bCheck.wholeSubjects.length > 0 && (
            <p className="font-semibold">
              {bCheck.wholeSubjects.join(', ')}: sorunların çoğu bu derste; B sırası bütünüyle yanlış seçilmiş olabilir ("A'nın tersi" / "A ile aynı sıra" / soru soru).
            </p>
          )}
          <p className="text-fg-2">
            A kitapçığı {bCheck.nA}, B kitapçığı {bCheck.nB} öğrenci. Doğru eşleşmede bir sorunun zorluğu iki kitapçıkta da benzer çıkar; yanlış eşleşmede B'deki doğru oranı rastgele seviyesine düşer.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setBOpen((v) => !v)} aria-expanded={bOpen}>
              {bOpen ? 'Soruları gizle' : 'Soruları göster'}
            </button>
            <button
              type="button"
              className="ui-btn ui-btn-warning ui-btn-sm"
              disabled={busy}
              onClick={() => {
                setDraftKey(exam.questions);
                setKeyOpen(true);
              }}
            >
              <KeyRound /> Cevap anahtarını düzelt
            </button>
          </div>
          {bOpen && (
            <ul className="rounded-lg bg-surface border border-line divide-y divide-line text-fg-2">
              {bCheck.issues.slice(0, 40).map((it) => (
                <li key={`${it.subject.key}-${it.no}`} className="px-2.5 py-1.5 flex flex-wrap gap-x-2">
                  <b className="text-fg">
                    {it.subject.short} {it.no}. soru (B'de {it.bNo}.)
                  </b>
                  <span>
                    A kitapçığında doğru %{it.rateA} · B kitapçığında %{it.rateB}
                  </span>
                  {it.swap && (
                    <span className="flex flex-wrap items-center gap-2 font-semibold text-info-fg">
                      {it.subject.short} {it.swap.no}. soruyla yer değiştirmiş olabilir (B'de {it.bNo} ↔ {it.swap.bNo}; ikisinin de cevabı aynı)
                      {!readOnly && (
                        <button
                          type="button"
                          className="ui-btn ui-btn-secondary ui-btn-sm w-28 justify-center"
                          disabled={busy}
                          onClick={() => {
                            // Aşama 94: iki sorunun B numaraları yer değiştirir; onaydan sonra sonuçlar yeniden düzenlenir
                            const sw = it.swap!;
                            const list = (exam.questions[it.subject.key] || []).map((q) =>
                              q.no === it.no ? { ...q, bNo: sw.bNo } : q.no === sw.no ? { ...q, bNo: it.bNo } : q
                            );
                            void saveKey({ ...exam.questions, [it.subject.key]: list });
                          }}
                        >
                          Yer değiştir
                        </button>
                      )}
                    </span>
                  )}
                  {it.suggest && (
                    <span className="font-semibold text-info-fg">
                      Muhtemel B numarası: {it.suggest.bNo} (doğru cevap B'nin {it.suggest.bNo}. sorusunda %{it.suggest.rate} oranında işaretlenmiş)
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!readOnly && siraRisk.length > 0 && (
        <div role="alert" id="deneme-kitapcik-sirasi-uyari" className="rounded-xl border border-danger/40 bg-danger-soft px-3 py-2.5 text-xs text-danger-fg space-y-1.5">
          <p className="font-bold">Kitapçık sırası kesin değil: karneler alınmadan önce düzeltin.</p>
          <ul className="space-y-0.5">
            {siraRisk.map((r) => (
              <li key={`${r.subject.key}-${r.kitapcik}`}>
                <b>{r.subject.name}</b> · {r.kitapcik} kitapçığı ({r.ogrenci} öğrenci):{' '}
                {r.durum === 'girilmedi' ? 'sıra girilmedi, A sırasıyla okunuyor; kitapçık farklıysa net ve kazanımlar yanlış.' : 'sıra cevap harflerinden tahmin edildi; net doğru, kazanım analizi kesin değil.'}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="ui-btn ui-btn-secondary ui-btn-sm"
            disabled={busy}
            onClick={() => {
              setDraftKey(exam.questions);
              setKeyOpen(true);
            }}
          >
            <KeyRound /> Kitapçık sırasını gir
          </button>
        </div>
      )}
      {anahtarSuphe.length > 0 && (
        <div role="status" id="deneme-anahtar-suphesi" className="rounded-xl border border-warning/40 bg-warning-soft px-3 py-2.5 text-xs text-warning-fg space-y-1.5">
          <p className="font-bold">Kontrol önerisi: {anahtarSuphe.length} soruda öğrenci cevapları anahtarla beklenenden farklı dağılıyor.</p>
          <p>Anahtar doğruysa “Kontrol ettim, anahtar doğru” deyin; uyarı bu denemede bir daha çıkmaz. Puanlar değişmez.</p>
          <ul className="space-y-0.5">
            {anahtarSuphe.slice(0, 12).map((a) => (
              <li key={`${a.subject.key}-${a.no}`}>
                <b>{a.subject.name} {a.no}. soru</b> (A kitapçığı, anahtar {a.answer}): {a.neden}.
              </li>
            ))}
            {anahtarSuphe.length > 12 && <li>… ve {anahtarSuphe.length - 12} soru daha (Soru ve çeldirici analizinde “Yalnızca uyarılı sorular”).</li>}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="ui-btn ui-btn-secondary ui-btn-sm min-h-11 sm:min-h-0"
              disabled={busy}
              onClick={() => {
                setDraftKey(exam.questions);
                setKeyOpen(true);
              }}
            >
              <KeyRound /> Cevap anahtarını aç
            </button>
            <button type="button" id="deneme-anahtar-onay" className="ui-btn ui-btn-secondary ui-btn-sm min-h-11 sm:min-h-0" disabled={busy} onClick={() => void anahtarKontrolEdildi()}>
              <CheckCheck /> Kontrol ettim, anahtar doğru
            </button>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm min-h-11 sm:min-h-0" onClick={() => setView('questions')}>
              Soru analizine git
            </button>
          </div>
        </div>
      )}
      {kitapSuphe.length > 0 && (
        <div role="status" id="deneme-kitapcik-suphesi" className="rounded-xl border border-warning/40 bg-warning-soft px-3 py-2.5 text-xs text-warning-fg space-y-1.5">
          <p className="font-bold">Kitapçık türünü yanlış kodlamış olabilecek {new Set(kitapSuphe.map((k) => k.result.id)).size} öğrenci var.</p>
          <p>Bu öğrenciler öbür kitapçığın anahtarıyla belirgin şekilde daha çok doğru yapıyor. Öğrencinin adına dokunup cevaplarını inceleyin; gerekirse kitapçığını oradan değiştirin.</p>
          <ul className="space-y-1">
            {kitapSuphe.slice(0, 20).map((k) => (
              <li key={`${k.result.id}-${k.oturum}`}>
                <button type="button" className="ui-link font-semibold text-left min-h-11 sm:min-h-0" onClick={() => setCevapId(k.result.id)}>
                  {k.result.studentName}
                </button>{' '}
                · {k.ad}: {k.mevcut} kitapçığıyla {k.dMevcut} doğru, {k.oneri} kitapçığıyla {k.dOneri} doğru
              </li>
            ))}
            {kitapSuphe.length > 20 && <li>… ve {kitapSuphe.length - 20} kayıt daha.</li>}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" id="deneme-kitapcik-onay" className="ui-btn ui-btn-secondary ui-btn-sm min-h-11 sm:min-h-0" disabled={busy} onClick={() => void kitapcikKontrolEdildi()}>
              <CheckCheck /> Kontrol ettim, kodlama doğru
            </button>
          </div>
        </div>
      )}
      {!limited && bCheck && !bCheck.enough && bCheck.nB > 0 && (
        <p className="text-xs text-muted">
          B kitapçığı uyum kontrolü için kitapçık başına en az {BOOKLET_MIN} öğrenci gerekir (A: {bCheck.nA}, B: {bCheck.nB}); B sırası otomatik denetlenemiyor. Cevap anahtarı ekranında ders satırının “Sorular” bölümüne B kitapçığının cevaplarını yazarak sırayı kontrol edin.
        </p>
      )}

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatCard label="Öğrenci" value={classFilter ? clsSum?.count ?? 0 : sum.count ?? results.length} />
        <StatCard label="Ortalama puan" value={fmtScore(classFilter ? clsSum?.avgScore : sum.avgScore)} />
        <StatCard label="Ortalama toplam net" value={fmtNet(classFilter ? clsSum?.avgTotalNet : sum.avgTotalNet)} />
        <StatCard label="En yüksek puan" value={fmtScore(classFilter ? enYuksek(shown) : sum.maxScore)} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!limited && (
          <Segmented
            size="sm"
            className="max-sm:[&_button]:min-h-11"
            value={view}
            onChange={setView}
            items={[
              { value: 'list', label: 'Sonuç listesi' },
              { value: 'questions', label: 'Soru ve çeldirici analizi' },
            ]}
          />
        )}
        {results.length > 0 && (
          <select className="ui-input w-auto py-1 text-xs" value={classFilter} onChange={(e) => setClassFilter(e.target.value)} aria-label="Sınıf">
            <option value="">Tüm sınıflar</option>
            {classes.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        {view === 'list' && results.length > 0 && (
          <input
            type="search"
            id="deneme-sonuc-ara"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Öğrenci adı veya no ara…"
            aria-label="Öğrenci ara"
            className="ui-input h-8 w-full sm:w-48 py-1 text-xs"
          />
        )}
        {view === 'list' && results.length > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-1.5" id="deneme-sonuc-pdf">
            <span className="text-xs text-muted">PDF:</span>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={() => void resultsPdf('toplu')} title="Bütün öğrenciler tek listede, kurum sırasıyla">
              <Download /> Toplu liste
            </button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy || classes.length < 1} onClick={() => void resultsPdf('siniflar')} title="Her sınıf ayrı sayfada, sınıf sırasıyla">
              <Download /> Sınıf sınıf
            </button>
            {classFilter && (
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" disabled={busy} onClick={() => void resultsPdf('sinif')}>
                <Download /> {classes.find(([id]) => id === classFilter)?.[1] || 'Bu sınıf'}
              </button>
            )}
          </div>
        )}
      </div>

      {view === 'list' ? (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-fg-2">
              <thead className="bg-surface-2/60 uppercase tracking-wider text-muted border-b border-line">
                <tr>
                  <th className="px-3 py-2.5 font-semibold text-center w-12">Sıra</th>
                  <th className="px-3 py-2.5 font-semibold">Öğrenci</th>
                  <th className="px-2 py-2.5 font-semibold">Sınıf</th>
                  <th className="px-2 py-2.5 font-semibold text-center">Kit.</th>
                  {/* Aşama 613: Puan sıralamanın ölçüsü, öğrencinin hemen yanında (Excel çıktısıyla aynı sıra) */}
                  <th className="px-2 py-2.5 font-semibold text-center">Puan</th>
                  {subs.map((s) => (
                    <th key={s.key} className="px-2 py-2.5 font-semibold text-center" title={s.name}>
                      {s.short}
                      <span className="block normal-case tracking-normal font-normal text-2xs">D/Y/N</span>
                    </th>
                  ))}
                  <th className="px-2 py-2.5 font-semibold text-center">Net</th>
                  <th className="px-3 py-2.5 font-semibold text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={subs.length + 7} className="px-4 py-8 text-center text-subtle">{term ? 'Aramanıza uygun öğrenci yok.' : 'Sonuç yok.'}</td>
                  </tr>
                ) : (
                  pagedRows.visible.map((r) => (
                    <tr key={r.id} className="hover:bg-surface-2/30 transition-colors">
                      <td className="px-3 py-1.5 text-center tabular-nums font-semibold">{(classFilter ? r.stats.rank?.cls : r.stats.rank?.overall) || '—'}</td>
                      <td className="px-3 py-1.5">
                        {limited ? (
                          <p className="font-semibold text-fg">{r.studentName}</p>
                        ) : (
                          // Aşama 466: ada tıklayınca öğrencinin cevapları (kitapçık düzeltme burada)
                          <button type="button" className="ui-link font-semibold text-fg text-left" title="Cevaplarını doğru cevaplarla karşılaştır" onClick={() => setCevapId(r.id)}>
                            {r.studentName}
                          </button>
                        )}
                        {(r.stats.missing?.length || r.stats.bookletGuessed) && (
                          <p className="text-2xs text-warning-fg">
                            {r.stats.missing?.length ? `${r.stats.missing.map((m) => (m === 'sozel' ? 'Sözel' : 'Sayısal')).join(', ')} oturumuna girmedi · sıralama dışı` : ''}
                            {r.stats.bookletGuessed ? `${r.stats.missing?.length ? ' · ' : ''}Kitapçık tahmin edildi` : ''}
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-1.5">{r.className || '—'}</td>
                      <td className="px-2 py-1.5 text-center whitespace-nowrap" title={kitapcikEtiketi(r, true) || undefined}>{kitapcikEtiketi(r) || '—'}</td>
                      <td className="px-2 py-1.5 text-center tabular-nums font-bold text-fg">{fmtScore(r.score)}</td>
                      {subs.map((s) => {
                        const x = r.stats.subjects?.[s.key];
                        return (
                          <td key={s.key} className="px-2 py-1.5 text-center tabular-nums whitespace-nowrap">
                            {x ? (
                              <>
                                <span className="text-success-fg">{x.d}</span>/<span className="text-danger-fg">{x.y}</span>/<b className="text-fg">{fmtNet(x.net)}</b>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                        );
                      })}
                      <td className="px-2 py-1.5 text-center tabular-nums font-semibold text-fg">{fmtNet(r.totalNet)}</td>
                      <td className="px-3 py-1.5 text-right">
                        {!readOnly && (
                          <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon hover:text-danger-fg max-sm:min-h-11 max-sm:min-w-11" title="Bu öğrenciyi denemeden çıkar" aria-label="Bu öğrenciyi denemeden çıkar" onClick={() => setRemoveTarget(r)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <ShowMoreBar
            id="deneme-sonuc-more"
            remaining={pagedRows.remaining}
            total={pagedRows.total}
            shown={pagedRows.visible.length}
            onMore={pagedRows.showMore}
            onAll={pagedRows.showAll}
          />
        </div>
      ) : (
        // Aşama 54: soru (madde) analizi + çeldirici analizi; sınıf seçilince kurumla karşılaştırma
        <MaddeAnalizi exam={exam} results={results} classId={classFilter} className={classes.find(([id]) => id === classFilter)?.[1] || 'Sınıf'} />
      )}

      <Modal
        open={keyOpen}
        onClose={() => !busy && setKeyOpen(false)}
        title="Cevap anahtarı ve kazanımlar"
        description="Yayınevi düzeltme yaptıysa anahtarı değiştirin; bütün sonuçlar yeniden hesaplanır."
        icon={KeyRound}
        size="xl"
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={() => setKeyOpen(false)}>
              Vazgeç
            </button>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" disabled={busy} onClick={() => void saveKey()} id="anahtar-kaydet">
              {busy ? 'Kaydediliyor…' : 'Kaydet ve yeniden hesapla'}
            </button>
          </>
        }
      >
        {/* Aşama 785: denemenin sınıfı verilir (yoksa banka 8. sınıfa süzülüyor, ara sınıflarda kazanım eşleşmiyordu) */}
        <AnahtarEditor subjects={subs} grade={exam.grade} questions={draftKey} examDate={exam.examDate} onChange={(q) => setDraftKey(normalizeQuestions(subs, q))} />
      </Modal>

      {keyView && (
        <Suspense fallback={null}>
          <CevapAnahtariModal exam={exam} open={keyView} onClose={() => setKeyView(false)} />
        </Suspense>
      )}

      {/* Aşama 466: öğrencinin cevapları + kitapçık düzeltme (sonuç listesi her değişince panel güncel kaydı gösterir) */}
      {cevapId && (
        <Suspense fallback={null}>
          <CevapPaneli
            open
            onClose={() => setCevapId(null)}
            result={results.find((x) => x.id === cevapId) || null}
            subjects={subs}
            questions={exam.questions}
            scoring={exam.scoring && exam.scoring.base ? exam.scoring : LGS_SCORING}
            readOnly={readOnly}
            busy={busy}
            onKitapcik={(r, degisim) => void kitapcikKaydet(r, degisim)}
          />
        </Suspense>
      )}

      {/* Aşama 92: B eşleşmesi değişince onay */}
      <Modal
        open={!!remap}
        onClose={() => !busy && setRemap(null)}
        size="sm"
        id="b-remap-modal"
        icon={KeyRound}
        tone={remap && remap.plan.scoreChanged ? 'warning' : 'brand'}
        title="B kitapçığı eşleşmesi değişti"
        description="Kayıtlı cevaplar yeni eşleşmeye göre düzenlenecek."
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm w-28 justify-center" disabled={busy} onClick={() => setRemap(null)}>
              Vazgeç
            </button>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm w-28 justify-center" disabled={busy} onClick={() => remap && void commitKey(remap.qs, remap.plan)} id="b-remap-kaydet">
              {busy ? 'Kaydediliyor' : 'Kaydet'}
            </button>
          </>
        }
      >
        {remap && (
          <div className="space-y-2 text-xs text-fg-2">
            <ul className="rounded-lg border border-line divide-y divide-line">
              {remap.plan.changes.map((c) => (
                <li key={`${c.kitapcik}-${c.subject.key}`} className="flex justify-between gap-2 px-2.5 py-1.5">
                  <span className="font-semibold text-fg">{c.subject.name}</span>
                  <span className="tabular-nums">{c.questions} sorunun {c.kitapcik} numarası</span>
                </li>
              ))}
            </ul>
            <p>
              <b className="text-fg">{remap.plan.nB}</b> {kitapListesi(remap.plan.changes)} kitapçıklı öğrencinin cevapları yeni sıraya göre düzenlenecek; soru, kazanım ve B uyum analizleri buna göre yeniden hesaplanır.
            </p>
            <p className={cx('rounded-lg px-2.5 py-1.5 font-semibold', remap.plan.scoreChanged ? 'bg-warning-soft text-warning-fg' : 'bg-success-soft text-success-fg')} id="b-remap-puan">
              {remap.plan.scoreChanged
                ? `Puanı değişecek öğrenci: ${remap.plan.scoreChanged}. Yeni numaraların B harfleri A'daki cevaplarla uyuşmuyor olabilir; numaraları kontrol edin.`
                : 'Puanı değişecek öğrenci: 0. Netler ve puanlar aynı kalır.'}
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={confirmDelete}
        onClose={() => !busy && setConfirmDelete(false)}
        title="Deneme silinsin mi?"
        description={`"${exam.name}" ve ${results.length} öğrencinin sonucu kalıcı olarak silinir.`}
        icon={Trash2}
        tone="danger"
        size="sm"
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={() => setConfirmDelete(false)}>
              Vazgeç
            </button>
            <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" disabled={busy} onClick={() => void doDelete()}>
              Sil
            </button>
          </>
        }
      >
        <p className="text-sm text-fg-2">Bu işlem geri alınamaz. Öğrencilerin karnelerinden de bu deneme kalkar.</p>
      </Modal>

      <Modal
        open={!!removeTarget}
        onClose={() => !busy && setRemoveTarget(null)}
        title="Öğrenci denemeden çıkarılsın mı?"
        description={removeTarget ? `${removeTarget.studentName} bu denemenin sonuçlarından çıkarılır.` : ''}
        icon={Trash2}
        tone="danger"
        size="sm"
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={() => setRemoveTarget(null)}>
              Vazgeç
            </button>
            <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" disabled={busy} onClick={() => void doRemoveResult()}>
              Çıkar
            </button>
          </>
        }
      >
        <p className="text-sm text-fg-2">Yanlış öğrenciyle eşleşmiş bir satırı düzeltmek için kullanın; ardından "Optik yükle" ile doğru öğrenciye yeniden yükleyebilirsiniz.</p>
      </Modal>
    </div>
  );
};
