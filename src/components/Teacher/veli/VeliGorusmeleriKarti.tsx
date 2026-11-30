// ============================================================================
// Aşama 413: öğrenci 360° karnesinde "Veli görüşmeleri" (aylık arama + toplantı masası).
//  Kişi yalnız görebildiklerini görür (sql/413 veli_not_gorur = 408 tablo kuralı): idare hepsini, rehberlik yalnız
//  kendisine aktarılanı. Bölüm kapalıysa ya da kayıt yoksa kart çizilmez. En çok 6 kayıt (kart büyümez).
// ============================================================================
import React, { useEffect, useState } from 'react';
import { PhoneCall } from 'lucide-react';
import { Panel } from '../../ui/kit';
import { dataService } from '../../../services/dataService';
import { gunYazi, kayitZamani } from '../../../lib/veliArama';
import { veliOgrenciGorusmeleri, type VeliGorusmesi } from '../../../services/veliIletisimService';

const SONUC = (g: VeliGorusmesi) =>
  g.durum === 'gorusuldu' ? `Görüşüldü · ${g.gorusulen}` : g.durum === 'geldi' ? `Toplantıya geldi${g.gorusulen ? ` · ${g.gorusulen}` : ''}` : `Görüşülemedi${g.tekrar_tarihi ? ` · tekrar ${gunYazi(g.tekrar_tarihi)}` : ''}`;

export const VeliGorusmeleriKarti: React.FC<{ studentId: string; bas: string; bit: string }> = ({ studentId, bas, bit }) => {
  const acik = dataService.canUseTab('veli_iletisim');
  const [liste, setListe] = useState<VeliGorusmesi[]>([]);
  useEffect(() => {
    if (!acik) return;
    let iptal = false;
    veliOgrenciGorusmeleri(studentId, bas, bit)
      .then((l) => !iptal && setListe(l))
      .catch(() => !iptal && setListe([]));
    return () => {
      iptal = true;
    };
  }, [acik, studentId, bas, bit]);
  if (!acik || !liste.length) return null;
  return (
    <Panel title="Veli görüşmeleri" icon={PhoneCall} actions={<span className="text-xs text-muted tabular-nums">{liste.length} kayıt</span>} id="ogrenci-360-veli">
      <ul className="divide-y divide-line">
        {liste.slice(0, 6).map((g, i) => (
          <li key={i} className="py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={g.kaynak === 'toplanti' ? 'ui-chip ui-chip-brand' : 'ui-chip ui-chip-neutral'}>{g.kaynak === 'toplanti' ? 'Toplantı' : 'Aylık arama'}</span>
              <span className="text-xs font-semibold text-fg">{SONUC(g)}</span>
              <span className="text-2xs text-muted ml-auto tabular-nums">
                {g.ogretmen} · {kayitZamani(g.zaman)}
              </span>
            </div>
            {g.notu && <p className="text-xs text-fg-2 mt-1.5 whitespace-pre-line break-words">{g.notu}</p>}
            {g.aktarilan.length > 0 && <p className="text-2xs text-muted mt-1">{g.aktarilan.map((h) => (h === 'idare' ? 'İdareye' : 'Rehberliğe')).join(' ve ')} aktarıldı</p>}
          </li>
        ))}
      </ul>
      {liste.length > 6 && <p className="text-2xs text-muted mt-2">{liste.length - 6} kayıt daha Veli İletişimi sayfasında.</p>}
    </Panel>
  );
};

export default VeliGorusmeleriKarti;
