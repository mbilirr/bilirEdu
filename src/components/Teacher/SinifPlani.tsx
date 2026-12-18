import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, BookOpen, CalendarPlus, Check, Copy, Edit3, FileSpreadsheet, FileText, Library, Pencil, Plus, Send, Trash2, Undo2, Users } from 'lucide-react';
import type { ClassGroup, Student } from '../../types';
import { dataService } from '../../services/dataService';
import {
  addDaysYmd,
  findPlanConflicts,
  listBooksFor,
  planWeekText,
  weekRangeLabel,
  weekStartDayOf,
  weekStartOf,
  ymd,
  type PlanItem,
  type PlanItemDraft,
  type StudentBook,
} from '../../services/studyPlanService';
import {
  gorevEkle,
  gorevGuncelle,
  gorevSil,
  haftaninPlanlari,
  ogrenciDurumu,
  planAdi,
  planAta,
  planHaftasiTasi,
  planGonder,
  planKopyala,
  planOlustur,
  planSatirlari,
  planSil,
  planiAcAl,
  sinifPlanHaftasi,
  type DersPlani,
  type DersPlaniGorev,
  type DersPlaniSatir,
  type OgrenciDurumu,
} from '../../services/dersPlaniService';
import { herDersMi, subjectsForLevel } from '../../lib/subjects';
import { cx, EmptyState, Modal } from '../ui/kit';
import { YuklemeHatasi } from '../ui/Durum';
import { ConfirmDeleteModal } from '../Common/ConfirmDeleteModal';
import { FieldLabel, chipCls, classLevel, inputCls } from './FormParts';
import { StudyPlanTaskModal, SaveDaysError } from './StudyPlanTaskModal';
import { StudyPlanSendModal } from './StudyPlanSendModal';
import type { TopluDegisim } from './PlanTopluDuzenle'; // Aşama 779
import { StudyPlanBooksModal } from './StudyPlanBooksModal';
import { MultiCheckSelect } from './MultiCheckSelect';
import { subjectTone } from './StudyPlanManager';
import { dersStil } from '../../lib/dersRenk'; // Aşama 637
import { PlanHaftaDuzenleyici } from './PlanHaftaDuzenleyici';
import { planMainBtnCls, planTileCls, type PlanWeekBarSlots } from './StudyPlanWeekBar';
import { usePlanCanli } from '../../lib/planCanli';
import { useBildirimKanali } from '../../lib/bildirim';
import { appConfirm } from '../../lib/appDialog';
import { ogrBolumHicKapaliYok, ogrBolumOgrenciAcik, useOgrBolumSurum } from '../../lib/ogrenciBolum';
import { kocaBagliOgrenciler } from '../../services/studyPlanService';

// ============================================================================
// Aşama 538: SINIF PLANI — tek kayıt (SQL 536)
//  * Plan bir kez yazılır, sınıflara ATANIR. Görevin "kime"si: plandaki herkes ya da seçili sınıflar.
//  * Sınıf ekle / çıkar, öğrenci ekle / çıkar, görev değiştir, gönder / geri çek: bütün öğrencilere veritabanında
//    aynı anda yansır. Sınıfa sonradan gelen öğrenci planı kendiliğinden alır. Tek tek sınıf planı yoktur.
//  * Öğrencinin "yaptım" işareti görev değişince korunur. Başka koçun koçluk öğrencisi ve plan bölümü kapalı öğrenci atlanır.
// ============================================================================

interface Props {
  students: Student[];
  classes: ClassGroup[];
  weekStart: string;
  onWeekChange: (w: string) => void;
  weekNav: (slots: PlanWeekBarSlots) => React.ReactNode;
  modeSwitch: React.ReactNode;
  /** Aşama 695: koçluk grubu içinden — students = grup üyeleri; plan sınıfa değil, üyelere tek tek (ekle) verilir */
  kocluk?: boolean;
}

const SECILI_KEY = 'edu_ders_plani_secili_v1';
const planAdiGoster = (p: DersPlani, sinifAdi: (id: string) => string) => p.ad || (p.siniflar.length ? `${p.siniflar.map(sinifAdi).join(', ')} Planı` : 'Adsız Plan');

export const SinifPlani: React.FC<Props> = ({ students, classes, weekStart, onWeekChange, weekNav, modeSwitch, kocluk = false }) => {
  const isAdmin = dataService.isCurrentUserAdmin();
  const mySubjects = dataService.getMyPlanSubjects();
  const canSubject = useCallback((s: string) => herDersMi(s) || isAdmin || !mySubjects || mySubjects.includes(s), [isAdmin, mySubjects]); // Aşama 680: Her Ders herkese açık
  const teacherName = dataService.getCurrentTeacher()?.name || 'Öğretmen';
  const setNotice = useBildirimKanali();
  const say = useCallback((tone: 'success' | 'warning' | 'danger' | 'info', text: string) => setNotice({ tone, text }), [setNotice]);

  // Aşama 695: koçluk ekranında sınıf listesi yalnız üyelerin sınıfları; planın başka sınıfının adı okul listesinden bulunur
  const sinifAdi = useCallback(
    (cid: string) =>
      classes.find((c) => c.id === cid)?.name ||
      students.find((s) => s.classId === cid)?.className ||
      dataService.getAllClasses().find((c) => c.id === cid)?.name ||
      'Sınıf',
    [classes, students]
  );
  // Aşama 695: koçluk grubu üyeleri ve sınıfları (plan listesi süzgeci ve Ata dönüşümü)
  const uyeSet = useMemo(() => new Set(students.map((s) => s.id)), [students]);
  const uyeSinifSet = useMemo(() => new Set(students.map((s) => s.classId).filter(Boolean)), [students]);
  const ogrenciById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const sinifSayisi = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of students) if (s.classId) m.set(s.classId, (m.get(s.classId) || 0) + 1);
    return m;
  }, [students]);
  const sinifSecenekleri = useMemo(
    () => [...sinifSayisi.keys()].sort((a, b) => sinifAdi(a).localeCompare(sinifAdi(b), 'tr', { numeric: true })),
    [sinifSayisi, sinifAdi]
  );

  // ---- planlar
  const [planlar, setPlanlar] = useState<DersPlani[]>([]);
  const [seciliId, setSeciliId] = useState<string>(() => {
    try {
      return sessionStorage.getItem(SECILI_KEY) || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(SECILI_KEY, seciliId);
    } catch {
      /* hatırlanmaz */
    }
  }, [seciliId]);
  const [satirlar, setSatirlar] = useState<DersPlaniSatir[]>([]);
  const [durum, setDurum] = useState<Record<string, OgrenciDurumu>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kopyaAc, setKopyaAc] = useState(false);
  const seq = useRef(0);
  const seciliRef = useRef(seciliId);
  seciliRef.current = seciliId;
  // Aşama 590: Sınıf moduna geçince (ilk okuma) bu haftada planım yoksa bugünü kapsayan ya da en yakın gelecek planın haftası açılır
  const konumlaRef = useRef(true);

  const plan = planlar.find((p) => p.id === seciliId) || null;

  const yukle = useCallback(
    async (sessiz = false) => {
      const my = ++seq.current;
      if (!sessiz) setLoading(true);
      try {
        const ac = planiAcAl();
        const tum = await haftaninPlanlari(weekStart, ac?.planId);
        // Aşama 695: koçluk ekranında yalnız grubu ilgilendiren planlar (grup planı ya da üyenin sınıfına verilmiş plan)
        const list = kocluk ? tum.filter((p) => p.id === ac?.planId || p.ekle.some((id) => uyeSet.has(id)) || p.siniflar.some((c) => uyeSinifSet.has(c))) : tum;
        if (my !== seq.current) return;
        if (konumlaRef.current) {
          konumlaRef.current = false;
          if (!ac && !list.length) {
            const ws = await sinifPlanHaftasi(ymd(new Date()));
            if (my !== seq.current) return;
            if (ws && ws !== weekStart) {
              onWeekChange(ws); // yeni hafta yeniden okunur
              return;
            }
          }
        }
        setPlanlar(list);
        const cur = seciliRef.current;
        const id = ac?.planId && list.some((p) => p.id === ac.planId) ? ac.planId : list.some((p) => p.id === cur) ? cur : list[0]?.id || '';
        setSeciliId(id);
        if (ac?.kopyala) setKopyaAc(true);
        const p = list.find((x) => x.id === id) || null;
        if (p) {
          const [s, d] = await Promise.all([planSatirlari(p), ogrenciDurumu(p.id)]);
          if (my !== seq.current) return;
          setSatirlar(s);
          setDurum(d);
        } else {
          setSatirlar([]);
          setDurum({});
        }
        setLoadError(null);
      } catch (e: any) {
        if (my === seq.current) setLoadError(e?.message || 'Planlar okunamadı.');
      } finally {
        if (my === seq.current && !sessiz) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weekStart, kocluk, uyeSet, uyeSinifSet]
  );
  useEffect(() => {
    void yukle();
  }, [yukle]);
  // Seçili plan değişince satırlar ve öğrenci durumu
  useEffect(() => {
    if (!plan) return;
    let alive = true;
    Promise.all([planSatirlari(plan), ogrenciDurumu(plan.id)])
      .then(([s, d]) => {
        if (!alive) return;
        setSatirlar(s);
        setDurum(d);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seciliId]);
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') void yukle(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [yukle]);

  // ---- planın öğrencileri (veritabanının kendi kuralıyla: ders_plani_ogrenci_durumu)
  const alanlar = useMemo(() => Object.keys(durum).filter((id) => durum[id] === 'alir'), [durum]);
  const koctakiler = useMemo(() => Object.keys(durum).filter((id) => durum[id] === 'koc'), [durum]);
  const kapalilar = useMemo(() => Object.keys(durum).filter((id) => durum[id] === 'kapali'), [durum]);
  const alanSet = useMemo(() => new Set(alanlar), [alanlar]);
  usePlanCanli(alanSet.size > 0, () => void yukle(true), { ilgili: (id) => alanSet.has(id) });
  const adOf = (id: string) => ogrenciById.get(id)?.name || 'Öğrenci';

  // Aynı tarihlerde başka planı olanlar (yalnız bilgi)
  const [cakisan, setCakisan] = useState<Record<string, string[]>>({});
  const alanKey = alanlar.join(',');
  useEffect(() => {
    let alive = true;
    const ids = alanKey ? alanKey.split(',') : [];
    if (!ids.length) return setCakisan({});
    findPlanConflicts(ids, weekStart)
      .then((c) => alive && setCakisan(c))
      .catch(() => alive && setCakisan({}));
    return () => {
      alive = false;
    };
  }, [alanKey, weekStart]);
  const cakisanIds = Object.keys(cakisan);
  const cakisanHaftalar = Array.from(new Set(cakisanIds.flatMap((id) => cakisan[id]))).sort();

  // ---- Soru Kaydet / soru hedefi: Aşama 537 ile veritabanı plan değişikliğiyle AYNI İŞLEMDE eşitler (eski ve yeni
  //      öğrenciler dahil); burada yalnız ekrandaki hedefler bir kez tazelenir.
  const esitle = useCallback((ids: string[], gonderildi: boolean) => {
    if (!ids.length || !gonderildi) return;
    void dataService.syncQuestionTargetsFromSupabase(true).catch(() => undefined);
  }, []);
  const sonraYukle = async (oncekiAlanlar: string[], gonderildi: boolean) => {
    await yukle(true);
    // Yeni durum yüklendikten sonra eski ve yeni öğrencilerin hepsi eşitlenir
    esitle([...oncekiAlanlar, ...Object.keys(durumRef.current).filter((id) => durumRef.current[id] === 'alir')], gonderildi);
  };
  const durumRef = useRef(durum);
  durumRef.current = durum;

  // ---- görevler
  const gorevler = plan?.gorevler || [];
  const yapti = useMemo(() => {
    const m = new Map<string, { n: number; done: number; sent: number }>();
    for (const s of satirlar) {
      const x = m.get(s.gorevId) || { n: 0, done: 0, sent: 0 };
      x.n++;
      if (s.doneAt) x.done++;
      if (s.sentAt) x.sent++;
      m.set(s.gorevId, x);
    }
    return m;
  }, [satirlar]);
  const kimeEtiket = (g: DersPlaniGorev) => (g.kime ? g.kime.map(sinifAdi).join(', ') : 'Plandaki Herkes');

  const dersler = useMemo(() => {
    if (!isAdmin && mySubjects) return Array.from(new Set(mySubjects));
    const levels = Array.from(new Set((plan?.siniflar || []).map((cid) => classLevel(classes.find((c) => c.id === cid)))));
    const list: string[] = [];
    for (const lv of levels.length ? levels : ['Ortaokul' as const]) for (const s of subjectsForLevel(lv)) if (!list.includes(s)) list.push(s);
    return list;
  }, [plan, classes, isAdmin, mySubjects]);

  // ---- kitaplar (planı alan öğrencilerin)
  const [books, setBooks] = useState<StudentBook[]>([]);
  useEffect(() => {
    let alive = true;
    const ids = alanKey ? alanKey.split(',') : [];
    if (!ids.length) return setBooks([]);
    listBooksFor(ids)
      .then((b) => alive && setBooks(b))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [alanKey]);
  const ortakKitaplar = useMemo(() => {
    const seen = new Set<string>();
    return books.filter((b) => {
      const k = `${b.title.toLocaleLowerCase('tr-TR')}|${b.subject}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [books]);
  const [kitaplarAcik, setKitaplarAcik] = useState(false);

  // ---- görev penceresi
  const [gorevPenceresi, setGorevPenceresi] = useState<{ mode: 'add' | 'edit'; day: number; gorev?: DersPlaniGorev } | null>(null);
  const [kime, setKime] = useState<string[] | null>(null);
  const ekleAc = (day: number) => {
    setKime(null);
    setGorevPenceresi({ mode: 'add', day });
  };
  const duzenleAc = (g: DersPlaniGorev) => {
    setKime(g.kime);
    setGorevPenceresi({ mode: 'edit', day: g.day, gorev: g });
  };
  const gorevKaydet = async (d: PlanItemDraft, keepOpen: boolean, days: number[] = [d.day]) => {
    if (!plan) return;
    const once = alanlar;
    if (gorevPenceresi?.mode === 'edit' && gorevPenceresi.gorev) {
      await gorevGuncelle(gorevPenceresi.gorev.id, d, kime);
      setGorevPenceresi(null);
      say('success', 'Görev plandaki öğrencilerin hepsinde güncellendi.');
    } else {
      let n = 0;
      try {
        n = await gorevEkle(plan, d, days, kime);
      } catch (e: any) {
        throw days.length > 1 && n ? new SaveDaysError(n, e?.message || 'Görev kaydedilemedi.') : e;
      }
      if (keepOpen) setGorevPenceresi((m) => (m ? { ...m, day: d.day } : m));
      else {
        setGorevPenceresi(null);
        say('success', `Görev ${days.length > 1 ? `${days.length} güne ` : ''}eklendi; planı alan ${alanlar.length} öğrenciye yansıdı.`);
      }
    }
    await sonraYukle(once, !!plan.gonderildiAt);
  };
  const kimeSlot = plan ? (
    <div>
      <FieldLabel>Kime</FieldLabel>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Görev kime">
        <button type="button" id="plan-kime-hepsi" aria-pressed={!kime} className={chipCls(!kime)} onClick={() => setKime(null)}>
          {!kime && <Check className="w-3.5 h-3.5" />}
          Plandaki Herkes
        </button>
        {plan.siniflar.length > 1 &&
          plan.siniflar.map((cid) => {
            const on = !!kime && kime.includes(cid);
            return (
              <button
                key={cid}
                type="button"
                data-kime={cid}
                aria-pressed={on}
                className={chipCls(on)}
                onClick={() => {
                  const cur = kime || [];
                  const next = on ? cur.filter((x) => x !== cid) : [...cur, cid];
                  setKime(next.length && next.length < plan.siniflar.length ? next : null);
                }}
              >
                {on && <Check className="w-3.5 h-3.5" />}
                {sinifAdi(cid)}
              </button>
            );
          })}
      </div>
    </div>
  ) : null;

  const [silinecek, setSilinecek] = useState<DersPlaniGorev | null>(null);
  const gorevSilOnayla = async () => {
    const g = silinecek;
    setSilinecek(null);
    if (!g || !plan) return;
    try {
      await gorevSil(g.id);
      say('success', 'Görev plandan ve öğrencilerden kaldırıldı.');
      await sonraYukle(alanlar, !!plan.gonderildiAt);
    } catch (e: any) {
      say('danger', e?.message || 'Görev silinemedi.');
    }
  };

  // Soru Hedefi ızgarası: hücre = o gün o dersin görevinin soru sayısı (tek kaynak: görev)
  const soruYaz = async (subject: string, day: number, n: number, mevcut: { key: string } | null) => {
    if (!plan) return;
    if (mevcut) {
      const g = gorevler.find((x) => x.id === mevcut.key);
      if (!g) return;
      if (n <= 0 && !g.book && !g.note) await gorevSil(g.id);
      else await gorevGuncelle(g.id, { day: g.day, subject: g.subject, book: g.book, note: g.note, questionCount: n }, g.kime);
    } else {
      if (n <= 0) return;
      await gorevEkle(plan, { day, subject, book: '', note: '', questionCount: n }, [day], null);
    }
    await sonraYukle(alanlar, !!plan.gonderildiAt);
  };

  // ---- Aşama 779: sürükle-bırak, Seç › Sil, Seç › Toplu Düzenle (sınıf planı; öğrencilere veritabanı yansıtır)
  const gorevTasi = async (key: string, day: number) => {
    const g = gorevler.find((x) => x.id === key);
    if (!plan || !g || g.day === day) return;
    try {
      await gorevGuncelle(g.id, { day, subject: g.subject, book: g.book, note: g.note, questionCount: g.questionCount }, g.kime);
      await sonraYukle(alanlar, !!plan.gonderildiAt);
    } catch (e: any) {
      say('danger', e?.message || 'Görev taşınamadı.');
    }
  };
  const topluSil = async (keys: string[]) => {
    if (!plan) return;
    let n = 0;
    try {
      for (const k of keys) {
        await gorevSil(k);
        n++;
      }
    } finally {
      if (n) await sonraYukle(alanlar, !!plan.gonderildiAt);
    }
    say('success', `${n} görev plandan ve öğrencilerden kaldırıldı.`);
  };
  const topluDuzenle = async (keys: string[], d: TopluDegisim) => {
    if (!plan) return;
    let n = 0;
    try {
      for (const g of gorevler.filter((x) => keys.includes(x.id))) {
        await gorevGuncelle(
          g.id,
          { day: g.day, subject: d.subject ?? g.subject, book: d.book ?? g.book, note: d.note ?? g.note, questionCount: d.questionCount ?? g.questionCount },
          g.kime
        );
        n++;
      }
    } finally {
      if (n) await sonraYukle(alanlar, !!plan.gonderildiAt);
    }
    say('success', `${n} görev güncellendi.`);
  };

  const gorevKarti = (g: DersPlaniGorev) => {
    const yetkili = canSubject(g.subject);
    const y = yapti.get(g.id);
    return (
      // Aşama 637: ders rengi tek kaynaktan (lib/dersRenk.ts): solda ince şerit + etiket + soru sayısı aynı renk
      <article key={g.id} data-plan-gorev={g.id} data-subject={g.subject} className="ders-serit rounded-xl border border-line bg-surface p-2.5 pl-3 space-y-1.5" style={dersStil(g.subject)}>
        <div className="flex items-start justify-between gap-2">
          <span className={cx('inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-bold min-w-0 truncate', subjectTone())} title={g.subject}>
            {g.subject}
          </span>
          {yetkili && (
            <span className="flex items-center gap-0.5 shrink-0">
              <button type="button" aria-label="Görevi düzenle" title="Düzenle" data-edit className="ui-btn-mini" onClick={() => duzenleAc(g)}>
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              <button type="button" aria-label="Görevi sil" title="Sil" data-delete className="ui-btn-mini ui-btn-mini-danger" onClick={() => setSilinecek(g)}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </span>
          )}
        </div>
        {gonderildi && !g.gonderildiAt && (
          <span className="ui-chip ui-chip-neutral !text-2xs !leading-4" data-taslak>
            Taslak
          </span>
        )}
        {g.book && (
          <p className="flex items-start gap-1.5 text-xs font-semibold text-fg">
            <BookOpen className="w-3.5 h-3.5 shrink-0 mt-px text-muted" />
            <span className="min-w-0 break-words">{g.book}</span>
          </p>
        )}
        {g.note && <p className="text-xs text-fg-2 whitespace-pre-wrap break-words">{g.note}</p>}
        {g.questionCount > 0 && (
          <p className="ders-cip inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums" data-plan-qcount>
            {g.questionCount} soru
          </p>
        )}
        <div className="flex items-center justify-between gap-2 rounded-lg bg-surface-2/70 px-2 py-1">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-fg-2 min-w-0">
            <Users className="w-3 h-3 shrink-0" />
            <span className="truncate">{kimeEtiket(g)}</span>
          </span>
          {y && y.sent > 0 && (
            <span className={cx('shrink-0 text-2xs font-bold', y.done === y.n ? 'text-success-fg' : 'text-muted')} data-done-count>
              Yaptı {y.done}/{y.n}
            </span>
          )}
        </div>
      </article>
    );
  };

  // ---- plan işlemleri
  const [ataAcik, setAtaAcik] = useState<'yeni' | 'ata' | null>(null);
  const [gonderAcik, setGonderAcik] = useState<{ title: string; gonder: boolean } | null>(null);
  const [planSilAcik, setPlanSilAcik] = useState(false);
  const [busy, setBusy] = useState(false);

  const geriCek = async () => {
    if (!plan || busy) return;
    const ok = await appConfirm({
      title: 'Plan geri çekilsin mi?',
      message: `Plan ${gonderilenler.length || alanlar.length} öğrencinin ekranından kalkar; "yaptım" işaretleri ve görevler silinmez, yeniden gönderince geri gelir.`,
      confirmText: 'Geri Çek',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await planGonder(plan.id, false);
      await yukle(true);
      // Aşama 537: geri çekilen görevlerin soru hedefleri veritabanında aynı işlemde kalktı; ekran tazelenir
      void dataService.syncQuestionTargetsFromSupabase(true).catch(() => undefined);
      say('info', 'Plan geri çekildi.');
    } catch (e: any) {
      say('danger', e?.message || 'Plan geri çekilemedi.');
    } finally {
      setBusy(false);
    }
  };
  const planiSil = async () => {
    setPlanSilAcik(false);
    if (!plan) return;
    const once = alanlar;
    const gonderildi = !!plan.gonderildiAt;
    try {
      await planSil(plan.id);
      setSeciliId('');
      await yukle(true);
      esitle(once, gonderildi);
      say('success', 'Plan silindi.');
    } catch (e: any) {
      say('danger', e?.message || 'Plan silinemedi.');
    }
  };
  const [adTaslak, setAdTaslak] = useState('');
  useEffect(() => setAdTaslak(plan?.ad || ''), [plan?.id, plan?.ad]);
  const adKaydet = async () => {
    if (!plan || adTaslak.trim() === plan.ad) return;
    try {
      await planAdi(plan.id, adTaslak);
      await yukle(true);
    } catch (e: any) {
      say('danger', e?.message || 'Plan adı kaydedilemedi.');
    }
  };

  // ---- dışa aktarma: her sınıf ayrı sayfa
  const disaAktar = async (tur: 'pdf' | 'excel') => {
    if (!plan || busy) return;
    // Aşama 671: sınıfsız ortak plan (yalnız seçilen öğrenciler) tek sayfa olarak aktarılır
    const parcalar: (string | null)[] = plan.siniflar.length ? plan.siniflar : [null];
    const sections = parcalar
      .map((cid) => {
        const n = cid === null ? alanlar.length : alanlar.filter((id) => ogrenciById.get(id)?.classId === cid).length;
        const items: PlanItem[] = gorevler
          .filter((g) => cid === null || !g.kime || g.kime.includes(cid))
          .map((g) => ({
            id: g.id,
            planId: plan.id,
            studentId: '',
            weekStart,
            day: g.day,
            subject: g.subject,
            book: g.book,
            note: g.note,
            position: g.position,
            createdByName: plan.sahipAd,
            doneAt: null,
            questionCount: g.questionCount,
            sentAt: plan.gonderildiAt,
            createdBy: plan.sahip,
            mailedAt: null,
          }));
        return { studentName: cid === null ? `${n} öğrenci` : `${sinifAdi(cid)} (${n} öğrenci)`, whoLabel: cid === null ? 'Öğrenciler' : 'Sınıf', weekStart, items };
      })
      .filter((s) => s.items.length);
    if (!sections.length) return;
    setBusy(true);
    try {
      const mod = await import('../../lib/studyPlanExport');
      const label = planAdiGoster(plan, sinifAdi);
      if (tur === 'pdf') await mod.downloadPlanSectionsPdf(sections, label);
      else await mod.downloadPlanSectionsExcel(sections, label);
    } catch (e: any) {
      say('danger', `Dosya hazırlanamadı. ${e?.message || ''}`.trim());
    } finally {
      setBusy(false);
    }
  };

  const gonderildi = !!plan?.gonderildiAt;
  const alanOgrenciler = useMemo(() => alanlar.map((id) => ogrenciById.get(id)).filter((s): s is Student => !!s), [alanlar, ogrenciById]);
  // Aşama 691: gönderim öğrenci bazında. Gönderilenler = görevi gönderilmiş görünen öğrenciler; kalanlar ayrıca gönderilir
  const gonderilenSet = useMemo(() => new Set(satirlar.filter((r) => r.sentAt).map((r) => r.studentId)), [satirlar]);
  const gonderilenler = useMemo(() => alanOgrenciler.filter((s) => gonderilenSet.has(s.id)), [alanOgrenciler, gonderilenSet]);
  const kalanlar = useMemo(() => alanOgrenciler.filter((s) => !gonderilenSet.has(s.id)), [alanOgrenciler, gonderilenSet]);
  // gönderilmiş plana sonradan eklenen görevler (taslak); Gönder deyince plandaki gönderilmiş öğrencilere de gider
  const taslakGorev = gonderildi ? gorevler.filter((g) => !g.gonderildiAt).length : 0;
  const gonderListesi = gonderAcik?.gonder ? (kalanlar.length ? kalanlar : gonderilenler) : gonderilenler;
  const gonderTuru = useMemo(() => {
    if (gonderListesi.length <= 1) return { kind: 'student' as const, classId: undefined };
    const cids = Array.from(new Set(gonderListesi.map((s) => s.classId)));
    if (cids.length === 1 && sinifSayisi.get(cids[0]) === gonderListesi.length) return { kind: 'class' as const, classId: cids[0] };
    return { kind: 'students' as const, classId: undefined };
  }, [gonderListesi, sinifSayisi]);
  // birden çok sınıfa gidecekse pencerede sınıf / öğrenci seçilir
  const sinifSec = gonderAcik?.gonder === true && new Set(kalanlar.map((s) => s.classId)).size > 1;

  const todayStr = ymd(new Date());

  // ---------------------------------------------------------------- çizim
  return (
    <div id="study-plan" data-mode="class" className="space-y-4">
      <div className="ui-card ui-card-pad space-y-4">
        {modeSwitch}
        <div className="flex flex-wrap items-center gap-2" id="plan-list" role="tablist" aria-label="Bu haftanın sınıf planları">
          {planlar.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === seciliId}
              data-plan={p.id}
              className={cx(chipCls(p.id === seciliId), 'max-w-[16rem]')}
              onClick={() => setSeciliId(p.id)}
              title={planAdiGoster(p, sinifAdi)}
            >
              <span className={cx('w-1.5 h-1.5 rounded-full shrink-0', p.gonderildiAt ? 'bg-success' : 'bg-subtle')} aria-hidden />
              <span className="truncate">{planAdiGoster(p, sinifAdi)}</span>
            </button>
          ))}
          <button type="button" id="plan-yeni" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setAtaAcik('yeni')}>
            <Plus className="w-3.5 h-3.5" /> Yeni Plan
          </button>
        </div>
        {weekNav({
          status: plan ? (
            <div className="flex flex-wrap items-center gap-2" id="plan-status">
              {gonderildi && gonderilenler.length > 0 ? (
                <span className="ui-chip ui-chip-success" id="plan-status-sent">
                  <Check className="w-3.5 h-3.5" /> Gönderildi · {kalanlar.length ? `${gonderilenler.length} / ${alanlar.length}` : alanlar.length} öğrenci
                </span>
              ) : (
                <span className="ui-chip ui-chip-neutral" id="plan-status-draft">
                  Taslak · öğrenciler henüz görmüyor
                </span>
              )}
              <span className="text-xs text-muted" id="plan-class-count">
                {alanlar.length} öğrenci · {gorevler.length} görev
              </span>
            </div>
          ) : (
            <span className="ui-chip ui-chip-neutral" id="plan-status-empty">
              Bu hafta sınıf planı yok
            </span>
          ),
          statusEnd: plan ? (
            <button type="button" id="plan-sil" className="ui-btn ui-btn-ghost ui-btn-sm text-danger-fg" onClick={() => setPlanSilAcik(true)}>
              <Trash2 className="w-3.5 h-3.5" /> Planı Sil
            </button>
          ) : null,
          primary: plan ? (
            <>
              <button type="button" id="plan-ata" className={cx(planMainBtnCls, 'ui-btn-secondary')} disabled={busy} onClick={() => setAtaAcik('ata')}>
                {/* Aşama 696: Ata → Düzenle (ad, hafta, sınıflar, öğrenciler tek pencerede) */}
                <Pencil className="w-4 h-4 shrink-0" /> Düzenle
              </button>
              {(!gonderildi || kalanlar.length > 0 || taslakGorev > 0) && (
                <button
                  type="button"
                  id="plan-send"
                  className={cx(planMainBtnCls, 'ui-btn-primary')}
                  disabled={busy || !gorevler.length || (!kalanlar.length && !taslakGorev)}
                  onClick={() => setGonderAcik({ title: 'Planı Gönder', gonder: true })}
                >
                  <Send className="w-4 h-4 shrink-0" />{' '}
                  {!gonderildi
                    ? `Gönder${kalanlar.length ? ` (${kalanlar.length})` : ''}`
                    : kalanlar.length
                      ? `Kalanlara Gönder (${kalanlar.length})`
                      : `Yeni Görevleri Gönder (${taslakGorev})`}
                </button>
              )}
              {gonderildi && gonderilenler.length > 0 && (
                <>
                  <button type="button" id="plan-resend" className={cx(planMainBtnCls, 'ui-btn-secondary')} disabled={busy} onClick={() => setGonderAcik({ title: 'E-posta / WhatsApp ile Gönder', gonder: false })}>
                    <Send className="w-4 h-4 shrink-0" /> E-posta / WhatsApp
                  </button>
                  <button type="button" id="plan-unsend" className={cx(planMainBtnCls, 'ui-btn-secondary')} disabled={busy} onClick={geriCek}>
                    <Undo2 className="w-4 h-4 shrink-0" /> Geri Çek
                  </button>
                </>
              )}
            </>
          ) : (
            <button type="button" id="plan-yeni-ana" className={cx(planMainBtnCls, 'ui-btn-primary')} onClick={() => setAtaAcik('yeni')}>
              <CalendarPlus className="w-4 h-4 shrink-0" /> Yeni Plan
            </button>
          ),
          actions: plan ? (
            <>
              <button type="button" id="plan-pdf" className={cx(planTileCls, 'w-[4.5rem]')} /* Aşama 619: PDF ve Excel eşit ve küçük (618'de 96 px'e büyümüştü) */ disabled={busy || !gorevler.length} onClick={() => disaAktar('pdf')}>
                <FileText className="text-danger-fg" /> PDF
              </button>
              <button type="button" id="plan-excel" className={cx(planTileCls, 'w-[4.5rem]')} disabled={busy || !gorevler.length} onClick={() => disaAktar('excel')}>
                <FileSpreadsheet className="text-success-fg" /> Excel
              </button>
              <button type="button" id="plan-copy-week" className={planTileCls} disabled={!gorevler.length} onClick={() => setKopyaAc(true)}>
                <Copy className="text-info-fg" /> Başka Haftaya Kopyala
              </button>
              <button type="button" id="plan-books" className={planTileCls} disabled={!alanlar.length} aria-label={`Kitaplar (${ortakKitaplar.length})`} onClick={() => setKitaplarAcik(true)}>
                <Library className="text-brand-fg" /> Kitaplar
                <span className="ui-chip ui-chip-brand px-1.5 py-0 text-2xs leading-4">{ortakKitaplar.length}</span>
              </button>
            </>
          ) : null,
        })}
        {plan && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3" id="plan-kime-ozet">
            <input
              id="plan-ad"
              className={cx(inputCls, 'w-full sm:w-64')}
              value={adTaslak}
              maxLength={80}
              placeholder={planAdiGoster({ ...plan, ad: '' }, sinifAdi)}
              aria-label="Plan adı"
              onChange={(e) => setAdTaslak(e.target.value)}
              onBlur={adKaydet}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              {/* Aşama 695: koçluk ekranında sınıfa verilmiş plan grup öğrencilerine gitmez (691c); Ata ile gruba çevrilir */}
              {kocluk && plan.siniflar.length > 0 && (
                <span className="ui-chip ui-chip-warning" id="plan-kocluk-sinif" title="Sınıfa verilen plan koçluk öğrencilerine gitmez. Grup öğrencilerinize vermek için Düzenle › Kaydet.">
                  Sınıfa verilmiş · grup öğrencileriniz almıyor · Düzenle ile gruba verin
                </span>
              )}
              {plan.siniflar.map((cid) => (
                <span key={cid} className="ui-chip ui-chip-neutral" data-plan-sinif={cid}>
                  {sinifAdi(cid)} · {alanlar.filter((id) => ogrenciById.get(id)?.classId === cid).length}
                </span>
              ))}
              {plan.ekle.length > 0 && (
                <span className="ui-chip ui-chip-info" title={plan.ekle.map(adOf).join(', ')}>
                  Ayrıca {plan.ekle.length} öğrenci
                </span>
              )}
              {plan.cikar.length > 0 && (
                <span className="ui-chip ui-chip-neutral" title={plan.cikar.map(adOf).join(', ')}>
                  Çıkarılan {plan.cikar.length}
                </span>
              )}
              {koctakiler.length > 0 && (
                <span className="ui-chip ui-chip-neutral" id="plan-kocta" title={`Koçluk öğrencisi; planını yalnız koçu verir: ${koctakiler.map(adOf).join(', ')}`}>
                  Koçta {koctakiler.length} · atlanır
                </span>
              )}
              {kapalilar.length > 0 && (
                <span className="ui-chip ui-chip-warning" id="plan-ogr-kapali" title={kapalilar.map(adOf).join(', ')}>
                  Plan kapalı {kapalilar.length}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {cakisanIds.length > 0 && (
        <div role="status" id="plan-conflicts" className="rounded-xl border border-line bg-surface-2 text-fg-2 px-4 py-3 text-sm space-y-2">
          <p className="font-semibold flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            Aynı Tarihlerde Diğer Planlar · {cakisanIds.length} öğrenci
          </p>
          <div className="flex flex-wrap gap-2">
            {cakisanHaftalar.map((ws) => (
              <button key={ws} type="button" data-conflict-week={ws} className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => onWeekChange(ws)}>
                {planWeekText(ws)}
              </button>
            ))}
          </div>
        </div>
      )}

      {loadError && <YuklemeHatasi mesaj={loadError} onTekrar={() => yukle()} className="px-4 py-3" />}

      {!plan ? (
        <div className="ui-card">
          <EmptyState
            icon={CalendarPlus}
            title="Bu hafta sınıf planı yok"
            action={
              <button type="button" className="ui-btn ui-btn-primary" onClick={() => setAtaAcik('yeni')}>
                <Plus className="w-4 h-4" /> Yeni Plan
              </button>
            }
          />
        </div>
      ) : (
        <PlanHaftaDuzenleyici
          weekStart={weekStart}
          todayStr={todayStr}
          loading={loading}
          gorevler={gorevler.map((g) => ({ key: g.id, day: g.day, subject: g.subject, book: g.book, note: g.note, questionCount: g.questionCount, editable: canSubject(g.subject) }))}
          kart={(key) => {
            const g = gorevler.find((x) => x.id === key);
            return g ? gorevKarti(g) : null;
          }}
          onEkle={ekleAc}
          dersler={dersler}
          dersYetkili={canSubject}
          onSoru={soruYaz}
          onTasi={gorevTasi}
          onTopluSil={topluSil}
          onTopluDuzenle={topluDuzenle}
        />
      )}

      {plan && (
        <StudyPlanTaskModal
          open={!!gorevPenceresi}
          mode={gorevPenceresi?.mode || 'add'}
          weekStart={weekStart}
          initial={
            gorevPenceresi?.gorev
              ? { day: gorevPenceresi.gorev.day, subject: gorevPenceresi.gorev.subject, book: gorevPenceresi.gorev.book, note: gorevPenceresi.gorev.note, questionCount: gorevPenceresi.gorev.questionCount }
              : { day: gorevPenceresi?.day ?? 0, subject: dataService.planVarsayilanDers(dersler), book: '', note: '' }
          }
          subjectOptions={gorevPenceresi?.gorev && !dersler.includes(gorevPenceresi.gorev.subject) ? [gorevPenceresi.gorev.subject, ...dersler] : dersler}
          books={ortakKitaplar}
          studentName={`${planAdiGoster(plan, sinifAdi)} · ${weekRangeLabel(weekStart)}`}
          onClose={() => setGorevPenceresi(null)}
          onSave={gorevKaydet}
          targetSlot={kimeSlot}
          bookOwnerLabel="Planı alan öğrenciler"
          pageStudentIds={kime ? alanlar.filter((id) => kime.includes(ogrenciById.get(id)?.classId || '')) : alanlar} /* Aşama 701: kalan sayfalar */
        />
      )}
      <ConfirmDeleteModal
        isOpen={!!silinecek}
        onClose={() => setSilinecek(null)}
        onConfirm={gorevSilOnayla}
        title="Görev silinsin mi?"
        description={silinecek ? `Görev plandan ve ${yapti.get(silinecek.id)?.n || 0} öğrenciden kaldırılır.` : ''}
        itemBadge={silinecek ? `${silinecek.subject}${silinecek.book ? ` · ${silinecek.book}` : ''}` : undefined}
      />
      <ConfirmDeleteModal
        isOpen={planSilAcik}
        onClose={() => setPlanSilAcik(false)}
        onConfirm={planiSil}
        title="Plan silinsin mi?"
        description={`${alanlar.length} öğrencideki bu plandan gelen ${gorevler.length} görev de silinir ("yaptım" işaretleri dahil). Bu işlem geri alınamaz.`}
        itemBadge={plan ? planAdiGoster(plan, sinifAdi) : undefined}
        confirmButtonText="Evet, Sil"
      />
      {ataAcik && (
        <AtaPenceresi
          plan={ataAcik === 'ata' ? plan : null}
          weekStart={weekStart}
          students={students}
          siniflar={sinifSecenekleri}
          sinifAdi={sinifAdi}
          sinifSayisi={sinifSayisi}
          tasinabilir={!gonderildi && gonderilenSet.size === 0}
          onClose={() => setAtaAcik(null)}
          kocluk={kocluk}
          onKaydet={async (secim0) => {
            // Aşama 695: koçluk ekranında seçilen sınıf = o sınıftaki GRUP ÜYELERİ; plan sınıfa değil üyelere tek tek verilir
            // (veritabanı koçun tek tek eklediği öğrenciye planı verir, sınıf yoluyla koçluk öğrencisini atlar: 691c)
            const secim = kocluk
              ? (() => {
                  const ids = new Set(secim0.ekle);
                  for (const s of students) if (secim0.siniflar.includes(s.classId) && !secim0.cikar.includes(s.id)) ids.add(s.id);
                  return { ad: secim0.ad, hafta: secim0.hafta, siniflar: [] as string[], ekle: [...ids], cikar: [] as string[] };
                })()
              : secim0;
            if (ataAcik === 'yeni') {
              const p = await planOlustur(weekStart, secim.ad, secim.siniflar);
              if (secim.ekle.length || secim.cikar.length) await planAta(p, secim);
              setSeciliId(p.id);
              setAtaAcik(null);
              await yukle(true);
              say('success', 'Plan oluşturuldu. Görevleri ekleyin, sonra Gönder.');
              return;
            }
            if (!plan) return;
            const once = alanlar;
            // Aşama 696: Düzenle = ad + öğrenci seçimi + (taslaksa) hafta
            if (secim.ad.trim() !== plan.ad) await planAdi(plan.id, secim.ad);
            await planAta(plan, secim);
            const tasindi = !!secim.hafta && secim.hafta !== plan.weekStart;
            if (tasindi) await planHaftasiTasi(plan.id, secim.hafta!);
            setAtaAcik(null);
            if (tasindi) {
              setSeciliId(plan.id);
              onWeekChange(secim.hafta!);
              say('success', `Plan ${weekRangeLabel(secim.hafta!)} haftasına taşındı.`);
              return;
            }
            await sonraYukle(once, gonderildi);
            // Aşama 691: gönderilmiş plana yeni eklenen öğrenci taslakta bekler
            say('success', gonderildi ? 'Plan kaydedildi. Yeni eklenen öğrenciler taslakta; göndermek için Kalanlara Gönder.' : 'Plan kaydedildi.');
          }}
        />
      )}
      {gonderAcik && plan && (
        <StudyPlanSendModal
          weekStart={weekStart}
          students={gonderListesi}
          classes={classes}
          pickClasses={sinifSec}
          kind={gonderTuru.kind}
          classId={gonderTuru.classId}
          teacherName={teacherName}
          title={gonderAcik.title}
          canSubject={canSubject}
          gonder={gonderAcik.gonder ? (ids) => planGonder(plan.id, true, ids) : async () => undefined}
          onClose={(changed) => {
            setGonderAcik(null);
            if (changed) void yukle(true);
          }}
        />
      )}
      {kopyaAc && plan && (
        <KopyalaPenceresi
          plan={plan}
          onClose={() => setKopyaAc(false)}
          onKopyala={async (hafta) => {
            const yeni = await planKopyala(plan, hafta);
            setKopyaAc(false);
            say('success', `Plan ${weekRangeLabel(hafta)} haftasına taslak olarak kopyalandı.`);
            setSeciliId(yeni.id);
            if (hafta !== weekStart) onWeekChange(hafta);
            else await yukle(true);
          }}
        />
      )}
      {kitaplarAcik && alanlar.length > 0 && (
        <StudyPlanBooksModal
          title="Planın kitapları"
          description={`${plan ? planAdiGoster(plan, sinifAdi) : ''} · ${alanlar.length} öğrenci`}
          studentIds={alanlar}
          books={books}
          subjectOptions={dersler}
          restrictToSubjects={!isAdmin && !!mySubjects}
          onChange={setBooks}
          onClose={() => setKitaplarAcik(false)}
        />
      )}
    </div>
  );
};

// ============================================================================ Ata
const AtaPenceresi: React.FC<{
  plan: DersPlani | null;
  weekStart: string;
  students: Student[];
  siniflar: string[];
  sinifAdi: (id: string) => string;
  sinifSayisi: Map<string, number>;
  onClose: () => void;
  onKaydet: (secim: { ad: string; hafta?: string; siniflar: string[]; ekle: string[]; cikar: string[] }) => Promise<void>;
  kocluk?: boolean;
  /** Aşama 696: plan hiç gönderilmediyse haftası değiştirilebilir */
  tasinabilir?: boolean;
}> = ({ plan, weekStart, students, siniflar, sinifAdi, sinifSayisi, onClose, onKaydet, kocluk = false, tasinabilir = false }) => {
  const [ad, setAd] = useState(plan?.ad || '');
  // Aşama 696: plan haftası (başlangıç günü korunur; yalnız taslak plan taşınır)
  const [haftaMod, setHaftaMod] = useState<'ayni' | 'next' | 'prev' | 'custom'>('ayni');
  const [haftaTarih, setHaftaTarih] = useState(weekStart);
  const hedefHafta =
    haftaMod === 'ayni' ? weekStart : haftaMod === 'next' ? addDaysYmd(weekStart, 7) : haftaMod === 'prev' ? addDaysYmd(weekStart, -7) : weekStartOf(haftaTarih || weekStart, weekStartDayOf(weekStart));
  // Aşama 695: koçluk ekranında plan üyelere tek tek verilir; açılışta üyelerin sınıfları seçili, üye olmayanlar listede yok
  const ilkSecili = kocluk && plan ? siniflar.filter((cid) => plan.siniflar.includes(cid) || students.some((s) => s.classId === cid && plan.ekle.includes(s.id))) : plan?.siniflar || [];
  const [secili, setSecili] = useState<string[]>(ilkSecili);
  const [ekle, setEkle] = useState<string[]>(kocluk ? [] : plan?.ekle || []);
  const [cikar, setCikar] = useState<string[]>(
    kocluk && plan ? students.filter((s) => ilkSecili.includes(s.classId) && !plan.ekle.includes(s.id) && !plan.siniflar.includes(s.classId)).map((s) => s.id) : plan?.cikar || []
  );
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const sinifOgrencileri = useMemo(() => students.filter((s) => secili.includes(s.classId)), [students, secili]);
  const disaridan = useMemo(() => students.filter((s) => !secili.includes(s.classId)), [students, secili]);
  const adaylar = useMemo(() => {
    const set = new Set([...sinifOgrencileri.map((s) => s.id), ...ekle.filter((id) => disaridan.some((s) => s.id === id))]);
    for (const id of cikar) set.delete(id);
    return [...set];
  }, [sinifOgrencileri, ekle, cikar, disaridan]);

  // Koçta (başka koçun öğrencisi) ve plan bölümü kapalı olanlar: özet için (veritabanı aynı kuralla atlar)
  const [kocta, setKocta] = useState<Record<string, string>>({});
  const adayKey = adaylar.join(',');
  useEffect(() => {
    let alive = true;
    kocaBagliOgrenciler(adayKey ? adayKey.split(',') : [])
      .then((k) => alive && setKocta(k))
      .catch(() => alive && setKocta({}));
    return () => {
      alive = false;
    };
  }, [adayKey]);
  const bolumSurum = useOgrBolumSurum();
  const kapali = useMemo(() => {
    if (ogrBolumHicKapaliYok('plan')) return new Set<string>();
    const classes = dataService.getClasses();
    const kurumOf = new Map(classes.map((c) => [c.id, c.kurumId || null] as const));
    return new Set(students.filter((s) => adaylar.includes(s.id) && !ogrBolumOgrenciAcik('plan', s, (cid) => kurumOf.get(cid))).map((s) => s.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, adayKey, bolumSurum]);
  const kocSayisi = adaylar.filter((id) => id in kocta).length;
  const kapaliSayisi = adaylar.filter((id) => !(id in kocta) && kapali.has(id)).length;
  const gidecek = adaylar.length - kocSayisi - kapaliSayisi;

  const toggleSinif = (cid: string) => setSecili((cur) => (cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid]));
  const kaydet = async () => {
    if (kaydediliyor) return;
    if (!secili.length && !ekle.length) return setHata('En az bir sınıf ya da öğrenci seçin.');
    setKaydediliyor(true);
    setHata(null);
    try {
      // Seçili sınıfta olan öğrenci "ayrıca" listesinde tutulmaz; sınıfta olmayan "çıkarılan" da tutulmaz
      await onKaydet({
        ad,
        hafta: plan && tasinabilir ? hedefHafta : undefined,
        siniflar: secili,
        ekle: ekle.filter((id) => disaridan.some((s) => s.id === id)),
        cikar: cikar.filter((id) => sinifOgrencileri.some((s) => s.id === id)),
      });
    } catch (e: any) {
      setHata(e?.message || 'Kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  return (
    <Modal
      open
      id="plan-ata-modal"
      icon={plan ? Pencil : Users}
      tone="brand"
      size="lg"
      onClose={() => !kaydediliyor && onClose()}
      title={plan ? 'Planı Düzenle' : kocluk ? 'Yeni Grup Planı' : 'Yeni Sınıf Planı'}
      description={`${weekRangeLabel(weekStart)}${plan ? ` · ${plan.gorevler.length} görev` : ''}`}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose} disabled={kaydediliyor}>
            Vazgeç
          </button>
          <button type="button" id="plan-ata-kaydet" className="ui-btn ui-btn-primary" onClick={kaydet} disabled={kaydediliyor}>
            {kaydediliyor ? 'Kaydediliyor…' : plan ? 'Kaydet' : 'Oluştur'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {kocluk && (
          <p className="rounded-xl bg-info-soft text-info-fg px-3 py-2 text-xs" id="plan-ata-kocluk">
            Koçluk grubu planı: seçtiğiniz sınıflardaki yalnız grup öğrencilerinize gider; sınıfın diğer öğrencileri almaz.
            {plan && plan.siniflar.length > 0 ? ' Bu plan şu an sınıflara verilmiş; kaydedince yalnız grup öğrencilerinize gider.' : ''}
          </p>
        )}
        <div>
          <FieldLabel htmlFor="plan-ata-ad">Plan Adı</FieldLabel>
          <input id="plan-ata-ad" className={inputCls} value={ad} maxLength={80} placeholder="Örn. LGS Hafta 14" onChange={(e) => setAd(e.target.value)} />
        </div>
        {plan && (
          <div id="plan-ata-hafta">
            <FieldLabel>Plan Haftası</FieldLabel>
            {tasinabilir ? (
              <>
                <div className="flex flex-wrap gap-2 items-center">
                  <button type="button" id="plan-hafta-ayni" className={chipCls(haftaMod === 'ayni')} onClick={() => setHaftaMod('ayni')}>
                    Bu Hafta Kalsın
                  </button>
                  <button type="button" id="plan-hafta-onceki" className={chipCls(haftaMod === 'prev')} onClick={() => setHaftaMod('prev')}>
                    Önceki Hafta
                  </button>
                  <button type="button" id="plan-hafta-sonraki" className={chipCls(haftaMod === 'next')} onClick={() => setHaftaMod('next')}>
                    Gelecek Hafta
                  </button>
                  <button type="button" id="plan-hafta-baska" className={chipCls(haftaMod === 'custom')} onClick={() => setHaftaMod('custom')}>
                    Başka Hafta
                  </button>
                  {haftaMod === 'custom' && (
                    <input type="date" id="plan-hafta-tarih" aria-label="Hafta içinden bir gün" value={haftaTarih} onChange={(e) => setHaftaTarih(e.target.value)} className={cx(inputCls, 'w-44')} />
                  )}
                </div>
                <p className="mt-1.5 text-xs text-muted">
                  {hedefHafta === weekStart ? 'Plan bu haftada kalır.' : <>Plan ve görevleri <strong>{weekRangeLabel(hedefHafta)}</strong> haftasına taşınır.</>}
                </p>
              </>
            ) : (
              <p className="text-xs text-muted" id="plan-hafta-kilit">
                {weekRangeLabel(weekStart)} · Gönderilmiş plan taşınmaz. Başka haftaya vermek için Başka Haftaya Kopyala kullanın.
              </p>
            )}
          </div>
        )}
        <div>
          <FieldLabel>Sınıflar</FieldLabel>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Planın sınıfları">
            {siniflar.map((cid) => {
              const on = secili.includes(cid);
              return (
                <button key={cid} type="button" data-ata-sinif={cid} aria-pressed={on} className={chipCls(on)} onClick={() => toggleSinif(cid)}>
                  {on && <Check className="w-3.5 h-3.5" />}
                  {sinifAdi(cid)} · {sinifSayisi.get(cid) || 0}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="plan-ata-sinif-ogr">Sınıftaki Öğrenciler</FieldLabel>
            <MultiCheckSelect
              id="plan-ata-sinif-ogr"
              options={sinifOgrencileri.map((s) => ({ id: s.id, label: s.name, sub: s.studentNumber ? `No ${s.studentNumber}` : undefined, group: sinifAdi(s.classId) }))}
              selected={sinifOgrencileri.filter((s) => !cikar.includes(s.id)).map((s) => s.id)}
              onChange={(sel) => setCikar(sinifOgrencileri.filter((s) => !sel.includes(s.id)).map((s) => s.id))}
              placeholder="Öğrenci seçin"
              allLabel="Sınıfların tüm öğrencileri"
              unit="öğrenci"
              searchable
              disabled={!sinifOgrencileri.length}
              emptyText="Önce sınıf seçin."
            />
          </div>
          <div>
            <FieldLabel htmlFor="plan-ata-ekle">Ayrıca Öğrenci</FieldLabel>
            <MultiCheckSelect
              id="plan-ata-ekle"
              options={disaridan.map((s) => ({ id: s.id, label: s.name, sub: s.studentNumber ? `No ${s.studentNumber}` : undefined, group: sinifAdi(s.classId) }))}
              selected={ekle.filter((id) => disaridan.some((s) => s.id === id))}
              onChange={setEkle}
              placeholder="Başka sınıftan öğrenci"
              allLabel="Hepsi"
              unit="öğrenci"
              searchable
              emptyText="Başka öğrenci yok."
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2" id="plan-ata-ozet">
          <div className="rounded-xl bg-brand-soft px-3 py-2.5">
            <p className="text-2xl font-bold text-brand-fg tabular-nums">{gidecek}</p>
            <p className="text-xs text-brand-fg">Öğrenciye Gidecek</p>
          </div>
          <div className="rounded-xl bg-surface-2 px-3 py-2.5" title="Başka koçun koçluk öğrencisi: planını yalnız koçu verir">
            <p className="text-2xl font-bold text-fg tabular-nums">{kocSayisi}</p>
            <p className="text-xs text-muted">Koçta · Atlanır</p>
          </div>
          <div className="rounded-xl bg-surface-2 px-3 py-2.5" title="Haftalık plan bölümü bu öğrencilere kapalı">
            <p className="text-2xl font-bold text-fg tabular-nums">{kapaliSayisi}</p>
            <p className="text-xs text-muted">Plan Kapalı</p>
          </div>
        </div>
        {hata && (
          <div role="alert" className="rounded-xl bg-danger-soft text-danger-fg px-3 py-2 text-xs font-semibold">
            {hata}
          </div>
        )}
      </div>
    </Modal>
  );
};

// ============================================================================ Başka haftaya kopyala
const KopyalaPenceresi: React.FC<{ plan: DersPlani; onClose: () => void; onKopyala: (hafta: string) => Promise<void> }> = ({ plan, onClose, onKopyala }) => {
  const [mod, setMod] = useState<'next' | 'custom'>('next');
  const [tarih, setTarih] = useState(addDaysYmd(plan.weekStart, 7));
  const [calisiyor, setCalisiyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const hedef = mod === 'next' ? addDaysYmd(plan.weekStart, 7) : weekStartOf(tarih || plan.weekStart, weekStartDayOf(plan.weekStart));
  const calistir = async () => {
    if (calisiyor) return;
    setCalisiyor(true);
    setHata(null);
    try {
      await onKopyala(hedef);
    } catch (e: any) {
      setHata(e?.message || 'Kopyalanamadı.');
    } finally {
      setCalisiyor(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      id="plan-copy-modal"
      size="sm" /* Aşama 608: tek kutulu kısa pencere küçük boyda (Kural 12.2) */
      icon={Copy}
      tone="brand"
      title="Planı Başka Haftaya Kopyala"
      description={`${plan.gorevler.length} görev · aynı sınıflar · yeni plan taslak başlar`}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>
            Vazgeç
          </button>
          <button type="button" id="plan-copy-run" className="ui-btn ui-btn-primary" disabled={calisiyor} onClick={calistir}>
            {calisiyor ? 'Kopyalanıyor…' : 'Kopyala'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 items-center">
          <button type="button" id="plan-copy-next" className={chipCls(mod === 'next')} onClick={() => setMod('next')}>
            Gelecek Hafta
          </button>
          <button type="button" id="plan-copy-custom" className={chipCls(mod === 'custom')} onClick={() => setMod('custom')}>
            Başka Hafta
          </button>
          {mod === 'custom' && <input type="date" id="plan-copy-date" value={tarih} onChange={(e) => setTarih(e.target.value)} className={cx(inputCls, 'w-44')} />}
        </div>
        <p className="text-xs text-muted">
          Hedef hafta: <strong>{weekRangeLabel(hedef)}</strong>
        </p>
        {hata && (
          <div role="alert" className="rounded-xl bg-danger-soft text-danger-fg px-3 py-2 text-xs font-semibold">
            {hata}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default SinifPlani;
