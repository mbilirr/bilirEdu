// ============================================================================
// Aşama 759: ana sayfa "Bursluluk" kartı (Müdür, Müdür Yrd.; kaynak: burs_sinavlar — Bursluluk sayfasıyla aynı).
//  Bölüm kapalıysa, kişi yetkili değilse ya da kapanmamış sınav yoksa kart çizilmez ve (yetkisizse) istek atılmaz.
//  Yalnız sayılar: aday, yerleşen, giren, puanlı; İOKBS'nin sıradaki tarihi. Kişi adı yok. Sabit boy.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { altSayfaIste } from '../../lib/useHistoryState';
import { tarihYaz, type BursSinav } from '../../lib/bursluluk/tipler';
import { bursKartVerisi } from '../../lib/bursluluk/kart';
import type { TeacherTabType } from '../../types';

export function BursKarti({ go }: { go: (tab: TeacherTabType) => void }) {
  const aktif = dataService.burslulukYetkili();
  const [liste, setListe] = useState<BursSinav[] | null>(null);
  useEffect(() => {
    if (!aktif) return;
    let iptal = false;
    void import('../../services/burslulukService')
      .then((m) => m.bursSinavlar())
      .then((l) => !iptal && setListe(l))
      .catch(() => undefined); // kart sessizce çizilmez (SQL kurulmamış olabilir)
    return () => {
      iptal = true;
    };
  }, [aktif]);
  if (!aktif || !liste) return null;
  const bugun = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const { kurum, iokbs } = bursKartVerisi(liste, bugun);
  if (!kurum && !iokbs) return null;
  const ac = () => {
    altSayfaIste('burs.sekme', kurum && kurum.sayi.puanli ? 'sonuclar' : 'sinavlar');
    go('bursluluk');
  };
  const s = kurum?.sayi;
  return (
    <section className="od-card" aria-labelledby="burs-h" id="burs-karti">
      <div className="od-card-h">
        <div>
          <h2 id="burs-h">Bursluluk</h2>
          <p>{kurum ? `${kurum.ad}${kurum.tarih ? ` · ${tarihYaz(kurum.tarih, false)}` : ''}` : 'Kurum sınavı tanımlı değil'}</p>
        </div>
        <button type="button" className="od-link" onClick={ac}>
          Bölümü aç <ArrowRight aria-hidden="true" />
        </button>
      </div>
      {s && (
        <dl className="grid grid-cols-4 gap-2 text-center">
          {[
            [s.aday, 'aday'],
            [s.yerlesen, 'yerleşen'],
            [s.geldi, 'giren'],
            [s.puanli, 'puanlı'],
          ].map(([n, ad]) => (
            <div key={ad} className="rounded-lg bg-surface-2 px-1 py-2">
              <dd className="text-base font-semibold text-fg tabular-nums">{n}</dd>
              <dt className="text-xs text-muted">{ad}</dt>
            </div>
          ))}
        </dl>
      )}
      {iokbs && (
        <p className="mt-2 text-xs text-muted">
          {iokbs.ad}: <b className="text-fg tabular-nums">{tarihYaz(iokbs.tarih, false)}</b>
        </p>
      )}
    </section>
  );
}
