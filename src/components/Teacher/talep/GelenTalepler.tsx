// ============================================================================
// Aşama 456: GELEN TALEPLER (idare) — Bekleyen · Takipte (onaylı satın alma / arıza, tamamlanmamış) · Sonuçlanan · Tümü.
//  Onay / red küçük pencerede (not isteğe bağlı). Onaylanan satın alma ve arıza kendiliğinden satın alma birimine gider;
//  WhatsApp tek tıkla hazır mesajı açar. "Tamamlandı" talep edene "teslim alabilirsiniz" bildirimi gönderir.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Mail, MessageCircle } from 'lucide-react';
import { NotPenceresi } from './NotPenceresi';
import { EmptyState, Modal, Segmented } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, bildir, hataBildir } from '../../../lib/bildirim';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import { SelectBox } from '../FormParts';
import { GEZI_NOTU, RED_GEREKCE_MIN, birimMesaji, birimeGiderMi, turAdi, whatsappNumara, type Talep, type TalepAlici, type TalepAyar } from '../../../lib/talep';
import { dataService } from '../../../services/dataService';
import { gelenTalepler, gelenTaleplerEski, talepAlicilari, talepAyarOku, talepBirimeGonder, talepBirimIsaretle, talepDevret, talepKarar, talepNotEkle, talepTamamla, type BildirimSonucu } from '../../../services/talepService';
import { TalepSatiri } from './TalepSatiri';

type Filtre = 'bekleyen' | 'takip' | 'biten' | 'hepsi';
const FILTRE_AD: Record<Filtre, string> = { bekleyen: 'Bekleyen', takip: 'Takipte', biten: 'Sonuçlanan', hepsi: 'Tümü' };
const takipte = (t: Talep) => birimeGiderMi(t.tur) && t.durum === 'onaylandi';
const sonuclandi = (t: Talep) => t.durum !== 'bekliyor' && !takipte(t);
const ESKI_ADIM = 300; // Aşama 749: talep_gelen ve talep_gelen_eski sonuçlananlardan bir seferde 300 taşır
const uyar = (b: BildirimSonucu) => b.uyari && bildir({ tur: 'bilgi', baslik: 'Bildirim gönderilemedi', ayrinti: b.uyari });

function birimBildirimi(b: BildirimSonucu) {
  if (b.birim === 'gitti') basariBildir('Satın alma birimine e-posta gönderildi');
  else if (b.birim === 'ayar_yok') bildir({ tur: 'bilgi', baslik: 'Satın alma birimi tanımlı değil', ayrinti: '"Ayarlar" düğmesinden birimin e-postasını ya da telefonunu girin, sonra talepte "Birime gönder"e basın.' /* Aşama 751 (B12-01) */ });
  else if (b.birim === 'elle') bildir({ tur: 'bilgi', baslik: 'Birime henüz gönderilmedi', ayrinti: 'Otomatik gönderim kapalı; talepte "Birime gönder" ya da WhatsApp düğmesini kullanın.' });
  else if (b.birim === 'hata') hataBildir('Satın alma birimine e-posta gönderilemedi', 'Talepte "Birime gönder"e tekrar basın.');
}

export const GelenTalepler: React.FC<{ surum: number; toplam?: number; ayarSurum?: number }> = ({ surum, toplam, ayarSurum = 0 }) => {
  const [liste, setListe] = useState<Talep[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [ayar, setAyar] = useState<TalepAyar | null>(null);
  const [filtre, setFiltre] = useState<Filtre | null>(null);
  const [karar, setKarar] = useState<{ t: Talep; onay: boolean } | null>(null);
  const [devret, setDevret] = useState<Talep | null>(null); // Aşama 486
  const [soru, setSoru] = useState<Talep | null>(null); // Aşama 488: bilgi iste
  const [mesgul, setMesgul] = useState<string | null>(null);
  const [eski, setEski] = useState<Talep[]>([]); // Aşama 749: "Daha eski" ile eklenen sonuçlanan talepler
  const [eskiBitti, setEskiBitti] = useState(false);
  const [eskiYukleniyor, setEskiYukleniyor] = useState(false);

  const oku = useCallback(() => {
    gelenTalepler()
      .then((l) => {
        setListe(l);
        setEski([]); // Aşama 749: yenilemede eski sayfalar baştan istenir
        setEskiBitti(false);
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'Gelen talepler okunamadı.'));
  }, []);
  useEffect(() => {
    oku();
  }, [oku, surum]);
  // Aşama 751 (B17-01): birim ayarı her canlı yenilemede değil, açılışta ve Ayarlar kaydında okunur
  useEffect(() => {
    talepAyarOku()
      .then(setAyar)
      .catch(() => setAyar(null));
  }, [ayarSurum]);

  const tum = useMemo(() => {
    if (!liste) return null;
    if (!eski.length) return liste;
    const var_ = new Set(liste.map((t) => t.id));
    return [...liste, ...eski.filter((t) => !var_.has(t.id))];
  }, [liste, eski]);

  const sayilar = useMemo(() => {
    // Aşama 465: liste bekleyen ve takipteki talepleri eksiksiz, sonuçlananların en yeni 300'ünü taşır; Tümü / Sonuçlanan
    // sayıları ana sayfayla aynı kaynaktan (talep_ozet.toplam; eski SQL'de yoksa listeden)
    const l = tum || [];
    const bekleyen = l.filter((t) => t.durum === 'bekliyor').length;
    const takip = l.filter(takipte).length;
    const hepsi = Math.max(toplam ?? l.length, l.length);
    return { bekleyen, takip, biten: hepsi - bekleyen - takip, hepsi };
  }, [tum, toplam]);
  const secili: Filtre = filtre ?? (sayilar.bekleyen ? 'bekleyen' : sayilar.takip ? 'takip' : 'hepsi');
  const gorunen = useMemo(() => {
    const l = tum || [];
    const acil = (t: Talep) => t.oncelik === 'acil' && t.durum === 'bekliyor';
    const suz = secili === 'bekleyen' ? l.filter((t) => t.durum === 'bekliyor') : secili === 'takip' ? l.filter(takipte) : secili === 'biten' ? l.filter(sonuclandi) : l;
    return [...suz.filter(acil), ...suz.filter((t) => !acil(t))]; // Aşama 487: acil bekleyen talep her görünümde en üstte
  }, [tum, secili]);
  const sayfa = usePagedList(gorunen, secili + (liste ? liste.length : 0));

  const degistir = (t: Talep) => {
    setListe((l) => (l ? l.map((x) => (x.id === t.id ? t : x)) : l));
    setEski((l) => (l.some((x) => x.id === t.id) ? l.map((x) => (x.id === t.id ? t : x)) : l));
  };

  // Aşama 749 (B9-01): sonuçlananlardan en yeni 300'ün ötesi; en eski görünen sonuçlanan talepten geriye 300 daha
  const bitenSay = useMemo(() => (tum || []).filter(sonuclandi).length, [tum]);
  const eskiVar = !eskiBitti && bitenSay >= ESKI_ADIM && bitenSay < sayilar.biten && (secili === 'biten' || secili === 'hepsi');
  const eskiGetir = async () => {
    const l = (tum || []).filter(sonuclandi);
    const son = l.reduce<Talep | null>((a, t) => (!a || t.created_at < a.created_at || (t.created_at === a.created_at && t.id < a.id) ? t : a), null);
    if (!son) return;
    setEskiYukleniyor(true);
    try {
      const r = await gelenTaleplerEski(son);
      setEski((e) => [...e, ...r]);
      if (r.length < ESKI_ADIM) setEskiBitti(true);
    } catch (e) {
      hataBildir('Daha eski talepler getirilemedi', e instanceof Error ? e.message : undefined);
    } finally {
      setEskiYukleniyor(false);
    }
  };

  const tamamla = async (t: Talep) => {
    const satin = t.tur === 'satin_alma';
    const evet = await appConfirm({
      title: satin ? 'Satın alma tamamlandı mı?' : 'Arıza giderildi mi?',
      message: `"${t.baslik}" için ${t.eden_ad} öğretmene ${satin ? '"ürünler alındı, satın alma biriminden teslim alabilirsiniz"' : '"arıza giderildi"'} bildirimi gidecek.`,
      confirmText: 'Tamamlandı',
      danger: false, // Aşama 456: olumlu işlem kırmızı çıkmaz
    });
    if (!evet) return;
    setMesgul(t.id);
    try {
      const r = await talepTamamla(t.id);
      degistir(r.talep);
      basariBildir('Talep tamamlandı');
      uyar(r.bildirim);
    } catch (e) {
      hataBildir('Tamamlanamadı', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(null);
    }
  };

  const birimeGonder = async (t: Talep) => {
    setMesgul(t.id);
    try {
      const r = await talepBirimeGonder(t.id);
      birimBildirimi(r);
      uyar(r);
      oku();
    } finally {
      setMesgul(null);
    }
  };

  const whatsapp = async (t: Talep) => {
    const no = whatsappNumara(ayar?.birim_telefon || '');
    if (!no) return;
    const kurum = dataService.getMyKurum().kurumName || '';
    window.open(`https://wa.me/${no}?text=${encodeURIComponent(birimMesaji(t, kurum, t.karar_ad))}`, '_blank', 'noopener');
    if (!t.birim_at) {
      try {
        degistir(await talepBirimIsaretle(t.id, 'whatsapp'));
      } catch {
        /* işaret yazılamazsa mesaj yine açılmıştır */
      }
    }
  };

  if (hata && !liste) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!liste || !tum) return <Yukleniyor metin="Gelen talepler yükleniyor…" />;

  return (
    <div className="space-y-3">
      {hata && <YuklemeHatasi mesaj="Liste güncellenemedi, gösterilen durum eski olabilir." onTekrar={oku} />} {/* Aşama 751 (B8-01) */}
      <Segmented
        size="sm"
        value={secili}
        onChange={setFiltre}
        items={(Object.keys(FILTRE_AD) as Filtre[]).map((f) => ({
          value: f,
          label: FILTRE_AD[f],
          badge: sayilar[f] > 0 ? <span className={`ui-chip ml-1 tabular-nums ${f === 'bekleyen' ? 'ui-chip-danger' : 'ui-chip-neutral'}`}>{sayilar[f]}</span> : undefined,
        }))}
      />
      {!gorunen.length ? (
        <div className="ui-card">
          <EmptyState title={secili === 'bekleyen' ? 'Bekleyen talep yok' : 'Bu görünümde talep yok'} description="Yeni talep gelince ana sayfanıza düşer ve size bildirim gider." /> {/* Aşama 751 (B21-02): kanal kurum ayarına bağlı */}
        </div>
      ) : (
        <>
          <ul className="space-y-2">
            {sayfa.visible.map((t) => {
              const bm = mesgul === t.id;
              const birimYolu = birimeGiderMi(t.tur) && (t.durum === 'onaylandi' || t.durum === 'tamamlandi');
              const wa = birimYolu && !!whatsappNumara(ayar?.birim_telefon || '');
              const eposta = birimYolu && (!t.birim_at || t.birim_kanal === 'whatsapp') && !!ayar?.birim_eposta; // Aşama 748 (B12-02): WhatsApp açıldı diye e-posta düğmesi kalkmaz
              return (
                <TalepSatiri
                  key={t.id}
                  t={t}
                  gelen
                  eylemler={
                    <>
                      {eposta && (
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" disabled={bm} onClick={() => void birimeGonder(t)}>
                          <Mail className="w-3.5 h-3.5" aria-hidden /> Birime gönder
                        </button>
                      )}
                      {wa && (
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" onClick={() => void whatsapp(t)} title={`${turAdi(t.tur)} talebini WhatsApp ile birime gönder`}>
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden /> WhatsApp
                        </button>
                      )}
                      {t.tamamlanabilir && (
                        <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32 text-xs" disabled={bm} onClick={() => void tamamla(t)}>
                          <Check className="w-3.5 h-3.5" aria-hidden /> Tamamlandı
                        </button>
                      )}
                      {t.karar_verebilir && (
                        <>
                          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" disabled={bm} onClick={() => setDevret(t)} title="Başka bir müdür yardımcısı ya da müdüre devret">
                            Devret
                          </button>
                          {!t.bilgi_bekliyor && t.notlar.length < 20 && (
                            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" disabled={bm} onClick={() => setSoru(t)} title="Talep edene kısa bir soru sor">
                              Bilgi iste
                            </button>
                          )}
                          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" disabled={bm} onClick={() => setKarar({ t, onay: false })}>
                            Reddet
                          </button>
                          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32 text-xs" disabled={bm} onClick={() => setKarar({ t, onay: true })}>
                            Onayla
                          </button>
                        </>
                      )}
                    </>
                  }
                />
              );
            })}
          </ul>
          <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} />
          {eskiVar && sayfa.remaining <= 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 px-4 py-3">
              <span className="text-xs text-muted tabular-nums">
                Sonuçlanan {sayilar.biten} talebin {bitenSay} tanesi gösteriliyor.
              </span>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 text-xs" disabled={eskiYukleniyor} onClick={() => void eskiGetir()}>
                {eskiYukleniyor ? 'Getiriliyor…' : 'Daha eski talepler'}
              </button>
            </div>
          )}
        </>
      )}
      {devret && (
        <DevretPenceresi
          t={devret}
          onClose={() => setDevret(null)}
          onBitti={(ad) => {
            setDevret(null);
            basariBildir('Talep devredildi', `${ad} bilgilendirilecek.`);
            oku(); // devreden yöneticinin listesinden düşebilir
          }}
        />
      )}
      {soru && (
        <NotPenceresi
          t={soru}
          onClose={() => setSoru(null)}
          ayar={{ baslik: 'Bilgi iste', etiket: 'Sorunuz', yerTutucu: 'Ör. Kaç sınıf etkileniyor?', dugme: 'Gönder', aciklama: 'Soru talep edene iletilir; yanıtlayınca bildirim gelir. Talep karar beklemeye devam eder.' }}
          gonder={async (m) => {
            const r = await talepNotEkle(soru.id, m);
            degistir(r.talep);
            setSoru(null);
            basariBildir('Sorunuz gönderildi');
            uyar(r.bildirim);
          }}
        />
      )}
      {karar && (
        <KararPenceresi
          t={karar.t}
          onay={karar.onay}
          onClose={() => setKarar(null)}
          onBitti={(t, b) => {
            degistir(t);
            setKarar(null);
            basariBildir(karar.onay ? 'Talep onaylandı' : 'Talep reddedildi');
            if (karar.onay && birimeGiderMi(t.tur)) birimBildirimi(b);
            uyar(b);
            oku();
          }}
        />
      )}
    </div>
  );
};

// Aşama 486: karar bekleyen talebi başka bir müdür yardımcısı / müdüre devreder (yeni alıcıya bildirim sunucudan gider)
const DevretPenceresi: React.FC<{ t: Talep; onClose: () => void; onBitti: (ad: string) => void }> = ({ t, onClose, onBitti }) => {
  const [alicilar, setAlicilar] = useState<TalepAlici[] | null>(null);
  const [alici, setAlici] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  useEffect(() => {
    let iptal = false;
    talepAlicilari()
      .then((l) => !iptal && setAlicilar(l.filter((a) => a.id !== t.alici_id)))
      .catch((e) => !iptal && setHata(e instanceof Error ? e.message : 'Yöneticiler okunamadı.'));
    return () => {
      iptal = true;
    };
  }, [t.alici_id]);
  const yolla = async () => {
    if (!alici) return setHata('Devredilecek yöneticiyi seçin.');
    setMesgul(true);
    setHata(null);
    try {
      await talepDevret(t.id, alici);
      onBitti(alicilar?.find((a) => a.id === alici)?.ad || 'Yeni alıcı');
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Talep devredilemedi.');
      setMesgul(false);
    }
  };
  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title="Talebi devret"
      description={`${t.eden_ad} · ${turAdi(t.tur)}`}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => void yolla()} disabled={mesgul || !alici}>
            {mesgul ? 'Devrediliyor…' : 'Devret'}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-3">
        <p className="text-sm font-semibold text-fg break-words">{t.baslik}</p>
        <p className="text-xs text-muted">Talep seçtiğiniz yöneticinin listesine geçer ve ona bildirim gider; karar onundur.</p>
        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">Kime devredilsin</span>
          <SelectBox className="ui-field h-8 cursor-pointer" value={alici} onChange={(e) => setAlici(e.target.value)} disabled={!alicilar?.length}>
            <option value="">{alicilar === null ? 'Yükleniyor…' : 'Seçiniz'}</option>
            {(alicilar || []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.ad} · {a.rol}
              </option>
            ))}
          </SelectBox>
          {alicilar && !alicilar.length && <p className="text-2xs text-danger-fg mt-1">Devredilebilecek başka müdür yardımcısı ya da müdür yok.</p>}
        </label>
        {hata && (
          <p className="text-xs text-danger-fg" role="alert">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};

const KararPenceresi: React.FC<{ t: Talep; onay: boolean; onClose: () => void; onBitti: (t: Talep, b: BildirimSonucu) => void }> = ({ t, onay, onClose, onBitti }) => {
  const [not, setNot] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const gerekceEksik = !onay && not.trim().length < RED_GEREKCE_MIN; // Aşama 485: red için gerekçe zorunlu
  const yolla = async () => {
    if (gerekceEksik) return setHata('Red için kısa bir gerekçe yazın.');
    setMesgul(true);
    setHata(null);
    try {
      const r = await talepKarar(t.id, onay ? 'onay' : 'red', not.trim());
      onBitti(r.talep, r.bildirim);
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Karar kaydedilemedi.');
      setMesgul(false);
    }
  };
  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title={onay ? 'Talebi onayla' : 'Talebi reddet'}
      description={`${t.eden_ad} · ${turAdi(t.tur)}`}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className={`ui-btn ui-btn-sm h-8 w-28 text-xs ${onay ? 'ui-btn-primary' : 'ui-btn-danger'}`} onClick={() => void yolla()} disabled={mesgul || gerekceEksik}>
            {mesgul ? 'Kaydediliyor…' : onay ? 'Onayla' : 'Reddet'}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-3">
        <p className="text-sm font-semibold text-fg break-words">{t.baslik}</p>
        <p className="text-xs text-muted">
          {onay
            ? birimeGiderMi(t.tur)
              ? 'Onaylayınca talep eden öğretmene bildirim gider; talep satın alma birimine iletilir.'
              : 'Onaylayınca talep eden öğretmene bildirim gider.'
            : 'Reddedince talep eden öğretmene bildirim gider.'}
        </p>
        {onay && t.tur === 'gezi' && <p className="text-2xs text-warning-fg">{GEZI_NOTU}</p>}
        {onay && (t.tur === 'gezi' || t.tur === 'etkinlik') && t.tarih && <p className="text-2xs text-muted">Akademik takvim bölümü açıksa bu tarih takvime de eklenir.</p>}
        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">{onay ? 'Not (isteğe bağlı)' : 'Gerekçe'}</span>
          <textarea className="ui-field min-h-16 resize-y" value={not} maxLength={500} onChange={(e) => setNot(e.target.value)} placeholder={onay ? 'Ör. Cuma gününe kadar alınacak' : 'Ör. Bu dönem bütçe ayrılmadı'} />
        </label>
        {hata && (
          <p className="text-xs text-danger-fg" role="alert">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};

export default GelenTalepler;
