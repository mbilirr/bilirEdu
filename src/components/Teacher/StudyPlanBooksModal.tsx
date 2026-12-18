import React, { useEffect, useMemo, useState } from 'react';
import { BookCheck, Check, Library, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import { addBook, addBookForStudents, deleteBooks, listBookTasks, renameBooks, setBookPages, type StudentBook } from '../../services/studyPlanService';
import { araliklarYazi, kitapAdiAnahtar, kitapKapsami, type Aralik, type KitapGorevi } from '../../lib/kitapSayfa'; // Aşama 701
import { cx, Modal } from '../ui/kit';
import { FieldLabel, inputCls } from './FormParts';
import { normalizeSubject } from '../../lib/subjects';
import { useBildirimKanali } from '../../lib/bildirim'; // Aşama 353
import { bittiKutla } from '../../lib/kitapBitti'; // Aşama 701

// ============================================================================
// Kitap tanımlama penceresi — öğrenci ve sınıf görünümünün ortak penceresi
//  * Tek öğrenci: öğrencinin kitap kayıtları listelenir.
//  * Sınıf (birden çok öğrenci): aynı kitap (ad + ders) tek satırda birleşir, kaç öğrencide olduğu gösterilir;
//    ekleme / düzenleme / silme görünen öğrencilerin hepsine birlikte uygulanır.
//  * Her kitabın yanındaki kalem ile kitap adı yerinde düzenlenir; yanındaki "Ders" listesiyle kitabın dersi değiştirilir.
// ============================================================================

const ALL_SUBJECTS = 'Her ders';
const keyOf = (title: string, subject: string) => `${title.toLocaleLowerCase('tr-TR')}|${subject}`;
const byTitle = (a: StudentBook, b: StudentBook) => a.title.localeCompare(b.title, 'tr');
const subjKey = (s?: string | null) => normalizeSubject(s || '').toLocaleLowerCase('tr-TR').trim();

interface BookEntry {
  key: string;
  title: string;
  subject: string;
  rows: StudentBook[];
}
/** Aşama 701: kitabın sayfa aralığı (kayıtlardan ilk tanımlı olan) */
const sayfaAraligi = (e: BookEntry): Aralik | null => {
  const r = e.rows.find((x) => x.sayfaBas && x.sayfaSon);
  return r ? [r.sayfaBas!, r.sayfaSon!] : null;
};

// Aşama 701: sayfa haritası — verilen (mavi) ve yapılan (yeşil) sayfalar kitabın aralığı üzerinde
const SayfaHaritasi: React.FC<{ aralik: Aralik; verilen: Aralik[]; yapilan: Aralik[] }> = ({ aralik, verilen, yapilan }) => {
  const n = aralik[1] - aralik[0] + 1;
  const yer = ([a, b]: Aralik) => ({ left: `${((a - aralik[0]) / n) * 100}%`, width: `${Math.max(((b - a + 1) / n) * 100, 0.6)}%` });
  return (
    <div className="relative h-2 rounded-full bg-surface-3 overflow-hidden" aria-hidden>
      {verilen.map((r) => (
        <span key={`v${r[0]}`} className="absolute inset-y-0 bg-info" style={yer(r)} />
      ))}
      {yapilan.map((r) => (
        <span key={`y${r[0]}`} className="absolute inset-y-0 bg-success" style={yer(r)} />
      ))}
    </div>
  );
};

export const StudyPlanBooksModal: React.FC<{
  title: string;
  description?: React.ReactNode;
  studentIds: string[];
  books: StudentBook[];
  subjectOptions: string[];
  onChange: (b: StudentBook[]) => void;
  onClose: () => void;
  /** Aşama 39: öğretmen (yönetici değil) yalnızca kendi branşının kitaplarını görür ve ekler */
  restrictToSubjects?: boolean;
}> = ({ title: modalTitle, description, studentIds, books, subjectOptions, onChange, onClose, restrictToSubjects = false }) => {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(restrictToSubjects ? subjectOptions[0] || '' : '');
  const [error, setError] = useState<string | null>(null);
  const setNotice = useBildirimKanali(); // Aşama 353: ortak bildirim
  const [busy, setBusy] = useState(false);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  // Aşama 701: sayfa aralığı düzenleme
  const [draftBas, setDraftBas] = useState('');
  const [draftSon, setDraftSon] = useState('');

  const ids = useMemo(() => Array.from(new Set(studentIds)), [studentIds]);
  const multi = ids.length > 1;
  const idSet = useMemo(() => new Set(ids), [ids]);
  const ownKeys = useMemo(() => new Set(subjectOptions.map(subjKey)), [subjectOptions]);
  const visible = useMemo(
    () => books.filter((b) => idSet.has(b.studentId) && (!restrictToSubjects || (!!b.subject && ownKeys.has(subjKey(b.subject))))),
    [books, idSet, restrictToSubjects, ownKeys]
  );

  // Ders başlığına göre gruplanmış, aynı kitabı tek satırda toplayan liste
  const groups = useMemo(() => {
    const entries = new Map<string, BookEntry>();
    for (const b of visible) {
      const k = keyOf(b.title, b.subject);
      const e = entries.get(k);
      if (e) e.rows.push(b);
      else entries.set(k, { key: k, title: b.title, subject: b.subject, rows: [b] });
    }
    const m = new Map<string, BookEntry[]>();
    for (const e of entries.values()) {
      const g = e.subject || ALL_SUBJECTS;
      m.set(g, [...(m.get(g) || []), e]);
    }
    for (const list of m.values()) list.sort((a, b) => a.title.localeCompare(b.title, 'tr'));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'tr'));
  }, [visible]);
  // Aşama 45f: "Ders" kutusunda bir ders seçiliyse yalnızca o dersin kitapları listelenir
  //            ("Her ders" seçiliyse — yalnızca yöneticide — bütün kitaplar)
  const shownGroups = useMemo(() => (subject ? groups.filter(([g]) => subjKey(g) === subjKey(subject)) : groups), [groups, subject]);
  // Aşama 701: sayfa aralığı olan kitapların görevleri (pencere açılınca bir kez; yalnız sayfa aralığı olan kitaplar için)
  const sayfaliKitaplar = useMemo(
    () => Array.from(new Set(visible.filter((b) => b.sayfaBas && b.sayfaSon).map((b) => b.title))).sort(),
    [visible]
  );
  const gorevAnahtar = `${ids.join(',')}|${sayfaliKitaplar.join('|')}`;
  const [gorevler, setGorevler] = useState<KitapGorevi[] | null>(null);
  useEffect(() => {
    if (!sayfaliKitaplar.length) return setGorevler([]);
    let alive = true;
    setGorevler(null);
    listBookTasks(ids, sayfaliKitaplar)
      .then((g) => alive && setGorevler(g))
      .catch(() => alive && setGorevler([]));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gorevAnahtar]);
  const kapsamOf = (entry: BookEntry) => {
    const ar = sayfaAraligi(entry);
    if (!ar || !gorevler) return null;
    const k = kitapAdiAnahtar(entry.title);
    const ogr = Array.from(new Set(entry.rows.map((r) => r.studentId)));
    const set = new Set(ogr);
    return kitapKapsami(ar[0], ar[1], ogr, gorevler.filter((g) => set.has(g.studentId) && kitapAdiAnahtar(g.book) === k));
  };
  const entryCount = shownGroups.reduce((n, [, list]) => n + list.length, 0);
  const totalCount = groups.reduce((n, [, list]) => n + list.length, 0);

  const reset = () => {
    setError(null);
    setNotice(null);
  };

  const add = async () => {
    if (!title.trim() || busy || !ids.length) return;
    setBusy(true);
    reset();
    try {
      if (!multi) {
        const b = await addBook(ids[0], title, subject, visible);
        onChange(books.some((x) => x.id === b.id) ? books : [...books, b].sort(byTitle));
      } else {
        const added = await addBookForStudents(ids, title, subject, books);
        if (added.length) onChange([...books, ...added.filter((a) => !books.some((x) => x.id === a.id))].sort(byTitle));
        else setNotice('Bu kitap görünen öğrencilerin hepsinde zaten kayıtlı.');
      }
      setTitle('');
    } catch (e: any) {
      setError(e?.message || 'Kitap eklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (entry: BookEntry) => {
    if (busy) return;
    setBusy(true);
    reset();
    try {
      const n = await deleteBooks(entry.rows.map((r) => r.id));
      if (n === 0) throw new Error('Bu kitabı silme yetkiniz yok.');
      const gone = new Set(entry.rows.map((r) => r.id));
      onChange(books.filter((x) => !gone.has(x.id)));
      setConfirmKey(null);
      if (editKey === entry.key) setEditKey(null);
    } catch (e: any) {
      setError(e?.message || 'Kitap silinemedi.');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (entry: BookEntry) => {
    reset();
    setConfirmKey(null);
    setEditKey(entry.key);
    setDraft(entry.title);
    setDraftSubject(entry.subject || '');
    const ar = sayfaAraligi(entry);
    setDraftBas(ar ? String(ar[0]) : '');
    setDraftSon(ar ? String(ar[1]) : '');
  };
  const cancelEdit = () => {
    setEditKey(null);
    setDraft('');
    setDraftSubject('');
    setDraftBas('');
    setDraftSon('');
  };
  // Ders listesi: tanımlı dersler + kitabın mevcut dersi (listede yoksa kaybolmasın)
  const subjectsFor = (current: string) => (current && !subjectOptions.includes(current) ? [current, ...subjectOptions] : subjectOptions);

  // Kitap adını ve/veya dersini kaydeder (sınıfta görünen öğrencilerin hepsine uygulanır)
  // Aşama 701: sayfa verildiyse sayfa aralığı da kaydedilir (yeni adla kalan kayıtlara)
  const applyChange = async (entry: BookEntry, nextTitle: string, nextSubject: string, sayfa?: { bas: number | null; son: number | null }): Promise<boolean> => {
    setBusy(true);
    reset();
    try {
      const degisti = nextTitle !== entry.title || nextSubject !== (entry.subject || '');
      const res = degisti ? await renameBooks(entry.rows, nextTitle, books, nextSubject) : { books: entry.rows, removedIds: [] as string[] };
      let yeni = res.books;
      if (sayfa) {
        await setBookPages(yeni.map((b) => b.id), sayfa.bas, sayfa.son);
        const [a, b] = sayfa.bas && sayfa.son ? [Math.min(sayfa.bas, sayfa.son), Math.max(sayfa.bas, sayfa.son)] : [null, null];
        yeni = yeni.map((x) => ({ ...x, sayfaBas: a, sayfaSon: b }));
      }
      const drop = new Set([...res.removedIds, ...yeni.map((b) => b.id)]);
      const merged = [...books.filter((x) => !drop.has(x.id)), ...yeni];
      const seen = new Set<string>();
      onChange(merged.filter((b) => (seen.has(b.id) ? false : (seen.add(b.id), true))).sort(byTitle));
      return true;
    } catch (e: any) {
      setError(e?.message || 'Kitap güncellenemedi.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const changeSubject = async (entry: BookEntry, nextSubject: string) => {
    if (busy || nextSubject === (entry.subject || '')) return;
    if (await applyChange(entry, entry.title, nextSubject)) setNotice(`“${entry.title}” dersi ${nextSubject || ALL_SUBJECTS.toLocaleLowerCase('tr-TR')} olarak kaydedildi.`);
  };

  const saveEdit = async (entry: BookEntry) => {
    if (busy) return;
    const next = draft.trim().replace(/\s+/g, ' ');
    if (!next) {
      setError('Kitap adı boş olamaz.');
      return;
    }
    // Aşama 701: sayfa aralığı (ikisi birlikte ya da ikisi boş)
    const bas = parseInt(draftBas, 10) || null;
    const son = parseInt(draftSon, 10) || null;
    if ((bas === null) !== (son === null)) {
      setError('Sayfa aralığı için ilk ve son sayfayı birlikte yazın (kaldırmak için ikisini de boşaltın).');
      return;
    }
    const ar = sayfaAraligi(entry);
    const sayfaDegisti = (ar ? `${ar[0]}-${ar[1]}` : '') !== (bas && son ? `${Math.min(bas, son)}-${Math.max(bas, son)}` : '');
    if (next === entry.title && draftSubject === (entry.subject || '') && !sayfaDegisti) {
      cancelEdit();
      return;
    }
    if (await applyChange(entry, next, draftSubject, sayfaDegisti ? { bas, son } : undefined)) cancelEdit();
  };

  const iconBtn = 'ui-btn ui-btn-ghost ui-btn-icon text-muted'; // Aşama 352: ortak simge düğmesi

  return (
    <Modal size="md"
      open
      onClose={onClose}
      id="plan-books-modal"
      icon={Library}
      tone="info"
      title={modalTitle}
      description={description}
      footer={
        <button type="button" className="ui-btn ui-btn-primary" onClick={onClose}>
          Kapat
        </button>
      }
    >
      <div className="space-y-4">
        {multi && (
          <p className="flex items-start gap-2 rounded-xl bg-info-soft text-info-fg px-3 py-2 text-xs font-medium" id="plan-books-scope">
            <Users className="w-4 h-4 shrink-0 mt-px" />
            <span>
              Eklediğiniz, düzenlediğiniz ya da sildiğiniz kitap görünen <b>{ids.length} öğrencinin</b> hepsine uygulanır.
            </span>
          </p>
        )}
        <div className="grid sm:grid-cols-[1fr_12rem_auto] gap-2 items-end">
          <div>
            <FieldLabel htmlFor="book-title">Kitap adı</FieldLabel>
            <input
              id="book-title"
              type="text"
              value={title}
              maxLength={160}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), void add())}
              placeholder="Örn: Palme 8. Sınıf Matematik Soru Bankası"
              className={inputCls}
            />
          </div>
          <div>
            <FieldLabel htmlFor="book-subject" optional>
              Ders
            </FieldLabel>
            <select id="book-subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={inputCls}>
              {!restrictToSubjects && <option value="">{ALL_SUBJECTS}</option>}
              {subjectOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <button type="button" id="book-add" className="ui-btn ui-btn-primary" disabled={busy || !title.trim() || !ids.length} onClick={add}>
            <Plus className="w-4 h-4" /> Ekle
          </button>
        </div>
        {error && (
          <div role="alert" id="plan-books-error" className="rounded-xl bg-danger-soft text-danger-fg px-3 py-2 text-xs font-semibold">
            {error}
          </div>
        )}
        {subject && totalCount > entryCount && (
          <p className="text-xs text-muted" id="plan-books-filter-note">
            Yalnızca <strong>{subject}</strong> kitapları gösteriliyor. Başka dersin kitapları için yukarıdaki <strong>Ders</strong> kutusundan
            {restrictToSubjects ? ' o dersi seçin.' : ` o dersi ya da “${ALL_SUBJECTS}” seçeneğini seçin.`}
          </p>
        )}
        {entryCount === 0 ? (
          <p className="text-xs text-muted">
            {subject ? `${subject} dersinde henüz kitap yok.` : 'Henüz kitap yok.'} Görev eklerken yazdığınız kitap adları da buraya kaydedilir.
          </p>
        ) : (
          <div className="space-y-3" id="plan-books-list">
            {shownGroups.map(([group, list]) => (
              <div key={group}>
                <p className="text-xs font-bold uppercase tracking-wide text-subtle mb-1">{group}</p>
                <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                  {list.map((entry) => {
                    const editing = editKey === entry.key;
                    const confirming = confirmKey === entry.key;
                    const count = new Set(entry.rows.map((r) => r.studentId)).size;
                    return (
                      <li
                        key={entry.key}
                        data-book={entry.title}
                        className={cx('px-3 py-2 text-sm transition-colors', editing ? 'bg-brand-soft/50' : 'hover:bg-surface-2/60')}
                      >
                        {editing ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <label htmlFor="book-edit-input" className="sr-only">
                              Kitap adını düzenle
                            </label>
                            <input
                              id="book-edit-input"
                              type="text"
                              autoFocus
                              value={draft}
                              maxLength={160}
                              disabled={busy}
                              onChange={(e) => setDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void saveEdit(entry);
                                } else if (e.key === 'Escape') {
                                  // Esc yalnızca düzenlemeyi kapatsın, pencereyi değil
                                  e.preventDefault();
                                  e.stopPropagation();
                                  cancelEdit();
                                }
                              }}
                              className={cx(inputCls, 'flex-1 min-w-[12rem] py-1.5')}
                            />
                            <label htmlFor="book-edit-subject" className="sr-only">
                              Kitabın dersi
                            </label>
                            <select
                              id="book-edit-subject"
                              value={draftSubject}
                              disabled={busy}
                              onChange={(e) => setDraftSubject(e.target.value)}
                              className={cx(inputCls, 'w-auto sm:w-40 py-1.5')}
                            >
                              {!restrictToSubjects && <option value="">{ALL_SUBJECTS}</option>}
                              {subjectsFor(entry.subject).map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                            {/* Aşama 701: kitabın soru sayfaları (sayfa takibi) */}
                            <span className="flex items-center gap-1" id="book-edit-pages">
                              <label htmlFor="book-edit-bas" className="text-xs text-muted">
                                Sayfa
                              </label>
                              <input
                                id="book-edit-bas"
                                inputMode="numeric"
                                aria-label="İlk sayfa"
                                placeholder="İlk"
                                value={draftBas}
                                disabled={busy}
                                onChange={(e) => setDraftBas(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                                className={cx(inputCls, 'w-16 py-1.5 text-center')}
                              />
                              <span className="text-muted">–</span>
                              <input
                                id="book-edit-son"
                                inputMode="numeric"
                                aria-label="Son sayfa"
                                placeholder="Son"
                                value={draftSon}
                                disabled={busy}
                                onChange={(e) => setDraftSon(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                                className={cx(inputCls, 'w-16 py-1.5 text-center')}
                              />
                            </span>
                            <div className="flex items-center gap-1.5 ml-auto">
                              <button
                                type="button"
                                id="book-edit-save"
                                className="ui-btn ui-btn-primary ui-btn-sm"
                                disabled={busy || !draft.trim()}
                                onClick={() => void saveEdit(entry)}
                              >
                                <Check className="w-3.5 h-3.5" /> Kaydet
                              </button>
                              <button type="button" id="book-edit-cancel" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={cancelEdit}>
                                <X className="w-3.5 h-3.5" /> Vazgeç
                              </button>
                            </div>
                          </div>
                        ) : confirming ? (
                          <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
                            <span className="text-xs font-semibold text-danger-fg">
                              “{entry.title}” {count} öğrencinin listesinden silinsin mi?
                            </span>
                            <span className="flex items-center gap-1.5">
                              <button type="button" id="book-delete-confirm" className="ui-btn ui-btn-danger ui-btn-sm" disabled={busy} onClick={() => void remove(entry)}>
                                <Trash2 className="w-3.5 h-3.5" /> Sil
                              </button>
                              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={() => setConfirmKey(null)}>
                                Vazgeç
                              </button>
                            </span>
                          </div>
                        ) : (
                          <>
                          <div className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 break-words font-medium text-fg" data-book-title>
                              {entry.title}
                            </span>
                            {multi && (
                              <span
                                className={cx(
                                  'shrink-0 rounded-full px-2 py-0.5 text-2xs font-semibold border',
                                  count === ids.length ? 'bg-success-soft text-success-fg border-success/30' : 'bg-surface-2 text-muted border-line'
                                )}
                                title={`${ids.length} öğrenciden ${count} öğrencinin listesinde`}
                              >
                                {count}/{ids.length} öğrenci
                              </span>
                            )}
                            <span className="flex items-center gap-1 shrink-0">
                              <select
                                aria-label={`${entry.title} kitabının dersi`}
                                title="Ders"
                                data-book-subject
                                value={entry.subject || ''}
                                disabled={busy}
                                onChange={(e) => void changeSubject(entry, e.target.value)}
                                className="h-8 max-w-[7.5rem] sm:max-w-[10rem] rounded-lg border border-line bg-surface px-1.5 text-xs font-medium text-fg-2 cursor-pointer hover:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                {!restrictToSubjects && <option value="">{ALL_SUBJECTS}</option>}
                                {subjectsFor(entry.subject).map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                aria-label={`${entry.title} kitabının adını düzenle`}
                                title="Adı düzenle"
                                data-book-edit
                                disabled={busy}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-brand-fg transition-colors cursor-pointer hover:bg-brand-soft disabled:opacity-40 disabled:cursor-not-allowed"
                                onClick={() => startEdit(entry)}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                aria-label={`${entry.title} kitabını sil`}
                                title="Sil"
                                disabled={busy}
                                className={cx(iconBtn, 'hover:text-danger-fg hover:bg-danger-soft')}
                                onClick={() => (count > 1 ? (reset(), setEditKey(null), setConfirmKey(entry.key)) : void remove(entry))}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </span>
                          </div>
                          <KitapSayfaDurumu entry={entry} kapsam={kapsamOf(entry)} yukleniyor={gorevler === null} onAralikEkle={() => startEdit(entry)} />
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
};

// ============================================================================ Aşama 701: kitap sayfa durumu
const KitapSayfaDurumu: React.FC<{
  entry: BookEntry;
  kapsam: ReturnType<typeof kitapKapsami> | null;
  yukleniyor: boolean;
  onAralikEkle: () => void;
}> = ({ entry, kapsam, yukleniyor, onAralikEkle }) => {
  const ar = sayfaAraligi(entry);
  const bitti = !!kapsam?.bitti;
  // biten kitap bir kez kutlanır (aynı kitap + aynı öğrenciler için bu tarayıcıda tekrar çıkmaz; rozet hep görünür)
  useEffect(() => {
    if (bitti) bittiKutla(entry.title, entry.rows.map((r) => r.studentId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bitti]);
  if (!ar)
    return (
      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mt-1 text-brand-fg" data-book-pages-add onClick={onAralikEkle}>
        <Plus className="w-3 h-3" /> Sayfa Aralığı Ekle
      </button>
    );
  if (yukleniyor || !kapsam) return <p className="mt-1 text-xs text-muted">Sayfa {ar[0]}–{ar[1]} · sayfalar hesaplanıyor…</p>;
  const yuzde = Math.round((kapsam.verilenSayi / kapsam.toplam) * 100);
  return (
    <div className="mt-1.5 space-y-1" data-book-pages>
      <SayfaHaritasi aralik={kapsam.aralik} verilen={kapsam.verilen} yapilan={kapsam.yapilan} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="text-muted">
          Sayfa {ar[0]}–{ar[1]} · <b className="text-info-fg">%{yuzde} verildi</b> ({kapsam.verilenSayi}/{kapsam.toplam})
          {kapsam.yapilanSayi > 0 && <> · <b className="text-success-fg">{kapsam.yapilanSayi} sayfa yapıldı</b></>}
        </span>
        {bitti ? (
          <span className="ui-chip ui-chip-success" data-book-finished>
            <BookCheck className="w-3.5 h-3.5" /> Tebrikler, kitap bitti
          </span>
        ) : (
          <span className="text-fg-2" data-book-remaining>
            Kalan: <b>{araliklarYazi(kapsam.kalan)}</b> ({kapsam.kalanSayi} sayfa)
          </span>
        )}
      </div>
      {kapsam.verilen.length > 0 && <p className="text-2xs text-muted">Verilen: {araliklarYazi(kapsam.verilen, 10)}</p>}
    </div>
  );
};
