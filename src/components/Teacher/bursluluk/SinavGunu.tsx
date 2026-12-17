// ============================================================================
// Aşama 754: SINAV GÜNÜ — yoklama (taslak v1, ekran 6). Aday no yazılır ya da belge karekodu okutulur
//  (karekod okuyucu klavye gibi yazar, Enter ile gönderir); salon salon "Geldi / Gelmedi" işaretlenir.
//  Yoklaması alınan aday otomatik yerleşimde yerinden oynatılmaz (753).
// ============================================================================
import React, { useMemo, useRef, useState } from 'react';
import { Check, ScanLine, Undo2 } from 'lucide-react';
import { EmptyState, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { SelectBox, inputCls } from '../FormParts';
import { bildir, hataBildir } from '../../../lib/bildirim';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import { adaySinifi, type BursSinav } from '../../../lib/bursluluk/tipler';
import { bursYoklama, bursYoklamaNo, type YoklamaSonucu } from '../../../services/burslulukService';
import { BosSinav } from './Adaylar';
import { useSinavVerisi } from './useSinavVerisi';

export const SinavGunu: React.FC<{ sinav: BursSinav | null; yenile: () => Promise<void> | void; onSinavlar: () => void }> = ({ sinav, yenile, onSinavlar }) => {
  const { veri, setVeri, hata, oku } = useSinavVerisi(sinav?.id);
  const [salon, setSalon] = useState<string>('');
  const [metin, setMetin] = useState('');
  const [son, setSon] = useState<YoklamaSonucu | null>(null);
  const [mesgul, setMesgul] = useState<string | null>(null);
  const kutu = useRef<HTMLInputElement>(null);

  const liste = useMemo(
    () =>
      (veri?.adaylar || [])
        .filter((a) => (salon === '' ? true : salon === '-' ? !a.salon_id : a.salon_id === salon))
        .sort((x, y) => Number(!x.salon) - Number(!y.salon) || (x.salon || '').localeCompare(y.salon || '', 'tr') || (x.sira ?? 0) - (y.sira ?? 0) || Number(x.aday_no) - Number(y.aday_no)),
    [veri, salon],
  );
  const sayfa = usePagedList(liste, salon);
  const gelen = liste.filter((a) => a.geldi_at).length;

  const isaretle = (ids: string[], geldi: boolean) =>
    setVeri((v) => (v ? { ...v, adaylar: v.adaylar.map((a) => (ids.includes(a.id) ? { ...a, geldi_at: geldi ? a.geldi_at || new Date().toISOString() : null } : a)) } : v));

  const okut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sinav || !metin.trim()) return;
    setMesgul('okut');
    try {
      const r = await bursYoklamaNo(sinav.id, metin);
      setSon(r);
      isaretle([r.id], true);
      if (r.zaten) bildir({ tur: 'bilgi', baslik: `${r.aday_no} daha önce işaretlenmişti`, ayrinti: r.ad_soyad });
      setMetin('');
      void yenile();
    } catch (err) {
      setSon(null);
      hataBildir('Okunamadı', err instanceof Error ? err.message : undefined);
    } finally {
      setMesgul(null);
      kutu.current?.focus();
    }
  };
  const degistir = async (id: string, geldi: boolean) => {
    setMesgul(id);
    try {
      await bursYoklama([id], geldi);
      isaretle([id], geldi);
      void yenile();
    } catch (err) {
      hataBildir('Yoklama kaydedilemedi', err instanceof Error ? err.message : undefined);
    } finally {
      setMesgul(null);
    }
  };

  if (!sinav) return <BosSinav onSinavlar={onSinavlar} />;
  if (hata && !veri) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!veri) return <Yukleniyor metin="Adaylar yükleniyor…" />;
  const kapali = sinav.durum === 'kapandi';

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[1fr_16rem]">
        <form className="ui-card ui-card-pad space-y-2" onSubmit={(e) => void okut(e)}>
          <label htmlFor="burs-okut" className="text-sm font-semibold text-fg">
            Aday no ya da karekod
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <ScanLine className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-subtle" aria-hidden />
              <input
                id="burs-okut"
                ref={kutu}
                className={cx(inputCls, 'pl-8')}
                value={metin}
                onChange={(e) => setMetin(e.target.value)}
                placeholder="1001 ya da karekodu okutun"
                autoComplete="off"
                inputMode="numeric"
                disabled={kapali}
              />
            </div>
            <button type="submit" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" disabled={kapali || !metin.trim() || mesgul === 'okut'} aria-busy={mesgul === 'okut'}>
              Geldi
            </button>
          </div>
          <p className="text-xs text-muted min-h-4" aria-live="polite">
            {son ? (
              <>
                <strong className="text-fg">{son.aday_no}</strong> · {son.ad_soyad} · {son.salon ? `${son.salon}, sıra ${son.sira}` : 'salonu yok'}
                {son.zaten ? ' · daha önce işaretlenmişti' : ''}
              </>
            ) : kapali ? (
              'Sınav kapandı; yoklama değiştirilemez.'
            ) : (
              'Okuyucu tabanca belgedeki karekodu okuyunca kendiliğinden gönderir.'
            )}
          </p>
        </form>
        <div className="ui-card ui-card-pad flex flex-col justify-center">
          <p className="ui-eyebrow">Gelen</p>
          <p className="text-2xl font-semibold text-fg tabular-nums">
            {gelen} <span className="text-base text-muted">/ {liste.length}</span>
          </p>
          <div className="mt-2 h-1.5 rounded-full bg-surface-2 overflow-hidden" role="presentation">
            <div className="h-full w-full origin-left rounded-full bg-success transition-transform" style={{ transform: `scaleX(${liste.length ? gelen / liste.length : 0})` }} />
          </div>
        </div>
      </div>

      <div className="ui-card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 p-3 border-b border-line">
          <div className="w-full sm:w-64">
            <SelectBox aria-label="Salon" value={salon} onChange={(e) => setSalon(e.target.value)}>
              <option value="">Bütün salonlar</option>
              {veri.salonlar.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.ad}
                </option>
              ))}
              {veri.adaylar.some((a) => !a.salon_id) && <option value="-">Salonu olmayanlar</option>}
            </SelectBox>
          </div>
        </div>
        {!liste.length ? (
          <EmptyState title="Bu seçimde aday yok" />
        ) : (
          <ul className="divide-y divide-line">
            {sayfa.visible.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-4 py-2">
                <span className="w-12 shrink-0 text-xs tabular-nums text-muted">{a.sira ? String(a.sira).padStart(2, '0') : '—'}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-fg truncate">
                    <span className="tabular-nums text-muted mr-1.5">{a.aday_no}</span>
                    {a.ad_soyad}
                  </p>
                  <p className="text-xs text-muted truncate">
                    {adaySinifi(a)}
                    {salon === '' && a.salon ? ` · ${a.salon}` : ''}
                  </p>
                </div>
                {a.geldi_at ? (
                  <button
                    type="button"
                    className="ui-btn ui-btn-success ui-btn-sm h-8 w-24 text-xs"
                    disabled={kapali || mesgul === a.id}
                    onClick={() => void degistir(a.id, false)}
                    aria-label={`${a.ad_soyad}: geldi; gelmedi olarak işaretle`}
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden /> Geldi
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs"
                    disabled={kapali || mesgul === a.id}
                    onClick={() => void degistir(a.id, true)}
                    aria-label={`${a.ad_soyad}: geldi olarak işaretle`}
                  >
                    {mesgul === a.id ? <Undo2 className="w-3.5 h-3.5" aria-hidden /> : null} İşaretle
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} />
      </div>
    </div>
  );
};
