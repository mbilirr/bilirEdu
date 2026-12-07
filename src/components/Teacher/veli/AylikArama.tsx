// Aşama 618: genişlik animasyonu kaldırıldı ve transition-all → transition (animasyonda yalnız transform/opacity/renk)
// ============================================================================
// Aşama 408: VELİ İLETİŞİMİ › AYLIK ARAMA (sınıf öğretmeni).
//  Liste her ay kendiliğinden: sınıf öğretmeni olduğu sınıfların öğrencileri + o ayki kendi kayıtları (sql/408).
//  Numaraya dokununca telefon araması başlar ve kayıt penceresi açılır; aranan velinin yakınlığı seçili gelir.
//  Tam senkron: kayıt sonrası sunucudan dönen satır hemen yazılır; canlı sinyal (kişinin kanalı), sekmeye dönüş ve
//  5 dakikada bir sunucudan yeniden okunur. Sayılar yalnız sunucudaki kayıtlardan hesaplanır (lib/veliArama).
// Aşama 621: başlıkta ‹ › ile geçmiş aylar (son 12 ay; okunur: kayıt yok, notlar "Ayrıntı"da). Kayıt penceresinde
//  "Kaydet ve sıradaki": kaydedince listedeki bir sonraki aranacak öğrencinin penceresi açılır (lib sonrakiAranacak).
// ============================================================================
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, FileDown, Phone, Search, Users } from 'lucide-react';
import { EmptyState, Panel, Segmented, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { normalizeTurkish } from '../../../utils/turkishSearch';
import {
  AY_GERI,
  aramaOzeti,
  aramaSirala,
  ayKaydir,
  sonrakiAranacak,
  aySonunaGun,
  ayAdi,
  kisaGun,
  satirDurumu,
  veliRenkSinif,
  telBaglantisi,
  telKisa,
  type AramaKaydi,
  type AramaListesi,
  type AramaOgrenci,
  type SatirDurumu,
  type VeliKisi,
} from '../../../lib/veliArama';
import { veliAramaListesi } from '../../../services/veliIletisimService';
import { hataBildir } from '../../../lib/bildirim';
import { VeliRenkAciklama } from './VeliRenkAciklama';
import { AramaKaydiPenceresi } from './AramaKaydiPenceresi';

/** Canlı dinlenen tablolar (modül düzeyinde sabit) */
const CANLI_TABLOLAR = ['veli_gorusme', 'veli_yonlendirme'] as const;
const YENILEME_MS = 5 * 60 * 1000;

type Suzgec = 'aranacak' | 'gorusuldu' | 'hepsi';

const DURUM_CHIP: Record<SatirDurumu, string> = {
  tekrar_bugun: 'ui-chip ui-chip-warning',
  tekrar: 'ui-chip ui-chip-warning',
  aranmadi: 'ui-chip ui-chip-neutral',
  gorusuldu: 'ui-chip ui-chip-success',
};

function durumYazi(tur: SatirDurumu, son: AramaKaydi | null, bugun: string): string {
  if (tur === 'gorusuldu') return `Görüşüldü · ${son ? kisaGun(son.created_at.slice(0, 10)) : ''}`;
  if (tur === 'aranmadi') return 'Aranmadı';
  const t = son?.tekrar_tarihi || bugun;
  return `Tekrar · ${t === bugun ? 'bugün' : t < bugun ? `${kisaGun(t)} (geçti)` : kisaGun(t)}`;
}

const HEDEF_AD = { idare: 'İdareye', rehberlik: 'Rehberliğe' } as const;

export const AylikArama: React.FC = () => {
  const surum = useTabloSurumu(CANLI_TABLOLAR);
  const [liste, setListe] = useState<AramaListesi | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [suzgec, setSuzgec] = useState<Suzgec | null>(null);
  const [arama, setArama] = useState('');
  const aranan = useDeferredValue(arama);
  const [pencere, setPencere] = useState<{ ogrenciId: string; veliSira: number | null } | null>(null);
  const [ay, setAy] = useState<string | null>(null); // Aşama 621: null = bu ay
  const istek = useRef(0);

  const oku = useCallback(async () => {
    const no = ++istek.current;
    try {
      const l = await veliAramaListesi(ay || undefined);
      if (no === istek.current) {
        setListe(l);
        setHata(null);
      }
    } catch (e) {
      if (no === istek.current) setHata(e instanceof Error ? e.message : 'Veli listesi okunamadı.');
    }
  }, [ay]);
  useEffect(() => {
    void oku();
  }, [oku, surum]);
  // sekmeye dönünce ve 5 dakikada bir (ay ya da gün değişmiş, sınıf listesi güncellenmiş olabilir)
  useEffect(() => {
    const gorunur = () => document.visibilityState === 'visible' && void oku();
    document.addEventListener('visibilitychange', gorunur);
    const zaman = setInterval(() => document.visibilityState === 'visible' && void oku(), YENILEME_MS);
    return () => {
      document.removeEventListener('visibilitychange', gorunur);
      clearInterval(zaman);
    };
  }, [oku]);

  const bugun = liste?.bugun || '';
  const sinifSirasi = useMemo(() => (liste?.siniflar || []).map((s) => s.id), [liste]);
  const sinifAd = useMemo(() => new Map((liste?.siniflar || []).map((s) => [s.id, s.ad])), [liste]);
  const sirali = useMemo(() => (liste ? aramaSirala(liste.ogrenciler, bugun, sinifSirasi) : []), [liste, bugun, sinifSirasi]);
  const ozet = useMemo(() => aramaOzeti(sirali, bugun), [sirali, bugun]);
  const aranacak = ozet.toplam - ozet.gorusuldu;
  const gecmisListe = !!liste && !!bugun && liste.ay < `${bugun.slice(0, 7)}-01`; // Aşama 621: geçmiş ayda hepsi açılır
  const gorunenSuzgec: Suzgec = suzgec || (aranacak > 0 && !gecmisListe ? 'aranacak' : 'hepsi');

  const gorunen = useMemo(() => {
    const q = normalizeTurkish(aranan.trim());
    return sirali.filter((o) => {
      const tur = satirDurumu(o, bugun).tur;
      if (gorunenSuzgec === 'aranacak' && tur === 'gorusuldu') return false;
      if (gorunenSuzgec === 'gorusuldu' && tur !== 'gorusuldu') return false;
      return !q || normalizeTurkish(`${o.ad} ${o.no}`).includes(q);
    });
  }, [sirali, bugun, gorunenSuzgec, aranan]);

  // Kayıt sonrası: sunucunun döndürdüğü satır hemen listeye yazılır (canlı sinyal ayrıca doğrular)
  const kaydedildi = useCallback((k: AramaKaydi) => {
    setListe((l) =>
      l
        ? {
            ...l,
            ogrenciler: l.ogrenciler.map((o) =>
              o.id !== k.student_id
                ? o
                : { ...o, kayitlar: o.kayitlar.some((x) => x.id === k.id) ? o.kayitlar.map((x) => (x.id === k.id ? k : x)) : [...o.kayitlar, k] }
            ),
          }
        : l
    );
  }, []);

  // Numaraya dokunulunca arama uygulaması açılır; kayıt penceresi hemen hazırlanır (dönüşte açık bulunur)
  const ara = useCallback((o: AramaOgrenci, v: VeliKisi) => {
    window.setTimeout(() => setPencere({ ogrenciId: o.id, veliSira: v.sira }), 400);
  }, []);

  if (hata && !liste) return <YuklemeHatasi mesaj={hata} onTekrar={() => void oku()} />;
  if (!liste) return <Yukleniyor metin="Veli listesi yükleniyor…" />;

  if (!liste.siniflar.length) {
    return (
      <div className="ui-card">
        <EmptyState
          icon={Users}
          title="Sınıf öğretmeni olduğunuz bir sınıf yok"
          description="Aylık veli araması sınıf öğretmenleri içindir. Sınıf öğretmenliği Kişiler › Sınıflar ve dersler bölümünden verilir."
        />
      </div>
    );
  }

  const acikOgrenci = pencere ? liste.ogrenciler.find((o) => o.id === pencere.ogrenciId) || null : null;
  // Aşama 621: geçmiş ay okunur; sıradaki = kaydetmeden önceki sırada bu öğrenciden sonraki ilk aranacak
  const buAy = `${bugun.slice(0, 7)}-01`;
  const gecmisAy = gecmisListe;
  const enEski = ayKaydir(buAy, -AY_GERI);
  const ayDegis = (n: number) => {
    const y = ayKaydir(liste.ay, n);
    setPencere(null);
    setSuzgec(null);
    setAy(y >= buAy ? null : y);
  };
  const sonraki = acikOgrenci && !gecmisAy ? sonrakiAranacak(gorunen, acikOgrenci.id, bugun) : null;
  // Aşama 621: bu ayın görüşme notları PDF (yalnız bu öğretmenin kayıtları; sunucu zaten yalnız onları verir)
  const notPdf = async () => {
    try {
      const r = await import('../../../lib/veliRapor');
      const { dataService } = await import('../../../services/dataService');
      await r.aramaNotlariPdf(
        `Veli araması notlarım · ${ayAdi(liste.ay)}`,
        `${siniflarYazi} · görüşülen ${ozet.gorusuldu} / ${ozet.toplam} · ulaşılamadı ${ozet.gorusulemedi} · aranmadı ${ozet.aranmadi}`,
        sirali.map((o) => ({ no: o.no, ad: o.ad, sinif: liste.siniflar.length > 1 ? sinifAd.get(o.class_id) : undefined, durum: satirDurumu(o, bugun).tur, kayitlar: o.kayitlar })),
        dataService.getMyKurum().kurumName || '',
        `veli-arama-notlarim-${liste.ay.slice(0, 7)}.pdf`,
        false
      );
    } catch (e) {
      hataBildir('PDF hazırlanamadı', e instanceof Error ? e.message : undefined);
    }
  };
  const siniflarYazi = liste.siniflar.map((s) => s.ad).join(' · ');
  const kalan = aySonunaGun(bugun);
  const yuzde = (n: number) => (ozet.toplam ? `${(n / ozet.toplam) * 100}%` : '0%');
  let sonSinif = '';

  return (
    <div className="space-y-4">
      <Panel
        title={`${ayAdi(liste.ay)} aramaları`}
        description={`${siniflarYazi} sınıf öğretmeni${gecmisAy ? ' · geçmiş ay (okunur)' : ''}`}
        actions={
          <div className="flex items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Ay">
            <button type="button" className="ui-btn-mini" aria-label="Önceki ay" title="Önceki ay" disabled={liste.ay <= enEski} onClick={() => ayDegis(-1)}>
              <ChevronLeft className="w-4 h-4" aria-hidden />
            </button>
            <button type="button" className="ui-btn-mini" aria-label="Sonraki ay" title="Sonraki ay" disabled={!gecmisAy} onClick={() => ayDegis(1)}>
              <ChevronRight className="w-4 h-4" aria-hidden />
            </button>
          </div>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={() => void notPdf()} title="Bu ayın görüşme notları">
            <FileDown className="w-3.5 h-3.5" aria-hidden />
            PDF
          </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-x-7 gap-y-3">
            <div>
              <div className="text-2xl font-bold tracking-tight text-fg tabular-nums">
                {ozet.gorusuldu}
                <span className="text-sm font-medium text-muted"> / {ozet.toplam}</span>
              </div>
              <div className="text-xs text-muted">Görüşüldü</div>
            </div>
            <div>
              <div className="text-2xl font-bold tracking-tight text-warning-fg tabular-nums">{ozet.gorusulemedi}</div>
              <div className="text-xs text-muted">Görüşülemedi</div>
            </div>
            <div>
              <div className="text-2xl font-bold tracking-tight text-fg tabular-nums">{ozet.aranmadi}</div>
              <div className="text-xs text-muted">Aranmadı</div>
            </div>
            <div className="flex flex-wrap gap-2 sm:ml-auto">
              {!gecmisAy && ozet.bugun > 0 && <span className="ui-chip ui-chip-warning">Bugün tekrar aranacak: {ozet.bugun}</span>}
              {!gecmisAy && <span className="ui-chip ui-chip-neutral">{kalan === 0 ? 'Ayın son günü' : `Ay sonuna ${kalan} gün`}</span>}
            </div>
          </div>
          <div
            className="flex h-2 rounded-full bg-surface-2 overflow-hidden"
            role="img"
            aria-label={`${ozet.toplam} velinin ${ozet.gorusuldu} tanesiyle görüşüldü, ${ozet.gorusulemedi} tanesine ulaşılamadı`}
          >
            <span className="bg-success" style={{ width: yuzde(ozet.gorusuldu) }} />
            <span className="bg-warning" style={{ width: yuzde(ozet.gorusulemedi) }} />
          </div>
        </div>
      </Panel>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <Segmented
          size="sm"
          value={gorunenSuzgec}
          onChange={setSuzgec}
          items={[
            { value: 'aranacak', label: `Aranacak ${aranacak}` },
            { value: 'gorusuldu', label: `Görüşüldü ${ozet.gorusuldu}` },
            { value: 'hepsi', label: `Hepsi ${ozet.toplam}` },
          ]}
        />
        <label className="relative sm:ml-auto sm:w-64">
          <Search className="w-3.5 h-3.5 text-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
          <span className="sr-only">Öğrenci ara</span>
          <input
            id="veli-arama-ara"
            className="ui-field h-8 pl-8"
            type="search"
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder="Ad ya da numara ara"
            autoComplete="off"
          />
        </label>
      </div>

      <VeliRenkAciklama tamam="Görüşüldü" />
      {gorunen.length === 0 ? (
        <div className="ui-card">
          <EmptyState
            icon={gorunenSuzgec === 'aranacak' && !aranan ? Check : Search}
            title={gorunenSuzgec === 'aranacak' && !aranan ? `${ayAdi(liste.ay)} ayında aranacak veli kalmadı` : 'Eşleşen öğrenci yok'}
            description={gorunenSuzgec === 'aranacak' && !aranan ? 'Bütün velilerle görüşüldü. Kayıtlar “Görüşüldü” sekmesinde.' : undefined}
          />
        </div>
      ) : (
        <div className="ui-card overflow-hidden">
          <div className="hidden md:grid grid-cols-[3.5rem_minmax(0,1fr)_17rem_10rem_7rem] gap-3 px-4 h-9 items-center bg-surface-2 text-3xs font-semibold uppercase tracking-wider text-muted">
            <span>No</span>
            <span>Öğrenci</span>
            <span>{gecmisAy ? 'Kayıt' : 'Veli (aramak için dokunun)'}</span>
            <span>Durum</span>
            <span className="sr-only">İşlem</span>
          </div>
          <ul>
            {gorunen.map((o) => {
              const { tur, son } = satirDurumu(o, bugun);
              const baslik = liste.siniflar.length > 1 && o.class_id !== sonSinif;
              sonSinif = o.class_id;
              const yonlendi = (son?.yonlendirme || []).map((y) => HEDEF_AD[y.hedef]).join(' ve ');
              return (
                <li key={o.id} className="border-t border-line first:border-t-0">
                  {baslik && <div className="px-4 pt-3 pb-1 ui-eyebrow">{sinifAd.get(o.class_id) || ''}</div>}
                  <div className={cx('grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[3.5rem_minmax(0,1fr)_17rem_10rem_7rem] gap-x-3 gap-y-2 px-4 py-3 md:py-2.5 items-center', veliRenkSinif(o.cinsiyet, tur === 'gorusuldu'))}>
                    <span className="hidden md:block text-xs text-muted tabular-nums">{o.no}</span>
                    <div className="min-w-0">
                      <div className="veli-ad text-sm font-semibold text-fg truncate" title={o.ad}>
                        {o.ad}
                      </div>
                      <div className="md:hidden text-2xs text-muted tabular-nums">No {o.no}</div>
                    </div>
                    <div className="col-span-2 md:col-span-1 row-start-2 md:row-start-auto flex flex-wrap gap-1.5">
                      {gecmisAy ? (
                        <span className="text-xs text-muted">{o.kayitlar.length ? `${o.kayitlar.length} kayıt` : 'Kayıt yok'}</span>
                      ) : o.veliler.filter((v) => telBaglantisi(v.tel)).length ? (
                        o.veliler
                          .filter((v) => telBaglantisi(v.tel))
                          .map((v) => (
                            <a
                              key={v.sira}
                              href={telBaglantisi(v.tel)}
                              onClick={() => ara(o, v)}
                              className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 justify-start gap-1.5 tabular-nums"
                              title={v.hatali ? 'Bu numara hatalı bildirildi; idare ya da rehberlik güncelleyince uyarı kalkar' : `${v.yakinlik || 'Veli'}${v.ad ? ` ${v.ad}` : ''} · ${telKisa(v.tel)} numarasını ara`}
                              aria-label={`${v.yakinlik || 'Veli'}${v.ad ? ` ${v.ad}` : ''} numarasını ara`}
                            >
                              <Phone className={cx('w-3.5 h-3.5 shrink-0', v.hatali ? 'text-danger-fg' : 'text-success')} aria-hidden />
                              <span className="truncate">{v.yakinlik || 'Veli'}</span>
                              <span className={cx('font-normal ml-auto', v.hatali ? 'text-danger-fg' : 'text-muted')}>{v.hatali ? 'hatalı' : `••${v.tel.replace(/\D/g, '').slice(-2)}`}</span>
                            </a>
                          ))
                      ) : (
                        <span className="text-xs text-muted">Telefon kayıtlı değil</span>
                      )}
                    </div>
                    <div className="row-start-3 md:row-start-auto min-w-0">
                      {/* Aşama 475: numara hatalı ve takip günü */}
                      {tur === 'aranmadi' && o.kayitlar.at(-1)?.numara_hatali ? (
                        <span className="ui-chip ui-chip-danger">Numara hatalı</span>
                      ) : tur === 'gorusuldu' && son?.takip_tarihi && son.takip_tarihi <= bugun ? (
                        <span className="ui-chip ui-chip-warning">Takip · {son.takip_tarihi === bugun ? 'bugün' : `${kisaGun(son.takip_tarihi)} (geçti)`}</span>
                      ) : (
                        <span className={DURUM_CHIP[tur]}>{durumYazi(tur, son, bugun)}</span>
                      )}
                      {tur === 'gorusuldu' && son?.takip_tarihi && son.takip_tarihi > bugun && <div className="text-2xs text-muted mt-1">Takip {kisaGun(son.takip_tarihi)}</div>}
                      {yonlendi && <div className="text-2xs text-muted mt-1 truncate">{yonlendi} yönlendirildi</div>}
                    </div>
                    <div className="row-start-1 col-start-2 md:row-start-auto md:col-start-auto flex md:justify-end">
                      <button
                        type="button"
                        className={cx('ui-btn ui-btn-sm h-8 w-28', tur === 'gorusuldu' || gecmisAy ? 'ui-btn-secondary' : 'ui-btn-primary')}
                        disabled={gecmisAy && !o.kayitlar.length}
                        onClick={() => setPencere({ ogrenciId: o.id, veliSira: null })}
                      >
                        {tur === 'gorusuldu' || gecmisAy ? 'Ayrıntı' : 'Kaydet'}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {acikOgrenci && (
        <AramaKaydiPenceresi
          key={acikOgrenci.id}
          ogrenci={acikOgrenci}
          sinifAd={sinifAd.get(acikOgrenci.class_id) || ''}
          ay={liste.ay}
          bugun={bugun}
          veliSira={pencere?.veliSira ?? null}
          onKaydedildi={kaydedildi}
          salt={gecmisAy}
          onSonraki={sonraki ? () => setPencere({ ogrenciId: sonraki.id, veliSira: null }) : undefined}
          sonrakiAd={sonraki?.ad}
          onClose={() => setPencere(null)}
        />
      )}
    </div>
  );
};

export default AylikArama;
