// ============================================================================
// Aşama 664: silme penceresinde "Silmek yerine Ayrıldı / Nakil olarak işaretle" (yalnız kurum ayarı açıkken görünür)
// Giriş kapanır, etkin listelerden düşer; ödev, not, yoklama geçmişi kalır. Kurum ayarları › Ayrılanlar'dan geri getirilir.
// Aşama 683: önerilen yol budur (ana düğme); kalıcı silme ad yazılınca açılır. Kurum ayarı artık varsayılan AÇIK.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Archive, Loader2 } from 'lucide-react';
import { SelectBox } from '../Teacher/FormParts';
import { dataService } from '../../services/dataService';
import { ayrilisAcik, ayrildiIsaretle, NEDEN_YAZI, type AyrilisNeden } from '../../services/ogrenciAyrilis';
import { bildir } from '../../lib/bildirim';

const CTRL = 'w-full h-8 px-2.5 bg-surface border border-line-strong rounded-lg text-xs text-fg cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand';

export const AyrildiSecenegi: React.FC<{ ids: string[]; id: string; onDone: () => void }> = ({ ids, id, onDone }) => {
  const [acik, setAcik] = useState(false);
  const [neden, setNeden] = useState<AyrilisNeden>('nakil');
  const [busy, setBusy] = useState(false);
  const anahtar = ids.join(',');
  useEffect(() => {
    let iptal = false;
    if (!ids.length) return;
    ayrilisAcik()
      .then((a) => !iptal && setAcik(a))
      .catch(() => undefined);
    return () => {
      iptal = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anahtar]);
  if (!acik || !ids.length) return null;

  const isaretle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const n = await ayrildiIsaretle(ids, neden);
      dataService.ogrencileriListedenCikar(ids);
      bildir({
        tur: 'basari',
        baslik: `${n} öğrenci "${NEDEN_YAZI[neden]}" olarak işaretlendi`,
        ayrinti: 'Giriş kapandı, geçmişi duruyor. Kurum ayarları › Ayrılanlar’dan geri getirilebilir.',
      });
      onDone();
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'İşaretlenemedi', ayrinti: e?.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-brand/30 bg-brand/5 p-2.5 space-y-2" id={id}>
      <p className="flex items-start gap-1.5 text-xs text-fg-2">
        <Archive className="w-3.5 h-3.5 shrink-0 mt-px text-muted" />
        <span>
          <b>Önerilen: silmek yerine arşive alın.</b> Giriş kapanır, listelerden düşer; ödev, not ve yoklama geçmişi kalır. Kurum ayarları › Ayrılanlar’dan geri getirilir.
        </span>
      </p>
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="sm:w-40">
          <SelectBox aria-label="Neden" value={neden} onChange={(e) => setNeden(e.target.value as AyrilisNeden)} className={CTRL} id={`${id}-neden`}>
            <option value="nakil">{NEDEN_YAZI.nakil}</option>
            <option value="ayrildi">{NEDEN_YAZI.ayrildi}</option>
          </SelectBox>
        </div>
        <button type="button" onClick={isaretle} disabled={busy} className="ui-btn ui-btn-sm ui-btn-primary h-8 justify-center flex-1" id={`${id}-dugme`}>
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
          {ids.length > 1 ? `${ids.length} öğrenciyi arşive al` : 'Arşive al (geri alınabilir)'}
        </button>
      </div>
    </div>
  );
};
