// ============================================================================
// Aşama 414: toplantı raporu ve okul geneli durumu tek yerde (Toplantı sekmesi, öğretmen masası ve idare takibi
//  aynı parçaları kullanır; sayılar aynı kaynaktan: veli_toplanti_durum / veli_toplanti_rapor_*).
// ============================================================================
import React, { useEffect, useState } from 'react';
import { FileDown } from 'lucide-react';
import { Modal, Panel, cx } from '../../ui/kit';
import { hataBildir } from '../../../lib/bildirim';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { dataService } from '../../../services/dataService';
import { kisaAd, oran } from '../../../lib/veliArama';
import { toplantiGunu, type Toplanti, type ToplantiDurum } from '../../../lib/veliRandevu';
import { veliToplantiDurum, veliToplantiRapor } from '../../../services/veliIletisimService';

const DURUM_TABLOLARI = ['veli_kurum', 'veli_randevu'] as const;

// Aşama 413: toplantı raporu (PDF + Excel). İçeriği sunucu role göre süzer: idare her şey; öğretmen kendi sınıfları ve
// yalnız kendi notları; gelmeyenler listesi idare / sınıf öğretmenine.
export const RaporPenceresi: React.FC<{ toplanti: Toplanti; idare: boolean; onClose: () => void }> = ({ toplanti, idare, onClose }) => {
  const [mesgul, setMesgul] = useState<'pdf' | 'excel' | null>(null);
  const indir = async (tur: 'pdf' | 'excel') => {
    setMesgul(tur);
    try {
      const { ozet, notlar } = await veliToplantiRapor(toplanti.id);
      const r = await import('../../../lib/veliRapor');
      if (tur === 'pdf') await r.raporPdf(ozet, notlar, dataService.getMyKurum().kurumName || '');
      else await r.raporExcel(ozet, notlar);
    } catch (e) {
      hataBildir('Rapor hazırlanamadı', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(null);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      icon={FileDown}
      title="Toplantı raporu"
      description={`${toplanti.ad} · ${toplantiGunu(toplanti.tarih)}`}
      id="veli-toplanti-rapor"
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" disabled={!!mesgul} onClick={() => void indir('excel')}>
            {mesgul === 'excel' ? 'Hazırlanıyor…' : 'Excel'}
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24" disabled={!!mesgul} onClick={() => void indir('pdf')}>
            {mesgul === 'pdf' ? 'Hazırlanıyor…' : 'PDF'}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-2 text-sm text-fg-2">
        <p>Özet: davet, randevu, gelen veli ve saat saat doluluk.</p>
        <p>{idare ? 'Bütün sınıflar, öğretmen tablosu ve bütün görüşme notları.' : 'Sınıflarınız ve yalnız sizin yazdığınız notlar.'}</p>
        <p>Randevu alıp gelmeyenler: {idare ? 'bütün sınıflar.' : 'sınıf öğretmeni olduğunuz sınıf.'}</p>
      </div>
    </Modal>
  );
};

// Aşama 412 (414'te buraya taşındı; randevu sütunu eklendi): idareye sınıf sınıf randevu / gelen ve masasını kapatan öğretmenler
export const ToplantiDurumPaneli: React.FC<{ toplanti: Toplanti; baslik?: string }> = ({ toplanti, baslik = 'Okul geneli' }) => {
  const surum = useTabloSurumu(DURUM_TABLOLARI);
  const [d, setD] = useState<ToplantiDurum | null>(null);
  useEffect(() => {
    let iptal = false;
    veliToplantiDurum(toplanti.id)
      .then((x) => !iptal && setD(x))
      .catch(() => !iptal && setD(null));
    return () => {
      iptal = true;
    };
  }, [toplanti.id, surum]);
  if (!d) return null;
  const bitiren = d.ogretmenler.filter((o) => o.bitti_at).length;
  const gelen = d.siniflar.reduce((n, c) => n + c.gelen, 0);
  const randevulu = d.siniflar.reduce((n, c) => n + c.randevulu, 0);
  const ogrenci = d.siniflar.reduce((n, c) => n + c.ogrenci, 0);
  return (
    <Panel title={baslik} description={`${randevulu} / ${ogrenci} randevu · ${gelen} veli geldi · ${bitiren} / ${d.ogretmenler.length} öğretmen masasını kapattı`}>
      <div className="grid gap-4 md:grid-cols-2">
        <ul className="space-y-2">
          {d.siniflar.map((c) => (
            <li key={c.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)_6.5rem_5.5rem] items-center gap-3">
              <b className="text-sm text-fg">{c.ad}</b>
              <span className="flex h-1.5 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
                <span className="bg-success" style={{ width: `${oran(c.gelen, c.ogrenci)}%` }} />
                <span className="bg-brand/40" style={{ width: `${oran(Math.max(c.randevulu - c.gelen, 0), c.ogrenci)}%` }} />
              </span>
              <span className="text-xs text-fg-2 tabular-nums text-right">
                {c.randevulu} / {c.ogrenci} randevu
              </span>
              <span className="text-xs text-fg-2 tabular-nums text-right">{c.gelen} geldi</span>
            </li>
          ))}
        </ul>
        <ul className="flex flex-wrap gap-1.5 content-start">
          {d.ogretmenler.map((o) => (
            <li key={o.ad} className={cx('ui-chip', o.bitti_at ? 'ui-chip-success' : 'ui-chip-neutral')} title={o.ad}>
              {kisaAd(o.ad)} · {o.gorusme}
              {o.bitti_at ? ' · bitti' : ''}
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
};
