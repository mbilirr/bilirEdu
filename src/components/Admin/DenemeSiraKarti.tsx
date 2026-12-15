// ============================================================================
// Aşama 704: Kurum ayarları › "Deneme sırası" kartı. Öğrenciye sınıf / kurum sırası gösterilsin mi (varsayılan açık).
// ============================================================================
import React, { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { cx } from '../ui/kit';
import { InfoTip } from '../ui/Compact';
import { bildir } from '../../lib/bildirim';
import { denemeSiraAyarKaydet, denemeSiraGoster, SIRA_AYAR_KURULU_DEGIL } from '../../services/denemeSiraAyar';

export const DenemeSiraKarti: React.FC<{ kurumId: string; switchCls: (on: boolean) => string }> = ({ kurumId, switchCls }) => {
  const [goster, setGoster] = useState<boolean | null | undefined>(undefined); // undefined okunuyor, null kurulu değil
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let iptal = false;
    setGoster(undefined);
    denemeSiraGoster(kurumId).then((g) => !iptal && setGoster(g));
    return () => {
      iptal = true;
    };
  }, [kurumId]);

  const degistir = async () => {
    if (busy || typeof goster !== 'boolean') return;
    setBusy(true);
    try {
      const g = await denemeSiraAyarKaydet(kurumId, !goster);
      setGoster(g);
      bildir({
        tur: 'basari',
        baslik: g ? 'Öğrenciler deneme sırasını görecek' : 'Öğrencilerden deneme sırası gizlendi',
        ayrinti: g ? 'Karnede sınıf ve kurum sırası görünür.' : 'Sıra yerine sınıf ortalamasına göre fark ve kurum içi yüzdelik görünür.',
      });
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Kaydedilemedi', ayrinti: e?.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-line p-3 space-y-2.5" id="kurum-deneme-sira">
      <h3 className="text-xs font-bold text-fg flex items-center gap-1.5">
        <BarChart3 className="w-3.5 h-3.5 text-brand-fg" /> Deneme Sırası
      </h3>
      {goster === null ? (
        <p className="text-xs text-muted">{SIRA_AYAR_KURULU_DEGIL}</p>
      ) : (
        <div className="flex items-center justify-between gap-2 h-8">
          <span className="text-xs text-fg-2 flex items-center gap-1">
            Öğrenciye sınıf ve kurum sırasını göster
            <InfoTip text="Açıkken (varsayılan) öğrenci deneme karnesinde sınıf ve kurum sırasını görür. Kapalıyken öğrenci ekranında ve öğrencinin indirdiği karnede sıra yerine sınıf ortalamasına göre fark ve kurum içi yüzdelik görünür. Öğretmenler sırayı görmeye devam eder. Veli karnesinde sıra zaten yoktur." />
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={goster === true}
            aria-label="Öğrenciye sınıf ve kurum sırasını göster"
            id="deneme-sira-switch"
            disabled={busy || goster === undefined}
            onClick={degistir}
            className={switchCls(goster === true)}
          >
            <span className={cx('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', goster ? 'translate-x-4' : 'translate-x-0.5')} />
          </button>
        </div>
      )}
    </section>
  );
};
