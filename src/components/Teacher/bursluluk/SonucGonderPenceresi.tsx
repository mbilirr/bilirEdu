// ============================================================================
// Aşama 758: SONUCU VELİYE GÖNDER — kararı verilmiş adaylara kişiye özel bağlantı (90 gün). Ortak Modal, sm.
//  SMS'te ad, puan, burs YAZMAZ (yalnız kurum adı + bağlantı); e-postada ad ve aday no vardır, sonuç bağlantıdadır.
//  Kurum öğrencisinde kayıtlı veliler, dış adayda başvurudaki veli iletişimi kullanılır. Sonuçlar yalnız veliye gider.
//  Gönderim 25'erli parçalarla; bir parça hata verirse kalanlar gönderilmez.
// ============================================================================
import React, { useState } from 'react';
import { Info } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { bildir, basariBildir } from '../../../lib/bildirim';
import { callMailOnce } from '../../../lib/mailApi';
import type { BursSinav, BursSonucSatiri } from '../../../lib/bursluluk/tipler';

// Her çağrı adaylara YENİ kod üretir; bu yüzden tek tur (callMailOnce) ve küçük parça (60 sn sınırı içinde biter)
const PARCA = 25;

export const SonucGonderPenceresi: React.FC<{ sinav: BursSinav; adaylar: BursSonucSatiri[]; onClose: () => void; onBitti: () => void }> = ({ sinav, adaylar, onClose, onBitti }) => {
  const [sms, setSms] = useState(true);
  const [eposta, setEposta] = useState(true);
  const [yeniden, setYeniden] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  const kararli = adaylar.filter((a) => a.karar_oran !== null && a.sira_no !== null && !a.anonim);
  const bekleyen = kararli.filter((a) => !a.sonuc_at);
  const giden = kararli.filter((a) => a.sonuc_at);
  const hedef = yeniden ? kararli : bekleyen;
  const iletisimsiz = hedef.filter((a) => !a.iletisim).length;
  const kararsiz = adaylar.filter((a) => a.sira_no !== null && a.karar_oran === null && !a.anonim).length;

  const gonder = async () => {
    setMesgul(true);
    const ids = hedef.map((a) => a.id);
    let aday = 0;
    let smsGiden = 0;
    let epostaGiden = 0;
    let iletisimYok = 0;
    let smsHata = '';
    let kalan = 0;
    try {
      for (let i = 0; i < ids.length; i += PARCA) {
        const p = await callMailOnce('burs-sonuc', { sinavId: sinav.id, adayIds: ids.slice(i, i + PARCA), channels: { sms, email: eposta } });
        if (!p.ok) {
          bildir({ tur: 'hata', baslik: i ? 'Gönderim yarıda kaldı' : 'Gönderilemedi', ayrinti: `${p.error || 'Bilinmeyen hata'}${i ? ` · ${i} adayın sonucu gönderildi` : ''}` });
          if (i) onBitti();
          else setMesgul(false);
          return;
        }
        const r = p as Record<string, any>;
        aday += Number(r.aday) || 0;
        iletisimYok += Number(r.noContact) || 0;
        epostaGiden += Number(r.sent) || 0;
        kalan += Number(r.remaining) || 0;
        if (r.sms) {
          smsGiden += (Number(r.sms.sent) || 0) + (Number(r.sms.dry) || 0);
          if (r.sms.available === false) smsHata = String(r.sms.error || '');
        }
      }
      const parcalar = [sms && `${smsGiden} SMS`, eposta && `${epostaGiden} e-posta`, iletisimYok && `${iletisimYok} adayın veli iletişimi yok`, kalan && `${kalan} e-posta süre yetmediği için gitmedi (yeniden gönderin)`, smsHata].filter(Boolean).join(' · ');
      basariBildir(`${aday} adayın sonucu hazırlandı`, parcalar);
      onBitti();
    } catch (e) {
      bildir({ tur: 'hata', baslik: 'Gönderilemedi', ayrinti: e instanceof Error ? e.message : undefined });
      setMesgul(false);
    }
  };

  const kutu = (id: string, deger: boolean, set: (b: boolean) => void, yazi: string) => (
    <label htmlFor={id} className="flex items-start gap-2 text-xs text-fg-2">
      <input id={id} type="checkbox" className="mt-0.5 w-4 h-4 accent-[var(--color-brand)]" checked={deger} onChange={(e) => set(e.target.checked)} disabled={mesgul} />
      <span>{yazi}</span>
    </label>
  );

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title="Sonucu veliye gönder"
      description={sinav.ad}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void gonder()} disabled={mesgul || !hedef.length || (!sms && !eposta)} aria-busy={mesgul}>
            {mesgul ? 'Gönderiliyor…' : 'Gönder'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-fg-2">
          <strong className="text-fg tabular-nums">{hedef.length}</strong> adayın velisine kişiye özel sonuç bağlantısı gider.
          {iletisimsiz > 0 && <span className="text-warning-fg"> {iletisimsiz} adayın veli iletişimi yok.</span>}
        </p>
        {kararsiz > 0 && <p className="text-xs text-warning-fg">{kararsiz} sıralı adayın kararı verilmedi; onlara gönderilmez.</p>}
        <div className="space-y-2">
          {kutu('sg-sms', sms, setSms, 'SMS (yalnız kurum adı ve bağlantı; ad, puan, burs yazmaz)')}
          {kutu('sg-ep', eposta, setEposta, 'E-posta (aday adı ve no; sonuç bağlantıda)')}
          {giden.length > 0 && kutu('sg-yeni', yeniden, setYeniden, `Daha önce gönderilen ${giden.length} adaya da yeniden gönder (eski bağlantı kapanır)`)}
        </div>
        <p className="flex items-start gap-2 rounded-lg bg-info-soft px-2.5 py-2 text-xs text-info-fg">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
          Bağlantı 90 gün açıktır; sayfada adın baş harfi, puan, düzeydeki sıra ve burs kararı görünür. Sonucu gönderilen adayın puanı ve kararı, sonuç geri çekilmeden değişmez.
        </p>
      </div>
    </Modal>
  );
};
