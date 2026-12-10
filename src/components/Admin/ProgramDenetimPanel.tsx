import React, { useCallback, useEffect, useState } from 'react';
import { ListChecks, RefreshCw } from 'lucide-react';
import { Panel, cx } from '../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../ui/Durum';
import {
  BIRLIKTE_OLAY,
  DENETIM_AD,
  DENETIM_SORUN,
  DenetimSatiri,
  DenetimTuru,
  GUN_ADLARI,
  ProgramDenetimi,
  dersCanliDinle,
  programDenetimi,
} from '../../services/dersService';

// ============================================================================
// Aşama 654: OKUL GENELİ PROGRAM DENETİMİ (yalnız okuma) — yürürlükteki ve ileri tarihli programda
// çakışma, silinmiş/arşivdeki öğretmen ve sınıf, eşleşmesi olmayan ders, ders saati dışında kalan ders.
// Hiçbir şeyi değiştirmez; düzeltme Ders programı ızgarasında yapılır.
// ============================================================================

const BILGI: DenetimTuru[] = ['programsiz_sinif', 'saatsiz_eslesme'];
const GOSTER = 8; // her türde ilk kaç satır açık

const saatYazi = (s: DenetimSatiri) => (s.gun ? `${GUN_ADLARI[s.gun - 1] || `${s.gun}. gün`} ${s.sira}. ders` : '');
const satirYazi = (s: DenetimSatiri) => {
  switch (s.tur) {
    case 'ogretmen_cakisma':
      return `${s.ogretmen}: ${s.siniflar.join(', ')}`;
    case 'sinif_cakisma':
      return `${s.sinif}: ${s.ders}`;
    case 'programsiz_sinif':
      return s.sinif;
    default:
      return [s.sinif, s.ders, s.ogretmen].filter(Boolean).join(' · ');
  }
};

export const ProgramDenetimPanel: React.FC<{ kurumId: string }> = ({ kurumId }) => {
  const [veri, setVeri] = useState<ProgramDenetimi | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [acik, setAcik] = useState<Set<DenetimTuru>>(new Set());

  const yukle = useCallback(async () => {
    setMesgul(true);
    try {
      setVeri(await programDenetimi());
      setHata(null);
    } catch (e: any) {
      setHata(e?.message || 'Denetim okunamadı.');
    } finally {
      setMesgul(false);
    }
  }, []);

  useEffect(() => {
    void yukle();
    // program, eşleşme ya da ders saatleri değişince yeniden denetle
    const yenile = () => void yukle();
    window.addEventListener(BIRLIKTE_OLAY, yenile);
    const kapa = dersCanliDinle(kurumId, ['kurum_ders_ayar', 'sinif_ders_ogretmen', 'ders_programi'], yenile);
    return () => {
      window.removeEventListener(BIRLIKTE_OLAY, yenile);
      kapa();
    };
  }, [kurumId, yukle]);

  const yenileBtn = (
    <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary h-8" onClick={() => void yukle()} disabled={mesgul} id="program-denetim-yenile">
      <RefreshCw className={cx('h-3.5 w-3.5', mesgul && 'animate-spin')} aria-hidden />
      Yenile
    </button>
  );
  const baslik = 'Program denetimi';
  const aciklama = 'Yürürlükteki ve ileri tarihli programı okul genelinde tarar. Hiçbir şeyi değiştirmez; düzeltmeyi yukarıdaki ızgarada yapın.';

  if (hata && !veri) {
    return (
      <Panel title={baslik} icon={ListChecks} id="program-denetimi" description={aciklama}>
        <YuklemeHatasi mesaj={hata} onTekrar={yukle} />
      </Panel>
    );
  }
  if (!veri) {
    return (
      <Panel title={baslik} icon={ListChecks} id="program-denetimi" description={aciklama}>
        <Yukleniyor satir={2} />
      </Panel>
    );
  }

  const sorunSayi = DENETIM_SORUN.reduce((t, k) => t + (veri.sayilar[k] || 0), 0);
  const turler = [...DENETIM_SORUN, ...BILGI].filter((k) => (veri.sayilar[k] || 0) > 0);
  const kes = veri.sorunlar.length < veri.toplam;
  const ac = (k: DenetimTuru) =>
    setAcik((cur) => {
      const n = new Set(cur);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  return (
    <Panel title={baslik} icon={ListChecks} id="program-denetimi" description={aciklama} actions={yenileBtn}>
      <p className={cx('text-sm font-semibold', sorunSayi ? 'text-warning-fg' : 'text-success-fg')} role="status">
        {veri.satir === 0
          ? 'Programda henüz ders yok.'
          : sorunSayi
            ? `${sorunSayi} sorun bulundu (${veri.satir} program satırı tarandı).`
            : `Sorun yok (${veri.satir} program satırı tarandı).`}
      </p>
      {hata && <p className="mt-1 text-xs text-danger-fg">{hata}</p>}
      {turler.length > 0 && (
        <ul className="mt-3 space-y-2">
          {turler.map((k) => {
            const liste = veri.sorunlar.filter((s) => s.tur === k);
            const bilgi = BILGI.includes(k);
            const hepsi = acik.has(k);
            return (
              <li key={k} className="rounded-lg border border-line px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className={cx('ui-chip', bilgi ? 'ui-chip-info' : 'ui-chip-warning')}>{veri.sayilar[k]}</span>
                  <span className="text-sm font-semibold text-fg">{DENETIM_AD[k]}</span>
                  {bilgi && <span className="text-xs text-muted">bilgi</span>}
                </div>
                <ul className="mt-1.5 space-y-0.5 text-xs text-fg-2">
                  {(hepsi ? liste : liste.slice(0, GOSTER)).map((s, i) => (
                    <li key={i} className="flex gap-2">
                      {s.gun ? <span className="w-32 shrink-0 text-muted tabular-nums">{saatYazi(s)}</span> : null}
                      <span className="min-w-0">{satirYazi(s)}</span>
                    </li>
                  ))}
                </ul>
                {liste.length > GOSTER && (
                  <button type="button" className="ui-link mt-1 text-xs" onClick={() => ac(k)}>
                    {hepsi ? 'Daha az göster' : `Tümünü göster (${liste.length})`}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {kes && <p className="mt-2 text-xs text-muted">İlk {veri.sorunlar.length} satır gösteriliyor; önce bunları düzeltin.</p>}
    </Panel>
  );
};
