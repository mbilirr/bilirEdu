// ============================================================================
// Aşama 753: SALON — ad, kapasite, isteğe bağlı düzey ve gözetmen (ortak Modal, sm)
// ============================================================================
import React, { useState } from 'react';
import { Modal } from '../../ui/kit';
import { FieldLabel, SelectBox, inputCls } from '../FormParts';
import { basariBildir } from '../../../lib/bildirim';
import type { BursSalon, BursSinav } from '../../../lib/bursluluk/tipler';
import { bursSalonKaydet } from '../../../services/burslulukService';

export const SalonPenceresi: React.FC<{ sinav: BursSinav; salon: BursSalon | null; onClose: () => void; onBitti: () => void }> = ({ sinav, salon, onClose, onBitti }) => {
  const [ad, setAd] = useState(salon?.ad || '');
  const [kapasite, setKapasite] = useState(salon?.kapasite ?? 30);
  const [duzey, setDuzey] = useState<number | null>(salon?.duzey ?? null);
  const [gozetmen, setGozetmen] = useState(salon?.gozetmen || '');
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  const kaydet = async () => {
    if (!ad.trim()) return setHata('Salonun adını yazın.');
    if (!(kapasite >= 1 && kapasite <= 500)) return setHata('Kapasite 1 ile 500 arasında olmalı.');
    setMesgul(true);
    setHata(null);
    try {
      await bursSalonKaydet({ id: salon?.id, sinav_id: sinav.id, ad: ad.trim(), kapasite, duzey, gozetmen: gozetmen.trim() });
      basariBildir(salon ? 'Salon güncellendi' : 'Salon eklendi');
      onBitti();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Salon kaydedilemedi.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title={salon ? 'Salonu düzenle' : 'Salon ekle'}
      description={sinav.ad}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void kaydet()} disabled={mesgul} aria-busy={mesgul}>
            {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 grid-cols-[1fr_6rem]">
          <div>
            <FieldLabel htmlFor="sl-ad">Ad</FieldLabel>
            <input id="sl-ad" className={inputCls} value={ad} maxLength={40} onChange={(e) => setAd(e.target.value)} placeholder="S-1 · Fen Lab." />
          </div>
          <div>
            <FieldLabel htmlFor="sl-kap">Kapasite</FieldLabel>
            <input id="sl-kap" type="number" inputMode="numeric" min={1} max={500} className={inputCls} value={kapasite} onChange={(e) => setKapasite(Number(e.target.value))} />
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="sl-duz" optional>
            Yalnız bu düzey
          </FieldLabel>
          <SelectBox id="sl-duz" value={duzey ?? ''} onChange={(e) => setDuzey(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Karışık düzey</option>
            {sinav.duzeyler.map((d) => (
              <option key={d} value={d}>
                {d}. sınıf
              </option>
            ))}
          </SelectBox>
        </div>
        <div>
          <FieldLabel htmlFor="sl-goz" optional>
            Gözetmen
          </FieldLabel>
          <input id="sl-goz" className={inputCls} value={gozetmen} maxLength={120} onChange={(e) => setGozetmen(e.target.value)} placeholder="Ad soyad (virgülle birden çok)" />
        </div>
        {hata && (
          <p role="alert" className="text-xs font-semibold text-danger-fg">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};
