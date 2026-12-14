// Aşama 499: Koçluk grubu › HAFTALIK PLAN. Var olan haftalık plan ekranı (StudyPlanManager) grup üyeleriyle açılır:
// koç, sınıfı başka olan grup öğrencisine de plan yazar ve gönderir (sql/499: plan_can_work koçu kabul eder).
// Plan öğrencinin kendi "Haftalık plan" sayfasına düşer; başka öğretmenin maddeleri gizlilik kurallarıyla aynen gösterilir.
import React, { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import { KoclukGeri } from './KoclukGeri';
import { PageHeader } from '../../ui/kit';
import { lazyNamed } from '../../../lib/lazyLoad';
import { uyeOgrencisi, uyeSiniflari, type KoclukUye } from '../../../lib/kocluk';
import { dataService } from '../../../services/dataService';

const StudyPlanManager = lazyNamed<React.ComponentProps<typeof import('../StudyPlanManager').StudyPlanManager>>(() => import('../StudyPlanManager'), 'StudyPlanManager');

export const KocPlanGorunumu: React.FC<{ grupAd: string; uyeler: KoclukUye[]; onGeri: () => void }> = ({ grupAd, uyeler, onGeri }) => {
  // Aşama 695: üyenin okul kaydı (giriş hesabı, e-posta, veli) yüklüyse o kullanılır; yoksa grup kaydından kurulur.
  // Önce yalnız grup kaydı kullanılıyordu: "giriş hesabı görünmüyor" uyarısı ve e-posta yok sayımı yanlış çıkıyordu.
  const ogrenciler = useMemo(() => {
    const okul = new Map(dataService.getAllStudents().map((s) => [s.id, s] as const));
    return uyeler.map((u) => {
      const k = okul.get(u.id);
      const g = uyeOgrencisi(u);
      return k ? { ...k, classId: k.classId || g.classId, className: k.className || g.className } : { ...g, hesapBilinmiyor: true };
    });
  }, [uyeler]);
  const siniflar = useMemo(() => {
    const okul = new Map(dataService.getAllClasses().map((c) => [c.id, c] as const));
    return uyeSiniflari(uyeler).map((c) => ({ ...(okul.get(c.id) || c), name: c.name || okul.get(c.id)?.name || 'Sınıf' }));
  }, [uyeler]);
  return (
    <div className="space-y-4">
      <KoclukGeri onClick={onGeri} id="kocluk-plan-geri">{grupAd}</KoclukGeri>
      <PageHeader
        icon={CalendarDays}
        tone="brand"
        title="Haftalık plan"
        description="Grup öğrencilerine plan yazın; gönderilen plan öğrencinin Haftalık plan sayfasına düşer."
      />
      <StudyPlanManager students={ogrenciler} classes={siniflar} kocluk />
    </div>
  );
};
export default KocPlanGorunumu;
