// ============================================================================
// Aşama 753: BURSLULUK — sayfa kabuğu (kurum bölümü "bursluluk", varsayılan kapalı; yalnız çoklu kurum).
//  Kullananlar: kurum yöneticisi, Müdür, Müdür Yrd., Ölçme Değerlendirme (kişiye özel kapatma/açma geçerli).
//  Alt sayfalar sol menüden seçilir: Sınavlar · Adaylar · Salonlar · Belgeler (754) · Sınav günü (754) · Sonuçlar (758) · Kayıt takibi (761) · İOKBS, Raporlar (759).
//  Her alt sayfa yalnız açılınca iner.
//  Sınav listesi burada bir kez okunur; Adaylar ve Salonlar seçili sınavla çalışır (seçim geçmişte saklanır).
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { PageHeader } from '../../ui/kit';
import { altSayfaAdi } from '../../Layout/altSayfalar';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { lazyNamed } from '../../../lib/lazyLoad';
import { useHistoryState } from '../../../lib/useHistoryState';
import type { BursSinav } from '../../../lib/bursluluk/tipler';
import { bursSinavlar } from '../../../services/burslulukService';
import { SinavSecici } from './SinavSecici';

const Sinavlar = lazyNamed(() => import('./Sinavlar'), 'Sinavlar');
const Adaylar = lazyNamed(() => import('./Adaylar'), 'Adaylar');
const Salonlar = lazyNamed(() => import('./Salonlar'), 'Salonlar');
const Belgeler = lazyNamed(() => import('./Belgeler'), 'Belgeler'); // Aşama 754
const SinavGunu = lazyNamed(() => import('./SinavGunu'), 'SinavGunu'); // Aşama 754
const Sonuclar = lazyNamed(() => import('./Sonuclar'), 'Sonuclar'); // Aşama 758
const KayitTakibi = lazyNamed(() => import('./KayitTakibi'), 'KayitTakibi'); // Aşama 761
const Iokbs = lazyNamed(() => import('./Iokbs'), 'Iokbs'); // Aşama 759
const Raporlar = lazyNamed(() => import('./Raporlar'), 'Raporlar'); // Aşama 759

type Sekme = 'sinavlar' | 'adaylar' | 'salonlar' | 'belgeler' | 'gun' | 'sonuclar' | 'kayit' | 'iokbs' | 'raporlar';
const SEKMELER: Sekme[] = ['sinavlar', 'adaylar', 'salonlar', 'belgeler', 'gun', 'sonuclar', 'kayit', 'iokbs', 'raporlar'];
const ACIKLAMA: Record<Sekme, string> = {
  sinavlar: 'Kurumun bursluluk sınavı ve MEB İOKBS takibi',
  adaylar: 'Kurum öğrencileri ve dışarıdan başvuran adaylar',
  salonlar: 'Salonlar, kapasite ve otomatik yerleşim',
  belgeler: 'Giriş belgeleri, kapı ve imza listeleri',
  gun: 'Sınav günü yoklaması',
  sonuclar: 'Puan, sıralama, burs kararı ve veliye sonuç',
  kayit: 'Burs kazanan dış adayların kuruma kayıt takibi',
  iokbs: 'Öğrencilerin MEB bursluluk sınavı (İOKBS) başvuru ve sonuç takibi',
  raporlar: 'Katılım, puan ve burs dağılımı',
};

export const BurslulukSayfasi: React.FC = () => {
  const [sekmeHam, setSekme] = useHistoryState<Sekme | null>('burs.sekme', null);
  const sekme: Sekme = sekmeHam && SEKMELER.includes(sekmeHam) ? sekmeHam : 'sinavlar';
  const [secili, setSecili] = useHistoryState<string | null>('burs.sinav', null);
  const [liste, setListe] = useState<BursSinav[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const oku = useCallback(
    () =>
      bursSinavlar()
        .then((l) => {
          setListe(l);
          setHata(null);
        })
        .catch((e) => setHata(e instanceof Error ? e.message : 'Sınavlar okunamadı.')),
    [],
  );
  useEffect(() => {
    void oku();
  }, [oku]);

  // Adaylar ve Salonlar yalnız kurum sınavıyla çalışır (İOKBS'de belgeyi okul MEB'den alır)
  const kurumSinavlari = useMemo(() => (liste || []).filter((s) => s.tur === 'kurum'), [liste]);
  const sinav = kurumSinavlari.find((s) => s.id === secili) || kurumSinavlari.find((s) => s.durum !== 'kapandi') || kurumSinavlari[0] || null;
  const ac = (id: string, hedef: Sekme) => {
    setSecili(id);
    setSekme(hedef);
  };

  return (
    <div className="space-y-4" id="bursluluk">
      <PageHeader
        icon={GraduationCap}
        tone="brand"
        ust="Bursluluk"
        title={altSayfaAdi('bursluluk', sekme) || 'Bursluluk'}
        description={sekme === 'sinavlar' || sekme === 'iokbs' || !sinav ? ACIKLAMA[sekme] : undefined}
        actions={sekme !== 'sinavlar' && sekme !== 'iokbs' && kurumSinavlari.length > 1 && sinav ? <SinavSecici liste={kurumSinavlari} secili={sinav.id} onSec={setSecili} /> : undefined}
      />
      {hata && !liste ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !liste ? (
        <Yukleniyor metin="Sınavlar yükleniyor…" />
      ) : (
        <Suspense fallback={<Yukleniyor metin="Yükleniyor…" />}>
          {sekme === 'sinavlar' && <Sinavlar liste={liste} yenile={oku} onAc={ac} />}
          {sekme === 'adaylar' && <Adaylar sinav={sinav} yenile={oku} onSinavlar={() => setSekme('sinavlar')} />}
          {sekme === 'salonlar' && <Salonlar sinav={sinav} yenile={oku} onSinavlar={() => setSekme('sinavlar')} />}
          {sekme === 'belgeler' && <Belgeler sinav={sinav} onSinavlar={() => setSekme('sinavlar')} />}
          {sekme === 'gun' && <SinavGunu sinav={sinav} yenile={oku} onSinavlar={() => setSekme('sinavlar')} />}
          {sekme === 'sonuclar' && <Sonuclar sinav={sinav} yenile={oku} onSinavlar={() => setSekme('sinavlar')} />}
          {sekme === 'kayit' && <KayitTakibi sinav={sinav} onSinavlar={() => setSekme('sinavlar')} />}
          {sekme === 'iokbs' && <Iokbs liste={liste} yenile={oku} onSinavlar={() => setSekme('sinavlar')} />}
          {sekme === 'raporlar' && <Raporlar sinav={sinav} onSinavlar={() => setSekme('sinavlar')} />}
        </Suspense>
      )}
    </div>
  );
};
