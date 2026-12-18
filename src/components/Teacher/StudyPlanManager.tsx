import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CalendarPlus, CalendarRange, Check, MailCheck, Copy, Edit3, FileSpreadsheet, Library, Send, Trash2, Undo2, Users, AlertCircle, FileText, RefreshCw } from 'lucide-react';
import type { ClassGroup, Student } from '../../types';
import { dataService } from '../../services/dataService';
import {
  addBook,
  addDaysYmd,
  addPlanItem,
  applyPlan,
  deletePlan,
  deletePlanItem,
  findOverlappingPlans,
  findPlanConflicts,
  benimOgrenciPlanlariniSil,
  listBooks,
  ogrenciPlanHaftasi,
  ogrenciYondekiPlanHaftasi,
  loadPlan,
  planItemOwnership,
  setPlanItemsSent,
  updatePlanItem,
  deletePlanItems, // Aşama 779
  weekRangeLabel,
  weekStartOf,
  weekStartDayOf,
  planDayName,
  normalizeWeekStartDay,
  DEFAULT_WEEK_START_DAY,
  ymd,
  type ApplyResult,
  type PlanHeader,
  type WeekStartDay,
  type PlanItem,
  type PlanItemDraft,
  type StudentBook,
  type StudyPlan,
} from '../../services/studyPlanService';
import { herDersMi, normalizeSubject, subjectsForLevel } from '../../lib/subjects';
import { cx, EmptyState, Modal, Panel, Segmented } from '../ui/kit';
import { YuklemeHatasi } from '../ui/Durum'; // Aşama 305
import { InfoTip } from '../ui/Compact'; // Aşama 185
import { ConfirmDeleteModal } from '../Common/ConfirmDeleteModal';
import { FieldLabel, StudentPicker, classLevel, inputCls, chipCls, PICKER_BOX_CLS, PICKER_CTRL_CLS, SelectBox } from './FormParts';
import { StudyPlanTaskModal, SaveDaysError } from './StudyPlanTaskModal';
import { StudyPlanSendModal } from './StudyPlanSendModal';
import { StudyPlanUnsendModal } from './StudyPlanUnsendModal';
import { PlanSonucPenceresi } from './PlanSonucPenceresi'; // Aşama 546
import type { PlanGroupKind } from '../../services/studyPlanService';
import { SinifPlani } from './SinifPlani'; // Aşama 538: sınıf planı tek kayıt
import { dersStil } from '../../lib/dersRenk'; // Aşama 637
import { planAta, planGonder, planiAcIste, planOlustur, planSil } from '../../services/dersPlaniService';
import { StudyPlanBooksModal } from './StudyPlanBooksModal';
import { KitapGorevAktar, yapilmayanGorevler } from './KitapGorevAktar'; // Aşama 670 · 779: bütün yapılmayan görevler
import type { TopluDegisim } from './PlanTopluDuzenle'; // Aşama 779
import { PlanHaftaDuzenleyici } from './PlanHaftaDuzenleyici'; // Aşama 531
import { StudyPlanWeekBar, planMainBtnCls, planTileCls, type PlanWeekBarSlots } from './StudyPlanWeekBar';
import { User as UserIcon, School, Lock, History } from 'lucide-react';
import { HaftalikPlanlarim } from './HaftalikPlanlarim'; // Aşama 520
import type { PlanOzeti } from '../../services/dersPlaniService';
import { ogrBolumOgrenciAcik, useOgrBolumSurum } from '../../lib/ogrenciBolum';
import { usePlanCanli } from '../../lib/planCanli'; // Aşama 277
import { geriAlGoster } from '../../lib/geriAl'; // Aşama 306
import { syncSentPlan, transferPlanTopicsToQuestionEntry, transferPlansForStudents } from '../../lib/planToTarget';
import { useHistoryState } from '../../lib/useHistoryState';
import { useBildirimKanali } from '../../lib/bildirim'; // Aşama 353
import { StudentSearchSelect } from '../Common/StudentSearchSelect'; // Aşama 57: aranabilir öğrenci listesi

// ============================================================================
// Haftalık çalışma planı (Aşama 19) — Ödevler bölümünün "Haftalık Plan" sekmesi
//  * Öğrenci + hafta seçilir; haftanın 7 günü için görev tanımlanır (ders → kitap → açıklama).
//  * Yönetici her dersten, öğretmen yalnız kendi branşından görev verir.
//  * Plan öğrenciye ödev olarak gönderilir, PDF / Excel olarak indirilir, başka öğrencilere/haftalara uygulanır.
// ============================================================================

// Aşama 52: gün kutuları (öğrenci ve sınıf görünümü ortak)
//  - Kutu genişliği en az 15rem; ekrana sığdığı kadar kutu yan yana gelir (geniş ekranda 3-4).
//  - Ekran küçülünce kutu yayılıp uzun bir şerit olmaz: en-boy oranı kare kalır, görevler kutunun içinde kayar.

// Aşama 637: ders etiketi rengi tek kaynaktan (lib/dersRenk.ts, daire grafiğinin 7 rengi). Eskiden adın harflerinden
// 8 ham Tailwind rengi seçiliyordu; aynı ders Soru Takibi'nde başka renkteydi. Kullanım: className={subjectTone()} style={dersStil(ders)}
export const subjectTone = () => 'ders-cip';

const STORE_KEY = 'edu_plan_student_v1';
const MODE_KEY = 'edu_plan_mode_v1';
const readMode = (): 'student' | 'class' | 'liste' => {
  try {
    const m = sessionStorage.getItem(MODE_KEY);
    return m === 'class' || m === 'liste' ? m : 'student';
  } catch {
    return 'student';
  }
};
// Aşama 52: seçili öğrenci bölümler arası gidip gelince hatırlanır.
// Aşama 581: öğretmene göre tutulur (çıkışta sayfa yenilenmez; aynı sekmede giren başka öğretmene geçmesin)
// Aşama 695: sayfa yenilenince de aynı sekmede hatırlanır (Mustafa, 14 Ara: yenileyince öğrenci seçimine dönüyordu).
// Sekme kapanınca unutulur (sessionStorage); başka öğretmenin kaydı okunmaz.
const STORE_KEY2 = 'edu_plan_student_v2';
let lastStudentId = '';
let lastOwner = '';
const sahip = () => dataService.getAuthSession()?.user?.id || '';
const readSaved = () => {
  const me = sahip();
  if (lastOwner === me && lastStudentId) return lastStudentId;
  try {
    const v = JSON.parse(sessionStorage.getItem(STORE_KEY2) || 'null') as { o?: string; id?: string } | null;
    return v && me && v.o === me && typeof v.id === 'string' ? v.id : '';
  } catch {
    return '';
  }
};
const writeSaved = (id: string) => {
  lastStudentId = id;
  lastOwner = sahip();
  try {
    sessionStorage.removeItem(STORE_KEY); // eski sürümün kaydı kalmasın
    if (id && lastOwner) sessionStorage.setItem(STORE_KEY2, JSON.stringify({ o: lastOwner, id }));
    else sessionStorage.removeItem(STORE_KEY2);
  } catch {
    /* yoksay */
  }
};

// Esnek hafta başlangıcı: öğretmenin son seçtiği başlangıç günü bu cihazda hatırlanır
const START_DAY_KEY = 'edu_plan_week_start_day_v1';
const readStartDay = (): WeekStartDay => {
  try {
    const v = localStorage.getItem(START_DAY_KEY);
    return v === null ? DEFAULT_WEEK_START_DAY : normalizeWeekStartDay(v);
  } catch {
    return DEFAULT_WEEK_START_DAY;
  }
};
const writeStartDay = (v: WeekStartDay) => {
  try {
    localStorage.setItem(START_DAY_KEY, String(v));
  } catch {
    /* localStorage yoksa seçim hatırlanmaz */
  }
};

// Aşama 39: ders adı karşılaştırması (büyük/küçük harf ve Türkçe karakter farkı gözetmez)
const subjKey = (s?: string | null) => normalizeSubject(s || '').toLocaleLowerCase('tr-TR').trim();

type Notice = { tone: 'success' | 'warning' | 'danger' | 'info'; text: string };

interface Props {
  students: Student[];
  classes: ClassGroup[];
  /** Aşama 249: ana sayfadan gelen öğrenci — "Öğrenci" görünümünde o öğrencinin planı açılır */
  odakOgrenci?: { id: string; at: number } | null;
  /** Aşama 695: koçluk grubu içinden açıldı — "Sınıf" planı yalnız grup öğrencilerine verilir (sınıfın tamamına değil) */
  kocluk?: boolean;
}

export const StudyPlanManager: React.FC<Props> = ({ students, classes, odakOgrenci, kocluk = false }) => {
  const me = dataService.getCurrentTeacher();
  const isAdmin = dataService.isCurrentUserAdmin();
  const mySubjects = dataService.getMyPlanSubjects(); // null = tüm dersler (Aşama 261)
  const teacherName = me?.name || 'Öğretmen';
  const canSubject = useCallback((s: string) => herDersMi(s) || isAdmin || !mySubjects || mySubjects.includes(s), [isAdmin, mySubjects]); // Aşama 680: Her Ders herkese açık
  // Aşama 164: "benim görevim" kuralı (veritabanıyla aynı) + planın tamamını geri çekebilenler (yöneticiler)
  const [isMine, setIsMine] = useState<((it: PlanItem) => boolean) | null>(null);
  useEffect(() => {
    let alive = true;
    planItemOwnership()
      .then((f) => alive && setIsMine(() => f))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const canUnsendAll = dataService.isHeadAdmin() || dataService.isKurumAdmin();
  // Aşama 39: kurum yöneticisi / genel yönetici olmayan öğretmen planda YALNIZCA kendi branşını görür
  const restricted = !isAdmin && !!mySubjects;
  const ownBook = (b: StudentBook) => !restricted || (!!b.subject && (mySubjects || []).some((m) => subjKey(m) === subjKey(b.subject)));

  // Aşama 23: Kime? Öğrenci (tek öğrencinin planı) / Sınıf (bir ya da birden çok sınıf, seçili öğrenciler)
  const [mode, setMode] = useHistoryState<'student' | 'class' | 'liste'>('plan.mode', readMode); // Aşama 52: geri tuşu
  useEffect(() => {
    try {
      sessionStorage.setItem(MODE_KEY, mode);
    } catch {
      /* hatırlanmaz */
    }
  }, [mode]);

  // ---- öğrenci / hafta seçimi
  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => (a.className || '').localeCompare(b.className || '', 'tr', { numeric: true }) || a.name.localeCompare(b.name, 'tr')),
    [students]
  );
  const [classFilter, setClassFilter] = useState('all');
  const classOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const s of students) if (s.classId && !seen.has(s.classId)) seen.set(s.classId, classes.find((c) => c.id === s.classId)?.name || s.className || s.classId);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], 'tr', { numeric: true }));
  }, [students, classes]);
  const listed = useMemo(() => sortedStudents.filter((s) => classFilter === 'all' || s.classId === classFilter), [sortedStudents, classFilter]);
  // Aşama 52/692: seçim bu sekmede hatırlanır (başka bölüme gidip gelince ve sayfa yenilenince aynı öğrenci açılır).
  // Aşama 590: öğrenci seçilince (seçili haftada planı yoksa) bugünü kapsayan ya da en yakın gelecek planı açılır.
  // Yalnız seçim anında bir kez; öğretmen haftayı elle değiştirince karışmaz. Planlarım'dan açılışta kullanılmaz.
  const konumlaRef = useRef('');
  const ogrenciSec = (id: string) => {
    bekleyenRef.current = '';
    konumlaRef.current = id;
    setStudentId(id);
  };
  // Aşama 670: öğrenci listesinde tiklenen öğrenciler → tek ortak canlı plan (536 tek kayıt: sınıfsız plan + seçili öğrenciler)
  const [isaretli, setIsaretli] = useState<string[]>([]);
  const [ortakBusy, setOrtakBusy] = useState(false);
  // Aşama 695: yenilemeden sonra öğrenci listesi henüz yüklenmediyse kayıtlı öğrenci liste gelince seçilir
  const bekleyenRef = useRef(readSaved());
  const [studentId, setStudentId] = useState<string>(() => {
    const saved = bekleyenRef.current;
    if (saved && students.some((s) => s.id === saved)) {
      bekleyenRef.current = '';
      return saved;
    }
    return '';
  });
  useEffect(() => {
    const b = bekleyenRef.current;
    if (!b || studentId) return;
    if (students.some((s) => s.id === b)) {
      bekleyenRef.current = '';
      setStudentId(b);
    }
  }, [students, studentId]);
  useEffect(() => {
    // Seçili öğrenci (ör. sınıf süzgeci değişince) listede kalmadıysa seçim boşaltılır; otomatik öğrenci seçilmez
    if (studentId && !listed.some((s) => s.id === studentId)) setStudentId('');
  }, [listed, studentId]);
  useEffect(() => {
    if (!studentId && bekleyenRef.current) return; // kayıtlı öğrenci bekleniyor: silinmez
    writeSaved(studentId);
  }, [studentId]);
  useEffect(() => {
    if (!odakOgrenci || !students.some((s) => s.id === odakOgrenci.id)) return;
    setMode('student');
    setClassFilter('all');
    konumlaRef.current = odakOgrenci.id; // Aşama 590
    setStudentId(odakOgrenci.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [odakOgrenci?.at]);
  const student = students.find((s) => s.id === studentId) || null;
  const studentClass = student ? classes.find((c) => c.id === student.classId) : undefined;
  // Aşama 165: Haftalık Plan bu öğrenciye kapalıysa eski planı görülür ama yeni görev eklenemez (veritabanı da reddeder)
  const bolumSurum = useOgrBolumSurum();
  const planKapali = useMemo(
    () => !!student && !ogrBolumOgrenciAcik('plan', student, (cid) => { const c = classes.find((x) => x.id === cid); return c ? c.kurumId || null : undefined; }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [student, classes, bolumSurum]
  );

  const todayStr = ymd(new Date());
  const [startDay, setStartDay] = useState<WeekStartDay>(readStartDay);
  const [weekStart, setWeekStart] = useState(() => weekStartOf(new Date(), readStartDay()));
  // Başlangıç günü değişince: gösterilen hafta bugünü içeriyorsa bugünden, yoksa mevcut başlangıçtan yeniden hesapla
  const changeStartDay = (v: WeekStartDay) => {
    setStartDay(v);
    writeStartDay(v);
    setWeekStart((ws) => {
      const anchor = todayStr >= ws && todayStr <= addDaysYmd(ws, 6) ? todayStr : ws;
      return weekStartOf(anchor, v);
    });
  };
  // Kayıtlı bir plana geç (başlangıç günü planınkine ayarlanır)
  const openWeek = (ws: string) => {
    const sd = weekStartDayOf(ws);
    setStartDay(sd);
    writeStartDay(sd);
    setWeekStart(ws);
  };

  // ---- plan ve kitaplar
  const [plan, setPlan] = useState<StudyPlan>({ header: null, items: [] });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [books, setBooks] = useState<StudentBook[]>([]);
  const seq = useRef(0);

  const reload = useCallback(
    async (quiet = false) => {
      if (!studentId || mode === 'class') return;
      const my = ++seq.current;
      if (!quiet) setLoading(true);
      try {
        const [p, b] = await Promise.all([loadPlan(studentId, weekStart), listBooks(studentId).catch(() => null)]);
        if (my !== seq.current) return;
        // Aşama 590: seçimden sonraki ilk okuma ve bu haftada görev yok → planın haftasına geç (başlangıç günü planınki olur)
        if (konumlaRef.current === studentId) {
          konumlaRef.current = '';
          if (!p.items.length) {
            const ws = await ogrenciPlanHaftasi(studentId, ymd(new Date()));
            if (my !== seq.current) return;
            if (ws && ws !== weekStart) {
              openWeek(ws); // yeni hafta yeniden okunur
              return;
            }
          }
        }
        setPlan(p);
        if (b) setBooks(b);
        setLoadError(null);
      } catch (e: any) {
        if (my !== seq.current) return;
        setLoadError(e?.message || 'Plan okunamadı.');
        setPlan({ header: null, items: [] });
      } finally {
        if (my === seq.current && !quiet) setLoading(false);
      }
    },
    [studentId, weekStart, mode]
  );
  useEffect(() => {
    setPlan({ header: null, items: [] });
    void reload();
  }, [reload]);
  // Seçili tarih aralığıyla çakışan, farklı günde başlayan kayıtlı planlar (ör. eski Pazartesi planları)
  const [overlaps, setOverlaps] = useState<PlanHeader[]>([]);
  useEffect(() => {
    let alive = true;
    setOverlaps([]);
    if (!studentId || mode === 'class') return;
    // Aşama 44 → 519: İÇİNDE GÖREV OLAN aynı tarihli planlar yalnız bilgi olarak gösterilir (engel değildir)
    Promise.all([findOverlappingPlans([studentId], weekStart), findPlanConflicts([studentId], weekStart)])
      .then(([list, conf]) => alive && setOverlaps(list.filter((h) => (conf[studentId] || []).includes(h.weekStart))))
      .catch(() => alive && setOverlaps([]));
    return () => {
      alive = false;
    };
  }, [studentId, weekStart, mode]);
  // Başka sekmeden dönünce (öğrenci "yaptım" işaretlemiş olabilir) tazele
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') void reload(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [reload]);
  // Aşama 277: açık duran ekranda da anlık (öğrenci işaretleyince ya da başka öğretmen görev ekleyince sessizce yenilenir)
  usePlanCanli(!!studentId && mode !== 'class', () => void reload(true), { ilgili: (id) => id === studentId });

  const setNotice = useBildirimKanali(); // Aşama 353: ortak bildirim
  // Aşama 353: süreyi ortak bildirim katmanı yönetir (başarı 4 sn, bilgi 6 sn, hata 10 sn)
  const say = (n: Notice, _ms?: number) => setNotice(n);

  // ---- görev ekleme / düzenleme
  const subjectOptions = useMemo(() => {
    const base = subjectsForLevel(classLevel(studentClass));
    let list = isAdmin || !mySubjects ? base : mySubjects;
    if (!isAdmin && mySubjects) list = Array.from(new Set(mySubjects));
    return list;
  }, [studentClass, isAdmin, mySubjects]);
  const [taskModal, setTaskModal] = useState<{ mode: 'add' | 'edit'; item?: PlanItem; day: number } | null>(null);
  const taskInitial: PlanItemDraft = taskModal?.item
    ? { day: taskModal.item.day, subject: taskModal.item.subject, book: taskModal.item.book, note: taskModal.item.note, questionCount: taskModal.item.questionCount }
    : { day: taskModal?.day ?? 0, subject: dataService.planVarsayilanDers(subjectOptions), book: '', note: '' };
  const subjectOptionsForModal = useMemo(
    () => (taskModal?.item && !subjectOptions.includes(taskModal.item.subject) ? [taskModal.item.subject, ...subjectOptions] : subjectOptions),
    [taskModal, subjectOptions]
  );

  const saveTask = async (draft: PlanItemDraft, keepOpen: boolean, days: number[] = [draft.day]) => {
    if (!student) return;
    // Kitap öğrencinin listesinde yoksa eklenir (sonraki planlarda açılır listede çıkar)
    if (draft.book) {
      const known = books.some((b) => b.title.toLocaleLowerCase('tr-TR') === draft.book.toLocaleLowerCase('tr-TR'));
      if (!known) {
        try {
          const nb = await addBook(student.id, draft.book, draft.subject, books);
          setBooks((prev) => (prev.some((x) => x.id === nb.id) ? prev : [...prev, nb].sort((a, b) => a.title.localeCompare(b.title, 'tr'))));
        } catch {
          /* kitap listesine yazılamazsa görev yine kaydedilir */
        }
      }
    }
    if (taskModal?.mode === 'edit' && taskModal.item) {
      const updated = await updatePlanItem(taskModal.item.id, draft);
      setPlan((p) => ({ ...p, items: p.items.map((i) => (i.id === updated.id ? { ...updated, doneAt: i.doneAt } : i)) }));
      setTaskModal(null);
      say({ tone: 'success', text: 'Görev güncellendi.' }, 3000);
      autoSync();
      return;
    }
    // Aşama 519: seçilen her güne ayrı görev; kitap ve eşitleme bir kez
    const created: PlanItem[] = [];
    try {
      for (const d of days) {
        const position = plan.items.filter((i) => i.day === d).reduce((m, i) => Math.max(m, i.position + 1), 0);
        created.push(await addPlanItem(student.id, weekStart, { ...draft, day: d }, position, teacherName));
      }
    } catch (e: any) {
      if (!created.length) throw e;
      throw new SaveDaysError(created.length, e?.message || 'Görev kaydedilemedi.');
    } finally {
      if (created.length) {
        setPlan((p) => ({
          header: p.header || { id: `plan-${student.id}-${weekStart}`, studentId: student.id, weekStart, sentAt: null, sentByName: '', weekStartDay: weekStartDayOf(weekStart) },
          items: [...p.items, ...created],
        }));
        autoSync();
      }
    }
    if (keepOpen) setTaskModal((m) => (m ? { ...m, day: draft.day } : m));
    else {
      setTaskModal(null);
      say({ tone: 'success', text: days.length > 1 ? `Görev ${days.length} güne eklendi.` : 'Görev eklendi.' }, 3000);
    }
  };

  // ---- Aşama 53: gönderilmiş planda yapılan her değişiklik öğrencinin Soru Kaydet bölümüne ve
  //      gün gün soru hedefine KENDİLİĞİNDEN işlenir ("Planı yenile"ye basmak gerekmez).
  const autoSync = () => {
    if (!student || !(plan.header?.sentAt || plan.header?.anySentAt)) return; // Aşama 164: planda gönderilmiş görev varsa
    const st = student;
    const ws = weekStart;
    void syncSentPlan(st, ws, canSubject, true)
      .then((r) => {
        if (r) say({ tone: 'info', text: `Değişiklik ${st.name} adlı öğrencinin Soru Kaydet bölümüne de işlendi.` }, 3500);
      })
      .catch((e: any) => say({ tone: 'warning', text: `Görev kaydedildi ama Soru Kaydet'e işlenemedi${e?.message ? ` (${e.message})` : ''}. "Planı yenile" ile tekrar deneyin.` }, 8000));
  };
  /** Plan geri çekilince / silinince öğrencinin Soru Kaydet'indeki bu haftanın plan konuları ve hedefleri kaldırılır */
  const clearTransfer = async (st: Student, ws: string) => {
    try {
      const p = await loadPlan(st.id, ws);
      // Aşama 164: yalnız hâlâ gönderilmiş görevler aktarılır (süzme aktarımın içinde); başka öğretmenin gönderilmiş görevi kalır
      await transferPlanTopicsToQuestionEntry({ student: st, weekStart: ws, items: p.items, canSubject });
    } catch {
      /* temizlenemezse sonraki gönderimde düzelir */
    }
  };

  const [deleteItem, setDeleteItem] = useState<PlanItem | null>(null);
  // Aşama 306: "Geri al" sonradan bittiğinde ekranın hâlâ aynı plan olup olmadığını bilmek için
  const acikPlan = useRef({ sid: studentId, ws: weekStart });
  acikPlan.current = { sid: studentId, ws: weekStart };
  const confirmDeleteItem = async () => {
    const it = deleteItem;
    setDeleteItem(null);
    if (!it) return;
    try {
      await deletePlanItem(it.id);
      setPlan((p) => ({ ...p, items: p.items.filter((i) => i.id !== it.id) }));
      // Aşama 306: öğrencinin görmediği görevde "Geri al" çubuğu çıkar (bildirim yerine)
      //   Gönderilmiş görev öğrencinin Soru Kaydet'ine de işlendiği için geri alınamaz; geri alınan görev aynı gün ve
      //   sıraya, gönderilmemiş olarak yeniden eklenir.
      if (!it.doneAt && !it.sentAt && !it.mailedAt) {
        const taslak = { day: it.day, subject: it.subject, book: it.book, note: it.note, questionCount: it.questionCount };
        geriAlGoster('Görev silindi', async () => {
          const yeni = await addPlanItem(it.studentId, it.weekStart, taslak, it.position, it.createdByName);
          // Bu arada başka öğrenci ya da haftaya geçildiyse ekrana yazılmaz (o plan açılınca zaten okunur)
          if (acikPlan.current.sid !== yeni.studentId || acikPlan.current.ws !== yeni.weekStart) return;
          // Aynı gün ve sıradaki yerine konur (sıralama kararlı: aynı sıradakilerin düzeni bozulmaz)
          setPlan((p) =>
            p.items.some((i) => i.id === yeni.id) ? p : { ...p, items: [...p.items, yeni].sort((a, b) => a.day - b.day || a.position - b.position) }
          );
        });
      } else say({ tone: 'success', text: 'Görev silindi.' }, 3000);
      autoSync();
    } catch (e: any) {
      say({ tone: 'danger', text: e?.message || 'Görev silinemedi.' });
    }
  };

  // ---- gönder / geri çek / sil
  const sent = !!plan.header?.sentAt; // Aşama 164: BENİM görevlerim gönderildi mi
  const myCount = plan.items.filter((i) => !i.kaynakGorev && (isMine ? isMine(i) : canSubject(i.subject))).length; // Aşama 691: sınıf planı görevi burada gönderilmez
  // Aşama 691: gönderilmiş plana sonradan eklenen görev Gönder'e kadar taslak (Mustafa, 14 Ara)
  const taslakSay = plan.items.filter((i) => !i.kaynakGorev && !i.sentAt && (isMine ? isMine(i) : canSubject(i.subject))).length;
  const canUnsend = sent || (canUnsendAll && !!plan.header?.anySentAt);
  // Aşama 39: ekranda gösterilen görevler (öğretmen: yalnızca kendi branşı). İşlemler tam listeyle yapılır.
  const shownItems = restricted ? plan.items.filter((i) => canSubject(i.subject)) : plan.items;
  const doneCount = shownItems.filter((i) => i.doneAt).length;
  const [busy, setBusy] = useState(false);
  // Aşama 22: gönderme penceresi (uygulama + isteğe bağlı e-posta / WhatsApp)
  const [sonucAcik, setSonucAcik] = useState(false); // Aşama 546: plan sonucunu elle gönder
  const [sendModal, setSendModal] = useState<{ students: Student[]; kind: PlanGroupKind; classId?: string; weekStart: string; title?: string } | null>(null);
  const doSend = () => {
    if (!student || busy) return;
    setSendModal({ students: [student], kind: 'student', weekStart });
  };
  // Aşama 164: geri çekme penceresi (yöneticide "Yalnız benimkiler / Planın tamamı")
  const [unsendOpen, setUnsendOpen] = useState(false);
  const doUnsend = () => {
    if (student && !busy) setUnsendOpen(true);
  };
  const [confirmClear, setConfirmClear] = useState(false);
  const doClear = async () => {
    setConfirmClear(false);
    if (!student) return;
    try {
      // Önce kendi yetkisindeki görevleri siler; yönetici planın tamamını siler.
      // Aşama 45: planda başka öğretmenlerin (görünmeyen) görevleri varsa plan bütünüyle silinemez;
      // o zaman yalnızca bu öğretmenin görevleri silinir.
      // Aşama 538: sınıf planından gelen görevler burada silinmez (sınıf planından yönetilir)
      const mine = plan.items.filter((x) => canSubject(x.subject) && !x.kaynakGorev);
      let whole = false;
      if (plan.items.every((i) => !i.kaynakGorev) && (isAdmin || plan.items.every((i) => canSubject(i.subject)))) {
        try {
          await deletePlan(student.id, weekStart);
          whole = true;
        } catch (err) {
          if (!mine.length) throw err;
        }
      }
      if (!whole) for (const i of mine) await deletePlanItem(i.id);
      await clearTransfer(student, weekStart); // Aşama 53: silinen görevler Soru Kaydet'ten de kalkar
      await reload(true);
      say({ tone: 'success', text: 'Plan temizlendi.' }, 3000);
    } catch (e: any) {
      say({ tone: 'danger', text: e?.message || 'Plan silinemedi.' });
    }
  };

  // ---- dışa aktarma
  const exportCtx = () => ({ studentName: student?.name || '', className: student?.className || studentClass?.name, weekStart, items: shownItems, showStatus: sent });
  const doExport = async (kind: 'pdf' | 'excel') => {
    if (!student || !shownItems.length || busy) return;
    setBusy(true);
    try {
      const mod = await import('../../lib/studyPlanExport');
      if (kind === 'pdf') await mod.downloadPlanPdf(exportCtx());
      else await mod.downloadPlanExcel(exportCtx());
    } catch (e: any) {
      say({ tone: 'danger', text: `Dosya hazırlanamadı. ${e?.message || ''}`.trim() });
    } finally {
      setBusy(false);
    }
  };

  // Aşama 52: "Soru Kaydet'e aktar" düğmesi kaldırıldı. Görevler "Öğrenciye ödev olarak gönder" ve "Planı yenile"
  //           sırasında öğrencinin Soru Kaydet bölümüne (Çalışılan Konu / Test + gün gün soru hedefi) otomatik aktarılır.

  // ---- Aşama 36: Planı yenile — gönderildikten sonra yapılan değişiklikler öğrenciye ve Soru Kaydet'e yeniden gider
  const doRefresh = async () => {
    if (!student || busy) return;
    setBusy(true);
    try {
      // Aşama 164: yalnız benim görevlerim; aktarım güncel (gönderilmiş) görevlerle yapılır
      await setPlanItemsSent([student.id], weekStart, true);
      void dataService.syncPlanWeekStarts(); // Aşama 43
      const r = (await syncSentPlan(student, weekStart, canSubject, true)) || { subjects: [] as string[], questionTotal: 0, manualKept: [] as string[] };
      await reload(true);
      say(
        {
          tone: 'success',
          text: `Görevleriniz ${student.name} adlı öğrenciye yeniden gönderildi${r.subjects.length ? `; ${r.subjects.join(', ')} görevleri Soru Kaydet'e aktarıldı` : ''}.${r.questionTotal ? ` Soru hedefi olarak ${r.questionTotal} soru aktarıldı.` : ''}${r.manualKept.length ? ` ${r.manualKept.join(', ')}: elle verdiğiniz soru hedefi korundu.` : ''}`,
        },
        6000
      );
    } catch (e: any) {
      say({ tone: 'danger', text: e?.message || 'Plan yenilenemedi.' });
    } finally {
      setBusy(false);
    }
  };

  // ---- başkalarına uygula
  const [applyOpen, setApplyOpen] = useState(false);
  // Aşama 590: Planlarım › Yeniden Kullan (öğrenci planı): plan yüklenince uygulama penceresi açılır
  const uygulaBekleRef = useRef('');
  useEffect(() => {
    const k = uygulaBekleRef.current;
    if (!k || loading || !shownItems.length) return;
    const it = shownItems[0];
    if (`${it.studentId}|${it.weekStart}` !== k) return;
    uygulaBekleRef.current = '';
    setApplyOpen(true);
  }, [loading, shownItems]);
  const [booksOpen, setBooksOpen] = useState(false);
  // Aşama 670: yapılmayan kitap görevleri (yoksa düğme hiç görünmez; araç çubuğu eskisi gibi)
  // Aşama 779: kitap görevleriyle sınırlı değil; Seç › Aktar seçilen görevlerle açar (secimden)
  const [aktarAcik, setAktarAcik] = useState<false | { secimden: string[] | null }>(false);
  const aktarilacak = useMemo(() => yapilmayanGorevler(plan.items, canSubject), [plan.items, canSubject]);

  // Aşama 593: öğrenci planında ileri / geri: o haftanın planı (başlangıç günü farklı olsa da) açılır, başlangıç günü
  // planınkine geçer; plan yoksa düz bir hafta. Hızlı art arda basışta en son basışın sonucu geçerli olur.
  const kaydirSira = useRef(0);
  const kaydirHedef = useRef<string | null>(null);
  const shiftWeek = (delta: number) => {
    if (mode !== 'student' || !studentId) return setWeekStart((w) => addDaysYmd(w, delta * 7));
    const yon: 1 | -1 = delta > 0 ? 1 : -1;
    const simdiki = kaydirHedef.current || weekStart;
    const duz = addDaysYmd(simdiki, 7 * yon);
    kaydirHedef.current = duz;
    const my = ++kaydirSira.current;
    void ogrenciYondekiPlanHaftasi(studentId, simdiki, yon).then((ws) => {
      if (my !== kaydirSira.current) return;
      kaydirHedef.current = null;
      if (ws) openWeek(ws);
      else setWeekStart(duz);
    });
  };
  const thisWeek = weekStartOf(new Date(), startDay);

  if (!students.length) {
    return (
      <Panel id="study-plan">
        <EmptyState icon={Users} title="Plan hazırlanacak öğrenci yok" description="Önce öğrenci eklenmeli ya da size öğrenci/sınıf yetkisi verilmeli." />
      </Panel>
    );
  }

  // Aşama 531: görev kartı (düzenleyicinin Görevler sekmesi)
  const gorevKarti = (it: PlanItem) => {
    const editable = canSubject(it.subject) && !it.kaynakGorev; // Aşama 538: sınıf planındaki görev sınıf planından değişir
    return (
      // Aşama 637: kart solunda ders renginde ince şerit; "Yaptı" alt satıra indi (ders adı artık kesilmiyor: "Matema…")
      // Aşama 779: öğrencinin yaptığı görev gri (ders rengi çekilir; yapılan / yapılmayan plan üzerinden ayırt edilir)
      <article
        key={it.id}
        data-plan-item={it.id}
        data-subject={it.subject}
        data-yapildi={it.doneAt ? '1' : undefined}
        className={cx('ders-serit rounded-xl border border-line p-2.5 pl-3 space-y-1.5', it.doneAt ? 'bg-surface-2' : 'bg-surface')}
        style={it.doneAt ? undefined : dersStil(it.subject)}
      >
        <div className="flex items-start justify-between gap-2">
          <span className={cx('inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-bold min-w-0 truncate', subjectTone())} title={it.subject}>{it.subject}</span>
          <span className="flex items-center gap-0.5 shrink-0">
            {editable && (
              <>
                <button type="button" aria-label="Görevi düzenle" title="Düzenle" data-edit className="ui-btn-mini" onClick={() => setTaskModal({ mode: 'edit', item: it, day: it.day })}>
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button type="button" aria-label="Görevi sil" title="Sil" data-delete className="ui-btn-mini ui-btn-mini-danger" onClick={() => setDeleteItem(it)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </span>
        </div>
        {sent && !it.sentAt && !it.kaynakGorev && (
          <span className="ui-chip ui-chip-neutral !text-2xs !leading-4" data-taslak>
            Taslak
          </span>
        )}
        {it.book && (
          <p className="flex items-start gap-1.5 text-xs font-semibold text-fg">
            <BookOpen className="w-3.5 h-3.5 shrink-0 mt-px text-muted" />
            <span className="min-w-0 break-words">{it.book}</span>
          </p>
        )}
        {it.note && <p className="text-xs text-fg-2 whitespace-pre-wrap break-words">{it.note}</p>}
        {(it.questionCount > 0 || it.doneAt) && (
          <div className="flex items-center justify-between gap-2">
            {it.questionCount > 0 ? (
              <p className="ders-cip inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums" data-plan-qcount>
                {it.questionCount} soru
              </p>
            ) : (
              <span />
            )}
            {it.doneAt && (
              <span className="inline-flex items-center gap-0.5 text-2xs font-bold text-muted" data-done title="Öğrenci yaptı olarak işaretledi">
                <Check className="w-3 h-3" /> Yaptı
              </span>
            )}
          </div>
        )}
        {(it.createdByName || it.kaynakGorev) && (
          <p className="text-2xs text-subtle" data-sinif-plani={it.kaynakGorev ? '1' : undefined}>
            {[it.kaynakGorev ? 'Sınıf Planı' : '', it.createdByName].filter(Boolean).join(' · ')}
          </p>
        )}
      </article>
    );
  };
  // Aşama 531: Soru Hedefi ızgarası — hücre = o gün o dersin görevinin soru sayısı (tek kaynak: görev)
  const soruYaz = async (subject: string, day: number, n: number, mevcut: { key: string } | null) => {
    if (!student) return;
    if (mevcut) {
      const it = plan.items.find((i) => i.id === mevcut.key);
      if (!it) return;
      if (n <= 0 && !it.book && !it.note) {
        await deletePlanItem(it.id);
        setPlan((p) => ({ ...p, items: p.items.filter((i) => i.id !== it.id) }));
      } else {
        const u = await updatePlanItem(it.id, { day: it.day, subject: it.subject, book: it.book, note: it.note, questionCount: n });
        setPlan((p) => ({ ...p, items: p.items.map((i) => (i.id === u.id ? { ...u, doneAt: i.doneAt } : i)) }));
      }
    } else {
      if (n <= 0) return;
      const position = plan.items.filter((i) => i.day === day).reduce((m, i) => Math.max(m, i.position + 1), 0);
      const c = await addPlanItem(student.id, weekStart, { day, subject, book: '', note: '', questionCount: n }, position, teacherName);
      setPlan((p) => ({
        header: p.header || { id: `plan-${student.id}-${weekStart}`, studentId: student.id, weekStart, sentAt: null, sentByName: '', weekStartDay: weekStartDayOf(weekStart) },
        items: [...p.items, c],
      }));
    }
    autoSync();
  };


  // ---- Aşama 779: sürükle-bırak ile gün değiştir (gün sonuna eklenir; "Yaptı" işareti korunur)
  const gorevTasi = async (key: string, day: number) => {
    const it = plan.items.find((i) => i.id === key);
    if (!it || it.day === day) return;
    try {
      const u = await updatePlanItem(it.id, { day, subject: it.subject, book: it.book, note: it.note, questionCount: it.questionCount });
      const position = plan.items.filter((i) => i.day === day && i.id !== it.id).reduce((m, i) => Math.max(m, i.position + 1), 0);
      setPlan((p) => ({ ...p, items: p.items.map((i) => (i.id === u.id ? { ...u, doneAt: i.doneAt, position } : i)) }));
      say({ tone: 'success', text: `Görev ${planDayName(weekStart, day)} gününe taşındı.` }, 2500);
      autoSync();
    } catch (e: any) {
      say({ tone: 'danger', text: e?.message || 'Görev taşınamadı.' });
    }
  };
  // ---- Aşama 779: Seç › Sil (yalnız yetkili olduğum görevler seçilebilir)
  const topluSil = async (keys: string[]) => {
    const n = await deletePlanItems(keys);
    const silinen = new Set(keys);
    setPlan((p) => ({ ...p, items: p.items.filter((i) => !silinen.has(i.id)) }));
    say({ tone: 'success', text: `${n} görev silindi.` }, 3000);
    autoSync();
  };
  // ---- Aşama 779: Seç › Toplu Düzenle: boş bırakılan alan her görevde kendi değerinde kalır
  const topluDuzenle = async (keys: string[], d: TopluDegisim) => {
    const list = plan.items.filter((i) => keys.includes(i.id));
    const guncel: PlanItem[] = [];
    let hata = '';
    for (let i = 0; i < list.length; i += 6) {
      const sonuc = await Promise.allSettled(
        list.slice(i, i + 6).map((it) =>
          updatePlanItem(it.id, {
            day: it.day,
            subject: d.subject ?? it.subject,
            book: d.book ?? it.book,
            note: d.note ?? it.note,
            questionCount: d.questionCount ?? it.questionCount,
          })
        )
      );
      for (const r of sonuc) {
        if (r.status === 'fulfilled') guncel.push(r.value);
        else hata = hata || r.reason?.message || 'Görev güncellenemedi.';
      }
    }
    const yeni = new Map(guncel.map((u) => [u.id, u]));
    setPlan((p) => ({ ...p, items: p.items.map((i) => (yeni.has(i.id) ? { ...yeni.get(i.id)!, doneAt: i.doneAt } : i)) }));
    if (guncel.length) autoSync();
    if (hata) throw new Error(guncel.length ? `${guncel.length} görev güncellendi; ${list.length - guncel.length} görev güncellenemedi (${hata})` : hata);
    say({ tone: 'success', text: `${guncel.length} görev güncellendi.` }, 3000);
  };

  // Hafta + işlem paneli: öğrenci ve sınıf görünümü sağ sütuna kendi durum/işlem düğmelerini verir.
  const renderWeekNav = (slots: PlanWeekBarSlots = {}) => (
    <StudyPlanWeekBar
      weekStart={weekStart}
      thisWeek={thisWeek}
      startDay={startDay}
      onShift={shiftWeek}
      onToday={() => setWeekStart(weekStartOf(new Date(), startDay))}
      onPickDate={(d) => setWeekStart(weekStartOf(d, startDay))}
      onStartDayChange={changeStartDay}
      {...slots}
    />
  );
  const modeSwitch = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold text-muted">Kime:</span>
      <Segmented
        size="sm"
        value={mode}
        onChange={(v) => {
          if (v === 'student' && studentId) konumlaRef.current = studentId; // Aşama 590
          setMode(v);
        }}
        items={[
          { value: 'student', label: 'Öğrenci', icon: UserIcon, id: 'plan-mode-student' },
          { value: 'class', label: 'Sınıf', icon: School, id: 'plan-mode-class' },
          { value: 'liste', label: 'Planlarım', icon: History, id: 'plan-mode-liste' }, // Aşama 520
        ]}
      />
      {mode !== 'liste' && (
        <span className="text-xs text-muted hidden sm:inline">
          {mode === 'class' ? 'Plan bir kez yazılır, sınıflara atanır.' : 'Tek öğrenci ya da işaretlenen öğrencilerin ortak planı.'}
        </span>
      )}
    </div>
  );

  // Aşama 670: tiklenen öğrencilere ortak plan. Plan tek kayıttır: görev ekle/sil hepsine veritabanında aynı anda yansır,
  // öğrenci sonradan Ata ile eklenir/çıkarılır. Plan sınıf ekranında (aynı düzenleyici) açılır.
  const ortakPlanAc = async (ids: string[], kapat: () => void) => {
    if (ids.length < 2 || ortakBusy) return;
    setOrtakBusy(true);
    try {
      const p = await planOlustur(weekStart, `Ortak Plan (${ids.length} Öğrenci)`, []);
      try {
        await planAta(p, { siniflar: [], ekle: ids, cikar: [] });
      } catch (e) {
        await planSil(p.id).catch(() => undefined); // yarım plan kalmasın
        throw e;
      }
      kapat();
      setIsaretli([]);
      planiAcIste(p.id, false);
      setMode('class');
    } catch (e: any) {
      say({ tone: 'danger', text: e?.message || 'Ortak plan açılamadı.' });
    } finally {
      setOrtakBusy(false);
    }
  };
  // Aşama 520: Haftalık Planlarım → Aç / Yeniden Kullan sınıf planını o hafta o sınıfla açar
  // Aşama 590: öğrenci planı da açılır (öğrenci + hafta seçili); Yeniden Kullan → "Başkalarına / başka haftaya uygula"
  const planlarimdanAc = (r: PlanOzeti, kopyala: boolean) => {
    if (r.tur === 'ogrenci' || r.tur === 'sinif_ogrenci') { // Aşama 590b: gönderilmiş sınıf planının öğrencisi de öğrenci ekranında açılır
      konumlaRef.current = '';
      setClassFilter('all');
      setStudentId(r.studentId);
      uygulaBekleRef.current = kopyala && r.tur === 'ogrenci' ? `${r.studentId}|${r.weekStart}` : '';
      openWeek(r.weekStart);
      setMode('student');
      return;
    }
    planiAcIste(r.id, kopyala); // Aşama 538
    openWeek(r.weekStart);
    setMode('class');
  };
  // Aşama 591: Planlarım'dan seçilen planları sil. Sınıf planı tek kayıt (öğrencilerden veritabanı kaldırır);
  // öğrenci planında yalnız benim görevlerim. Gönderilmiş görev silindiyse Soru Kaydet aktarımı yeniden eşitlenir.
  const planlarimdanSil = async (secilen: PlanOzeti[]) => {
    const sinif = secilen.filter((r) => r.tur === 'sinif');
    const ogr = secilen.filter((r) => r.tur === 'ogrenci');
    let hataSay = 0;
    let silinenPlan = 0;
    for (const r of sinif) {
      try {
        await planSil(r.id);
        silinenPlan++;
      } catch {
        hataSay++;
      }
    }
    try {
      if (ogr.length) {
        const sonuc = await benimOgrenciPlanlariniSil(ogr.map((r) => ({ planId: r.id, studentId: r.studentId, weekStart: r.weekStart })));
        if (sonuc.silinen) silinenPlan += ogr.length;
        else hataSay += ogr.length; // hiçbir görev silinmedi: yetki yok ya da zaten silinmiş
        const haftaya = new Map<string, Student[]>();
        for (const g of sonuc.gonderilmis) {
          const st = students.find((x) => x.id === g.studentId);
          if (st) haftaya.set(g.weekStart, [...(haftaya.get(g.weekStart) || []), st]);
        }
        for (const [ws, list] of haftaya) await transferPlansForStudents(list, ws, canSubject, undefined, true);
      }
      if (sinif.some((r) => r.gonderildiAt)) void dataService.syncQuestionTargetsFromSupabase(true).catch(() => undefined);
    } catch (e: any) {
      say({ tone: 'danger', text: e?.message || 'Planlar silinemedi.' });
      return;
    }
    say(
      hataSay
        ? { tone: 'warning', text: `${silinenPlan} plan silindi; ${hataSay} plan silinemedi (yetkiniz yok ya da zaten silinmiş).` }
        : { tone: 'success', text: `${silinenPlan} plan silindi.` }
    );
  };
  // Aşama 592: Planlarım › Taslaklar'dan seçilenleri ödev olarak gönder. Sınıf planı: planGonder (öğrencilere veritabanı
  // yansıtır, hedefler tazelenir). Öğrenci planı: yalnız benim görevlerim (setPlanItemsSent, hafta başına tek çağrı) +
  // Soru Kaydet aktarımı (Gönder penceresiyle aynı yol). E-posta / WhatsApp gitmez.
  const planlarimdanGonder = async (secilen: PlanOzeti[]) => {
    const sinif = secilen.filter((r) => r.tur === 'sinif' && !r.gonderildiAt);
    const ogr = secilen.filter((r) => r.tur === 'ogrenci' && !r.gonderildiAt);
    let tamam = 0;
    let hataSay = 0;
    for (const r of sinif) {
      try {
        await planGonder(r.id, true);
        tamam++;
      } catch {
        hataSay++;
      }
    }
    if (sinif.length) void dataService.syncQuestionTargetsFromSupabase(true).catch(() => undefined);
    const haftaya = new Map<string, string[]>();
    for (const r of ogr) haftaya.set(r.weekStart, [...(haftaya.get(r.weekStart) || []), r.studentId]);
    for (const [ws, ids] of haftaya) {
      try {
        const degisen = await setPlanItemsSent(ids, ws, true);
        const gonderilen = ids.filter((id) => (degisen[id] || 0) > 0);
        tamam += gonderilen.length;
        hataSay += ids.length - gonderilen.length;
        const list = students.filter((s) => gonderilen.includes(s.id));
        if (list.length) await transferPlansForStudents(list, ws, canSubject);
      } catch {
        hataSay += ids.length;
      }
    }
    if (ogr.length) void dataService.syncPlanWeekStarts();
    say(
      hataSay
        ? { tone: 'warning', text: `${tamam} plan gönderildi; ${hataSay} plan gönderilemedi (yetkiniz yok, plan bölümü kapalı ya da zaten gönderilmiş).` }
        : { tone: 'success', text: `${tamam} plan öğrencilere gönderildi.` }
    );
  };
  if (mode === 'liste') {
    return (
      <div id="study-plan" className="space-y-4">
        <div className="ui-card ui-card-pad">{modeSwitch}</div>
        <HaftalikPlanlarim onAc={planlarimdanAc} ogrenciVar={(id) => students.some((s) => s.id === id)} students={students} onSil={planlarimdanSil} onGonder={planlarimdanGonder} />
      </div>
    );
  }
  if (mode === 'class') {
    return <SinifPlani students={students} classes={classes} weekStart={weekStart} onWeekChange={openWeek} weekNav={renderWeekNav} modeSwitch={modeSwitch} kocluk={kocluk} />;
  }

  return (
    <div id="study-plan" className="space-y-4">
      {/* Üst çubuk: öğrenci + hafta */}
      <div className="ui-card ui-card-pad space-y-4">
        {modeSwitch}
        {/* Aşama 60: Sınıf ve Öğrenci kutuları eşit boyda, yazıyla orantılı */}
        <div className="flex flex-wrap items-end gap-3">
          <div className={PICKER_BOX_CLS}>
            <FieldLabel htmlFor="plan-class-filter">Sınıf</FieldLabel>
            <SelectBox id="plan-class-filter" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="all">Tüm sınıflar</option>
              {classOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectBox>
          </div>
          <div className={PICKER_BOX_CLS}>
            <FieldLabel htmlFor="plan-student">Öğrenci</FieldLabel>
            <StudentSearchSelect
              id="plan-student"
              students={listed}
              value={studentId}
              onChange={ogrenciSec}
              placeholder="Öğrenci seçiniz"
              className={PICKER_CTRL_CLS}
              showClass={classFilter === 'all'}
              isaretli={isaretli}
              onIsaretliChange={setIsaretli}
              isaretliIslem={(ids, kapat) => (
                <button
                  type="button"
                  id="plan-ortak-ac"
                  className="ui-btn ui-btn-primary ui-btn-sm"
                  disabled={ids.length < 2 || ortakBusy}
                  title={ids.length < 2 ? 'Ortak plan için en az iki öğrenci işaretleyin' : undefined}
                  onClick={() => void ortakPlanAc(ids, kapat)}
                >
                  <Users className="w-3.5 h-3.5" /> {ortakBusy ? 'Açılıyor…' : 'Ortak Plan Aç'}
                </button>
              )}
            />
          </div>
        </div>
        {renderWeekNav({
          status: (
            <div className="flex flex-wrap items-center gap-2" id="plan-status">
              {planKapali && (
                <span className="ui-chip ui-chip-warning" id="plan-ogr-kapali" title="Yönetim › Açık bölümler › Öğrenci bölümlerinden açılabilir">
                  <Lock className="w-3.5 h-3.5" /> Haftalık plan bu öğrenciye kapalı
                </span>
              )}
              {sent ? (
                <span className="ui-chip ui-chip-success" id="plan-status-sent">
                  <Check className="w-3.5 h-3.5" /> Görevleriniz öğrenciye gönderildi
                </span>
              ) : (
                <span className="ui-chip ui-chip-neutral" id="plan-status-draft">
                  {myCount ? 'Taslak · öğrenci görevlerinizi henüz görmüyor' : 'Bu hafta sizin göreviniz yok'}
                </span>
              )}
              {sent && plan.header?.mailedAt && (
                <span className="ui-chip ui-chip-info" id="plan-status-mailed" title="Planın son gününden sonraki sabah 08:00'de size sonuç e-postası gelir" /* Aşama 779 */>
                  E-postayla gönderildi
                </span>
              )}
              {sent && shownItems.length > 0 && (
                <span className="ui-chip ui-chip-info" id="plan-progress">
                  {doneCount} / {shownItems.length} görev yapıldı
                </span>
              )}
              <span className="text-xs text-muted">{shownItems.length} görev</span>
            </div>
          ),
          statusEnd:
            shownItems.length > 0 ? (
              <button type="button" id="plan-clear" className="ui-btn ui-btn-ghost ui-btn-sm text-danger-fg" onClick={() => setConfirmClear(true)}>
                <Trash2 className="w-3.5 h-3.5" /> Planı temizle
              </button>
            ) : null,
          primary: sent ? (
            <>
              <button
                type="button"
                id="plan-refresh"
                className={cx(planMainBtnCls, taslakSay ? 'ui-btn-primary' : 'ui-btn-secondary')}
                disabled={busy || shownItems.length === 0}
                onClick={doRefresh}
                title="Taslaktaki yeni görevleri ve gönderdikten sonra yaptığınız değişiklikleri öğrenciye ve Soru Kaydet bölümüne gönderir"
              >
                {taslakSay ? (
                  <>
                    <Send className="w-4 h-4 shrink-0" /> Yeni Görevleri Gönder ({taslakSay})
                  </>
                ) : (
                  <>
                    <RefreshCw className={cx('w-4 h-4 shrink-0', busy && 'animate-spin')} /> Planı yenile
                  </>
                )}
              </button>
              <button
                type="button"
                id="plan-resend"
                className={cx(planMainBtnCls, 'ui-btn-secondary')}
                disabled={busy}
                onClick={() => student && setSendModal({ students: [student], kind: 'student', weekStart, title: 'E-posta / WhatsApp ile gönder' })}
              >
                <Send className="w-4 h-4 shrink-0" /> E-posta / WhatsApp
              </button>
              {/* Aşama 546: 20:00 sonuç raporu gitmediyse ya da beklemeden öğretmen kendisi gönderir */}
              <button
                type="button"
                id="plan-sonuc"
                className={cx(planMainBtnCls, 'ui-btn-secondary')}
                disabled={busy || !student}
                onClick={() => setSonucAcik(true)}
                title="Yapılan / yapılmayan görev özetini şimdi size ve isterseniz veliye e-postayla gönderir"
              >
                <MailCheck className="w-4 h-4 shrink-0" /> Sonucu gönder
              </button>
              <button type="button" id="plan-unsend" className={cx(planMainBtnCls, 'ui-btn-secondary')} disabled={busy} onClick={doUnsend}>
                <Undo2 className="w-4 h-4 shrink-0" /> Geri çek
              </button>
            </>
          ) : (
            <>
              <button type="button" id="plan-send" className={cx(planMainBtnCls, 'ui-btn-primary')} disabled={busy || myCount === 0} onClick={doSend}>
                <Send className="w-4 h-4 shrink-0" /> Planı öğrenciye gönder {/* Aşama 713 (B17-01): "ödev" sözü Ödevler bölümüyle karışıyordu */}
              </button>
              {canUnsend && (
                <button type="button" id="plan-unsend" className={cx(planMainBtnCls, 'ui-btn-secondary')} disabled={busy} onClick={doUnsend}>
                  <Undo2 className="w-4 h-4 shrink-0" /> Geri çek
                </button>
              )}
            </>
          ),
          actions: (
            <>
              <button type="button" id="plan-pdf" className={cx(planTileCls, 'w-[4.5rem]')} /* Aşama 619: PDF ve Excel eşit ve küçük (618'de 96 px'e büyümüştü) */ disabled={busy || shownItems.length === 0} onClick={() => doExport('pdf')}>
                <FileText className="text-danger-fg" /> PDF
              </button>
              <button type="button" id="plan-excel" className={cx(planTileCls, 'w-[4.5rem]')} disabled={busy || shownItems.length === 0} onClick={() => doExport('excel')}>
                <FileSpreadsheet className="text-success-fg" /> Excel
              </button>
              <button type="button" id="plan-apply" className={planTileCls} disabled={shownItems.length === 0} onClick={() => setApplyOpen(true)}>
                <Copy className="text-info-fg" /> Başkalarına / başka haftaya uygula
              </button>
              {aktarilacak.length > 0 && dataService.canEditPlans() && (
                <button type="button" id="plan-kitap-aktar-ac" className={planTileCls} onClick={() => setAktarAcik({ secimden: null })} title="Gönderilmiş ve yapılmamış görevlerden seçtiklerinizi başka haftaya ekler">
                  <CalendarPlus className="text-warning-fg" /> Yapılmayanları Aktar
                  <span className="ui-chip ui-chip-brand px-1.5 py-0 text-2xs leading-4">{aktarilacak.length}</span>
                </button>
              )}
              <button type="button" id="plan-books" className={planTileCls} onClick={() => setBooksOpen(true)} aria-label={`Kitaplar (${books.filter(ownBook).length})`}>
                <Library className="text-brand-fg" /> Kitaplar
                <span className="ui-chip ui-chip-brand px-1.5 py-0 text-2xs leading-4">{books.filter(ownBook).length}</span>
              </button>
            </>
          ),
          footer:
            (student && !student.auth_user_id && !student.hesapBilinmiyor) || sent ? (
              <div className="space-y-1">
                {student && !student.auth_user_id && !student.hesapBilinmiyor /* Aşama 695 */ && (
                  <p className="flex items-start gap-1 text-xs text-warning-fg font-semibold" id="plan-no-account">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" /> Bu öğrencinin giriş hesabı görünmüyor; PDF/Excel ile verebilirsiniz.
                  </p>
                )}
                {sent && <p className="text-xs text-muted">Gönderilmiş görevdeki değişiklik öğrencide anında görünür; yeni eklediğiniz görev siz gönderene kadar taslak kalır.</p>}
              </div>
            ) : null,
        })}
        {overlaps.length > 0 && (
          <div id="plan-overlaps" role="status" className="flex flex-wrap items-center gap-2 text-xs rounded-xl bg-surface-2 text-fg-2 px-3 py-2" title="Aynı tarihli görevler öğrencide birlikte görünür; soru hedefleri gün gün toplanır.">
            <CalendarRange className="w-4 h-4 shrink-0" />
            <span className="font-semibold">Aynı Tarihlerde Diğer Planlar:</span>
            {overlaps.map((h) => (
              <button
                key={h.id}
                type="button"
                data-overlap-week={h.weekStart}
                className="ui-btn ui-btn-secondary ui-btn-sm"
                onClick={() => openWeek(h.weekStart)}
                title="Bu plana geç"
              >
                {weekRangeLabel(h.weekStart)} · {planDayName(h.weekStart, 0)} başlangıçlı{h.sentAt ? ' · gönderildi' : ''}
              </button>
            ))}
          </div>
        )}

      </div>

      {/* Aşama 52: taslak uyarısı ve ikinci "Öğrenciye ödev olarak gönder" düğmesi kaldırıldı (üstteki düğme yeterli) */}

      {loadError && <YuklemeHatasi mesaj={loadError} onTekrar={() => reload()} className="px-4 py-3" />}

      {/* Haftanın 7 günü — Aşama 52: gün kutuları her ekran genişliğinde kare (en-boy orantılı); sığdığı kadar yan yana (3-4) */}
      {!student ? (
        <div className="ui-card" id="plan-pick-student">
          <EmptyState icon={UserIcon} title="Öğrenci seçiniz" description="Planını hazırlamak istediğiniz öğrenciyi yukarıdaki Öğrenci listesinden seçin." />
        </div>
      ) : (
      <PlanHaftaDuzenleyici
        weekStart={weekStart}
        todayStr={todayStr}
        loading={loading}
        gorevler={shownItems.map((it) => ({ key: it.id, day: it.day, subject: it.subject, book: it.book, note: it.note, questionCount: it.questionCount, editable: canSubject(it.subject) && !it.kaynakGorev, done: !!it.doneAt }))}
        kart={(key) => {
          const it = shownItems.find((x) => x.id === key);
          return it ? gorevKarti(it) : null;
        }}
        onEkle={dataService.canEditPlans() && !planKapali ? (d) => setTaskModal({ mode: 'add', day: d }) : null}
        dersler={subjectOptions}
        dersYetkili={canSubject}
        onSoru={soruYaz}
        onTasi={dataService.canEditPlans() && !planKapali ? gorevTasi : undefined}
        onTopluSil={dataService.canEditPlans() && !planKapali ? topluSil : undefined}
        onTopluDuzenle={dataService.canEditPlans() && !planKapali ? topluDuzenle : undefined}
        onAktar={dataService.canEditPlans() && student ? (keys) => setAktarAcik({ secimden: keys }) : undefined}
      />
      )}

      {/* Pencereler */}
      <StudyPlanTaskModal
        open={!!taskModal}
        mode={taskModal?.mode || 'add'}
        weekStart={weekStart}
        initial={taskInitial}
        subjectOptions={subjectOptionsForModal}
        books={books}
        studentName={student ? `${student.name}${student.className ? ` · ${student.className}` : ''} — ${weekRangeLabel(weekStart)}` : ''}
        onClose={() => setTaskModal(null)}
        onSave={saveTask}
        pageStudentIds={student ? [student.id] : undefined} /* Aşama 701: kalan sayfalar */
      />
      <ConfirmDeleteModal
        isOpen={!!deleteItem}
        onClose={() => setDeleteItem(null)}
        onConfirm={confirmDeleteItem}
        title="Görev silinsin mi?"
        description="Bu görev plandan kaldırılır. Öğrenciye gönderilmiş planda öğrencinin ekranından da kalkar."
        itemBadge={deleteItem ? `${deleteItem.subject}${deleteItem.book ? ` · ${deleteItem.book}` : ''}` : undefined}
      />
      <ConfirmDeleteModal
        isOpen={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={doClear}
        title="Haftanın planı temizlensin mi?"
        description={
          isAdmin || plan.items.every((i) => canSubject(i.subject))
            ? 'Bu haftanın tüm görevleri silinir. Bu işlem geri alınamaz.'
            : 'Yalnızca sizin branşınızdaki görevler silinir; diğer öğretmenlerin görevlerine dokunulmaz.'
        }
        confirmButtonText="Evet, temizle"
      />
      {applyOpen && student && (
        <ApplyPlanModal
          sourceStudent={student}
          sourceWeek={weekStart}
          items={shownItems}
          students={sortedStudents}
          classes={classes}
          canSubject={canSubject}
          senderName={teacherName}
          onClose={(refresh) => {
            setApplyOpen(false);
            if (refresh) void reload(true);
          }}
          onDispatch={(d) => {
            setApplyOpen(false);
            void reload(true);
            setSendModal(d);
          }}
        />
      )}
      {aktarAcik && student && (
        <KitapGorevAktar
          student={student}
          weekStart={weekStart}
          items={aktarAcik.secimden ? plan.items.filter((i) => (aktarAcik.secimden as string[]).includes(i.id)) : aktarilacak}
          secimden={!!aktarAcik.secimden}
          canSubject={canSubject}
          senderName={teacherName}
          onClose={(r) => {
            setAktarAcik(false);
            if (r) openWeek(r.hedefHafta);
          }}
        />
      )}
      {sonucAcik && student && (
        <PlanSonucPenceresi weekStart={weekStart} studentIds={[student.id]} aciklama={student.name} onClose={() => setSonucAcik(false)} />
      )}
      {sendModal && (
        <StudyPlanSendModal
          weekStart={sendModal.weekStart}
          students={sendModal.students}
          classes={classes}
          kind={sendModal.kind}
          classId={sendModal.classId}
          teacherName={teacherName}
          title={sendModal.title}
          canSubject={canSubject}
          onClose={(changed) => {
            setSendModal(null);
            if (changed) void reload(true);
          }}
        />
      )}
      {unsendOpen && student && (
        <StudyPlanUnsendModal
          weekStart={weekStart}
          students={[student]}
          classes={classes}
          headers={{ [student.id]: plan.header || undefined }}
          canSubject={canSubject}
          canAll={canUnsendAll}
          onClose={(changed, message) => {
            setUnsendOpen(false);
            if (changed) void reload(true);
            if (message) say({ tone: changed ? 'info' : 'warning', text: message });
          }}
        />
      )}
      {booksOpen && student && (
        <StudyPlanBooksModal
          title="Öğrencinin kitapları"
          description={student.name}
          studentIds={[student.id]}
          books={books}
          subjectOptions={subjectOptions}
          restrictToSubjects={restricted}
          onChange={setBooks}
          onClose={() => setBooksOpen(false)}
        />
      )}
    </div>
  );
};

// ============================================================================ Planı uygula
const ApplyPlanModal: React.FC<{
  sourceStudent: Student;
  sourceWeek: string;
  items: PlanItem[];
  students: Student[];
  classes: ClassGroup[];
  canSubject: (s: string) => boolean;
  senderName: string;
  onClose: (refresh: boolean) => void;
  onDispatch: (d: { students: Student[]; kind: PlanGroupKind; classId?: string; weekStart: string; title?: string }) => void;
}> = ({ sourceStudent, sourceWeek, items, students, classes, canSubject, senderName, onClose, onDispatch }) => {
  const [weekMode, setWeekMode] = useState<'same' | 'next' | 'custom'>('same');
  const [customDate, setCustomDate] = useState(sourceWeek);
  const [classIds, setClassIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [send, setSend] = useState(false); // Aşama 639: baştan BOŞ (Mustafa, 9 Ara; 592 işaretli yapmıştı). Kopya taslak kalır, göndermek için işaretlenir
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ApplyResult | null>(null);

  const targetWeek = weekMode === 'same' ? sourceWeek : weekMode === 'next' ? addDaysYmd(sourceWeek, 7) : weekStartOf(customDate || sourceWeek, weekStartDayOf(sourceWeek));
  const sameWeek = targetWeek === sourceWeek;
  // Aynı haftaya uygularken kaynak öğrenci hedef olamaz
  const targets = selectedIds.filter((id) => !(sameWeek && id === sourceStudent.id));
  // Kaynak öğrenci aynı haftada seçilemesin diye listeden çıkarılır; başka haftada seçilebilir
  const pickable = useMemo(() => (sameWeek ? students.filter((s) => s.id !== sourceStudent.id) : students), [students, sameWeek, sourceStudent.id]);
  const allowedCount = items.filter((i) => canSubject(i.subject)).length;

  // Aşama 22: uygulamadan sonra e-posta / WhatsApp ile gönder (sınıfın tamamıysa toplu karne)
  const openDispatch = () => {
    // Aşama 622: koçluk öğrencisi planı almadı; e-posta / WhatsApp listesine girmez, sınıfın tamamı sayılırken de dışarıda
    const kocta = new Set((result?.koc || []).map((k) => k.studentId));
    const ids = new Set(targets.filter((id) => !kocta.has(id)));
    let kind: PlanGroupKind = ids.size === 1 ? 'student' : 'students';
    let classId: string | undefined;
    if (classIds.length === 1) {
      const cid = classIds[0];
      const classStudents = students.filter((s) => s.classId === cid);
      // Aynı haftada kaynak öğrenci de o sınıftaysa karneye dahil edilir
      if (sameWeek && sourceStudent.classId === cid) ids.add(sourceStudent.id);
      if (classStudents.length > 0 && classStudents.every((s) => ids.has(s.id) || kocta.has(s.id))) {
        kind = 'class';
        classId = cid;
      }
    }
    const list = students.filter((s) => ids.has(s.id));
    if (!list.length) return;
    if (list.length === 1) kind = 'student';
    onDispatch({ students: list, kind, classId, weekStart: targetWeek, title: 'E-posta / WhatsApp ile gönder' });
  };

  const run = async () => {
    if (running) return;
    if (targets.length === 0) return setError('En az bir öğrenci seçin (ya da hedef haftayı başka bir haftaya çevirip aynı öğrenciyi seçin).');
    if (allowedCount === 0) return setError('Kopyalanabilecek görev yok: yalnızca kendi branşınızdaki görevler kopyalanır.');
    setRunning(true);
    setError(null);
    try {
      const r = await applyPlan({ items, targetStudentIds: targets, targetWeek, send, senderName, canUseSubject: canSubject });
      // Aşama 52: hemen gönderildiyse görevler öğrencilerin Soru Kaydet bölümüne de aktarılır
      if (send) {
        const kocta = new Set(r.koc.map((k) => k.studentId)); // Aşama 622
        await transferPlansForStudents(students.filter((s) => targets.includes(s.id) && !kocta.has(s.id)), targetWeek, canSubject);
        void dataService.syncPlanWeekStarts();
      }
      setResult(r);
    } catch (e: any) {
      setError(e?.message || 'Plan uygulanamadı.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => onClose(!!result)}
      id="plan-apply-modal"
      icon={Copy}
      tone="brand"
      size="lg"
      title="Planı başkalarına / başka haftaya uygula"
      description={`${sourceStudent.name} · ${weekRangeLabel(sourceWeek)} planındaki ${items.length} görev`}
      footer={
        result ? (
          <button type="button" id="plan-apply-close" className="ui-btn ui-btn-primary" onClick={() => onClose(true)}>
            Tamam
          </button>
        ) : (
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => onClose(false)}>
              Vazgeç
            </button>
            <button type="button" id="plan-apply-run" className="ui-btn ui-btn-primary" disabled={running} onClick={run}>
              {running ? 'Uygulanıyor…' : `${targets.length || ''} öğrenciye uygula`.trim()}
            </button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-3" id="plan-apply-result">
          <div className="rounded-xl bg-success-soft text-success-fg px-4 py-3 text-sm font-semibold">
            {result.students} öğrenciye toplam {result.added} görev eklendi{result.skipped ? `, ${result.skipped} görev zaten vardı (atlandı)` : ''}.
            {send ? ' Planlar öğrencilere gönderildi.' : ''}
          </div>
          {result.students > 0 && (
            <div className="rounded-xl border border-line px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              {/* Aşama 185: kısaltıldı, ayrıntı ⓘ içinde */}
              <p className="text-xs text-muted flex items-center gap-1">
                E-posta (PDF ekli) ya da WhatsApp ile de gönderebilirsiniz.
                <InfoTip text={`Planın son gününden sonraki sabah 08:00'de size${classIds.length === 1 ? ' sınıfın toplu karnesi' : ' sonuç raporu'} gelir.`} /* Aşama 779 */ />
              </p>
              <button type="button" id="plan-apply-dispatch" className="ui-btn ui-btn-primary ui-btn-sm" onClick={openDispatch}>
                <Send className="w-3.5 h-3.5" /> E-posta / WhatsApp ile gönder
              </button>
            </div>
          )}
          {result.notAllowed > 0 && <p className="text-xs text-muted">Branşınız dışındaki {result.notAllowed} görev kopyalanmadı.</p>}
          {/* Aşama 622: koçluk öğrencileri hata değil, bilgi */}
          {result.koc.length > 0 && (
            <div id="plan-apply-koc" className="rounded-xl bg-info-soft text-info-fg px-4 py-3 text-xs">
              <p className="font-semibold">
                {result.koc.length} öğrenci koçluk grubunda; haftalık planını koçu verir, bu öğrencilere uygulanmadı:
              </p>
              <p className="mt-1">
                {result.koc
                  .slice(0, 5)
                  .map((k) => `${students.find((s) => s.id === k.studentId)?.name || 'Öğrenci'}${k.kocAd ? ` (koçu: ${k.kocAd})` : ''}`)
                  .join(', ')}
                {result.koc.length > 5 ? ` ve ${result.koc.length - 5} öğrenci daha` : ''}.
              </p>
            </div>
          )}
          {result.failed.length > 0 && (
            <div role="alert" className="rounded-xl bg-danger-soft text-danger-fg px-4 py-3 text-xs space-y-1">
              <p className="font-bold">{result.failed.length} öğrenciye uygulanamadı:</p>
              {result.failed.slice(0, 5).map((f) => (
                <p key={f.studentId}>
                  {students.find((s) => s.id === f.studentId)?.name || f.studentId}: {f.message}
                </p>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-fg">1. Hangi haftaya?</h3>
            <div className="flex flex-wrap gap-2 items-center">
              <button type="button" id="apply-week-same" className={chipCls(weekMode === 'same')} onClick={() => setWeekMode('same')}>
                Aynı hafta
              </button>
              <button type="button" id="apply-week-next" className={chipCls(weekMode === 'next')} onClick={() => setWeekMode('next')}>
                Gelecek hafta
              </button>
              <button type="button" id="apply-week-custom" className={chipCls(weekMode === 'custom')} onClick={() => setWeekMode('custom')}>
                Başka hafta
              </button>
              {weekMode === 'custom' && <input type="date" id="apply-week-date" value={customDate} onChange={(e) => setCustomDate(e.target.value)} className={cx(inputCls, 'w-44')} />}
            </div>
            <p className="text-xs text-muted" id="apply-week-label">
              Hedef hafta: <strong>{weekRangeLabel(targetWeek)}</strong>
            </p>
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-fg">2. Hangi öğrencilere? (tek öğrenci, birkaç öğrenci ya da sınıfın tamamı)</h3>
            <StudentPicker
              variant="classes"
              classes={classes}
              students={pickable}
              classIds={classIds}
              onClassIdsChange={setClassIds}
              selectedIds={selectedIds}
              onSelectedChange={setSelectedIds}
              idPrefix="plan-apply"
              bolum="plan"
            />
          </section>
          <section className="space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-line px-3 py-2.5">
              <input type="checkbox" id="apply-send" checked={send} onChange={(e) => setSend(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--color-brand)]" />
              <span className="text-sm">
                <span className="font-semibold text-fg">Planlar hemen öğrencilere gönderilsin</span>
                <span className="block text-xs text-muted">İşareti kaldırırsanız her öğrencinin planı taslak kalır; sonra Planlarım › Taslaklar › Seç ile toplu gönderebilirsiniz.</span>
              </span>
            </label>
            <p className="text-xs text-muted">
              Hedefte aynı görev zaten varsa tekrar eklenmez. {allowedCount < items.length ? `Yalnızca sizin branşınızdaki ${allowedCount} görev kopyalanır.` : `${allowedCount} görev kopyalanır.`}
            </p>
          </section>
          {error && (
            <div role="alert" id="plan-apply-error" className="rounded-xl bg-danger-soft text-danger-fg px-3 py-2 text-xs font-semibold">
              {error}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
