// Aşama 618: genişlik animasyonu kaldırıldı ve transition-all → transition (animasyonda yalnız transform/opacity/renk)
// ============================================================================
// Aşama 409: VELİ İLETİŞİMİ › OKUL GENELİ (idare: müdür, kurum yöneticisi, "iletişim" alanı açık müdür yrd.).
//  Sınıf × ay: görüşülen / görüşülemeyen / aranmayan / yönlendirilen (sql/409 veli_okul_tablosu; yetkiyi SQL denetler).
//  "Aç" → o sınıfın öğrencileri ve ayın bütün kayıtları (okunur; kim yazdı görünür). Excel: bu tablo.
//  Canlı: kurum kanalındaki 'veli_kurum' sinyali + sekmeye dönüş.
// Aşama 414: İDARE TAKİBİ — "Aylık arama | Veli toplantıları". Aylık aramada ay seçimi (son 12 ay) ve PDF + Excel;
//  toplantılarda seçilen toplantının sınıf sınıf randevu / gelen durumu, masasını kapatan öğretmenler ve rapor (PDF + Excel).
//  Yetki yine sunucuda (veli_okul_tablosu / veli_toplanti_durum yalnız idareye).
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, FileDown, School } from 'lucide-react';
import { EmptyState, Modal, Panel, Segmented } from '../../ui/kit';
import { SelectBox } from '../FormParts';
import { dataService } from '../../../services/dataService';
import { toplantiGunu, type Toplanti } from '../../../lib/veliRandevu';
import { RaporPenceresi, ToplantiDurumPaneli } from './ToplantiRaporu';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { hataBildir } from '../../../lib/bildirim';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { GORUSME_KONULARI, ayAdi, kisaAd, oran, type OkulSinifi, type SinifKaydiOgrenci, type SatirDurumu } from '../../../lib/veliArama';
import { veliKonuOzet, veliOkulTablosu, veliSinifKayitlari } from '../../../services/veliIletisimService';
import { KayitSatiri } from './AramaKaydiPenceresi';

const TABLOLAR = ['veli_kurum'] as const;
const DURUM: Record<SatirDurumu, [string, string]> = {
  gorusuldu: ['Görüşüldü', 'ui-chip ui-chip-success'],
  tekrar_bugun: ['Tekrar aranacak', 'ui-chip ui-chip-warning'],
  tekrar: ['Tekrar aranacak', 'ui-chip ui-chip-warning'],
  aranmadi: ['Aranmadı', 'ui-chip ui-chip-neutral'],
};

/** 'YYYY-MM-01' ± n ay */
const ayKaydir = (ay: string, n: number) => {
  const [y, m] = ay.slice(0, 7).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
};

const SinifPenceresi: React.FC<{ sinif: OkulSinifi; ay: string; surum: number; onClose: () => void }> = ({ sinif, ay, surum, onClose }) => {
  const [liste, setListe] = useState<SinifKaydiOgrenci[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  useEffect(() => {
    let iptal = false;
    veliSinifKayitlari(sinif.class_id, ay)
      .then((l) => !iptal && (setListe(l), setHata(null)))
      .catch((e) => !iptal && setHata(e instanceof Error ? e.message : 'Okunamadı.'));
    return () => {
      iptal = true;
    };
  }, [sinif.class_id, ay, surum]);
  return (
    <Modal open onClose={onClose} size="md" icon={School} title={`${sinif.ad} veli görüşmeleri · ${ayAdi(ay)}`} description={sinif.ogretmen_ad ? `Sınıf öğretmeni ${sinif.ogretmen_ad}` : 'Sınıf öğretmeni yok'} id="veli-sinif-kayit">
      <div className="px-5 py-4">
        {hata ? (
          <p className="text-xs text-danger-fg">{hata}</p>
        ) : !liste ? (
          <Yukleniyor metin="Kayıtlar yükleniyor…" />
        ) : (
          <ul className="divide-y divide-line">
            {liste.map((o) => (
              <li key={o.id} className="py-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <b className="text-sm text-fg">{o.ad}</b>
                  <span className="text-2xs text-muted tabular-nums">No {o.no}</span>
                  <span className={`${DURUM[o.durum][1]} ml-auto`}>{DURUM[o.durum][0]}</span>
                </div>
                {o.kayitlar.length > 0 && (
                  <ul className="mt-1">
                    {o.kayitlar.map((k) => (
                      <KayitSatiri key={k.id} k={k} ogretmenGoster />
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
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
    </div>
  );
};

const AramaTakibi: React.FC = () => {
  const surum = useTabloSurumu(TABLOLAR);
  const [veri, setVeri] = useState<{ ay: string; bugun: string; siniflar: OkulSinifi[] } | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [acik, setAcik] = useState<OkulSinifi | null>(null);
  const [ay, setAy] = useState<string | null>(null); // null: bu ay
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
    const g = () => document.visibilityState === 'visible' && oku();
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
  const enEski = ayKaydir(buAy, -11);
  const ayDegis = (n: number) => {
    const y = ayKaydir(veri.ay, n);
    setAy(y >= buAy ? null : y);
  };
  if (!veri.siniflar.length) {
    return (
      <div className="ui-card">
        <EmptyState icon={School} title="Öğrencisi olan sınıf yok" />
      </div>
    );
  }
  const y = (n: number) => `${oran(n, top.toplam)}%`;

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
          <div className="flex flex-wrap items-end gap-x-7 gap-y-3">
            <div>
              <div className="text-2xl font-bold tracking-tight text-fg tabular-nums">%{oran(top.gorusuldu, top.toplam)}</div>
              <div className="text-xs text-muted">Veliyle görüşüldü</div>
            </div>
            <div>
              <div className="text-2xl font-bold tracking-tight text-warning-fg tabular-nums">{top.gorusulemedi}</div>
              <div className="text-xs text-muted">Görüşülemedi</div>
            </div>
            <div>
              <div className="text-2xl font-bold tracking-tight text-fg tabular-nums">{top.aranmadi}</div>
              <div className="text-xs text-muted">Aranmadı</div>
            </div>
            <div>
              <div className="text-2xl font-bold tracking-tight text-fg tabular-nums">{top.yonlendirilen}</div>
              <div className="text-xs text-muted">Yönlendirilen not</div>
            </div>
          </div>
          <div className="flex h-2 rounded-full bg-surface-2 overflow-hidden" role="img" aria-label={`Okulda velilerin yüzde ${oran(top.gorusuldu, top.toplam)} kadarıyla görüşüldü`}>
            <span className="bg-success" style={{ width: y(top.gorusuldu) }} />
            <span className="bg-warning" style={{ width: y(top.gorusulemedi) }} />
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

      <div className="ui-card overflow-hidden">
        <div className="hidden md:grid grid-cols-[5rem_minmax(0,1fr)_14rem_6rem_6rem_6rem_7rem] gap-3 px-4 h-9 items-center bg-surface-2 text-3xs font-semibold uppercase tracking-wider text-muted">
          <span>Sınıf</span>
          <span>Sınıf öğretmeni</span>
          <span>Görüşülen</span>
          <span>Görüşülemedi</span>
          <span>Aranmadı</span>
          <span>Yönl.</span>
          <span className="sr-only">İşlem</span>
        </div>
        <ul>
          {veri.siniflar.map((s) => {
            const o = oran(s.gorusuldu, s.toplam);
            return (
              <li key={s.class_id} className="border-t border-line first:border-t-0">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[5rem_minmax(0,1fr)_14rem_6rem_6rem_6rem_7rem] gap-x-3 gap-y-1.5 px-4 py-3 md:py-2.5 items-center">
                  <b className="text-sm text-fg">{s.ad}</b>
                  <span className="hidden md:block text-xs text-fg-2 truncate" title={s.ogretmen_ad}>
                    {s.ogretmen_ad ? kisaAd(s.ogretmen_ad) : '—'}
                  </span>
                  <div className="col-span-2 md:col-span-1 row-start-2 md:row-start-auto flex items-center gap-2">
                    <span className="flex-1 flex h-1.5 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
                      <span className={o >= 50 ? 'bg-success' : 'bg-warning'} style={{ width: `${o}%` }} />
                    </span>
                    <span className="text-xs text-fg-2 tabular-nums w-16 text-right">
                      {s.gorusuldu}/{s.toplam}
                    </span>
                  </div>
                  <span className="hidden md:block text-xs tabular-nums text-warning-fg">{s.gorusulemedi || '—'}</span>
                  <span className="hidden md:block text-xs tabular-nums text-fg-2">{s.aranmadi || '—'}</span>
                  <span className="hidden md:block text-xs tabular-nums text-fg-2">{s.yonlendirilen || '—'}</span>
                  <div className="row-start-1 col-start-2 md:row-start-auto md:col-start-auto flex md:justify-end">
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={() => setAcik(s)}>
                      Aç
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {acik && <SinifPenceresi sinif={acik} ay={veri.ay} surum={surum} onClose={() => setAcik(null)} />}
    </div>
  );
};

export default OkulGeneli;
