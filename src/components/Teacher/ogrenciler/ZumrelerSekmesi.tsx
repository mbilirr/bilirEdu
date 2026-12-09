// ============================================================================
// Aşama 438: KİŞİLER › ZÜMRELER. İdare bütün zümreleri, zümre başkanı yalnız kendi zümresini görür (zumre_ozet).
// Zümre = öğretmenin kayıtlı branşı. Kartlar: üyeler ve dersler, etütler, deneme ortalaması, zümre etkinlikleri, zümre evrakı.
// Kurumda kapalı bölümün kartı hiç çizilmez (veritabanı o bilgiyi göndermez). Puan sıralaması ve öğrenci adı yok.
// Tek istek; dönem / zümre değişince ve sekmeye dönünce yeniden okunur (eski sayılar ekranda kalır, titreme olmaz).
// TAM SENKRON: etüt, yoklama, evrak, öğretmen (dataService canlı) ve ders ataması / deneme (canlı tablo sinyali)
// değişince 1,5 sn bekleyip sessizce yeniden okunur. Akademik takvimin canlı sinyali yok: sekmeye dönünce okunur.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, CalendarRange, FileText, GraduationCap, Users } from 'lucide-react';
import { Panel, Segmented, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { SelectBox } from '../FormParts';
import { dataService } from '../../../services/dataService';
import { zumreOzetOku, type ZumreOzeti } from '../../../services/zumreService';
import { trBugun } from '../../../lib/trSaat';
import { donemAraligi, type Donem360 } from '../../../lib/ogrenci360';
import { dersKisa } from '../../../lib/dersKisa';
import { dersStil, renkStil } from '../../../lib/dersRenk'; // Aşama 637
import { ogretmenKarnesiAc } from '../../../lib/ogretmenKarnesiAc';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import type { TeacherTabType } from '../../../types';

const CANLI_TABLOLAR = ['sinif_ders_ogretmen', 'deneme_exams', 'deneme_results'] as const; // modül düzeyinde sabit
const DONEMLER: Array<{ value: Donem360; label: string }> = [
  { value: 'ay', label: 'Bu ay' },
  { value: 'donem', label: 'Dönem' },
  { value: 'yil', label: 'Eğitim yılı' },
];
const EVRAK_TUR: Record<string, string> = {
  yearly_plan: 'Yıllık plan',
  weekly_plan: 'Haftalık plan',
  sample_exam: 'Yazılı / deneme',
  meeting_minutes: 'Zümre tutanağı',
  curriculum: 'Müfredat',
  other: 'Diğer',
};
const trTarih = (ymd: string | null | undefined, yil = false) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(ymd || '')) return '';
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', ...(yil ? { year: 'numeric' } : {}), timeZone: 'UTC' });
};
const sayi = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const net = (x: number) => x.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const Kutu: React.FC<{ v: React.ReactNode; e: string }> = ({ v, e }) => (
  <div className="rounded-lg bg-surface-2 px-2.5 py-1.5 min-w-0">
    <div className="text-sm font-semibold tabular-nums text-fg">{v}</div>
    <div className="text-xs text-muted truncate">{e}</div>
  </div>
);
// Aşama 637: her kartın simgesi daire grafiğinin 7 renginden biri (renk sırası `renk`); zemin sade, renk simgede.
// Kartın içindeki çubuklar DERSİN rengini alır (lib/dersRenk.ts). Aşama 638b: sınıf/ders çipleri nötr (bir zümrede
// bütün çipler aynı ders rengine boyanıp sayfayı tek renge, mavi-mora boğuyordu); mor kart simgesi yok.
const RENKLI_SIMGE = new Map<any, React.FC<{ className?: string }>>();
const renkliSimge = (Icon: any) => {
  let c = RENKLI_SIMGE.get(Icon);
  if (!c) {
    c = ({ className }) => <Icon className={cx(className, 'ders-yazi')} />;
    RENKLI_SIMGE.set(Icon, c);
  }
  return c;
};
const Kart: React.FC<{ baslik: string; icon: any; renk: number; ek?: React.ReactNode; alt?: React.ReactNode; className?: string; id: string; children: React.ReactNode }> = ({ baslik, icon, renk, ek, alt, className, id, children }) => (
  <div className="contents" style={renkStil(renk)}>
    <Panel id={id} title={baslik} icon={renkliSimge(icon)} tone="neutral" actions={ek} className={cx('flex flex-col h-full min-w-0', className)} bodyClassName="flex flex-col gap-2.5 flex-1 min-w-0">
      {children}
      {alt && <div className="mt-auto pt-1 text-xs text-muted min-w-0">{alt}</div>}
    </Panel>
  </div>
);
const Bos: React.FC<{ yazi: string }> = ({ yazi }) => <p className="flex-1 grid place-items-center text-xs text-muted text-center py-4">{yazi}</p>;

export const ZumrelerSekmesi: React.FC<{ onNavigate?: (tab: TeacherTabType) => void }> = ({ onNavigate }) => {
  // ilgili sayfaya geçiş (bölüm açıksa)
  const git = (tab: TeacherTabType, ad: string) =>
    onNavigate && dataService.canUseTab(tab) ? (
      <button type="button" className="ui-link text-xs shrink-0" onClick={() => onNavigate(tab)} id={`zumre-git-${tab}`}>
        {ad}
      </button>
    ) : null;
  const [donem, setDonem] = useState<Donem360>('ay');
  const [zumre, setZumre] = useState<string | null>(null);
  const bugun = useMemo(() => trBugun(), []);
  const [bas, bit] = useMemo(() => donemAraligi(donem, bugun), [donem, bugun]);
  const [veri, setVeri] = useState<ZumreOzeti | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const istek = useRef(0);

  const yukle = useCallback(async () => {
    const no = ++istek.current;
    setHata(null);
    try {
      const v = await zumreOzetOku(zumre, bas, bit);
      if (no === istek.current) setVeri(v);
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Zümre bilgisi okunamadı.');
    }
  }, [zumre, bas, bit]);
  useEffect(() => {
    void yukle();
  }, [yukle]);
  // canlı: tablo sinyali (ders ataması, deneme) — ilk çizimde değil, yalnız sinyal gelince
  const surum = useTabloSurumu(CANLI_TABLOLAR);
  const ilk = useRef(true);
  useEffect(() => {
    if (ilk.current) {
      ilk.current = false;
      return;
    }
    void yukle();
  }, [surum]); // eslint-disable-line react-hooks/exhaustive-deps
  // canlı: etüt / yoklama / evrak / öğretmen değişikliği (toplu, 1,5 sn sonra tek okuma; arka plandaki sekmede okunmaz)
  useEffect(() => {
    let zaman: ReturnType<typeof setTimeout> | null = null;
    const birak = dataService.subscribe(() => {
      if (zaman) clearTimeout(zaman);
      zaman = setTimeout(() => {
        zaman = null;
        if (document.visibilityState === 'visible') void yukle();
      }, 1500);
    }, ['etut', 'belge']);
    return () => {
      birak();
      if (zaman) clearTimeout(zaman);
    };
  }, [yukle]);
  // sekmeye / pencereye dönünce güncel sayılar (tam senkron)
  useEffect(() => {
    const don = () => {
      if (document.visibilityState === 'visible') void yukle();
    };
    document.addEventListener('visibilitychange', don);
    return () => document.removeEventListener('visibilitychange', don);
  }, [yukle]);

  const karneAcik = dataService.canOgretmenKarnesi();
  const secili = veri?.secili || null;
  const zumreler = veri?.zumreler || [];

  if (hata && !veri) return <YuklemeHatasi mesaj={hata} onTekrar={yukle} />;
  if (!veri) return <Yukleniyor metin="Zümre bilgileri yükleniyor…" satir={5} />;
  if (!zumreler.length)
    return (
      <div className="ui-card ui-card-pad text-center text-xs text-muted" id="zumre-bos">
        Kurumda branşı kayıtlı öğretmen yok. Zümreler öğretmenlerin branşından oluşur.
      </div>
    );

  const uyeler = veri.uyeler || [];
  const etut = veri.etut;
  const evrak = veri.evrak;
  const etkinlik = veri.etkinlik;
  const deneme = veri.deneme;
  const donemYazi = `${trTarih(bas, true)} – ${trTarih(bit, true)}`;
  // deneme: denemeye göre grupla (en yeni üstte)
  const denemeler = deneme
    ? Array.from(
        deneme.reduce((m, r) => {
          const k = `${r.ad}|${r.t || ''}|${r.sinif}`;
          (m.get(k) || m.set(k, []).get(k)!).push(r);
          return m;
        }, new Map<string, typeof deneme>())
      ).reverse()
    : [];

  return (
    <div className="space-y-3" id="zumreler">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {zumreler.length > 1 &&
            (zumreler.length <= 5 ? (
              <Segmented
                size="sm"
                value={secili || ''}
                onChange={(v) => setZumre(v)}
                items={zumreler.map((z) => ({ value: z.ad, label: `${z.ad} (${z.n})`, id: `zumre-sec-${z.ad}` }))}
              />
            ) : (
              <SelectBox id="zumre-sec" aria-label="Zümre" className="ui-field h-8 w-56 cursor-pointer text-xs" value={secili || ''} onChange={(e) => setZumre(e.target.value)}>
                {zumreler.map((z) => (
                  <option key={z.ad} value={z.ad}>
                    {z.ad} ({z.n} öğretmen)
                  </option>
                ))}
              </SelectBox>
            ))}
          {zumreler.length === 1 && <span className="text-sm font-semibold text-fg">{secili} zümresi</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted tabular-nums">{donemYazi}</span>
          <Segmented size="sm" value={donem} onChange={setDonem} items={DONEMLER.map((x) => ({ ...x, id: `zumre-donem-${x.value}` }))} />
        </div>
      </div>
      {hata && <YuklemeHatasi mesaj={hata} onTekrar={yukle} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3 items-stretch">
        {/* Üyeler ve dersler (geniş) */}
        <Kart
          id="zumre-uyeler" renk={0}
          baslik="Üyeler ve dersler"
          icon={Users}
          className="lg:col-span-2"
          ek={<span className="text-xs text-muted">{uyeler.length} öğretmen</span>}
          alt={(veri.dersler || []).length ? <span className="truncate block" title={(veri.dersler || []).join(', ')}>Zümre dersleri: {(veri.dersler || []).join(', ')}</span> : undefined}
        >
          {uyeler.length === 0 ? (
            <Bos yazi="Bu zümrede öğretmen yok." />
          ) : (
            <ul className="divide-y divide-line -my-1">
              {uyeler.map((u) => {
                const et = etut?.ogretmen?.[u.id] || 0;
                return (
                  <li key={u.id} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] items-center gap-3 py-2 min-w-0">
                    <div className="min-w-0">
                      {karneAcik ? (
                        <button type="button" className="ui-link text-sm font-semibold text-fg truncate max-w-full" onClick={() => ogretmenKarnesiAc(u.id, u.ad)} title={`${u.ad} · çalışma karnesi`}>
                          {u.ad}
                        </button>
                      ) : (
                        <span className="block text-sm font-semibold text-fg truncate" title={u.ad}>
                          {u.ad}
                        </span>
                      )}
                      <span className="flex items-center gap-1.5 text-xs text-muted min-w-0">
                        <span className="truncate">{u.brans || '—'}</span>
                        {u.baskan && <span className="ui-chip ui-chip-neutral shrink-0 px-1.5 py-0 text-[0.6875rem]">Zümre bşk.</span>}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 min-w-0">
                      {u.dersler.length === 0 ? (
                        <span className="text-xs text-subtle">Ders ataması yok</span>
                      ) : (
                        u.dersler.slice(0, 10).map((d) => (
                          <span key={`${d.sinif}|${d.ders}`} className="ui-chip ui-chip-neutral px-1.5 py-0 text-[0.6875rem] tabular-nums" title={`${d.sinif} · ${d.ders}`}>
                            {d.sinif} {dersKisa(d.ders)}
                          </span>
                        ))
                      )}
                      {u.dersler.length > 10 && <span className="text-xs text-muted">+{u.dersler.length - 10}</span>}
                    </div>
                    {etut ? (
                      <span className="text-xs text-muted tabular-nums text-right w-14" title="Bu dönemde verdiği etüt">
                        <b className="text-fg font-semibold">{et}</b> etüt
                      </span>
                    ) : (
                      <span className="w-0" />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Kart>

        {etut && (
          <Kart id="zumre-etut" renk={1} baslik="Etütler" icon={GraduationCap} ek={<span className="text-xs text-muted">{DONEMLER.find((x) => x.value === donem)?.label}</span>} alt={<span className="flex items-center justify-between gap-2"><span>Yoklaması alınan: {sayi(etut.yoklama)} / {sayi(etut.toplam)} etüt</span>{git('etuts', 'Etütler')}</span>}>
            <div className="grid grid-cols-3 gap-1.5">
              <Kutu v={sayi(etut.toplam)} e="Etüt" />
              <Kutu v={sayi(etut.ogrenci)} e="Öğrenci" />
              <Kutu v={etut.katilim == null ? '—' : `%${etut.katilim}`} e="Katılım" />
            </div>
            {etut.ders.length === 0 ? (
              <Bos yazi="Bu dönemde zümreden etüt yok." />
            ) : (
              <ul className="space-y-1.5">
                {etut.ders.slice(0, 5).map((d) => (
                  <li key={d.d} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs">
                    <span className="min-w-0">
                      <span className="block truncate text-fg-2">{d.d}</span>
                      <span className="mt-1 block h-1.5 rounded-full bg-surface-2 overflow-hidden">
                        <span className="ders-dolgu block h-full rounded-full" style={{ ...dersStil(d.d), width: `${Math.round((d.n / Math.max(1, etut.toplam)) * 100)}%` }} />
                      </span>
                    </span>
                    <span className="tabular-nums text-muted">{d.n}</span>
                  </li>
                ))}
              </ul>
            )}
          </Kart>
        )}

        {deneme && (
          <Kart id="zumre-deneme" renk={2} baslik="Deneme ortalaması" icon={BarChart3} ek={<span className="text-xs text-muted">son denemeler</span>} alt={<span className="flex items-center justify-between gap-2"><span className="truncate">Yayımlanmış denemeler · net ort. / soru</span>{git('deneme', 'Deneme analizi')}</span>}>
            {denemeler.length === 0 ? (
              <Bos yazi="Zümre derslerinde yayımlanmış deneme sonucu yok." />
            ) : (
              <ul className="space-y-2.5">
                {denemeler.slice(0, 4).map(([k, satirlar]) => (
                  <li key={k} className="min-w-0">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-fg truncate" title={satirlar[0].ad}>
                        {satirlar[0].ad}
                      </span>
                      <span className="text-muted shrink-0 tabular-nums">
                        {satirlar[0].sinif}. sınıf{satirlar[0].t ? ` · ${trTarih(satirlar[0].t)}` : ''}
                      </span>
                    </div>
                    {satirlar.map((r) => (
                      <div key={r.ders} className="mt-1 grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2 text-xs" title={`${r.ders}: ${net(r.net)} / ${r.soru} net · ${r.ogrenci} öğrenci`}>
                        <span className="text-fg-2 truncate">{dersKisa(r.ders)}</span>
                        <span className="block h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <span className="ders-dolgu block h-full rounded-full" style={{ ...dersStil(r.ders), width: `${Math.max(0, Math.min(100, Math.round((r.net / Math.max(1, r.soru)) * 100)))}%` }} />
                        </span>
                        <span className="tabular-nums text-fg-2">
                          {net(r.net)} <span className="text-muted">/ {r.soru}</span>
                        </span>
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </Kart>
        )}

        {etkinlik && (
          <Kart id="zumre-etkinlik" renk={3} baslik="Zümre etkinlikleri" icon={CalendarRange} ek={<span className="text-xs text-muted">{etkinlik.length}</span>} alt={<span className="flex items-center justify-between gap-2"><span className="truncate">Dönem başından 60 gün sonrasına</span>{git('akademik_takvim', 'Akademik takvim')}</span>}>
            {etkinlik.length === 0 ? (
              <Bos yazi="Akademik takvimde bu zümrenin etkinliği yok." />
            ) : (
              <ul className="divide-y divide-line -my-1">
                {etkinlik.slice(0, 6).map((e) => {
                  const gecti = (e.bitis || e.t) < bugun;
                  return (
                    <li key={e.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-2 py-1.5 text-xs">
                      <span className={cx('tabular-nums', gecti ? 'text-subtle' : 'ders-yazi font-semibold')}>{trTarih(e.t)}</span>
                      <span className="min-w-0">
                        <span className={cx('block truncate', gecti ? 'text-muted' : 'text-fg')} title={e.ad}>
                          {e.ad}
                        </span>
                        <span className="block truncate text-muted" title={e.zumre}>
                          {e.zumre}
                          {e.yer === 'dis' ? ' · okul dışı' : ''}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Kart>
        )}

        {evrak && (
          <Kart id="zumre-evrak" renk={4} baslik="Zümre evrakı" icon={FileText} ek={<span className="text-xs text-muted">{sayi(evrak.toplam)} belge</span>} alt={<span className="flex items-center justify-between gap-2"><span>Bu dönemde eklenen: {sayi(evrak.donemde)}</span>{git('archive', 'Arşiv')}</span>}>
            {Object.keys(evrak.tur).length > 0 && (
              <div className="flex flex-wrap gap-1">
                {Object.entries(evrak.tur)
                  .sort((a, b) => b[1] - a[1])
                  .map(([t, c]) => (
                    <span key={t} className="ui-chip ui-chip-neutral px-1.5 py-0 text-[0.6875rem]">
                      {EVRAK_TUR[t] || t} <b className="tabular-nums">{c}</b>
                    </span>
                  ))}
              </div>
            )}
            {evrak.son.length === 0 ? (
              <Bos yazi="Zümre derslerinde yüklenmiş evrak yok." />
            ) : (
              <ul className="divide-y divide-line -my-1">
                {evrak.son.map((d) => (
                  <li key={d.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2 py-1.5 text-xs">
                    <span className="min-w-0">
                      <span className="block truncate text-fg" title={d.ad}>
                        {d.ad}
                      </span>
                      <span className="block truncate text-muted">
                        {EVRAK_TUR[d.tur] || d.tur}
                        {d.kim ? ` · ${d.kim}` : ''}
                      </span>
                    </span>
                    <span className="tabular-nums text-muted">{trTarih(d.t)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Kart>
        )}
      </div>
    </div>
  );
};

export default ZumrelerSekmesi;
