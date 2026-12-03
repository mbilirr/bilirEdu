// Aşama 490: Koçluk grupları › gruba öğrenci ekle. Arama sunucuda (yalnız yetkili olduğum öğrenciler, en çok 60 sonuç);
// düzey süzgeci; çoklu seçim. Başka grupta olan öğrenci engellenmez ("Başka grupta", grubun adı gösterilmez).
import React, { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { Search, UserPlus } from 'lucide-react';
import { Modal, Segmented, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { koclukOgrenciAra, koclukUyeEkle } from '../../../services/koclukService';
import { GRUP_EN_COK_UYE, type KoclukAday } from '../../../lib/kocluk';
import { classBtnCls, classCtrlCls } from '../ogrenciler/ortak';

const DUZEYLER = ['all', '5', '6', '7', '8'] as const;
type DuzeySuzgeci = (typeof DUZEYLER)[number];

export const UyeEklePenceresi: React.FC<{ acik: boolean; grupId: string; uyeSayisi: number; onKapat: () => void; onEklendi: () => void }> = ({ acik, grupId, uyeSayisi, onKapat, onEklendi }) => {
  const [q, setQ] = useState('');
  const bekleyenQ = useDeferredValue(q);
  const [duzey, setDuzey] = useState<DuzeySuzgeci>('all');
  const [liste, setListe] = useState<KoclukAday[]>([]);
  const [toplam, setToplam] = useState(0);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [secili, setSecili] = useState<Set<string>>(new Set());
  const [ekleniyor, setEkleniyor] = useState(false);
  const istek = useRef(0);

  useEffect(() => {
    if (!acik) return;
    setQ('');
    setDuzey('all');
    setSecili(new Set());
    setHata(null);
  }, [acik, grupId]);

  const ara = useCallback(async () => {
    const no = ++istek.current;
    setYukleniyor(true);
    setHata(null);
    try {
      const s = await koclukOgrenciAra(grupId, bekleyenQ.trim(), duzey === 'all' ? null : Number(duzey));
      if (no !== istek.current) return;
      setListe(s.liste);
      setToplam(s.toplam);
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Öğrenciler okunamadı.');
    } finally {
      if (no === istek.current) setYukleniyor(false);
    }
  }, [grupId, bekleyenQ, duzey]);
  useEffect(() => {
    if (!acik) return;
    const t = window.setTimeout(() => void ara(), bekleyenQ ? 250 : 0); // yazarken kısa bekleme
    return () => window.clearTimeout(t);
  }, [acik, ara, bekleyenQ]);

  const sec = (id: string) =>
    setSecili((o) => {
      const y = new Set(o);
      if (y.has(id)) y.delete(id);
      else y.add(id);
      return y;
    });
  const kalan = Math.max(0, GRUP_EN_COK_UYE - uyeSayisi);
  const sinirda = secili.size >= kalan;

  const ekle = async () => {
    if (!secili.size) return;
    setEkleniyor(true);
    try {
      const sonuc = await koclukUyeEkle(grupId, Array.from(secili));
      basariBildir(`${sonuc.eklenen} öğrenci eklendi`, sonuc.zaten ? `${sonuc.zaten} öğrenci zaten grupta` : undefined);
      onEklendi();
    } catch (e: any) {
      hataBildir('Öğrenciler eklenemedi', e?.message);
    } finally {
      setEkleniyor(false);
    }
  };

  return (
    <Modal
      open={acik}
      onClose={() => !ekleniyor && onKapat()}
      size="md"
      icon={UserPlus}
      tone="brand"
      title="Gruba öğrenci ekle"
      description="Farklı sınıflardan öğrenci seçebilirsiniz."
      closeOnBackdrop={false}
      footer={
        <>
          <span className="mr-auto text-xs text-muted tabular-nums">{secili.size ? `${secili.size} seçili` : `Gruba ${kalan} kişi daha eklenebilir`}</span>
          <button type="button" onClick={onKapat} disabled={ekleniyor} className={classBtnCls('ui-btn-secondary')}>
            Vazgeç
          </button>
          <button type="button" id="kocluk-uye-ekle-onay" onClick={() => void ekle()} disabled={!secili.size || ekleniyor} className={classBtnCls('ui-btn-primary')}>
            {ekleniyor ? 'Ekleniyor' : 'Ekle'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
          <input id="kocluk-uye-ara" className={cx(classCtrlCls, 'pl-8')} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad, okul no ya da sınıf ara" aria-label="Öğrenci ara" autoComplete="off" name="ogrenci-ara" />
        </div>
        <Segmented<DuzeySuzgeci>
          size="sm"
          value={duzey}
          onChange={setDuzey}
          items={DUZEYLER.map((d) => ({ value: d, label: d === 'all' ? 'Tümü' : `${d}. sınıf`, id: `kocluk-duzey-${d}` }))}
        />
        {hata ? (
          <YuklemeHatasi mesaj={hata} onTekrar={ara} />
        ) : yukleniyor && !liste.length ? (
          <Yukleniyor satir={5} />
        ) : !liste.length ? (
          <p className="py-8 text-center text-xs text-muted">Aramaya uyan öğrenci yok.</p>
        ) : (
          <>
            <ul className={cx('divide-y divide-line rounded-xl border border-line overflow-hidden max-h-[48vh] overflow-y-auto transition-opacity', yukleniyor && 'opacity-60')} aria-busy={yukleniyor}>
              {liste.map((o) => {
                const isaretli = secili.has(o.id);
                const kilit = o.grupta || (!isaretli && sinirda);
                return (
                  <li key={o.id}>
                    <label className={cx('flex items-center gap-3 px-3 py-2 text-xs transition-colors', kilit ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer hover:bg-surface-2')}>
                      <input type="checkbox" className="w-4 h-4 rounded border-line-strong text-brand-fg focus:ring-brand cursor-pointer shrink-0" checked={o.grupta || isaretli} disabled={kilit} onChange={() => sec(o.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-fg truncate">{o.ad}</span>
                        <span className="block text-muted truncate">
                          {[o.sinif, o.no ? `No ${o.no}` : ''].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {o.grupta ? <span className="ui-chip ui-chip-neutral shrink-0">Bu grupta</span> : o.baska ? <span className="ui-chip ui-chip-warning shrink-0">Başka grupta</span> : null}
                    </label>
                  </li>
                );
              })}
            </ul>
            {toplam > liste.length && <p className="text-xs text-muted text-center">İlk {liste.length} öğrenci gösteriliyor ({toplam} sonuç); aramayı daraltın.</p>}
          </>
        )}
      </div>
    </Modal>
  );
};
export default UyeEklePenceresi;
