// ============================================================================
// Aşama 408: VELİ İLETİŞİMİ — sayfa kabuğu (kurum bölümü "veli_iletisim", varsayılan kapalı).
//  Alt sayfalar: Sınıfım (sınıf öğretmeni) · Okul geneli (idare) · Size yönlendirilenler (idare + rehberlik) (409) ·
//  Toplantı randevusu (410) · Öğretmen masası (412, toplantı günü ve sonraki 7 gün · 621). Her biri ayrı parça olarak
//  yalnız açılınca iner; karşılığı olmayan alt sayfa çizilmez. Hangisinin olduğu sunucudaki özetten gelir (veli_ozet).
// Aşama 414: Okul geneli = idare takibi (aylık arama + veli toplantıları, çıktılarıyla).
// Aşama 462: üstteki iki sıra sekme kaldırıldı (CLAUDE.md 13.5); alt sayfa sol menüden seçilir (useHistoryState
//  'veli.sekme', kural lib/veliSekme.ts). Başlık bulunulan alt sayfanın adıdır.
// Aşama 621: "Toplantı notları" alt sayfası (dönem dönem; idare bütün notlar, öğretmen kendi notları). Masa 7 gün açık.
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { PhoneCall } from 'lucide-react';
import { PageHeader } from '../../ui/kit';
import { Yukleniyor } from '../../ui/Durum';
import { lazyNamed } from '../../../lib/lazyLoad';
import { useHistoryState } from '../../../lib/useHistoryState';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { masaGunu, type Toplanti } from '../../../lib/veliRandevu';
import { VELI_SEKME_AD, VELI_SEKME_ANAHTARI, veliMenuYaz, veliSekmeleri, type VeliSekme } from '../../../lib/veliSekme';
import { veliToplantilar } from '../../../services/veliIletisimService';
import { useVeliOzet } from './useVeliOzet';

const AylikArama = lazyNamed(() => import('./AylikArama'), 'AylikArama');
const OkulGeneli = lazyNamed(() => import('./OkulGeneli'), 'OkulGeneli');
const Yonlendirilenler = lazyNamed(() => import('./Yonlendirilenler'), 'Yonlendirilenler');
const ToplantiRandevusu = lazyNamed(() => import('./ToplantiRandevusu'), 'ToplantiRandevusu');
const OgretmenMasasi = lazyNamed(() => import('./OgretmenMasasi'), 'OgretmenMasasi');
const ToplantiNotlari = lazyNamed(() => import('./ToplantiNotlari'), 'ToplantiNotlari');

const TOPLANTI_TABLOLARI = ['veli_randevu'] as const;
const ACIKLAMA: Record<VeliSekme, string> = {
  sinifim: 'Aylık veli araması: arayın, kaydedin, gerekirse yönlendirin',
  okul: 'Aylık veli araması ve veli toplantıları: okulun durumu',
  gelen: 'Öğretmenlerin size yönlendirdiği veli görüşmeleri',
  toplanti: 'Veli toplantısı randevuları: veli saatini bağlantıdan kendisi seçer',
  masa: 'Toplantı günü ve sonraki 7 gün: gelen veliyi işaretleyin, görüşme notunu yazın',
  notlar: 'Veli toplantısı notları dönem dönem; PDF olarak indirilebilir',
};

export const VeliIletisimSayfasi: React.FC = () => {
  const { ozet } = useVeliOzet(true);
  const [istenen] = useHistoryState<VeliSekme | null>(VELI_SEKME_ANAHTARI, null); // sol menüden ya da ana sayfadan

  // Aşama 410: toplantılar (alt sayfanın görünüp görünmeyeceği ve içeriği)
  const tSurum = useTabloSurumu(TOPLANTI_TABLOLARI);
  const [toplantilar, setToplantilar] = useState<Toplanti[] | null>(null);
  const tOku = useCallback(() => {
    veliToplantilar()
      .then(setToplantilar)
      .catch(() => setToplantilar((x) => x || []));
  }, []);
  useEffect(() => {
    tOku();
  }, [tOku, tSurum]);
  const idare = !!ozet?.idare;
  const bugun = ozet?.bugun || '';
  const hazir = ozet !== undefined && toplantilar !== null;
  const sekmeler = useMemo(() => (hazir ? veliSekmeleri(ozet ?? null, toplantilar, bugun) : []), [hazir, ozet, toplantilar, bugun]);
  useEffect(() => {
    if (hazir) veliMenuYaz(sekmeler); // menü her zaman sayfanın gördüğünü gösterir
  }, [hazir, sekmeler]);
  const acik: VeliSekme = istenen && sekmeler.includes(istenen) ? istenen : sekmeler[0] || 'sinifim';
  const masaToplantilari = useMemo(() => (toplantilar || []).filter((t) => bugun && masaGunu(t, bugun)), [toplantilar, bugun]);
  const yeni = ozet?.gelen?.yeni || 0;
  const coklu = sekmeler.length > 1;

  return (
    <div className="space-y-4" id="veli-iletisim">
      <PageHeader
        icon={PhoneCall}
        ust={coklu ? 'Veli İletişimi' : undefined}
        title={coklu ? VELI_SEKME_AD[acik] : 'Veli İletişimi'}
        description={acik === 'gelen' && yeni > 0 ? `${ACIKLAMA.gelen} · ${yeni} yeni` : ACIKLAMA[acik]}
      />
      {!hazir ? (
        <Yukleniyor metin="Veli iletişimi yükleniyor…" />
      ) : (
        <Suspense fallback={<Yukleniyor metin="Yükleniyor…" />}>
          {acik === 'notlar' ? (
            <ToplantiNotlari bugun={bugun} idare={idare} />
          ) : acik === 'masa' ? (
            <OgretmenMasasi toplantilar={masaToplantilari} idare={idare} />
          ) : acik === 'toplanti' ? (
            <ToplantiRandevusu toplantilar={toplantilar} idare={idare} onDegisti={tOku} />
          ) : acik === 'okul' ? (
            <OkulGeneli toplantilar={idare ? toplantilar : []} />
          ) : acik === 'gelen' ? (
            <Yonlendirilenler />
          ) : (
            <AylikArama />
          )}
        </Suspense>
      )}
    </div>
  );
};

export default VeliIletisimSayfasi;
