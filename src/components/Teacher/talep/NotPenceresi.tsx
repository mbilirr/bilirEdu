// ============================================================================
// Aşama 488: kısa not penceresi — idare "Bilgi iste" (soru), yazan "Yanıtla" ya da arızayı "Yeniden aç" (gerekçe).
//  Ortak Modal, tek alan; en az 3 harf. Bildirim sunucudan gider (talepService).
// ============================================================================
import React, { useState } from 'react';
import { Modal } from '../../ui/kit';
import { NOT_SINIR, turAdi, type Talep } from '../../../lib/talep';

export interface NotPenceresiAyar {
  baslik: string;
  etiket: string;
  yerTutucu: string;
  dugme: string;
  aciklama: string;
}

export const NotPenceresi: React.FC<{ t: Talep; ayar: NotPenceresiAyar; gonder: (metin: string) => Promise<void>; onClose: () => void }> = ({ t, ayar, gonder, onClose }) => {
  const [metin, setMetin] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const eksik = metin.trim().length < NOT_SINIR.min;
  const yolla = async () => {
    if (eksik) return setHata('En az 3 harflik kısa bir not yazın.');
    setMesgul(true);
    setHata(null);
    try {
      await gonder(metin.trim());
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Not kaydedilemedi.');
      setMesgul(false);
    }
  };
  const son = t.notlar.length ? t.notlar[t.notlar.length - 1] : null;
  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title={ayar.baslik}
      description={`${t.eden_ad} · ${turAdi(t.tur)}`}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => void yolla()} disabled={mesgul || eksik}>
            {mesgul ? 'Gönderiliyor…' : ayar.dugme}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-3">
        <p className="text-sm font-semibold text-fg break-words">{t.baslik}</p>
        {son && son.k === 'i' && ayar.etiket === 'Yanıtınız' && (
          <p className="text-xs text-fg-2 break-words border-l-2 border-line pl-2">
            <span className="text-muted">{son.ad || 'Yönetici'}: </span>
            {son.m}
          </p>
        )}
        <p className="text-xs text-muted">{ayar.aciklama}</p>
        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">{ayar.etiket}</span>
          <textarea className="ui-field min-h-16 resize-y" value={metin} maxLength={NOT_SINIR.en} onChange={(e) => setMetin(e.target.value)} placeholder={ayar.yerTutucu} />
        </label>
        {hata && (
          <p className="text-xs text-danger-fg" role="alert">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};
