// ============================================================================
// Aşama 512: Koçluk grup sayfası › "Deneme sonrası" kartı (yalnız grubun koçu, açık grupta).
// Seçili düzeyin son denemesi son 14 gün içindeyse: önceki girdiği denemesine göre 3+ net DÜŞEN, denemeye GİRMEYEN
// ve 3+ net YÜKSELEN öğrenciler. Her kutunun düğmesi not penceresini (506) o öğrenciler seçili ve uygun hazır metinle açar;
// koç metni düzeltir, gönderir. Hiçbir şey kendiliğinden gitmez. Sayılar sayfanın var olan özetinden hesaplanır (SQL yok).
// ============================================================================
import React from 'react';
import { ArrowDown, ArrowUp, ClipboardCheck, Send, UserX } from 'lucide-react';
import { Panel, cx } from '../../ui/kit';
import { adlarYazisi, kisaTarih, NET_DEGISIM_ESIGI, type DenemeSonrasi, type DenemeSonrasiTuru, type KoclukOgrenci } from '../../../lib/kocluk';

const KUTULAR: Array<{ tur: DenemeSonrasiTuru; e: string; dugme: string; ton: string; Ikon: typeof ArrowDown }> = [
  { tur: 'dusen', e: `${NET_DEGISIM_ESIGI}+ net düştü`, dugme: 'Görüşmeye çağır', ton: 'text-danger-fg', Ikon: ArrowDown },
  { tur: 'girmeyen', e: 'Denemeye girmedi', dugme: 'Hatırlat', ton: 'text-warning-fg', Ikon: UserX },
  { tur: 'yukselen', e: `${NET_DEGISIM_ESIGI}+ net yükseldi`, dugme: 'Tebrik et', ton: 'text-success-fg', Ikon: ArrowUp },
];

export const DenemeSonrasiKarti: React.FC<{ veri: DenemeSonrasi; onYaz: (tur: DenemeSonrasiTuru, ogrenciler: KoclukOgrenci[]) => void }> = ({ veri, onYaz }) => (
  <Panel
    id="kocluk-deneme-sonrasi"
    title={`${veri.sinav.ad} sonrası`}
    icon={ClipboardCheck}
    actions={<span className="text-xs text-muted tabular-nums">{veri.sinav.tarih ? kisaTarih(veri.sinav.tarih) : ''}</span>}
  >
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
      {KUTULAR.map(({ tur, e, dugme, ton, Ikon }) => {
        const l = veri[tur];
        return (
          <div key={tur} className="flex flex-col min-w-0 rounded-xl border border-line bg-surface-2/40 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-fg-2 min-w-0">
              <Ikon className={cx('w-3.5 h-3.5 shrink-0', l.length ? ton : 'text-muted')} aria-hidden />
              <span className="truncate">{e}</span>
            </div>
            <div className={cx('mt-1 text-2xl font-bold tabular-nums tracking-tight', l.length ? ton : 'text-muted')}>
              {l.length}
              <span className="text-xs font-normal text-muted"> öğrenci</span>
            </div>
            <p className="text-xs text-muted truncate min-h-[1rem]" title={l.map((o) => o.ad).join(', ')}>
              {adlarYazisi(l) || 'Yok'}
            </p>
            <button
              type="button"
              id={`kocluk-ds-${tur}`}
              className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-full mt-3"
              disabled={!l.length}
              onClick={() => onYaz(tur, l)}
            >
              <Send className="w-3.5 h-3.5" aria-hidden /> {dugme}
            </button>
          </div>
        );
      })}
    </div>
    <p className="mt-3 text-xs text-muted">
      Öğrencinin bir önceki girdiği denemesine göre. Düğme not penceresini hazır metinle açar; göndermeden önce düzeltebilirsiniz.
    </p>
  </Panel>
);
export default DenemeSonrasiKarti;
