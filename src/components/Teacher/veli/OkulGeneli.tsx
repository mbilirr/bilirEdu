// Aşama 618: genişlik animasyonu kaldırıldı ve transition-all → transition (animasyonda yalnız transform/opacity/renk)
// ============================================================================
// Aşama 409: VELİ İLETİŞİMİ › OKUL GENELİ (idare: müdür, kurum yöneticisi, "iletişim" alanı açık müdür yrd.).
//  Sınıf × ay: görüşülen / görüşülemeyen / aranmayan / yönlendirilen (sql/409 veli_okul_tablosu; yetkiyi SQL denetler).
//  "Aç" → o sınıfın öğrencileri ve ayın bütün kayıtları (okunur; kim yazdı görünür). Excel: bu tablo.
//  Canlı: kurum kanalındaki 'veli_kurum' sinyali + sekmeye dönüş.
// Aşama 414: İDARE TAKİBİ — "Aylık arama | Veli toplantıları". Aylık aramada ay seçimi (son 12 ay) ve PDF + Excel;
//  toplantılarda seçilen toplantının sınıf sınıf randevu / gelen durumu, masasını kapatan öğretmenler ve rapor (PDF + Excel).
//  Yetki yine sunucuda (veli_okul_tablosu / veli_toplanti_durum yalnız idareye).
// Aşama 621: aylık aramada halka grafik (görüşüldü / ulaşılamadı / aranmadı) + sınıf kartları; karta dokununca o sınıfın
//  veli notları pencere yerine kartların altında açılır (Hepsi / Notlu / Aranmadı). Sayılar yine veli_okul_tablosu'ndan.
// Aşama 621b: altta okulun e-posta ayarı (VeliEpostaAyari); sekmeye dönünce açık sınıfın notları da yenilenir.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, FileDown, School } from 'lucide-react';
import { EmptyState, Panel, Segmented, cx } from '../../ui/kit';
import { SelectBox } from '../FormParts';
import { dataService } from '../../../services/dataService';
import { toplantiGunu, type Toplanti } from '../../../lib/veliRandevu';
import { RaporPenceresi, ToplantiDurumPaneli } from './ToplantiRaporu';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { hataBildir } from '../../../lib/bildirim';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { AY_GERI, GORUSME_KONULARI, ayAdi, ayKaydir, kisaAd, oran, type OkulSinifi, type SinifKaydiOgrenci, type SatirDurumu } from '../../../lib/veliArama';
import { veliKonuOzet, veliOkulTablosu, veliSinifKayitlari } from '../../../services/veliIletisimService';
import { KayitSatiri } from './AramaKaydiPenceresi';
import { VeliEpostaAyari } from './VeliEpostaAyari';

const TABLOLAR = ['veli_kurum'] as const;
const DURUM: Record<SatirDurumu, [string, string]> = {
  gorusuldu: ['Görüşüldü', 'ui-chip ui-chip-success'],
  tekrar_bugun: ['Tekrar aranacak', 'ui-chip ui-chip-warning'],
  tekrar: ['Tekrar aranacak', 'ui-chip ui-chip-warning'],
  aranmadi: ['Aranmadı', 'ui-chip ui-chip-neutral'],
};


// Aşama 621: halka grafik (görüşüldü / ulaşılamadı / aranmadı). Dilimler arası 2 px boşluk; renk tek başına anlam
//  taşımaz (yanında adı ve sayısı yazılı açıklama), üzerine gelince dilimin adı ve sayısı görünür.
const HALKA_R = 52;
const HALKA_C = 2 * Math.PI * HALKA_R;
const AramaHalkasi: React.FC<{ gorusuldu: number; gorusulemedi: number; aranmadi: number }> = ({ gorusuldu, gorusulemedi, aranmadi }) => {
  const toplam = gorusuldu + gorusulemedi + aranmadi;
  const dilimler = [
    { ad: 'Görüşüldü', n: gorusuldu, renk: 'var(--color-success)' },
    { ad: 'Ulaşılamadı', n: gorusulemedi, renk: 'var(--color-warning)' },
    { ad: 'Aranmadı', n: aranmadi, renk: 'var(--color-line-strong, var(--color-line))' },
  ];
  const bosluk = dilimler.filter((d) => d.n > 0).length > 1 ? 2 : 0;
  let bas = 0;
  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 132 132" className="w-32 h-32 shrink-0 -rotate-90" role="img" aria-label={`${toplam} velinin ${gorusuldu} tanesiyle görüşüldü, ${gorusulemedi} tanesine ulaşılamadı, ${aranmadi} tanesi aranmadı`}>
        <circle cx="66" cy="66" r={HALKA_R} fill="none" stroke="var(--color-surface-2)" strokeWidth="14" />
        {toplam > 0 &&
          dilimler.map((d) => {
            const uzun = (d.n / toplam) * HALKA_C;
            const el =
              d.n > 0 ? (
                <circle
                  key={d.ad}
                  cx="66"
                  cy="66"
                  r={HALKA_R}
                  fill="none"
                  stroke={d.renk}
                  strokeWidth="14"
                  strokeDasharray={`${Math.max(uzun - bosluk, 0.01)} ${HALKA_C}`}
                  strokeDashoffset={-bas}
                  className="transition-opacity hover:opacity-80"
                >
                  <title>{`${d.ad}: ${d.n} (%${oran(d.n, toplam)})`}</title>
                </circle>
              ) : null;
            bas += uzun;
            return el;
          })}
      </svg>
      <div className="min-w-0">
        <div className="text-2xl font-bold tracking-tight text-fg tabular-nums">%{oran(gorusuldu, toplam)}</div>
        <div className="text-xs text-muted mb-2">veliyle görüşüldü</div>
        <ul className="space-y-1 text-xs">
          {dilimler.map((d) => (
            <li key={d.ad} className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: d.renk }} aria-hidden />
              <span className="text-fg-2">{d.ad}</span>
              <b className="text-fg tabular-nums ml-auto pl-3">{d.n}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

type NotSuzgec = 'hepsi' | 'notlu' | 'aranmadi';
const SinifNotlari: React.FC<{ sinif: OkulSinifi; ay: string; surum: number; yenile: number }> = ({ sinif, ay, surum, yenile }) => {
  const [liste, setListe] = useState<SinifKaydiOgrenci[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [suzgec, setSuzgec] = useState<NotSuzgec>('hepsi');
  useEffect(() => {
    let iptal = false;
    veliSinifKayitlari(sinif.class_id, ay)
      .then((l) => !iptal && (setListe(l), setHata(null)))
      .catch((e) => !iptal && setHata(e instanceof Error ? e.message : 'Okunamadı.'));
    return () => {
      iptal = true;
    };
  }, [sinif.class_id, ay, surum, yenile]);
  const notlu = (o: SinifKaydiOgrenci) => o.kayitlar.some((k) => k.notu);
  const sayi = useMemo(() => ({ hepsi: liste?.length || 0, notlu: (liste || []).filter(notlu).length, aranmadi: (liste || []).filter((o) => o.durum === 'aranmadi').length }), [liste]);
  // Aşama 621: sınıfın aylık görüşme notları PDF (ekrandaki veriden; yazan öğretmen sütunuyla)
  const notPdf = async () => {
    if (!liste) return;
    try {
      const r = await import('../../../lib/veliRapor');
      await r.aramaNotlariPdf(
        `${sinif.ad} veli araması notları · ${ayAdi(ay)}`,
        `${sinif.ogretmen_ad ? `Sınıf öğretmeni ${sinif.ogretmen_ad} · ` : ''}${liste.length} öğrenci · ${sayi.notlu} notlu · ${sayi.aranmadi} aranmadı`,
        liste.map((o) => ({ no: o.no, ad: o.ad, durum: o.durum, kayitlar: o.kayitlar })),
        dataService.getMyKurum().kurumName || '',
        `veli-arama-notlari-${sinif.ad.replace(/[^\p{L}\p{N}-]+/gu, '')}-${ay.slice(0, 7)}.pdf`,
        true
      );
    } catch (e) {
      hataBildir('PDF hazırlanamadı', e instanceof Error ? e.message : undefined);
    }
  };
  const gorunen = (liste || []).filter((o) => (suzgec === 'notlu' ? notlu(o) : suzgec === 'aranmadi' ? o.durum === 'aranmadi' : true));
  return (
    <section className="ui-card overflow-hidden" aria-label={`${sinif.ad} veli notları`}>
      <div className="px-4 py-3 border-b border-line flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-fg">
            {sinif.ad} · {ayAdi(ay)} notları
          </h3>
          <p className="text-xs text-muted">{sinif.ogretmen_ad ? `Sınıf öğretmeni ${sinif.ogretmen_ad}` : 'Sınıf öğretmeni yok'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        <Segmented
          size="sm"
          value={suzgec}
          onChange={setSuzgec}
          items={[
            { value: 'hepsi', label: `Hepsi ${sayi.hepsi}` },
            { value: 'notlu', label: `Notlu ${sayi.notlu}` },
            { value: 'aranmadi', label: `Aranmadı ${sayi.aranmadi}` },
          ]}
        />
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" disabled={!liste} onClick={() => void notPdf()}>
          <FileDown className="w-3.5 h-3.5" aria-hidden />
          PDF
        </button>
        </div>
      </div>
      {hata ? (
        <p className="px-4 py-3 text-xs text-danger-fg">{hata}</p>
      ) : !liste ? (
        <Yukleniyor metin="Kayıtlar yükleniyor…" />
      ) : !gorunen.length ? (
        <EmptyState icon={School} title={suzgec === 'notlu' ? 'Bu ay not yazılmamış' : 'Aranmayan veli kalmadı'} />
      ) : (
        <ul className="divide-y divide-line">
          {gorunen.map((o) => (
            <li key={o.id} className="px-4 py-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-2xs text-muted tabular-nums w-8">{o.no}</span>
                <b className="text-sm text-fg">{o.ad}</b>
                <span className={`${DURUM[o.durum][1]} ml-auto`}>{DURUM[o.durum][0]}</span>
              </div>
              {o.kayitlar.length > 0 && (
                <ul className="mt-1 sm:pl-10">
                  {o.kayitlar.map((k) => (
                    <KayitSatiri key={k.id} k={k} ogretmenGoster />
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

// Aşama 414: idare takibi · veli toplantıları (seçilen toplantının durumu + rapor)
const ToplantiTakibi: React.FC<{ toplantilar: Toplanti[] }> = ({ toplantilar }) => {
  const sirali = useMemo(() => [...toplantilar].sort((a, b) => b.tarih.localeCompare(a.tarih)), [toplantilar]);
  const [secili, setSecili] = useState<string | null>(null);
  const [rapor, setRapor] = useState(false);
  const t = sirali.find((x) => x.id === secili) || sirali[0];
  if (!t) {
    return (
      <div className="ui-card">
        <EmptyState icon={CalendarDays} title="Son 60 günde veli toplantısı yok" description="Veli toplantısı sayfasından açılan toplantılar burada izlenir." />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="ui-card ui-card-pad flex flex-col sm:flex-row sm:items-center gap-3">
        <label className="block sm:w-80 min-w-0">
          <span className="sr-only">Toplantı</span>
          <SelectBox id="veli-takip-toplanti" className="ui-field h-8" value={t.id} onChange={(e) => setSecili(e.target.value)}>
            {sirali.map((x) => (
              <option key={x.id} value={x.id}>
                {toplantiGunu(x.tarih)} · {x.ad}
                {x.durum === 'iptal' ? ' (iptal)' : ''}
              </option>
            ))}
          </SelectBox>
        </label>
        <span className="text-xs text-muted min-w-0 truncate">
          {(t.siniflar || []).map((c) => c.ad).join(' · ')}
        </span>
        <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 sm:ml-auto shrink-0" onClick={() => setRapor(true)}>
          <FileDown className="w-3.5 h-3.5" aria-hidden />
          Rapor al
        </button>
      </div>
      {t.durum === 'iptal' ? (
        <div className="ui-card">
          <EmptyState icon={CalendarDays} title="Bu toplantı iptal edildi" />
        </div>
      ) : (
        <ToplantiDurumPaneli key={t.id} toplanti={t} baslik={`${toplantiGunu(t.tarih)} veli toplantısı`} />
      )}
      {rapor && <RaporPenceresi toplanti={t} idare onClose={() => setRapor(false)} />}
    </div>
  );
};

export const OkulGeneli: React.FC<{ toplantilar?: Toplanti[] }> = ({ toplantilar = [] }) => {
  const [bolum, setBolum] = useState<'arama' | 'toplanti'>('arama');
  return (
    <div className="space-y-4">
      {toplantilar.length > 0 && (
        <Segmented
          size="sm"
          value={bolum}
          onChange={setBolum}
          items={[
            { value: 'arama', label: 'Aylık arama' },
            { value: 'toplanti', label: 'Veli toplantıları' },
          ]}
        />
      )}
      {bolum === 'toplanti' && toplantilar.length > 0 ? <ToplantiTakibi toplantilar={toplantilar} /> : <AramaTakibi />}
      <VeliEpostaAyari />
    </div>
  );
};

const AramaTakibi: React.FC = () => {
  const surum = useTabloSurumu(TABLOLAR);
  const [veri, setVeri] = useState<{ ay: string; bugun: string; siniflar: OkulSinifi[] } | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [acik, setAcik] = useState<OkulSinifi | null>(null);
  const [ay, setAy] = useState<string | null>(null); // null: bu ay
  const notRef = useRef<HTMLDivElement>(null);
  const [yenile, setYenile] = useState(0); // Aşama 621b: sekmeye dönünce açık sınıfın notları da yeniden okunur
  // Aşama 621: kart seçilince notlar kartların altında açılır ve görünür alana kayar
  const sinifSec = (s: OkulSinifi | null) => {
    setAcik(s);
    if (s) requestAnimationFrame(() => notRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const [konu, setKonu] = useState<Record<string, number>>({}); // Aşama 475: ayın konu sayıları
  const oku = useCallback(() => {
    veliOkulTablosu(ay || undefined)
      .then((v) => (setVeri(v), setHata(null)))
      .catch((e) => setHata(e instanceof Error ? e.message : 'Okul geneli okunamadı.'));
    veliKonuOzet(ay || undefined).then(setKonu);
  }, [ay]);
  useEffect(() => {
    oku();
  }, [oku, surum]);
  useEffect(() => {
    const g = () => {
      if (document.visibilityState !== 'visible') return;
      oku();
      setYenile((n) => n + 1);
    };
    document.addEventListener('visibilitychange', g);
    return () => document.removeEventListener('visibilitychange', g);
  }, [oku]);

  const top = useMemo(() => {
    const t = { toplam: 0, gorusuldu: 0, gorusulemedi: 0, aranmadi: 0, yonlendirilen: 0 };
    for (const s of veri?.siniflar || []) {
      t.toplam += s.toplam;
      t.gorusuldu += s.gorusuldu;
      t.gorusulemedi += s.gorusulemedi;
      t.aranmadi += s.aranmadi;
      t.yonlendirilen += s.yonlendirilen;
    }
    return t;
  }, [veri]);

  const excel = async () => {
    if (!veri) return;
    try {
      const XLSX = await import('xlsx');
      const satir = veri.siniflar.map((s) => [s.ad, s.ogretmen_ad, s.toplam, s.gorusuldu, s.gorusulemedi, s.aranmadi, s.yonlendirilen, oran(s.gorusuldu, s.toplam)]);
      const ws = XLSX.utils.aoa_to_sheet([['Sınıf', 'Sınıf öğretmeni', 'Öğrenci', 'Görüşüldü', 'Görüşülemedi', 'Aranmadı', 'Yönlendirilen', 'Görüşülen %'], ...satir]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, ayAdi(veri.ay));
      XLSX.writeFile(wb, `veli-aramalari-${veri.ay.slice(0, 7)}.xlsx`);
    } catch (e) {
      hataBildir('Excel hazırlanamadı', e instanceof Error ? e.message : undefined);
    }
  };
  const pdf = async () => {
    if (!veri) return;
    try {
      const r = await import('../../../lib/veliRapor');
      await r.aramaOkulPdf(ayAdi(veri.ay), veri.siniflar, dataService.getMyKurum().kurumName || '', `veli-aramalari-${veri.ay.slice(0, 7)}.pdf`);
    } catch (e) {
      hataBildir('PDF hazırlanamadı', e instanceof Error ? e.message : undefined);
    }
  };

  if (hata && !veri) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!veri) return <Yukleniyor metin="Okul geneli yükleniyor…" />;
  const buAy = `${veri.bugun.slice(0, 7)}-01`;
  const enEski = ayKaydir(buAy, -AY_GERI);
  const ayDegis = (n: number) => {
    const y = ayKaydir(veri.ay, n);
    setAy(y >= buAy ? null : y);
  };
  // seçili sınıf yeni ayda da açık kalır (aynı sınıf); listede yoksa kapanır
  const acikSinif = acik ? veri.siniflar.find((x) => x.class_id === acik.class_id) || null : null;
  if (!veri.siniflar.length) {
    return (
      <div className="ui-card">
        <EmptyState icon={School} title="Öğrencisi olan sınıf yok" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Panel
        title={`${ayAdi(veri.ay)} · okul geneli`}
        description={`${veri.siniflar.length} sınıf · ${top.toplam} öğrenci`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1" role="group" aria-label="Ay">
              <button type="button" className="ui-btn-mini" aria-label="Önceki ay" title="Önceki ay" disabled={veri.ay <= enEski} onClick={() => ayDegis(-1)}>
                <ChevronLeft className="w-4 h-4" aria-hidden />
              </button>
              <button type="button" className="ui-btn-mini" aria-label="Sonraki ay" title="Sonraki ay" disabled={veri.ay >= buAy} onClick={() => ayDegis(1)}>
                <ChevronRight className="w-4 h-4" aria-hidden />
              </button>
            </div>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={() => void pdf()}>
              <FileDown className="w-3.5 h-3.5" aria-hidden />
              PDF
            </button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={() => void excel()}>
              <Download className="w-3.5 h-3.5" aria-hidden />
              Excel
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {/* Aşama 621: halka grafik + yönlendirilen not sayısı */}
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <AramaHalkasi gorusuldu={top.gorusuldu} gorusulemedi={top.gorusulemedi} aranmadi={top.aranmadi} />
            <div>
              <div className="text-2xl font-bold tracking-tight text-fg tabular-nums">{top.yonlendirilen}</div>
              <div className="text-xs text-muted">Yönlendirilen not</div>
            </div>
          </div>
          {/* Aşama 475: bu ay hangi konular konuşuldu (öğretmenlerin seçtiği etiketlerden) */}
          {Object.keys(konu).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted">Konular:</span>
              {GORUSME_KONULARI.filter((x) => konu[x.k]).map((x) => (
                <span key={x.k} className={x.k === 'olumlu' ? 'ui-chip ui-chip-success' : 'ui-chip ui-chip-neutral'}>
                  {x.ad} <b className="tabular-nums">{konu[x.k]}</b>
                </span>
              ))}
            </div>
          )}
        </div>
      </Panel>

      {/* Aşama 621: sınıf kartları (eşit boy; en az görüşülen sınıf da kendi yerinde, sıra sınıf sırası) */}
      <ul className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3" aria-label="Sınıflar">
        {veri.siniflar.map((s) => {
          const o = oran(s.gorusuldu, s.toplam);
          const secili = acikSinif?.class_id === s.class_id;
          return (
            <li key={s.class_id}>
              <button
                type="button"
                aria-pressed={secili}
                onClick={() => sinifSec(secili ? null : s)}
                className={cx(
                  'ui-card w-full h-full text-left px-3.5 py-3 flex flex-col gap-2 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-strong active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                  secili && 'border-brand ring-1 ring-brand'
                )}
                data-serbest="sınıf kartı: kart tümüyle seçim düğmesi"
              >
                <span className="flex items-center gap-2">
                  <b className="text-sm text-fg">{s.ad}</b>
                  <span className={cx('ui-chip ml-auto tabular-nums', o >= 50 ? 'ui-chip-success' : o >= 25 ? 'ui-chip-warning' : 'ui-chip-danger')}>%{o}</span>
                </span>
                <span className="text-xs text-muted truncate" title={s.ogretmen_ad}>
                  {s.ogretmen_ad ? kisaAd(s.ogretmen_ad) : 'Sınıf öğretmeni yok'}
                </span>
                <span className="flex h-1.5 rounded-full bg-surface-2 overflow-hidden gap-0.5" aria-hidden>
                  <span className="bg-success rounded-full" style={{ width: `${o}%` }} />
                  <span className="bg-warning rounded-full" style={{ width: `${oran(s.gorusulemedi, s.toplam)}%` }} />
                </span>
                <span className="text-2xs text-muted tabular-nums mt-auto">
                  {s.gorusuldu}/{s.toplam}
                  {s.gorusulemedi ? ` · ${s.gorusulemedi} ulaşılamadı` : ''}
                  {s.yonlendirilen ? ` · ${s.yonlendirilen} yönl.` : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div ref={notRef} className="scroll-mt-4">
        {acikSinif && <SinifNotlari sinif={acikSinif} ay={veri.ay} surum={surum} yenile={yenile} />}
      </div>
    </div>
  );
};

export default OkulGeneli;
