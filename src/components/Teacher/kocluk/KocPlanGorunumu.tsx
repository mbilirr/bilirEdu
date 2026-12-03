// Aşama 499: Koçluk grubu › HAFTALIK PLAN. Var olan haftalık plan ekranı (StudyPlanManager) grup üyeleriyle açılır:
// koç, sınıfı başka olan grup öğrencisine de plan yazar ve gönderir (sql/499: plan_can_work koçu kabul eder).
// Plan öğrencinin kendi "Haftalık plan" sayfasına düşer; başka öğretmenin maddeleri gizlilik kurallarıyla aynen gösterilir.
import React, { useMemo } from 'react';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import { PageHeader } from '../../ui/kit';
import { lazyNamed } from '../../../lib/lazyLoad';
import { uyeOgrencisi, uyeSiniflari, type KoclukUye } from '../../../lib/kocluk';

const StudyPlanManager = lazyNamed<React.ComponentProps<typeof import('../StudyPlanManager').StudyPlanManager>>(() => import('../StudyPlanManager'), 'StudyPlanManager');

export const KocPlanGorunumu: React.FC<{ grupAd: string; uyeler: KoclukUye[]; onGeri: () => void }> = ({ grupAd, uyeler, onGeri }) => {
  const ogrenciler = useMemo(() => uyeler.map(uyeOgrencisi), [uyeler]);
  const siniflar = useMemo(() => uyeSiniflari(uyeler), [uyeler]);
  return (
    <div className="space-y-4">
      <PageHeader
        icon={CalendarDays}
        tone="brand"
        ust={
          <button type="button" onClick={onGeri} className="ui-link ui-link-muted inline-flex items-center gap-1" id="kocluk-plan-geri">
            <ArrowLeft className="w-3 h-3" aria-hidden /> {grupAd}
          </button>
        }
        title="Haftalık plan"
        description="Grup öğrencilerine plan yazın; gönderilen plan öğrencinin Haftalık plan sayfasına düşer."
      />
      <StudyPlanManager students={ogrenciler} classes={siniflar} />
    </div>
  );
};
export default KocPlanGorunumu;
