// ============================================================================
// Aşama 408: aylık arama kayıt penceresi (küçük pencere).
//  Görüşüldü → kiminle + not + isteğe bağlı İdareye / Rehberliğe yönlendir.
//  Görüşülemedi → tekrar arama günü (bugünden 60 gün içinde) + isteğe bağlı not.
//  Tarih ve saat sunucudan yazılır. Kendi kaydı 24 saat içinde düzeltilir; sonra kilitlenir.
//  Alan hataları yerinde kalır; başarı ortak bildirimle ("Kaydedildi").
// Aşama 621: "Kaydet ve sıradaki" (listede sonraki aranacak öğrenci açılır), pencerede velinin numarasını arama düğmesi
//  (sıradakine geçince listeye dönmeden aranır), geçmiş ayda okunur kip (salt: yeni kayıt / düzeltme yok).
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { History, Phone, PhoneCall } from 'lucide-react';
import { Modal, Segmented, cx } from '../../ui/kit';
import { basariBildir } from '../../../lib/bildirim';
import {
  gelecekPazartesi,
  gorusulenSecenekleri,
  gunEkle,
  gunYazi,
  kayitZamani,
  ayAdi,
  telKisa,
  GORUSME_KONULARI,
  gorusmeKonuAd,
  kisaDurumYazi,
  telBaglantisi,
  type OgrenciKisa,
  type AramaKaydi,
  type AramaOgrenci,
  type AramaSonucu,
  type YonlendirmeHedefi,
} from '../../../lib/veliArama';
import { veliAramaGecmis, veliGorusmeKaydet, veliOgrenciKisa } from '../../../services/veliIletisimService';

const NOT_SINIR = 2000;
const HEDEFLER: Array<{ hedef: YonlendirmeHedefi; ad: string }> = [
  { hedef: 'idare', ad: 'İdareye yönlendir' },
  { hedef: 'rehberlik', ad: 'Rehberliğe yönlendir' },
];

/** Aşama 409: idarenin sınıf penceresi de kullanır (ogretmenGoster: kaydı yazan öğretmen) */
export const KayitSatiri: React.FC<{ k: AramaKaydi; onDuzelt?: () => void; ogretmenGoster?: boolean }> = ({ k, onDuzelt, ogretmenGoster }) => (
  <li className="py-2.5 border-t border-line first:border-t-0">
    <div className="flex items-center gap-2 flex-wrap">
      <span className={k.durum === 'gorusuldu' ? 'ui-chip ui-chip-success' : 'ui-chip ui-chip-warning'}>
        {k.durum === 'gorusuldu' ? `Görüşüldü · ${k.gorusulen}` : `Görüşülemedi${k.tekrar_tarihi ? ` · tekrar ${gunYazi(k.tekrar_tarihi)}` : ''}`}
      </span>
      <span className="text-2xs text-muted tabular-nums">
        {kayitZamani(k.created_at)}
        {ogretmenGoster && k.ogretmen_ad ? ` · ${k.ogretmen_ad}` : ''}
      </span>
      {onDuzelt && (
        <button type="button" className="ui-link ml-auto" onClick={onDuzelt}>
          Düzelt
        </button>
      )}
    </div>
    {/* Aşama 475: konular, takip, numara hatalı */}
    {(!!k.konular?.length || k.takip_tarihi || k.numara_hatali) && (
      <div className="flex flex-wrap gap-1 mt-1.5">
        {k.numara_hatali && <span className="ui-chip ui-chip-danger">Numara hatalı</span>}
        {k.takip_tarihi && <span className="ui-chip ui-chip-brand">Takip {gunYazi(k.takip_tarihi)}</span>}
        {(k.konular || []).map((x) => (
          <span key={x} className="ui-chip ui-chip-neutral">
            {gorusmeKonuAd(x)}
          </span>
        ))}
      </div>
    )}
    {k.notu && <p className="text-xs text-fg-2 mt-1.5 whitespace-pre-line break-words">{k.notu}</p>}
    {k.yonlendirme.length > 0 && (
      <p className="text-2xs text-muted mt-1">
        {k.yonlendirme.map((y) => `${y.hedef === 'idare' ? 'İdareye' : 'Rehberliğe'} yönlendirildi${y.goruldu ? ' (görüldü)' : ''}`).join(' · ')}
      </p>
    )}
    {/* Aşama 475: idare / rehberlik yanıtı (yalnız notu görebilenler) */}
    {k.yonlendirme
      .filter((y) => y.yanit)
      .map((y) => (
        <p key={y.hedef} className="text-xs text-fg-2 mt-1.5 rounded-lg bg-surface-2 px-2.5 py-1.5">
          <b className="font-semibold">{y.hedef === 'idare' ? 'İdare' : 'Rehberlik'}{y.yanitlayan ? ` (${y.yanitlayan})` : ''}:</b> {y.yanit}
        </p>
      ))}
  </li>
);

export const AramaKaydiPenceresi: React.FC<{
  ogrenci: AramaOgrenci;
  sinifAd: string;
  ay: string;
  bugun: string;
  /** numaradan gelindiyse aranan velinin sırası */
  veliSira: number | null;
  onKaydedildi: (k: AramaKaydi) => void;
  onClose: () => void;
  /** Aşama 621: geçmiş ay (okunur) */
  salt?: boolean;
  /** Aşama 621: kaydedince sıradaki öğrenciye geç (yoksa düğme çıkmaz) */
  onSonraki?: () => void;
  sonrakiAd?: string;
}> = ({ ogrenci, sinifAd, ay, bugun, veliSira, onKaydedildi, onClose, salt = false, onSonraki, sonrakiAd }) => {
  const [aramaSira, setAramaSira] = useState<number | null>(veliSira); // Aşama 621: pencereden arandıysa
  const aranan = aramaSira === null ? undefined : ogrenci.veliler.find((v) => v.sira === aramaSira);
  const secenekler = useMemo(() => gorusulenSecenekleri(ogrenci.veliler), [ogrenci.veliler]);
  // görüşülmüşse pencere önce kayıtları gösterir; yeni kayıt düğmeyle açılır
  const gorusulmus = ogrenci.kayitlar.some((k) => k.durum === 'gorusuldu');
  const [form, setForm] = useState(!salt && (!gorusulmus || veliSira !== null));
  const [duzeltId, setDuzeltId] = useState<string | null>(null);
  const [durum, setDurum] = useState<AramaSonucu>('gorusuldu');
  const [kiminle, setKiminle] = useState(aranan?.yakinlik || '');
  const [sira, setSira] = useState<number | null>(aranan ? aranan.sira : null);
  const [notu, setNotu] = useState('');
  const [tekrar, setTekrar] = useState(gunEkle(bugun, 1));
  const [hedef, setHedef] = useState<YonlendirmeHedefi[]>([]);
  // Aşama 475
  const [konular, setKonular] = useState<string[]>([]);
  const [takip, setTakip] = useState('');
  const [hatali, setHatali] = useState(false);
  const [kisa, setKisa] = useState<OgrenciKisa | null>(null);
  useEffect(() => {
    let iptal = false;
    veliOgrenciKisa(ogrenci.id).then((d) => !iptal && setKisa(d));
    return () => {
      iptal = true;
    };
  }, [ogrenci.id]);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [gecmis, setGecmis] = useState<AramaKaydi[] | null>(null);
  const [gecmisHata, setGecmisHata] = useState<string | null>(null);

  const duzelt = (k: AramaKaydi) => {
    setDuzeltId(k.id);
    setDurum(k.durum);
    setKiminle(k.gorusulen);
    setSira(k.veli_sira);
    setNotu(k.notu);
    setTekrar(k.tekrar_tarihi || gunEkle(bugun, 1));
    setHedef(k.yonlendirme.map((y) => y.hedef));
    setKonular(k.konular || []);
    setTakip(k.takip_tarihi || '');
    setHatali(!!k.numara_hatali);
    setHata(null);
    setForm(true);
  };

  const kaydet = async (sonra = false) => {
    if (durum === 'gorusuldu' && !kiminle) return setHata('Kiminle görüştüğünüzü seçin.');
    if (durum === 'gorusulemedi' && hatali && sira === null) return setHata('Hatalı numarayı seçin.');
    if (durum === 'gorusulemedi' && !hatali && (!tekrar || tekrar < bugun || tekrar > gunEkle(bugun, 60)))
      return setHata('Tekrar arama günü bugünden sonraki 60 gün içinde olmalı.');
    if (durum === 'gorusuldu' && takip && (takip <= bugun || takip > gunEkle(bugun, 60))) return setHata('Takip günü yarından sonraki 60 gün içinde olmalı.');
    setMesgul(true);
    setHata(null);
    try {
      const k = await veliGorusmeKaydet({
        id: duzeltId || undefined,
        student_id: ogrenci.id,
        durum,
        gorusulen: durum === 'gorusuldu' ? kiminle : '',
        veli_sira: sira,
        notu: notu.trim(),
        tekrar_tarihi: durum === 'gorusulemedi' && !hatali ? tekrar : null,
        yonlendir: durum === 'gorusuldu' ? hedef : [],
        konular: durum === 'gorusuldu' ? konular : [],
        takip_tarihi: durum === 'gorusuldu' && takip ? takip : null,
        numara_hatali: durum === 'gorusulemedi' && hatali,
      });
      onKaydedildi(k);
      basariBildir('Kaydedildi', durum === 'gorusuldu' ? `${ogrenci.ad} · ${kiminle} ile görüşüldü` : hatali ? `${ogrenci.ad} · numara hatalı bildirildi` : `${ogrenci.ad} · tekrar ${gunYazi(tekrar)}`);
      if (sonra && onSonraki) onSonraki();
      else onClose();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Kayıt yapılamadı.');
      setMesgul(false);
    }
  };

  const gecmisAc = async () => {
    setGecmisHata(null);
    try {
      setGecmis((await veliAramaGecmis(ogrenci.id)).filter((k) => k.ay !== ay));
    } catch (e) {
      setGecmisHata(e instanceof Error ? e.message : 'Geçmiş okunamadı.');
    }
  };

  const hizli = [
    { ad: 'Yarın', gun: gunEkle(bugun, 1) },
    { ad: '3 gün sonra', gun: gunEkle(bugun, 3) },
    { ad: 'Gelecek hafta', gun: gelecekPazartesi(bugun) },
  ];

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      icon={PhoneCall}
      title={ogrenci.ad}
      description={`${sinifAd}${aranan ? ` · ${aranan.yakinlik || 'Veli'} arandı (${telKisa(aranan.tel)})` : salt ? ` · ${ayAdi(ay)} (geçmiş ay)` : ''}`}
      id="veli-arama-kayit"
      footer={
        salt ? (
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={onClose}>
            Kapat
          </button>
        ) : form ? (
          <>
            <button type="button" className={cx('ui-btn ui-btn-secondary ui-btn-sm h-8 w-24', onSonraki && !duzeltId && 'max-sm:hidden')} onClick={onClose} disabled={mesgul}>
              Vazgeç
            </button>
            {onSonraki && !duzeltId ? (
              <>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={() => void kaydet()} disabled={mesgul}>
                  Kaydet
                </button>
                <button
                  type="button"
                  className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32"
                  onClick={() => void kaydet(true)}
                  disabled={mesgul}
                  title={sonrakiAd ? `Kaydet ve ${sonrakiAd} penceresini aç` : undefined}
                >
                  {mesgul ? 'Kaydediliyor…' : 'Kaydet ve sıradaki'}
                </button>
              </>
            ) : (
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28" onClick={() => void kaydet()} disabled={mesgul}>
                {mesgul ? 'Kaydediliyor…' : duzeltId ? 'Düzelt' : 'Kaydet'}
              </button>
            )}
          </>
        ) : (
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={onClose}>
              Kapat
            </button>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28" onClick={() => setForm(true)}>
              Yeni kayıt
            </button>
          </>
        )
      }
    >
      <div className="px-5 py-4 space-y-4">
        {/* Aşama 475: görüşmeye hazırlık (son 30 gün; veliye gitmez) */}
        {kisaDurumYazi(kisa) && (
          <p className="text-xs text-fg-2 rounded-lg bg-surface-2 px-3 py-2">
            <b className="font-semibold">Son 30 gün:</b> {kisaDurumYazi(kisa)}
          </p>
        )}
        {ogrenci.kayitlar.length > 0 && (
          <section>
            <h3 className="ui-eyebrow mb-1">{ayAdi(ay)} kayıtları</h3>
            <ul>
              {[...ogrenci.kayitlar].reverse().map((k) => (
                <KayitSatiri key={k.id} k={k} onDuzelt={!salt && k.duzeltilir && duzeltId !== k.id ? () => duzelt(k) : undefined} />
              ))}
            </ul>
          </section>
        )}

        {/* Aşama 621: pencereden ara (sıradakine geçince listeye dönmeden); aranan velinin yakınlığı seçili gelir */}
        {form && !duzeltId && ogrenci.veliler.some((v) => telBaglantisi(v.tel)) && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Veliyi ara">
            {ogrenci.veliler
              .filter((v) => telBaglantisi(v.tel))
              .map((v) => (
                <a
                  key={v.sira}
                  href={telBaglantisi(v.tel)}
                  onClick={() => {
                    setAramaSira(v.sira);
                    setSira(v.sira);
                    if (v.yakinlik) setKiminle(v.yakinlik);
                  }}
                  className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 justify-start gap-1.5 tabular-nums"
                  aria-label={`${v.yakinlik || 'Veli'}${v.ad ? ` ${v.ad}` : ''} numarasını ara`}
                  title={v.hatali ? 'Bu numara hatalı bildirildi' : `${v.yakinlik || 'Veli'} · ${telKisa(v.tel)} numarasını ara`}
                >
                  <Phone className={cx('w-3.5 h-3.5 shrink-0', v.hatali ? 'text-danger-fg' : 'text-success')} aria-hidden />
                  <span className="truncate">{v.yakinlik || 'Veli'}</span>
                  <span className={cx('font-normal ml-auto', v.hatali ? 'text-danger-fg' : 'text-muted')}>{v.hatali ? 'hatalı' : `••${v.tel.replace(/\D/g, '').slice(-2)}`}</span>
                </a>
              ))}
          </div>
        )}
        {form && (
          <section className="space-y-4" aria-label={duzeltId ? 'Kaydı düzelt' : 'Yeni kayıt'}>
            {ogrenci.kayitlar.length > 0 && <h3 className="ui-eyebrow">{duzeltId ? 'Kaydı düzelt' : 'Yeni kayıt'}</h3>}
            <Segmented
              size="sm"
              className="w-full [&>button]:flex-1"
              value={durum}
              onChange={(v) => {
                setDurum(v);
                setHata(null);
              }}
              items={[
                { value: 'gorusuldu', label: 'Görüşüldü' },
                { value: 'gorusulemedi', label: 'Görüşülemedi' },
              ]}
            />

            {durum === 'gorusuldu' ? (
              <>
                <fieldset>
                  <legend className="ui-eyebrow mb-1.5">Kiminle görüştünüz</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {secenekler.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="ui-secim min-w-24 font-medium"
                        aria-pressed={kiminle === s}
                        onClick={() => {
                          setKiminle(s);
                          setHata(null);
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="block">
                  <span className="ui-eyebrow mb-1.5 flex justify-between">
                    <span>Konuşma notu</span>
                    <span className="normal-case tracking-normal font-normal tabular-nums">
                      {notu.length}/{NOT_SINIR}
                    </span>
                  </span>
                  <textarea
                    id="veli-arama-not"
                    className="ui-field min-h-24 resize-y leading-relaxed"
                    value={notu}
                    maxLength={NOT_SINIR}
                    onChange={(e) => setNotu(e.target.value)}
                    placeholder="Ne konuşuldu, ne kararlaştırıldı?"
                  />
                </label>
                <fieldset>
                  <legend className="ui-eyebrow mb-1.5">Konu (isteğe bağlı)</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {GORUSME_KONULARI.map((x) => (
                      <button
                        key={x.k}
                        type="button"
                        className="ui-secim min-w-24 font-medium"
                        aria-pressed={konular.includes(x.k)}
                        onClick={() => setKonular((l) => (l.includes(x.k) ? l.filter((y) => y !== x.k) : [...l, x.k]))}
                      >
                        {x.ad}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="block">
                  <span className="ui-eyebrow mb-1.5 block">Takip günü (isteğe bağlı)</span>
                  <input
                    id="veli-arama-takip"
                    type="date"
                    className="ui-field h-8"
                    value={takip}
                    min={gunEkle(bugun, 1)}
                    max={gunEkle(bugun, 60)}
                    onChange={(e) => setTakip(e.target.value)}
                  />
                  {takip && <span className="text-2xs text-muted mt-1.5 block">{gunYazi(takip)} sabahı yeniden aramanız bildirim ve e-posta ile hatırlatılır.</span>}
                </label>
                <fieldset>
                  <legend className="ui-eyebrow mb-1.5">Yönlendir (isteğe bağlı)</legend>
                  <div className="grid grid-cols-2 gap-1.5">
                    {HEDEFLER.map((h) => (
                      <button
                        key={h.hedef}
                        type="button"
                        className="ui-secim font-medium"
                        aria-pressed={hedef.includes(h.hedef)}
                        onClick={() => setHedef((x) => (x.includes(h.hedef) ? x.filter((y) => y !== h.hedef) : [...x, h.hedef]))}
                      >
                        {h.ad}
                      </button>
                    ))}
                  </div>
                  <p className="text-2xs text-muted mt-1.5">Notunuzu öğretmenler görmez. İdare bütün notları okur; rehberlik yalnız kendisine yönlendirileni görür.</p>
                </fieldset>
              </>
            ) : (
              <>
                <label className="flex items-start gap-2 text-xs text-fg cursor-pointer">
                  <input type="checkbox" className="mt-0.5 w-4 h-4" checked={hatali} onChange={(e) => (setHatali(e.target.checked), setHata(null))} />
                  <span>
                    <b className="font-semibold">Numara hatalı / kullanılmıyor</b>
                    <span className="block text-2xs text-muted">İdare ve rehberliğin “numarası güncellenmeli” listesine düşer; numara düzelince kalkar.</span>
                  </span>
                </label>
                {!hatali && (
                <fieldset>
                  <legend className="ui-eyebrow mb-1.5">Ne zaman tekrar aranacak</legend>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {hizli.map((h) => (
                      <button key={h.ad} type="button" className="ui-secim min-w-24 font-medium" aria-pressed={tekrar === h.gun} onClick={() => setTekrar(h.gun)}>
                        {h.ad}
                      </button>
                    ))}
                  </div>
                  <input
                    id="veli-arama-tekrar"
                    type="date"
                    className="ui-field h-8"
                    value={tekrar}
                    min={bugun}
                    max={gunEkle(bugun, 60)}
                    onChange={(e) => setTekrar(e.target.value)}
                    aria-label="Tekrar arama günü"
                  />
                  {tekrar && <p className="text-2xs text-muted mt-1.5">{gunYazi(tekrar)} günü listenin başına gelir; o sabah size bildirim ve e-posta ile hatırlatılır.</p>}
                </fieldset>
                )}
                <label className="block">
                  <span className="ui-eyebrow mb-1.5 block">Not (isteğe bağlı)</span>
                  <textarea
                    id="veli-arama-not2"
                    className="ui-field min-h-16 resize-y"
                    value={notu}
                    maxLength={NOT_SINIR}
                    onChange={(e) => setNotu(e.target.value)}
                    placeholder="Ör. telefon kapalıydı"
                  />
                </label>
              </>
            )}

            {(ogrenci.veliler.length > 1 || (durum === 'gorusulemedi' && hatali)) && (
              <fieldset>
                <legend className="ui-eyebrow mb-1.5">{durum === 'gorusulemedi' && hatali ? 'Hatalı numara' : 'Aranan numara'}</legend>
                <div className="flex flex-wrap gap-1.5">
                  {ogrenci.veliler.map((v) => (
                    <button key={v.sira} type="button" className="ui-secim min-w-24 font-medium" aria-pressed={sira === v.sira} onClick={() => setSira(sira === v.sira ? null : v.sira)}>
                      {v.yakinlik || 'Veli'}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {hata && (
              <p className="text-xs text-danger-fg" role="alert">
                {hata}
              </p>
            )}
            <p className="text-2xs text-muted">Tarih ve saat kendiliğinden yazılır. Kaydınızı 24 saat içinde düzeltebilirsiniz.</p>
          </section>
        )}

        <section>
          {gecmis === null ? (
            <button type="button" className="ui-link inline-flex items-center gap-1.5" onClick={() => void gecmisAc()}>
              <History className="w-3.5 h-3.5" aria-hidden />
              Önceki aylar
            </button>
          ) : gecmis.length ? (
            <>
              <h3 className="ui-eyebrow mb-1">Önceki aylar</h3>
              <ul>
                {gecmis.map((k) => (
                  <KayitSatiri key={k.id} k={k} />
                ))}
              </ul>
            </>
          ) : (
            <p className="text-xs text-muted">Önceki aylarda kaydınız yok.</p>
          )}
          {gecmisHata && <p className="text-xs text-danger-fg mt-1">{gecmisHata}</p>}
        </section>
      </div>
    </Modal>
  );
};
