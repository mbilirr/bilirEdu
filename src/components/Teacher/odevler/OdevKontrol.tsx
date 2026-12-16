// Aşama 618: genişlik animasyonu kaldırıldı ve transition-all → transition (animasyonda yalnız transform/opacity/renk)
// Ödevler › Ödev Kontrol sekmesi (arama, süzgeçler, ödev şeritleri, teslim çizelgesi) (Aşama 361: ayrı parça, yalnız gerekince yüklenir)
// Aşama 624: ödev odaklı kontrol — sınıf seçmek zorunlu değil; şeritte ödevin bütün sınıfları (işaretli/toplam hapları),
// açılınca sınıf sekmeleri (Hepsi + her sınıf), toplu işaret yalnız İŞARETSİZLERE (eski işaretler değişmez — hata düzeltmesi),
// "Getirmedi" durumu, "Kontrolü bitir", "Veliye gönder" (tek ödev ya da seçilen ödevler). Teslimler haritadan okunur (hız).
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Plus, Clock, ChevronDown, X, Paperclip, Search, Send, CheckCircle2, RotateCcw, MessageSquareText } from 'lucide-react';
import { Homework, HomeworkCheckStatus } from '../../../types';
import { dataService } from '../../../services/dataService';
import { submissionHasContent, getSubmissionAttachmentCount } from '../SubmissionViewModal';
import { matchTurkishSearch } from '../../../utils/turkishSearch';
import { normalizeSubject } from '../../../lib/subjects';
import { profilResmi } from '../../../lib/profilResmi';
import { usePagedList, ShowMoreBar } from '../../../lib/listPaging';
import { bildir } from '../../../lib/bildirim';
import { ODEV_DURUM, ODEV_DURUM_SIRASI, durumSayilari, kayitliSonuc, odevDizini, odevOgrencileri, odevSinifIdleriHizli, odevSinifOzetleriHizli, sinifOzetleri, teslimAnahtari, teslimDizini } from '../../../lib/odevDurum';
import { VeliyeGonder } from './VeliyeGonder';
import { DonemOzeti } from './DonemOzeti'; // Aşama 712
import { useOdevBaglam } from './useOdevYonetimi';
import { sonTeslimMs } from '../../../lib/sonTeslim'; // Aşama 713
import { kontroldenSonraTeslim } from '../../../lib/odevTeslimZamani'; // Aşama 708

const durumDugmesi = (secili: boolean, d: HomeworkCheckStatus) =>
  `ui-btn ui-btn-sm dokunma-44 w-full border ${secili ? ODEV_DURUM[d].secili : 'bg-surface text-muted border-line hover:bg-surface-2 hover:text-fg'}`;

// Ödev sahibi ya da idare veliye gönderebilir (sunucu aynı kuralı denetler)
const veliyeGonderebilir = (hw: Homework) => dataService.isMine(hw) || dataService.isHeadAdmin() || dataService.isKurumAdmin();
// İşareti ödevin sahibi (ve genel yönetici) yazar (veritabanı: submissions_teacher_all / admin)
const isaretleyebilir = (hw: Homework) => dataService.isMine(hw) || dataService.isHeadAdmin();

export function OdevKontrol() {
  const { activeTab } = useOdevBaglam();
  return activeTab === 'tracker' ? <OdevKontrolIcerik /> : null;
}

function OdevKontrolIcerik() {
  const {
    homeworks, students, classes, teslimler, selectedHomeworkId, setSelectedHomeworkId, selectedClassIdForCheck, setSelectedClassIdForCheck,
    studentSearchInput, setStudentSearchInput, setSaveFeedback, isSavingChecks, setIsSavingChecks, showSaveError, setViewingSubmissionKey,
    trackerSearch, setTrackerSearch, trackerFilterSubject, setTrackerFilterSubject, formatDueDateTurkish, canGive, openHomeworkForm, dueInfoOf,
  } = useOdevBaglam();

  const sinifSuzgeci = selectedClassIdForCheck && classes.some((c) => c.id === selectedClassIdForCheck) ? selectedClassIdForCheck : '';
  const [secilenler, setSecilenler] = useState<Set<string>>(() => new Set());
  const [veliPanel, setVeliPanel] = useState<Homework[] | null>(null);
  const [donemAcik, setDonemAcik] = useState(false); // Aşama 712 (B13-03)
  const [sekme, setSekme] = useState<string>(''); // açık ödevde sınıf sekmesi ('' = Hepsi)
  const [ozet, setOzet] = useState<Map<string, { ogrenci: number; son: string }>>(() => new Map());
  const [ozetSurum, setOzetSurum] = useState(0);
  // Aşama 717 (B3-03): kaydı süren öğrencinin düğmeleri kilitli (hızlı iki dokunuşta iki yazma yarışmasın)
  const [bekleyen, setBekleyen] = useState<Set<string>>(() => new Set());
  const kilit = useRef(new Set<string>()); // ekran yenilenmeden gelen ikinci dokunuş için (durum bir sonraki çizimde güncellenir)
  // Aşama 717 (B3-07): işaretsiz öğrenci varken "Kontrolü bitir" onayı (telefonda ipucu görünmüyordu)
  const [bitirOnay, setBitirOnay] = useState<string | null>(null);
  const arama = useDeferredValue(trackerSearch.trim());
  const ogrArama = useDeferredValue(studentSearchInput.trim());

  // 1) Ödevin sınıfları (bir kez) ve sınıf süzgeci
  // Aşama 705: öğrenci / sınıf dizini bir kez kurulur; şerit özetleri sıralamadan hesaplanır (sonuç aynı)
  const dizin = useMemo(() => odevDizini(students, classes), [students, classes]);
  const sinifIdleri = useMemo(() => new Map(homeworks.map((h) => [h.id, odevSinifIdleriHizli(h, dizin)] as const)), [homeworks, dizin]);
  const sinifOdevleri = useMemo(
    () => (sinifSuzgeci ? homeworks.filter((h) => (sinifIdleri.get(h.id) || []).includes(sinifSuzgeci)) : homeworks),
    [homeworks, sinifIdleri, sinifSuzgeci]
  );
  const dersler = useMemo(
    () => Array.from(new Set(sinifOdevleri.map((h) => normalizeSubject(h.subject)).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'tr')),
    [sinifOdevleri]
  );
  const dersSuzgeci = trackerFilterSubject !== 'all' && dersler.includes(trackerFilterSubject) ? trackerFilterSubject : 'all';
  // Aşama 718 (B3-12): başkalarının ödevini gören (idare, zümre, rehberlik) için öğretmen süzgeci
  const [ogretmenSecimi, setOgretmenSecimi] = useState('');
  const sahipler = useMemo(() => {
    if (!dataService.seesOthersWork()) return new Map<string, { id: string; name: string }>();
    return new Map(sinifOdevleri.map((h) => [h.id, dataService.homeworkOwner(h)] as const));
  }, [sinifOdevleri]);
  const ogretmenler = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of sahipler.values()) m.set(o.id, o.name);
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [sahipler]);
  const ogretmenSuzgeci = ogretmenSecimi && ogretmenler.some((o) => o.id === ogretmenSecimi) ? ogretmenSecimi : '';

  // 2) Arama + ders; sıralama: önce süresi bugün dolan/dolmuş (en yenisi üstte), sonra yaklaşanlar (en yakını üstte)
  const seritler = useMemo(() => {
    const gun = new Date();
    gun.setHours(23, 59, 59, 999);
    const bugunSonu = gun.getTime();
    const ms = (hw: Homework) => {
      const t = sonTeslimMs(hw.dueDate); // Aşama 713
      return isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
    };
    return sinifOdevleri
      .filter((hw) => dersSuzgeci === 'all' || normalizeSubject(hw.subject) === dersSuzgeci)
      .filter((hw) => !ogretmenSuzgeci || sahipler.get(hw.id)?.id === ogretmenSuzgeci)
      .filter((hw) => !arama || matchTurkishSearch([hw.title, hw.subject, hw.description, ...(hw.outcomes || []), ...(hw.learningOutcomes || [])].filter(Boolean).join(' '), arama))
      .sort((a, b) => {
        const ta = ms(a);
        const tb = ms(b);
        const pa = ta <= bugunSonu;
        const pb = tb <= bugunSonu;
        if (pa !== pb) return pa ? -1 : 1;
        return pa ? tb - ta : ta - tb;
      });
  }, [sinifOdevleri, dersSuzgeci, arama, ogretmenSuzgeci, sahipler]);
  const sayfa = usePagedList(seritler, `${sinifSuzgeci}|${dersSuzgeci}|${arama}|${ogretmenSuzgeci}`);
  const acik = seritler.find((h) => h.id === selectedHomeworkId) || null;
  const gorunenSeritler = acik && !sayfa.visible.includes(acik) ? [...sayfa.visible, acik] : sayfa.visible;

  // 3) "Veliye gitti · N" (görünen şeritler için tek istek)
  const ozetAnahtari = gorunenSeritler.map((h) => h.id).join(',');
  useEffect(() => {
    let iptal = false;
    if (!ozetAnahtari) return;
    dataService
      .odevVeliGonderimOzeti(ozetAnahtari.split(','))
      .then((m) => !iptal && setOzet(m))
      .catch(() => undefined);
    return () => {
      iptal = true;
    };
  }, [ozetAnahtari, ozetSurum]);

  // Seçilenlerden listede kalmayanlar düşer
  const seciliOdevler = useMemo(() => homeworks.filter((h) => secilenler.has(h.id)), [homeworks, secilenler]);

  // Aşama 705: kapalı şeritlerin sınıf hapları (görünen şeritler için, veri değişince bir kez)
  const tDizin = useMemo(() => teslimDizini(teslimler.values()), [teslimler]);
  const seritOzeti = useMemo(
    () => new Map(gorunenSeritler.filter((h) => h.id !== acik?.id).map((h) => [h.id, odevSinifOzetleriHizli(h, dizin, teslimler, tDizin)] as const)),
    [gorunenSeritler, acik, dizin, teslimler, tDizin]
  );

  // 4) Açık ödevin öğrencileri, sekme ve sayaçlar
  const acikOgrenciler = useMemo(() => (acik ? odevOgrencileri(acik, students, classes) : []), [acik, students, classes]);
  const acikSiniflar = useMemo(() => (acik ? sinifOzetleri(acik, acikOgrenciler, teslimler, classes) : []), [acik, acikOgrenciler, teslimler, classes]);
  const etkinSekme = acikSiniflar.length > 1 && acikSiniflar.some((s) => s.id === sekme) ? sekme : acikSiniflar.length === 1 ? acikSiniflar[0].id : '';
  const sekmeOgrencileri = useMemo(() => (etkinSekme ? acikOgrenciler.filter((s) => s.classId === etkinSekme) : acikOgrenciler), [acikOgrenciler, etkinSekme]);
  const sayilar = useMemo(() => (acik ? durumSayilari(acik.id, sekmeOgrencileri, teslimler) : null), [acik, sekmeOgrencileri, teslimler]);
  const listedekiler = useMemo(
    () => (ogrArama ? sekmeOgrencileri.filter((s) => matchTurkishSearch(s.name, ogrArama) || (s.studentNumber || '').includes(ogrArama)) : sekmeOgrencileri),
    [sekmeOgrencileri, ogrArama]
  );
  const ogrSayfa = usePagedList(listedekiler, `${acik?.id || ''}|${etkinSekme}|${ogrArama}`);
  const sinifAdi = useMemo(() => new Map(classes.map((c) => [c.id, c.name] as const)), [classes]);
  const durumOf = (hwId: string, sid: string) => {
    return kayitliSonuc(teslimler.get(teslimAnahtari(hwId, sid))); // Aşama 709: tek kural (sayaçlarla aynı)
  };
  // Aşama 718 (B3-08): toplu işaretin gideceği öğrenci sayısı (arama doluysa yalnız görünenler)
  const topluHedefSayisi = acik ? (ogrArama ? listedekiler.filter((s) => !durumOf(acik.id, s.id)).length : sayilar?.bos || 0) : 0;

  if (homeworks.length === 0) {
    return (
      <div className="bg-surface border border-line rounded-2xl p-12 text-center shadow-sm">
        <div className="w-16 h-16 rounded-2xl bg-brand/10 border border-brand/20 text-brand-fg flex items-center justify-center mx-auto mb-4">
          <BookOpen className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-fg mb-2">Henüz Kayıtlı Ödev Bulunmuyor</h3>
        <p className="text-sm text-muted max-w-md mx-auto mb-6">
          {canGive ? 'Ödev kontrolü yapabilmek için lütfen önce sisteme bir ödev ekleyiniz.' : 'Öğretmenler ödev verdiğinde burada görünür.'}
        </p>
        {canGive && (
          <button type="button" onClick={() => openHomeworkForm('create')} className="ui-btn ui-btn-primary">
            <Plus className="w-4 h-4" />
            <span>İlk Ödevi Oluştur</span>
          </button>
        )}
      </div>
    );
  }

  // Durum düğmesi: anında kaydedilir
  // Aşama 717 (B3-04): seçili düğmeye yeniden dokunmak işareti kaldırır (status null)
  const isaretle = async (hw: Homework, studentId: string, status: HomeworkCheckStatus | null) => {
    const anahtar = `${hw.id}|${studentId}`;
    if (kilit.current.has(anahtar)) return;
    kilit.current.add(anahtar);
    setBekleyen((x) => new Set(x).add(anahtar));
    try {
      await dataService.saveHomeworkCheckStatuses(hw.id, [{ studentId, checkStatus: status }]);
    } catch (err: any) {
      showSaveError(err, status ? 'Kontrol durumu kaydedilemedi.' : 'İşaret kaldırılamadı.');
    } finally {
      kilit.current.delete(anahtar);
      setBekleyen((x) => {
        const n = new Set(x);
        n.delete(anahtar);
        return n;
      });
    }
  };
  // Aşama 624 (hata): toplu işaret yalnız işaretsiz öğrencilere; daha önce işaretlenmiş olanlar korunur
  const isaretsizlere = async (hw: Homework, status: HomeworkCheckStatus) => {
    // Aşama 718 (B3-08): öğrenci araması doluysa yalnız aramada görünen işaretsizlere
    const hedef = (ogrArama ? listedekiler : sekmeOgrencileri).filter((s) => !durumOf(hw.id, s.id));
    if (!hedef.length || isSavingChecks) return;
    setIsSavingChecks(true);
    try {
      await dataService.saveHomeworkCheckStatuses(hw.id, hedef.map((s) => ({ studentId: s.id, checkStatus: status })));
      setSaveFeedback(`${hedef.length} öğrenci "${ODEV_DURUM[status].ad}" olarak kaydedildi.`);
    } catch (err: any) {
      showSaveError(err, 'Toplu kontrol durumu kaydedilemedi.');
    } finally {
      setIsSavingChecks(false);
    }
  };
  const kontrolBitir = async (hw: Homework, bitti: boolean) => {
    try {
      await dataService.setHomeworkKontrolBitti(hw.id, bitti);
      bildir({ baslik: bitti ? 'Kontrol bitti olarak işaretlendi' : 'Kontrol yeniden açıldı' });
    } catch (err: any) {
      showSaveError(err, 'Kontrol durumu kaydedilemedi.');
    }
  };

  const seritAc = (hw: Homework, sinifId = '') => {
    setStudentSearchInput('');
    if (acik && acik.id === hw.id && !sinifId) {
      setSelectedHomeworkId('');
      return;
    }
    setSekme(sinifId || (sinifSuzgeci && (sinifIdleri.get(hw.id) || []).includes(sinifSuzgeci) ? sinifSuzgeci : ''));
    setSelectedHomeworkId(hw.id);
    setTimeout(() => document.getElementById(`hw-strip-${hw.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  const secimDegistir = (id: string) =>
    setSecilenler((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const suzgecVar = Boolean(selectedClassIdForCheck) || dersSuzgeci !== 'all' || trackerSearch.trim() !== '' || !!ogretmenSuzgeci;
  const suzgecTemizle = () => {
    setOgretmenSecimi('');
    setTrackerSearch('');
    setTrackerFilterSubject('all');
    setSelectedClassIdForCheck('');
    setSelectedHomeworkId('');
  };

  return (
    <div className="space-y-4">
      {/* Arama ve süzgeç çubuğu (Tüm Ödevler ekranıyla aynı düzen) */}
      <div id="tracker-filter-bar" className="bg-surface border border-line rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
              <input
                type="text"
                id="tracker-search-input"
                value={trackerSearch}
                onChange={(e) => setTrackerSearch(e.target.value)}
                placeholder="Ödev başlığı, ders veya konu ara..."
                className="ui-field w-full pl-9 pr-8"
              />
              {trackerSearch && (
                <button type="button" onClick={() => setTrackerSearch('')} aria-label="Aramayı temizle" className="ui-input-btn right-2.5">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <select
              id="tracker-class-select"
              aria-label="Sınıf seçiniz"
              value={sinifSuzgeci}
              onChange={(e) => {
                setSelectedClassIdForCheck(e.target.value);
                setStudentSearchInput('');
              }}
              className="ui-field w-auto font-medium cursor-pointer text-fg-2"
            >
              <option value="">Tüm sınıflar</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              id="tracker-subject-select"
              aria-label="Ders seçiniz"
              value={dersSuzgeci}
              onChange={(e) => setTrackerFilterSubject(e.target.value)}
              className="ui-field w-auto text-fg-2 font-medium cursor-pointer"
            >
              <option value="all">Tüm dersler</option>
              {dersler.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {ogretmenler.length > 1 && (
              <select
                id="tracker-teacher-select"
                aria-label="Öğretmene göre"
                value={ogretmenSuzgeci}
                onChange={(e) => setOgretmenSecimi(e.target.value)}
                className="ui-field w-auto max-w-[12rem] max-sm:w-full max-sm:max-w-none text-fg-2 font-medium cursor-pointer"
              >
                <option value="">Tüm öğretmenler</option>
                {ogretmenler.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
            {suzgecVar && (
              <button type="button" onClick={suzgecTemizle} className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32">
                <X className="w-3.5 h-3.5" />
                <span>Süzgeci temizle</span>
              </button>
            )}
            <button type="button" id="donem-ozeti-ac" onClick={() => setDonemAcik(true)} className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32">
              <span>Dönem özeti</span>
            </button>
          </div>
          <span className="text-xs text-muted font-medium shrink-0">
            {sinifSuzgeci ? (
              <>
                <strong className="text-fg">{sinifAdi.get(sinifSuzgeci)}</strong> · {seritler.length} ödev
              </>
            ) : (
              <>{seritler.length} ödev</>
            )}
          </span>
        </div>
      </div>

      {/* Seçilen ödevler: sonuçları tek gönderimde veliye */}
      {secilenler.size > 0 && (
        <div id="odev-coklu-secim" className="bg-surface border border-brand/30 rounded-2xl px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-fg-2">
            <b className="text-fg tabular-nums">{seciliOdevler.length}</b> ödev seçildi
          </span>
          <div className="flex gap-2">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32" onClick={() => setSecilenler(new Set())}>
              Seçimi temizle
            </button>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" disabled={!seciliOdevler.length} onClick={() => setVeliPanel(seciliOdevler)}>
              <Send className="w-3.5 h-3.5" />
              Veliye gönder
            </button>
          </div>
        </div>
      )}

      {seritler.length === 0 ? (
        <div className="bg-surface border border-line rounded-2xl p-10 text-center shadow-sm space-y-3">
          <Search className="w-10 h-10 mx-auto text-subtle" />
          <p className="text-sm font-bold text-fg">
            {sinifOdevleri.length === 0 && sinifSuzgeci ? `${sinifAdi.get(sinifSuzgeci) || 'Bu'} sınıfına verilmiş ödev bulunmuyor.` : 'Seçimlerinize uygun ödev bulunamadı.'}
          </p>
          {suzgecVar && (
            <button type="button" onClick={suzgecTemizle} className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32">
              Süzgeci temizle
            </button>
          )}
        </div>
      ) : (
        <div id="tracker-hw-strips" className="space-y-2.5">
          {gorunenSeritler.map((hw) => {
            const isOpen = acik?.id === hw.id;
            const siniflar = isOpen ? acikSiniflar : seritOzeti.get(hw.id) || [];
            const toplam = siniflar.reduce((a, s) => a + s.toplam, 0);
            const isaretli = siniflar.reduce((a, s) => a + s.isaretli, 0);
            const pct = toplam > 0 ? Math.round((isaretli / toplam) * 100) : 0;
            const due = dueInfoOf(hw.dueDate);
            const kaynak = (hw.resources?.length || 0) + (hw.attachmentUrl ? 1 : 0);
            const veliGitti = ozet.get(hw.id)?.ogrenci || 0;
            const gonderebilir = veliyeGonderebilir(hw);
            const yazabilir = isaretleyebilir(hw);
            const bos = sayilar ? sayilar.bos : 0;
            return (
              <div
                key={hw.id}
                id={`hw-strip-${hw.id}`}
                className={`rounded-2xl border bg-surface transition scroll-mt-24 ${isOpen ? 'border-brand ring-2 ring-brand/15 shadow-md' : 'border-line hover:border-line-strong shadow-sm'}`}
              >
                <div className="p-3.5 sm:p-4 flex items-start gap-3">
                  {gonderebilir ? (
                    // Aşama 713 (B22-03): 16 px kutu parmakla zor tutturuluyordu; dokunma alanı yaklaşık 40 px etiket
                    <label className="-m-3.5 mt-0 p-3.5 shrink-0 cursor-pointer inline-flex" id={`hw-sec-${hw.id}`}>
                      <input
                        type="checkbox"
                        className="w-4 h-4 accent-(--color-brand) cursor-pointer"
                        checked={secilenler.has(hw.id)}
                        onChange={() => secimDegistir(hw.id)}
                        aria-label={`${hw.title} ödevini seç`}
                      />
                    </label>
                  ) : (
                    <span className="w-4 shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1 flex flex-col md:flex-row md:items-center gap-3 md:gap-5">
                    <button type="button" onClick={() => seritAc(hw)} aria-expanded={isOpen} className="min-w-0 flex-1 text-left cursor-pointer" data-serbest="şerit başlığı (tıklanan yüzey)">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-brand-soft text-brand-fg">{hw.subject}</span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-lg inline-flex items-center gap-1 ${due.cls}`}>
                          <Clock className="w-3 h-3" />
                          {due.label}
                        </span>
                        {kaynak > 0 && (
                          <span className="text-xs font-medium px-2 py-0.5 rounded-lg bg-surface-2 text-muted inline-flex items-center gap-1">
                            <Paperclip className="w-3 h-3" />
                            {kaynak} kaynak
                          </span>
                        )}
                        {hw.kontrolBittiAt && <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-success-soft text-success-fg">Kontrol bitti</span>}
                        {veliGitti > 0 && <span className="text-xs font-medium px-2 py-0.5 rounded-lg bg-surface-2 text-muted">Veliye gitti · {veliGitti}</span>}
                      </div>
                      <h4 className="text-sm font-bold text-fg truncate">{hw.title}</h4>
                      <p className="text-xs text-muted truncate mt-0.5">
                        Son teslim: {formatDueDateTurkish(hw.dueDate)}
                        {hw.description ? ` · ${hw.description}` : ''}
                      </p>
                    </button>
                    <div className="flex items-center gap-3 md:w-[22rem] shrink-0">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap gap-1" aria-label="Sınıflara göre kontrol">
                          {siniflar.map((s) => {
                            const tam = s.toplam > 0 && s.isaretli === s.toplam;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => seritAc(hw, siniflar.length > 1 ? s.id : '')}
                                title={`${s.ad}: ${s.isaretli} / ${s.toplam} işaretlendi${tam ? ' (bitti)' : ''}`}
                                className={`ui-secim h-6 px-2 tabular-nums ${tam ? 'bg-success-soft text-success-fg border-success/30' : ''}`}
                              >
                                {s.ad} {s.isaretli}/{s.toplam}
                              </button>
                            );
                          })}
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-3 overflow-hidden mt-1.5">
                          <div className={`h-full rounded-full ${isaretli === toplam && toplam > 0 ? 'bg-success' : 'bg-brand'}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => seritAc(hw)}
                        aria-expanded={isOpen}
                        className={`ui-btn ui-btn-sm h-8 w-28 shrink-0 ${isOpen ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
                      >
                        {isOpen ? 'Kapat' : 'Kontrol Et'}
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                  </div>
                </div>

                {isOpen && sayilar && (
                  <div id="hw-check-panel" className="border-t border-line p-3.5 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="relative w-full sm:w-64">
                        <Search className="w-3.5 h-3.5 text-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={studentSearchInput}
                          onChange={(e) => setStudentSearchInput(e.target.value)}
                          placeholder="Öğrenci adı veya numarası ara..."
                          aria-label="Öğrenci ara"
                          className="ui-field w-full pl-8 pr-3"
                        />
                      </div>
                      <div className="flex gap-2">
                        {yazabilir && (
                          <button
                            type="button"
                            className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32"
                            onClick={() => (!hw.kontrolBittiAt && bos > 0 ? setBitirOnay(hw.id) : kontrolBitir(hw, !hw.kontrolBittiAt))}
                            title={!hw.kontrolBittiAt && bos > 0 ? `${bos} öğrenci işaretsiz` : undefined}
                            id={`hw-kontrol-bitir-${hw.id}`}
                          >
                            {hw.kontrolBittiAt ? <RotateCcw className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                            {hw.kontrolBittiAt ? 'Yeniden aç' : 'Kontrolü bitir'}
                          </button>
                        )}
                        {gonderebilir && (
                          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" onClick={() => setVeliPanel([hw])}>
                            <Send className="w-3.5 h-3.5" />
                            Veliye gönder
                          </button>
                        )}
                      </div>
                    </div>
                    {bitirOnay === hw.id && !hw.kontrolBittiAt && bos > 0 && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-2 p-2" role="alert" id="hw-kontrol-bitir-onay">
                        <span className="mr-auto text-xs font-semibold text-fg">{bos} öğrenci işaretsiz. Yine de kontrol bitirilsin mi?</span>
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8" onClick={() => setBitirOnay(null)}>
                          Vazgeç
                        </button>
                        <button
                          type="button"
                          className="ui-btn ui-btn-primary ui-btn-sm h-8"
                          id="hw-kontrol-bitir-evet"
                          onClick={() => {
                            setBitirOnay(null);
                            void kontrolBitir(hw, true);
                          }}
                        >
                          Evet, bitir
                        </button>
                      </div>
                    )}

                    {acikSiniflar.length > 1 && (
                      <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Ödevin verildiği sınıflar">
                        {[{ id: '', ad: 'Hepsi', toplam, isaretli }, ...acikSiniflar].map((s) => {
                          const sec = etkinSekme === s.id;
                          return (
                            <button
                              key={s.id || 'hepsi'}
                              type="button"
                              role="tab"
                              aria-selected={sec}
                              onClick={() => setSekme(s.id)}
                              data-serbest="sınıf sekmesi (ilerleme çubuklu kart)"
                              className={`shrink-0 min-w-28 text-left rounded-xl border px-3 py-2 transition-colors ${sec ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:border-line-strong'}`}
                            >
                              <span className="block text-xs font-bold text-fg">{s.ad}</span>
                              <span className="block text-xs text-muted tabular-nums">
                                {s.isaretli} / {s.toplam}
                                {s.toplam > 0 && s.isaretli === s.toplam ? ' · bitti' : ''}
                              </span>
                              <span className="mt-1.5 block h-1 rounded-full bg-surface-3 overflow-hidden">
                                <span className={`block h-full ${s.toplam > 0 && s.isaretli === s.toplam ? 'bg-success' : 'bg-brand'}`} style={{ width: `${s.toplam ? Math.round((s.isaretli / s.toplam) * 100) : 0}%` }} />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                      {ODEV_DURUM_SIRASI.map((d) => (
                        <div key={d} className="p-2 rounded-xl bg-surface-2 border border-line text-center">
                          <span className={`text-xs uppercase font-bold block ${ODEV_DURUM[d].yazi}`}>{ODEV_DURUM[d].ad}</span>
                          <span className="text-base font-bold text-fg tabular-nums">{sayilar[d]}</span>
                        </div>
                      ))}
                      <div className="p-2 rounded-xl bg-surface border border-dashed border-line-strong text-center">
                        <span className="text-xs uppercase font-bold block text-muted">İşaretsiz</span>
                        <span className="text-base font-bold text-fg tabular-nums">{sayilar.bos}</span>
                      </div>
                    </div>

                    {yazabilir && (
                      <div className="p-3 rounded-xl bg-surface-2/80 border border-line flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-fg-2">
                          {ogrArama ? `Aramadaki işaretsiz ${topluHedefSayisi} öğrenciye:` : `İşaretsiz ${sayilar.bos} öğrenciye${etkinSekme ? ` (${sinifAdi.get(etkinSekme) || ''})` : ''}:`}
                        </span>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 w-full sm:w-auto">
                          {ODEV_DURUM_SIRASI.map((d) => (
                            <button key={d} type="button" disabled={!topluHedefSayisi || isSavingChecks} onClick={() => isaretsizlere(hw, d)} className={`${durumDugmesi(false, d)} sm:w-24`}>
                              {ODEV_DURUM[d].ad}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {sekmeOgrencileri.length === 0 ? (
                      <div className="py-8 text-center text-subtle text-xs">Bu ödevin öğrencisi bulunmuyor.</div>
                    ) : listedekiler.length === 0 ? (
                      <div className="py-8 text-center text-subtle text-xs">"{studentSearchInput}" aramasına uygun öğrenci bulunamadı.</div>
                    ) : (
                      <div className="border border-line rounded-xl overflow-hidden bg-surface shadow-xs">
                        <div className="divide-y divide-line">
                          {ogrSayfa.visible.map((std, idx) => {
                            const durum = durumOf(hw.id, std.id);
                            const sub = teslimler.get(teslimAnahtari(hw.id, std.id));
                            const ekli = sub && submissionHasContent(sub);
                            return (
                              <div key={std.id} className="p-3 sm:p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="w-6 text-center text-xs font-mono text-subtle font-semibold shrink-0">{idx + 1}</span>
                                  <img src={profilResmi(std, 'student')} alt="" className="w-8 h-8 rounded-full bg-surface-2 object-cover border border-line shrink-0" referrerPolicy="no-referrer" />
                                  <div className="min-w-0">
                                    <h4 className="text-sm font-bold text-fg truncate">
                                      {std.name}
                                      {!etkinSekme && acikSiniflar.length > 1 && <span className="ml-1.5 text-xs font-medium text-subtle">{sinifAdi.get(std.classId) || ''}</span>}
                                    </h4>
                                    {ekli && (
                                      <button type="button" onClick={() => setViewingSubmissionKey({ homeworkId: hw.id, studentId: std.id })} className="ui-link mt-0.5 inline-flex items-center gap-1">
                                        <Paperclip className="w-3 h-3" />
                                        <span>
                                          Teslimi Gör{sub.ayrintiYok ? '' : getSubmissionAttachmentCount(sub) > 0 ? ` (${getSubmissionAttachmentCount(sub)} ek)` : ' (not)'}
                                          {sub.status === 'late' ? ' · Geç' : ''}
                                        </span>
                                      </button>
                                    )}
                                    {/* Aşama 708: işaretten sonra gelen teslim (öğretmen yeniden bakmalı) */}
                                    {kontroldenSonraTeslim(sub) && (
                                      <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded-lg text-xs font-bold border bg-info-soft text-info-fg border-info/30">
                                        Kontrolden sonra teslim
                                      </span>
                                    )}
                                    {/* Aşama 712 (B13-01): öğrenciye kısa geri bildirim / puan (teslimi olmasa da) */}
                                    {(yazabilir || sub?.feedback || (sub?.score !== null && sub?.score !== undefined)) && (
                                      <button
                                        type="button"
                                        id={`geri-bildirim-${hw.id}-${std.id}`}
                                        onClick={() => setViewingSubmissionKey({ homeworkId: hw.id, studentId: std.id })}
                                        className="ui-link mt-0.5 ml-2 inline-flex items-center gap-1 min-h-6"
                                      >
                                        <MessageSquareText className="w-3 h-3" aria-hidden="true" />
                                        <span>
                                          {sub?.feedback || (sub?.score !== null && sub?.score !== undefined)
                                            ? `Geri bildirim${sub?.score !== null && sub?.score !== undefined ? ` · ${sub.score}` : ''}`
                                            : 'Geri bildirim yaz'}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 shrink-0 md:w-[37rem]" role="group" aria-label={`${std.name} kontrol durumu`}>
                                  {ODEV_DURUM_SIRASI.map((d) => (
                                    <button
                                      key={d}
                                      type="button"
                                      aria-pressed={durum === d}
                                      aria-busy={bekleyen.has(`${hw.id}|${std.id}`) || undefined}
                                      disabled={!yazabilir || bekleyen.has(`${hw.id}|${std.id}`)}
                                      title={!yazabilir ? 'Yalnız ödevi veren öğretmen işaretler' : sub?.checkStatus === d ? 'Yeniden dokunursanız işaret kalkar' : undefined}
                                      // Aşama 717 (B3-04): öğretmenin kendi işaretine yeniden dokunmak işareti kaldırır; öğrencinin
                                      // teslimiyle gelen "Yaptı" (işaret yok) aynı kalır
                                      onClick={() => (sub?.checkStatus === d ? isaretle(hw, std.id, null) : durum !== d && isaretle(hw, std.id, d))}
                                      className={durumDugmesi(durum === d, d)}
                                    >
                                      {ODEV_DURUM[d].ad}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <ShowMoreBar remaining={ogrSayfa.remaining} total={ogrSayfa.total} shown={ogrSayfa.visible.length} onMore={ogrSayfa.showMore} onAll={ogrSayfa.showAll} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} />
        </div>
      )}

      {donemAcik && (
        <DonemOzeti
          homeworks={homeworks.filter(isaretleyebilir)}
          teslimler={teslimler}
          students={students}
          classes={classes}
          ilkSinif={sinifSuzgeci}
          ilkDers={dersSuzgeci === 'all' ? '' : dersSuzgeci}
          onClose={() => setDonemAcik(false)}
        />
      )}

      {veliPanel && (
        <VeliyeGonder
          hws={veliPanel}
          students={students}
          classes={classes}
          teslimler={teslimler}
          onClose={() => setVeliPanel(null)}
          onGonderildi={() => {
            setOzetSurum((n) => n + 1);
            setSecilenler(new Set());
          }}
        />
      )}
    </div>
  );
}
export default OdevKontrol;
