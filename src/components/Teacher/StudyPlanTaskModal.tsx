import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Plus, Search, X, CalendarRange } from 'lucide-react';
import { Modal, cx } from '../ui/kit';
import { FieldLabel, inputCls } from './FormParts';
import { PLAN_DAYS, dateOfDay, listBookTasks, planDayName, shortDayLabel, type PlanItemDraft, type StudentBook } from '../../services/studyPlanService';
import { araliklarYazi, kesisim, kitapAdiAnahtar, kitapKapsami, sayfalariOku, type KitapGorevi } from '../../lib/kitapSayfa'; // Aşama 701
import { bittiKutla } from '../../lib/kitapBitti';
import { HER_DERS, herDersMi, normalizeSubject } from '../../lib/subjects';

// ============================================================================
// Haftalık plan: görev penceresi (Aşama 19)
// Gün → ders → kitap (açılır pencere; kayıtlı değilse en üstteki kutuya elle yazılır) → açıklama
// ============================================================================

const trLower = (s: string) => s.toLocaleLowerCase('tr-TR').trim();
// Aşama 38: ders adları büyük/küçük harf ve eski adlar ("Fen Bilgisi") farkı gözetmeden karşılaştırılır
const sameSubject = (a?: string | null, b?: string | null) => trLower(normalizeSubject(a || '')) === trLower(normalizeSubject(b || ''));
/**
 * Aşama 38: kitabın seçili derste listelenip listelenmeyeceği.
 *  - Öğretmen: YALNIZCA seçili dersin kitapları.
 *  - Yönetici (genel yönetici / kurum yöneticisi): seçili dersin kitapları + dersi belirtilmemiş kitaplar
 *    (diğer derslerin kitapları ayrı başlık altında ayrıca listelenir).
 *  - Aşama 670: "Her ders" olarak eklenen (dersi boş) kitaplar HER derste, herkese listelenir; eskiden yalnız yöneticiye
 *    açıktı ve kimse showAll vermediği için Kitaplar'a eklenen "Her ders" kitabı görevde hiç seçilemiyordu.
 */
const bookFitsSubject = (b: StudentBook, subject: string) => !b.subject || sameSubject(b.subject, subject);

// ----------------------------------------------------------------------------- Kitap seçici
export const BookPicker: React.FC<{
  value: string;
  onChange: (title: string) => void;
  books: StudentBook[];
  subject: string;
  ownerLabel?: string; // Aşama 23: "Bu öğrenci" / "Seçilen öğrenciler"
  /** Aşama 38: yönetici bütün kitapları görür (seçili dersinkiler önce) */
  showAll?: boolean;
}> = ({ value, onChange, books, subject, ownerLabel = 'Bu öğrenci', showAll = false }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const q = trLower(query);
  const typed = query.trim();
  // Aşama 21 / 38: öğretmende YALNIZCA seçilen dersin kitapları; yöneticide ayrıca dersi belirtilmemiş ve
  // diğer derslerin kitapları (ayrı başlıklar altında)
  const { mine, general, others } = useMemo(() => {
    const match = (b: StudentBook) => !q || trLower(b.title).includes(q);
    return {
      mine: books.filter((b) => !!b.subject && sameSubject(b.subject, subject) && match(b)),
      general: books.filter((b) => !b.subject && match(b)), // Aşama 670: "Her ders" kitapları her derste
      others: showAll ? books.filter((b) => !!b.subject && !sameSubject(b.subject, subject) && match(b)) : [],
    };
  }, [books, subject, q, showAll]);
  const subjectBookCount = books.filter((b) => bookFitsSubject(b, subject)).length;
  const exact = books.some((b) => bookFitsSubject(b, subject) && trLower(b.title) === q);

  const pick = (title: string) => {
    onChange(title);
    setQuery('');
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        id="plan-book-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cx(inputCls, 'flex items-center justify-between gap-2 text-left cursor-pointer')}
      >
        <span className={cx('flex items-center gap-2 min-w-0', !value && 'text-subtle')}>
          <BookOpen className="w-4 h-4 shrink-0 text-muted" />
          <span className="truncate">{value || 'Kitap seçin (isteğe bağlı)'}</span>
        </span>
        <ChevronDown className="w-4 h-4 shrink-0 text-muted" />
      </button>
      {open && (
        <div
          id="plan-book-popover"
          role="listbox"
          className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-line-strong bg-surface shadow-pop overflow-hidden"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        >
          <div className="p-2 border-b border-line bg-surface-2/60">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle" />
              <input
                ref={inputRef}
                id="plan-book-search"
                type="text"
                value={query}
                maxLength={160}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (typed) pick([...mine, ...general, ...others].find((b) => trLower(b.title) === q)?.title || typed);
                  }
                }}
                placeholder="Kitap adını yazın ya da arayın…"
                className={cx(inputCls, 'pl-8 py-1.5')}
              />
            </div>
            <p className="text-xs text-muted mt-1">
              {showAll ? (
                <>
                  Önce <strong>{subject || 'seçilen ders'}</strong> kitapları, sonra diğerleri listelenir (yönetici görünümü).
                </>
              ) : herDersMi(subject) ? (
                <>Her derste kullanılan kitaplar listelenir.</> /* Aşama 680 */
              ) : (
                <>
                  <strong>{subject || 'Seçilen ders'}</strong> kitapları ve her derste kullanılan kitaplar listelenir.
                </>
              )}{' '}
              {herDersMi(subject)
                ? 'Kitap listede yoksa adını buraya yazıp onaylayın; her ders kitabı olarak eklenir.'
                : 'Kitap listede yoksa adını buraya yazıp onaylayın; bu dersin kitabı olarak eklenir.'}
            </p>
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {typed && !exact && (
              <button
                type="button"
                id="plan-book-create"
                onClick={() => pick(typed)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm font-semibold text-brand-fg bg-brand-soft/60 hover:bg-brand-soft cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="truncate">“{typed}” adını kullan ve listeye ekle</span>
              </button>
            )}
            {mine.length > 0 && (
              <p className="px-3 pt-2 pb-1 text-2xs font-bold uppercase tracking-wide text-subtle" id="plan-book-subject-head">
                {subject} kitapları
              </p>
            )}
            {mine.map((b) => (
              <BookRow key={b.id} book={b} active={b.title === value} onPick={() => pick(b.title)} />
            ))}
            {general.length > 0 && (
              <>
                <p className="px-3 pt-2 pb-1 text-2xs font-bold uppercase tracking-wide text-subtle">Her derste kullanılan kitaplar</p>
                {general.map((b) => (
                  <BookRow key={b.id} book={b} active={b.title === value} onPick={() => pick(b.title)} />
                ))}
              </>
            )}
            {others.length > 0 && (
              <>
                <p className="px-3 pt-2 pb-1 text-2xs font-bold uppercase tracking-wide text-subtle" id="plan-book-others-head">
                  Diğer derslerin kitapları
                </p>
                {others.map((b) => (
                  <BookRow key={b.id} book={b} active={b.title === value} onPick={() => pick(b.title)} />
                ))}
              </>
            )}
            {!typed && subjectBookCount === 0 && (
              <p className="px-3 py-3 text-xs text-muted" id="plan-book-empty">
                {ownerLabel} için {subject ? `${subject} dersinde ` : ''}kayıtlı kitap yok. Yukarıya kitap adını yazarak ekleyebilirsiniz.
              </p>
            )}
            {value && (
              <button type="button" id="plan-book-clear" onClick={() => pick('')} className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-muted hover:bg-surface-2 cursor-pointer border-t border-line">
                <X className="w-3.5 h-3.5" /> Kitap seçimini kaldır
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const BookRow: React.FC<{ book: StudentBook; active: boolean; onPick: () => void }> = ({ book, active, onPick }) => (
  <button
    type="button"
    role="option"
    aria-selected={active}
    data-book-option={book.title}
    onClick={onPick}
    className={cx('w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2 cursor-pointer', active && 'bg-brand-soft/60 font-semibold')}
  >
    <span className="truncate">{book.title}</span>
    {book.subject && <span className="shrink-0 text-2xs font-semibold text-muted">{book.subject}</span>}
  </button>
);

// ----------------------------------------------------------------------------- Görev penceresi
/** Aşama 519: çok günlü eklemede yarıda kalınırsa kaç günün kaydedildiğini taşır */
export class SaveDaysError extends Error {
  constructor(public done: number, message: string) {
    super(message);
  }
}

// Aşama 529: "Pazartesi" ve "Pazar" ilk üç harfte aynıydı (Paz/Paz), "Cuma"/"Cumartesi" de (Cum/Cum)
const GUN_KISA: Record<string, string> = { Pazartesi: 'Pzt', Salı: 'Sal', Çarşamba: 'Çar', Perşembe: 'Per', Cuma: 'Cum', Cumartesi: 'Cmt', Pazar: 'Paz' };
const gunKisa = (ad: string) => GUN_KISA[ad] || ad.slice(0, 3);

/** Aşama 519: planın hafta içi günleri (plan hangi gün başlarsa başlasın Pazartesi–Cuma olan günler) */
const gunlerHaftaIci = (weekStart: string): number[] =>
  PLAN_DAYS.map((_, i) => i).filter((i) => {
    const g = new Date(`${dateOfDay(weekStart, i)}T12:00:00`).getDay();
    return g >= 1 && g <= 5;
  });

export interface TaskModalProps {
  open: boolean;
  mode: 'add' | 'edit';
  weekStart: string;
  initial: PlanItemDraft;
  subjectOptions: string[];
  books: StudentBook[];
  studentName: string;
  onClose: () => void;
  // keepOpen: "Kaydet ve yeni görev ekle" (aynı gün açık kalır)
  /** Aşama 519: eklemede seçilen günler (days); her gün ayrı görev olur. Yarıda hata olursa SaveDaysError atılır. */
  onSave: (draft: PlanItemDraft, keepOpen: boolean, days: number[]) => Promise<void>;
  // Aşama 23: sınıf planında en üstte "Kime?" (sınıf → öğrenciler) bölümü
  targetSlot?: React.ReactNode;
  validateTarget?: () => string | null;
  bookOwnerLabel?: string;
  /** Aşama 38: yönetici kitap listesinde bütün kitapları görür */
  showAllBooks?: boolean;
  /** Aşama 701: görevi alacak öğrenciler (kitabın sayfa aralığı varsa kalan sayfalar gösterilir) */
  pageStudentIds?: string[];
}

export const StudyPlanTaskModal: React.FC<TaskModalProps> = ({ open, mode, weekStart, initial, subjectOptions, books, studentName, onClose, onSave, targetSlot, validateTarget, bookOwnerLabel, showAllBooks = false, pageStudentIds }) => {
  const [day, setDay] = useState(initial.day);
  // Aşama 519: yeni görev birden çok güne verilebilir (her gün ayrı görev olarak kaydedilir; öğrenci her günü ayrı işaretler)
  const [days, setDays] = useState<number[]>([initial.day]);
  const [subject, setSubject] = useState(initial.subject || subjectOptions[0] || '');
  // Aşama 680: ders listesinin sonunda "Her Ders" (branştan bağımsız)
  const dersSecenekleri = useMemo(() => (subjectOptions.some(herDersMi) ? subjectOptions : [...subjectOptions, HER_DERS]), [subjectOptions]);
  const herDers = herDersMi(subject);
  const [book, setBook] = useState(initial.book);
  const [note, setNote] = useState(initial.note);
  // Aşama 43: isteğe bağlı soru sayısı (öğrencinin o günkü soru hedefine aktarılır)
  const [qCount, setQCount] = useState(initial.questionCount ? String(initial.questionCount) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);

  // Pencere her açılışında başlangıç değerleriyle başlar
  useEffect(() => {
    if (!open) return;
    setDay(initial.day);
    setDays([initial.day]);
    setSubject(initial.subject || subjectOptions[0] || '');
    setBook(initial.book);
    setNote(initial.note);
    setQCount(initial.questionCount ? String(initial.questionCount) : '');
    setError(null);
    setSaving(false);
    setSavedCount(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Aşama 701: seçili kitabın sayfa durumu (kitapta sayfa aralığı varsa; kitap seçilince bir kez okunur)
  const sayfaKitabi = useMemo(() => {
    const k = trLower(book);
    return k ? books.find((b) => trLower(b.title) === k && b.sayfaBas && b.sayfaSon) || null : null;
  }, [books, book]);
  const sayfaOgr = pageStudentIds && pageStudentIds.length ? pageStudentIds : null;
  const sayfaAnahtar = open && sayfaKitabi && sayfaOgr ? `${sayfaKitabi.title}|${sayfaOgr.join(',')}` : '';
  const [kitapGorevleri, setKitapGorevleri] = useState<KitapGorevi[] | null>(null);
  useEffect(() => {
    setKitapGorevleri(null);
    if (!sayfaAnahtar || !sayfaKitabi || !sayfaOgr) return;
    let alive = true;
    listBookTasks(sayfaOgr, [sayfaKitabi.title])
      .then((g) => alive && setKitapGorevleri(g))
      .catch(() => alive && setKitapGorevleri(null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sayfaAnahtar, savedCount]);
  const notSayfalari = useMemo(() => sayfalariOku(note), [note]);
  const sayfaDurum = useMemo(() => {
    if (!sayfaKitabi || !sayfaOgr || !kitapGorevleri) return null;
    const k = kitapAdiAnahtar(sayfaKitabi.title);
    const g = kitapGorevleri.filter((x) => kitapAdiAnahtar(x.book) === k);
    const once = kitapKapsami(sayfaKitabi.sayfaBas!, sayfaKitabi.sayfaSon!, sayfaOgr, g);
    const sonra = kitapKapsami(sayfaKitabi.sayfaBas!, sayfaKitabi.sayfaSon!, sayfaOgr, g, notSayfalari);
    // düzenlemede görevin kendi sayfaları zaten verilmiş görünür; tekrar uyarısı yalnız yeni görevde
    const tekrar = mode === 'add' ? kesisim(notSayfalari, once.verilen) : [];
    return { once, sonra, tekrar };
  }, [sayfaKitabi, sayfaOgr, kitapGorevleri, notSayfalari, mode]);

  const submit = async (keepOpen: boolean) => {
    if (saving) return;
    const targetError = validateTarget ? validateTarget() : null;
    if (targetError) return setError(targetError);
    if (!subject) return setError('Lütfen bir ders seçin.');
    const qc = Math.min(2000, parseInt(qCount || '0', 10) || 0);
    if (!book.trim() && !note.trim() && !qc) return setError('Kitap seçin, yapılacakları (sayfa / konu) ya da soru sayısını yazın.');
    const list = mode === 'add' ? Array.from(new Set(days)).sort((a, b) => a - b) : [day];
    if (!list.length) return setError('En az bir gün seçin.');
    setSaving(true);
    setError(null);
    try {
      await onSave({ day: list[0], subject, book: book.trim(), note: note.trim(), questionCount: qc }, keepOpen, list);
      // Aşama 701: bu ödevle kitabın bütün sayfaları verildiyse kutlanır
      if (sayfaDurum && sayfaKitabi && sayfaOgr && !sayfaDurum.once.bitti && sayfaDurum.sonra.bitti) bittiKutla(sayfaKitabi.title, sayfaOgr);
      if (keepOpen) {
        setBook('');
        setNote('');
        setQCount('');
        setSavedCount((n) => n + 1);
      }
    } catch (e: any) {
      const msg = e?.message || 'Görev kaydedilemedi.';
      const done = e instanceof SaveDaysError ? e.done : 0;
      setError(done > 0 ? `${done} güne eklendi; ${planDayName(weekStart, list[done])} gününde kaydedilemedi: ${msg}` : msg);
      if (done > 0) setDays(list.slice(done));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal size="md"
      open={open}
      onClose={onClose}
      id="plan-task-modal"
      icon={CalendarRange}
      tone="brand"
      title={mode === 'edit' ? 'Görevi düzenle' : 'Görev ekle'}
      description={studentName}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>
            {savedCount > 0 ? 'Kapat' : 'Vazgeç'}
          </button>
          {mode === 'add' && (
            <button type="button" id="plan-task-save-more" className="ui-btn ui-btn-secondary" disabled={saving} onClick={() => submit(true)}>
              Kaydet, yeni görev ekle
            </button>
          )}
          <button type="button" id="plan-task-save" className="ui-btn ui-btn-primary" disabled={saving} onClick={() => submit(false)}>
            {saving ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {savedCount > 0 && (
          <div role="status" id="plan-task-saved" className="rounded-xl bg-success-soft text-success-fg px-3 py-2 text-xs font-semibold">
            {savedCount} görev eklendi.
          </div>
        )}
        {targetSlot && (
          <div className="rounded-xl border border-line bg-surface-2/40 p-3 space-y-3" id="plan-task-target">
            {targetSlot}
          </div>
        )}
        {mode === 'add' && (
          <div id="plan-task-days">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <FieldLabel>Günler</FieldLabel>
              <div className="flex gap-1.5">
                <button type="button" id="plan-task-days-weekdays" className="ui-btn ui-btn-secondary w-[5.5rem]" onClick={() => setDays(gunlerHaftaIci(weekStart))}>
                  Hafta İçi
                </button>
                <button type="button" id="plan-task-days-all" className="ui-btn ui-btn-secondary w-[5.5rem]" onClick={() => setDays([0, 1, 2, 3, 4, 5, 6])}>
                  Her Gün
                </button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Günler">
              {PLAN_DAYS.map((n, i) => {
                const on = days.includes(i);
                return (
                  <button
                    key={n}
                    type="button"
                    data-serbest="gün kutusu (iki satır: gün adı + tarih)"
                    aria-pressed={on}
                    data-day={i}
                    title={shortDayLabel(dateOfDay(weekStart, i))}
                    onClick={() => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]))}
                    className={cx('h-12 rounded-lg border flex flex-col items-center justify-center leading-tight text-xs transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 active:scale-[0.97]', on ? 'bg-fg text-canvas border-fg' : 'bg-surface text-fg-2 border-line hover:border-brand')}
                  >
                    <span className="text-2xs opacity-70">{gunKisa(planDayName(weekStart, i))}</span>
                    <span className="font-semibold tabular-nums">{dateOfDay(weekStart, i).slice(8, 10)}</span>
                  </button>
                );
              })}
            </div>
            {days.length > 1 && (
              <p className="text-xs text-muted mt-1.5" id="plan-task-days-count">
                {days.length} güne ayrı görev olarak eklenir.
              </p>
            )}
          </div>
        )}
        <div className={cx('grid gap-3', mode === 'edit' && 'sm:grid-cols-2')}>
          {mode === 'edit' && (
            <div>
              <FieldLabel htmlFor="plan-task-day">Gün</FieldLabel>
              <select id="plan-task-day" value={day} onChange={(e) => setDay(Number(e.target.value))} className={inputCls}>
                {PLAN_DAYS.map((n, i) => (
                  <option key={n} value={i}>
                    {planDayName(weekStart, i)} · {shortDayLabel(dateOfDay(weekStart, i))}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <FieldLabel htmlFor="plan-task-subject">Ders</FieldLabel>
            <select
              id="plan-task-subject"
              value={subject}
              onChange={(e) => {
                const next = e.target.value;
                // Aşama 21: seçili kitap başka bir derse aitse ders değişince kitap seçimi kalkar
                const t = trLower(book);
                if (t) {
                  const fitsNext = books.some((b) => bookFitsSubject(b, next) && trLower(b.title) === t);
                  const ofOther = books.some((b) => !!b.subject && !sameSubject(b.subject, next) && trLower(b.title) === t);
                  if (ofOther && !fitsNext) setBook('');
                }
                setSubject(next);
              }}
              className={inputCls}
            >
              {dersSecenekleri.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {subjectOptions.length === 1 && <p className="text-xs text-muted mt-1">Öğretmenler yalnızca kendi branşından görev verebilir.</p>}
          </div>
        </div>
        <div>
          <FieldLabel optional>Kitap</FieldLabel>
          <BookPicker value={book} onChange={setBook} books={books} subject={subject} ownerLabel={bookOwnerLabel} showAll={showAllBooks} />
        </div>
        <div>
          <FieldLabel htmlFor="plan-task-note" optional>
            Yapılacaklar
          </FieldLabel>
          <textarea
            id="plan-task-note"
            value={note}
            maxLength={1000}
            rows={4}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Örn: 45–52. sayfalardaki tüm soruları çöz / Üslü sayılar konusunu bitir ve sonundaki testi yap"
            className={cx(inputCls, 'resize-y')}
          />
          {/* Aşama 701: kitabın kalan sayfaları (sayfalar "Sayfa 45-52" gibi yazılınca takip edilir) */}
          {sayfaKitabi && sayfaOgr && (
            <div className="mt-1.5 rounded-xl bg-surface-2 px-3 py-2 text-xs space-y-1" id="plan-task-pages" aria-live="polite">
              {!sayfaDurum ? (
                <p className="text-muted">
                  Sayfa {sayfaKitabi.sayfaBas}–{sayfaKitabi.sayfaSon} · kalan sayfalar hesaplanıyor…
                </p>
              ) : sayfaDurum.once.bitti ? (
                <p className="font-semibold text-success-fg" data-task-book-finished>
                  Tebrikler, bu kitabın bütün sayfaları ödev olarak verildi.
                </p>
              ) : (
                <>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-fg-2">
                    <span>
                      Kalan sayfalar: <b>{araliklarYazi(sayfaDurum.once.kalan)}</b> ({sayfaDurum.once.kalanSayi}/{sayfaDurum.once.toplam})
                    </span>
                    {!notSayfalari.length && (
                      <button
                        type="button"
                        id="plan-task-pages-start"
                        className="ui-btn ui-btn-ghost ui-btn-sm text-brand-fg"
                        onClick={() => setNote((n) => `Sayfa ${sayfaDurum.once.kalan[0][0]}-${n ? `\n${n}` : ''}`)}
                      >
                        Kalandan Başla
                      </button>
                    )}
                  </p>
                  {sayfaDurum.tekrar.length > 0 && (
                    <p className="text-warning-fg font-semibold" data-task-pages-repeat>
                      {araliklarYazi(sayfaDurum.tekrar)} daha önce verildi.
                    </p>
                  )}
                  {sayfaDurum.sonra.bitti && (
                    <p className="font-semibold text-success-fg" data-task-book-finishing>
                      Bu ödevle kitabın bütün sayfaları verilmiş olacak. Tebrikler!
                    </p>
                  )}
                </>
              )}
              {!notSayfalari.length && !sayfaDurum?.once.bitti && <p className="text-muted">Sayfaları "Sayfa 45-52" gibi yazın; kitap takibine işlenir.</p>}
            </div>
          )}
        </div>
        <div className="grid grid-cols-[minmax(0,9rem)_1fr] items-end gap-3" id="plan-task-qcount-row">
          <div>
            <FieldLabel htmlFor="plan-task-qcount" optional>
              Soru sayısı
            </FieldLabel>
            <div className="relative">
              <input
                id="plan-task-qcount"
                inputMode="numeric"
                value={qCount}
                onChange={(e) => setQCount(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                placeholder="0"
                className={cx(inputCls, 'pr-11 text-center')}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">soru</span>
            </div>
          </div>
          {herDers ? (
            <p className="text-xs text-muted pb-2" id="plan-task-her-ders-not">
              {/* Aşama 680 */}
              Öğrenciye bilgi olarak görünür; soru hedefine ve Soru Takibi'ne yazılmaz. Öğrenci çözdüğünü kendisi ilgili derse girer.
            </p>
          ) : (
            <p className="text-xs text-muted pb-2">Yazarsanız öğrencinin o günkü soru hedefine eklenir.</p>
          )}
        </div>
        {error && (
          <div role="alert" id="plan-task-error" className="rounded-xl bg-danger-soft text-danger-fg px-3 py-2 text-xs font-semibold">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
};
