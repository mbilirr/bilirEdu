import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, ChevronRight, FileSpreadsheet, MailCheck, Repeat, School, User as UserIcon } from 'lucide-react';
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
      <div className="h-full rounded-full bg-fg transition-[width] duration-300" style={{ width: `${deger || 0}%` }} />
    </div>
  </div>
);

// Aşama 590: sekme sayısı adın yanında ayrı küçük rozet ("Taslaklar1" gibi yapışık görünmesin); 0 ise gösterilmez
const Rozet: React.FC<{ n: number }> = ({ n }) =>
  n > 0 ? <span className="ml-1 min-w-[1.25rem] rounded-full bg-surface-2 px-1.5 text-2xs leading-5 tabular-nums text-fg-2">{n}</span> : null;

// Aşama 590b: sınıf planı adı yoksa "8/D Haftalık Planı"
const planAdi = (r: PlanOzeti) => r.ad || (r.tur === 'sinif' ? (r.siniflar ? `${r.siniflar} Haftalık Planı` : 'Adsız Plan') : r.siniflar || 'Öğrenci');

const dugmeCls =
  'ui-btn ui-btn-secondary ui-btn-sm w-32 justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 active:scale-[0.97]';

export const HaftalikPlanlarim: React.FC<{
  onAc: (plan: PlanOzeti, kopyala: boolean) => void;
  /** Aşama 590: öğrenci planının öğrencisi öğretmenin listesinde mi (değilse satır açılmaz) */
  ogrenciVar: (studentId: string) => boolean;
}> = ({ onAc, ogrenciVar }) => {
  const bugun = ymd(new Date());
  const [sekme, setSekme] = useState<Sekme>('suren');
  const [from, setFrom] = useState(() => addDaysYmd(bugun, -ARALIK));
  const [rows, setRows] = useState<PlanOzeti[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sonucHafta, setSonucHafta] = useState<string | null>(null); // Aşama 546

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
  const planlar = useMemo(() => (rows || []).filter((r) => r.tur !== 'sinif_ogrenci'), [rows]);
  const ogrencileri = useMemo(() => {
    const m = new Map<string, PlanOzeti[]>();
    for (const r of rows || []) if (r.tur === 'sinif_ogrenci') m.set(r.id, [...(m.get(r.id) || []), r]);
    for (const l of m.values()) l.sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
    return m;
  }, [rows]);
  const liste = useMemo(() => {
    const all = planlar;
    if (sekme === 'taslak') return all.filter((r) => !r.gonderildiAt);
    const gonderilen = all.filter((r) => !!r.gonderildiAt);
    return sekme === 'suren' ? gonderilen.filter((r) => addDaysYmd(r.weekStart, 6) >= bugun) : gonderilen.filter((r) => addDaysYmd(r.weekStart, 6) < bugun);
  }, [planlar, sekme, bugun]);
  const haftalar = useMemo(() => {
    const m = new Map<string, PlanOzeti[]>();
    for (const r of liste) m.set(r.weekStart, [...(m.get(r.weekStart) || []), r]);
    const out = [...m.entries()];
    // Süren: en yakın hafta üstte; Geçmiş / Taslak: en yeni üstte
    return sekme === 'suren' ? out.sort(([a], [b]) => a.localeCompare(b)) : out.sort(([a], [b]) => b.localeCompare(a));
  }, [liste, sekme]);
  const sayi = useMemo(() => {
    const all = planlar;
    const g = all.filter((r) => !!r.gonderildiAt);
    return {
      suren: g.filter((r) => addDaysYmd(r.weekStart, 6) >= bugun).length,
      gecmis: g.filter((r) => addDaysYmd(r.weekStart, 6) < bugun).length,
      taslak: all.filter((r) => !r.gonderildiAt).length,
    };
  }, [planlar, bugun]);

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
        <button type="button" id="planlarim-excel" className={dugmeCls} disabled={!liste.length} onClick={() => void excel()} title="Bu sekmedeki planları Excel'e aktar">
          <FileSpreadsheet />
          Excel
        </button>
      </div>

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
              const altlar = plan.tur === 'sinif' && plan.gonderildiAt ? ogrencileri.get(plan.id) || [] : [];
              return [plan, ...altlar].map((r) => {
              // Aşama 590: satırın tamamı planı açar; klavyede plan adı düğmesi (Enter / Boşluk)
              const alt = r.tur === 'sinif_ogrenci';
              const ogr = r.tur === 'ogrenci' || alt;
              const acilir = !ogr || ogrenciVar(r.studentId);
              const TurIkon = ogr ? UserIcon : School;
              const altYazi =
                r.tur === 'ogrenci'
                  ? `Öğrenci planı${r.siniflar ? ` · ${r.siniflar}` : ''} · ${r.gorev} görev`
                  : alt
                    ? `${r.siniflar ? `${r.siniflar} · ` : ''}${r.gorev} görev`
                    : `Sınıf planı${r.ad && r.siniflar ? ` · ${r.siniflar}` : ''} · ${r.ogrenci} öğr · ${r.gorev} görev${r.gonderildiAt ? '' : ' · Taslak'}`;
              return (
                <li
                  key={`${r.tur}-${r.id}-${r.studentId}`}
                  data-plan={r.id}
                  data-tur={r.tur}
                  onClick={acilir ? () => onAc(r, false) : undefined}
                  className={cx(
                    'group grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 transition-colors duration-150',
                    alt ? 'py-2 bg-surface-2/30' : 'py-3',
                    acilir ? 'cursor-pointer hover:bg-surface-2/60 active:bg-surface-2' : 'opacity-70'
                  )}
                >
                  <button
                    type="button"
                    data-ac
                    disabled={!acilir}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAc(r, false);
                    }}
                    title={acilir ? (ogr ? 'Öğrencinin bu haftasını aç' : 'Planı aç') : 'Bu öğrenci listenizde değil'}
                    className={cx('min-w-0 flex items-center gap-2.5 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:cursor-default', alt && 'pl-8')}
                  >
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
                    {acilir && !alt && (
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
                    <ChevronRight className="hidden sm:block w-4 h-4 text-subtle transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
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
