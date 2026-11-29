// Aşama 436: öğretmen çalışma karnesi penceresinin tek yeri (uygulamada bir kez). Pencere yalnız açılınca iner.
import React, { Suspense, useEffect, useState } from 'react';
import { lazyNamed } from '../../lib/lazyLoad';
import { ogretmenKarnesiDinle, type KarneIstegi } from '../../lib/ogretmenKarnesiAc';

const OgretmenKarnesiPencere = lazyNamed(() => import('./OgretmenKarnesiPencere'), 'OgretmenKarnesiPencere');

export const OgretmenKarnesiHost: React.FC = () => {
  const [istek, setIstek] = useState<KarneIstegi | null>(null);
  useEffect(() => ogretmenKarnesiDinle(setIstek), []);
  if (!istek) return null;
  return (
    <Suspense fallback={null}>
      <OgretmenKarnesiPencere key={istek.id} teacherId={istek.id} ad={istek.ad} onClose={() => setIstek(null)} />
    </Suspense>
  );
};
