// ============================================================================
// Aşama 740 (B5-01): OYUN SİLME ONAYI
// Oyun silinince bütün öğrenci sonuçları geri dönüşsüz silinir (veritabanında cascade) ve oyun turnuvalardan düşer.
// Eski onay "bütün sonuçları silinir" diyordu ama kaç öğrencinin sonucu gideceğini söylemiyordu. Bu pencere sayıyı
// gösterir; sonucu olan ve hâlâ açık oyunda önce "Kapat" önerilir (bağlantılar çalışmaz, sonuçlar ve raporlar kalır).
// ============================================================================
import React from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { Button } from '../../ui/Button';
import { SILME_UYARI, kapatOnerilir, silmeYazisi, type SilmeEtkisi } from '../../../lib/oyunSilme';

export const OyunSilOnayi: React.FC<{
  ad: string;
  etki: SilmeEtkisi | null;
  acik: boolean;
  mesgul: boolean;
  onKapat: () => void;
  onSil: () => void;
  onClose: () => void;
}> = ({ ad, etki, acik, mesgul, onKapat, onSil, onClose }) => {
  const oner = kapatOnerilir(etki, acik);
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      icon={Trash2}
      tone="danger"
      title="Emin misiniz? Oyun silinecek"
      layerClass="z-(--z-pencere-ust)"
      id="oyun-sil-onayi"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </Button>
          {oner && (
            <Button variant="secondary" onClick={onKapat} disabled={mesgul} id="oyun-sil-kapat">
              Kapat, sonuçlar kalsın
            </Button>
          )}
          <Button variant={oner ? 'danger-soft' : 'danger'} onClick={onSil} disabled={mesgul} isLoading={mesgul} id="oyun-sil-evet">
            Sil
          </Button>
        </>
      }
    >
      {/* Aşama 744: geri alınamaz uyarısı ayrı ve belirgin (30 gün geri alma sonraya bırakıldı) */}
      <p className="mb-3 rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-fg" id="oyun-sil-uyari" role="alert">
        {SILME_UYARI}
      </p>
      <p className="text-xs leading-relaxed text-fg-2" id="oyun-sil-yazi">
        {silmeYazisi(ad, etki)}
      </p>
      {oner && (
        <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-xs text-fg-2">
          Sonuçları korumak için oyunu <b className="font-semibold text-fg">kapatabilirsiniz</b>: bağlantılar çalışmaz, öğrencilerin sonuçları ve kazanım raporu kalır. Gerekirse yeniden açılır.
        </p>
      )}
    </Modal>
  );
};
