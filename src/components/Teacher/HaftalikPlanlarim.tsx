import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, FileSpreadsheet, FolderOpen, MailCheck, Repeat } from 'lucide-react';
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

const dugmeCls =
  'ui-btn ui-btn-secondary ui-btn-sm w-32 justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 active:scale-[0.97]';

export const HaftalikPlanlarim: React.FC<{
  onAc: (weekStart: string, planId: string, kopyala: boolean) => void;
}> = ({ onAc }) => {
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

  const liste = useMemo(() => {
    const all = rows || [];
    if (sekme === 'taslak') return all.filter((r) => !r.gonderildiAt);
    const gonderilen = all.filter((r) => !!r.gonderildiAt);
    return sekme === 'suren' ? gonderilen.filter((r) => addDaysYmd(r.weekStart, 6) >= bugun) : gonderilen.filter((r) => addDaysYmd(r.weekStart, 6) < bugun);
  }, [rows, sekme, bugun]);
  const haftalar = useMemo(() => {
    const m = new Map<string, PlanOzeti[]>();
    for (const r of liste) m.set(r.weekStart, [...(m.get(r.weekStart) || []), r]);
    const out = [...m.entries()];
    // Süren: en yakın hafta üstte; Geçmiş / Taslak: en yeni üstte
    return sekme === 'suren' ? out.sort(([a], [b]) => a.localeCompare(b)) : out.sort(([a], [b]) => b.localeCompare(a));
  }, [liste, sekme]);
  const sayi = useMemo(() => {
    const all = rows || [];
    const g = all.filter((r) => !!r.gonderildiAt);
    return {
      suren: g.filter((r) => addDaysYmd(r.weekStart, 6) >= bugun).length,
      gecmis: g.filter((r) => addDaysYmd(r.weekStart, 6) < bugun).length,
      taslak: all.filter((r) => !r.gonderildiAt).length,
    };
  }, [rows, bugun]);

  const excel = async () => {
    const XLSX = await import('xlsx');
    const data = liste.map((r) => ({
      Hafta: weekRangeLabel(r.weekStart),
      Başlangıç: planDayName(r.weekStart, 0),
      Plan: r.ad || r.siniflar,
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
            { value: 'suren', label: 'Süren', id: 'planlarim-suren', badge: sayi.suren || undefined },
            { value: 'gecmis', label: 'Geçmiş', id: 'planlarim-gecmis', badge: sayi.gecmis || undefined },
            { value: 'taslak', label: 'Taslaklar', id: 'planlarim-taslak', badge: sayi.taslak || undefined },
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
            {list.map((r) => (
              <li key={r.id} data-plan={r.id} className="grid grid-cols-[minmax(0,7rem)_1fr] sm:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-fg truncate" title={r.ad || r.siniflar}>
                    {r.ad || r.siniflar || 'Adsız Plan'}
                  </p>
                  <p className="text-2xs text-muted tabular-nums truncate" title={r.siniflar}>
                    {r.ad && r.siniflar ? `${r.siniflar} · ` : ''}
                    {r.ogrenci} öğr · {r.gorev} görev
                  </p>
                </div>
                <Cubuk ad="Yapılan" deger={yuzde(r.yapilan, r.satir)} />
                <Cubuk ad="Çözülen" deger={yuzde(r.soruYapilan, r.soru)} />
                <div className={cx('flex gap-2 col-span-2 sm:col-span-1 justify-end')}>
                  <button type="button" data-ac className={dugmeCls} onClick={() => onAc(ws, r.id, false)}>
                    <FolderOpen />
                    Aç
                  </button>
                  <button type="button" data-yeniden className={dugmeCls} onClick={() => onAc(ws, r.id, true)} title="Başka haftaya kopyala">
                    <Repeat />
                    Yeniden Kullan
                  </button>
                </div>
              </li>
            ))}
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
