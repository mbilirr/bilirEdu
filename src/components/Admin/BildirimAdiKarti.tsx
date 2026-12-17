// ============================================================================
// Aşama 746: Kurum ayarları › "Bildirim Adı" kartı. Telefon ve bilgisayar bildiriminin ilk (kalın) satırı
// bu ad olur (ör. İSABETANT); boşsa kurum adı. Eski başlık ve metin altında. Sunucu: api/push.js bildirimPaketi.
// "blrEdu sitesinden" / "biliredu.com" satırını cihaz yazar, siteden kaldırılamaz (önizlemede soluk gösterilir).
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Bell, Loader2, Save } from 'lucide-react';
import { cx } from '../ui/kit';
import { InfoTip } from '../ui/Compact';
import { bildir } from '../../lib/bildirim';
import { kurumBildirimAdiKaydet, kurumBildirimAdiOku } from '../../lib/kurumSettings';
import { BILDIRIM_ADI_EN_FAZLA, bildirimAdiTemizle } from '../../lib/bildirimAdi';
import { bildirimAdiYenile } from '../../lib/browserNotifications';

const BTN = 'ui-btn ui-btn-sm h-8 w-28 justify-center';
const CTRL =
  'w-full h-8 px-2.5 bg-surface border border-line-strong rounded-lg text-xs font-semibold text-fg placeholder:font-normal placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand';

export const BildirimAdiKarti: React.FC<{ kurumId: string; kurumAdi: string; bireysel: boolean }> = ({ kurumId, kurumAdi, bireysel }) => {
  const [kayitli, setKayitli] = useState<string | undefined>(undefined); // undefined = okunuyor
  const [ad, setAd] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  useEffect(() => {
    let canli = true;
    setKayitli(undefined);
    setHata(null);
    kurumBildirimAdiOku(kurumId)
      .then((r) => {
        if (!canli) return;
        setKayitli(r.kayitli);
        setAd(r.kayitli);
      })
      .catch((e: any) => {
        if (!canli) return;
        setKayitli('');
        setHata(e?.message || 'Okunamadı.');
      });
    return () => {
      canli = false;
    };
  }, [kurumId]);

  const temiz = bildirimAdiTemizle(ad);
  const gecerli = temiz === '' || temiz.length >= 2;
  const degisti = kayitli !== undefined && temiz !== kayitli;
  // Önizleme sunucuyla aynı kural: ad yoksa kurum adı; bireysel hesapta ad yoksa eski biçim
  const gorunen = temiz || (bireysel ? '' : kurumAdi);

  const kaydet = async () => {
    if (!degisti || !gecerli || mesgul) return;
    setMesgul(true);
    try {
      const yeni = await kurumBildirimAdiKaydet(kurumId, temiz);
      setKayitli(yeni);
      setAd(yeni);
      bildirimAdiYenile();
      bildir({ tur: 'basari', baslik: 'Bildirim adı kaydedildi', ayrinti: yeni ? `Bildirimler "${yeni}" adıyla gidecek.` : 'Bildirimlerde kurum adı yazacak.' });
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Kaydedilemedi', ayrinti: e?.message });
    } finally {
      setMesgul(false);
    }
  };

  return (
    <section className="rounded-xl border border-line p-3 space-y-2.5" id="kurum-bildirim-adi">
      <h3 className="text-xs font-bold text-fg flex items-center gap-1.5">
        <Bell className="w-3.5 h-3.5 text-brand-fg" /> Bildirim Adı
        <InfoTip text="Telefon, tablet ve bilgisayara giden bildirimlerin ilk satırında bu ad yazar; bildirimin konusu ve ayrıntısı altında gelir. Boş bırakılırsa kurum adı yazılır. SMS başlığınızla aynı olması önerilir. 'blrEdu sitesinden' ya da 'biliredu.com' satırını cihazın kendisi yazar, kaldırılamaz." />
      </h3>
      {kayitli === undefined ? (
        <p className="text-xs text-muted">Okunuyor…</p>
      ) : hata ? (
        <p className="text-xs text-warning-fg" role="alert">{hata}</p>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={ad}
              onChange={(e) => setAd(e.target.value.slice(0, BILDIRIM_ADI_EN_FAZLA))}
              onKeyDown={(e) => e.key === 'Enter' && kaydet()}
              maxLength={BILDIRIM_ADI_EN_FAZLA}
              placeholder={bireysel ? 'Kısa ad' : kurumAdi}
              aria-label="Bildirimde görünen ad"
              aria-invalid={!gecerli}
              aria-describedby="kurum-bildirim-adi-not"
              autoComplete="off"
              className={CTRL}
              id="kurum-bildirim-adi-giris"
            />
            <button type="button" className={cx(BTN, 'ui-btn-primary shrink-0')} onClick={kaydet} disabled={!degisti || !gecerli || mesgul} id="kurum-bildirim-adi-kaydet">
              {mesgul ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Kaydet
            </button>
          </div>
          <p className={cx('text-xs', gecerli ? 'text-subtle' : 'text-danger-fg')} id="kurum-bildirim-adi-not">
            {gecerli ? `${temiz.length}/${BILDIRIM_ADI_EN_FAZLA} harf · boşsa kurum adı yazılır` : 'En az 2 harf yazın ya da boş bırakın.'}
          </p>
          {/* Önizleme: telefondaki bildirimin aynı sırası (cihaz satırı soluk) */}
          <div className="rounded-lg bg-surface-2 px-3 py-2 text-xs leading-snug" aria-label="Bildirim önizlemesi" id="kurum-bildirim-adi-onizleme">
            <p className="font-bold text-fg truncate">{gorunen || 'Yeni ödev: Kesirler'}</p>
            <p className="text-subtle">blrEdu sitesinden</p>
            {gorunen ? <p className="text-fg-2 truncate">Yeni ödev: Kesirler</p> : null}
            <p className="text-fg-2 truncate">8/A · son teslim Cuma 23:59</p>
          </div>
        </>
      )}
    </section>
  );
};
