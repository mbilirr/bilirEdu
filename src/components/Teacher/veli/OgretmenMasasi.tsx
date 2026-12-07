// ============================================================================
// Aşama 412: VELİ İLETİŞİMİ › ÖĞRETMEN MASASI (toplantı günü ve ertesi gün · Aşama 621: sonraki 7 gün).
//  Öğretmen derse girdiği / sınıf öğretmeni olduğu sınıfların randevulu velilerini saat sırasıyla görür:
//  "Geldi", kiminle görüştü, not; not idareye / rehberliğe aktarılır. Randevusuz gelen veli de eklenir.
//  Notlar yalnız yazana ve idareye görünür; rehberlik yalnız aktarılanı görür (sql/408 + 412; başkasının notu hiç gelmez).
//  "Toplantı bitti": öğretmen başına bir kez; idareye telefon bildirimi + e-posta (sayılar; not metni yok).
// Aşama 414: başlık "{gün} veli toplantısı" (yalnız randevu verilen sınıflar); kim katıldı açılır listeden; isteğe bağlı
//  "Memnun olduğu" / "Şikâyetçi olduğu" (Eğitim, İdare, Yemekler, Servis, Değerler Eğitimi); saat sekmeleri ek saatleri de
//  (13:00 sonrası) yalnız randevu varsa gösterir.
//  İdare ayrıca sınıf sınıf gelen / randevulu ve kimlerin bitirdiğini canlı görür.
// ============================================================================
import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, Search, UserPlus } from 'lucide-react';
import { EmptyState, Modal, Panel, Segmented, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { normalizeTurkish } from '../../../utils/turkishSearch';
import { gorusulenSecenekleri, kayitZamani, veliRenkSinif, type YonlendirmeHedefi } from '../../../lib/veliArama';
import { KONULAR, saatYazi, toplantiGunu, type Masa, type MasaOgrenci, type Toplanti } from '../../../lib/veliRandevu';
import { konuYazi } from '../../../lib/veliRapor';
import { SelectBox } from '../FormParts';
import { CokluSecim } from './CokluSecim';
import { VeliRenkAciklama } from './VeliRenkAciklama';
import { ToplantiDurumPaneli } from './ToplantiRaporu';
import { veliMasa, veliMasaKaydet, veliToplantiBitir } from '../../../services/veliIletisimService';

const MASA_TABLOLARI = ['veli_gorusme', 'veli_randevu'] as const;
const AKTAR: Array<{ hedef: YonlendirmeHedefi; ad: string }> = [
  { hedef: 'idare', ad: 'İdareye aktar' },
  { hedef: 'rehberlik', ad: 'Rehberliğe aktar' },
];

const NotPenceresi: React.FC<{ toplanti: Toplanti; ogrenci: MasaOgrenci; sinifAd: string; onKaydedildi: () => void; onClose: () => void }> = ({
  toplanti,
  ogrenci,
  sinifAd,
  onKaydedildi,
  onClose,
}) => {
  const n = ogrenci.not;
  const secenekler = useMemo(() => gorusulenSecenekleri(ogrenci.veliler.map((y, i) => ({ sira: i, yakinlik: y, ad: '', tel: '' }))), [ogrenci.veliler]);
  const [kiminle, setKiminle] = useState(n?.gorusulen || '');
  const [notu, setNotu] = useState(n?.notu || '');
  const [hedef, setHedef] = useState<YonlendirmeHedefi[]>(n ? n.yonlendirme.map((y) => y.hedef) : []);
  const [memnun, setMemnun] = useState<string[]>(n?.memnun || []);
  const [sikayet, setSikayet] = useState<string[]>(n?.sikayet || []);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const kaydet = async (geldi: boolean) => {
    setMesgul(true);
    setHata(null);
    try {
      await veliMasaKaydet({
        toplanti_id: toplanti.id,
        student_id: ogrenci.id,
        geldi,
        gorusulen: kiminle,
        notu: geldi ? notu.trim() : '',
        yonlendir: geldi ? hedef : [],
        memnun: geldi ? memnun : [],
        sikayet: geldi ? sikayet : [],
      });
      basariBildir(geldi ? 'Kaydedildi' : 'Geldi işareti kaldırıldı', ogrenci.ad);
      onKaydedildi();
      onClose();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Kaydedilemedi.');
      setMesgul(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      icon={ClipboardList}
      title={ogrenci.ad}
      description={`${sinifAd}${ogrenci.saat !== null ? ` · randevu ${saatYazi(ogrenci.saat)}` : ' · randevusuz'}`}
      id="veli-masa-not"
      footer={
        <>
          {n && (
            <button type="button" className="ui-btn ui-btn-danger-soft ui-btn-sm h-8 w-28 mr-auto" onClick={() => void kaydet(false)} disabled={mesgul}>
              Gelmedi say
            </button>
          )}
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24" onClick={() => void kaydet(true)} disabled={mesgul}>
            {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-4">
        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">Toplantıya kim katıldı</span>
          <SelectBox id="veli-masa-kim" className="ui-field h-8" value={kiminle} onChange={(e) => setKiminle(e.target.value)}>
            <option value="">Seçiniz</option>
            {secenekler.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectBox>
        </label>
        <label className="block">
          <span className="ui-eyebrow mb-1.5 flex justify-between">
            <span>Toplantı notu</span>
            <span className="normal-case tracking-normal font-normal tabular-nums">{notu.length}/2000</span>
          </span>
          <textarea id="veli-masa-notu" className="ui-field min-h-28 resize-y leading-relaxed" value={notu} maxLength={2000} onChange={(e) => setNotu(e.target.value)} placeholder="Ne konuşuldu, ne önerildi?" />
        </label>
        <div className="grid gap-3">
          <div>
            <span className="ui-eyebrow mb-1.5 flex justify-between gap-2" id="veli-masa-memnun-ad">
              <span>Memnun olduğu</span>
              <span className="normal-case tracking-normal font-normal">isteğe bağlı</span>
            </span>
            <CokluSecim id="veli-masa-memnun" etiketId="veli-masa-memnun-ad" secenekler={KONULAR} value={memnun} onChange={setMemnun} />
          </div>
          <div>
            <span className="ui-eyebrow mb-1.5 flex justify-between gap-2" id="veli-masa-sikayet-ad">
              <span>Şikâyetçi olduğu</span>
              <span className="normal-case tracking-normal font-normal">isteğe bağlı</span>
            </span>
            <CokluSecim id="veli-masa-sikayet" etiketId="veli-masa-sikayet-ad" secenekler={KONULAR} value={sikayet} onChange={setSikayet} />
          </div>
        </div>
        <fieldset>
          <legend className="ui-eyebrow mb-1.5">Aktar (isteğe bağlı)</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {AKTAR.map((h) => (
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
          <p className="text-2xs text-muted mt-1.5">Bu not yalnız size ve idareye görünür; rehberlik yalnız aktarılırsa görür. Diğer öğretmenler görmez.</p>
        </fieldset>
        {n && <p className="text-2xs text-muted">Son kayıt {kayitZamani(n.updated_at)}</p>}
        {hata && (
          <p className="text-xs text-danger-fg" role="alert">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};

export const OgretmenMasasi: React.FC<{ toplantilar: Toplanti[]; idare: boolean }> = ({ toplantilar, idare }) => {
  const surum = useTabloSurumu(MASA_TABLOLARI);
  const [tId, setTId] = useState<string | null>(null);
  const t = toplantilar.find((x) => x.id === tId) || toplantilar[0] || null;
  const [masa, setMasa] = useState<Masa | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [saat, setSaat] = useState<string>('hepsi');
  const [arama, setArama] = useState('');
  const aranan = useDeferredValue(arama);
  const [acik, setAcik] = useState<MasaOgrenci | null>(null);
  const [randevusuz, setRandevusuz] = useState(false);
  const [bitirSor, setBitirSor] = useState(false);

  const oku = useCallback(() => {
    if (!t) return;
    veliMasa(t.id)
      .then((m) => (setMasa(m), setHata(null)))
      .catch((e) => setHata(e instanceof Error ? e.message : 'Masa okunamadı.'));
  }, [t]);
  useEffect(() => {
    oku();
  }, [oku, surum]);
  useEffect(() => {
    const g = () => document.visibilityState === 'visible' && oku();
    document.addEventListener('visibilitychange', g);
    return () => document.removeEventListener('visibilitychange', g);
  }, [oku]);

  const sinifAd = useMemo(() => new Map((masa?.siniflar || []).map((c) => [c.id, c.ad])), [masa]);
  const randevulu = useMemo(() => (masa?.ogrenciler || []).filter((o) => o.saat !== null), [masa]);
  const masadakiler = useMemo(() => (masa?.ogrenciler || []).filter((o) => o.saat !== null || o.not), [masa]);
  const gorunen = useMemo(() => {
    const q = normalizeTurkish(aranan.trim());
    return masadakiler
      .filter((o) => (saat === 'hepsi' ? true : saat === 'yok' ? o.saat === null : String(o.saat) === saat))
      .filter((o) => !q || normalizeTurkish(`${o.ad} ${o.no}`).includes(q))
      .sort((a, b) => (a.saat ?? 99) - (b.saat ?? 99) || a.ad.localeCompare(b.ad, 'tr'));
  }, [masadakiler, saat, aranan]);
  const gelen = masadakiler.filter((o) => o.not).length;
  const notlu = masadakiler.filter((o) => o.not?.notu).length;

  const geldi = async (o: MasaOgrenci) => {
    if (!t) return;
    try {
      await veliMasaKaydet({ toplanti_id: t.id, student_id: o.id, geldi: true, gorusulen: '', notu: '', yonlendir: [] });
      oku();
    } catch (e) {
      hataBildir('Kaydedilemedi', e instanceof Error ? e.message : undefined);
    }
  };
  const bitir = async () => {
    if (!t) return;
    try {
      const b = await veliToplantiBitir(t.id);
      basariBildir('Masanız kapandı', `${b.gelen} veliyle görüştünüz · idareye bildirildi`);
      setBitirSor(false);
      oku();
    } catch (e) {
      hataBildir('Kapatılamadı', e instanceof Error ? e.message : undefined);
    }
  };

  if (!t) {
    return (
      <div className="ui-card">
        <EmptyState icon={ClipboardList} title="Bugün veli toplantısı yok" description="Masa, toplantı günü ve sonraki 7 gün açık kalır." />
      </div>
    );
  }
  if (hata && !masa) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!masa) return <Yukleniyor metin="Masa yükleniyor…" />;

  // taban saatler (09–13) hep; ek saat (13:00 sonrası) yalnız randevu varsa
  const saatler = [...new Set([...Array.from({ length: t.bit_saat - t.bas_saat }, (_, i) => t.bas_saat + i), ...randevulu.map((o) => o.saat as number)])].sort((a, b) => a - b);
  const adayRandevusuz = masa.ogrenciler.filter((o) => o.saat === null && !o.not);

  return (
    <div className="space-y-4">
      <Panel
        title={`${toplantiGunu(t.tarih)} veli toplantısı`}
        description={masa.siniflar.length ? `Masam · ${masa.siniflar.map((c) => c.ad).join(' · ')}` : 'Bu toplantıda derse girdiğiniz sınıf yok'}
        actions={
          masa.bitti_at ? (
            <span className="ui-chip ui-chip-success">
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" aria-hidden />
              Bitirdiniz · {kayitZamani(masa.bitti_at)}
            </span>
          ) : masa.siniflar.length ? (
            bitirSor ? (
              <>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={() => setBitirSor(false)}>
                  Vazgeç
                </button>
                <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" onClick={() => void bitir()}>
                  Evet, bitir
                </button>
              </>
            ) : (
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" onClick={() => setBitirSor(true)}>
                Toplantı bitti
              </button>
            )
          ) : undefined
        }
      >
        <div className="flex flex-wrap items-end gap-x-7 gap-y-3">
          {toplantilar.length > 1 && (
            <select id="veli-masa-toplanti" className="ui-field h-8 sm:w-72" value={t.id} onChange={(e) => setTId(e.target.value)} aria-label="Toplantı">
              {toplantilar.map((x) => (
                <option key={x.id} value={x.id}>
                  {toplantiGunu(x.tarih)} · {x.ad}
                </option>
              ))}
            </select>
          )}
          <div>
            <div className="text-2xl font-bold tracking-tight text-fg tabular-nums">{randevulu.length}</div>
            <div className="text-xs text-muted">Randevulu</div>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight text-success-fg tabular-nums">{gelen}</div>
            <div className="text-xs text-muted">Geldi</div>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight text-fg tabular-nums">{notlu}</div>
            <div className="text-xs text-muted">Notum</div>
          </div>
        </div>
        {bitirSor && <p className="text-xs text-fg-2 mt-3">Masanızı kapatınca idareye bildirim ve e-posta gider (yalnız sayılar). Kapattıktan sonra da not ekleyebilirsiniz.</p>}
      </Panel>

      {idare && <ToplantiDurumPaneli toplanti={t} />}

      {masa.siniflar.length > 0 && (
        <>
          <div className="flex flex-col lg:flex-row lg:items-center gap-2">
            <Segmented
              size="sm"
              value={saat}
              onChange={setSaat}
              items={[
                { value: 'hepsi', label: `Hepsi ${masadakiler.length}` },
                ...saatler.map((s) => ({ value: String(s), label: `${saatYazi(s)} · ${randevulu.filter((o) => o.saat === s).length}` })),
                { value: 'yok', label: `Randevusuz ${masadakiler.filter((o) => o.saat === null).length}` },
              ]}
            />
            <label className="relative lg:ml-auto lg:w-56">
              <Search className="w-3.5 h-3.5 text-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
              <span className="sr-only">Öğrenci ara</span>
              <input id="veli-masa-ara" className="ui-field h-8 pl-8" type="search" value={arama} onChange={(e) => setArama(e.target.value)} placeholder="Ad ya da numara ara" autoComplete="off" />
            </label>
            {masa.acik && (
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32" onClick={() => setRandevusuz(true)}>
                <UserPlus className="w-3.5 h-3.5" aria-hidden />
                Randevusuz geldi
              </button>
            )}
          </div>

          <VeliRenkAciklama tamam="Görüşüldü (kim katıldı yazıldı)" />
          <div className="ui-card overflow-hidden">
            {gorunen.length === 0 ? (
              <EmptyState icon={ClipboardList} title="Bu saatte veli yok" />
            ) : (
              <ul>
                {gorunen.map((o) => (
                  <li key={o.id} className={cx('border-t border-line first:border-t-0 grid grid-cols-[3.5rem_minmax(0,1fr)_auto] md:grid-cols-[4rem_minmax(0,1fr)_4rem_9rem_7rem] gap-x-3 gap-y-1 px-4 py-2.5 items-center', veliRenkSinif(o.cinsiyet, !!o.not?.gorusulen))}>
                    <span className="text-sm font-semibold tabular-nums text-fg">{o.saat !== null ? saatYazi(o.saat) : '—'}</span>
                    <button type="button" className="ui-link-satir min-w-0 text-left" onClick={() => setAcik(o)}>
                      <span className="veli-ad block text-sm font-semibold text-fg truncate">{o.ad}</span>
                      <span className="block md:hidden text-2xs text-muted">{sinifAd.get(o.class_id)}</span>
                      {/* Aşama 474: veli bağlantıdan "Katılamayacağım" dedi; gelirse yine "Geldi" işaretlenir */}
                      {o.katilmayacak && !o.not && <span className="block text-2xs font-semibold text-danger-fg">Katılamayacağını bildirdi</span>}
                      {/* Aşama 476: veli telefonla görüşmek istedi (randevu saatinde sınıf öğretmeni arar) */}
                      {o.telefonla && !o.not && <span className="block text-2xs font-semibold text-warning-fg">Telefonla görüşecek · sınıf öğretmeni arar</span>}
                      {o.not && konuYazi(o.not.memnun, o.not.sikayet) && <span className="block text-2xs text-muted truncate">{konuYazi(o.not.memnun, o.not.sikayet)}</span>}
                    </button>
                    <span className="hidden md:block text-xs text-fg-2">{sinifAd.get(o.class_id)}</span>
                    <span className="row-start-2 col-start-2 md:row-start-auto md:col-start-auto">
                      {o.not ? (
                        <span className="ui-chip ui-chip-success">Geldi{o.not.gorusulen ? ` · ${o.not.gorusulen}` : ''}</span>
                      ) : masa.acik ? (
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={() => void geldi(o)}>
                          Geldi
                        </button>
                      ) : (
                        <span className="ui-chip ui-chip-neutral">Gelmedi</span>
                      )}
                    </span>
                    <span className="row-span-2 md:row-span-1 flex justify-end">
                      <button type="button" className={cx('ui-btn ui-btn-sm h-8 w-24', o.not?.notu ? 'ui-btn-secondary' : 'ui-btn-primary')} disabled={!masa.acik && !o.not} onClick={() => setAcik(o)}>
                        {o.not?.notu ? 'Notu aç' : 'Not yaz'}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {acik && <NotPenceresi toplanti={t} ogrenci={acik} sinifAd={sinifAd.get(acik.class_id) || ''} onKaydedildi={oku} onClose={() => setAcik(null)} />}
      {randevusuz && (
        <Modal open onClose={() => setRandevusuz(false)} size="sm" icon={UserPlus} title="Randevusuz gelen veli" description="Masanızdaki sınıflardan, randevusu olmayan öğrenciler" id="veli-masa-randevusuz">
          <div className="px-5 py-4">
            {adayRandevusuz.length === 0 ? (
              <p className="text-sm text-muted">Randevusu olmayan öğrenci kalmadı.</p>
            ) : (
              <ul className="divide-y divide-line max-h-96 overflow-y-auto">
                {adayRandevusuz.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      className="ui-link-satir w-full text-left py-2 flex items-center gap-2"
                      onClick={() => {
                        setRandevusuz(false);
                        setAcik(o);
                      }}
                    >
                      <span className="flex-1 text-sm text-fg">{o.ad}</span>
                      <span className="text-2xs text-muted">{sinifAd.get(o.class_id)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

export default OgretmenMasasi;
