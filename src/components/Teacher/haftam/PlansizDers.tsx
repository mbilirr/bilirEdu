// ============================================================================
// Aşama 495: Haftam › Plansız ders. Şube + kazanım seç → hedef, bankadan en çok 3 soru ve kilit soru ile tahta ekranı (Derste).
// Soru bankası yalnız Oyunlar bölümü açıksa okunur; yoksa sorular kazanımdan kurulur. Hiçbir şey kaydedilmez.
// ============================================================================
import React, { useMemo, useState } from 'react';
import { Presentation } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { lazyNamed } from '../../../lib/lazyLoad';
import { dataService } from '../../../services/dataService';
import { listOyunSorulari } from '../../../services/oyunService';
import { bankSubjectKey } from '../../../lib/deneme/kazanimBank';
import { plansizDers, type PlansizSoru } from '../../../lib/dersPlani/plansiz';
import type { Ders } from '../../../lib/dersPlani/okuyucu';
import type { HaftamBenim } from '../../../services/haftamService';
import { dersKazanimlari, KazanimDurumu, KazanimSecici, useKazanimBankasi } from '../oyunlar/KazanimSecici';
import { SelectBox } from '../FormParts';
import { BTN } from './parcalar';

const Derste = lazyNamed<React.ComponentProps<typeof import('./Derste').Derste>>(() => import('./Derste'), 'Derste');

export const PlansizDers: React.FC<{ benim: HaftamBenim; onClose: () => void }> = ({ benim, onClose }) => {
  const { bank, hata } = useKazanimBankasi();
  const [di, setDi] = useState(0);
  const [sube, setSube] = useState('');
  const [kod, setKod] = useState<string[]>([]);
  const [hazirlaniyor, setHazirlaniyor] = useState(false);
  const [ders, setDers] = useState<{ d: Ders; sube: string } | null>(null);
  const d = benim.dersler[di];
  const subeId = sube || d?.siniflar[0]?.id || '';
  const subeAd = d?.siniflar.find((s) => s.id === subeId)?.ad || `${d?.duzey}. sınıf`;
  const adaylar = useMemo(() => (bank && d ? dersKazanimlari(bank, d.ders, d.duzey) : []), [bank, d]);
  const secilen = adaylar.find((r) => r.code === kod[0]);

  const baslat = async () => {
    if (!secilen || !d) return;
    setHazirlaniyor(true);
    let sorular: PlansizSoru[] = [];
    try {
      if (dataService.canUseTab('oyunlar')) {
        const hepsi = (await listOyunSorulari()).filter((s) => s.tur === 'coktan' && !s.gorselId && (s.sinif === null || s.sinif === d.duzey));
        const ayni = hepsi.filter((s) => s.kazanimKodu === secilen.code);
        const ders = hepsi.filter((s) => s.kazanimKodu !== secilen.code && bankSubjectKey(s.ders) === bankSubjectKey(d.ders) && (s.konu || '') === (secilen.konu || ''));
        sorular = [...ayni, ...ders].slice(0, 3).map((s) => ({ metin: s.metin, cevap: s.dogru != null && s.siklar[s.dogru] ? s.siklar[s.dogru] : s.cevap }));
      }
    } catch {
      sorular = []; // banka okunamazsa sorular kazanımdan kurulur
    }
    setDers({ d: plansizDers({ code: secilen.code, text: secilen.text, konu: secilen.konu }, sorular), sube: subeAd });
    setHazirlaniyor(false);
  };

  if (ders) return <Derste ders={ders.d} sube={ders.sube} onClose={onClose} />;
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      icon={Presentation}
      title="Plansız ders"
      description="Word planı olmadan, kazanımdan kısa bir ders akışı"
      id="haftam-plansiz"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={onClose}>Vazgeç</button>
          <button type="button" className={cx(BTN, 'ui-btn-primary w-32')} disabled={!secilen || hazirlaniyor} onClick={() => void baslat()}>
            {hazirlaniyor ? 'Hazırlanıyor…' : 'Dersi başlat'}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <div className="ui-eyebrow">Ders</div>
            <SelectBox className="ui-field w-full" value={di} aria-label="Ders" onChange={(e) => { setDi(Number(e.target.value)); setSube(''); setKod([]); }}>
              {benim.dersler.map((x, i) => (
                <option key={`${x.anahtar}|${x.duzey}`} value={i}>{x.ders} · {x.duzey}. sınıf</option>
              ))}
            </SelectBox>
          </div>
          <div className="space-y-1">
            <div className="ui-eyebrow">Şube</div>
            <SelectBox className="ui-field w-full" value={subeId} aria-label="Şube" onChange={(e) => setSube(e.target.value)}>
              {(d?.siniflar || []).map((s) => (
                <option key={s.id} value={s.id}>{s.ad}</option>
              ))}
            </SelectBox>
          </div>
        </div>
        <div className="space-y-1">
          <div className="ui-eyebrow">Kazanım</div>
          {bank ? <KazanimSecici satirlar={adaylar} secili={kod} onChange={setKod} enCok={1} /> : <KazanimDurumu hata={hata} />}
        </div>
        <p className="text-2xs text-muted">Sorular okulunuzun soru bankasından gelir (Oyunlar açıksa); yoksa kazanımdan kurulur. Plansız dersin notu kaydedilmez.</p>
      </div>
    </Modal>
  );
};

export default PlansizDers;
