// ============================================================================
// Aşama 484: Haftam › Öğrenciyle paylaş. Öğretmen, planın küçük bir özetini (dersin adı, hedefi, kitap sayfası, hazırlık, kilit soru)
// kendi sınıfının öğrencilerine açar. Öğretmen önerisi, not, yanılgı, cevap ve sınıf verisi gitmez. Varsayılan kapalı.
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import type { DersPlani } from '../../../lib/dersPlani/okuyucu';
import { ogrenciOzeti } from '../../../lib/dersPlani/rehber';
import { haftamOgrenciPaylas, haftamPaylasimDurumu } from '../../../services/haftamService';
import { BTN } from './parcalar';

export const OgrenciPaylasim: React.FC<{ planId: string; plan: DersPlani; onClose: () => void }> = ({ planId, plan, onClose }) => {
  const ozet = useMemo(() => ogrenciOzeti(plan), [plan]);
  const [acik, setAcik] = useState<boolean | null>(null);
  const [isliyor, setIsliyor] = useState(false);
  useEffect(() => {
    let iptal = false;
    void haftamPaylasimDurumu(planId).then((d) => !iptal && setAcik(d));
    return () => {
      iptal = true;
    };
  }, [planId]);
  const kaydet = async (yeni: boolean) => {
    setIsliyor(true);
    try {
      await haftamOgrenciPaylas(planId, yeni, ozet);
      setAcik(yeni);
      basariBildir(yeni ? 'Öğrencilerle paylaşıldı' : 'Paylaşım kapatıldı', yeni ? 'Sınıfın öğrencileri bu haftayı ana sayfada görür' : 'Öğrenciler artık görmez');
    } catch (e) {
      hataBildir('Kaydedilemedi', e instanceof Error ? e.message : '');
    } finally {
      setIsliyor(false);
    }
  };
  return (
    <Modal open onClose={onClose} size="sm" icon={acik ? Eye : EyeOff} title="Öğrenciyle paylaş" description="Bu haftanın küçük bir özeti" id="haftam-ogrenci-paylas"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={onClose}>Kapat</button>
          <button type="button" className={cx(BTN, acik ? 'ui-btn-secondary' : 'ui-btn-primary', 'w-32')} disabled={isliyor || acik === null} onClick={() => void kaydet(!acik)}>
            {isliyor ? 'Kaydediliyor…' : acik ? 'Paylaşımı kapat' : 'Paylaş'}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-fg-2 leading-relaxed">
          Öğrenci yalnız şunları görür: dersin adı, hedefi, kitap sayfası, hazırlık cümlesi ve ders işlendikten sonra kilit soru. Notlarınız, öneriler, beklenen cevaplar ve sınıf bilgisi gitmez.
        </p>
        <ul className="space-y-1.5 max-h-56 overflow-y-auto">
          {ozet.dersler.map((d) => (
            <li key={d.no} className="rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs">
              <span className="font-semibold text-fg">Ders {d.no} · {d.ad}</span>
              {d.hedef && <span className="block text-muted truncate" title={d.hedef}>{d.hedef}</span>}
            </li>
          ))}
        </ul>
        <p className="text-2xs text-muted">{acik ? 'Şu an paylaşılıyor.' : 'Şu an paylaşılmıyor. Plan değişirse paylaşım kendiliğinden kapanır.'}</p>
      </div>
    </Modal>
  );
};

export default OgrenciPaylasim;
