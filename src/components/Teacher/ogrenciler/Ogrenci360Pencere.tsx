// Aşama 618: genişlik animasyonu kaldırıldı ve transition-all → transition (animasyonda yalnız transform/opacity/renk)
// ============================================================================
// Aşama 435: ÖĞRENCİ 360° KARNESİ (idare ve rehberlik)
//  - Tek öğrenci: Öğrenciler › satırdaki karne simgesi. Dönem seçilir; kartlar veritabanındaki ogrenci_360'tan gelir.
//  - Toplu: Öğrenciler › seçilen öğrenciler › "360° karne". Karneler sırayla okunur (en çok 3 aynı anda), her öğrenci
//    yazdırmada ayrı sayfadır; tarayıcının "PDF olarak kaydet" seçeneğiyle tek PDF olur. Durdur ile kesilebilir.
//  - Kapalı bölümün kartı hiç çizilmez. Sıralama, başka öğrenci, TC ve telefon yok. Dikkat şeridi kural tabanlı.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, BookOpen, CalendarCheck, ClipboardList, FileBarChart, Gamepad2, GraduationCap, ListChecks, NotebookPen, Printer, Target } from 'lucide-react';
import { Modal, Panel, Segmented, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { trBugun } from '../../../lib/trSaat';
import { ogrenci360Oku } from '../../../services/ogrenci360Service';
import { donemAraligi, ozet360, type Donem360, type Ozet360 } from '../../../lib/ogrenci360';
import { lazyNamed } from '../../../lib/lazyLoad';

// Aşama 413: veli görüşmeleri kartı (yalnız Veli iletişimi bölümü açıkken; ayrı parça)
const VeliGorusmeleriKarti = lazyNamed(() => import('../veli/VeliGorusmeleriKarti'), 'VeliGorusmeleriKarti');

const BTN = 'ui-btn ui-btn-sm ui-btn-secondary h-8 w-28 justify-center';
const DONEMLER: Array<{ value: Donem360; label: string }> = [
  { value: 'hafta', label: 'Bu hafta' },
  { value: 'ay', label: 'Bu ay' },
  { value: 'donem', label: 'Dönem' },
  { value: 'yil', label: 'Eğitim yılı' },
];
const trTarih = (ymd: string) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(ymd)) return ymd;
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
};
const aralik = (a: string, b: string) => `${trTarih(a)} – ${trTarih(b)}`;
const sayi = (n: number | null | undefined, en = 1) => (n === null || n === undefined ? '—' : n.toLocaleString('tr-TR', { maximumFractionDigits: en }));
const kisaAd = (ad: string) => ad.trim().split(/\s+/).filter(Boolean).map((w) => w.charAt(0).toLocaleUpperCase('tr') + '.').join('');

// ----------------------------------------------------------------------------- küçük parçalar
const Kutu: React.FC<{ n: React.ReactNode; e: string; ton?: string }> = ({ n, e, ton }) => (
  <div className="rounded-lg bg-surface-2 px-2.5 py-1.5 min-w-0">
    <div className={cx('text-sm font-semibold tabular-nums', ton || 'text-fg')}>{n}</div>
    <div className="text-xs text-muted truncate">{e}</div>
  </div>
);
const Cubuk: React.FC<{ ad: string; title?: string; yuzde: number; deger: string; ton?: string }> = ({ ad, title, yuzde, deger, ton = 'bg-brand' }) => (
  <div className="grid grid-cols-[2.5rem_1fr_3.25rem] items-center gap-2 text-xs text-fg-2">
    <span className="font-semibold truncate" title={title || ad}>{ad}</span>
    <span className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
      <span className={cx('block h-full rounded-full', ton)} style={{ width: `${Math.max(0, Math.min(100, yuzde))}%` }} />
    </span>
    <span className="text-right tabular-nums text-muted">{deger}</span>
  </div>
);
const Kart: React.FC<{ baslik: string; icon: any; ek?: string; alt: React.ReactNode; children: React.ReactNode }> = ({ baslik, icon, ek, alt, children }) => (
  <Panel title={baslik} icon={icon} actions={ek ? <span className="text-xs text-muted">{ek}</span> : undefined} className="flex flex-col h-full" bodyClassName="flex flex-col gap-2.5 flex-1">
    {children}
    <div className="mt-auto pt-1 flex items-center justify-between gap-2 text-xs text-muted min-w-0">{alt}</div>
  </Panel>
);
const Buyuk: React.FC<{ v: string; e: string; ton?: string }> = ({ v, e, ton }) => (
  <div className="flex items-baseline gap-1.5">
    <span className={cx('text-2xl font-bold tracking-tight tabular-nums', ton || 'text-fg')}>{v}</span>
    <span className="text-xs text-muted">{e}</span>
  </div>
);
const Bos: React.FC<{ yazi: string }> = ({ yazi }) => <p className="text-xs text-muted text-center py-3">{yazi}</p>;
const SERIT_RENK: Record<string, string> = {
  tam: 'bg-success-soft',
  ozursuz: 'bg-danger',
  eksik: 'bg-warning',
  izin: 'border border-dashed border-line-strong',
  yok: 'bg-surface-2',
};
const SERIT_YAZI: Record<string, string> = { tam: 'Tam', ozursuz: 'Özürsüz gün', eksik: 'Eksik / geç', izin: 'İzinli / raporlu', yok: 'Ders yok' };

// ----------------------------------------------------------------------------- kartlar (ekran)
const Kartlar: React.FC<{ o: Ozet360; donemYazi: string }> = ({ o, donemYazi }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 items-stretch" id="ogrenci-360-kartlar">
    {o.devam && (
      <Kart baslik="Gün yoklaması" icon={CalendarCheck} ek="son 30 gün" alt={<span>Özürsüz {o.devam.ozursuzGun} gün{o.devam.izinGun ? ` · izinli ${o.devam.izinGun} gün` : ''}</span>}>
        {o.devam.ders === 0 ? (
          <Bos yazi="Bu dönemde ders yoklaması yok." />
        ) : (
          <>
            <Buyuk v={`%${o.devam.oran}`} e="derse devam" ton={(o.devam.oran ?? 100) < 90 ? 'text-warning-fg' : 'text-success-fg'} />
            <div className="grid gap-0.5" style={{ gridTemplateColumns: 'repeat(30,minmax(0,1fr))' }} aria-label="Son 30 gün">
              {o.devam.serit.map((g) => (
                <span key={g.t} className={cx('h-4 rounded-sm', SERIT_RENK[g.d])} title={`${trTarih(g.t)} · ${SERIT_YAZI[g.d]}`} />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <Kutu n={o.devam.gelmedi} e="Gelmedi (ders)" ton={o.devam.gelmedi ? 'text-danger-fg' : undefined} />
              <Kutu n={o.devam.gec} e="Geç" />
              <Kutu n={o.devam.izinliDers} e="İzinli" />
            </div>
          </>
        )}
      </Kart>
    )}

    {o.devam && (
      <Kart baslik="Ders yoklaması" icon={ClipboardList} ek="gelmediği ders" alt={<span className="truncate">{o.devam.dersler[0]?.gelmedi ? `En çok: ${o.devam.dersler[0].ad}` : `${o.devam.ders} ders saati`}</span>}>
        {o.devam.dersler.length === 0 ? (
          <Bos yazi="Bu dönemde ders yoklaması yok." />
        ) : (
          o.devam.dersler.slice(0, 5).map((d) => (
            <Cubuk key={d.ad} ad={d.kisa} title={d.ad} yuzde={d.toplam ? (d.gelmedi / d.toplam) * 100 : 0} deger={`${d.gelmedi} / ${d.toplam}`} ton={d.gelmedi && d.gelmedi / d.toplam >= 0.1 ? 'bg-warning' : 'bg-brand'} />
          ))
        )}
      </Kart>
    )}

    {o.etut && (
      <Kart baslik="Etüt" icon={GraduationCap} ek={donemYazi} alt={<span className="truncate">{o.etut.dersler.slice(0, 3).map((d) => `${d.ad} ${d.n}`).join(' · ') || '—'}</span>}>
        {o.etut.toplam === 0 ? (
          <Bos yazi="Bu dönemde etüt yok." />
        ) : (
          <>
            <Buyuk v={String(o.etut.toplam)} e="etüde yazıldı" />
            <div className="grid grid-cols-3 gap-1.5">
              <Kutu n={o.etut.geldi} e="Geldi" ton="text-success-fg" />
              <Kutu n={o.etut.gelmedi} e="Gelmedi" ton={o.etut.gelmedi ? 'text-danger-fg' : undefined} />
              <Kutu n={o.etut.yaklasan} e="Yaklaşan" />
            </div>
            <ul className="text-xs text-fg-2 divide-y divide-line">
              {o.etut.son.map((e, i) => (
                <li key={i} className="flex justify-between gap-2 py-1">
                  <span className="truncate" title={`${e.d} · ${e.k}`}>{e.d} · {e.k || '—'}</span>
                  <span className={cx('shrink-0', e.ton)}>{e.durum} · {trTarih(e.t)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Kart>
    )}

    {o.odev && (
      <Kart baslik="Ödev" icon={NotebookPen} ek={donemYazi} alt={<span>Öğretmenin kontrol ettiği {o.odev.deg}{o.odev.gec ? ` · Geç ${o.odev.gec}` : ''}</span>}>
        {o.odev.verilen === 0 ? (
          <Bos yazi="Bu dönemde ödev yok." />
        ) : (
          <>
            <Buyuk v={`%${o.odev.oran}`} e="yaptı" ton={(o.odev.oran ?? 100) < 50 ? 'text-warning-fg' : undefined} />
            {/* Aşama 709: Yaptı / Eksik ayrı (Ödev kontrolüyle aynı); geç sayısı kartın alt satırında */}
            {/* Aşama 719 (B13-04): sonuç dağılımı (Yapmadı = Yapmadı + Getirmedi) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <Kutu n={o.odev.verilen} e="Verilen" />
              <Kutu n={o.odev.teslim} e="Yaptı" />
              <Kutu n={o.odev.eksik} e="Eksik" ton={o.odev.eksik ? 'text-warning-fg' : undefined} />
              <Kutu n={o.odev.yapmadi} e="Yapmadı" ton={o.odev.yapmadi ? 'text-danger-fg' : undefined} />
            </div>
          </>
        )}
      </Kart>
    )}

    {o.plan && (
      <Kart baslik="Haftalık plan" icon={ListChecks} ek="tamamlama" alt={<span>{o.plan.ortalama === null ? 'Plan gönderilmemiş' : `Ortalama %${o.plan.ortalama} · son hafta %${o.plan.sonHafta}`}</span>}>
        {o.plan.haftalar.length === 0 ? (
          <Bos yazi="Bu dönemde gönderilmiş plan yok." />
        ) : (
          <div className="flex items-end gap-2 h-16" aria-label="Hafta hafta tamamlama">
            {o.plan.haftalar.map((h) => (
              <div key={h.w} className="flex-1 flex flex-col items-center gap-1 h-full justify-end min-w-0" title={`${trTarih(h.w)} haftası · %${h.oran}`}>
                <span className={cx('w-full rounded-lg', h.oran < 50 ? 'bg-warning' : 'bg-brand')} style={{ height: `${Math.max(4, h.oran)}%` }} />
                <span className="text-xs text-muted truncate">{trTarih(h.w)}</span>
              </div>
            ))}
          </div>
        )}
      </Kart>
    )}

    {o.soru && (
      <Kart baslik="Soru takibi" icon={Target} ek={donemYazi} alt={<span>Kitap {o.soru.kitap}</span>}>
        <Buyuk v={sayi(o.soru.toplam, 0)} e={`soru · ${o.soru.gun} gün kayıt`} />
        {o.soru.dersler.length > 0 ? (
          <div className="grid grid-cols-2 gap-1.5">
            {o.soru.dersler.map((d) => <Kutu key={d.ad} n={sayi(d.n, 0)} e={d.ad} />)}
          </div>
        ) : (
          <Bos yazi="Bu dönemde soru kaydı yok." />
        )}
      </Kart>
    )}

    {o.deneme && (
      <Kart baslik="Deneme" icon={BookOpen} ek={`son ${o.deneme.liste.length}`} alt={<span className="truncate" title={o.deneme.liste[o.deneme.liste.length - 1]?.ad}>{o.deneme.liste[o.deneme.liste.length - 1]?.ad || '—'}</span>}>
        {o.deneme.liste.length === 0 ? (
          <Bos yazi="Yayımlanmış deneme yok." />
        ) : (
          <>
            <NetCizgi liste={o.deneme.liste.map((d) => d.net)} />
            <div className="grid grid-cols-3 gap-1.5">
              <Kutu n={sayi(o.deneme.sonNet, 2)} e="Son net" />
              <Kutu n={o.deneme.degisim === null ? '—' : `${o.deneme.degisim > 0 ? '+' : ''}${sayi(o.deneme.degisim, 2)}`} e="Değişim" ton={o.deneme.degisim !== null && o.deneme.degisim < 0 ? 'text-danger-fg' : o.deneme.degisim ? 'text-success-fg' : undefined} />
              <Kutu n={sayi(o.deneme.puan, 1)} e="Puan" />
            </div>
          </>
        )}
      </Kart>
    )}

    {o.not && (
      <Kart baslik="Notlar" icon={ClipboardList} ek={donemYazi} alt={<span>{o.not.ortalama === null ? '—' : `Ortalama ${sayi(o.not.ortalama)}`}</span>}>
        {o.not.liste.length === 0 ? (
          <Bos yazi="Bu dönemde not yok." />
        ) : (
          <ul className="text-xs text-fg-2 divide-y divide-line">
            {o.not.liste.map((g, i) => (
              <li key={i} className="flex justify-between gap-2 py-1">
                <span className="truncate" title={`${g.ad} · ${g.tur}`}>{g.ad} · {g.tur}</span>
                <span className="tabular-nums text-muted shrink-0">{sayi(g.puan)}{g.max !== 100 ? ` / ${g.max}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </Kart>
    )}

    {o.oyun && (
      <Kart baslik="Oyun" icon={Gamepad2} ek={donemYazi} alt={<span>Biten oyunlar</span>}>
        {o.oyun.n === 0 ? (
          <Bos yazi="Bu dönemde oyun yok." />
        ) : (
          <>
            <Buyuk v={String(o.oyun.n)} e="oyun oynadı" />
            {o.oyun.oran !== null && <Cubuk ad="Doğru" yuzde={o.oyun.oran} deger={`%${o.oyun.oran}`} />}
          </>
        )}
      </Kart>
    )}
  </div>
);

const NetCizgi: React.FC<{ liste: Array<number | null> }> = ({ liste }) => {
  const d = liste.filter((x): x is number => x !== null);
  if (d.length < 2) return <div className="h-14" />;
  const min = Math.min(...d);
  const max = Math.max(...d);
  const span = max - min || 1;
  const pts = d.map((x, i) => `${(i / (d.length - 1)) * 200},${50 - ((x - min) / span) * 44}`).join(' ');
  return (
    <svg viewBox="0 0 200 56" preserveAspectRatio="none" className="w-full h-14 overflow-visible" aria-label="Net gelişimi">
      <polyline fill="none" stroke="var(--color-brand)" strokeWidth="2" points={pts} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
};

const Dikkat: React.FC<{ liste: string[] }> = ({ liste }) =>
  liste.length ? (
    <p role="note" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-warning-soft text-warning-fg px-2.5 py-1.5 text-xs font-semibold" id="ogrenci-360-dikkat">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      {liste.map((x) => <span key={x}>{x}</span>)}
    </p>
  ) : null;

// ----------------------------------------------------------------------------- yazdırma (A4, siyah-beyaz)
const PRINT_CSS = `
.o360-print { display: none; }
@media print {
  @page { size: A4 portrait; margin: 12mm 10mm; }
  html, body { background: #fff !important; overflow: visible !important; height: auto !important; }
  body > *:not(.o360-print) { display: none !important; }
  .o360-print { display: block !important; color: #000; font-family: "Inter","Segoe UI",Roboto,Arial,sans-serif; font-size: 9.5pt; line-height: 1.35; }
  .o360-print * { color: #000; box-shadow: none !important; }
  .o360-print .p-sayfa + .p-sayfa { break-before: page; }
  .o360-print .p-bas { border-bottom: 1.5pt solid #000; padding-bottom: 5pt; margin-bottom: 8pt; display: flex; justify-content: space-between; align-items: flex-end; }
  .o360-print h1 { font-size: 14pt; margin: 0; }
  .o360-print .p-alt { font-size: 9pt; }
  .o360-print .p-dikkat { border: 0.75pt solid #000; padding: 4pt 6pt; margin-bottom: 8pt; font-weight: 600; }
  .o360-print .p-izgara { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6pt; }
  .o360-print .p-kart { border: 0.75pt solid #999; border-radius: 4pt; padding: 5pt 6pt; break-inside: avoid; }
  .o360-print .p-kart h2 { font-size: 8pt; text-transform: uppercase; letter-spacing: .06em; margin: 0 0 3pt; }
  .o360-print .p-satir { display: flex; justify-content: space-between; gap: 6pt; }
  .o360-print .p-satir b { font-variant-numeric: tabular-nums; }
  .o360-print .p-son { margin-top: 8mm; border-top: 0.5pt solid #888; padding-top: 3pt; font-size: 8pt; display: flex; justify-content: space-between; }
}`;
const PS: React.FC<{ a: string; b: React.ReactNode }> = ({ a, b }) => (
  <div className="p-satir"><span>{a}</span><b>{b}</b></div>
);
const BaskiSayfa: React.FC<{ o: Ozet360; zaman: string }> = ({ o, zaman }) => (
  <section className="p-sayfa">
    <div className="p-bas">
      <div>
        <h1>{o.ogrenci.ad} · 360° karne</h1>
        <div className="p-alt">No {o.ogrenci.no} · {o.ogrenci.sinif}{o.ogrenci.sinifOgretmeni ? ` · Sınıf öğretmeni ${o.ogrenci.sinifOgretmeni}` : ''}</div>
      </div>
      <div className="p-alt">{aralik(o.bas, o.bit)}</div>
    </div>
    {o.dikkat.length > 0 && <div className="p-dikkat">Dikkat: {o.dikkat.join(' · ')}</div>}
    <div className="p-izgara">
      {o.devam && (
        <div className="p-kart"><h2>Devam</h2>
          <PS a="Derse devam" b={o.devam.oran === null ? '—' : `%${o.devam.oran}`} /><PS a="Gelmediği ders" b={o.devam.gelmedi} /><PS a="Geç" b={o.devam.gec} /><PS a="Özürsüz gün" b={o.devam.ozursuzGun} /><PS a="İzinli / raporlu gün" b={o.devam.izinGun} />
        </div>
      )}
      {o.devam && o.devam.dersler.length > 0 && (
        <div className="p-kart"><h2>Ders yoklaması</h2>
          {o.devam.dersler.slice(0, 6).map((d) => <PS key={d.ad} a={d.ad} b={`${d.gelmedi} / ${d.toplam}`} />)}
        </div>
      )}
      {o.etut && (
        <div className="p-kart"><h2>Etüt</h2>
          <PS a="Yazıldı" b={o.etut.toplam} /><PS a="Geldi" b={o.etut.geldi} /><PS a="Gelmedi" b={o.etut.gelmedi} /><PS a="Yaklaşan" b={o.etut.yaklasan} />
        </div>
      )}
      {o.odev && (
        <div className="p-kart"><h2>Ödev</h2>
          <PS a="Verilen" b={o.odev.verilen} /><PS a="Yaptı" b={o.odev.teslim} /><PS a="Eksik" b={o.odev.eksik} /><PS a="Yapmadı" b={o.odev.yapmadi} /><PS a="Geç" b={o.odev.gec} /><PS a="Yapma oranı" b={o.odev.oran === null ? '—' : `%${o.odev.oran}`} />
        </div>
      )}
      {o.plan && (
        <div className="p-kart"><h2>Haftalık plan</h2>
          <PS a="Ortalama tamamlama" b={o.plan.ortalama === null ? '—' : `%${o.plan.ortalama}`} /><PS a="Son hafta" b={o.plan.sonHafta === null ? '—' : `%${o.plan.sonHafta}`} />
        </div>
      )}
      {o.soru && (
        <div className="p-kart"><h2>Soru takibi</h2>
          <PS a="Çözülen soru" b={sayi(o.soru.toplam, 0)} /><PS a="Kayıt günü" b={o.soru.gun} /><PS a="Kitap" b={o.soru.kitap} />
        </div>
      )}
      {o.deneme && (
        <div className="p-kart"><h2>Deneme</h2>
          {o.deneme.liste.slice(-4).map((d, i) => <PS key={i} a={d.ad} b={sayi(d.net, 2)} />)}
          <PS a="Değişim" b={o.deneme.degisim === null ? '—' : sayi(o.deneme.degisim, 2)} />
        </div>
      )}
      {o.not && o.not.liste.length > 0 && (
        <div className="p-kart"><h2>Notlar</h2>
          {o.not.liste.map((g, i) => <PS key={i} a={`${g.ad} · ${g.tur}`} b={sayi(g.puan)} />)}
        </div>
      )}
      {o.oyun && (
        <div className="p-kart"><h2>Oyun</h2>
          <PS a="Biten oyun" b={o.oyun.n} /><PS a="Doğru oranı" b={o.oyun.oran === null ? '—' : `%${o.oyun.oran}`} />
        </div>
      )}
    </div>
    <div className="p-son"><span>Okul içi kullanım · veliye verilmez</span><span>{zaman}</span></div>
  </section>
);
const Baski: React.FC<{ liste: Ozet360[] }> = ({ liste }) => {
  const zaman = new Date().toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
  return createPortal(
    <div className="o360-print" aria-hidden="true">
      <style>{PRINT_CSS}</style>
      {liste.map((o) => <BaskiSayfa key={o.ogrenci.id} o={o} zaman={zaman} />)}
    </div>,
    document.body
  );
};

// ----------------------------------------------------------------------------- pencere
export const Ogrenci360Pencere: React.FC<{ ogrenciler: Array<{ id: string; name: string }>; onClose: () => void }> = ({ ogrenciler, onClose }) => {
  const tek = ogrenciler.length === 1;
  const [donem, setDonem] = useState<Donem360>('ay');
  const bugun = useMemo(() => trBugun(), []);
  const [bas, bit] = useMemo(() => donemAraligi(donem, bugun), [donem, bugun]);
  const donemYazi = DONEMLER.find((d) => d.value === donem)?.label.toLocaleLowerCase('tr') || '';

  // tek öğrenci
  const [ozet, setOzet] = useState<Ozet360 | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const istek = useRef(0);
  const yukle = useCallback(async () => {
    if (!tek) return;
    const no = ++istek.current;
    setHata(null);
    try {
      const v = await ogrenci360Oku(ogrenciler[0].id, bas, bit);
      if (no === istek.current) setOzet(ozet360(v, bugun));
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Karne okunamadı.');
    }
  }, [tek, ogrenciler, bas, bit, bugun]);
  useEffect(() => {
    void yukle();
  }, [yukle]);

  // toplu
  const [toplu, setToplu] = useState<Ozet360[]>([]);
  const [topluHata, setTopluHata] = useState<string[]>([]);
  const [calisiyor, setCalisiyor] = useState(false);
  const dur = useRef(false);
  const topluBaslat = useCallback(async () => {
    dur.current = false;
    setCalisiyor(true);
    setToplu([]);
    setTopluHata([]);
    const sonuc: Ozet360[] = [];
    const hatalar: string[] = [];
    for (let i = 0; i < ogrenciler.length && !dur.current; i += 3) {
      const parca = ogrenciler.slice(i, i + 3);
      const r = await Promise.allSettled(parca.map((o) => ogrenci360Oku(o.id, bas, bit)));
      r.forEach((x, j) => (x.status === 'fulfilled' ? sonuc.push(ozet360(x.value, bugun)) : hatalar.push(parca[j].name)));
      setToplu([...sonuc]);
      setTopluHata([...hatalar]);
    }
    setCalisiyor(false);
  }, [ogrenciler, bas, bit, bugun]);
  useEffect(() => {
    if (!tek) void topluBaslat();
    return () => {
      dur.current = true;
    };
  }, [tek, topluBaslat]);

  const baskiListesi = tek ? (ozet ? [ozet] : []) : toplu;
  const yazdir = () => window.print();

  return (
    <Modal
      open
      onClose={onClose}
      size={tek ? 'full' : 'sm'}
      icon={FileBarChart}
      tone="brand"
      title={tek ? `${ogrenciler[0].name} · 360° karne` : `360° karne · ${ogrenciler.length} öğrenci`}
      description={tek ? (ozet ? `No ${ozet.ogrenci.no} · ${ozet.ogrenci.sinif}${ozet.ogrenci.sinifOgretmeni ? ` · Sınıf öğretmeni ${kisaAd(ozet.ogrenci.sinifOgretmeni)}` : ''}` : undefined) : aralik(bas, bit)}
      id="ogrenci-360"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          {!tek && calisiyor && (
            <button type="button" className={BTN} onClick={() => (dur.current = true)} id="ogrenci-360-durdur">
              Durdur
            </button>
          )}
          <button type="button" className={BTN} onClick={yazdir} disabled={!baskiListesi.length || calisiyor} id="ogrenci-360-yazdir" title="Yazdır ya da yazdırma penceresinden PDF olarak kaydet">
            <Printer className="w-3.5 h-3.5" /> Yazdır / PDF
          </button>
          <button type="button" className={cx(BTN, 'ui-btn-primary')} onClick={onClose}>
            Kapat
          </button>
        </div>
      }
    >
      {tek ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented size="sm" value={donem} onChange={setDonem} items={DONEMLER.map((d) => ({ ...d, id: `ogrenci-360-${d.value}` }))} />
            <span className="text-xs text-muted tabular-nums">{aralik(bas, bit)}</span>
          </div>
          {hata ? (
            <YuklemeHatasi mesaj={hata} onTekrar={yukle} />
          ) : !ozet ? (
            <Yukleniyor satir={6} />
          ) : (
            <>
              <Dikkat liste={ozet.dikkat} />
              {ozet.kartlar.length === 0 ? <Bos yazi="Bu karne için açık bölüm yok." /> : <Kartlar o={ozet} donemYazi={donemYazi} />}
              <React.Suspense fallback={null}>
                <VeliGorusmeleriKarti studentId={ozet.ogrenci.id} bas={ozet.bas} bit={ozet.bit} />
              </React.Suspense>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <Segmented size="sm" value={donem} onChange={(d) => !calisiyor && setDonem(d)} items={DONEMLER} />
          <p className="text-xs text-fg-2 tabular-nums" id="ogrenci-360-ilerleme">
            {calisiyor ? `Hazırlanıyor… ${toplu.length + topluHata.length} / ${ogrenciler.length}` : `${toplu.length} karne hazır.`}
          </p>
          <span className="block h-1.5 rounded-full bg-surface-2 overflow-hidden">
            <span className="block h-full rounded-full bg-brand" style={{ width: `${((toplu.length + topluHata.length) / Math.max(1, ogrenciler.length)) * 100}%` }} />
          </span>
          {topluHata.length > 0 && <p className="text-xs font-semibold text-danger-fg">Okunamayan: {topluHata.join(', ')}</p>}
          <p className="text-xs text-muted">Her öğrenci ayrı sayfadadır. Yazdırma penceresinde "PDF olarak kaydet" ile tek PDF alınır.</p>
        </div>
      )}
      {baskiListesi.length > 0 && <Baski liste={baskiListesi} />}
    </Modal>
  );
};
