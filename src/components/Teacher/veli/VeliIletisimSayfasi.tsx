// ============================================================================
// Aşama 408: VELİ İLETİŞİMİ — sayfa kabuğu (kurum bölümü "veli_iletisim", varsayılan kapalı).
//  Tek sayfa, sekmeli: Aylık arama (408) · Toplantı randevusu (410) · Öğretmen masası (412).
//  Her sekme ayrı parça olarak yalnız açılınca iner; karşılığı olmayan sekme çizilmez (bugün yalnız Aylık arama).
// ============================================================================
import React, { Suspense } from 'react';
import { PhoneCall } from 'lucide-react';
import { PageHeader } from '../../ui/kit';
import { Yukleniyor } from '../../ui/Durum';
import { lazyNamed } from '../../../lib/lazyLoad';

const AylikArama = lazyNamed(() => import('./AylikArama'), 'AylikArama');

export const VeliIletisimSayfasi: React.FC = () => (
  <div className="space-y-4" id="veli-iletisim">
    <PageHeader icon={PhoneCall} title="Veli İletişimi" description="Aylık veli araması: arayın, kaydedin, gerekirse yönlendirin" />
    <Suspense fallback={<Yukleniyor metin="Veli listesi yükleniyor…" />}>
      <AylikArama />
    </Suspense>
  </div>
);

export default VeliIletisimSayfasi;
