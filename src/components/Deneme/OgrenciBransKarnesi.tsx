import React, { useMemo } from 'react';
import { CalendarPlus, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { cx } from '../ui/kit';
import type { BankRow, DenemeExam, DenemeResult } from '../../services/denemeService';
import { fmtNet } from '../../lib/deneme/lgs';
import { LEVEL_INFO, levelOf } from '../../lib/deneme/analiz';
import { dateTr, examShort } from '../../lib/deneme/karneModel';
import type { KazRow, StudySuggestion } from '../../lib/deneme/kazanimKarne';
import { BASARI_ESIK, SINIF_ALTI_FARK, adimBasari, alanGruplari, bransKarneData, dersOgretmenOzeti, ozetAltYazi, ozetSatiri, sinifOrtAnahtari, soruNumaralari, type BransIsiHucre, type BransKarneData } from '../../lib/deneme/ogrenciBransKarne';
import { DersAd, Fark, Gidis, IsiDaire, KBolum, KNot, KT, LV_CHIP, SeviyeCubuk, SeviyeLejant, Yuzde, dersRgb } from './KarneTasarim';

// ============================================================================
// Aşama 741: ÖĞRENCİ BRANŞ KARNESİ — ekran (taslaklar/brans-karnesi/brans-karnesi-v2.html, Mustafa onayı 17 Ara)
// A+C düzeni: üstte özet, değerlendirme, Başardıkların, 3 adım, haftanın planı; altta (PDF'te 2. sayfa)
// kazanım takibi ve kazanım ısı haritası. Veri ve PDF ile aynı kaynak: lib/deneme/ogrenciBransKarne.ts.
// Renk: karne B paleti (628) — yeşil iyi, mandalina dikkat; ders renkleri karneRenk.ts (Matematik lacivert, 741).
// Telefon/tablet: ızgaralar tek/iki/dört sütuna iner, tablolar yatay kayar, dokunma alanları ortak düğmelerden.
// HIZ: hesap tek useMemo; ek okuma yok (sınıf ortalaması için sınıf sonuçları üst bileşenden gelir).
// ============================================================================

const TrendSimge: React.FC<{ t: KazRow['trend'] }> = ({ t }) =>
  t === 'up' ? (
    <TrendingUp className="inline h-3.5 w-3.5 text-success-fg" aria-label="Yükseliyor" />
  ) : t === 'down' ? (
    <TrendingDown className="inline h-3.5 w-3.5 text-warning-fg" aria-label="Düşüyor" />
  ) : t === 'flat' ? (
    <Minus className="inline h-3.5 w-3.5 text-muted" aria-label="Sabit" />
  ) : null;

const IsiHucre: React.FC<{ v: BransIsiHucre; title: string }> = ({ v, title }) =>
  v === 'girmedi' ? (
    <span className="kb-hucre girmedi mx-auto" title={title}>
      G
    </span>
  ) : (
    <IsiDaire v={v} title={title} />
  );

const Eyebrow: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => <p className={cx('ui-eyebrow', className)}>{children}</p>;

export const OgrenciBransKarnesiView: React.FC<{
  exams: DenemeExam[];
  /** yalnız öğrencinin girdiği denemelerin sonuçları */
  results: DenemeResult[];
  subs: Parameters<typeof bransKarneData>[0]['subs'];
  bank?: BankRow[] | null;
  /** sınıf ortalaması için (verilmezse çizgi çıkmaz) */
  sinifSonuclari?: DenemeResult[] | null;
  /** Öğretmen: haftanın planını öğrencinin Haftalık Plan'ına aktarır (mevcut PlanaAktarModal) */
  onTransfer?: (list: StudySuggestion[]) => void;
}> = ({ exams, results, subs, bank, sinifSonuclari, onTransfer }) => {
  const d: BransKarneData | null = useMemo(() => bransKarneData({ exams, results, subs, bank, sinifSonuclari }), [exams, results, subs, bank, sinifSonuclari]);
  if (!d) return <p className="text-sm text-muted">Seçilen branşlarda deneme sonucu yok.</p>;
  const renkOf = (key: string) => dersRgb(key, Math.max(0, d.subs.findIndex((s) => s.key === key)));
  const adimKeys = new Set(d.adimlar.map((a) => a.row.key));
  const sinifVar = d.sinifOrt.size > 0;
  const girmediVar = d.isi.some((h) => h.girmedi.some(Boolean));

  return (
    <div className="space-y-3" id="brans-karnesi">
      {/* ---------------------------------------------------------------- Özet + değerlendirme */}
      <KBolum baslik="Branş Özeti" aciklama={`${d.exams.length} deneme · ${dateTr(d.exams[0].examDate)} – ${dateTr(d.exams[d.exams.length - 1].examDate)}`}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {d.ozet.map((o) => (
            <div key={o.subject.key} className="grid grid-cols-[1fr_auto] items-end gap-x-3 rounded-xl border border-line bg-surface p-3">
              <div className="min-w-0">
                <DersAd ad={o.subject.name} renk={renkOf(o.subject.key)} className="text-xs" />
                <p className="mt-1 text-2xl font-bold leading-tight tracking-tight tabular-nums text-fg">
                  {fmtNet(o.son)} <span className="text-xs font-medium text-muted">net / {o.subject.count}</span>
                </p>
                <p className="text-xs">
                  {o.degisim === null ? <span className="text-muted">tek deneme</span> : <Fark v={o.degisim} bicim={fmtNet} ok={false} />}
                  {o.degisim !== null && <span className="text-muted"> son denemeye göre</span>}
                </p>
                {/* Aşama 763: seçilen denemelere göre (Son 3 / Son 5 / Seçerek değişince değişir) */}
                {o.denemeSayisi >= 2 && (
                  <p className="text-xs text-muted" title="Seçilen denemelerde ortalama net ve ilk denemeden son denemeye değişim">
                    {ozetAltYazi(o)}
                  </p>
                )}
              </div>
              <Gidis degerler={o.netler} renk={renkOf(o.subject.key)} min={0} max={o.subject.count} genislik={96} />
            </div>
          ))}
        </div>
        <p className="rounded-xl bg-success-soft px-3 py-2.5 text-sm leading-relaxed text-fg">
          {d.mesaj.map((p, i) =>
            p.b ? (
              <b key={i} className="text-success-fg">
                {p.t}
              </b>
            ) : (
              <React.Fragment key={i}>{p.t}</React.Fragment>
            )
          )}
        </p>
      </KBolum>

      {/* ---------------------------------------------------------------- Başardıkların + 3 adım */}
      <KBolum>
        <div>
          <Eyebrow>Başardıkların · seçilen {d.exams.length} denemede %{BASARI_ESIK} ve üstü</Eyebrow>
          {d.basardiklar.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {d.basardiklar.map((b) => (
                <span key={`${b.subject.key}|${b.row.key}`} className="ui-chip ui-chip-success max-w-full" title={`${b.subject.name} · ${b.row.label}`}>
                  <span className="truncate sm:max-w-[22rem]">{b.row.short}</span> · %{b.rate}
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted">Seçilen denemelerde henüz %{BASARI_ESIK} ve üstüne çıkan kazanım yok.</p>
          )}
        </div>
        <div>
          <Eyebrow>Önce bunlara çalış · {d.adimlar.length} adım (soru ağırlığı × eksik)</Eyebrow>
          {d.adimlar.length ? (
            <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
              {d.adimlar.map((a, i) => {
                const sorular = soruNumaralari(a.row, d.exams, 3);
                return (
                  <div key={a.row.key} className="rounded-xl border border-line bg-surface p-3">
                    <p className="text-2xs font-bold uppercase tracking-wide text-warning-fg">
                      {i + 1}. adım · {a.subject.name}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-fg" title={a.row.label}>
                      {a.row.short}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Seçilen denemelerde <b className="text-fg">{adimBasari(a.row)}</b>. {sorular && <>Sorular: {sorular}. </>}Bu hafta <b className="text-fg">{a.questions} soru</b>; %70'e ulaşınca sonraki adıma geç.
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-1 text-xs text-success-fg">Seçilen denemelerde puan kaybettiren eksik kazanım bulunmadı.</p>
          )}
        </div>
      </KBolum>

      {/* ---------------------------------------------------------------- Haftanın planı */}
      {d.oneriler.length > 0 && (
        <KBolum
          baslik="Bu Haftanın Planı"
          aciklama="Öncelik sırasından üretildi · her kazanımın sorusu haftaya bölündü"
          sag={
            onTransfer ? (
              <button type="button" id="brans-plana-aktar" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => onTransfer(d.oneriler)}>
                <CalendarPlus /> Plana aktar
              </button>
            ) : undefined
          }
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
            {d.plan.map((g) => (
              <div key={g.gun} className="flex min-h-24 flex-col gap-1.5 rounded-xl border border-line bg-surface p-2">
                <p className="text-2xs font-bold uppercase tracking-wide text-muted">{g.gun}</p>
                {g.tekrar ? (
                  <p className="rounded-lg bg-surface-2 px-2 py-1 text-2xs leading-snug text-fg-2">Haftanın yanlışlarını tekrar et</p>
                ) : g.oturumlar.length ? (
                  g.oturumlar.map((o, i) => (
                    <p key={i} className={cx('rounded-r-lg border-l-[3px] bg-surface-2 px-2 py-1 text-2xs leading-snug text-fg', adimKeys.has(o.row.key) ? 'border-warning' : 'border-success')} title={o.row.label}>
                      <span className="line-clamp-3">{o.row.short}</span>
                      <span className="block text-muted">
                        {o.soru} soru · {o.subject.short}
                      </span>
                    </p>
                  ))
                ) : (
                  <p className="text-2xs text-subtle">—</p>
                )}
              </div>
            ))}
          </div>
        </KBolum>
      )}

      <p className="py-1 text-center text-2xs font-semibold uppercase tracking-widest text-subtle" aria-hidden>
        Ayrıntı · PDF'te 2. sayfa
      </p>

      {/* ---------------------------------------------------------------- Kazanım takibi */}
      {d.tracking.map((st) => {
        const rows = st.rows.filter((r) => r.status !== 'sorulmadi');
        if (!rows.length) return null;
        return (
          <KBolum
            key={st.subject.key}
            tablo
            baslik={<DersAd ad={`${st.subject.name} · Kazanım Takibi`} renk={renkOf(st.subject.key)} />}
            aciklama={`Doğru oranı (girmediği oturum sayılmaz)${sinifVar ? ' · çizgi: sınıf ortalaması' : ''} · soru numaraları öğrencinin kitapçığına göre`}
          >
            <p className="px-4 pb-2 text-xs text-fg-2">{ozetSatiri(dersOgretmenOzeti(rows, d.sinifOrt, st.subject.key), sinifVar)}</p>
            <table className={cx(KT.tablo, 'min-w-[36rem]')}>
              <thead className={KT.bas}>
                <tr>
                  <th className={cx(KT.th, 'min-w-[14rem] md:w-[38%]')}>Kazanım</th>
                  <th className={cx(KT.th, 'hidden md:table-cell')}>Sorular</th>
                  <th className={KT.thc}>Başarı</th>
                  {sinifVar && <th className={cx(KT.thc, 'hidden sm:table-cell')}>Sınıf</th>}
                  <th className={cx(KT.th, 'w-1/4')} />
                  <th className={KT.thc}>Durum</th>
                </tr>
              </thead>
              {alanGruplari(rows).map((g) => (
                <tbody key={g.alan || '-'} className={KT.govde}>
                  {/* Aşama 763: öğrenme alanı başlığı (Türkçe Okuma / Yazma …) */}
                  {g.alan && (
                    <tr className="bg-surface-2/60">
                      <td colSpan={sinifVar ? 6 : 5} className="px-3 py-1.5 text-xs font-semibold text-fg">
                        {g.alan} <span className="font-normal text-muted">· {g.rows.length} kazanım · başarı %{g.rate}</span>
                      </td>
                    </tr>
                  )}
                  {g.rows.map((r) => {
                    const so = d.sinifOrt.get(sinifOrtAnahtari(st.subject.key, r.key));
                    const lv = levelOf(r.rate);
                    const alti = so !== undefined && r.rate <= so - SINIF_ALTI_FARK;
                    return (
                      <tr key={r.key} className={KT.satir}>
                        <td className={cx(KT.td, 'text-fg')} title={r.label}>
                          <span className="line-clamp-2">
                            {r.short}
                            {r.fewData && (
                              <span className="text-muted" title="3'ten az soru: sonuç kesin değil">
                                {' '}
                                (*)
                              </span>
                            )}
                          </span>
                        </td>
                        <td className={cx(KT.td, 'hidden max-w-[13rem] text-2xs leading-snug text-muted md:table-cell')}>{soruNumaralari(r, d.exams) || '—'}</td>
                        <td className={cx(KT.tdc, 'whitespace-nowrap')}>
                          <Yuzde v={r.rate} /> <TrendSimge t={r.trend} />
                        </td>
                        {sinifVar && (
                          <td className={cx(KT.tdc, 'hidden whitespace-nowrap text-xs sm:table-cell', alti ? 'font-semibold text-warning-fg' : 'text-muted')} title={alti ? `Sınıf ortalamasının ${SINIF_ALTI_FARK}+ puan altında` : undefined}>
                            {so === undefined ? '—' : `%${so}`}
                          </td>
                        )}
                        <td className="px-3 py-1.5">
                          <SeviyeCubuk v={r.rate} kurum={so ?? null} isaretAdi="Sınıf ort." />
                        </td>
                        <td className={KT.tdc}>
                          <span className={LV_CHIP[lv]}>{LEVEL_INFO[lv].label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </KBolum>
        );
      })}

      {/* ---------------------------------------------------------------- Kazanım ısı haritası */}
      {d.isi.length > 0 && (
        <KBolum baslik="Kazanım Isı Haritası" aciklama="Satır kazanım, sütun deneme; hücrede doğru oranı (%)">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <SeviyeLejant sorulmadi />
            {girmediVar && (
              <span className="inline-flex items-center gap-1 text-xs text-fg-2">
                <span className="kb-hucre girmedi kucuk" aria-hidden /> Girmedi (sıfır sayılmaz)
              </span>
            )}
          </div>
          {d.isi.map((h) => (
            <div key={h.subject.key} className="overflow-hidden rounded-2xl border border-line">
              <div className="flex items-center gap-2 bg-surface-2/60 px-3 py-2">
                <DersAd ad={h.subject.name} renk={renkOf(h.subject.key)} className="text-sm" />
                <span className="text-xs text-muted">{h.rows.length} kazanım</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs text-fg-2">
                  <thead className="border-b border-line text-muted">
                    <tr>
                      <th className="sticky left-0 z-10 min-w-40 bg-surface px-3 py-2 text-left font-semibold sm:min-w-56">Kazanım</th>
                      {d.exams.map((e, i) => (
                        <th key={e.id} className="min-w-14 px-1 py-2 text-center font-semibold" title={`${e.name} · ${dateTr(e.examDate)}`}>
                          <span className="block tabular-nums">D{i + 1}</span>
                          <span className="mx-auto block max-w-16 truncate text-2xs font-normal">{examShort(e)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {h.rows.map(({ row, cells }) => (
                      <tr key={row.key} className="border-b border-line/60">
                        <td className="sticky left-0 z-10 bg-surface px-3 py-1 text-fg" title={row.label}>
                          <span className="line-clamp-2">{row.short}</span>
                        </td>
                        {cells.map((c, i) => {
                          const ap = row.per[d.exams[i].id];
                          const t = c === 'girmedi' ? `${d.exams[i].name}: oturuma girmedi` : ap ? `${d.exams[i].name}: ${ap.questions.join(', ')}. sorular · D ${ap.d} Y ${ap.y} B ${ap.b}` : `${d.exams[i].name}: sorulmadı`;
                          return (
                            <td key={i} className="p-0.5 text-center">
                              <IsiHucre v={c} title={t} />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </KBolum>
      )}
      <KNot>Başarı = doğru / soru. Başarılı %70+ · Tekrar %50-69 · Takviye %30-49 · Kritik %30 altı. (*) 3'ten az soru sorulan kazanımda sonuç kesin değildir.</KNot>
    </div>
  );
};
