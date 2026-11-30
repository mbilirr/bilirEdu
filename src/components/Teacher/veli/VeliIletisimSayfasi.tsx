// ============================================================================
// Aşama 408: VELİ İLETİŞİMİ — sayfa kabuğu (kurum bölümü "veli_iletisim", varsayılan kapalı).
//  Tek sayfa, sekmeli: Aylık arama (408) · Toplantı randevusu (410) · Öğretmen masası (412).
//  Her sekme ayrı parça olarak yalnız açılınca iner; karşılığı olmayan sekme çizilmez.
// Aşama 409: Aylık arama içinde görünümler — Sınıfım (sınıf öğretmeni) · Okul geneli (idare) · Size yönlendirilenler
//  (idare + rehberlik). Hangisinin olduğu sunucudaki özetten gelir (veli_ozet); 409 SQL yoksa yalnız Sınıfım.
// Aşama 410: "Toplantı randevusu" sekmesi idareye ve toplantıya sınıfı katılan öğretmenlere (veli_toplantilar).
// Aşama 412: "Öğretmen masası" yalnız toplantı günü ve ertesi gün (masaGunu).
// Aşama 414: Okul geneli = idare takibi (aylık arama + veli toplantıları, çıktılarıyla).
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { PhoneCall } from 'lucide-react';
import { PageHeader, Segmented } from '../../ui/kit';
import { Yukleniyor } from '../../ui/Durum';
import { lazyNamed } from '../../../lib/lazyLoad';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { veliGorunumAl, veliGorunumleri, type VeliGorunum } from '../../../lib/veliArama';
import { masaGunu, type Toplanti } from '../../../lib/veliRandevu';
import { veliToplantilar } from '../../../services/veliIletisimService';
import { useVeliOzet } from './useVeliOzet';

const AylikArama = lazyNamed(() => import('./AylikArama'), 'AylikArama');
const OkulGeneli = lazyNamed(() => import('./OkulGeneli'), 'OkulGeneli');
const Yonlendirilenler = lazyNamed(() => import('./Yonlendirilenler'), 'Yonlendirilenler');
const ToplantiRandevusu = lazyNamed(() => import('./ToplantiRandevusu'), 'ToplantiRandevusu');
const OgretmenMasasi = lazyNamed(() => import('./OgretmenMasasi'), 'OgretmenMasasi');

type Sekme = 'arama' | 'toplanti' | 'masa';
const GORUNUM_AD: Record<VeliGorunum, string> = { sinifim: 'Sınıfım', okul: 'Okul geneli', gelen: 'Size yönlendirilenler' };
const TOPLANTI_TABLOLARI = ['veli_randevu'] as const;
const ACIKLAMA: Record<Sekme, string> = {
  arama: 'Aylık veli araması: arayın, kaydedin, gerekirse yönlendirin',
  toplanti: 'Veli toplantısı randevuları: veli saatini bağlantıdan kendisi seçer',
  masa: 'Toplantı günü: gelen veliyi işaretleyin, görüşme notunu yazın',
};
const SEKME_AD: Record<Sekme, string> = { arama: 'Aylık arama', toplanti: 'Toplantı randevusu', masa: 'Öğretmen masası' };

export const VeliIletisimSayfasi: React.FC = () => {
  const { ozet } = useVeliOzet(true);
  const gorunumler = useMemo(() => veliGorunumleri(ozet ?? null), [ozet]);
  const [ilk] = useState(() => veliGorunumAl()); // ana sayfadan gelindiyse (tek seferlik)
  const [secili, setSecili] = useState<VeliGorunum | null>(() => (ilk && ilk !== 'masa' ? ilk : null));
  const gorunen: VeliGorunum = secili && gorunumler.includes(secili) ? secili : gorunumler[0] || 'sinifim';
  useEffect(() => {
    if (secili && ozet && !gorunumler.includes(secili)) setSecili(null);
  }, [secili, ozet, gorunumler]);
  const yeni = ozet?.gelen?.yeni || 0;

  // Aşama 410: toplantılar (sekmenin görünüp görünmeyeceği ve içeriği)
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
  const masaToplantilari = useMemo(() => (toplantilar || []).filter((t) => bugun && masaGunu(t, bugun)), [toplantilar, bugun]);
  const sekmeler: Sekme[] = [
    ...(gorunumler.length || !(idare || toplantilar?.length) ? (['arama'] as const) : []),
    ...(idare || toplantilar?.length ? (['toplanti'] as const) : []),
    ...(masaToplantilari.length ? (['masa'] as const) : []),
  ];
  const [sekme, setSekme] = useState<Sekme | null>(ilk === 'masa' ? 'masa' : null);
  const acikSekme: Sekme = sekme && sekmeler.includes(sekme) ? sekme : sekmeler[0];

  return (
    <div className="space-y-4" id="veli-iletisim">
      <PageHeader
        icon={PhoneCall}
        title="Veli İletişimi"
        description={ACIKLAMA[acikSekme]}
        actions={
          sekmeler.length > 1 ? (
            <Segmented
              size="sm"
              value={acikSekme}
              onChange={setSekme}
              items={sekmeler.map((s) => ({ value: s, label: SEKME_AD[s] }))}
            />
          ) : undefined
        }
      />
      {ozet === undefined || toplantilar === null ? (
        <Yukleniyor metin="Veli iletişimi yükleniyor…" />
      ) : acikSekme === 'masa' ? (
        <Suspense fallback={<Yukleniyor metin="Yükleniyor…" />}>
          <OgretmenMasasi toplantilar={masaToplantilari} idare={idare} />
        </Suspense>
      ) : acikSekme === 'toplanti' ? (
        <Suspense fallback={<Yukleniyor metin="Yükleniyor…" />}>
          <ToplantiRandevusu toplantilar={toplantilar} idare={idare} onDegisti={tOku} />
        </Suspense>
      ) : (
        <>
          {gorunumler.length > 1 && (
            <Segmented
              size="sm"
              value={gorunen}
              onChange={setSecili}
              items={gorunumler.map((g) => ({
                value: g,
                label: GORUNUM_AD[g],
                badge: g === 'gelen' && yeni > 0 ? <span className="ui-chip ui-chip-danger ml-1 tabular-nums">{yeni}</span> : undefined,
              }))}
            />
          )}
          <Suspense fallback={<Yukleniyor metin="Yükleniyor…" />}>
            {gorunen === 'okul' ? <OkulGeneli toplantilar={idare ? toplantilar : []} /> : gorunen === 'gelen' ? <Yonlendirilenler /> : <AylikArama />}
          </Suspense>
        </>
      )}
    </div>
  );
};

export default VeliIletisimSayfasi;
