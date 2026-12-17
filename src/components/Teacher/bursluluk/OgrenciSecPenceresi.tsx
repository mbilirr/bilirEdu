// ============================================================================
// Aşama 753: KURUM ÖĞRENCİSİ SEÇ — yalnız sınavın düzeylerindeki etkin öğrenciler (sunucu süzer).
//  Sınıfa göre toplu seçim; eklenmiş olanlar işaretli ve kilitli. Veli iletişimi kopyalanmaz.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { chipCls, inputCls } from '../FormParts';
import { basariBildir } from '../../../lib/bildirim';
import { trFold } from '../../../lib/importNormalize';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import type { BursKurumOgrencisi, BursSinav } from '../../../lib/bursluluk/tipler';
import { bursKurumOgrencileri, bursOgrenciEkle } from '../../../services/burslulukService';

/** Aşama 759: İOKBS takibi aynı pencereyi kendi kaynağıyla kullanır (öğrenci listesi ve ekleme işlevi) */
export interface OgrenciKaynagi {
  oku: (sinav: string) => Promise<BursKurumOgrencisi[]>;
  ekle: (sinav: string, ids: string[]) => Promise<number>;
  duzeyYazi: string;
  bitti: (n: number) => string;
}

export const OgrenciSecPenceresi: React.FC<{ sinav: BursSinav; onClose: () => void; onBitti: () => void; kaynak?: OgrenciKaynagi }> = ({ sinav, onClose, onBitti, kaynak }) => {
  const [liste, setListe] = useState<BursKurumOgrencisi[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [secili, setSecili] = useState<Set<string>>(new Set());
  const [sinif, setSinif] = useState<string | null>(null);
  const [ara, setAra] = useState('');
  const [mesgul, setMesgul] = useState(false);

  const oku = useCallback(
    () =>
      (kaynak ? kaynak.oku(sinav.id) : bursKurumOgrencileri(sinav.id))
        .then((l) => {
          setListe(l);
          setHata(null);
        })
        .catch((e) => setHata(e instanceof Error ? e.message : 'Öğrenciler okunamadı.')),
    [sinav.id, kaynak],
  );
  useEffect(() => {
    void oku();
  }, [oku]);

  const siniflar = useMemo(() => [...new Set((liste || []).map((o) => o.sinif))], [liste]);
  const gorunen = useMemo(() => {
    const q = trFold(ara.trim());
    return (liste || []).filter((o) => (!sinif || o.sinif === sinif) && (!q || trFold(o.ad).includes(q)));
  }, [liste, sinif, ara]);
  const sayfa = usePagedList(gorunen, `${sinif}|${ara}`);
  const eklenebilir = gorunen.filter((o) => !o.ekli);
  const hepsiSecili = eklenebilir.length > 0 && eklenebilir.every((o) => secili.has(o.id));
  const degistir = (id: string) =>
    setSecili((s) => {
      const y = new Set(s);
      if (y.has(id)) y.delete(id);
      else y.add(id);
      return y;
    });

  const ekle = async () => {
    setMesgul(true);
    setHata(null);
    try {
      const n = await (kaynak ? kaynak.ekle(sinav.id, [...secili]) : bursOgrenciEkle(sinav.id, [...secili]));
      basariBildir(kaynak ? kaynak.bitti(n) : `${n} öğrenci aday olarak eklendi`);
      onBitti();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Öğrenciler eklenemedi.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title="Kurum öğrencisi seç"
      description={`${kaynak ? kaynak.duzeyYazi : `${sinav.duzeyler.join(', ')}. sınıflar`} · ${secili.size} seçili`}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void ekle()} disabled={mesgul || !secili.size} aria-busy={mesgul}>
            {mesgul ? 'Ekleniyor…' : 'Ekle'}
          </button>
        </>
      }
    >
      {hata && !liste ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !liste ? (
        <Yukleniyor metin="Öğrenciler yükleniyor…" />
      ) : !liste.length ? (
        <p className="py-6 text-center text-xs text-muted">Bu düzeylerde etkin öğrenci yok.</p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sınıf">
            <button type="button" className={chipCls(!sinif)} aria-pressed={!sinif} onClick={() => setSinif(null)}>
              Tümü
            </button>
            {siniflar.map((s) => (
              <button key={s} type="button" className={chipCls(sinif === s)} aria-pressed={sinif === s} onClick={() => setSinif(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
            <input className={cx(inputCls, 'pl-8')} value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Öğrenci ara" aria-label="Öğrenci ara" />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-fg-2">
            <input
              type="checkbox"
              className="w-4 h-4 accent-[var(--color-brand)]"
              checked={hepsiSecili}
              disabled={!eklenebilir.length}
              onChange={() =>
                setSecili((s) => {
                  const y = new Set(s);
                  eklenebilir.forEach((o) => (hepsiSecili ? y.delete(o.id) : y.add(o.id)));
                  return y;
                })
              }
            />
            Görünenlerin hepsini seç ({eklenebilir.length})
          </label>
          <div className="overflow-hidden rounded-xl border border-line">
          <ul className="divide-y divide-line">
            {sayfa.visible.map((o) => (
              <li key={o.id}>
                <label className={cx('flex items-center gap-2 px-3 py-2 text-xs', o.ekli ? 'text-muted' : 'text-fg cursor-pointer')}>
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-[var(--color-brand)]"
                    checked={o.ekli || secili.has(o.id)}
                    disabled={o.ekli}
                    onChange={() => degistir(o.id)}
                  />
                  <span className="flex-1 min-w-0 truncate">{o.ad}</span>
                  <span className="text-muted">{o.sinif}</span>
                  {o.ekli && <span className="ui-chip ui-chip-neutral">Eklendi</span>}
                </label>
              </li>
            ))}
          </ul>
          <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} />
          </div>
          {hata && (
            <p role="alert" className="text-xs font-semibold text-danger-fg">
              {hata}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
};
