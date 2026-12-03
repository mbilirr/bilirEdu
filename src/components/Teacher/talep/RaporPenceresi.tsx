// ============================================================================
// Aşama 489: TALEP RAPORU — tarih aralığı seç, özeti gör, Excel indir ya da yazdır.
//  Satın alma birimine ay sonu liste (ürün toplamlı), açık arıza listesi, ortalama arıza kapanma süresi.
//  Yönetici kurumun hepsini, müdür yardımcısı yalnız kendisine gelenleri görür (sunucu kuralı).
// ============================================================================
import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { hataBildir } from '../../../lib/bildirim';
import { DURUM_AD, turAdi } from '../../../lib/talep';
import { raporAraligi, raporHtml, raporSayfalari, varsayilanAralik, type TalepRapor } from '../../../lib/talepRapor';
import { dataService } from '../../../services/dataService';
import { talepRaporu } from '../../../services/talepService';

const bugunTr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });

export const RaporPenceresi: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const baslangic = varsayilanAralik(bugunTr());
  const [bas, setBas] = useState(baslangic.bas);
  const [son, setSon] = useState(baslangic.son);
  const [rapor, setRapor] = useState<TalepRapor | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  const getir = async () => {
    setMesgul(true);
    setHata(null);
    try {
      setRapor(await talepRaporu(bas, son));
    } catch (e) {
      setRapor(null);
      setHata(e instanceof Error ? e.message : 'Rapor hazırlanamadı.');
    } finally {
      setMesgul(false);
    }
  };

  const excel = async () => {
    if (!rapor) return;
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      for (const s of raporSayfalari(rapor)) {
        const ws = XLSX.utils.aoa_to_sheet(s.satirlar);
        const genis = Math.max(...s.satirlar.map((r) => r.length), 1);
        ws['!cols'] = Array.from({ length: genis }, (_, i) => ({ wch: Math.min(48, Math.max(10, ...s.satirlar.map((r) => String(r[i] ?? '').length + 2))) }));
        XLSX.utils.book_append_sheet(wb, ws, s.ad);
      }
      XLSX.writeFile(wb, `Talepler-${rapor.bas}_${rapor.son}.xlsx`);
    } catch (e) {
      hataBildir('Excel hazırlanamadı', e instanceof Error ? e.message : undefined);
    }
  };

  const yazdir = () => {
    if (!rapor) return;
    const w = window.open('', '_blank');
    if (!w) return hataBildir('Yazdırma penceresi açılamadı', 'Tarayıcının açılır pencere engelini bu site için kapatın.');
    w.document.open();
    w.document.write(raporHtml(rapor, dataService.getMyKurum().kurumName || ''));
    w.document.close();
    w.focus();
    window.setTimeout(() => w.print(), 250);
  };

  const s = rapor?.sayi;
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title="Talep raporu"
      description="Tarih aralığına göre özet, satın alma listesi ve açık arızalar"
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose}>
            Kapat
          </button>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={yazdir} disabled={!rapor}>
            <Printer className="w-3.5 h-3.5" aria-hidden /> Yazdır
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => void excel()} disabled={!rapor}>
            <Download className="w-3.5 h-3.5" aria-hidden /> Excel
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="ui-eyebrow mb-1.5 block">Başlangıç</span>
            <input type="date" className="ui-field h-8" value={bas} max={son} onChange={(e) => setBas(e.target.value)} />
          </label>
          <label className="block">
            <span className="ui-eyebrow mb-1.5 block">Bitiş</span>
            <input type="date" className="ui-field h-8" value={son} min={bas} onChange={(e) => setSon(e.target.value)} />
          </label>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => void getir()} disabled={mesgul || !bas || !son}>
            {mesgul ? 'Hazırlanıyor…' : 'Raporu getir'}
          </button>
        </div>
        {hata && (
          <p className="text-xs text-danger-fg" role="alert">
            {hata}
          </p>
        )}
        {rapor && s && (
          <div className="space-y-3 text-xs text-fg-2">
            <p className="text-muted">{raporAraligi(rapor)}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                ['Toplam', s.toplam],
                [DURUM_AD.bekliyor, s.bekliyor],
                [DURUM_AD.onaylandi, s.onaylandi],
                [DURUM_AD.reddedildi, s.reddedildi],
                [DURUM_AD.tamamlandi, s.tamamlandi],
                [DURUM_AD.iptal, s.iptal],
              ].map(([ad, n]) => (
                <div key={String(ad)} className="ui-card px-3 py-2">
                  <p className="text-2xs text-muted">{ad}</p>
                  <p className="text-base font-semibold text-fg tabular-nums">{n}</p>
                </div>
              ))}
            </div>
            <p>
              Arıza: <strong className="text-fg tabular-nums">{rapor.ariza.kapanan}</strong> kapandı · ortalama kapanma{' '}
              <strong className="text-fg tabular-nums">{rapor.ariza.ort_gun}</strong> gün · şu an açık <strong className="text-fg tabular-nums">{rapor.acik_ariza.length}</strong>
            </p>
            {rapor.turler.length > 0 && <p>{rapor.turler.map((t) => `${turAdi(t.tur)} ${t.sayi}`).join(' · ')}</p>}
            {rapor.urunler.length > 0 && (
              <div>
                <p className="ui-eyebrow mb-1">Satın alma (onaylı + tamamlanan)</p>
                <ul className="space-y-0.5">
                  {rapor.urunler.slice(0, 8).map((u) => (
                    <li key={u.ad} className="flex justify-between gap-2">
                      <span className="truncate" title={u.ad}>
                        {u.ad}
                      </span>
                      <span className="tabular-nums shrink-0">{u.adet} adet</span>
                    </li>
                  ))}
                </ul>
                {rapor.urunler.length > 8 && <p className="text-2xs text-muted mt-1">… ve {rapor.urunler.length - 8} ürün daha; tamamı Excel / yazdırmada.</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default RaporPenceresi;
