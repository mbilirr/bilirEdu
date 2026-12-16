// Ödevler › sayfa başlığı ve sekme seçimi (Aşama 361: ayrı parça)
import { BookOpen, Plus } from 'lucide-react';
import { PageHeader } from '../../ui/kit';
import { useOdevBaglam } from './useOdevYonetimi';
import { altSayfaAdi } from '../../Layout/altSayfalar'; // Aşama 571: alt sayfa adları tek kaynak

// Aşama 448: sekme düğmeleri kaldırıldı (alt sayfalar sol menüde); başlık bulunulan alt sayfanın adı (571: menüdeki adla aynı)

export function OdevlerUst() {
  const { activeTab, canGive, openHomeworkForm } = useOdevBaglam();
  return (
    <>
      {/* Sayfa başlığı */}
      <PageHeader
        icon={BookOpen}
        tone="success"
        ust="Ödevler"
        title={altSayfaAdi('homework', activeTab) || 'Ödevler'}
        // Aşama 718 (B1-09, B2-08): sayı tek yerde (süzgeç çubuğunda "Toplam süzülen / tümü"); yönerge alt yazısı kaldırıldı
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
