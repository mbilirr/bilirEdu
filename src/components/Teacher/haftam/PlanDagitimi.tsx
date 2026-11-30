// ============================================================================
// Aşama 430: Haftam › PLAN DAĞITIMI (idare) — seçilen haftada hangi ders + düzeyin planı var (yeşil) / eksik (turuncu),
// o düzeyde dersi okutan öğretmen yoksa "—". Hücreye dokununca liste o ders ve düzeye süzülür. Toplu yükleme ve plan
// kaldırma (görev alanı "Ders programı" açık idare). Kim görür: ders atamasından hesaplanır (sql/430).
// ============================================================================
import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Inbox, ListChecks, Trash2, Upload } from 'lucide-react';
import { Panel, cx } from '../../ui/kit';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import { shortSubjectName } from '../../../lib/subjects';
import { gunEkle, haftaNo, haftaYazi, pazartesi, planDurumu, tarihAraligiYazi } from '../../../lib/dersPlani/hafta';
import { haftamPlanSil, type HaftamDagitim, type HaftamPlanSatir } from '../../../services/haftamService';
import { BTN } from './parcalar';

const basHarf = (ad: string) =>
  ad
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('.') + '.';

export const PlanDagitimi: React.FC<{
  dagitim: HaftamDagitim;
  planlar: HaftamPlanSatir[];
  onToplu: () => void;
  onAc: (id: string) => void;
  onDegisti: () => void;
}> = ({ dagitim, planlar, onToplu, onAc, onDegisti }) => {
  const idare = useMemo(() => planlar.filter((k) => k.kaynak === 'idare'), [planlar]);
  const [hafta, setHafta] = useState(() => pazartesi(dagitim.bugun));
  const haftaBit = gunEkle(hafta, 4);
  const dersler = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of dagitim.atamalar) if (!m.has(a.anahtar)) m.set(a.anahtar, a.ders);
    return [...m.entries()].map(([anahtar, ders]) => ({ anahtar, ders })).sort((a, b) => a.ders.localeCompare(b.ders, 'tr'));
  }, [dagitim]);
  const duzeyler = useMemo(() => [...new Set(dagitim.atamalar.map((a) => a.duzey))].sort((a, b) => a - b), [dagitim]);
  const atama = (anahtar: string, duzey: number) => dagitim.atamalar.find((a) => a.anahtar === anahtar && a.duzey === duzey);
  const haftada = (anahtar: string, duzey: number) => idare.filter((k) => k.ders_anahtar === anahtar && k.sinif_duzeyi === duzey && k.hafta_bas <= haftaBit && k.hafta_bit >= hafta);
  const eksik = dersler.reduce((n, d) => n + duzeyler.filter((z) => atama(d.anahtar, z) && !haftada(d.anahtar, z).length).length, 0);

  const [suz, setSuz] = useState<{ anahtar: string; duzey: number; ders: string } | null>(null);
  const liste = useMemo(
    () =>
      idare
        .filter((k) => !suz || (k.ders_anahtar === suz.anahtar && k.sinif_duzeyi === suz.duzey))
        .sort((a, b) => (a.hafta_bas < b.hafta_bas ? 1 : a.hafta_bas > b.hafta_bas ? -1 : 0) || a.ders.localeCompare(b.ders, 'tr') || a.sinif_duzeyi - b.sinif_duzeyi),
    [idare, suz]
  );
  const sayfa = usePagedList(liste, suz ? `${suz.anahtar}|${suz.duzey}` : 'hepsi', 50);

  const kaldir = async (k: HaftamPlanSatir) => {
    const ok = await appConfirm({
      title: 'Plan kaldırılsın mı?',
      message: `${k.ders} ${k.sinif_duzeyi}. sınıf · ${haftaYazi(dagitim.yil_bas, k.hafta_bas, k.hafta_bit)} planı öğretmenlerin sayfasından kalkar. Geri alınamaz; dosyayı yeniden yükleyebilirsiniz.`,
      confirmText: 'Kaldır',
      danger: true,
    });
    if (!ok) return;
    try {
      await haftamPlanSil(k.id);
      basariBildir('Plan kaldırıldı');
      onDegisti();
    } catch (e) {
      hataBildir('Plan kaldırılamadı', e instanceof Error ? e.message : undefined);
    }
  };

  return (
    <div className="space-y-5" id="haftam-dagitim">
      <section className="flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
        <p className="text-xs text-muted max-w-2xl">Plan, o derse o sınıf düzeyinde giren öğretmenlerin Haftam sayfasına gider (Kişiler › Sınıflar ve dersler).</p>
        {dagitim.yazar ? (
          <button type="button" className={cx(BTN, 'ui-btn-primary w-32')} onClick={onToplu}>
            <Upload className="w-3.5 h-3.5" />
            Toplu yükle
          </button>
        ) : (
          <span className="text-xs text-muted">Görev alanınızda “Ders programı” kapalı: planları görürsünüz, gönderemezsiniz.</span>
        )}
      </section>

      <Panel
        title={`${haftaNo(dagitim.yil_bas, hafta)}. hafta planı olanlar`}
        description={tarihAraligiYazi(hafta, haftaBit)}
        icon={ListChecks}
        className="border-t-[3px] border-t-brand"
        actions={
          <div className="flex items-center gap-1.5">
            <span className={cx('text-xs tabular-nums mr-1', eksik ? 'text-warning-fg' : 'text-success-fg')}>{dersler.length ? (eksik ? `${eksik} eksik` : 'Hepsi tamam') : ''}</span>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon" aria-label="Önceki hafta" onClick={() => setHafta((h) => gunEkle(h, -7))}>
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon" aria-label="Sonraki hafta" onClick={() => setHafta((h) => gunEkle(h, 7))}>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        }
      >
        {dersler.length ? (
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full text-xs table-fixed min-w-[20rem]">
              <colgroup>
                <col className="w-[24%] sm:w-[28%]" />
                {duzeyler.map((n) => (
                  <col key={n} />
                ))}
              </colgroup>
              <thead>
                <tr className="text-left text-muted">
                  <th className="font-semibold pb-2">Ders</th>
                  {duzeyler.map((n) => (
                    <th key={n} className="font-semibold pb-2 text-center">
                      {n}.<span className="hidden sm:inline"> sınıf</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dersler.map((d) => (
                  <tr key={d.anahtar}>
                    <td className="py-1 pr-2 font-medium text-fg truncate" title={d.ders}>
                      <span className="sm:hidden">{shortSubjectName(d.ders)}</span>
                      <span className="hidden sm:inline">{d.ders}</span>
                    </td>
                    {duzeyler.map((n) => {
                      const a = atama(d.anahtar, n);
                      const bu = haftada(d.anahtar, n);
                      const top = idare.filter((k) => k.ders_anahtar === d.anahtar && k.sinif_duzeyi === n).length;
                      const secili = suz?.anahtar === d.anahtar && suz.duzey === n;
                      return (
                        <td key={n} className="p-0.5">
                          {!a ? (
                            <span className="grid place-items-center min-h-[2.5rem] rounded-lg text-subtle" title="Bu derse bu düzeyde giren öğretmen yok">
                              —
                            </span>
                          ) : (
                            <button
                              type="button"
                              aria-pressed={secili}
                              onClick={() => setSuz(secili ? null : { anahtar: d.anahtar, duzey: n, ders: d.ders })}
                              title={`${a.ogretmenler.map((t) => t.ad).join(', ')} · toplam ${top} plan`}
                              className={cx(
                                'w-full min-h-[2.5rem] rounded-lg border px-2 flex flex-col items-center justify-center leading-tight transition-[transform,background-color] duration-200 active:scale-[.97] focus-visible:outline-2 focus-visible:outline-brand',
                                bu.length ? 'bg-success-soft border-success/30 text-success-fg' : 'bg-warning-soft border-warning/30 text-warning-fg',
                                secili && 'ring-2 ring-brand'
                              )}
                            >
                              <span className="font-semibold">{bu.length ? '✓ var' : 'Eksik'}</span>
                              <span className="hidden sm:block text-3xs opacity-80 tabular-nums">
                                {top} plan · {a.ogretmenler.length} öğr.
                              </span>
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">Kurumda ders ataması yok. Kişiler › Sınıflar ve dersler’den öğretmenlere ders atayın (atama yoksa öğretmenin branşı ve sınıf yetkisi kullanılır).</p>
        )}
      </Panel>

      <Panel
        title="Gönderilen planlar"
        icon={Inbox}
        tone="info"
        className="border-t-[3px] border-t-info"
        actions={
          suz ? (
            <button type="button" className="ui-link text-xs" onClick={() => setSuz(null)}>
              {suz.duzey}. sınıf {suz.ders} · süzgeci kaldır
            </button>
          ) : (
            <span className="text-xs text-muted tabular-nums">{idare.length} plan</span>
          )
        }
      >
        {liste.length ? (
          <>
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-xs table-fixed min-w-[42rem]">
                <colgroup>
                  <col className="w-[11%]" />
                  <col className="w-[15%]" />
                  <col className="w-[7%]" />
                  <col className="w-[32%]" />
                  <col className="w-[15%]" />
                  <col className="w-[9%]" />
                  <col className="w-[11%]" />
                </colgroup>
                <thead>
                  <tr className="text-left text-muted">
                    {['Hafta', 'Ders', 'Sınıf', 'Plan', 'Öğretmenler', 'Yükleyen', ''].map((h, i) => (
                      <th key={i} className="font-semibold pb-1.5 pr-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {sayfa.visible.map((k) => {
                    const al = atama(k.ders_anahtar, k.sinif_duzeyi)?.ogretmenler || [];
                    const d = planDurumu(dagitim.bugun, k.hafta_bas, k.hafta_bit);
                    return (
                      <tr key={k.id}>
                        <td className="py-1.5 pr-2 tabular-nums">
                          <span className={cx('ui-chip !px-1.5', d === 'bu' ? 'ui-chip-brand' : 'ui-chip-neutral')} title={tarihAraligiYazi(k.hafta_bas, k.hafta_bit)}>
                            {haftaYazi(dagitim.yil_bas, k.hafta_bas, k.hafta_bit).replace(' hafta', '')}
                          </span>
                        </td>
                        <td className="py-1.5 pr-2 truncate text-fg" title={k.ders}>
                          {k.ders}
                        </td>
                        <td className="py-1.5 pr-2 tabular-nums">{k.sinif_duzeyi}.</td>
                        <td className="py-1.5 pr-2 truncate text-fg-2" title={`${k.dosya_adi} · ${(k.ozet.ciktilar || []).map((c) => c.ad).join(' · ')}`}>
                          {k.ozet.kisa || k.dosya_adi}
                        </td>
                        <td className="py-1.5 pr-2 truncate text-fg-2" title={al.map((t) => t.ad).join(', ') || 'Öğretmen yok'}>
                          {al.length ? al.map((t) => basHarf(t.ad)).join(' ') : '—'}
                        </td>
                        <td className="py-1.5 pr-2 truncate text-muted" title={k.yukleyen_ad}>
                          {k.yukleyen_ad ? basHarf(k.yukleyen_ad) : '—'}
                        </td>
                        <td className="py-1.5 text-right whitespace-nowrap">
                          <button type="button" className="ui-btn-mini" aria-label="Planı aç" title="Aç" onClick={() => onAc(k.id)}>
                            <Eye />
                          </button>
                          {dagitim.yazar && (
                            <button type="button" className="ui-btn-mini ui-btn-mini-danger" aria-label="Planı kaldır" title="Kaldır" onClick={() => void kaldir(k)}>
                              <Trash2 />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ShowMoreBar id="haftam-dagitim-more" remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} />
          </>
        ) : (
          <p className="text-sm text-muted text-center py-4">{suz ? 'Bu ders ve düzeye henüz plan gönderilmedi.' : 'Henüz plan gönderilmedi. “Toplu yükle” ile başlayın.'}</p>
        )}
      </Panel>
    </div>
  );
};

export default PlanDagitimi;
