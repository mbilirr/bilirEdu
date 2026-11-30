// ============================================================================
// Aşama 431: Öğretmen ana sayfası › HAFTAM · BU HAFTA — bu haftanın ders planları (yalnız kendi dersleri; en çok 3).
// Tek küçük istek (haftam_bu_hafta, sql/431); plan içeriği gelmez. Dokununca Haftam o planla açılır.
// Yalnız "Haftam" bölümü açık kurumda çizilir (kapalıysa istek de atılmaz). Plan değişince canlı sinyalle yenilenir.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { dataService } from '../../../services/dataService';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { haftamAcilacak, haftamBuHafta, type HaftamBuHaftaSatir } from '../../../services/haftamAnaSayfa';

const AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
/** "19–30 Eki" (ana sayfaya ağır tarih kodu inmesin diye burada) */
const aralik = (bas: string, bit: string) => {
  const [, am, ag] = bas.split('-').map(Number);
  const [, bm, bg] = bit.split('-').map(Number);
  return am === bm ? `${ag}–${bg} ${AY[bm - 1]}` : `${ag} ${AY[am - 1]} – ${bg} ${AY[bm - 1]}`;
};
import { useOgretmenAnaBaglam } from './useOgretmenAnaSayfa';

const TABLOLAR = ['haftalik_ders_plani'] as const;

export function HaftamSatiri() {
  const { onNavigateTab } = useOgretmenAnaBaglam();
  const acik = dataService.canUseTab('haftam');
  const surum = useTabloSurumu(TABLOLAR, acik);
  const [liste, setListe] = useState<HaftamBuHaftaSatir[]>([]);
  useEffect(() => {
    if (!acik) return;
    let iptal = false;
    void haftamBuHafta().then((l) => !iptal && setListe(l));
    return () => {
      iptal = true;
    };
  }, [acik, surum]);
  if (!acik || !liste.length) return null;
  const git = (id: string | null) => {
    haftamAcilacak(id);
    onNavigateTab('haftam');
  };
  return (
    <section className="od-card" aria-labelledby="og-h-haftam" id="og-haftam">
      <div className="od-card-h">
        <div>
          <h2 id="og-h-haftam">Haftam · bu hafta</h2>
          <p>Haftalık ders planınız: ders ders, adım adım</p>
        </div>
        <button type="button" className="od-link" onClick={() => git(null)}>
          Tümü
        </button>
      </div>
      <ul className="og-todo">
        {liste.slice(0, 3).map((k) => (
          <li key={k.id}>
            <span className="bar" />
            <span className="t">
              <b title={k.kisa}>{k.kisa || k.ders}</b>
              <span>
                {k.ders} {k.duzey}. sınıf · {aralik(k.bas, k.bit)}
                {k.kaynak === 'kisisel' ? ' · Kendi planım' : ''}
              </span>
            </span>
            <span className="age" />
            <button type="button" className="ak-btn w-28 primary" onClick={() => git(k.id)}>
              Haftaya başla
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
export default HaftamSatiri;
