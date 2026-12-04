// ============================================================================
// Aşama 504: Koçluk › öğrenci penceresi › "Öz değerlendirme" ve "Öğretmen görüşleri".
//  • Öz değerlendirme: öğrencinin son 6 haftası (1 çok zor … 5 çok iyi), en zorlandığı ders ve koçuna notu.
//    Not yalnız koçta ve grubu okuyanlarda (müdür, rehberlik) görünür.
//  • Öğretmen görüşleri: öğretmen başına en yeni yanıt (son 90 gün); bekleyen istekler önce.
//    "Görüş iste" yalnız grubun koçunda (açık grup): sınıfın ders öğretmenleri listelenir, seçilenlere gider.
//    Aynı öğretmene aynı öğrenci için 7 günde bir sorulur (veritabanı da denetler).
//  • Tek okuma (kocluk_ogrenci_ek); yanıt gelince kişinin canlı kanalındaki sinyalle (surum) yenilenir.
// Aşama 505: en üstte "Görüşmeler", en altta "Kapatılan uyarılar" (KocGorusmeler; sql/505 yoksa çizilmez).
// Aşama 506: görüşmelerden sonra "Notlarım": koçun bu öğrenciye son 5 notu + "Not yaz" (KocMesajPenceresi, tek alıcı).
// Aşama 509: bölüm "Yazışma" oldu: koçun notları ve öğrencinin koça yazdıkları tek akışta. Pencere açılınca öğrencinin
//   okunmamış mesajları okundu sayılır (öğrenci "Okundu" görür, grup tablosundaki işaret düşer).
// ============================================================================
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquareText, Send, StickyNote } from 'lucide-react';
import { cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { koclukGorusAdaylari, koclukGorusIste, koclukOgrenciEki, koclukOgrenciMesajOkundu } from '../../../services/koclukService';
import { GorusmelerBolumu, KapanislarBolumu } from './KocGorusmeler'; // Aşama 505
import { lazyNamed } from '../../../lib/lazyLoad';
import {
  gorusIstenebilir, gunYazisi, haftaYazisi, kisaAd, puanAdi, puanTonu, yanitTonu, yazismaAkisi, YANIT_YAZI,
  type KoclukGorusAdayi, type KoclukOgrenciEki,
} from '../../../lib/kocluk';

const KocMesajPenceresi = lazyNamed<React.ComponentProps<typeof import('./KocMesajPenceresi').default>>(() => import('./KocMesajPenceresi'), 'default'); // Aşama 506

const Baslik: React.FC<{ children: React.ReactNode; sag?: React.ReactNode }> = ({ children, sag }) => (
  <div className="flex items-center justify-between gap-3 mb-1.5 min-h-8">
    <h3 className="ui-eyebrow">{children}</h3>
    {sag}
  </div>
);

const TON_ZEMIN = { success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger', neutral: 'bg-surface-3' } as const;

/** Son 6 haftanın küçük şeridi: her hafta bir sütun (yükseklik = puan), boş hafta soluk çizgi */
const HaftaSeridi: React.FC<{ v: KoclukOgrenciEki['ozdeg'] }> = ({ v }) => {
  const harita = new Map(v.map((x) => [x.hafta, x]));
  // en yeni haftadan geriye 6 Pazartesi (veritabanı Pazartesi yazar)
  const son = v[0]?.hafta;
  if (!son) return null;
  const [y, a, g] = son.split('-').map(Number);
  const haftalar = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(y, a - 1, g - (5 - i) * 7));
    return d.toISOString().slice(0, 10);
  });
  return (
    <div className="flex items-end gap-1.5 h-10" role="img" aria-label={`Son 6 hafta: ${haftalar.map((h) => harita.get(h)?.puan ?? 'yok').join(', ')}`}>
      {haftalar.map((h) => {
        const k = harita.get(h);
        return (
          <span
            key={h}
            className={cx('w-5 rounded-t-sm', k ? TON_ZEMIN[puanTonu(k.puan)] : 'bg-surface-3')}
            style={{ height: k ? `${20 + k.puan * 16}%` : '8%' }}
            title={`${haftaYazisi(h)}: ${k ? `${k.puan}/5 ${puanAdi(k.puan)}` : 'yok'}`}
          />
        );
      })}
    </div>
  );
};

export const KocOgrenciEki: React.FC<{ grupId: string; ogrenciId: string; ogrenciAd?: string; sinif?: string | null; surum: number; onDegisti?: () => void }> = ({ grupId, ogrenciId, ogrenciAd = '', sinif = null, surum, onDegisti }) => {
  const [v, setV] = useState<KoclukOgrenciEki | null | undefined>(undefined); // undefined: yükleniyor, null: 504 yok
  const [hata, setHata] = useState<string | null>(null);
  const [iste, setIste] = useState(false);
  const [adaylar, setAdaylar] = useState<KoclukGorusAdayi[] | null>(null);
  const [secili, setSecili] = useState<Set<string>>(new Set());
  const [bekle, setBekle] = useState(false);
  const [notAcik, setNotAcik] = useState(false); // Aşama 506
  const [yeniler, setYeniler] = useState<Set<string>>(new Set()); // Aşama 509: bu açılışta ilk kez görülenler
  const okunduIstendi = useRef(false);
  const istek = useRef(0);
  const onDegistiRef = useRef(onDegisti);
  onDegistiRef.current = onDegisti;

  const oku = useCallback(async () => {
    const no = ++istek.current;
    try {
      const x = await koclukOgrenciEki(grupId, ogrenciId);
      if (no !== istek.current) return;
      setV(x);
      setHata(null);
      // Aşama 509: okunmamış öğrenci mesajı varsa okundu yap (bir kez); "Yeni" işareti bu açılış boyunca kalır
      const okunmamis = (x?.ogrenci_mesajlari || []).filter((m) => !m.okundu);
      if (okunmamis.length) {
        setYeniler((s) => new Set([...s, ...okunmamis.map((m) => 'm-' + m.id)]));
        if (!okunduIstendi.current) {
          okunduIstendi.current = true;
          void koclukOgrenciMesajOkundu(grupId, ogrenciId).then((n) => {
            okunduIstendi.current = false;
            if (n > 0) onDegistiRef.current?.();
          });
        }
      }
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Okunamadı.');
    }
  }, [grupId, ogrenciId]);
  useEffect(() => {
    void oku();
  }, [oku, surum]);

  const isteAc = async () => {
    setIste(true);
    setAdaylar(null);
    try {
      const l = await koclukGorusAdaylari(grupId, ogrenciId);
      setAdaylar(l);
      setSecili(new Set(l.filter((x) => gorusIstenebilir(x.son_istek)).map((x) => x.ogretmen_id)));
    } catch (e: any) {
      setIste(false);
      hataBildir('Öğretmenler okunamadı', e?.message);
    }
  };
  const gonder = async () => {
    if (!secili.size || bekle) return;
    setBekle(true);
    try {
      const r = await koclukGorusIste(grupId, ogrenciId, [...secili]);
      basariBildir(r.gonderilen ? `${r.gonderilen} öğretmene görüş isteği gitti` : 'Yeni istek gönderilmedi', r.atlanan ? `${r.atlanan} öğretmene son 7 günde sorulmuştu.` : undefined);
      setIste(false);
      await oku();
    } catch (e: any) {
      hataBildir('Görüş isteği gönderilemedi', e?.message);
    } finally {
      setBekle(false);
    }
  };

  if (v === null) return null; // sql/504 kurulu değil: bölüm yok
  if (hata && !v) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!v) return <Yukleniyor satir={2} />;

  const son = v.ozdeg[0] || null;
  const akis = yazismaAkisi(v.notlar, v.ogrenci_mesajlari).slice(0, 8);
  // Aşama 505: görüşme ya da kapatma değişince bu bölüm ve pencerenin uyarıları yeniden okunur
  const degisti = () => {
    void oku();
    onDegisti?.();
  };
  return (
    <>
      {v.ek505 && <GorusmelerBolumu grupId={grupId} ogrenciId={ogrenciId} liste={v.gorusmeler} yazabilir={v.gorusme_yazabilir} onDegisti={degisti} />}

      {(v.not_yazabilir || akis.length > 0) && (
        <section aria-label="Yazışma">
          <Baslik
            sag={
              v.not_yazabilir ? (
                <button type="button" id="kocluk-not-yaz" onClick={() => setNotAcik(true)} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-28">
                  <StickyNote className="w-3.5 h-3.5" aria-hidden /> Not yaz
                </button>
              ) : null
            }
          >
            Yazışma
          </Baslik>
          {akis.length === 0 ? (
            <p className="text-xs text-muted">Henüz yazışma yok. Notunuzu öğrenci Duyurular bölümünde görür; öğrenci de ana sayfasından size yazabilir.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
              {akis.map((n) => (
                <li key={n.id} className={cx('px-3 py-2 text-xs', n.yon === 'ogrenci' && 'bg-surface-2/60')}>
                  <div className="flex items-baseline gap-3">
                    <span className="min-w-0 flex-1 font-semibold text-fg truncate" title={n.baslik || undefined}>
                      {n.yon === 'ogrenci' ? <span className="text-brand-fg">{kisaAd(ogrenciAd) || 'Öğrenci'} yazdı</span> : n.baslik}
                    </span>
                    {yeniler.has(n.id) && <span className="ui-chip ui-chip-brand shrink-0">Yeni</span>}
                    <span className="shrink-0 text-muted">{gunYazisi(n.at)}</span>
                  </div>
                  <p className="mt-0.5 text-fg-2 line-clamp-3 break-words whitespace-pre-line" title={n.metin}>
                    {n.metin}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {notAcik && (
            <Suspense fallback={null}>
              <KocMesajPenceresi acik={notAcik} grupId={grupId} tek alicilar={[{ id: ogrenciId, ad: ogrenciAd, sinif, uyari: 0 }]} onKapat={() => setNotAcik(false)} onGonderildi={() => void oku()} />
            </Suspense>
          )}
        </section>
      )}

      <section aria-label="Öz değerlendirme">
        <Baslik>Öz değerlendirme · haftalık</Baslik>
        {!son ? (
          <p className="text-xs text-muted">Öğrenci henüz öz değerlendirme yapmadı.</p>
        ) : (
          <div className="rounded-xl border border-line px-3 py-2.5 space-y-2">
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-muted">{haftaYazisi(son.hafta)}</p>
                <p className="text-2xl font-bold tabular-nums text-fg">
                  {son.puan}
                  <span className="text-xs font-normal text-muted">/5 · {puanAdi(son.puan)}</span>
                </p>
                {son.ders && <p className="text-xs text-muted truncate">En zorlandığı: <span className="font-semibold text-fg-2">{son.ders}</span></p>}
              </div>
              <HaftaSeridi v={v.ozdeg} />
            </div>
            {son.not && <p className="text-xs text-fg-2 bg-surface-2 rounded-lg px-2.5 py-2 whitespace-pre-line break-words">{son.not}</p>}
          </div>
        )}
      </section>

      <section aria-label="Öğretmen görüşleri">
        <Baslik
          sag={
            v.gorus_isteyebilir && !iste ? (
              <button type="button" id="kocluk-gorus-iste" onClick={() => void isteAc()} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-28">
                <MessageSquareText className="w-3.5 h-3.5" aria-hidden /> Görüş iste
              </button>
            ) : null
          }
        >
          Öğretmen görüşleri
        </Baslik>

        {iste && (
          <div className="mb-2 rounded-xl border border-brand/30 bg-brand-soft/40 p-2.5 space-y-2">
            {!adaylar ? (
              <Yukleniyor satir={2} />
            ) : adaylar.length === 0 ? (
              <p className="text-xs text-muted">Öğrencinin sınıfına ders öğretmeni yazılmamış.</p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line bg-surface overflow-hidden max-h-56 overflow-y-auto">
                {adaylar.map((o) => {
                  const olur = gorusIstenebilir(o.son_istek);
                  const on = secili.has(o.ogretmen_id);
                  return (
                    <li key={o.ogretmen_id}>
                      <label className={cx('flex items-center gap-3 px-3 py-2 text-xs transition-colors', olur ? 'cursor-pointer hover:bg-surface-2' : 'opacity-55 cursor-not-allowed')}>
                        <input
                          type="checkbox"
                          className="w-4 h-4 rounded border-line-strong text-brand-fg focus:ring-brand cursor-pointer shrink-0"
                          checked={on}
                          disabled={!olur || bekle}
                          onChange={() =>
                            setSecili((s) => {
                              const n = new Set(s);
                              if (n.has(o.ogretmen_id)) n.delete(o.ogretmen_id);
                              else n.add(o.ogretmen_id);
                              return n;
                            })
                          }
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-fg truncate" title={o.ad}>{kisaAd(o.ad)}</span>
                          <span className="block text-muted truncate" title={o.ders}>{o.ders || 'Ders yazılmamış'}</span>
                        </span>
                        {!olur && <span className="ui-chip ui-chip-neutral shrink-0">{gunYazisi(o.son_istek)} soruldu</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setIste(false)} disabled={bekle} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-24">
                Vazgeç
              </button>
              <button type="button" id="kocluk-gorus-gonder" onClick={() => void gonder()} disabled={bekle || !secili.size} className="ui-btn ui-btn-sm ui-btn-primary h-8 w-24">
                <Send className="w-3.5 h-3.5" aria-hidden /> {bekle ? 'Gidiyor' : 'Gönder'}
              </button>
            </div>
          </div>
        )}

        {v.gorusler.length === 0 ? (
          !iste && <p className="text-xs text-muted">{v.gorus_isteyebilir ? 'Henüz görüş istenmedi.' : 'Görüş yok.'}</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
            {v.gorusler.map((g) => (
              <li key={g.id} className="px-3 py-2 text-xs">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-fg truncate" title={g.ogretmen}>
                      {kisaAd(g.ogretmen)} <span className="font-normal text-muted">{g.ders}</span>
                    </span>
                    <span className="block text-muted">
                      {g.durum === 'bekliyor' ? `${gunYazisi(g.istek_at)} soruldu` : `${gunYazisi(g.yanit_at)} yanıtladı`}
                    </span>
                  </span>
                  <span className={cx('ui-chip shrink-0', g.durum === 'bekliyor' ? 'ui-chip-neutral' : `ui-chip-${yanitTonu(g.yanit)}`)}>
                    {g.durum === 'bekliyor' ? 'Bekliyor' : YANIT_YAZI[g.yanit || 'iyi']}
                  </span>
                </div>
                {g.not && <p className="mt-1.5 text-fg-2 bg-surface-2 rounded-lg px-2.5 py-1.5 whitespace-pre-line break-words">{g.not}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {v.ek505 && <KapanislarBolumu liste={v.kapanislar} onDegisti={degisti} />}
    </>
  );
};
export default KocOgrenciEki;
