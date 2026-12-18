// ============================================================================
// Aşama 765: "Yeni Şifre Belirle" penceresinde ikinci yol — öğrenci şifresini KENDİ belirlesin.
// 15 dakikalık, tek kullanımlık bağlantı (QR). Öğrenci telefonuyla okutur, yeni şifre penceresi açılır; şifreyi
// kimse görmez. Yeni QR üretilince öncekisi geçersiz olur. Jetonun yalnız özeti saklanır (sql/765).
// Yalnız pencere açılıp düğmeye basılınca yüklenir (QR çizici bu parçayla gelir).
// ============================================================================
import React, { useEffect, useState } from 'react';
import { AlertCircle, Copy, QrCode } from 'lucide-react';
import { QrKod } from '../oyunlar/QrKod';
import { sifreJetonuOlustur } from '../../../services/kurtarmaService';

const kalanYazi = (ms: number): string => {
  if (ms <= 0) return 'Süresi doldu';
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} kaldı`;
};

export const SifreQrBolumu: React.FC<{ studentId: string; ad: string }> = ({ studentId, ad }) => {
  const [bag, setBag] = useState<{ adres: string; bitis: Date } | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [kopyalandi, setKopyalandi] = useState(false);
  const [simdi, setSimdi] = useState(() => Date.now());

  useEffect(() => {
    if (!bag) return;
    const t = window.setInterval(() => setSimdi(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [bag]);

  const uret = async () => {
    if (yukleniyor) return;
    setYukleniyor(true);
    setHata(null);
    setKopyalandi(false);
    try {
      setBag(await sifreJetonuOlustur(studentId));
      setSimdi(Date.now());
    } catch (e: any) {
      setHata(e?.message || 'Bağlantı üretilemedi.');
    } finally {
      setYukleniyor(false);
    }
  };

  const kopyala = async () => {
    if (!bag) return;
    try {
      await navigator.clipboard.writeText(bag.adres);
      setKopyalandi(true);
    } catch {
      setHata('Kopyalanamadı. Bağlantıyı QR ile verin.');
    }
  };

  const kalan = bag ? bag.bitis.getTime() - simdi : 0;
  const doldu = !!bag && kalan <= 0;

  return (
    <div className="pt-4 border-t border-line space-y-3" id="sifre-qr-bolumu">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="ui-eyebrow">Ya da öğrenci kendisi belirlesin</p>
          <p className="text-xs text-muted leading-relaxed mt-1">Öğrenci QR'ı telefonuyla okutur, şifresini kendisi koyar. 15 dakika geçerli, bir kez kullanılır.</p>
        </div>
        <button type="button" onClick={() => void uret()} disabled={yukleniyor} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-28 justify-center shrink-0">
          <QrCode className="w-3.5 h-3.5" />
          {yukleniyor ? 'Üretiliyor' : bag ? 'Yeni QR' : 'QR göster'}
        </button>
      </div>
      {hata && (
        <div role="alert" className="p-3 bg-danger-soft rounded-xl text-xs font-semibold text-danger-fg flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{hata}</span>
        </div>
      )}
      {bag && (
        <div className="flex flex-col sm:flex-row items-center gap-4 p-3 rounded-xl border border-line bg-surface-2" aria-live="polite">
          <div className={doldu ? 'opacity-30' : ''}>
            <QrKod metin={bag.adres} boyut={148} etiket={`${ad} için şifre yenileme QR kodu`} />
          </div>
          <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
            <p className={`text-sm font-bold tabular-nums ${doldu ? 'text-danger-fg' : 'text-fg'}`} id="sifre-qr-kalan">
              {kalanYazi(kalan)}
            </p>
            <p className="text-xs text-muted leading-relaxed">
              {doldu ? 'Yeni QR üretin.' : 'QR yalnız bu öğrencinin şifresini yeniler. Başkasıyla paylaşmayın.'}
            </p>
            {!doldu && (
              <button type="button" onClick={() => void kopyala()} className="ui-btn ui-btn-sm ui-btn-ghost h-8 w-28 justify-center">
                <Copy className="w-3.5 h-3.5" />
                {kopyalandi ? 'Kopyalandı' : 'Kopyala'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SifreQrBolumu;
