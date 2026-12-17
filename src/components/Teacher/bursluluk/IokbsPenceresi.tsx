// ============================================================================
// Aşama 759: İOKBS TAKİP SATIRI — adımlar, puan (0-500), sonuç ve kısa not. Ortak Modal, sm.
//  TC, e-Okul şifresi, başvuru numarası SORULMAZ (veli başvuruyu e-Okul'dan yapar; burada yalnız takip).
// ============================================================================
import React, { useState } from 'react';
import { Modal } from '../../ui/kit';
import { FieldLabel, SelectBox, inputCls } from '../FormParts';
import { basariBildir } from '../../../lib/bildirim';
import { IOKBS_ADIMLARI, type BursIokbsSatiri, type IokbsAdim } from '../../../lib/bursluluk/tipler';
import { bursIokbsKaydet } from '../../../services/burslulukService';

export const IokbsPenceresi: React.FC<{ satir: BursIokbsSatiri; onClose: () => void; onBitti: () => void }> = ({ satir, onClose, onBitti }) => {
  const [adim, setAdim] = useState<IokbsAdim>(satir.adim || {});
  const [puan, setPuan] = useState(satir.puan === null ? '' : String(satir.puan));
  const [burs, setBurs] = useState(satir.burs === null ? '' : satir.burs ? 'evet' : 'hayir');
  const [notu, setNotu] = useState(satir.notu || '');
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  const kaydet = async () => {
    const p = puan.trim() === '' ? null : Number(puan.replace(',', '.'));
    if (p !== null && !(p >= 0 && p <= 500)) return setHata('Puan 0 ile 500 arasında olmalı.');
    setMesgul(true);
    setHata(null);
    try {
      await bursIokbsKaydet({ id: satir.id, adim, puan: p, burs: burs === '' ? null : burs === 'evet', notu: notu.trim() });
      basariBildir('Kaydedildi');
      onBitti();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Kaydedilemedi.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title="İOKBS takibi"
      description={`${satir.ad} · ${satir.sinif}`}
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
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-fg mb-1">Adımlar</legend>
          {IOKBS_ADIMLARI.map((a) => (
            <label key={a.k} className="flex items-center gap-2 text-xs text-fg-2">
              <input type="checkbox" className="w-4 h-4 accent-[var(--color-brand)]" checked={!!adim[a.k]} onChange={(e) => setAdim((x) => ({ ...x, [a.k]: e.target.checked }))} />
              {a.ad}
            </label>
          ))}
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="io-puan" optional>
              Puan
            </FieldLabel>
            <input id="io-puan" type="number" inputMode="decimal" min={0} max={500} step="0.001" className={inputCls} value={puan} onChange={(e) => setPuan(e.target.value)} />
          </div>
          <div>
            <FieldLabel htmlFor="io-burs">Sonuç</FieldLabel>
            <SelectBox id="io-burs" value={burs} onChange={(e) => setBurs(e.target.value)}>
              <option value="">Açıklanmadı</option>
              <option value="evet">Burs kazandı</option>
              <option value="hayir">Kazanamadı</option>
            </SelectBox>
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="io-not" optional>
            Not
          </FieldLabel>
          <input id="io-not" className={inputCls} value={notu} maxLength={300} onChange={(e) => setNotu(e.target.value)} placeholder="Ör. belge veliye verildi" />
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
