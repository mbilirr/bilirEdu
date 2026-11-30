// Ödevler › sayfa başlığı ve sekme seçimi (Aşama 361: ayrı parça)
import { BookOpen, Plus } from 'lucide-react';
import { PageHeader } from '../../ui/kit';
import { useOdevBaglam } from './useOdevYonetimi';

// Aşama 448: sekme düğmeleri kaldırıldı (alt sayfalar sol menüde); başlık bulunulan alt sayfanın adı
const AD = { tracker: 'Ödev kontrol', all: 'Tüm ödevler', plan: 'Haftalık plan' } as const;

export function OdevlerUst() {
  const { homeworks, activeTab, canGive, openHomeworkForm } = useOdevBaglam();
  return (
    <>
      {/* Sayfa başlığı */}
      <PageHeader
        icon={BookOpen}
        tone="success"
        ust="Ödevler"
        title={AD[activeTab]}
        sayi={activeTab === 'all' ? homeworks.length : undefined}
        description={canGive ? 'Ödev oluşturun, teslimleri kontrol edin' : 'Öğretmenlerin verdiği ödevleri ve teslimleri inceleyin'}
        actions={
          canGive ? (
            <button
              type="button"
              onClick={() => {
                openHomeworkForm('create');
              }}
              id="btn-create-homework"
              className="ui-btn ui-btn-primary"
            >
              <Plus className="w-4 h-4" />
              <span>Ödev Oluştur</span>
            </button>
          ) : undefined
        }
      />
    </>
  );
}
export default OdevlerUst;
