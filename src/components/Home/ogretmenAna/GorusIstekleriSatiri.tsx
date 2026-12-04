// ============================================================================
// Aşama 504: Öğretmen ana sayfası › GÖRÜŞ İSTEKLERİ — koçların bu öğretmenden istediği öğrenci görüşleri.
// Tek küçük istek (kocluk_gorus_bekleyen, sql/504; son 21 gün). Bekleyen yoksa kart çizilmez (sabit boy: en çok 3 satır).
// "Yanıtla": küçük pencere, üç seçenek (İyi gidiyor / Dikkat / Kötü gidiyor) + isteğe bağlı kısa not.
// Yeni istek gelince kişinin canlı kanalındaki 'kocluk' sinyaliyle, sekmeye dönünce yeniden okunur.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { dataService } from '../../../services/dataService';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { koclukGorusBekleyen, koclukGorusYanitla } from '../../../services/koclukService';
import { gunYazisi, kisaAd, GORUS_NOT_EN_COK, YANIT_YAZI, type KoclukGorusIstegi, type KoclukGorusYaniti } from '../../../lib/kocluk';
import { classBtnCls, classLabelCls } from '../../Teacher/ogrenciler/ortak';

const TABLOLAR = ['kocluk'] as const;
const YANITLAR: KoclukGorusYaniti[] = ['iyi', 'dikkat', 'kotu'];

const YanitPenceresi: React.FC<{ istek: KoclukGorusIstegi | null; onKapat: () => void; onBitti: (id: string) => void }> = ({ istek, onKapat, onBitti }) => {
  const [yanit, setYanit] = useState<KoclukGorusYaniti | null>(null);
  const [not, setNot] = useState('');
  const [bekle, setBekle] = useState(false);
  useEffect(() => {
    if (!istek) return;
    setYanit(null);
    setNot('');
    setBekle(false);
  }, [istek]);

  const kaydet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!istek || !yanit || bekle) return;
    setBekle(true);
    try {
      await koclukGorusYanitla(istek.id, yanit, not);
      basariBildir('Görüşünüz koça iletildi');
      onBitti(istek.id);
    } catch (err: any) {
      hataBildir('Yanıt kaydedilemedi', err?.message);
      setBekle(false);
    }
  };

  return (
    <Modal
      open={!!istek}
      onClose={() => !bekle && onKapat()}
      size="sm"
      icon={MessageSquareText}
      tone="brand"
      title="Öğrenci görüşü"
      description={istek ? [istek.ogrenci, istek.sinif, istek.ders, `Koç: ${kisaAd(istek.koc)}`].filter(Boolean).join(' · ') : undefined}
      closeOnBackdrop={false}
      footer={
        <>
          <button type="button" onClick={onKapat} disabled={bekle} className={classBtnCls('ui-btn-secondary')}>
            İptal
          </button>
          <button type="submit" form="kocluk-gorus-yanit" disabled={bekle || !yanit} className={classBtnCls('ui-btn-primary')}>
            {bekle ? 'Kaydediliyor' : 'Gönder'}
          </button>
        </>
      }
    >
      <form id="kocluk-gorus-yanit" onSubmit={kaydet} className="space-y-3">
        <div>
          <p className={classLabelCls} id="kocluk-gorus-yanit-baslik">
            Derste nasıl gidiyor?
          </p>
          <div className="ui-seg w-full" role="group" aria-labelledby="kocluk-gorus-yanit-baslik">
            {YANITLAR.map((y) => (
              <button key={y} type="button" className="ui-seg-btn flex-1" aria-pressed={yanit === y} disabled={bekle} onClick={() => setYanit(y)}>
                {YANIT_YAZI[y]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="kocluk-gorus-not" className={classLabelCls}>
            Kısa not <span className="font-normal text-muted">(isteğe bağlı)</span>
          </label>
          <textarea
            id="kocluk-gorus-not"
            className="ui-input w-full resize-none text-sm"
            rows={3}
            value={not}
            maxLength={GORUS_NOT_EN_COK}
            disabled={bekle}
            onChange={(e) => setNot(e.target.value)}
            placeholder="Örn. Ödevlerini aksatıyor, derste dalgın."
          />
          <p className="mt-1 text-right text-2xs text-muted tabular-nums">
            {not.length}/{GORUS_NOT_EN_COK}
          </p>
        </div>
      </form>
    </Modal>
  );
};

export function GorusIstekleriSatiri() {
  const acik = dataService.canKocluk();
  const surum = useTabloSurumu(TABLOLAR, acik);
  const [liste, setListe] = useState<KoclukGorusIstegi[]>([]);
  const [donus, setDonus] = useState(0);
  const [secili, setSecili] = useState<KoclukGorusIstegi | null>(null);
  useEffect(() => {
    if (!acik) return;
    const don = () => document.visibilityState === 'visible' && setDonus((n) => n + 1);
    document.addEventListener('visibilitychange', don);
    return () => document.removeEventListener('visibilitychange', don);
  }, [acik]);
  useEffect(() => {
    if (!acik) return;
    let iptal = false;
    koclukGorusBekleyen()
      .then((l) => !iptal && setListe(l))
      .catch(() => !iptal && setListe([])); // ana sayfa kartı sessiz: hata olursa kart çizilmez
    return () => {
      iptal = true;
    };
  }, [acik, surum, donus]);

  if (!acik || !liste.length) return null;
  const fazla = liste.length - 3;
  return (
    <section className="od-card" aria-labelledby="og-h-gorus" id="og-gorus">
      <div className="od-card-h">
        <div>
          <h2 id="og-h-gorus">
            Görüş istekleri <span className="og-count">{liste.length}</span>
          </h2>
          <p>Koçlar derslerinizdeki öğrenciler için kısa görüşünüzü bekliyor{fazla > 0 ? ` · ${fazla} istek daha var` : ''}</p>
        </div>
      </div>
      <ul className="og-todo">
        {liste.slice(0, 3).map((g) => (
          <li key={g.id}>
            <span className="bar w" />
            <span className="t">
              <b title={g.ogrenci}>{g.ogrenci}</b>
              <span>{[g.sinif, g.ders, `Koç: ${kisaAd(g.koc)}`].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="age w">{gunYazisi(g.istek_at)}</span>
            <button type="button" className="ak-btn w-28 primary" onClick={() => setSecili(g)}>
              Yanıtla
            </button>
          </li>
        ))}
      </ul>
      <YanitPenceresi
        istek={secili}
        onKapat={() => setSecili(null)}
        onBitti={(id) => {
          setSecili(null);
          setListe((l) => l.filter((x) => x.id !== id));
        }}
      />
    </section>
  );
}
export default GorusIstekleriSatiri;
