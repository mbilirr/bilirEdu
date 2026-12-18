// ============================================================================
// Aşama 765: KURTARMA PIN'İ — öğrenci kendi 6 haneli PIN'ini belirler / değiştirir.
// Şifresini unutunca giriş ekranında "Şifremi unuttum" › numara + PIN ile yeni şifresini kendisi koyar.
// PIN veritabanında açık saklanmaz (sql/765 kurtarma_pin_kaydet, bcrypt). Küçük pencere; yalnız açılınca yüklenir.
//  - ilkSoru: girişten sonra PIN'i olmayan öğrenciye bir kez sorulur ("Sonra" › bu oturumda yeniden sorulmaz)
//  - zorunlu: şifresini TC / doğum tarihi / veli telefonuyla yenileyen öğrenci PIN belirlemeden pencereyi kapatamaz
// ============================================================================
import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, KeyRound } from 'lucide-react';
import { Modal, cx } from '../ui/kit';
import { inputCls } from '../Teacher/FormParts';
import { useBildirimKanali } from '../../lib/bildirim';
import { kurtarmaPinDurum, kurtarmaPinKaydet } from '../../services/kurtarmaService';
import { pinSorunu, pinTemizle, PIN_UZUNLUK } from '../../lib/kurtarmaPin';

export const KurtarmaPinPenceresi: React.FC<{ onClose: () => void; ilkSoru?: boolean; zorunlu?: boolean }> = ({ onClose, ilkSoru = false, zorunlu = false }) => {
  const [pin, setPin] = useState('');
  const [tekrar, setTekrar] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const bildir = useBildirimKanali();
  const ilkRef = useRef<HTMLInputElement>(null);
  const [varMi, setVarMi] = useState(false);
  // Menüden açılınca: PIN zaten varsa başlık "Değiştir" olur (ilk soruda PIN'in olmadığı bilinir)
  useEffect(() => {
    if (ilkSoru) return;
    let iptal = false;
    void kurtarmaPinDurum()
      .then((d) => {
        if (!iptal && d) setVarMi(d.var);
      })
      .catch(() => {});
    return () => {
      iptal = true;
    };
  }, [ilkSoru]);

  useEffect(() => {
    const t = window.setTimeout(() => ilkRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, []);

  const kaydet = async () => {
    if (kaydediliyor) return;
    const sorun = pinSorunu(pin);
    if (sorun) return setHata(sorun);
    if (pin !== tekrar) return setHata('İki PIN birbirini tutmuyor.');
    setHata(null);
    setKaydediliyor(true);
    try {
      await kurtarmaPinKaydet(pin);
      bildir('Kurtarma PIN\'in kaydedildi.');
      onClose();
    } catch (e: any) {
      setHata(e?.message || 'PIN kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  const alan = (deger: string, set: (v: string) => void, etiket: string, ref?: React.Ref<HTMLInputElement>) => (
    <label className="block space-y-1.5">
      <span className="ui-eyebrow">{etiket}</span>
      <input
        ref={ref}
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={PIN_UZUNLUK}
        value={deger}
        onChange={(e) => {
          set(pinTemizle(e.target.value));
          if (hata) setHata(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void kaydet();
        }}
        className={cx(inputCls, 'h-8 w-full', deger && 'font-mono font-bold tracking-[0.4em]')}
        placeholder="••••••"
      />
    </label>
  );

  return (
    <Modal
      open
      onClose={zorunlu ? () => {} : onClose}
      kapatma={!zorunlu}
      closeOnBackdrop={false}
      size="sm"
      icon={KeyRound}
      tone="brand"
      id="kurtarma-pin-pencere"
      title={varMi ? 'Kurtarma PIN\'ini Değiştir' : 'Kurtarma PIN\'i Belirle'}
      description={
        zorunlu
          ? 'Şifreni kimlik bilgilerinle yeniledin. Devam etmek için bir kurtarma PIN\'i belirle; bir dahaki sefere bu PIN yeter.'
          : 'Şifreni unutursan numaran ve bu PIN ile yeni şifreni kendin koyarsın.'
      }
      footer={
        <>
          {!zorunlu && (
            <button type="button" onClick={onClose} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-24 justify-center">
              {ilkSoru ? 'Sonra' : 'Vazgeç'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void kaydet()}
            disabled={kaydediliyor || pin.length !== PIN_UZUNLUK || tekrar.length !== PIN_UZUNLUK}
            className="ui-btn ui-btn-sm ui-btn-primary h-8 w-24 justify-center"
          >
            {kaydediliyor ? 'Kaydediliyor' : 'Kaydet'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {zorunlu && (
          <p id="kurtarma-pin-zorunlu" className="p-3 bg-brand-soft rounded-xl text-xs font-semibold text-brand-fg leading-relaxed">
            Şifreni kimlik bilgilerinle yeniledin. Devam etmek için bir kurtarma PIN'i belirle; bir dahaki sefere numaran ve bu PIN yeter.
          </p>
        )}
        {hata && (
          <div role="alert" className="p-3 bg-danger-soft rounded-xl text-xs font-semibold text-danger-fg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{hata}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {alan(pin, setPin, '6 haneli PIN', ilkRef)}
          {alan(tekrar, setTekrar, 'PIN tekrar')}
        </div>
        <p className="text-xs text-muted leading-relaxed">
          Doğum tarihi, okul numarası, 123456 gibi tahmin edilen PIN seçme. PIN'ini kimseyle paylaşma; öğretmenin de bilmez.
        </p>
      </div>
    </Modal>
  );
};

export default KurtarmaPinPenceresi;
