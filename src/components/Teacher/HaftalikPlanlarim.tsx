// Aşama 618: genişlik animasyonu kaldırıldı ve transition-all → transition (animasyonda yalnız transform/opacity/renk)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, CheckSquare, ChevronDown, ChevronRight, FileSpreadsheet, MailCheck, Repeat, School, Send, Trash2, User as UserIcon, Users } from 'lucide-react';
import { appConfirm } from '../../lib/appDialog'; // Aşama 592
import type { Student } from '../../types';
import { StudentSearchSelect } from '../Common/StudentSearchSelect'; // Aşama 591
import { ConfirmDeleteModal } from '../Common/ConfirmDeleteModal'; // Aşama 591
import { PICKER_CTRL_CLS } from './FormParts';
import { PlanSonucPenceresi } from './PlanSonucPenceresi'; // Aşama 546
import { addDaysYmd, planDayName, weekRangeLabel, ymd } from '../../services/studyPlanService';
import { planlarim, type PlanOzeti } from '../../services/dersPlaniService'; // Aşama 538
import { cx, EmptyState, Segmented } from '../ui/kit';
import { YuklemeHatasi } from '../ui/Durum';

// ============================================================================
// Aşama 520 → 538: Haftalık Planlarım — öğretmenin sınıf planları (tek kayıt, SQL 536), geçmiş dahil.
//  * Sayılar tek RPC'den gelir (ders_planlarim); görev satırları istemciye inmez.
//  * Süren = bugünü kapsayan ve gelecek haftalar; Geçmiş = biten haftalar; Taslaklar = gönderilmemiş planlar.
//  * Aç → sınıf planı o plan seçili açılır; Yeniden Kullan → aynı yerde "Başka haftaya kopyala" açılır.
//  * Aşama 590: öğrenci modunda verilen planlar da listelenir (tur = 'ogrenci'; öğrenci + hafta başına bir satır).
//    Satıra tıklamak planı açar (ayrı "Aç" düğmesi kalktı); öğrenci planında Yeniden Kullan → "Başkalarına / başka haftaya uygula".
//  * Aşama 590b: TASLAK sınıf planı tek satır ("8/D Haftalık Planı"); GÖNDERİLMİŞ sınıf planının altında öğrenci öğrenci
//    satırlar (tur = 'sinif_ogrenci'; tıklayınca o öğrencinin o haftası açılır). Sayılar ve sekmeler yalnız planları sayar.
//  * Aşama 591: öğrenci süzgeci (seçilen öğrencinin planları: kendi planı, içinde olduğu gönderilmiş sınıf planı, sınıfının
//    taslak sınıf planı) ve seçerek silme ("Sil" → satır başında tik, en üstte "Tümünü seç"; onay penceresinden sonra silinir).
//  * Aşama 592: düğme "Seç" oldu; seçim çubuğunda Taslaklar sekmesinde "Gönder (N)": seçilen taslaklar öğrencilere ödev
//    olarak tek seferde gönderilir (sınıf planı planGonder, öğrenci planı yalnız benim görevlerim + Soru Kaydet aktarımı).
//  * Aşama 600: ödev olarak GÖNDERİLMEMİŞ öğrenci planları aynı hafta + aynı sınıf için TEK satır ("8/D Haftalık Planı ·
//    28 öğrenci"); tıklayınca öğrencileri açılır. Seç / Gönder / Sil grubun bütün öğrencilerine uygulanır. Gönderilmiş
//    öğrenci planları eskisi gibi öğrenci öğrenci görünür.
// ============================================================================

type Sekme = 'suren' | 'gecmis' | 'taslak';
const ARALIK = 84; // gün: ilk yüklemede son 12 hafta; "Daha Eski" 12 hafta daha getirir

const yuzde = (a: number, b: number) => (b > 0 ? Math.round((a * 100) / b) : null);

const Cubuk: React.FC<{ deger: number | null; ad: string }> = ({ deger, ad }) => (
  <div className="w-full" title={deger === null ? `${ad}: yok` : `${ad}: %${deger}`}>
    <div className="flex items-baseline justify-between text-2xs text-muted mb-0.5">
      <span>{ad}</span>
      <span className="font-semibold tabular-nums text-fg-2">{deger === null ? '–' : `%${deger}`}</span>
    </div>
    <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
      <div className="h-full rounded-full bg-fg" style={{ width: `${deger || 0}%` }} />
    </div>
  </div>
);

// Aşama 590: sekme sayısı adın yanında ayrı küçük rozet ("Taslaklar1" gibi yapışık görünmesin); 0 ise gösterilmez
const Rozet: React.FC<{ n: number }> = ({ n }) =>
  n > 0 ? <span className="ml-1 min-w-[1.25rem] rounded-full bg-surface-2 px-1.5 text-2xs leading-5 tabular-nums text-fg-2">{n}</span> : null;

// Aşama 590b: sınıf planı adı yoksa "8/D Haftalık Planı"
const planAdi = (r: PlanOzeti) => r.ad || (r.tur === 'sinif' ? (r.siniflar ? `${r.siniflar} Haftalık Planı` : 'Adsız Plan') : r.siniflar || 'Öğrenci');

// Aşama 600: taslak öğrenci planlarını hafta + sınıf ile topla (en az 2 öğrenci). Grup satırı PlanOzeti biçiminde
// (id = "grup:hafta|sınıf", sayılar üyelerin toplamı); üyeleri ayrı haritada.
// Aşama 600b: Geçmiş sekmesinde gönderilmiş öğrenci planları da aynı biçimde toplanır (gönderilmiş / taslak ayrı grup).
const GRUP = 'grup:';
const grupMu = (r: PlanOzeti) => r.id.startsWith(GRUP);
function taslaklariTopla(list: PlanOzeti[]): { ogeler: PlanOzeti[]; uyeler: Map<string, PlanOzeti[]> } {
  const kova = new Map<string, PlanOzeti[]>();
  const anahtarOf = (r: PlanOzeti) => `${GRUP}${r.gonderildiAt ? 'g' : 't'}|${r.weekStart}|${r.siniflar}`;
  for (const r of list) if (r.tur === 'ogrenci') {
    const k = anahtarOf(r);
    kova.set(k, [...(kova.get(k) || []), r]);
  }
  const uyeler = new Map<string, PlanOzeti[]>();
  const ogeler: PlanOzeti[] = [];
  for (const r of list) {
    const k = anahtarOf(r);
    const g = r.tur === 'ogrenci' ? kova.get(k) : undefined;
    if (!g || g.length < 2) {
      ogeler.push(r);
      continue;
    }
    if (uyeler.has(k)) continue; // grup ilk üyesinin yerinde bir kez
    const sirali = [...g].sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
    uyeler.set(k, sirali);
    const top = (f: (x: PlanOzeti) => number) => g.reduce((t, x) => t + f(x), 0);
    ogeler.push({
      ...r,
      id: k,
      studentId: '',
      ad: r.siniflar ? `${r.siniflar} Haftalık Planı` : 'Sınıfsız Öğrenciler',
      ogrenci: g.length,
      gorev: Math.max(...g.map((x) => x.gorev)),
      satir: top((x) => x.satir),
      yapilan: top((x) => x.yapilan),
      soru: top((x) => x.soru),
      soruYapilan: top((x) => x.soruYapilan),
    });
  }
  return { ogeler, uyeler };
}

const dugmeCls =
  'ui-btn ui-btn-secondary ui-btn-sm w-32 justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 active:scale-[0.97]';

export const HaftalikPlanlarim: React.FC<{
  onAc: (plan: PlanOzeti, kopyala: boolean) => void;
  /** Aşama 590: öğrenci planının öğrencisi öğretmenin listesinde mi (değilse satır açılmaz) */
  ogrenciVar: (studentId: string) => boolean;
  /** Aşama 591: öğrenci süzgeci için öğretmenin öğrencileri */
  students: Student[];
  /** Aşama 591: seçilen planları siler (hata olursa fırlatır); bittiğinde liste yeniden okunur */
  onSil: (planlar: PlanOzeti[]) => Promise<void>;
  /** Aşama 592: seçilen taslakları öğrencilere gönderir (hata olursa fırlatır) */
  onGonder: (planlar: PlanOzeti[]) => Promise<void>;
}> = ({ onAc, ogrenciVar, students, onSil, onGonder }) => {
  const bugun = ymd(new Date());
  const [sekme, setSekme] = useState<Sekme>('suren');
  const [from, setFrom] = useState(() => addDaysYmd(bugun, -ARALIK));
  const [rows, setRows] = useState<PlanOzeti[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sonucHafta, setSonucHafta] = useState<string | null>(null); // Aşama 546
  // Aşama 591: öğrenci süzgeci + seçerek silme
  const [ogrId, setOgrId] = useState('');
  const [silModu, setSilModu] = useState(false);
  const [secili, setSecili] = useState<Set<string>>(() => new Set());
  const [silOnay, setSilOnay] = useState(false);
  const [siliniyor, setSiliniyor] = useState(false);
  const anahtar = (r: PlanOzeti) => `${r.tur}|${r.id}`;
  const siraliOgrenciler = useMemo(
    () => [...students].sort((a, b) => (a.className || '').localeCompare(b.className || '', 'tr', { numeric: true }) || a.name.localeCompare(b.name, 'tr')),
    [students]
  );
  const ogr = useMemo(() => students.find((x) => x.id === ogrId) || null, [students, ogrId]);

  const yukle = useCallback(async () => {
    setHata(null);
    try {
      setRows(await planlarim(from, null));
    } catch (e: any) {
      setHata(e?.message || 'Planlar okunamadı.');
    }
  }, [from]);
  useEffect(() => {
    void yukle();
  }, [yukle]);

  // Aşama 590b: gönderilmiş sınıf planının öğrenci satırları plana bağlanır; listeyi ve sayıları yalnız planlar oluşturur
  const ogrencileri = useMemo(() => {
    const m = new Map<string, PlanOzeti[]>();
    for (const r of rows || []) if (r.tur === 'sinif_ogrenci' && (!ogr || r.studentId === ogr.id)) m.set(r.id, [...(m.get(r.id) || []), r]);
    for (const l of m.values()) l.sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
    return m;
  }, [rows, ogr]);
  // Aşama 591: öğrenci seçiliyse yalnız onun planları (taslak sınıf planında öğrenci satırı olmadığı için sınıfına bakılır)
  const planlar = useMemo(
    () =>
      (rows || []).filter((r) => {
        if (r.tur === 'sinif_ogrenci') return false;
        if (!ogr) return true;
        if (r.tur === 'ogrenci') return r.studentId === ogr.id;
        if (r.gonderildiAt) return ogrencileri.has(r.id);
        return !!ogr.className && r.siniflar.split(', ').includes(ogr.className);
      }),
    [rows, ogr, ogrencileri]
  );
  useEffect(() => setSecili(new Set()), [sekme, ogrId, rows]);
  const liste = useMemo(() => {
    const all = planlar;
    if (sekme === 'taslak') return all.filter((r) => !r.gonderildiAt);
    const gonderilen = all.filter((r) => !!r.gonderildiAt);
    return sekme === 'suren' ? gonderilen.filter((r) => addDaysYmd(r.weekStart, 6) >= bugun) : gonderilen.filter((r) => addDaysYmd(r.weekStart, 6) < bugun);
  }, [planlar, sekme, bugun]);
  // Aşama 600: ekrandaki öğeler (taslak öğrenci planları sınıf + hafta ile tek satır)
  // Aşama 600b: Taslaklar ve Geçmiş'te toplanır; Süren eskisi gibi öğrenci öğrenci
  const { ogeler, uyeler: grupUyeleri } = useMemo(
    () => (sekme === 'suren' ? { ogeler: liste, uyeler: new Map<string, PlanOzeti[]>() } : taslaklariTopla(liste)),
    [liste, sekme]
  );
  const [acikGrup, setAcikGrup] = useState<Set<string>>(() => new Set());
  const grubuAcKapa = (id: string) =>
    setAcikGrup((m) => {
      const y = new Set(m);
      if (y.has(id)) y.delete(id);
      else y.add(id);
      return y;
    });
  const coz = (r: PlanOzeti) => grupUyeleri.get(r.id) || [r];
  const haftalar = useMemo(() => {
    const m = new Map<string, PlanOzeti[]>();
    for (const r of ogeler) m.set(r.weekStart, [...(m.get(r.weekStart) || []), r]);
    const out = [...m.entries()];
    // Süren: en yakın hafta üstte; Geçmiş / Taslak: en yeni üstte
    return sekme === 'suren' ? out.sort(([a], [b]) => a.localeCompare(b)) : out.sort(([a], [b]) => b.localeCompare(a));
  }, [ogeler, sekme]);
  const sayi = useMemo(() => {
    const all = planlar;
    const g = all.filter((r) => !!r.gonderildiAt);
    return {
      suren: g.filter((r) => addDaysYmd(r.weekStart, 6) >= bugun).length,
      gecmis: taslaklariTopla(g.filter((r) => addDaysYmd(r.weekStart, 6) < bugun)).ogeler.length, // Aşama 600b
      taslak: taslaklariTopla(all.filter((r) => !r.gonderildiAt)).ogeler.length, // Aşama 600: grup bir plan sayılır
    };
  }, [planlar, bugun]);

  // Aşama 600: seçim ekrandaki öğeler üzerinden; işlem grubun bütün öğrencilerine uygulanır
  const seciliOgeler = useMemo(() => ogeler.filter((r) => secili.has(anahtar(r))), [ogeler, secili]);
  const secilenler = useMemo(() => seciliOgeler.flatMap(coz), [seciliOgeler, grupUyeleri]); // eslint-disable-line react-hooks/exhaustive-deps
  const hepsiSecili = ogeler.length > 0 && seciliOgeler.length === ogeler.length;
  const degistir = (r: PlanOzeti) =>
    setSecili((m) => {
      const y = new Set(m);
      if (y.has(anahtar(r))) y.delete(anahtar(r));
      else y.add(anahtar(r));
      return y;
    });
  const sil = async () => {
    setSilOnay(false);
    if (!secilenler.length) return;
    setSiliniyor(true);
    try {
      await onSil(secilenler);
      setSilModu(false);
    } finally {
      setSiliniyor(false);
      await yukle();
    }
  };
  // Aşama 592: seçilen taslakları gönder (öğrenciler hemen görür; Sınıf / Öğrenci ekranından geri çekilebilir)
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const taslakSecilen = useMemo(() => secilenler.filter((r) => !r.gonderildiAt), [secilenler]);
  const gonder = async () => {
    if (!taslakSecilen.length || gonderiliyor) return;
    const ogr = taslakSecilen.filter((r) => r.tur === 'ogrenci').length;
    const sinif = taslakSecilen.length - ogr;
    const ok = await appConfirm({
      title: 'Planlar gönderilsin mi?',
      message: [
        `${taslakSecilen.length} plan ödev olarak gönderilecek${ogr && sinif ? ` (${sinif} sınıf planı, ${ogr} öğrenci planı)` : ''}.`,
        'Öğrenciler görevleri hemen görür; görevler Soru Kaydet hedeflerine de aktarılır.',
        'E-posta / WhatsApp gönderilmez. Gerekirse Sınıf ya da Öğrenci ekranından geri çekebilirsiniz.',
      ].join(' '),
      confirmText: `${taslakSecilen.length} planı gönder`,
      danger: false, // silme değil: kırmızı pencere olmasın
    });
    if (!ok) return;
    setGonderiliyor(true);
    try {
      await onGonder(taslakSecilen);
      setSilModu(false);
    } finally {
      setGonderiliyor(false);
      await yukle();
    }
  };
  const silAciklama = useMemo(() => {
    const g = secilenler.filter((r) => !!r.gonderildiAt).length;
    const sinif = secilenler.filter((r) => r.tur === 'sinif').length;
    return [
      `${secilenler.length} plan silinecek${g ? ` (${g} tanesi öğrencilere gönderilmiş)` : ''}.`,
      g ? 'Gönderilmiş planların görevleri öğrencilerden de kalkar, "yaptım" işaretleri silinir.' : '',
      sinif ? 'Sınıf planı bütün öğrencilerinden kalkar.' : '',
      'Öğrenci planlarında yalnız sizin eklediğiniz görevler silinir. Bu işlem geri alınamaz.',
    ]
      .filter(Boolean)
      .join(' ');
  }, [secilenler]);

  const excel = async () => {
    const XLSX = await import('xlsx');
    const data = liste.flatMap((r) => [r, ...(r.tur === 'sinif' && r.gonderildiAt ? ogrencileri.get(r.id) || [] : [])]).map((r) => ({
      Hafta: weekRangeLabel(r.weekStart),
      Başlangıç: planDayName(r.weekStart, 0),
      Tür: r.tur === 'ogrenci' ? 'Öğrenci' : r.tur === 'sinif_ogrenci' ? 'Sınıf planı öğrencisi' : 'Sınıf', // Aşama 590
      Plan: planAdi(r),
      Sınıflar: r.siniflar,
      Öğrenci: r.ogrenci,
      Görev: r.gorev,
      'Yapılan %': yuzde(r.yapilan, r.satir) ?? '',
      Soru: r.soru,
      'Çözülen Soru': r.soruYapilan,
      'Çözülen %': yuzde(r.soruYapilan, r.soru) ?? '',
      Durum: r.gonderildiAt ? 'Gönderildi' : 'Taslak',
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Planlarım');
    XLSX.writeFile(wb, `haftalik-planlarim-${bugun}.xlsx`);
  };

  return (
    <div id="plan-planlarim" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          size="sm"
          value={sekme}
          onChange={setSekme}
          items={[
            { value: 'suren', label: 'Süren', id: 'planlarim-suren', badge: <Rozet n={sayi.suren} /> },
            { value: 'gecmis', label: 'Geçmiş', id: 'planlarim-gecmis', badge: <Rozet n={sayi.gecmis} /> },
            { value: 'taslak', label: 'Taslaklar', id: 'planlarim-taslak', badge: <Rozet n={sayi.taslak} /> },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          {/* Aşama 591: öğrenci süzgeci */}
          <div className="w-full sm:w-60">
          <StudentSearchSelect
            id="planlarim-ogrenci"
            students={siraliOgrenciler}
            value={ogrId}
            onChange={setOgrId}
            placeholder="Tüm öğrenciler"
            clearLabel="Tüm öğrenciler"
            showClass
            className={PICKER_CTRL_CLS}
            ariaLabel="Öğrenciye göre süz"
          />
          </div>
          <button
            type="button"
            id="planlarim-sil"
            className={silModu ? dugmeCls.replace('ui-btn-secondary', 'ui-btn-primary') : dugmeCls}
            disabled={!silModu && !liste.length}
            aria-pressed={silModu}
            onClick={() => setSilModu((v) => !v)}
            title="Göndermek ya da silmek için planları seç"
            aria-label={silModu ? 'Seçimi kapat' : 'Seç: göndermek ya da silmek için planları seç'}
          >
            <CheckSquare />
            {silModu ? 'Seçimi Kapat' : 'Seç'}
          </button>
          <button type="button" id="planlarim-excel" className={dugmeCls} disabled={!liste.length} onClick={() => void excel()} title="Bu sekmedeki planları Excel'e aktar">
            <FileSpreadsheet />
            Excel
          </button>
        </div>
      </div>

      {/* Aşama 591: seçim çubuğu — en üstteki tik bu sekmedeki (süzgeçteki) bütün planları seçer */}
      {silModu && liste.length > 0 && (
        <div id="planlarim-secim" className="ui-card flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <label className="flex items-center gap-2.5 cursor-pointer text-sm text-fg select-none">
            <input
              type="checkbox"
              id="planlarim-hepsi"
              checked={hepsiSecili}
              ref={(el) => {
                if (el) el.indeterminate = seciliOgeler.length > 0 && !hepsiSecili;
              }}
              onChange={() => setSecili(hepsiSecili ? new Set() : new Set(ogeler.map(anahtar)))}
              className="w-4 h-4 accent-[var(--color-brand)]"
            />
            Tümünü seç <span className="text-xs text-muted tabular-nums">({seciliOgeler.length}/{ogeler.length})</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
          {sekme === 'taslak' && (
            <button
              type="button"
              id="planlarim-secilenleri-gonder"
              className="ui-btn ui-btn-primary ui-btn-sm w-32 justify-center active:scale-[0.97]"
              disabled={!taslakSecilen.length || gonderiliyor || siliniyor}
              onClick={() => void gonder()}
            >
              <Send />
              {gonderiliyor ? 'Gönderiliyor…' : `Gönder (${taslakSecilen.length})`}
            </button>
          )}
          <button
            type="button"
            id="planlarim-secilenleri-sil"
            className="ui-btn ui-btn-danger ui-btn-sm w-32 justify-center active:scale-[0.97]"
            disabled={!secilenler.length || siliniyor || gonderiliyor}
            onClick={() => setSilOnay(true)}
          >
            <Trash2 />
            {siliniyor ? 'Siliniyor…' : `Sil (${secilenler.length})`}
          </button>
          </div>
        </div>
      )}

      {hata && <YuklemeHatasi mesaj={hata} onTekrar={() => void yukle()} className="px-4 py-3" />}
      {!hata && rows === null && <div className="ui-card ui-card-pad text-sm text-muted">Yükleniyor…</div>}
      {!hata && rows !== null && !haftalar.length && <EmptyState icon={CalendarRange} title="Plan yok" />}

      {haftalar.map(([ws, list]) => (
        <section key={ws} className="ui-card overflow-hidden" data-hafta={ws}>
          <header className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-line">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-fg">{weekRangeLabel(ws)}</h3>
              <span className="text-xs text-muted">{planDayName(ws, 0)} Başlangıçlı</span>
            </div>
            {/* Aşama 546: bu haftanın sonuç raporunu elle gönder (20:00 raporu gitmediyse) */}
            {sekme !== 'taslak' && (
              <button type="button" data-sonuc className={dugmeCls} onClick={() => setSonucHafta(ws)} title="Yapılan / yapılmayan görev özetini şimdi size ve isterseniz velilere gönderir">
                <MailCheck />
                Sonucu Gönder
              </button>
            )}
          </header>
          <ul className="divide-y divide-line">
            {list.flatMap((plan) => {
              // Aşama 590b: gönderilmiş sınıf planının altında öğrencileri (girintili); taslakta yalnız plan satırı
              // Aşama 600: taslak öğrenci grubu açıksa altında öğrencileri
              const grup = grupMu(plan);
              const altlar = grup
                ? acikGrup.has(plan.id) ? grupUyeleri.get(plan.id) || [] : []
                : plan.tur === 'sinif' && plan.gonderildiAt ? ogrencileri.get(plan.id) || [] : [];
              return [plan, ...altlar].map((r, sira) => {
              // Aşama 590: satırın tamamı planı açar; klavyede plan adı düğmesi (Enter / Boşluk)
              const alt = sira > 0;
              const ogr = r.tur === 'ogrenci' || r.tur === 'sinif_ogrenci';
              const grupSatiri = sira === 0 && grup;
              const acilir = grupSatiri || !ogr || ogrenciVar(r.studentId);
              const TurIkon = grupSatiri ? Users : ogr ? UserIcon : School;
              // Aşama 591: seçim modunda plan satırı seçilir (öğrenci alt satırı seçilmez), değilse plan açılır
              const secilebilir = silModu && !alt;
              const sec = secili.has(anahtar(r));
              const tikla = silModu
                ? secilebilir ? () => degistir(r) : undefined
                : grupSatiri ? () => grubuAcKapa(r.id) : acilir ? () => onAc(r, false) : undefined;
              const altYazi = grupSatiri
                ? `Öğrenci planı · ${r.ogrenci} öğrenci · ${r.gorev} görev · ${r.gonderildiAt ? 'Gönderildi' : 'Taslak'}`
                : r.tur === 'ogrenci'
                  ? `Öğrenci planı${r.siniflar ? ` · ${r.siniflar}` : ''} · ${r.gorev} görev`
                  : alt
                    ? `${r.siniflar ? `${r.siniflar} · ` : ''}${r.gorev} görev`
                    : `Sınıf planı${r.ad && r.siniflar ? ` · ${r.siniflar}` : ''} · ${r.ogrenci} öğr · ${r.gorev} görev${r.gonderildiAt ? '' : ' · Taslak'}`;
              return (
                <li
                  key={`${r.tur}-${r.id}-${r.studentId}`}
                  data-plan={r.id}
                  data-tur={r.tur}
                  onClick={tikla}
                  className={cx(
                    'group grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,1fr)_10rem] items-center gap-x-4 gap-y-2 px-4 transition-colors duration-150',
                    alt ? 'py-2 bg-surface-2/30' : 'py-3',
                    tikla ? 'cursor-pointer hover:bg-surface-2/60 active:bg-surface-2' : silModu ? '' : 'opacity-70',
                    sec && 'bg-brand-soft/60'
                  )}
                >
                  <button
                    type="button"
                    data-ac
                    disabled={!tikla}
                    aria-pressed={secilebilir ? sec : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      tikla?.();
                    }}
                    aria-expanded={grupSatiri && !silModu ? acikGrup.has(r.id) : undefined}
                    title={secilebilir ? 'Seç' : grupSatiri ? 'Öğrencileri göster / gizle' : acilir ? (ogr ? 'Öğrencinin bu haftasını aç' : 'Planı aç') : 'Bu öğrenci listenizde değil'}
                    className={cx('min-w-0 flex items-center gap-2.5 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:cursor-default', alt && 'pl-8')}
                  >
                    {secilebilir && (
                      <input type="checkbox" checked={sec} readOnly tabIndex={-1} aria-hidden className="w-4 h-4 shrink-0 pointer-events-none accent-[var(--color-brand)]" />
                    )}
                    <span className={cx('shrink-0 grid place-items-center rounded-lg bg-surface-2 text-muted', alt ? 'w-6 h-6' : 'w-8 h-8')} aria-hidden>
                      <TurIkon className={alt ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
                    </span>
                    <span className="min-w-0">
                      <span className={cx('block text-fg truncate', alt ? 'text-xs font-medium' : 'text-sm font-semibold')} title={planAdi(r)}>
                        {planAdi(r)}
                      </span>
                      <span className="block text-2xs text-muted tabular-nums truncate" title={altYazi}>
                        {altYazi}
                      </span>
                    </span>
                  </button>
                  <div className="hidden sm:block">
                    <Cubuk ad="Yapılan" deger={yuzde(r.yapilan, r.satir)} />
                  </div>
                  <div className="hidden sm:block">
                    <Cubuk ad="Çözülen" deger={yuzde(r.soruYapilan, r.soru)} />
                  </div>
                  <div className="flex items-center gap-2 justify-end">
                    {acilir && !alt && !silModu && !grupSatiri && (
                      <button
                        type="button"
                        data-yeniden
                        className={dugmeCls}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAc(r, true);
                        }}
                        title={ogr ? 'Başka öğrencilere ya da başka haftaya uygula' : 'Başka haftaya kopyala'}
                      >
                        <Repeat />
                        Yeniden Kullan
                      </button>
                    )}
                    {grupSatiri ? (
                      <ChevronDown className={cx('hidden sm:block w-4 h-4 text-subtle transition-transform duration-200', acikGrup.has(r.id) && 'rotate-180')} aria-hidden />
                    ) : (
                      <ChevronRight className="hidden sm:block w-4 h-4 text-subtle transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
                    )}
                  </div>
                  <div className={cx('col-span-2 grid grid-cols-2 gap-4 sm:hidden', alt && 'pl-8')}>
                    <Cubuk ad="Yapılan" deger={yuzde(r.yapilan, r.satir)} />
                    <Cubuk ad="Çözülen" deger={yuzde(r.soruYapilan, r.soru)} />
                  </div>
                </li>
              );
              });
            })}
          </ul>
        </section>
      ))}

      <ConfirmDeleteModal
        isOpen={silOnay}
        onClose={() => setSilOnay(false)}
        onConfirm={() => void sil()}
        title="Seçilen planlar silinsin mi?"
        description={silAciklama}
        confirmButtonText={`Evet, ${secilenler.length} planı sil`}
        isDanger
      />
      {sonucHafta && <PlanSonucPenceresi weekStart={sonucHafta} aciklama="Bu haftaki gönderimlerim" onClose={() => setSonucHafta(null)} />}

      {sekme !== 'suren' && rows !== null && (
        <div className="flex justify-center">
          <button type="button" id="planlarim-daha" className={dugmeCls} onClick={() => setFrom((f) => addDaysYmd(f, -ARALIK))}>
            Daha Eski
          </button>
        </div>
      )}
    </div>
  );
};
