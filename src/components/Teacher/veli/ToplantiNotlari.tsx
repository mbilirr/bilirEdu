// ============================================================================
// Aşama 621: VELİ İLETİŞİMİ › TOPLANTI NOTLARI (dönem dönem).
//  Dönem › toplantı › sınıf kartları › veli satırları. Dönem toplantı tarihinden kendiliğinden çıkar (Eylül–Ocak 1. dönem,
//  Şubat–Ağustos 2. dönem; lib/veliArama donemBul); yeni alan yok.
//  Gizlilik sunucuda (veli_toplanti_rapor_notlar → veli_not_gorur): öğretmen yalnız kendi notunu, idare bütün notları,
//  rehberlik yalnız kendisine aktarılanı görür. Notu yazmak / aktarmak Öğretmen masasında (toplantı günü + 7 gün).
//  Veri yalnız seçilen toplantı için iner (sınıf kartı sayıları rapor özetinden); PDF bütün dönemi sınıf sınıf verir.
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardList, FileDown } from 'lucide-react';
import { EmptyState, Panel, Segmented, cx } from '../../ui/kit';
import { SelectBox } from '../FormParts';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { hataBildir } from '../../../lib/bildirim';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { dataService } from '../../../services/dataService';
import { donemAdi, donemAraligi, donemBul, kisaAd, oran, type Donem } from '../../../lib/veliArama';
import { toplantiGunu } from '../../../lib/veliRandevu';
import { konuYazi, type RaporNot, type RaporOzet } from '../../../lib/veliRapor';
import { veliToplantiDonem, veliToplantiRapor, type DonemToplantisi } from '../../../services/veliIletisimService';
import { trBugun } from '../../../lib/trSaat'; // Aşama 678

const TABLOLAR = ['veli_randevu', 'veli_kurum', 'veli_gorusme'] as const; // Aşama 621b: kendi masa notu da anında
const AKTAR_AD = { idare: 'İdareye', rehberlik: 'Rehberliğe' } as const;
type NotSuzgec = 'hepsi' | 'aktarilan';

export const ToplantiNotlari: React.FC<{ bugun: string; idare: boolean }> = ({ bugun, idare }) => {
  const surum = useTabloSurumu(TABLOLAR);
  const simdiki = useMemo(() => donemBul(bugun || trBugun()), [bugun]); // Aşama 678: yedek yol da İstanbul tarihi (gece 00–03 UTC'de bir gün geri kalmasın)
  const [yil, setYil] = useState(simdiki.yil);
  const [donem, setDonem] = useState<Donem>(simdiki.donem);
  const [toplantilar, setToplantilar] = useState<DonemToplantisi[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [seciliT, setSeciliT] = useState<string | null>(null);
  const [rapor, setRapor] = useState<{ id: string; ozet: RaporOzet; notlar: RaporNot[] } | null>(null);
  const [raporHata, setRaporHata] = useState<string | null>(null);
  const [sinif, setSinif] = useState<string | null>(null);
  const [suzgec, setSuzgec] = useState<NotSuzgec>('hepsi');
  const [pdfMesgul, setPdfMesgul] = useState(false);
  const [yeniden, setYeniden] = useState(0); // hata sonrası 'Tekrar dene'
  const notRef = useRef<HTMLDivElement>(null);
  const aralik = donemAraligi(yil, donem);
  // Aşama 621b: sekmeye dönünce yeniden okunur (başka öğretmenin notu idareye canlı sinyalle gelmez)
  useEffect(() => {
    const g = () => document.visibilityState === 'visible' && setYeniden((n) => n + 1);
    document.addEventListener('visibilitychange', g);
    return () => document.removeEventListener('visibilitychange', g);
  }, []);

  useEffect(() => {
    let iptal = false;
    setToplantilar(null);
    veliToplantiDonem(aralik.bas, aralik.bit)
      .then((l) => !iptal && (setToplantilar(l), setHata(null)))
      .catch((e) => !iptal && (setToplantilar([]), setHata(e instanceof Error ? e.message : 'Toplantılar okunamadı.')));
    return () => {
      iptal = true;
    };
  }, [aralik.bas, aralik.bit, surum, yeniden]);

  const t = (toplantilar || []).find((x) => x.id === seciliT) || (toplantilar || [])[0] || null;
  useEffect(() => {
    if (!t) return;
    let iptal = false;
    veliToplantiRapor(t.id)
      .then((r) => !iptal && (setRapor({ id: t.id, ...r }), setRaporHata(null)))
      .catch((e) => !iptal && setRaporHata(e instanceof Error ? e.message : 'Notlar okunamadı.'));
    return () => {
      iptal = true;
    };
  }, [t?.id, surum, yeniden]); // eslint-disable-line react-hooks/exhaustive-deps

  const r = rapor && t && rapor.id === t.id ? rapor : null;
  // sınıf kartları: rapor özetindeki sınıflar (gelen / öğrenci) + bu kişinin görebildiği notlar
  const kartlar = useMemo(() => {
    if (!r) return [];
    return r.ozet.siniflar.map((c) => {
      const n = r.notlar.filter((x) => x.sinif === c.ad);
      return {
        ad: c.ad,
        ogrenci: c.ogrenci,
        gelen: c.gelen,
        not: n.filter((x) => x.notu).length,
        aktarilan: n.filter((x) => x.aktarilan.length).length,
        ogretmenler: [...new Set(n.map((x) => x.ogretmen).filter(Boolean))],
      };
    });
  }, [r]);
  const acikSinif = kartlar.find((k) => k.ad === sinif) || null;
  const sinifNotlari = useMemo(
    () => (r && acikSinif ? r.notlar.filter((x) => x.sinif === acikSinif.ad && (suzgec === 'hepsi' || x.aktarilan.length)) : []),
    [r, acikSinif, suzgec]
  );
  const gelmeyen = (r && acikSinif ? r.ozet.siniflar.find((c) => c.ad === acikSinif.ad)?.gelmeyen : null) || [];

  const donemDegis = (y: number, d: Donem) => {
    setYil(y);
    setDonem(d);
    setSeciliT(null);
    setSinif(null);
    setSuzgec('hepsi');
  };
  const sinifSec = (ad: string | null) => {
    setSinif(ad);
    setSuzgec('hepsi');
    if (ad) requestAnimationFrame(() => notRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const pdf = async () => {
    if (!toplantilar?.length) return;
    setPdfMesgul(true);
    try {
      const hepsi = [];
      for (const x of [...toplantilar].reverse()) {
        const rr = x.id === r?.id ? r : await veliToplantiRapor(x.id);
        hepsi.push({
          ad: x.ad,
          tarih: x.tarih,
          notlar: rr.notlar,
          gelmeyen: rr.ozet.siniflar.flatMap((c) => (c.gelmeyen || []).map((g) => ({ sinif: c.ad, no: g.no, ad: g.ad }))),
        });
      }
      const m = await import('../../../lib/veliRapor');
      await m.donemNotlariPdf(
        `Veli toplantısı notları · ${donemAdi(yil, donem)}`,
        hepsi,
        idare,
        dataService.getMyKurum().kurumName || '',
        `veli-toplantisi-notlari-${yil}-${donem}-donem.pdf`
      );
    } catch (e) {
      hataBildir('PDF hazırlanamadı', e instanceof Error ? e.message : undefined);
    } finally {
      setPdfMesgul(false);
    }
  };

  const ust = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1" role="group" aria-label="Eğitim yılı">
        <button type="button" className="ui-btn-mini" aria-label="Önceki eğitim yılı" title="Önceki eğitim yılı" disabled={yil <= simdiki.yil - 4} onClick={() => donemDegis(yil - 1, donem)}>
          <ChevronLeft className="w-4 h-4" aria-hidden />
        </button>
        <span className="text-xs font-semibold text-fg-2 tabular-nums px-1">
          {yil}–{yil + 1}
        </span>
        <button type="button" className="ui-btn-mini" aria-label="Sonraki eğitim yılı" title="Sonraki eğitim yılı" disabled={yil >= simdiki.yil} onClick={() => donemDegis(yil + 1, donem)}>
          <ChevronRight className="w-4 h-4" aria-hidden />
        </button>
      </div>
      <Segmented
        size="sm"
        value={String(donem) as '1' | '2'}
        onChange={(v) => donemDegis(yil, Number(v) as Donem)}
        items={[
          { value: '1', label: '1. dönem' },
          { value: '2', label: '2. dönem' },
        ]}
      />
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" disabled={!toplantilar?.length || pdfMesgul} onClick={() => void pdf()}>
        <FileDown className="w-3.5 h-3.5" aria-hidden />
        {pdfMesgul ? 'Hazırlanıyor…' : 'PDF'}
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <Panel
        title={donemAdi(yil, donem)}
        description={idare ? 'Bütün sınıfların veli toplantısı notları' : 'Yazdığınız veli toplantısı notları (yalnız siz ve idare görür)'}
        actions={ust}
      >
        {toplantilar === null ? (
          <Yukleniyor metin="Toplantılar yükleniyor…" />
        ) : hata ? (
          <YuklemeHatasi mesaj={hata} onTekrar={() => setYeniden((n) => n + 1)} />
        ) : !t ? (
          <EmptyState icon={ClipboardList} title="Bu dönemde veli toplantısı yok" description="Toplantı notları Öğretmen masasında yazılır; toplantıdan sonra burada dönem dönem saklanır." />
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            {toplantilar.length > 1 ? (
              <label className="block sm:w-80 min-w-0">
                <span className="sr-only">Toplantı</span>
                <SelectBox id="veli-not-toplanti" className="ui-field h-8" value={t.id} onChange={(e) => (setSeciliT(e.target.value), setSinif(null))}>
                  {toplantilar.map((x) => (
                    <option key={x.id} value={x.id}>
                      {toplantiGunu(x.tarih)} · {x.ad}
                    </option>
                  ))}
                </SelectBox>
              </label>
            ) : (
              <span className="text-sm font-semibold text-fg">
                {toplantiGunu(t.tarih)} · {t.ad}
              </span>
            )}
            <span className="text-xs text-muted sm:ml-auto">Not yazma ve aktarma: Öğretmen masası (toplantı günü ve sonraki 7 gün)</span>
          </div>
        )}
      </Panel>

      {t &&
        (raporHata && !r ? (
          <YuklemeHatasi mesaj={raporHata} onTekrar={() => setYeniden((n) => n + 1)} />
        ) : !r ? (
          <Yukleniyor metin="Notlar yükleniyor…" />
        ) : !kartlar.length ? (
          <div className="ui-card">
            <EmptyState icon={ClipboardList} title="Bu toplantıda size açık sınıf yok" />
          </div>
        ) : (
          <>
            <ul className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3" aria-label="Sınıflar">
              {kartlar.map((k) => {
                const secili = acikSinif?.ad === k.ad;
                const o = oran(k.gelen, k.ogrenci);
                return (
                  <li key={k.ad}>
                    <button
                      type="button"
                      aria-pressed={secili}
                      onClick={() => sinifSec(secili ? null : k.ad)}
                      className={cx(
                        'ui-card w-full h-full text-left px-3.5 py-3 flex flex-col gap-2 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-strong active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                        secili && 'border-brand ring-1 ring-brand'
                      )}
                      data-serbest="sınıf kartı: kart tümüyle seçim düğmesi"
                    >
                      <span className="flex items-center gap-2">
                        <b className="text-sm text-fg">{k.ad}</b>
                        <span className="ui-chip ui-chip-neutral ml-auto tabular-nums">%{o}</span>
                      </span>
                      <span className="text-xs text-muted truncate" title={k.ogretmenler.join(', ')}>
                        {k.ogretmenler.length ? `${kisaAd(k.ogretmenler[0])}${k.ogretmenler.length > 1 ? ` +${k.ogretmenler.length - 1}` : ''}` : 'Not yok'}
                      </span>
                      <span className="text-2xs text-muted tabular-nums mt-auto">
                        Gelen {k.gelen}/{k.ogrenci} · not {k.not}
                        {k.aktarilan ? ` · ${k.aktarilan} aktarıldı` : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div ref={notRef} className="scroll-mt-4">
              {acikSinif && (
                <section className="ui-card overflow-hidden" aria-label={`${acikSinif.ad} toplantı notları`}>
                  <div className="px-4 py-3 border-b border-line flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-fg">
                        {acikSinif.ad} · {toplantiGunu(t.tarih)} notları
                      </h3>
                      <p className="text-xs text-muted">
                        Gelen veli {acikSinif.gelen} / {acikSinif.ogrenci}
                      </p>
                    </div>
                    <Segmented
                      size="sm"
                      className="sm:ml-auto"
                      value={suzgec}
                      onChange={setSuzgec}
                      items={[
                        { value: 'hepsi', label: `Hepsi ${r.notlar.filter((x) => x.sinif === acikSinif.ad).length}` },
                        { value: 'aktarilan', label: `Aktarılan ${acikSinif.aktarilan}` },
                      ]}
                    />
                  </div>
                  {!sinifNotlari.length ? (
                    <EmptyState icon={ClipboardList} title={suzgec === 'aktarilan' ? 'Aktarılan not yok' : 'Bu sınıfta not yok'} />
                  ) : (
                    <ul className="divide-y divide-line">
                      {sinifNotlari.map((n, i) => (
                        <li key={`${n.no}-${n.ogretmen}-${i}`} className="px-4 py-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-2xs text-muted tabular-nums w-8">{n.no}</span>
                            <b className="text-sm text-fg">{n.ogrenci}</b>
                            {n.aktarilan.map((h) => (
                              <span key={h} className="ui-chip ui-chip-brand">
                                {AKTAR_AD[h]}
                              </span>
                            ))}
                            <span className="ui-chip ui-chip-success ml-auto">Geldi{n.gorusulen ? ` · ${n.gorusulen}` : ''}</span>
                          </div>
                          {n.notu ? <p className="text-xs text-fg-2 mt-1.5 sm:pl-10 whitespace-pre-line break-words">{n.notu}</p> : <p className="text-xs text-muted mt-1.5 sm:pl-10">Not yazılmadı</p>}
                          <p className="text-2xs text-muted mt-1 sm:pl-10">
                            {[idare && n.ogretmen ? `Yazan ${n.ogretmen}` : '', konuYazi(n.memnun, n.sikayet)].filter(Boolean).join(' · ')}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {gelmeyen.length > 0 && (
                    <div className="px-4 py-3 border-t border-line">
                      <h4 className="ui-eyebrow mb-1.5">Randevu alıp gelmeyenler</h4>
                      <p className="text-xs text-fg-2">{gelmeyen.map((g) => `${g.no} ${g.ad}`).join(' · ')}</p>
                    </div>
                  )}
                </section>
              )}
            </div>
          </>
        ))}
    </div>
  );
};

export default ToplantiNotlari;
