// ============================================================================
// Aşama 410: VELİ İLETİŞİMİ › TOPLANTI RANDEVUSU.
//  İdare toplantı açar (ad, tarih, sınıflar; 09:00–13:00, saatte 10 veli, gün önce 19:00 kapanış) ve iptal eder.
//  İdare ve sınıfın öğretmenleri (sınıf öğretmeni / derse giren) saat panosunu ve kimin hangi saati aldığını görür.
//  Gönderebilen (idare / sınıf öğretmeni) öğrencinin randevu bağlantısını kopyalar (sunucu imzalar).
// Aşama 411: gönderebilen velileri tek tek işaretler → "Davet gönder" / "Hatırlat" (e-posta + WhatsApp sırası).
//  Başta kimse seçili değil; telefonu da e-postası da olmayan veli seçilemez.
//  Kim neyi görür veritabanında (sql/410). Canlı: kurum kanalındaki 'veli_randevu' sinyali + sekmeye dönüş.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Copy, FileDown, Users } from 'lucide-react';
import { GonderimPaneli, type Secim } from './GonderimPaneli';
import { RaporPenceresi } from './ToplantiRaporu';
import { EmptyState, Modal, Panel, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { dataService } from '../../../services/dataService';
import { veliRenkSinif } from '../../../lib/veliArama';
import { VeliRenkAciklama } from './VeliRenkAciklama';
import { OTO_HATIRLATMA_AD, type OtoHatirlatma } from '../../../lib/veliRandevu';
import { SelectBox } from '../FormParts';
import { ogleArasiyla } from '../../../lib/veliRandevu';
import { basHarf, kapanisYazi, saatGorunur, saatYazi, sonGonderim, toplantiGunu, type GonderimOgrenci, type RandevuTablosu, type Toplanti } from '../../../lib/veliRandevu';
import { kisaGun } from '../../../lib/veliArama';
import { gunEkle } from '../../../lib/veliArama';
import { veliGonderimListesi, veliIzinsizPaylasilanSiniflar, veliRandevuLinkleri, veliRandevuTablosu, veliToplantiAc, veliToplantiHatirlatmaAyar, veliToplantiIptal, veliToplantiMolaAyar } from '../../../services/veliIletisimService';

const TABLOLAR = ['veli_randevu'] as const;
// Aşama 477: öğle arası seçenekleri (değer boşsa öğle arası yok)
const MOLA_SECENEK: ReadonlyArray<[string, string]> = [
  ['13', '13:00–14:00'],
  ['12', '12:00–13:00'],
  ['', 'Öğle arası yok'],
];

const bugunTR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

const YeniToplantiPenceresi: React.FC<{ onClose: () => void; onAcildi: (id: string) => void }> = ({ onClose, onAcildi }) => {
  // Aşama 452: paylaşılan sınıflardan yalnız veli iletişimi izni verilenler seçilebilir
  const [izinsiz, setIzinsiz] = useState<Set<string> | null>(null);
  useEffect(() => {
    let iptal = false;
    veliIzinsizPaylasilanSiniflar()
      .then((s) => !iptal && setIzinsiz(s))
      .catch(() => !iptal && setIzinsiz(new Set()));
    return () => {
      iptal = true;
    };
  }, []);
  const siniflar = useMemo(
    () => [...dataService.getClasses()].filter((c) => !izinsiz?.has(c.id)).sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true })),
    [izinsiz]
  );
  const yarin = gunEkle(bugunTR(), 1);
  const [ad, setAd] = useState('Veli Toplantısı');
  const [tarih, setTarih] = useState('');
  const [secili, setSecili] = useState<string[]>([]);
  const [oto, setOto] = useState<OtoHatirlatma>('eposta'); // Aşama 474
  const [mola, setMola] = useState<string>('13'); // Aşama 477: öğle arası (varsayılan 13:00–14:00)
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const kaydet = async () => {
    if (ad.trim().length < 2) return setHata('Toplantı adı yazın.');
    if (!tarih) return setHata('Tarih seçin.');
    if (!secili.length) return setHata('En az bir sınıf seçin.');
    setMesgul(true);
    setHata(null);
    try {
      const id = await veliToplantiAc({ ad: ad.trim(), tarih, siniflar: secili });
      if (oto !== 'eposta') await veliToplantiHatirlatmaAyar(id, oto).catch(() => undefined); // varsayılan e-posta; ayar sonra panelden de değişir
      if (mola !== '13') await veliToplantiMolaAyar(id, mola ? Number(mola) : null).catch(() => undefined); // varsayılan 13:00; sonra başlıktan da değişir
      basariBildir('Toplantı açıldı', `${toplantiGunu(tarih)} · ${secili.length} sınıf`);
      onAcildi(id);
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Toplantı açılamadı.');
      setMesgul(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      icon={CalendarPlus}
      title="Yeni veli toplantısı"
      id="veli-toplanti-yeni"
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" onClick={() => void kaydet()} disabled={mesgul}>
            {mesgul ? 'Açılıyor…' : 'Toplantıyı aç'}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-4">
        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">Ad</span>
          <input id="veli-toplanti-ad" className="ui-field h-8" value={ad} maxLength={120} onChange={(e) => setAd(e.target.value)} />
        </label>
        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">Tarih</span>
          <input id="veli-toplanti-tarih" type="date" className="ui-field h-8" value={tarih} min={yarin} onChange={(e) => setTarih(e.target.value)} />
          <span className="text-2xs text-muted mt-1.5 block">09:00–13:00 arası saatlerin hepsi açık, her saatte sınıf başına 10 veli. Sınıfta son 1 yer kalınca öğle arasından sonraki saat, o dolunca sıradaki saat kendiliğinden açılır.</span>
        </label>
        <fieldset>
          <legend className="ui-eyebrow mb-1.5 flex items-center justify-between w-full">
            <span>Sınıflar</span>
            <button type="button" className="ui-link normal-case tracking-normal" onClick={() => setSecili(secili.length === siniflar.length ? [] : siniflar.map((c) => c.id))}>
              {secili.length === siniflar.length ? 'Hiçbiri' : 'Hepsi'}
            </button>
          </legend>
          <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
            {siniflar.map((c) => (
              <button
                key={c.id}
                type="button"
                className="ui-secim min-w-24 font-medium"
                aria-pressed={secili.includes(c.id)}
                onClick={() => setSecili((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id]))}
              >
                {c.name}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">Öğle arası</span>
          <SelectBox id="veli-toplanti-mola" className="ui-field h-8" value={mola} onChange={(e) => setMola(e.target.value)}>
            {MOLA_SECENEK.map(([v, ad]) => (
              <option key={v} value={v}>
                {ad}
              </option>
            ))}
          </SelectBox>
          <span className="text-2xs text-muted mt-1.5 block">Bu saate randevu verilmez; ek saatler öğle arasından sonra açılır. Öğle arasından önceki saatin velilerine "tam saatinde gelin" notu gider.</span>
        </label>
        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">Bir gün önce velilere hatırlatma</span>
          <SelectBox id="veli-toplanti-oto" className="ui-field h-8" value={oto} onChange={(e) => setOto(e.target.value as OtoHatirlatma)}>
            {(['eposta', 'eposta_sms', 'yok'] as const).map((k) => (
              <option key={k} value={k}>
                {OTO_HATIRLATMA_AD[k]}
              </option>
            ))}
          </SelectBox>
          <span className="text-2xs text-muted mt-1.5 block">E-posta ücretsiz, SMS okulun kontöründen. Yalnız randevu alan ve "Katılamayacağım" demeyen velilere; o gün elle hatırlatma gittiyse tekrar gitmez.</span>
        </label>
        {tarih && (
          <p className="text-xs text-fg-2 bg-brand-soft rounded-lg px-3 py-2">
            Randevular <b>{toplantiGunu(gunEkle(tarih, -1))} 19:00</b>'da kendiliğinden kapanır.
          </p>
        )}
        {hata && (
          <p className="text-xs text-danger-fg" role="alert">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};

export const ToplantiRandevusu: React.FC<{ toplantilar: Toplanti[]; idare: boolean; onDegisti: () => void }> = ({ toplantilar, idare, onDegisti }) => {
  const surum = useTabloSurumu(TABLOLAR);
  const [tId, setTId] = useState<string | null>(null);
  const t = toplantilar.find((x) => x.id === tId) || toplantilar.find((x) => x.durum === 'acik') || toplantilar[0] || null;
  const [sId, setSId] = useState<string | null>(null);
  const sinif = t ? t.siniflar.find((c) => c.id === sId) || t.siniflar[0] || null : null;
  const [tablo, setTablo] = useState<RandevuTablosu | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [yeni, setYeni] = useState(false);
  const [iptalSor, setIptalSor] = useState(false);
  const [rapor, setRapor] = useState(false);
  const [kopyalanan, setKopyalanan] = useState<string | null>(null);
  // Aşama 411: gönderim listesi ve seçim
  const [gList, setGList] = useState<GonderimOgrenci[] | null>(null);
  const [secim, setSecim] = useState<Secim>(new Map());
  const [suzgec, setSuzgec] = useState<'hepsi' | 'gitmedi' | 'randevusuz' | 'randevulu'>('hepsi');
  const [panel, setPanel] = useState<'davet' | 'hatirlatma' | null>(null);

  const oku = useCallback(() => {
    if (!t || !sinif) return setTablo(null);
    veliRandevuTablosu(t.id, sinif.id)
      .then((r) => (setTablo(r), setHata(null)))
      .catch((e) => setHata(e instanceof Error ? e.message : 'Randevular okunamadı.'));
  }, [t, sinif]);
  useEffect(() => {
    oku();
  }, [oku, surum]);
  const gonderir = !!tablo?.gonderir;
  const gOku = useCallback(() => {
    if (!t || !sinif || !gonderir) return setGList(null);
    veliGonderimListesi(t.id, sinif.id)
      .then(setGList)
      .catch(() => setGList(null));
  }, [t, sinif, gonderir]);
  useEffect(() => {
    gOku();
  }, [gOku, surum]);
  useEffect(() => setSecim(new Map()), [t?.id, sinif?.id]);
  const secilen = useMemo(() => [...secim.values()].reduce((n, x) => n + x.size, 0), [secim]);
  const veliSec = (oId: string, sira: number) =>
    setSecim((m) => {
      const n = new Map(m);
      const x = new Set(n.get(oId) || []);
      if (x.has(sira)) x.delete(sira);
      else x.add(sira);
      if (x.size) n.set(oId, x);
      else n.delete(oId);
      return n;
    });
  const ogrenciSec = (o: GonderimOgrenci) =>
    setSecim((m) => {
      const n = new Map(m);
      if (n.has(o.id)) n.delete(o.id);
      else if (o.veliler.length) n.set(o.id, new Set(o.veliler.map((v) => v.sira)));
      return n;
    });
  const gorunenG = useMemo(
    () =>
      (gList || []).filter((o) =>
        suzgec === 'hepsi'
          ? true
          : suzgec === 'randevulu'
            ? o.saat !== null
            : suzgec === 'randevusuz'
              ? o.saat === null
              : !o.veliler.some((v) => sonGonderim(o, v.sira, 'davet'))
      ),
    [gList, suzgec]
  );
  const tumunuSec = () =>
    setSecim((m) => {
      const hepsi = gorunenG.filter((o) => o.veliler.length);
      if (hepsi.every((o) => m.has(o.id))) return new Map();
      return new Map(hepsi.map((o) => [o.id, new Set(o.veliler.map((v) => v.sira))]));
    });
  useEffect(() => {
    const g = () => document.visibilityState === 'visible' && oku();
    document.addEventListener('visibilitychange', g);
    return () => document.removeEventListener('visibilitychange', g);
  }, [oku]);

  const kopyala = async (studentId: string, ad: string) => {
    if (!t) return;
    setKopyalanan(studentId);
    try {
      const [l] = await veliRandevuLinkleri(t.id, [studentId]);
      if (!l) throw new Error('Bağlantı hazırlanamadı.');
      await navigator.clipboard.writeText(l.url);
      basariBildir('Bağlantı kopyalandı', `${ad} · veliye WhatsApp ya da mesajla gönderebilirsiniz`);
    } catch (e) {
      hataBildir('Bağlantı kopyalanamadı', e instanceof Error ? e.message : undefined);
    } finally {
      setKopyalanan(null);
    }
  };

  const iptal = async () => {
    if (!t) return;
    try {
      await veliToplantiIptal(t.id);
      basariBildir('Toplantı iptal edildi', 'Bağlantılar artık açılmaz.');
      setIptalSor(false);
      onDegisti();
    } catch (e) {
      hataBildir('İptal edilemedi', e instanceof Error ? e.message : undefined);
    }
  };

  const adlar = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const o of tablo?.ogrenciler || []) if (o.saat !== null) m.set(o.saat, [...(m.get(o.saat) || []), o.ad]);
    return m;
  }, [tablo]);
  const randevulu = (tablo?.ogrenciler || []).filter((o) => o.saat !== null).length;

  const yeniPencere = yeni && (
    <YeniToplantiPenceresi
      onClose={() => setYeni(false)}
      onAcildi={(id) => {
        setYeni(false);
        setTId(id);
        onDegisti();
      }}
    />
  );

  if (!t) {
    return (
      <div className="ui-card">
        <EmptyState
          icon={CalendarPlus}
          title="Açık veli toplantısı yok"
          description={idare ? 'Toplantıyı açın; sınıfların öğretmenleri randevuları burada görür.' : 'İdare toplantı açınca sınıflarınızın randevuları burada görünür.'}
          action={
            idare ? (
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" onClick={() => setYeni(true)}>
                Yeni toplantı
              </button>
            ) : undefined
          }
        />
        {yeniPencere}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* başlık ve düğmeler: telefonda alt alta, bilgisayarda yan yana (Panel başlığı dar ekranda başlığı sıkıştırıyordu) */}
      <Panel>
        <div className="flex flex-col sm:flex-row sm:items-start gap-3 mb-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-fg">{`${t.ad} · ${toplantiGunu(t.tarih)}`}</h2>
            <p className="text-xs text-muted mt-0.5">
              {t.durum === 'iptal' ? 'İptal edildi' : t.kapandi ? 'Randevular kapandı' : `Randevular ${kapanisYazi(t.kapanis_at)}'da kapanır`}
            </p>
            {/* Aşama 477: öğle arası */}
            {t.durum === 'acik' && t.mola_saat !== undefined && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>Öğle arası:</span>
                {idare ? (
                  <SelectBox
                    id="veli-toplanti-mola-ayar"
                    className="ui-field h-8 w-full sm:w-56"
                    aria-label="Öğle arası"
                    value={t.mola_saat === null ? '' : String(t.mola_saat)}
                    onChange={(e) => {
                      const v = e.target.value ? Number(e.target.value) : null;
                      veliToplantiMolaAyar(t.id, v)
                        .then(() => (basariBildir('Öğle arası kaydedildi', v === null ? 'Öğle arası yok' : `${saatYazi(v)}–${saatYazi(v + 1)}`), onDegisti()))
                        .catch((err) => hataBildir('Kaydedilemedi', err instanceof Error ? err.message : undefined));
                    }}
                  >
                    {MOLA_SECENEK.map(([v, ad]) => (
                      <option key={v} value={v}>
                        {ad}
                      </option>
                    ))}
                  </SelectBox>
                ) : (
                  <b className="text-fg-2 font-semibold">{t.mola_saat === null ? 'Yok' : `${saatYazi(t.mola_saat)}–${saatYazi(t.mola_saat + 1)}`}</b>
                )}
              </div>
            )}
            {/* Aşama 474: bir gün önce velilere otomatik hatırlatma */}
            {t.durum === 'acik' && t.oto_hatirlatma && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>Bir gün önce velilere hatırlatma:</span>
                {idare ? (
                  <SelectBox
                    id="veli-toplanti-oto-ayar"
                    className="ui-field h-8 w-full sm:w-56"
                    aria-label="Bir gün önce velilere hatırlatma"
                    value={t.oto_hatirlatma}
                    onChange={(e) => {
                      const v = e.target.value as OtoHatirlatma;
                      veliToplantiHatirlatmaAyar(t.id, v)
                        .then(() => (basariBildir('Hatırlatma ayarı kaydedildi', OTO_HATIRLATMA_AD[v]), onDegisti()))
                        .catch((err) => hataBildir('Kaydedilemedi', err instanceof Error ? err.message : undefined));
                    }}
                  >
                    {(['eposta', 'eposta_sms', 'yok'] as const).map((k) => (
                      <option key={k} value={k}>
                        {OTO_HATIRLATMA_AD[k]}
                      </option>
                    ))}
                  </SelectBox>
                ) : (
                  <b className="text-fg-2 font-semibold">{OTO_HATIRLATMA_AD[t.oto_hatirlatma]}</b>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={() => setRapor(true)}>
              <FileDown className="w-3.5 h-3.5" aria-hidden />
              Rapor
            </button>
          {idare ? (
            <>
              {t.durum === 'acik' &&
                (iptalSor ? (
                  <button type="button" className="ui-btn ui-btn-danger ui-btn-sm h-8 w-28" onClick={() => void iptal()}>
                    Evet, iptal et
                  </button>
                ) : (
                  <button type="button" className="ui-btn ui-btn-danger-soft ui-btn-sm h-8 w-24" onClick={() => setIptalSor(true)}>
                    İptal et
                  </button>
                ))}
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" onClick={() => setYeni(true)}>
                Yeni toplantı
              </button>
            </>
          ) : null}
          </div>
        </div>
        <div className="space-y-3">
          {toplantilar.length > 1 && (
            <select id="veli-toplanti-sec" className="ui-field h-8 sm:w-80" value={t.id} onChange={(e) => (setTId(e.target.value), setSId(null))} aria-label="Toplantı">
              {toplantilar.map((x) => (
                <option key={x.id} value={x.id}>
                  {toplantiGunu(x.tarih)} · {x.ad}
                  {x.durum === 'iptal' ? ' (iptal)' : ''}
                </option>
              ))}
            </select>
          )}
          {t.siniflar.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sınıf">
              {t.siniflar.map((c) => (
                <button key={c.id} type="button" className="ui-secim min-w-24 font-medium" aria-pressed={sinif?.id === c.id} onClick={() => setSId(c.id)}>
                  {c.ad}
                </button>
              ))}
            </div>
          )}
        </div>
      </Panel>

      {hata && !tablo ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !tablo || !sinif ? (
        <Yukleniyor metin="Randevular yükleniyor…" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {ogleArasiyla(tablo.saatler.filter(saatGorunur), t.mola_saat).map((s) => {
              // Aşama 477: öğle arası satırı (randevu verilmez)
              if ('ogle' in s)
                return (
                  <div key="ogle" className="ui-card px-4 py-3 min-w-0 bg-surface-2 border-dashed">
                    <div className="flex items-center gap-2">
                      <b className="text-base text-muted tabular-nums">{saatYazi(s.saat)}</b>
                      <span className="ui-chip ui-chip-neutral ml-auto">Öğle arası</span>
                    </div>
                    <p className="text-2xs text-muted mt-1.5">Öğretmenler mola verir; randevu verilmez.</p>
                  </div>
                );
              const dolu = s.dolu >= s.kapasite;
              const ad = adlar.get(s.saat) || [];
              return (
                <div key={s.saat} className={cx('ui-card px-4 py-3 min-w-0', !s.acik && !dolu && 'bg-surface-2')}>
                  <div className="flex items-center gap-2">
                    <b className="text-base text-fg tabular-nums">{saatYazi(s.saat)}</b>
                    <span className={cx('ui-chip ml-auto tabular-nums', dolu ? 'ui-chip-danger' : s.acik ? 'ui-chip-success' : 'ui-chip-neutral')}>
                      {dolu ? `${s.dolu}/${s.kapasite} dolu` : s.acik ? `${s.dolu}/${s.kapasite}` : 'kapalı'}
                    </span>
                  </div>
                  <p className="text-2xs text-muted mt-1.5 truncate" title={ad.join(', ')}>
                    {ad.length ? ad.slice(0, 4).map(basHarf).join(' · ') + (ad.length > 4 ? ` +${ad.length - 4}` : '') : s.ek ? 'Ek saat · henüz randevu yok' : 'Henüz randevu yok'}
                  </p>
                </div>
              );
            })}
          </div>

          {gonderir && gList ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="ui-seg" role="tablist" aria-label="Süzgeç">
                  {(
                    [
                      ['hepsi', `Hepsi ${gList.length}`],
                      ['gitmedi', `Davet gitmedi ${gList.filter((o) => !o.veliler.some((v) => sonGonderim(o, v.sira, 'davet'))).length}`],
                      ['randevusuz', `Randevusuz ${gList.filter((o) => o.saat === null).length}`],
                      ['randevulu', `Randevulu ${gList.filter((o) => o.saat !== null).length}`],
                    ] as const
                  ).map(([k, ad]) => (
                    <button key={k} type="button" role="tab" className="ui-seg-btn px-2.5" aria-selected={suzgec === k} onClick={() => setSuzgec(k)}>
                      {ad}
                    </button>
                  ))}
                </div>
                <button type="button" className="ui-link sm:ml-auto" onClick={tumunuSec}>
                  {gorunenG.filter((o) => o.veliler.length).every((o) => secim.has(o.id)) && gorunenG.length ? 'Seçimi kaldır' : 'Görünenlerin hepsini seç'}
                </button>
              </div>
              <VeliRenkAciklama tamam="Davet gönderildi" />
              <div className="ui-card overflow-hidden">
                {gorunenG.length === 0 ? (
                  <EmptyState icon={Users} title="Bu süzgeçte öğrenci yok" />
                ) : (
                  <ul>
                    {gorunenG.map((o) => {
                      const davetAt = o.veliler.map((v) => sonGonderim(o, v.sira, 'davet')).filter(Boolean).sort().pop() || null;
                      const secili = secim.get(o.id);
                      return (
                        <li key={o.id} className={cx('border-t border-line first:border-t-0 grid grid-cols-[1.5rem_minmax(0,1fr)_auto] md:grid-cols-[1.5rem_3.5rem_minmax(0,1fr)_17rem_8rem_7rem_2rem] gap-x-3 gap-y-1.5 px-4 py-2.5 items-center', veliRenkSinif(o.cinsiyet, !!davetAt))}>
                          <input
                            type="checkbox"
                            className="w-4 h-4"
                            aria-label={`${o.ad} velilerini seç`}
                            checked={!!secili && secili.size === o.veliler.length && o.veliler.length > 0}
                            disabled={!o.veliler.length}
                            onChange={() => ogrenciSec(o)}
                          />
                          <span className="hidden md:block text-xs text-muted tabular-nums">{o.no}</span>
                          <span className="veli-ad text-sm font-semibold text-fg truncate" title={o.ad}>
                            {o.ad}
                          </span>
                          <span className="col-start-2 col-span-2 md:col-span-1 md:col-start-auto row-start-2 md:row-start-auto flex flex-wrap gap-1.5">
                            {o.veliler.length ? (
                              o.veliler.map((v) => (
                                <button
                                  key={v.sira}
                                  type="button"
                                  className="ui-secim min-w-24 font-medium"
                                  aria-pressed={!!secili?.has(v.sira)}
                                  onClick={() => veliSec(o.id, v.sira)}
                                  title={[v.ad, v.tel ? 'telefon var' : 'telefon yok', v.eposta ? 'e-posta var' : 'e-posta yok'].filter(Boolean).join(' · ')}
                                >
                                  {v.yakinlik || 'Veli'}
                                </button>
                              ))
                            ) : (
                              <span className="text-xs text-muted">İletişim bilgisi yok</span>
                            )}
                          </span>
                          <span className="hidden md:block">
                            {davetAt ? <span className="ui-chip ui-chip-success">{kisaGun(davetAt.slice(0, 10))} gitti</span> : <span className="ui-chip ui-chip-neutral">Gönderilmedi</span>}
                          </span>
                          <span className="row-start-1 col-start-3 md:row-start-auto md:col-start-auto">
                            {o.saat !== null ? (
                              <span className="ui-chip ui-chip-brand tabular-nums">{saatYazi(o.saat)}</span>
                            ) : o.katilmayacak ? (
                              <span className="ui-chip ui-chip-danger">Katılamayacak</span>
                            ) : (
                              <span className="ui-chip ui-chip-warning">Saat yok</span>
                            )}
                          </span>
                          <span className="hidden md:flex justify-end">
                            {t.durum === 'acik' && !t.kapandi && (
                              <button type="button" className="ui-btn-mini" aria-label={`${o.ad} bağlantısını kopyala`} title="Bağlantıyı kopyala" disabled={kopyalanan === o.id} onClick={() => void kopyala(o.id, o.ad)}>
                                <Copy aria-hidden />
                              </button>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <div className="ui-card px-4 py-2.5 flex flex-wrap items-center gap-2 sticky bottom-2 z-10">
                <b className="text-sm text-fg tabular-nums">{secilen} veli seçildi</b>
                {secilen > 0 && (
                  <button type="button" className="ui-link" onClick={() => setSecim(new Map())}>
                    Seçimi temizle
                  </button>
                )}
                <span className="flex-1" />
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28" disabled={!secilen || t.durum !== 'acik'} onClick={() => setPanel('hatirlatma')}>
                  Hatırlat
                </button>
                <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" disabled={!secilen || t.durum !== 'acik' || t.kapandi} onClick={() => setPanel('davet')}>
                  Davet gönder
                </button>
              </div>
              {panel && (
                <GonderimPaneli
                  toplanti={t}
                  tur={panel}
                  ogrenciler={gList}
                  secim={secim}
                  onClose={() => setPanel(null)}
                  onBitti={() => {
                    setPanel(null);
                    setSecim(new Map());
                    gOku();
                  }}
                />
              )}
            </>
          ) : (
          <div className="ui-card overflow-hidden">
              <div className="flex items-center gap-2 px-4 h-10 bg-surface-2">
                <Users className="w-3.5 h-3.5 text-muted" aria-hidden />
                <span className="text-xs font-semibold text-fg">{sinif.ad}</span>
                <span className="text-xs text-muted tabular-nums">
                  · {randevulu} / {tablo.ogrenciler.length} randevulu
                </span>
              </div>
              {tablo.ogrenciler.length === 0 ? (
                <EmptyState icon={Users} title="Bu sınıfta öğrenci yok" />
              ) : (
                <ul>
                  {tablo.ogrenciler.map((o) => (
                    <li key={o.id} className="border-t border-line first:border-t-0 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[3.5rem_minmax(0,1fr)_9rem_8rem] gap-x-3 gap-y-1 px-4 py-2.5 items-center">
                      <span className="hidden sm:block text-xs text-muted tabular-nums">{o.no}</span>
                      <span className="text-sm font-semibold text-fg truncate" title={o.ad}>
                        {o.ad}
                      </span>
                      <span className="row-start-2 sm:row-start-auto">
                        {o.saat !== null ? (
                          <span className="inline-flex flex-wrap gap-1">
                            <span className="ui-chip ui-chip-brand tabular-nums">{saatYazi(o.saat)}</span>
                            {/* Aşama 476 */}
                            {o.telefonla && (
                              <span className="ui-chip ui-chip-warning" title="Veli okula gelemeyecek; bu saatte sınıf öğretmeni arar">
                                Telefonla
                              </span>
                            )}
                          </span>
                        ) : o.katilmayacak ? (
                          <span className="ui-chip ui-chip-danger" title={o.katilmama_neden || undefined}>
                            Katılamayacak{o.katilmama_neden ? ' · ' + o.katilmama_neden : ''}
                          </span>
                        ) : o.davet_id && !o.iptal ? (
                          <span className="ui-chip ui-chip-warning">Saat seçmedi</span>
                        ) : (
                          <span className="ui-chip ui-chip-neutral">Bağlantı yok</span>
                        )}
                      </span>
                      <span className="row-span-2 sm:row-span-1 flex justify-end">
                        {tablo.gonderir && t.durum === 'acik' && !t.kapandi && (
                          <button
                            type="button"
                            className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28"
                            disabled={kopyalanan === o.id}
                            onClick={() => void kopyala(o.id, o.ad)}
                            title="Velinin randevu bağlantısını kopyala"
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden />
                            Bağlantı
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
      {yeniPencere}
      {rapor && <RaporPenceresi toplanti={t} idare={idare} onClose={() => setRapor(false)} />}
    </div>
  );
};

export default ToplantiRandevusu;
