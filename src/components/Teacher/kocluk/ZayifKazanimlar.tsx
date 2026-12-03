// Aşama 491: Koçluk grubu › grupta en zayıf kazanımlar (seçili düzeyin son 3 denemesi; doğru yüzdesi, boş da başarısız sayılır).
// Hesap Deneme Analizi ile aynı kuraldır (iptal soru doğru, anahtarsız soru sayılmaz); en az 6 yanıtlanmış soru ister.
import React from 'react';
import { BookOpenCheck } from 'lucide-react';
import { Panel } from '../../ui/kit';
import { zayifOran, type KoclukZayif } from '../../../lib/kocluk';

export const ZayifKazanimlar: React.FC<{ liste: KoclukZayif[]; uye: number }> = ({ liste, uye }) => (
  <Panel title="Grupta en zayıf kazanımlar" icon={BookOpenCheck} actions={<span className="text-xs text-muted">son 3 deneme · % doğru</span>}>
    {liste.length === 0 ? (
      <p className="py-6 text-center text-xs text-muted">Kazanım analizi için yeterli veri yok (denemelerde kazanım eşlemesi ve en az 6 yanıt gerekir).</p>
    ) : (
      <ul className="divide-y divide-line -my-1">
        {liste.map((z, i) => {
          const oran = zayifOran(z);
          const ad = z.ad || z.kod || '';
          return (
            <li key={`${z.ders}-${z.kod || z.ad}-${i}`} className="grid grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[5rem_minmax(0,1fr)_9rem_3rem] items-center gap-x-3 gap-y-1 py-2.5 text-xs">
              <span className="min-w-0">
                <span className="block font-semibold text-fg truncate">{z.ders}</span>
                {z.kod && <span className="block text-muted truncate">{z.kod}</span>}
              </span>
              <span className="min-w-0 text-fg-2 line-clamp-2" title={ad}>
                {ad}
              </span>
              <span className="col-span-2 sm:col-span-1 flex items-center gap-2 min-w-0" role="img" aria-label={`Yüzde ${oran} doğru; ${uye} öğrencinin ${z.ogrenci} tanesi bu sorulara girdi`}>
                <span className="block h-1.5 flex-1 rounded-full bg-surface-3 overflow-hidden" aria-hidden>
                  <span className="block h-full w-full origin-left rounded-full bg-danger" style={{ transform: `scaleX(${(oran / 100).toFixed(3)})` }} />
                </span>
                <span className="sm:hidden font-semibold tabular-nums text-fg">%{oran}</span>
              </span>
              <span className="hidden sm:block text-right font-semibold tabular-nums text-fg">%{oran}</span>
            </li>
          );
        })}
      </ul>
    )}
  </Panel>
);
export default ZayifKazanimlar;
