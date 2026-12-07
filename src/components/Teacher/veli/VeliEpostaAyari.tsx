// ============================================================================
// Aşama 621b: VELİ İLETİŞİMİ › OKUL GENELİ › E-POSTALAR (yalnız idare; okul başına).
//  Dört otomatik e-posta ayrı ayrı açılıp kapatılır (sql/621b kurumlar.veli_eposta; boş = hepsi açık):
//  tekrar arama günü (öğretmene), ay sonu özeti (idareye), toplantıdan 2 gün önce hatırlatma (öğretmene, e-posta + SMS),
//  masa kapandı (idareye). Sistem sahibinin genel Bildirim izinleri ayarı ayrıca geçerlidir.
//  621b SQL kurulu değilse kart hiç çizilmez (sistemde karşılığı yoksa ekranda yok).
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { Panel, cx } from '../../ui/kit';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { veliEpostaAyar, veliEpostaAyarKaydet, type VeliEpostaAyar, type VeliEpostaTuru } from '../../../services/veliIletisimService';

const SATIRLAR: Array<{ tur: VeliEpostaTuru; ad: string; aciklama: string }> = [
  { tur: 'tekrar', ad: 'Tekrar arama günü', aciklama: 'Sınıf öğretmenine, tekrar arama / takip günü sabahı (bildirim ayrıca gider)' },
  { tur: 'ay_sonu', ad: 'Ay sonu özeti', aciklama: 'İdareye, ayın son günü 18:00: sınıf sınıf aranan / aranmayan sayıları' },
  { tur: 'toplanti_hatirlat', ad: 'Toplantı öncesi hatırlatma', aciklama: 'Sınıf öğretmenine, veli toplantısından 2 gün önce (e-posta + SMS)' },
  { tur: 'masa_bitti', ad: 'Masa kapandı', aciklama: 'İdareye, öğretmen toplantı masasını kapatınca (yalnız sayılar)' },
];

export const VeliEpostaAyari: React.FC = () => {
  const [ayar, setAyar] = useState<VeliEpostaAyar | null | undefined>(undefined);
  const [mesgul, setMesgul] = useState<VeliEpostaTuru | null>(null);
  useEffect(() => {
    let iptal = false;
    veliEpostaAyar().then((a) => !iptal && setAyar(a));
    return () => {
      iptal = true;
    };
  }, []);
  if (!ayar) return null; // yükleniyor ya da 621b kurulu değil

  const degistir = async (tur: VeliEpostaTuru) => {
    const eski = ayar;
    const yeni = !ayar[tur];
    setAyar({ ...ayar, [tur]: yeni }); // hemen görünür; sunucu yanıtı kesinleştirir
    setMesgul(tur);
    try {
      setAyar(await veliEpostaAyarKaydet(tur, yeni));
      basariBildir('Kaydedildi', `${SATIRLAR.find((s) => s.tur === tur)?.ad}: ${yeni ? 'açık' : 'kapalı'}`);
    } catch (e) {
      setAyar(eski);
      hataBildir('Ayar kaydedilemedi', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(null);
    }
  };

  return (
    <Panel title="E-postalar" description="Veli iletişiminin otomatik e-postaları; yalnız bu okul için">
      <ul className="divide-y divide-line">
        {SATIRLAR.map((s) => (
          <li key={s.tur} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <Mail className={cx('w-4 h-4 shrink-0', ayar[s.tur] ? 'text-brand' : 'text-subtle')} aria-hidden />
            <label htmlFor={`veli-eposta-${s.tur}`} className="min-w-0 flex-1 cursor-pointer">
              <span className="block text-sm font-medium text-fg">{s.ad}</span>
              <span className="block text-xs text-muted">{s.aciklama}</span>
            </label>
            <button
              type="button"
              role="switch"
              id={`veli-eposta-${s.tur}`}
              aria-checked={ayar[s.tur]}
              aria-label={s.ad}
              disabled={mesgul !== null}
              onClick={() => void degistir(s.tur)}
              data-serbest="açma-kapama anahtarı (Giriş güvenliği ile aynı biçim)"
              className={cx(
                'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                ayar[s.tur] ? 'bg-brand' : 'bg-surface-3 border border-line-strong'
              )}
            >
              <span
                className={cx('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-300', ayar[s.tur] ? 'translate-x-4' : 'translate-x-0.5')}
                style={{ transitionTimingFunction: 'var(--spring, cubic-bezier(.34,1.56,.64,1))' }}
              />
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
};

export default VeliEpostaAyari;
