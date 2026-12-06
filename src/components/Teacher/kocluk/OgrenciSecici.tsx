// Aşama 534: Koçluk sayfası › üstte "Öğrenciler" açılır seçimi. Açık gruplardaki bütün öğrenciler aranır;
// seçilen öğrencinin dosyası TAM SAYFA açılır. Liste her açılışta veritabanından okunur (koç kendi gruplarını,
// bütün grupları okuyan kişi hepsini görür; yetki kocluk_uye_listesi'nde).
// Bilgisayarda düğmenin altında, telefonda alttan açılır; Esc / dışarı tıklama kapatır; ↑ ↓ Enter ile seçilir.
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Users } from 'lucide-react';
import { Modal, cx, useOverlayLayer } from '../../ui/kit';
import { useMediaQuery } from '../../../lib/listPaging';
import { koclukUyeListesi } from '../../../services/koclukService';
import { secimListesi, secimSuz, type KoclukGrup, type KoclukSecimOgrenci } from '../../../lib/kocluk';

const EN_COK = 200; // ekrana çizilen satır (arama daraltır)

const basHarf = (ad: string) =>
  ad
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toLocaleUpperCase('tr'))
    .join('');

export const OgrenciSecici: React.FC<{ gruplar: KoclukGrup[]; onSec: (o: KoclukSecimOgrenci) => void }> = ({ gruplar, onSec }) => {
  const [acik, setAcik] = useState(false);
  const [liste, setListe] = useState<KoclukSecimOgrenci[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [aktif, setAktif] = useState(0);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const kutuRef = useRef<HTMLDivElement | null>(null);
  const listeRef = useRef<HTMLUListElement | null>(null);
  const araRef = useRef<HTMLInputElement | null>(null);
  const istek = useRef(0);
  const telefon = useMediaQuery('(max-width: 639px)');
  const kimlik = useId();

  const kapat = useCallback((odak = true) => {
    setAcik(false);
    if (odak) btnRef.current?.focus();
  }, []);
  useOverlayLayer(acik && !telefon, () => kapat(true), { lockScroll: false }); // telefonda Modal kendi katmanını kurar

  const oku = useCallback(async () => {
    const no = ++istek.current;
    setHata(null);
    try {
      const uyeler = await Promise.all(gruplar.map((g) => koclukUyeListesi(g.id).then((u) => ({ id: g.id, ad: g.ad, uyeler: u }))));
      if (no === istek.current) setListe(secimListesi(uyeler));
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Öğrenciler okunamadı.');
    }
  }, [gruplar]);

  useEffect(() => {
    if (!acik) return;
    setQ('');
    setAktif(0);
    void oku(); // her açılışta güncel liste (önceki liste beklerken görünür)
    if (telefon) return;
    const t = window.setTimeout(() => araRef.current?.focus({ preventScroll: true }), 0);
    return () => window.clearTimeout(t);
  }, [acik, oku]); // eslint-disable-line react-hooks/exhaustive-deps

  const yerlestir = useCallback(() => {
    const b = btnRef.current?.getBoundingClientRect();
    if (b) setPos({ top: b.bottom + 6, right: Math.max(8, window.innerWidth - b.right) });
  }, []);
  useLayoutEffect(() => {
    if (acik && !telefon) yerlestir();
  }, [acik, telefon, yerlestir]);
  useEffect(() => {
    if (!acik) return;
    const disari = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (kutuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      kapat(false);
    };
    const boyut = () => kapat(false);
    document.addEventListener('mousedown', disari);
    document.addEventListener('touchstart', disari, { passive: true });
    window.addEventListener('resize', boyut);
    return () => {
      document.removeEventListener('mousedown', disari);
      document.removeEventListener('touchstart', disari);
      window.removeEventListener('resize', boyut);
    };
  }, [acik, kapat]);

  const suzulen = useMemo(() => (liste ? secimSuz(liste, q) : []), [liste, q]);
  const gorunen = suzulen.slice(0, EN_COK);
  useEffect(() => setAktif(0), [q]);
  useEffect(() => {
    listeRef.current?.querySelector<HTMLElement>(`[data-i="${aktif}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [aktif]);

  const sec = (o: KoclukSecimOgrenci) => {
    kapat(false);
    onSec(o);
  };
  const tus = (e: React.KeyboardEvent) => {
    if (!gorunen.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAktif((i) => Math.min(gorunen.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setAktif((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = gorunen[aktif];
      if (o) sec(o);
    }
  };

  const icerik = (
    <>
      <div className="p-2 border-b border-line">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
          <input
            ref={araRef}
            className="ui-input pl-8"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={tus}
            placeholder="Öğrenci, sınıf, no ya da grup ara"
            aria-label="Öğrenci ara"
            role="combobox"
            aria-expanded
            aria-controls={`${kimlik}-liste`}
            aria-activedescendant={gorunen[aktif] ? `${kimlik}-${aktif}` : undefined}
            autoComplete="off"
            name="kocluk-ogrenci-ara"
          />
        </div>
        {liste && (
          <p className="mt-1.5 px-1 text-xs text-muted tabular-nums">
            {q ? `${suzulen.length} / ${liste.length} öğrenci` : `${liste.length} öğrenci · ${gruplar.length} grup`}
          </p>
        )}
      </div>
      {hata && !liste ? (
        <p className="px-3 py-6 text-center text-xs text-danger-fg">
          {hata}{' '}
          <button type="button" className="ui-link" onClick={() => void oku()}>
            Tekrar dene
          </button>
        </p>
      ) : !liste ? (
        <p className="px-3 py-6 text-center text-xs text-muted">Öğrenciler okunuyor…</p>
      ) : gorunen.length === 0 ? (
        <p className="px-3 py-6 text-center text-xs text-muted">{liste.length ? 'Aramaya uyan öğrenci yok.' : 'Açık gruplarda öğrenci yok.'}</p>
      ) : (
        <ul ref={listeRef} id={`${kimlik}-liste`} role="listbox" aria-label="Koçluk öğrencileri" className="p-1.5 overflow-y-auto overscroll-contain max-h-[min(22rem,60vh)]">
          {gorunen.map((o, i) => (
            <li key={o.id} role="option" id={`${kimlik}-${i}`} aria-selected={i === aktif} data-i={i}>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => sec(o)}
                onPointerMove={() => setAktif(i)}
                className={cx('w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left cursor-pointer transition-colors', i === aktif ? 'bg-brand-soft' : 'hover:bg-surface-2')}
              >
                <span className="grid place-items-center w-8 h-8 shrink-0 rounded-full bg-brand/15 text-brand-fg text-2xs font-bold" aria-hidden>
                  {basHarf(o.ad)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-fg truncate">{o.ad}</span>
                  <span className="block text-2xs text-muted truncate">{[o.sinif, o.no ? `No ${o.no}` : ''].filter(Boolean).join(' · ') || '—'}</span>
                </span>
                {gruplar.length > 1 && (
                  <span className="ui-chip ui-chip-neutral max-w-[7.5rem] shrink-0" title={o.gruplar.map((g) => g.ad).join(', ')}>
                    <span className="truncate">{o.gruplar[0].ad}</span>
                    {o.gruplar.length > 1 && <span className="tabular-nums">+{o.gruplar.length - 1}</span>}
                  </span>
                )}
              </button>
            </li>
          ))}
          {suzulen.length > EN_COK && <li className="px-2 py-2 text-2xs text-muted">İlk {EN_COK} öğrenci gösteriliyor; aramayı daraltın.</li>}
        </ul>
      )}
    </>
  );

  if (!gruplar.length) return null;
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        id="kocluk-ogrenci-sec"
        aria-haspopup="listbox"
        aria-expanded={acik}
        onClick={() => setAcik((v) => !v)}
        className={cx('ui-btn ui-btn-sm ui-btn-secondary w-32', acik && 'bg-surface-2 border-line-strong')}
        title="Öğrenci seçin; dosyası tam sayfa açılır"
      >
        <Users className="w-3.5 h-3.5" aria-hidden /> Öğrenciler <ChevronDown className={cx('w-3.5 h-3.5 transition-transform', acik && 'rotate-180')} aria-hidden />
      </button>
      {telefon && (
        <Modal open={acik} onClose={() => kapat(true)} size="sm" icon={Users} tone="brand" title="Öğrenci seç" govdeClass="p-0">
          <div ref={kutuRef} className="flex flex-col">{icerik}</div>
        </Modal>
      )}
      {acik &&
        !telefon &&
        createPortal(
          (
            <div
              ref={kutuRef}
              role="dialog"
              aria-label="Öğrenci seç"
              style={pos ? { top: pos.top, right: pos.right } : { visibility: 'hidden' }}
              className="ui-menu-in origin-top-right fixed z-(--z-acilir) w-[24rem] max-w-[calc(100vw-1rem)] rounded-xl border border-line bg-surface shadow-[0_10px_30px_rgba(15,23,42,0.14),0_2px_6px_rgba(15,23,42,0.06)] flex flex-col"
            >
              {icerik}
            </div>
          ),
          document.body,
        )}
    </>
  );
};
export default OgrenciSecici;
