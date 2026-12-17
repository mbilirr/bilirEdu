// =============================================================================
// Aşama 755: ORTAK TC KİMLİK SATIRI — öğretmen ve öğrenci formunda aynı görünüm ve davranış.
// TC numarası saklanmaz ve gösterilmez (KVKK, Aşama 50/254): yalnız "Kayıtlı / Kayıtlı değil" durumu görünür.
// Yeni kayıtta kutu hep açıktır; kayıtlı kişide "Ekle / Değiştir" ile açılır, "Sil" kaydedince parmak izini kaldırır.
// Yazılan numara yalnız bellekte durur; Kaydet'te parmak izine çevrilip atılır.
// =============================================================================
import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { CompactRow } from '../ui/Compact';
import { cx } from '../ui/kit';

export interface TcSatiriProps {
  /** Kutunun kimliği (etiket ve sınamalar için) */
  id: string;
  /** Yeni kayıt mı (kutu hep açık, Sil yok) */
  yeni: boolean;
  /** Kayıtlı parmak izi var mı; null = bilinmiyor (okunamadı ya da yükleniyor) */
  kayitli: boolean | null;
  deger: string;
  setDeger: (v: string) => void;
  sil: boolean;
  setSil: (v: boolean) => void;
  acik: boolean;
  setAcik: (v: boolean) => void;
  hata: string | null;
  setHata: (v: string | null) => void;
  /** ⓘ açıklaması (rol için kullanım amacı) */
  bilgi: string;
}

export const TcSatiri: React.FC<TcSatiriProps> = ({ id, yeni, kayitli, deger, setDeger, sil, setSil, acik, setAcik, hata, setHata, bilgi }) => {
  const kutuAcik = yeni || acik || !!deger || !!hata;
  return (
    <CompactRow
      icon={ShieldCheck}
      title="TC kimlik no"
      status={
        yeni ? null : sil ? (
          <span className="ui-chip ui-chip-warning">Silinecek</span>
        ) : kayitli ? (
          <span className="ui-chip ui-chip-success">Kayıtlı</span>
        ) : kayitli === false ? (
          <span className="ui-chip ui-chip-neutral">Kayıtlı değil</span>
        ) : null
      }
      info={`${bilgi} TC numarası saklanmaz ve sonradan görüntülenemez; yalnız geri çevrilemez parmak izi tutulur.`}
      actions={
        yeni ? null : kutuAcik ? (
          <button
            type="button"
            onClick={() => {
              setDeger('');
              setHata(null);
              setAcik(false);
            }}
            className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-24"
          >
            Vazgeç
          </button>
        ) : sil ? (
          <button type="button" onClick={() => setSil(false)} className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24">
            Geri al
          </button>
        ) : (
          <>
            <button type="button" id={`${id}-ac`} onClick={() => setAcik(true)} className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24">
              {kayitli ? 'Değiştir' : 'Ekle'}
            </button>
            {kayitli && (
              <button type="button" id={`${id}-sil`} onClick={() => setSil(true)} className="ui-btn ui-btn-danger-soft ui-btn-sm h-8 w-24">
                Sil
              </button>
            )}
          </>
        )
      }
    >
      {kutuAcik ? (
        <>
          <input
            autoComplete="off"
            data-lpignore="true"
            data-1p-ignore="true"
            data-form-type="other"
            id={id}
            inputMode="numeric"
            maxLength={11}
            autoFocus={!yeni && acik && !deger}
            value={deger}
            onChange={(e) => {
              setDeger(e.target.value.replace(/\D/g, '').slice(0, 11));
              if (hata) setHata(null);
              if (sil) setSil(false);
            }}
            placeholder={yeni ? '11 hane, isteğe bağlı' : '11 haneli TC kimlik numarası'}
            aria-label="TC kimlik numarası"
            aria-invalid={!!hata}
            className={cx('ui-field font-mono tracking-wider', hata && 'border-danger focus:border-danger')}
          />
          {hata && <p className="mt-1 text-xs font-semibold text-danger-fg">{hata}</p>}
        </>
      ) : null}
    </CompactRow>
  );
};
