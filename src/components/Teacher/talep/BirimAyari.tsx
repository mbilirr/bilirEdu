// ============================================================================
// Aşama 456: SATIN ALMA BİRİMİ — kurumun satın alma birimi iletişimi (idare ayarlar). Birim sisteme girmez;
//  onaylanan satın alma / arıza talebi bu e-postaya kendiliğinden gider, WhatsApp numarası tek tık içindir.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Modal } from '../../ui/kit';
import { Yukleniyor } from '../../ui/Durum';
import { basariBildir } from '../../../lib/bildirim';
import type { TalepAyar } from '../../../lib/talep';
import { talepAyarOku, talepAyarYaz } from '../../../services/talepService';

export const BirimAyari: React.FC<{ onClose: () => void; onKaydedildi: () => void }> = ({ onClose, onKaydedildi }) => {
  const [a, setA] = useState<TalepAyar | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  useEffect(() => {
    let iptal = false;
    talepAyarOku()
      .then((x) => !iptal && setA(x))
      .catch((e) => !iptal && setHata(e instanceof Error ? e.message : 'Ayar okunamadı.'));
    return () => {
      iptal = true;
    };
  }, []);
  const kaydet = async () => {
    if (!a) return;
    setMesgul(true);
    setHata(null);
    try {
      await talepAyarYaz(a);
      basariBildir('Satın alma birimi kaydedildi');
      onKaydedildi();
      onClose();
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
      title="Satın alma birimi"
      description="Onaylanan satın alma ve arıza talepleri buraya iletilir"
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => void kaydet()} disabled={mesgul || !a}>
            {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-4">
        {!a && !hata && <Yukleniyor metin="Yükleniyor…" />}
        {a && (
          <>
            <label className="block">
              <span className="ui-eyebrow mb-1.5 block">Birim adı</span>
              <input className="ui-field h-8" value={a.birim_ad} maxLength={120} onChange={(e) => setA({ ...a, birim_ad: e.target.value })} placeholder="Ör. Satın Alma Birimi" autoComplete="off" />
            </label>
            <label className="block">
              <span className="ui-eyebrow mb-1.5 block">Birim e-postası</span>
              <input type="email" className="ui-field h-8" value={a.birim_eposta} maxLength={160} onChange={(e) => setA({ ...a, birim_eposta: e.target.value })} placeholder="birim@okul.com" autoComplete="off" />
            </label>
            <label className="block">
              <span className="ui-eyebrow mb-1.5 block">WhatsApp telefonu (isteğe bağlı)</span>
              <input type="tel" className="ui-field h-8" value={a.birim_telefon} maxLength={20} onChange={(e) => setA({ ...a, birim_telefon: e.target.value })} placeholder="05xx xxx xx xx" autoComplete="off" />
            </label>
            <label className="flex items-start gap-2 text-xs text-fg-2 cursor-pointer">
              <input type="checkbox" className="mt-0.5 accent-brand" checked={a.otomatik} onChange={(e) => setA({ ...a, otomatik: e.target.checked })} />
              <span>
                <strong className="text-fg">Onaylayınca e-postayı kendiliğinden gönder.</strong> Kapalıysa her talepte "Birime gönder" düğmesine basılır.
              </span>
            </label>
          </>
        )}
        {hata && (
          <p className="text-xs text-danger-fg" role="alert">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};

export default BirimAyari;
