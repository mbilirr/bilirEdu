// ============================================================================
// Aşama 430: Haftam › PLAN REHBERİ — seçilen haftalık planın öğretmen için ders ders rehberi.
//  Sıradaki ders (şubenin yoklaması alınan ders sayısından: yoklama = işlendi), haftanın dersleri, adım adım ders akışı
//  (sor / tahtaya yaz / söyle / kitap / grup), derse girmeden, kilit soru, öğretmene öneriler, kaynaklar.
//  Şube bilgisi yalnız öğretmenin kendi girdiği şubelerdir (haftam_ilerleme, sql/430).
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Backpack, BookOpen, Check, ClipboardCheck, Clock, ExternalLink, FileQuestion, FileText, Lightbulb, ListChecks, Play, Route, Target } from 'lucide-react';
import { Panel, Segmented, cx } from '../../ui/kit';
import { lazyNamed, useEverTrue } from '../../../lib/lazyLoad';
import type { DersPlani } from '../../../lib/dersPlani/okuyucu';
import { dersKaynaklari, dersSuresi, dersinCiktisi, digerOneriler, hazirlik, ilkSoru, kilitSoru, kitapSayfalari, sayfaYazi, yanilgilar } from '../../../lib/dersPlani/rehber';
import { haftaYazi, isoGun, planDurumu, tarihAraligiYazi } from '../../../lib/dersPlani/hafta';
import { haftamIlerleme, type HaftamBenim, type HaftamPlanSatir, type SubeIlerleme } from '../../../services/haftamService';
import { BTN, EvreBlok, KAYNAK_AD, KAYNAK_IKON, Kutu, Not, dersRengi } from './parcalar';

const Derste = lazyNamed<React.ComponentProps<typeof import('./Derste').Derste>>(() => import('./Derste'), 'Derste');
const GUN_KISA = ['', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

export const PlanRehberi: React.FC<{
  satir: HaftamPlanSatir;
  plan: DersPlani;
  benim: HaftamBenim | null;
  surum: number;
  ilkDerste?: boolean;
  onGeri: () => void;
}> = ({ satir, plan, benim, surum, ilkDerste, onGeri }) => {
  const yilBas = benim?.yil_bas || satir.hafta_bas;
  const bugun = benim?.bugun || new Date().toISOString().slice(0, 10);
  const durum = planDurumu(bugun, satir.hafta_bas, satir.hafta_bit);
  const subeler = useMemo(
    () => benim?.dersler.find((d) => d.anahtar === satir.ders_anahtar && d.duzey === satir.sinif_duzeyi)?.siniflar.slice().sort((a, b) => a.ad.localeCompare(b.ad, 'tr')) || [],
    [benim, satir.ders_anahtar, satir.sinif_duzeyi]
  );
  const [ilerleme, setIlerleme] = useState<SubeIlerleme[]>([]);
  const [secilen, setSecilen] = useState<string>(''); // öğretmenin kendi seçtiği şube
  useEffect(() => {
    if (!subeler.length) return;
    let iptal = false;
    haftamIlerleme(satir.ders, satir.sinif_duzeyi, satir.hafta_bas, satir.hafta_bit)
      .then((l) => !iptal && setIlerleme(l))
      .catch(() => !iptal && setIlerleme([]));
    return () => {
      iptal = true;
    };
  }, [satir.ders, satir.sinif_duzeyi, satir.hafta_bas, satir.hafta_bit, subeler.length, surum]);
  // varsayılan şube: bugün dersi olan, yoksa ilk şube (öğretmen seçtiyse onun seçimi)
  const sube = useMemo(() => {
    if (secilen && subeler.some((s) => s.id === secilen)) return secilen;
    const bugunku = ilerleme.find((i) => i.program.some((p) => p.gun === isoGun(bugun)));
    return bugunku?.id || subeler[0]?.id || '';
  }, [secilen, subeler, ilerleme, bugun]);

  const n = plan.dersler.length;
  const il = ilerleme.find((i) => i.id === sube);
  const islenen = durum === 'bitti' ? n : Math.min(il?.islenen ?? 0, n);
  const siradakiNo = Math.min(islenen + 1, n);
  const bugunSaat = il?.program.find((p) => p.gun === isoGun(bugun));
  const sonrakiSaat = il?.program.find((p) => p.gun > isoGun(bugun)) || il?.program[0];
  const [secNo, setSecNo] = useState<number | null>(null);
  const ders = plan.dersler.find((d) => d.no === (secNo ?? siradakiNo)) || plan.dersler[0];
  const siradaki = plan.dersler.find((d) => d.no === siradakiNo) || plan.dersler[0];
  const [derste, setDerste] = useState(!!ilkDerste);
  const dersteVar = useEverTrue(derste);
  const subeAd = subeler.find((s) => s.id === sube)?.ad || `${satir.sinif_duzeyi}. sınıf`;

  if (!ders) return <p className="text-sm text-muted">Bu planda ders bulunamadı.</p>;
  const kilit = kilitSoru(ders);
  const yan = yanilgilar(ders);
  const oneriler = digerOneriler(ders);
  const kaynak = dersKaynaklari(plan, ders);
  const sayfalar = kitapSayfalari(ders);
  let adimNo = 1;
  const evreBas = ders.evreler.map((e) => {
    const b = adimNo;
    adimNo += e.adimlar.length;
    return b;
  });
  const tumSayfa = plan.genel.kullanilan_meb_sayfalari || plan.genel.kitapSayfa || '';
  const sirChip = durum === 'bitti'
    ? 'Bu plan işlendi · tekrar için açık'
    : durum === 'sirada'
      ? `${haftaYazi(yilBas, satir.hafta_bas, satir.hafta_bit)} başlayınca`
      : bugunSaat
        ? `Bugün ${bugunSaat.sira}. saat${bugunSaat.bas ? ` · ${bugunSaat.bas}` : ''}`
        : sonrakiSaat
          ? `Sıradaki · ${GUN_KISA[sonrakiSaat.gun]} ${sonrakiSaat.sira}. saat`
          : 'Sıradaki ders';

  return (
    <div className="space-y-4" id="haftam-plan" style={dersRengi(satir.ders)}>
      {/* kapak */}
      <section className="flex flex-col lg:flex-row lg:items-end gap-3 justify-between">
        <div className="min-w-0 space-y-1.5">
          <button type="button" className="ui-link text-xs inline-flex items-center gap-1" onClick={onGeri}>
            <ArrowLeft className="w-3.5 h-3.5" />
            Planlarım
          </button>
          <div className="hf-ders-yazi text-xs font-bold uppercase tracking-wider">
            {haftaYazi(yilBas, satir.hafta_bas, satir.hafta_bit)} · {tarihAraligiYazi(satir.hafta_bas, satir.hafta_bit)} · {satir.ders} {satir.sinif_duzeyi}. sınıf
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-fg text-balance">{satir.ozet.kisa || satir.ders}</h1>
          <div className="flex flex-wrap gap-1.5">
            {plan.ciktilar
              .filter((c) => c.kod)
              .map((c) => (
                <span key={c.kod} className="ui-chip ui-chip-brand" title={c.ad}>
                  {c.kod}
                  {c.dersSayisi ? ` · ${c.dersSayisi} ders` : ''}
                </span>
              ))}
            {!plan.ciktilar.some((c) => c.kod) && <span className="ui-chip ui-chip-brand">{n} ders</span>}
            {tumSayfa && (
              <span className="ui-chip ui-chip-neutral">
                <BookOpen className="w-3 h-3" />
                MEB {tumSayfa}
              </span>
            )}
            <span className={cx('ui-chip', satir.kaynak === 'kisisel' ? 'ui-chip-info' : 'ui-chip-neutral')} title={satir.dosya_adi}>
              <FileText className="w-3 h-3" />
              {satir.kaynak === 'kisisel' ? 'Kendi planım' : `İdare · ${satir.yukleyen_ad || 'plan'}`}
            </span>
          </div>
        </div>
        {subeler.length > 1 && <Segmented size="sm" value={sube} onChange={setSecilen} items={subeler.map((s) => ({ value: s.id, label: s.ad }))} />}
      </section>

      {/* sıradaki ders */}
      <Panel id="haftam-siradaki" className="overflow-hidden" padded={false}>
        <div className="grid lg:grid-cols-[1.25fr_1fr]">
          <div className="hf-ders-zemin p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={cx('ui-chip', bugunSaat && durum === 'bu' ? 'ui-chip-brand' : 'ui-chip-neutral')}>
                <Clock className="w-3 h-3" />
                {sirChip}
              </span>
              {subeler.length > 0 && <span className="text-muted">{subeAd} · {islenen}/{n} işlendi</span>}
            </div>
            <div>
              <div className="ui-eyebrow">
                {durum === 'bitti' ? 'Son ders' : 'Sıradaki ders'} · {siradaki.no} / {n}
              </div>
              <h2 className="text-xl font-bold tracking-tight text-fg mt-0.5">{siradaki.ad}</h2>
              {siradaki.hedef && (
                <p className="text-sm text-fg-2 mt-1 leading-relaxed line-clamp-3" title={siradaki.hedef}>
                  {siradaki.hedef}
                </p>
              )}
            </div>
            {ilkSoru(siradaki) && <Kutu tur="sor">Sınıfa ilk soru: “{ilkSoru(siradaki)}”</Kutu>}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                className={cx(BTN, 'ui-btn-success w-28')}
                onClick={() => {
                  setSecNo(siradaki.no);
                  setDerste(true);
                }}
              >
                <Play className="w-3.5 h-3.5" />
                Derse başla
              </button>
            </div>
          </div>
          <div className="border-t lg:border-t-0 lg:border-l border-line bg-surface-2/40 p-4 sm:p-5 space-y-3">
            <div className="space-y-1.5">
              <div className="ui-eyebrow flex items-center gap-1.5">
                <Backpack className="w-3.5 h-3.5" />
                Yanına al
              </div>
              <div className="flex flex-wrap gap-1">
                {siradaki.materyaller.slice(0, 8).map((m) => (
                  <span key={m} className="ui-chip ui-chip-neutral max-w-[14rem] truncate" title={m}>
                    {m}
                  </span>
                ))}
                {kitapSayfalari(siradaki).length > 0 && (
                  <span className="ui-chip ui-chip-neutral">
                    <BookOpen className="w-3 h-3" />
                    s. {sayfaYazi(kitapSayfalari(siradaki))}
                  </span>
                )}
                {!siradaki.materyaller.length && !kitapSayfalari(siradaki).length && <span className="text-xs text-muted">Planda materyal yazılmamış.</span>}
              </div>
            </div>
            {siradaki.oncesi.ogretmen && (
              <div className="space-y-1">
                <div className="ui-eyebrow flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Derse girmeden
                </div>
                <p className="text-sm text-fg-2 leading-relaxed line-clamp-4">{siradaki.oncesi.ogretmen}</p>
              </div>
            )}
          </div>
        </div>
      </Panel>

      {/* haftanın dersleri */}
      <Panel
        title={satir.hafta_bit > satir.hafta_bas && haftaYazi(yilBas, satir.hafta_bas, satir.hafta_bit).includes('–') ? 'Bu iki haftanın dersleri' : 'Bu haftanın dersleri'}
        icon={Route}
        actions={subeler.length ? <span className="text-xs text-muted tabular-nums">{subeAd}: {islenen}/{n} işlendi</span> : undefined}
      >
        <div className="-mx-1 overflow-x-auto pb-1">
          <ol className="flex gap-2 px-1 min-w-max">
            {plan.dersler.map((d, i) => {
              const bitti = d.no <= islenen;
              const yeniCikti = i > 0 && dersinCiktisi(plan, d) !== dersinCiktisi(plan, plan.dersler[i - 1]);
              return (
                <li key={d.no} className="flex items-stretch gap-2">
                  {yeniCikti && <span className="w-px bg-line-strong my-1" aria-hidden="true" />}
                  <button
                    type="button"
                    onClick={() => setSecNo(d.no)}
                    aria-pressed={d.no === ders.no}
                    className={cx(
                      'block w-40 rounded-xl border px-3 py-2 text-left transition-[transform,background-color,border-color] duration-200 active:scale-[.98] focus-visible:outline-2 focus-visible:outline-brand',
                      d.no === ders.no ? 'hf-ders-cerceve hf-ders-zemin' : 'border-line bg-surface hover:bg-surface-2'
                    )}
                  >
                    <div className="flex items-center justify-between text-2xs">
                      <span className="font-semibold text-muted">
                        Ders {d.no}
                        {dersinCiktisi(plan, d) ? ` · ${dersinCiktisi(plan, d).replace(/^[A-ZÇĞİÖŞÜ]+\./, '')}` : ''}
                      </span>
                      {bitti ? (
                        <Check className="w-3.5 h-3.5 text-success-fg" aria-label="İşlendi" />
                      ) : d.no === siradakiNo && durum === 'bu' ? (
                        <span className="hf-ders-yazi font-bold uppercase">sıradaki</span>
                      ) : null}
                    </div>
                    <div className="mt-1 text-xs font-semibold text-fg line-clamp-2 min-h-[2rem]" title={d.ad}>
                      {d.ad}
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </Panel>

      {/* seçili dersin rehberi */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] items-start" id="haftam-ders-rehberi">
        <Panel
          title={`Ders ${ders.no} · ${ders.ad}`}
          icon={ListChecks}
          className="border-t-[3px] border-t-[var(--hf-ders)]"
          description={`${dersinCiktisi(plan, ders) || satir.ders} · ${dersSuresi(ders)} dk · ${adimNo - 1} adım`}
          actions={
            <button type="button" className={cx(BTN, 'ui-btn-success w-28')} onClick={() => setDerste(true)}>
              <Play className="w-3.5 h-3.5" />
              Derste aç
            </button>
          }
        >
          <div className="space-y-5">
            <div className="flex h-2 rounded-full overflow-hidden gap-0.5" aria-label="Dersin bölümleri">
              {ders.evreler.map((e, i) => (
                <span key={i} title={`${e.ad} ${e.bas ?? ''}–${e.bit ?? ''} dk`} className={cx('opacity-90', ['hf-evre-0', 'hf-evre-1', 'hf-evre-2'][i % 3])} style={{ flex: Math.max(1, (e.bit ?? 0) - (e.bas ?? 0)) }} />
              ))}
            </div>
            {ders.hedef && (
              <p className="text-sm text-fg-2 leading-relaxed">
                <span className="font-semibold text-fg">Hedef: </span>
                {ders.hedef}
              </p>
            )}
            {ders.evreler.map((e, i) => (
              <EvreBlok key={i} e={e} i={i} ders={ders} basNo={evreBas[i]} />
            ))}
            {!ders.evreler.length && <p className="text-sm text-muted">Bu derste dakika dakika akış yazılmamış.</p>}
            {ders.diger.length > 0 && (
              <details className="text-xs text-muted">
                <summary className="cursor-pointer">Planda ayrıca ({ders.diger.length})</summary>
                <ul className="mt-1 space-y-1">
                  {ders.diger.map((x, k) => (
                    <li key={k}>
                      {x.etiket ? <b>{x.etiket}: </b> : null}
                      {x.metin}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </Panel>

        <div className="space-y-4 xl:sticky xl:top-20">
          {(hazirlik(ders).length > 0 || ders.materyaller.length > 0) && (
            <Panel title="Derse girmeden" icon={Backpack} tone="info" className="border-t-[3px] border-t-info">
              <ul className="space-y-1.5">
                {hazirlik(ders).map((h) => (
                  <li key={h}>
                    <label className="flex gap-2 text-sm text-fg-2 leading-snug cursor-pointer">
                      <input type="checkbox" className="mt-0.5 accent-[var(--color-brand)]" />
                      {h}
                    </label>
                  </li>
                ))}
              </ul>
              {ders.materyaller.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {ders.materyaller.map((m) => (
                    <span key={m} className="ui-chip ui-chip-neutral max-w-full truncate" title={m}>
                      {m}
                    </span>
                  ))}
                </div>
              )}
              {sayfalar.length > 0 && <p className="mt-2 text-xs text-muted">Ders kitabı: s. {sayfaYazi(sayfalar)}</p>}
            </Panel>
          )}

          {kilit && (
            <Panel title="Kilit soru" icon={Target} tone="danger" description="Ders bitmeden herkes cevaplayabilmeli" className="hf-kilit">
              <p className="hf-kilit-yazi text-base font-semibold leading-relaxed">“{kilit.metin}”</p>
              <p className="mt-1.5 text-2xs text-muted">{kilit.kaynak === 'cikis' ? 'Çıkış kartından. ' : ''}Yarısından azı doğruysa sonraki dersin girişinde 5 dk tekrar edin.</p>
            </Panel>
          )}

          {(yan.length > 0 || oneriler.length > 0) && (
            <Panel title="Öğretmene öneriler" icon={Lightbulb} tone="warning" className="border-t-[3px] border-t-warning">
              <ul className="space-y-2">
                {yan.map((y) => (
                  <li key={y}>
                    <Not ton="danger" Icon={AlertTriangle} ad="Yanılgı · bul, çürüt, doğrusunu yazdır">
                      {y}
                    </Not>
                  </li>
                ))}
                {oneriler.map((o, k) => (
                  <li key={k} className="grid grid-cols-[5.5rem_1fr] gap-2 text-sm">
                    <span className="text-xs font-semibold text-muted pt-0.5 truncate" title={o.tur}>
                      {o.tur}
                    </span>
                    <span className="text-fg-2 leading-snug">{o.metin}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {kaynak.length > 0 && (
            <Panel title="Soru çözümü ve kaynaklar" icon={FileQuestion} tone="info" className="border-t-[3px] border-t-info">
              <ul className="divide-y divide-line">
                {kaynak.map((k) => {
                  const I = KAYNAK_IKON[k.tur];
                  return (
                    <li key={k.url}>
                      <a href={k.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 py-1.5 text-sm text-fg hover:text-brand-fg transition-colors">
                        <I className="w-4 h-4 text-muted shrink-0" />
                        <span className="min-w-0 truncate" title={k.aciklama}>
                          {k.ad}
                          <span className="text-xs text-muted"> · {KAYNAK_AD[k.tur]}</span>
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 text-subtle ml-auto shrink-0" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}

          {(ders.sonrasi.ogretmen || ders.olcme) && (
            <Panel title="Ders bitince" icon={ClipboardCheck} tone="success" className="border-t-[3px] border-t-success">
              {ders.olcme && (
                <p className="text-sm text-fg-2 leading-relaxed">
                  <span className="font-semibold text-fg">Ölçme: </span>
                  {ders.olcme}
                </p>
              )}
              {ders.sonrasi.ogretmen && <p className="text-sm text-fg-2 leading-relaxed mt-1.5">{ders.sonrasi.ogretmen}</p>}
            </Panel>
          )}
        </div>
      </div>

      {dersteVar && derste && <Derste ders={ders} sube={subeler.length ? subeAd : `${satir.sinif_duzeyi}. sınıf`} onClose={() => setDerste(false)} />}
    </div>
  );
};

export default PlanRehberi;
