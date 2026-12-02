// ============================================================================
// Aşama 466: ÖĞRENCİNİN CEVAPLARI (Deneme › Sonuçlar listesinde öğrenci adına tıklayınca)
// Karneye gitmeden öğrencinin işaretlediği cevaplar doğru cevaplarla soru soru görülür (öğrencinin kitapçığındaki
// numara sırasıyla, kâğıtla karşılaştırılabilsin). Öğrenci kitapçık türünü yanlış işaretlediyse burada düzeltilir:
// kitapçık OTURUMA göredir (sözel ve sayısal ayrı seçilir); her oturumda her kitapçık için "bu kitapçık olsaydı" doğru
// sayısı gösterilir; yeni kitapçık seçilip kaydedilince cevaplar
// yeniden sıralanır, puan ve bütün sıralama yeniden hesaplanır (TXT yeniden yüklenmez).
// Yalnız açılınca yüklenir (lazyNamed); hesap bellekte, sorgu yok.
// ============================================================================
import React, { useMemo, useState } from 'react';
import { ListChecks } from 'lucide-react';
import { Modal, cx } from '../ui/kit';
import type { DenemeResult } from '../../services/denemeService';
import { fmtNet, fmtScore, kitapcikEtiketi, type ExamQuestions, type ExamSubject, type ScoringSettings } from '../../lib/deneme/lgs';
import { cevapCizelgesi, kitapcikDegistir, kitapcikSecenekleri, type KitapcikSecenegi } from '../../lib/deneme/kitapcikDegistir';

const durumCls = (d: 'D' | 'Y' | 'B') =>
  d === 'D' ? 'bg-success text-white border-success' : d === 'Y' ? 'bg-danger text-white border-danger' : 'bg-surface-2 text-muted border-line';

export const CevapPaneli: React.FC<{
  open: boolean;
  onClose: () => void;
  result: DenemeResult | null;
  subjects: ExamSubject[];
  questions: ExamQuestions;
  scoring: ScoringSettings;
  /** salt okunur (Rehberlik vb.): kitapçık değiştirilemez */
  readOnly: boolean;
  busy: boolean;
  /** Aşama 466: oturum → kitapçık (bütün oturumlar; değişmeyen de gönderilir) */
  onKitapcik: (r: DenemeResult, degisim: Record<string, string>) => void;
}> = ({ open, onClose, result, subjects, questions, scoring, readOnly, busy, onKitapcik }) => {
  const oturumlar = useMemo(() => (result ? kitapcikSecenekleri(result, subjects, questions, scoring) : []), [result, subjects, questions, scoring]);
  const cizelge = useMemo(() => (result ? cevapCizelgesi(result, subjects, questions) : []), [result, subjects, questions]);
  const kayitli = useMemo(() => Object.fromEntries(oturumlar.map((o) => [o.oturum, o.kitap as string])), [oturumlar]);
  const [secili, setSecili] = useState<Record<string, string>>(kayitli);
  // Başka öğrenci açılınca ya da kaydedilince seçim öğrencinin kayıtlı kitapçıklarına döner
  const anahtar = `${result?.id}|${JSON.stringify(kayitli)}`;
  const [sonAnahtar, setSonAnahtar] = useState(anahtar);
  if (sonAnahtar !== anahtar) {
    setSonAnahtar(anahtar);
    setSecili(kayitli);
  }
  const degisti = oturumlar.some((o) => secili[o.oturum] && secili[o.oturum] !== o.kitap);
  // Seçilen kitapçıklarla puan önizlemesi (yalnız seçim değişince; bellekte)
  const onizleme = useMemo(() => {
    if (!result || !degisti) return null;
    try {
      return kitapcikDegistir(result, secili, subjects, questions, scoring);
    } catch {
      return null;
    }
  }, [result, degisti, secili, subjects, questions, scoring]);
  if (!result) return null;

  const rank = result.stats.rank?.overall;
  const tekOturum = oturumlar.length < 2;

  return (
    <Modal
      open={open}
      onClose={onClose}
      id="deneme-cevap-paneli"
      icon={ListChecks}
      size="lg"
      title={result.studentName}
      description={[result.className, result.optik?.number ? `No ${result.optik.number}` : ''].filter(Boolean).join(' · ') || undefined}
    >
      <div className="space-y-5">
        {/* Özet */}
        <div className="flex flex-wrap gap-1.5 text-xs">
          <span className="ui-chip ui-chip-neutral tabular-nums">{kitapcikEtiketi(result, true) || 'A'} kitapçığı</span>
          <span className="ui-chip ui-chip-neutral tabular-nums">Net {fmtNet(result.totalNet)}</span>
          <span className="ui-chip ui-chip-neutral tabular-nums">Puan {fmtScore(result.score)}</span>
          {rank ? <span className="ui-chip ui-chip-neutral tabular-nums">Kurum sırası {rank}</span> : null}
          {result.stats.bookletGuessed && <span className="ui-chip ui-chip-warning">Kitapçık tahmin edildi</span>}
        </div>

        {/* Kitapçık: oturum oturum (sözel ve sayısal ayrı) */}
        <section aria-labelledby="cp-kitapcik">
          <p id="cp-kitapcik" className="ui-eyebrow mb-1.5">
            Kitapçık{tekOturum ? '' : ' (oturuma göre)'}
          </p>
          <div className="space-y-3">
            {oturumlar.map((o) => {
              const iyi = o.secenekler.filter((s) => !s.hata).reduce<KitapcikSecenegi | null>((a, b) => (!a || b.d > a.d ? b : a), null);
              const kayitliS = o.secenekler.find((s) => s.kitap === o.kitap);
              const supheli = !!(iyi && kayitliS && iyi.kitap !== o.kitap && iyi.d - kayitliS.d >= 3);
              return (
                <div key={o.oturum} id={`cp-oturum-${o.oturum}`}>
                  {!tekOturum && <p className="mb-1 text-xs font-semibold text-fg">{o.ad}</p>}
                  {supheli && iyi && (
                    <p role="status" className="mb-1.5 rounded-xl border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning-fg">
                      {tekOturum ? '' : `${o.ad}: `}
                      {iyi.kitap} kitapçığıyla {iyi.d - (kayitliS?.d || 0)} doğru daha çıkıyor. Öğrenci kitapçık türünü yanlış işaretlemiş olabilir.
                    </p>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="radiogroup" aria-label={`${o.ad} kitapçığı`}>
                    {o.secenekler.map((s) => (
                      <button
                        key={s.kitap}
                        type="button"
                        role="radio"
                        aria-checked={secili[o.oturum] === s.kitap}
                        disabled={readOnly || busy || !!s.hata}
                        title={s.hata || `${o.ad} ${s.kitap} kitapçığı olsaydı: ${s.d} doğru, ${s.y} yanlış, net ${fmtNet(s.net)}`}
                        onClick={() => setSecili((x) => ({ ...x, [o.oturum]: s.kitap }))}
                        className="ui-secim h-auto flex-col items-start gap-0 py-1.5 text-left disabled:opacity-100 disabled:cursor-default"
                      >
                        <span className="flex w-full items-center justify-between gap-1">
                          <b className="text-sm">{s.kitap}</b>
                          {s.kitap === o.kitap && <span className="text-3xs font-semibold opacity-80">kayıtlı</span>}
                        </span>
                        <span className="text-2xs font-medium tabular-nums opacity-90">{s.hata ? 'hesaplanamadı' : `${s.d} doğru · net ${fmtNet(s.net)}`}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          {!readOnly && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted" aria-live="polite">
                {degisti && onizleme
                  ? `Puan ${fmtScore(result.score)} → ${fmtScore(onizleme.score)}; sıralama yeniden hesaplanır.`
                  : tekOturum
                    ? 'Kayıtlı kitapçık yanlışsa doğrusunu seçip kaydedin.'
                    : 'Sözel ve sayısal ayrı seçilir; yanlış olan oturumun kitapçığını seçip kaydedin.'}
              </p>
              <button
                type="button"
                id="cp-kitapcik-kaydet"
                className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32 justify-center text-xs"
                disabled={!degisti || busy}
                onClick={() => onKitapcik(result, secili)}
              >
                {busy ? 'Kaydediliyor…' : 'Kitapçığı değiştir'}
              </button>
            </div>
          )}
        </section>

        {/* Cevap çizelgesi */}
        <section aria-labelledby="cp-cizelge">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <p id="cp-cizelge" className="ui-eyebrow">
              Cevaplar (kitapçık sırasıyla)
            </p>
            <div className="flex flex-wrap items-center gap-2.5 text-2xs text-muted">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded bg-success" /> Doğru
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded bg-danger" /> Yanlış
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded border border-line bg-surface-2" /> Boş
              </span>
            </div>
          </div>
          <p className="mb-2 text-2xs text-muted">Kutudaki harf öğrencinin cevabı; altındaki harf doğru cevap.</p>
          <div className="space-y-3">
            {cizelge.map(({ ders, kitap, sorular }) => {
              const st = result.stats.subjects?.[ders.key];
              return (
                <div key={ders.key}>
                  <p className="mb-1 text-xs">
                    <b className="text-fg">{ders.name}</b>
                    <span className="text-muted"> · {kitap} kitapçığı</span>
                    {st && (
                      <span className="text-muted tabular-nums">
                        {' '}
                        · D {st.d} · Y {st.y} · B {st.b} · Net {fmtNet(st.net)}
                      </span>
                    )}
                  </p>
                  {/* 10'arlı ızgara: telefonda 10, genişte 20 sütun (20 soruluk ders tek satır, kutular hizalı) */}
                  <ol className="grid grid-cols-10 sm:grid-cols-20 gap-y-1" aria-label={`${ders.name} cevapları`}>
                    {sorular.map((q) => {
                      const iptal = q.dogru === 'X';
                      return (
                        <li
                          key={q.aNo}
                          className="flex min-w-0 flex-col items-center"
                          title={`${q.no}. soru${kitap !== 'A' ? ` (A kitapçığında ${q.aNo})` : ''} · öğrenci ${q.verilen === '*' ? 'birden çok işaret' : q.verilen || 'boş'} · doğru ${iptal ? 'iptal' : q.dogru || '-'}`}
                        >
                          <span className="text-3xs text-muted tabular-nums">{q.no}</span>
                          <span className={cx('flex h-7 w-7 items-center justify-center rounded-lg border text-xs font-black', durumCls(q.durum))}>{iptal ? '\u2713' : q.verilen || '·'}</span>
                          <span className={cx('text-3xs font-semibold', q.durum === 'D' ? 'text-transparent' : 'text-fg-2')} aria-hidden={q.durum === 'D'}>
                            {iptal ? 'iptal' : q.dogru || '-'}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </Modal>
  );
};
