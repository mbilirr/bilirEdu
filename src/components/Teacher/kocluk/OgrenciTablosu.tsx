// Aşama 491: Koçluk grubu › öğrenci tablosu. Sıralama listesi DEĞİL: sınıf ve ada göre; öğrenciler birbirine değil kendi
// geçmişine ve hedefine göre gösterilir (gelişim çizgisi, son netin değişimi, hedef puana yakınlık, son 14 gün soru, uyarı).
// 50'şer; satıra tıklayınca öğrencinin ayrıntı penceresi. Telefonda satır kart olur.
// Aşama 504: "Plan" (gönderilmiş görevlerin işaretlenme oranı) ve "Hafta" (öğrencinin öz değerlendirmesi 1–5) sütunları;
// sql/504 kurulu değilse (ek yok) sütunlar hiç çizilmez, tablo eskisi gibi kalır.
// Aşama 509: öğrenci koça yazıp koç okumadıysa adın yanında "Mesaj" işareti.
import React from 'react';
import { ArrowDown, ArrowUp, Minus, UserMinus } from 'lucide-react';
import { cx } from '../../ui/kit';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import {
  bas, farkYaz, farkYonu, hedefOrani, hedefeKalan, hedefteMi, kisaAd, netDegisimi, netYaz, planOzeti, puanAdi, puanTonu, puanYaz, rozetSeviyesi, sonNet, sparkCiz, uyariAciklamasi, uyumTonu,
  type KoclukGrupEkiOgrenci, type KoclukOgrenci,
} from '../../../lib/kocluk';

const Spark: React.FC<{ net: Array<number | null> }> = ({ net }) => {
  const s = sparkCiz(net);
  if (!s.d) return <span className="text-xs text-subtle">–</span>;
  const renk = s.yon === 'yukari' ? 'stroke-success fill-success' : s.yon === 'asagi' ? 'stroke-danger fill-danger' : 'stroke-subtle fill-subtle';
  return (
    <svg width="64" height="22" viewBox="0 0 64 22" role="img" aria-label={`Son ${net.length} deneme net çizgisi`} className="shrink-0">
      <path d={s.d} fill="none" className={renk.split(' ')[0]} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      {s.son && <circle cx={s.son.x} cy={s.son.y} r="2.5" className={renk.split(' ')[1]} />}
    </svg>
  );
};

const Degisim: React.FC<{ net: Array<number | null> }> = ({ net }) => {
  const d = netDegisimi(net);
  const y = farkYonu(d);
  if (y === 'yok') return <span className="text-subtle">–</span>;
  const Ikon = y === 'yukari' ? ArrowUp : y === 'asagi' ? ArrowDown : Minus;
  return (
    <span className={cx('inline-flex items-center gap-0.5 font-semibold tabular-nums', y === 'yukari' ? 'text-success-fg' : y === 'asagi' ? 'text-danger-fg' : 'text-muted')}>
      <Ikon className="w-3 h-3" aria-hidden />
      {y === 'sabit' ? '0,0' : farkYaz(d)}
    </span>
  );
};

const Hedef: React.FC<{ o: KoclukOgrenci }> = ({ o }) => {
  const kalan = hedefeKalan(o);
  if (kalan === null) return <span className="text-subtle">{o.hedef === null ? 'Hedef yok' : '–'}</span>;
  const tamam = hedefteMi(o);
  return (
    <span className="flex flex-col gap-1 min-w-0 w-full">
      <span className="block h-1.5 rounded-full bg-surface-3 overflow-hidden" aria-hidden>
        <span className={cx('block h-full w-full origin-left rounded-full', tamam ? 'bg-success' : 'bg-brand')} style={{ transform: `scaleX(${hedefOrani(o).toFixed(3)})` }} />
      </span>
      <span className="text-xs text-muted tabular-nums truncate">
        {tamam ? 'Hedefte' : `${puanYaz(o.puan)} / ${puanYaz(o.hedef)} puan`}
      </span>
    </span>
  );
};

const Rozet: React.FC<{ o: KoclukOgrenci }> = ({ o }) => {
  const n = o.uyarilar.length;
  if (!n) return <span className="text-subtle">–</span>;
  return (
    <span className={cx('ui-chip', rozetSeviyesi(n) === 2 ? 'ui-chip-danger' : 'ui-chip-warning')} title={o.uyarilar.map(uyariAciklamasi).join(' · ')}>
      {n} uyarı
    </span>
  );
};

// Aşama 504
const TON_YAZI = { success: 'text-success-fg', warning: 'text-warning-fg', danger: 'text-danger-fg', neutral: 'text-subtle' } as const;
const Plan: React.FC<{ e: KoclukGrupEkiOgrenci | undefined }> = ({ e }) => {
  const p = planOzeti(e?.plan);
  if (p.yuzde == null) return <span className="text-subtle" title={p.ayrinti || 'Gönderilmiş plan görevi yok'}>–</span>;
  return (
    <span className={cx('font-semibold tabular-nums', TON_YAZI[uyumTonu(p.yuzde)])} title={p.ayrinti}>
      {p.etiket}
    </span>
  );
};
const Hafta: React.FC<{ e: KoclukGrupEkiOgrenci | undefined }> = ({ e }) => {
  const bu = e?.ozdeg.bu ?? null;
  const gecen = e?.ozdeg.gecen ?? null;
  const p = bu ?? gecen;
  if (p == null) return <span className="text-subtle" title="Bu ve geçen hafta öz değerlendirme yok">–</span>;
  const baslik = [bu != null ? `Bu hafta: ${bu}/5 (${puanAdi(bu)})` : 'Bu hafta yok', gecen != null ? `geçen hafta: ${gecen}/5` : 'geçen hafta yok'].join(' · ');
  return (
    <span className={cx('font-semibold tabular-nums', TON_YAZI[puanTonu(p)], bu == null && 'opacity-60')} title={baslik}>
      {p}/5
    </span>
  );
};

const Mk: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="text-xs text-muted sm:hidden">{children}</span>;

// Tailwind sınıfları sabit yazılır (derleme yalnız tam adları görür)
const KOLON_ESKI = 'sm:grid-cols-[minmax(0,2.2fr)_4.5rem_4rem_4.5rem_minmax(0,1.5fr)_5.5rem_5rem_1.75rem]';
const KOLON_EK = 'sm:grid-cols-[minmax(0,2fr)_4.5rem_3.5rem_4rem_minmax(0,1.3fr)_4.5rem_3.5rem_3.5rem_5rem_1.75rem]';

export const OgrenciTablosu: React.FC<{
  liste: KoclukOgrenci[];
  sifirla: unknown;
  soruAcik: boolean;
  denemeAcik: boolean;
  yazar: boolean;
  /** Aşama 504: öğrenci başına plan uyumu ve öz değerlendirme (sql/504 yoksa null) */
  ek?: Map<string, KoclukGrupEkiOgrenci> | null;
  planAcik?: boolean;
  onAc: (o: KoclukOgrenci) => void;
  onCikar: (o: KoclukOgrenci) => void;
}> = ({ liste, sifirla, soruAcik, denemeAcik, yazar, ek, planAcik, onAc, onCikar }) => {
  const sayfa = usePagedList(liste, sifirla);
  const ekVar = !!ek;
  const kolonlar = ekVar ? KOLON_EK : KOLON_ESKI;
  return (
    <div>
      <div className={cx('hidden sm:grid items-center gap-3 px-4 py-2 border-b border-line text-xs font-semibold text-muted', kolonlar)} role="presentation">
        <span>Öğrenci</span>
        <span>Gelişim</span>
        <span>Son net</span>
        <span>Değişim</span>
        <span>Hedef</span>
        <span>{soruAcik ? 'Soru · 14 gün' : ''}</span>
        {ekVar && <span title="Gönderilmiş plan görevlerinden yapılanların oranı (bu hafta; görev yoksa geçen hafta)">{planAcik ? 'Plan' : ''}</span>}
        {ekVar && <span title="Öğrencinin haftalık öz değerlendirmesi (1 çok zor, 5 çok iyi)">Hafta</span>}
        <span>Uyarı</span>
        <span />
      </div>
      <ul className="divide-y divide-line">
        {sayfa.visible.map((o) => (
          <li key={o.id}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => onAc(o)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onAc(o);
                }
              }}
              data-serbest="Tıklanan satır yüzeyi (öğrenci ayrıntısını açar); düğme ailesi değil"
              aria-label={`${o.ad}, ayrıntıyı aç`}
              className={cx('grid grid-cols-2 gap-x-3 gap-y-2 items-center px-4 py-2.5 cursor-pointer transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:bg-surface-2 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40', kolonlar)}
            >
              <span className="col-span-2 sm:col-span-1 flex items-center gap-2.5 min-w-0">
                <span className="grid place-items-center w-8 h-8 rounded-full bg-surface-2 text-xs font-semibold text-fg-2 shrink-0" aria-hidden>
                  {bas(o.ad)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="block text-sm font-semibold text-fg truncate" title={o.ad}>
                      {kisaAd(o.ad)}
                    </span>
                    {(ek?.get(o.id)?.mesaj_yeni ?? 0) > 0 && (
                      <span className="ui-chip ui-chip-brand shrink-0" title="Öğrenci size yazdı; açınca okundu olur">
                        Mesaj
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-muted truncate">{o.sinif || ''}</span>
                </span>
                <span className="sm:hidden">
                  <Rozet o={o} />
                </span>
              </span>
              <span className="hidden sm:block">
                <Spark net={o.net} />
              </span>
              <span className="flex flex-col sm:block text-sm font-semibold tabular-nums text-fg">
                <Mk>Son net</Mk>
                {netYaz(sonNet(o.net))}
              </span>
              <span className="flex flex-col sm:block text-xs">
                <Mk>Değişim</Mk>
                <Degisim net={o.net} />
              </span>
              <span className="col-span-2 sm:col-span-1 flex flex-col sm:block text-xs min-w-0">
                <Mk>Hedef</Mk>
                {denemeAcik ? <Hedef o={o} /> : <span className="text-subtle">–</span>}
              </span>
              <span className="flex flex-col sm:block text-sm font-semibold tabular-nums text-fg">
                <Mk>Soru · 14 gün</Mk>
                {soruAcik ? (o.soru ?? 0) : <span className="hidden">–</span>}
              </span>
              {ekVar && (
                <span className={cx('flex-col sm:block text-sm', planAcik ? 'flex' : 'hidden sm:block')}>
                  <Mk>Plan</Mk>
                  {planAcik ? <Plan e={ek?.get(o.id)} /> : null}
                </span>
              )}
              {ekVar && (
                <span className="flex flex-col sm:block text-sm">
                  <Mk>Hafta</Mk>
                  <Hafta e={ek?.get(o.id)} />
                </span>
              )}
              <span className="hidden sm:block">
                <Rozet o={o} />
              </span>
              <span className="hidden sm:flex justify-end">
                {yazar && (
                  <button
                    type="button"
                    className="ui-btn-mini ui-btn-mini-danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCikar(o);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    aria-label={`${o.ad} gruptan çıkar`}
                    title="Gruptan çıkar"
                  >
                    <UserMinus className="w-3.5 h-3.5" aria-hidden />
                  </button>
                )}
              </span>
              {yazar && (
                <span className="sm:hidden col-span-2 flex justify-end">
                  <button
                    type="button"
                    className="ui-link ui-link-danger text-xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCikar(o);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    Gruptan çıkar
                  </button>
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
      <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} id="kocluk-uye-daha" />
    </div>
  );
};
export default OgrenciTablosu;
