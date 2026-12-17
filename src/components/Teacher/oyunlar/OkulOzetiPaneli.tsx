// ============================================================================
// Aşama 642: Oyunlar › Oyunlarım › Okul (yalnız idare: kurum yöneticisi, Müdür, Müdür Yrd.)
// Dönemde hazırlanan oyunlar: dört sayı (oyun, katılan öğrenci, cevaplanan soru, ortalama başarı) ve
// öğretmene / sınıfa göre katılım ve başarı. Öğrenci adı ve sıralama yok. Veri RLS ile okunur (oyo381_select:
// idare kurumundaki serbest olmayan bütün oyunları görür); SQL gerekmez. Sonuç değişince kendiliğinden tazelenir.
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { Panel, StatCard } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { SelectBox } from '../FormParts';
import { OYUN_LISTE_TABLOSU, OYUN_SONUC_TABLOSU, PEKISTIRME_NOTU, listKatilimSatirlari, listOkulOyunlari } from '../../../services/oyunOturumService';
import { ayBasi, haftaBasi, okulOzeti, type OkulOzeti, type OkulSatiri } from '../../../lib/oyunOzet';
import { useTabloSurumu } from '../../../lib/tabloSurumu';

type Donem = 'hafta' | 'ay';
const DONEM_AD: Record<Donem, string> = { hafta: 'Bu hafta', ay: 'Bu ay' };
const sayi = (n: number) => n.toLocaleString('tr-TR');
const yz = (n: number | null) => (n === null ? '—' : `%${n}`);
const OKUL_TABLOLARI = [...OYUN_LISTE_TABLOSU, ...OYUN_SONUC_TABLOSU] as const;

const Tablo: React.FC<{ id: string; baslik: string; ilk: string; satirlar: OkulSatiri[]; onSatir?: (s: OkulSatiri) => void }> = ({ id, baslik, ilk, satirlar, onSatir }) => (
  <Panel title={baslik} description={`${satirlar.length} ${ilk === 'Öğretmen' ? 'öğretmen' : 'sınıf'}`} className="min-w-0">
    {satirlar.length === 0 ? (
      <p className="py-6 text-center text-xs text-muted">Bu dönemde oyun yok.</p>
    ) : (
      <div className="max-h-80 overflow-y-auto">
        <table className="w-full table-fixed text-sm" id={id}>
          <thead>
            <tr className="border-b border-line text-2xs font-semibold text-subtle">
              <th className="py-2 pr-2 text-left">{ilk}</th>
              <th className="w-14 px-2 py-2 text-right">Oyun</th>
              <th className="w-18 px-2 py-2 text-right" title="Oyunu bitiren öğrenci / oyunun sınıflarındaki öğrenci">
                Katılım
              </th>
              <th className="w-16 py-2 pl-2 text-right" title={PEKISTIRME_NOTU}>
                Başarı
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {satirlar.map((s) => (
              <tr key={s.anahtar} className={onSatir ? 'hover:bg-surface-2' : undefined}>
                <td className="truncate py-2 pr-2 font-medium text-fg" title={s.ad}>
                  {onSatir ? (
                    <button type="button" className="ui-link max-w-full truncate" onClick={() => onSatir(s)}>
                      {s.ad}
                    </button>
                  ) : (
                    s.ad
                  )}
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{s.oyun}</td>
                <td className={'px-2 py-2 text-right tabular-nums ' + (s.katilim !== null && s.katilim < 50 ? 'text-warning-fg font-semibold' : '')}>{yz(s.katilim)}</td>
                <td className="py-2 pl-2 text-right tabular-nums">{yz(s.basari)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </Panel>
);

export const OkulOzetiPaneli: React.FC<{ mevcut: (classId: string) => number; onOgretmen: (id: string) => void; ust?: React.ReactNode }> = ({ mevcut, onOgretmen, ust }) => {
  const [donem, setDonem] = useState<Donem>('ay');
  const [ozet, setOzet] = useState<OkulOzeti | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [tekrar, setTekrar] = useState(0);
  const surum = useTabloSurumu(OKUL_TABLOLARI, true, 4000);

  useEffect(() => {
    let iptal = false;
    const bas = (donem === 'hafta' ? haftaBasi() : ayBasi()).toISOString();
    (async () => {
      try {
        const oyunlar = await listOkulOyunlari(bas);
        const satirlar = await listKatilimSatirlari(oyunlar.map((o) => o.id));
        if (iptal) return;
        setOzet(okulOzeti(oyunlar, satirlar, mevcut));
        setHata(null);
      } catch (e) {
        if (!iptal) setHata(e instanceof Error ? e.message : 'Okul özeti yüklenemedi.');
      }
    })();
    return () => {
      iptal = true;
    };
  }, [donem, surum, tekrar, mevcut]);

  const okulMevcut = useMemo(() => (ozet ? ozet.siniflar.reduce((n, s) => n + mevcut(s.anahtar), 0) : 0), [ozet, mevcut]);

  return (
    <section className="space-y-3" aria-label="Okul özeti" id="oyun-okul-ozeti">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {ust}
        <SelectBox aria-label="Dönem" value={donem} onChange={(e) => setDonem(e.target.value as Donem)} className="ui-field cursor-pointer w-32">
          {(Object.keys(DONEM_AD) as Donem[]).map((d) => (
            <option key={d} value={d}>
              {DONEM_AD[d]}
            </option>
          ))}
        </SelectBox>
      </div>
      {hata && <YuklemeHatasi mesaj={hata} onTekrar={() => setTekrar((n) => n + 1)} />}
      {!hata && !ozet && <Yukleniyor satir={3} metin="Okul özeti hazırlanıyor…" />}
      {ozet && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Hazırlanan oyun" value={sayi(ozet.oyun)} hint={`${ozet.ogretmen} öğretmen · ${DONEM_AD[donem].toLocaleLowerCase('tr-TR')}`} />
            <StatCard label="Katılan öğrenci" value={sayi(ozet.katilanOgrenci)} hint={okulMevcut ? `Oyun verilen sınıflarda ${sayi(okulMevcut)} öğrenciden` : 'Oyun verilen sınıf yok'} />
            <StatCard label="Cevaplanan soru" value={sayi(ozet.cevaplanan)} hint="Öğretmenlerin verdiği oyunlarda" />
            <StatCard label="Ortalama başarı" value={yz(ozet.basari)} hint="Bitirilen oyunlarda doğru oranı · hafıza ve çark hariç" /> {/* Aşama 740 (K3) */}
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Tablo id="oyun-okul-ogretmen" baslik="Öğretmenlere Göre" ilk="Öğretmen" satirlar={ozet.ogretmenler} onSatir={(s) => onOgretmen(s.anahtar)} />
            <Tablo id="oyun-okul-sinif" baslik="Sınıflara Göre" ilk="Sınıf" satirlar={ozet.siniflar} />
          </div>
        </>
      )}
    </section>
  );
};
