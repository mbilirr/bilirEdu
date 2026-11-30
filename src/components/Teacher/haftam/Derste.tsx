// ============================================================================
// Aşama 430: Haftam › DERSTE (tam ekran, tek adım). Büyük yazı, bölüm süresi; süre aşılınca planın "Zaman" önerisi.
// "Tahtaya göster": öğretmen notları gizlenir, yalnız tahtaya yazılacak / sorulacak olan kara tahta üstünde dev puntoda
// (akıllı tahtaya yansıtılır). Klavye: ← → ya da boşluk ilerler, T tahtaya geçer. Hiçbir şey kaydedilmez.
// Aşama 432: "Göz kulak" listesi (denemede kritik / takviye, geçen derslerde zorlanan); zorlanana dokunulur, ders sonu
// notunda o öğrenciler seçili gelir.
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock, Presentation, Target } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import type { Ders } from '../../../lib/dersPlani/okuyucu';
import { adimDizisi, adimMetni, dersSuresi, digerOneriler } from '../../../lib/dersPlani/rehber';
import { BTN, EVRE_TON, Kutu, Not } from './parcalar';

const mmss = (s: number) => `${Math.floor(Math.abs(s) / 60)}:${String(Math.abs(s) % 60).padStart(2, '0')}`;

/** onBitti (Aşama 431): "Dersi bitir" ders sonu notunu açar (432: derste dokunulan öğrencilerle); verilmezse pencere kapanır */
export const Derste: React.FC<{
  ders: Ders;
  sube: string;
  gozKulak?: Array<{ id: string; ad: string; neden: string }>;
  onClose: () => void;
  onBitti?: (dokunulan: string[]) => void;
}> = ({ ders, sube, gozKulak = [], onClose, onBitti }) => {
  const [dokunus, setDokunus] = useState<Record<string, number>>({});
  const dizi = useMemo(() => adimDizisi(ders), [ders]);
  const [k, setK] = useState(0);
  const [tahta, setTahta] = useState(false);
  const basla = useRef(Date.now());
  const [, tik] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tik((x) => x + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    const f = (ev: KeyboardEvent) => {
      const hedef = ev.target as HTMLElement | null;
      if (hedef && /^(INPUT|TEXTAREA|SELECT)$/.test(hedef.tagName)) return;
      if (ev.key === 'ArrowRight' || ev.key === ' ') {
        ev.preventDefault();
        setK((x) => Math.min(x + 1, dizi.length - 1));
      }
      if (ev.key === 'ArrowLeft') setK((x) => Math.max(x - 1, 0));
      if (ev.key.toLowerCase() === 't') setTahta((x) => !x);
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [dizi.length]);

  if (!dizi.length) {
    return (
      <Modal open onClose={onClose} size="sm" icon={Presentation} title={`Ders ${ders.no}`} id="haftam-derste">
        <p className="text-sm text-muted">Bu derste adım adım akış bulunamadı. Planın ders akışını sayfadan okuyabilirsiniz.</p>
      </Modal>
    );
  }
  const cur = dizi[k];
  const a = cur.adim;
  const gecen = Math.floor((Date.now() - basla.current) / 1000);
  const sure = dersSuresi(ders) * 60;
  const kalan = (cur.evre.bit ?? dersSuresi(ders)) * 60 - gecen;
  const zaman = digerOneriler(ders).find((o) => /zaman/i.test(o.tur));
  const tahtaMetni = [...a.tahta, ...a.sor.map((s) => `“${s}”`), ...(a.sor.length ? [] : a.alinti.map((s) => `“${s}”`))];
  const son = k === dizi.length - 1;
  return (
    <Modal
      open
      onClose={onClose}
      size="full"
      icon={Presentation}
      title={`${sube} · Ders ${ders.no}`}
      description={ders.ad}
      id="haftam-derste"
      baslikSag={
        <span className="text-xs tabular-nums text-muted">
          Ders {mmss(gecen)} / {mmss(sure)}
        </span>
      }
      footer={
        <div className="flex items-center gap-2 w-full">
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={() => setK((x) => Math.max(0, x - 1))} disabled={k === 0}>
            <ChevronLeft className="w-3.5 h-3.5" />
            Önceki
          </button>
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-32')} aria-pressed={tahta} onClick={() => setTahta((x) => !x)}>
            <Presentation className="w-3.5 h-3.5" />
            {tahta ? 'Notlara dön' : 'Tahtaya göster'}
          </button>
          <span className="ml-auto text-xs text-muted tabular-nums hidden sm:inline">
            {k + 1} / {dizi.length} · ← → ilerle · T tahta
          </span>
          {son ? (
            <button type="button" className={cx(BTN, 'ui-btn-primary w-32 max-sm:ml-auto')} onClick={() => (onBitti ? onBitti(Object.keys(dokunus)) : onClose())}>
              <Check className="w-3.5 h-3.5" />
              Dersi bitir
            </button>
          ) : (
            <button type="button" className={cx(BTN, 'ui-btn-primary w-32 max-sm:ml-auto')} onClick={() => setK((x) => x + 1)}>
              Yaptım, sonraki
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      }
    >
      <div className="flex gap-1 mb-4" aria-hidden="true">
        {dizi.map((d, n) => (
          <span key={n} className={cx('h-1 flex-1 rounded-full transition-opacity duration-300', EVRE_TON[ders.evreler.indexOf(d.evre) % 3], n <= k ? 'opacity-100' : 'opacity-20')} />
        ))}
      </div>
      {tahta ? (
        <div className="hf-tahta min-h-[55vh] rounded-2xl grid place-items-center text-center px-4 py-8">
          <div className="space-y-6 max-w-4xl">
            <div className="hf-ad text-xs font-bold uppercase tracking-[0.2em]">{cur.evre.baslik || cur.evre.ad}</div>
            {tahtaMetni.length ? (
              tahtaMetni.map((t) => (
                <p key={t} className={cx('text-3xl sm:text-5xl font-semibold tracking-tight leading-tight', t.startsWith('“') && 'hf-tahta-soru')}>
                  {t}
                </p>
              ))
            ) : (
              <p className="text-2xl sm:text-4xl font-semibold">{ders.ad}</p>
            )}
          </div>
        </div>
      ) : (
        <div className={cx('grid gap-5', gozKulak.length > 0 && 'lg:grid-cols-[1fr_18rem]')}>
        <div className="space-y-4 max-w-4xl min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="ui-chip ui-chip-brand">
              {cur.evre.ad} · {cur.i + 1}/{cur.n}
            </span>
            {cur.evre.baslik && <span className="text-sm font-semibold text-fg">{cur.evre.baslik}</span>}
            <span className={cx('ml-auto inline-flex items-center gap-1 text-xs font-semibold tabular-nums', kalan < 0 ? 'text-danger-fg' : kalan < 120 ? 'text-warning-fg' : 'text-muted')}>
              <Clock className="w-3.5 h-3.5" />
              {kalan < 0 ? `bu bölüm ${mmss(kalan)} aştı` : `bu bölüme ${mmss(kalan)} kaldı`}
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-medium text-fg leading-snug">{adimMetni(a)}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {a.sor.map((s) => (
              <Kutu key={s} tur="sor" buyuk>
                “{s}”
              </Kutu>
            ))}
            {a.tahta.length > 0 && (
              <Kutu tur="tahta" buyuk>
                {a.tahta.join(' · ')}
              </Kutu>
            )}
            {a.sor.length === 0 &&
              a.alinti.map((s) => (
                <Kutu key={s} tur="soyle" buyuk>
                  “{s}”
                </Kutu>
              ))}
            {a.sayfa.length > 0 && <Kutu tur="sayfa">Ders kitabı s. {a.sayfa.join(', ')}</Kutu>}
          </div>
          {kalan < 0 && zaman && (
            <Not ton="warning" Icon={Clock} ad="Süre aşıldı · plandaki öneri">
              {zaman.metin}
            </Not>
          )}
          {cur.i === cur.n - 1 && cur.evre.ogrenci && (
            <Not ton="info" Icon={Target} ad="Geçmeden kontrol edin: öğrenci şunu yapabiliyor mu?">
              {cur.evre.ogrenci}
            </Not>
          )}
        </div>
        {gozKulak.length > 0 && (
          <aside className="space-y-2">
            <div className="ui-eyebrow">Göz kulak · {sube}</div>
            <ul className="space-y-1.5">
              {gozKulak.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    className="ui-secim w-full justify-between h-auto py-1.5 text-left"
                    aria-pressed={!!dokunus[g.id]}
                    onClick={() => setDokunus((d) => ({ ...d, [g.id]: (d[g.id] || 0) + 1 }))}
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-fg truncate">{g.ad}</span>
                      <span className="block text-2xs text-muted truncate">{g.neden}</span>
                    </span>
                    {dokunus[g.id] ? <span className="ui-chip ui-chip-warning">zorlandı ×{dokunus[g.id]}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-2xs text-muted">Zorlanana dokunun; ders sonu notunda seçili gelir.</p>
          </aside>
        )}
        </div>
      )}
    </Modal>
  );
};

export default Derste;
