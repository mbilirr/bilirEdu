// ============================================================================
// Aşama 430: Haftam ortak parçaları — sor / tahtaya yaz / söyle kutuları, adım satırı, ders bölümü (giriş, işleniş,
// kapanış), not kutusu, ders rengi. Renkler haftam.css'teki sınıf paletinden (sayfa sınıfta tahtaya yansıtılır).
// ============================================================================
import React from 'react';
import { BookOpen, FileQuestion, FileText, Gamepad2, Image, Lightbulb, Link2, ListChecks, MessageCircleQuestion, NotebookPen, PenLine, Quote, Target, UsersRound, Video } from 'lucide-react';
import { cx } from '../../ui/kit';
import type { Adim, Ders, Evre, Kaynak } from '../../../lib/dersPlani/okuyucu';
import { adimMetni, destekZengin } from '../../../lib/dersPlani/rehber';
import './haftam.css';

export const BTN = 'ui-btn ui-btn-sm h-8 justify-center text-xs';
export const EVRE_TON = ['hf-evre-0', 'hf-evre-1', 'hf-evre-2'];

export const KAYNAK_IKON: Record<Kaynak['tur'], React.ComponentType<{ className?: string }>> = {
  video: Video,
  gorsel: Image,
  oyun: Gamepad2,
  quiz: FileQuestion,
  calisma: FileText,
  etkinlik: ListChecks,
  kitap: BookOpen,
  foy: NotebookPen,
  link: Link2,
};
export const KAYNAK_AD: Record<Kaynak['tur'], string> = {
  video: 'Video',
  gorsel: 'Görsel',
  oyun: 'Oyun',
  quiz: 'Quiz',
  calisma: 'Çalışma kâğıdı',
  etkinlik: 'Etkinlik',
  kitap: 'Kitap',
  foy: 'Föy',
  link: 'Bağlantı',
};

/** Dersin rengi (kart şeridi, bu hafta çerçevesi, ilerleme çubuğu) */
const DERS_RENK: Array<[RegExp, string]> = [
  [/fen|fizik|kimya|biyoloji/i, '--hf-fen'],
  [/türkçe|edebiyat/i, '--hf-turkce'],
  [/matematik|geometri/i, '--hf-matematik'],
  [/sosyal|inkılap|tarih|coğrafya/i, '--hf-sosyal'],
  [/ingilizce|almanca|arapça/i, '--hf-ingilizce'],
  [/din/i, '--hf-din'],
];
export const dersRengi = (d?: string): React.CSSProperties =>
  ({ ['--hf-ders' as string]: `var(${(DERS_RENK.find(([re]) => re.test(d || '')) || [null, '--hf-diger'])[1]})` }) as React.CSSProperties;

/** Kutucuk: sınıfa sor / tahtaya yaz / söyle-tamamlat / kitap */
export const Kutu: React.FC<{ tur: 'sor' | 'tahta' | 'soyle' | 'sayfa'; children: React.ReactNode; buyuk?: boolean }> = ({ tur, children, buyuk }) => {
  const t = {
    sor: { Icon: MessageCircleQuestion, ad: 'Sınıfa sor', c: 'hf-sor text-fg' },
    tahta: { Icon: PenLine, ad: 'Tahtaya yaz', c: 'hf-tahta' },
    soyle: { Icon: Quote, ad: 'Söyle / tamamlat', c: 'hf-soyle text-fg' },
    sayfa: { Icon: BookOpen, ad: 'Kitap', c: 'hf-kitap text-fg' },
  }[tur];
  return (
    <div className={cx('rounded-xl border px-3 py-2', t.c)}>
      <div className="hf-ad flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider">
        <t.Icon className="w-3.5 h-3.5" /> {t.ad}
      </div>
      <div className={cx('mt-0.5 font-medium leading-snug', buyuk ? 'text-xl sm:text-3xl' : 'text-sm')}>{children}</div>
    </div>
  );
};

export const AdimSatiri: React.FC<{ a: Adim; no: number }> = ({ a, no }) => (
  <li className="grid grid-cols-[1.5rem_1fr] gap-2.5">
    <span className="mt-0.5 grid place-items-center w-6 h-6 rounded-full bg-surface-2 text-2xs font-semibold tabular-nums text-fg-2">{no}</span>
    <div className="min-w-0 space-y-1.5">
      <p className="text-sm text-fg leading-relaxed">
        {adimMetni(a)}
        {a.sayfa.map((p) => (
          <span key={p} className="ui-chip ui-chip-neutral ml-1.5 align-middle">
            <BookOpen className="w-3 h-3" />s. {p}
          </span>
        ))}
        {a.gruplama && (
          <span className="ui-chip ui-chip-info ml-1.5 align-middle">
            <UsersRound className="w-3 h-3" />
            Grup
          </span>
        )}
      </p>
      {(a.sor.length > 0 || a.tahta.length > 0) && (
        <div className="grid gap-1.5 sm:grid-cols-2">
          {a.sor.map((s) => (
            <Kutu key={s} tur="sor">
              “{s}”
            </Kutu>
          ))}
          {a.tahta.length > 0 && <Kutu tur="tahta">{a.tahta.join('  ·  ')}</Kutu>}
        </div>
      )}
      {a.alinti.length > 0 && a.sor.length === 0 && <Kutu tur="soyle">“{a.alinti.join('” · “')}”</Kutu>}
      {a.cevap && <p className="text-xs text-success-fg leading-snug">Beklenen cevap: {a.cevap}</p>}
    </div>
  </li>
);

export const Not: React.FC<{
  ton: 'warning' | 'success' | 'info' | 'danger';
  ad: string;
  Icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  ek?: React.ReactNode;
}> = ({ ton, ad, Icon, children, ek }) => (
  <div className={cx('rounded-xl px-3 py-2 text-sm', { warning: 'bg-warning-soft', success: 'bg-success-soft', info: 'bg-info-soft', danger: 'bg-danger-soft' }[ton])}>
    <div className={cx('flex items-center gap-1.5 text-xs font-semibold', { warning: 'text-warning-fg', success: 'text-success-fg', info: 'text-info-fg', danger: 'text-danger-fg' }[ton])}>
      <Icon className="w-3.5 h-3.5" /> {ad} {ek && <span className="ml-auto font-medium">{ek}</span>}
    </div>
    <p className="mt-0.5 text-fg leading-relaxed">{children}</p>
  </div>
);

/** Ders bölümü (Giriş / İşleniş / Kapanış …): renkli şerit, numaralı adımlar, beklenen öğrenci davranışı */
export const EvreBlok: React.FC<{ e: Evre; i: number; ders: Ders; basNo: number }> = ({ e, i, ders, basNo }) => {
  const dz = destekZengin(ders);
  return (
    <section className="relative pl-5">
      <span className={cx('absolute left-0 top-1.5 bottom-0 w-1 rounded-full', EVRE_TON[i % 3])} aria-hidden="true" />
      <header className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className={cx('text-xs font-bold uppercase tracking-wider', `hf-evre-ad-${i % 3}`)}>{e.ad || `Bölüm ${i + 1}`}</span>
        {e.bas != null && e.bit != null && (
          <span className="text-xs tabular-nums text-muted">
            {e.bas}–{e.bit}. dk · {e.bit - e.bas} dk
          </span>
        )}
      </header>
      {e.baslik && <h3 className="text-base font-semibold text-fg mt-0.5">{e.baslik}</h3>}
      <ol className="mt-2.5 space-y-3">
        {e.adimlar.map((a, n) => (
          <AdimSatiri key={n} a={a} no={basNo + n} />
        ))}
      </ol>
      {e.ogrenci && (
        <div className="mt-3 rounded-xl border border-dashed border-line-strong px-3 py-2">
          <div className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted">
            <Target className="w-3.5 h-3.5" /> Bu bölümün sonunda öğrenci
          </div>
          <p className="text-sm text-fg-2 mt-0.5 leading-relaxed">{e.ogrenci}</p>
        </div>
      )}
      {dz.evre === e.ad && (dz.destek || dz.zengin) && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {dz.destek && (
            <Not ton="warning" Icon={UsersRound} ad="Destekleme · zorlanana">
              {dz.destek}
            </Not>
          )}
          {dz.zengin && (
            <Not ton="success" Icon={Lightbulb} ad="Zenginleştirme · hızlı bitirene">
              {dz.zengin}
            </Not>
          )}
        </div>
      )}
    </section>
  );
};
