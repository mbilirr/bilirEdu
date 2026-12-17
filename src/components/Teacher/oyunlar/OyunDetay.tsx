// ============================================================================
// Aşama 381: Oyunlar — oyun ayrıntısı: bağlantılar (sınıf QR'ı ya da kişisel), sonuçlar, kazanım başarısı,
// kapat / aç / süreyi uzat / sil. Sonuçları RLS ile oyunu hazırlayan ve kurum yöneticisi / Müdür / Müdür Yrd. görür.
// Aşama 642 (taslak taslaklar/oyunlar/oyunlar-v1, Mustafa onaylı): sağdan açılan panel (Modal yan; telefonda alttan levha).
//   Üstte üç sayı (Bitirdi x / sınıf, Ortalama başarı, Soru başı süre) ve dört bölüm: Öğrenciler | Sorular | Kazanımlar | Bağlantı.
//   • Öğrenciler: henüz oynamayanlar üstte ayrı grup (sınıf bağlantısında da), sonra sonuçlar; "Sonucu sıfırla" aynen.
//   • Sorular (yeni): soru başına doğru oranı, en çok yanlış yapılan üstte (oyun_cevaplari.soru_id; SQL gerekmez).
//   • Kazanımlar: önceki "Kazanım başarısı" + "Zayıf kazanımlardan oyun hazırla" aynen.
//   • Yönet (Kapat / Yeniden aç, Süreyi uzat, Sil) panelin altında sabit.
//   Cevaplar tablosu tek okumayla (listCevapOzeti) gelir; sonuç değişince Öğrenciler, Sorular ve Kazanımlar tazelenir.
// Aşama 739: Öğrenciler bölümünde süreli oyunlarda "Ek süre" (×1,5 / ×2; EkSureSecici.tsx).
// Aşama 738: Sorular bölümünde "Anahtarı düzelt" (Soru yarışı, Savunma; AnahtarDuzelt.tsx) ve çok az doğru yapılan
//   soruda (en az 5 cevap, %20'nin altı) "anahtarı kontrol edin" uyarısı.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Copy, KeyRound, Link2, Lock, LockOpen, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { Modal, Segmented, cx } from '../../ui/kit';
import { Button } from '../../ui/Button';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { SelectBox } from '../FormParts';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { dataService } from '../../../services/dataService';
import {
  DURUM_AD,
  GUN_SECENEKLERI,
  MOD_AD,
  OYUN_SONUC_TABLOSU,
  pekistirmeMi,
  birimAd,
  birimDan,
  acOyun,
  kapatOyun,
  listCevapOzeti,
  listDenemeler,
  oyunBaglantilari,
  oyunDurumu,
  oyunSoruMetinleri,
  SURELI_MOD,
  ekSureKaydet,
  oyunEkSuresi,
  type EkSureListesi,
  silOyun,
  oyunSilmeEtkisi,
  type SilmeEtkisi,
  sifirlaDeneme,
  uzatOyun,
  type CevapOzeti,
  type DenemeKaydi,
  type OyunBaglantilari,
  type OyunKaydi,
  type SoruMetni,
} from '../../../services/oyunOturumService';
import { anahtarSuphesi, sonucYazisi, sorulanSayi, yuzde } from '../../../lib/oyunOzet';
import { AnahtarDuzelt } from './AnahtarDuzelt'; // Aşama 738
import { OyunSilOnayi } from './OyunSilOnayi'; // Aşama 740
import { CARK_PUAN_NOTU_OGRETMEN, puanSansaBagli } from '../../../lib/oyunTurleri'; // Aşama 744 (B9-01)
import { EkSureSecici, ekSureOzeti } from './EkSureSecici'; // Aşama 739
import { QrKod } from './QrKod';
import type { OyunBaslangic } from './OyunHazirla';
import { panoyaKopyala } from './kopya';
import { MOD_SIMGE, tarihYaz } from './ortak';
import { useTabloSurumu } from '../../../lib/tabloSurumu';

const saatYaz = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
};

/** Aşama 384: doğru oranı bu sınırın altındaki kazanım "zayıf" sayılır */
const ZAYIF_ORAN = 0.5;
type Bolum = 'ogrenci' | 'soru' | 'kazanim' | 'baglanti';
const cubukRenk = (oran: number) => (oran < 50 ? 'bg-danger' : oran < 75 ? 'bg-warning' : 'bg-success');
const Eyebrow: React.FC<{ children: React.ReactNode }> = ({ children }) => <h3 className="ui-eyebrow mb-2">{children}</h3>;

export const OyunDetay: React.FC<{ oyun: OyunKaydi; sinifMevcudu?: number; onClose: () => void; onChanged: () => void; onZayifOyun?: (b: OyunBaslangic) => void }> = ({
  oyun: ilk,
  sinifMevcudu = 0,
  onClose,
  onChanged,
  onZayifOyun,
}) => {
  const [oyun, setOyun] = useState(ilk);
  const [bolum, setBolum] = useState<Bolum>('ogrenci');
  const [baglanti, setBaglanti] = useState<OyunBaglantilari | null>(null);
  const [denemeler, setDenemeler] = useState<DenemeKaydi[] | null>(null);
  const [cevap, setCevap] = useState<CevapOzeti | null>(null);
  const [metinler, setMetinler] = useState<SoruMetni[]>([]);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [gun, setGun] = useState(7);
  const [arama, setArama] = useState('');
  const [duzelt, setDuzelt] = useState<SoruMetni | null>(null); // Aşama 738: anahtarı düzeltilecek soru
  const [silOnay, setSilOnay] = useState<{ etki: SilmeEtkisi | null } | null>(null); // Aşama 740
  // Aşama 739 (B18-02): öğrenciye özel ek süre (süreli oyunlar)
  const [ekSure, setEkSure] = useState<EkSureListesi | null>(null);
  const [ekSureTaslak, setEkSureTaslak] = useState<EkSureListesi | null>(null);

  const durum = oyunDurumu(oyun);

  const yukle = useCallback(async () => {
    try {
      const [b, d, c, m] = await Promise.all([oyunBaglantilari(oyun.id), listDenemeler(oyun.id), listCevapOzeti(oyun.id), oyunSoruMetinleri(oyun.id)]);
      setBaglanti(b);
      setDenemeler(d);
      setCevap(c);
      setMetinler(m);
      setHata(null);
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Oyun bilgileri yüklenemedi.');
    }
  }, [oyun.id]);
  useEffect(() => {
    void yukle();
  }, [yukle]);
  useEffect(() => {
    if (!SURELI_MOD(oyun.mod)) return;
    let iptal = false;
    oyunEkSuresi(oyun.id)
      .then((l) => !iptal && setEkSure(l))
      .catch(() => !iptal && setEkSure({}));
    return () => {
      iptal = true;
    };
  }, [oyun.id, oyun.mod]);

  // Aşama 386: öğrenci oyuna başlayınca / bitirince sonuçlar ve cevap özeti kendiliğinden tazelenir (sql/386).
  // Bağlantılar ve soru metinleri yeniden istenmez (değişmezler).
  const surum = useTabloSurumu(OYUN_SONUC_TABLOSU);
  useEffect(() => {
    if (!surum) return;
    let iptal = false;
    Promise.all([listDenemeler(oyun.id), listCevapOzeti(oyun.id)])
      .then(([d, c]) => {
        if (iptal) return;
        setDenemeler(d);
        setCevap(c);
      })
      .catch(() => undefined); // tazeleme olmazsa ekrandaki sonuçlar kalır
    return () => {
      iptal = true;
    };
  }, [surum, oyun.id]);

  const kopyala = async (metin: string, ad = 'Bağlantı') => {
    if (await panoyaKopyala(metin)) basariBildir(`${ad} kopyalandı`);
    else hataBildir('Kopyalanamadı', 'Bağlantıyı elle seçip kopyalayın.');
  };

  const islem = async (yap: () => Promise<void>, basari: string) => {
    setMesgul(true);
    try {
      await yap();
      basariBildir(basari);
      onChanged();
    } catch (e) {
      hataBildir('İşlem yapılamadı', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(false);
    }
  };

  const kapatAc = () =>
    islem(async () => {
      if (oyun.kapaliAt) await acOyun(oyun.id);
      else await kapatOyun(oyun.id);
      setOyun((o) => ({ ...o, kapaliAt: o.kapaliAt ? null : new Date().toISOString() }));
    }, oyun.kapaliAt ? 'Oyun yeniden açıldı' : 'Oyun kapatıldı');

  const uzat = () =>
    islem(async () => {
      const bitis = await uzatOyun(oyun.id, gun);
      setOyun((o) => ({ ...o, bitis, kapaliAt: null }));
    }, 'Süre uzatıldı');

  // Aşama 740 (B5-01): onayda kaç öğrencinin sonucu gideceği; sonucu olan açık oyunda önce "Kapat" önerisi.
  // Sayılar okunamazsa (ağ) pencere yine açılır, genel uyarıyla.
  const sil = async () => {
    setMesgul(true);
    let etki: SilmeEtkisi | null = null;
    try {
      etki = await oyunSilmeEtkisi(oyun.id);
    } catch {
      etki = null;
    }
    setMesgul(false);
    setSilOnay({ etki });
  };
  const silOnayla = async () => {
    await islem(async () => {
      await silOyun(oyun.id);
      setSilOnay(null);
      onClose();
    }, 'Oyun silindi');
  };
  const silYerineKapat = async () => {
    setSilOnay(null);
    await islem(async () => {
      await kapatOyun(oyun.id);
      setOyun((o) => ({ ...o, kapaliAt: new Date().toISOString() }));
    }, 'Oyun kapatıldı, sonuçlar duruyor');
  };

  const sifirla = async (d: DenemeKaydi) => {
    const onay = await appConfirm({ title: 'Sonuç sıfırlansın mı?', message: `${d.ad} bu oyunu yeniden oynayabilecek; şimdiki sonucu silinir.`, danger: true });
    if (!onay) return;
    await islem(async () => {
      await sifirlaDeneme(oyun.id, d.studentId);
      await yukle();
    }, 'Sonuç sıfırlandı');
  };

  const kazanimlar = cevap?.kazanimlar || [];
  // Aşama 740 (K3, B9-03): hafıza / çark sonucu pekiştirmedir; kazanım başarısı gibi renklendirilmez, "zayıf" sayılmaz
  const pekistirme = pekistirmeMi(oyun.mod);
  const zayif = pekistirme ? [] : kazanimlar.filter((k) => k.toplam > 0 && k.dogru / k.toplam < ZAYIF_ORAN).map((k) => k.kod);
  const bitenler = (denemeler || []).filter((d) => d.durum === 'bitti');
  const basari = yuzde(
    bitenler.reduce((t, d) => t + d.dogru, 0),
    bitenler.reduce((t, d) => t + sorulanSayi(d), 0) // Aşama 735: payda sorulan soru
  );
  const kisiler = useMemo(() => baglanti?.kisisel || [], [baglanti]);
  // Aşama 642: oynamayanlar sınıf bağlantısında da görünür (sınıfın etkin öğrencileri; kişisel bağlantıda o liste)
  const sinifListesi = useMemo(
    () =>
      kisiler.length
        ? kisiler.map((k) => ({ id: k.id, ad: k.ad }))
        : dataService
            .getStudents()
            .filter((s) => s.classId === oyun.classId && (!s.status || s.status === 'active'))
            .map((s) => ({ id: s.id, ad: s.name })),
    [kisiler, oyun.classId]
  );
  const oynamayan = useMemo(() => {
    const oynayan = new Set((denemeler || []).map((d) => d.studentId));
    return sinifListesi.filter((k) => !oynayan.has(k.id)).sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
  }, [sinifListesi, denemeler]);
  const ekSureyiKaydet = () =>
    islem(async () => {
      const l = await ekSureKaydet(oyun.id, ekSureTaslak || {});
      setEkSure(l);
      setEkSureTaslak(null);
    }, 'Ek süreler kaydedildi');
  const mevcut = kisiler.length || sinifMevcudu;
  const gorunenKisiler = kisiler.filter((k) => !arama.trim() || k.ad.toLocaleLowerCase('tr-TR').includes(arama.trim().toLocaleLowerCase('tr-TR')));
  const metinOf = useMemo(() => new Map(metinler.map((m) => [m.id, m])), [metinler]);
  const yuklendi = !!baglanti && !!denemeler && !!cevap;
  // Aşama 738: anahtar düzeltme yalnız çoktan seçmeli öğretmen oyunlarında (Soru yarışı, Savunma)
  const anahtarDuzeltilir = oyun.mod === 'quiz' || oyun.mod === 'savunma';
  const anahtarDuzeltildi = async () => {
    onChanged();
    const m = await oyunSoruMetinleri(oyun.id).catch(() => null);
    if (m) setMetinler(m);
    await yukle();
  };

  const ust = (
    <div className="space-y-3 border-b border-line px-5 pb-3 pt-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span className={cx('rounded-lg px-2 py-0.5 font-semibold', durum === 'acik' ? 'bg-success-soft text-success-fg' : durum === 'doldu' ? 'bg-warning-soft text-warning-fg' : 'bg-surface-2 text-fg-2')}>{DURUM_AD[durum]}</span>
        <span>{durum === 'acik' ? `${saatYaz(oyun.bitis)} tarihine kadar açık` : oyun.kapaliAt ? 'Öğretmen kapattı' : `${tarihYaz(oyun.bitis)} tarihinde doldu`}</span>
        <span aria-hidden>·</span>
        <span>{oyun.olusturanAd || 'Yönetici'}</span>
      </div>
      <div className="grid grid-cols-3 gap-2" id="oyun-detay-sayilar">
        {[
          { ad: 'Bitirdi', deger: denemeler ? `${bitenler.length} / ${mevcut || '—'}` : '…' },
          { ad: pekistirme ? 'Pekiştirme sonucu' : 'Ortalama başarı', deger: basari === null ? '—' : `%${basari}` }, // Aşama 740 (K3)
          { ad: 'Soru başı süre', deger: cevap?.ortSureSn ? `${cevap.ortSureSn} sn` : '—' },
        ].map((x) => (
          <div key={x.ad} className="rounded-xl bg-surface-2 px-3 py-2">
            <p className="text-base font-bold tabular-nums text-fg">{x.deger}</p>
            <p className="text-2xs font-semibold text-muted">{x.ad}</p>
          </div>
        ))}
      </div>
      <Segmented<Bolum>
        size="sm"
        className="w-full [&>button]:flex-1"
        items={[
          { value: 'ogrenci', label: 'Öğrenciler', id: 'oyun-bolum-ogrenci' },
          { value: 'soru', label: 'Sorular', id: 'oyun-bolum-soru' },
          { value: 'kazanim', label: 'Kazanımlar', id: 'oyun-bolum-kazanim' },
          { value: 'baglanti', label: 'Bağlantı', id: 'oyun-bolum-baglanti' },
        ]}
        value={bolum}
        onChange={setBolum}
      />
    </div>
  );

  const footer = (
    <>
      <Button variant="secondary" leftIcon={oyun.kapaliAt ? <LockOpen className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />} onClick={() => void kapatAc()} disabled={mesgul}>
        {oyun.kapaliAt ? 'Yeniden aç' : 'Kapat'}
      </Button>
      <SelectBox aria-label="Uzatma süresi" value={String(gun)} onChange={(e) => setGun(Number(e.target.value))} className="ui-field cursor-pointer w-28">
        {GUN_SECENEKLERI.map((g) => (
          <option key={g.value} value={g.value}>
            {g.label}
          </option>
        ))}
      </SelectBox>
      <Button variant="secondary" onClick={() => void uzat()} disabled={mesgul} title="Bugünden başlayarak yeni bir bitiş verir; oyun kapalıysa yeniden açar">
        Süreyi uzat
      </Button>
      <Button variant="danger-soft" ikon aria-label="Oyunu sil" title="Oyunu sil" onClick={() => void sil()} disabled={mesgul}>
        <Trash2 className="w-3.5 h-3.5" />
      </Button>
    </>
  );

  return (
    <Modal
      open
      yan
      onClose={onClose}
      icon={MOD_SIMGE[oyun.mod]}
      title={oyun.ad}
      description={`${MOD_AD[oyun.mod]} · ${oyun.classAd} · ${oyun.soruSayisi} ${birimAd(oyun.mod)}`}
      ust={ust}
      footer={footer}
      id="oyun-detay"
    >
      {hata && <YuklemeHatasi mesaj={hata} onTekrar={yukle} />}
      {!hata && !yuklendi && <Yukleniyor satir={4} metin="Oyun yükleniyor…" />}

      {yuklendi && bolum === 'ogrenci' && (
        <div className="space-y-4" id="oyun-detay-ogrenciler">
          {SURELI_MOD(oyun.mod) && ekSure && (
            <section className="rounded-xl border border-line px-3.5 py-2.5" id="oyun-detay-ek-sure">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-fg">Ek süre</span>
                  <span className="block truncate text-xs text-muted">{ekSureOzeti(ekSure, sinifListesi)}</span>
                </span>
                {ekSureTaslak ? (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => setEkSureTaslak(null)} disabled={mesgul}>
                      Vazgeç
                    </Button>
                    <Button size="sm" onClick={() => void ekSureyiKaydet()} disabled={mesgul}>
                      Kaydet
                    </Button>
                  </>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => setEkSureTaslak({ ...ekSure })} disabled={mesgul}>
                    Düzenle
                  </Button>
                )}
              </div>
              {ekSureTaslak && (
                <div className="mt-2.5 space-y-1.5">
                  <p className="text-xs text-muted">Değişiklik öğrencinin sıradaki sorusundan itibaren geçerli olur.</p>
                  <EkSureSecici ogrenciler={sinifListesi} deger={ekSureTaslak} onChange={setEkSureTaslak} sureSn={oyun.soruSn} />
                </div>
              )}
            </section>
          )}
          {oynamayan.length > 0 && (
            <section>
              <Eyebrow>Henüz oynamayan · {oynamayan.length}</Eyebrow>
              <p className="text-xs leading-relaxed text-fg-2">{oynamayan.map((k) => k.ad).join(', ')}</p>
            </section>
          )}
          <section>
            <Eyebrow>Sonuçlar · {denemeler!.length}</Eyebrow>
            {/* Aşama 744 (B9-01): çarkta puan şansa da bağlı; karşılaştırma doğru sayısıyla */}
            {puanSansaBagli(oyun.mod) && denemeler!.length > 0 && (
              <p className="mb-2 text-xs text-muted" id="oyun-detay-cark-notu">
                {CARK_PUAN_NOTU_OGRETMEN}
              </p>
            )}
            {denemeler!.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted">Henüz kimse oynamadı.</p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {denemeler!.map((d) => {
                  const y = d.durum === 'bitti' ? yuzde(d.dogru, sorulanSayi(d)) : null;
                  return (
                    <li key={d.studentId} className="flex items-center gap-3 px-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-fg">{d.ad}</span>
                        <span className="block text-2xs text-muted">
                          {d.durum === 'bitti' ? sonucYazisi(d, birimDan(oyun.mod)) : 'Oyun sürüyor'}
                          {d.bitisAt ? ` · ${saatYaz(d.bitisAt)}` : ''}
                        </span>
                      </span>
                      {y !== null && <span className={cx('w-10 text-right text-xs font-semibold tabular-nums', y < 50 ? 'text-warning-fg' : 'text-muted')}>%{y}</span>}
                      <span className="w-12 text-right text-sm font-bold tabular-nums text-fg">{d.puan}</span>
                      <Button variant="ghost" size="sm" ikon aria-label={`${d.ad} sonucunu sıfırla`} title="Sonucu sıfırla (yeniden oynasın)" onClick={() => void sifirla(d)} disabled={mesgul}>
                        <RotateCcw className="w-3.5 h-3.5" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {yuklendi && bolum === 'soru' && (
        <section id="oyun-detay-sorular">
          {cevap!.sorular.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted">Henüz cevap yok.</p>
          ) : (
            <>
              <Eyebrow>En çok yanlış yapılan üstte</Eyebrow>
              <ul className="divide-y divide-line">
                {cevap!.sorular.map((s) => {
                  const m = metinOf.get(s.soruId);
                  const o = yuzde(s.dogru, s.toplam) ?? 0;
                  const duzeltilir = anahtarDuzeltilir && !!m?.siklar;
                  // Aşama 738 (Ö4-2): çok az doğru yapılan soruda anahtar yanlış girilmiş olabilir
                  const suphe = duzeltilir && !m?.herkese && anahtarSuphesi(s);
                  return (
                    <li key={s.soruId} className="space-y-1.5 py-2.5">
                      <div className="flex items-start justify-between gap-3 text-xs">
                        <span className="min-w-0 text-fg line-clamp-2" title={m?.metin}>
                          {m ? `${m.no}. ${m.metin}` : 'Soru'}
                        </span>
                        <b className="shrink-0 tabular-nums text-fg">%{o}</b>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <div className={cx('h-full rounded-full', cubukRenk(o))} style={{ width: `${o}%` }} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <p className="text-2xs text-muted">{[`${s.toplam} cevap`, m?.kazanim || '', m?.herkese ? 'herkese doğru sayıldı' : ''].filter(Boolean).join(' · ')}</p>
                        {duzeltilir && (
                          <Button variant={suphe ? 'warning' : 'ghost'} size="sm" leftIcon={<KeyRound className="w-3.5 h-3.5" />} onClick={() => setDuzelt(m!)} disabled={mesgul}>
                            Anahtarı düzelt
                          </Button>
                        )}
                      </div>
                      {suphe && (
                        <p className="flex items-start gap-1.5 rounded-lg bg-warning-soft px-2.5 py-1.5 text-2xs text-warning-fg">
                          <AlertTriangle className="mt-px w-3.5 h-3.5 shrink-0" aria-hidden />
                          Çok az doğru yapılmış. Cevap anahtarı yanlış girilmiş olabilir; kontrol edin.
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      )}

      {yuklendi && bolum === 'kazanim' && (
        <section className="space-y-3" id="oyun-detay-kazanimlar">
          {kazanimlar.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted">Bu oyunda kazanımı yazılı soru yok ya da henüz cevap gelmedi.</p>
          ) : (
            <>
              <ul className="space-y-2">
                {kazanimlar.map((k) => {
                  const o = yuzde(k.dogru, k.toplam) ?? 0;
                  return (
                    <li key={k.kod} className="space-y-1">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="min-w-0 truncate font-semibold text-fg-2">{k.kod}</span>
                        <span className="shrink-0 tabular-nums text-muted">{pekistirme ? `${k.dogru}/${k.toplam} ${oyun.mod === 'hafiza' ? 'eşleşme' : 'kelime'}` : `%${o} · ${k.dogru}/${k.toplam}`}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <div className={cx('h-full rounded-full', pekistirme ? 'bg-brand' : cubukRenk(o))} style={{ width: `${o}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              {pekistirme ? (
                <p className="text-2xs text-subtle" id="oyun-detay-pekistirme">
                  {MOD_AD[oyun.mod]} pekiştirme oyunudur: sonuçlar kazanım başarısı ve ortalama başarıya katılmaz. Bilgiyi ölçmek için Soru yarışı ya da Savunma kullanın.
                </p>
              ) : (
                <p className="text-2xs text-subtle">En zayıf kazanım üstte. Düşük çıkanları derste tekrar edebilirsiniz.</p>
              )}
              {onZayifOyun && zayif.length > 0 && (
                <Button variant="secondary" leftIcon={<Sparkles className="w-3.5 h-3.5" />} onClick={() => onZayifOyun({ ad: `${oyun.ad} · tekrar`.slice(0, 80), classId: oyun.classId, kazanimlar: zayif })}>
                  Zayıf kazanımlardan oyun hazırla ({zayif.length})
                </Button>
              )}
            </>
          )}
        </section>
      )}

      {yuklendi && bolum === 'baglanti' && (
        <div className="space-y-5" id="oyun-detay-baglanti">
          {baglanti!.sinif && (
            <section className="space-y-3">
              <Eyebrow>Sınıf bağlantısı</Eyebrow>
              <div className="flex justify-center">
                <div className="rounded-2xl border border-line bg-white p-2">
                  <QrKod metin={baglanti!.sinif} boyut={176} />
                </div>
              </div>
              <p className="text-xs text-muted">QR kodu yalnız sınıfta tahtaya yansıtın; bağlantıyı gruplara göndermeyin. Öğrenci listeden adını seçer ve oyunu başladığı cihazda bitirir (cihaz değiştirirse sonucunu sıfırlayın). Öğrenci kendi ana sayfasından (Bana gelenler › Oyun) da oynayabilir; her öğrenci bir kez oynar.</p>
              <div className="flex items-center gap-2">
                <input readOnly aria-label="Sınıf bağlantısı" value={baglanti!.sinif} onFocus={(e) => e.currentTarget.select()} className="ui-field min-w-0 flex-1" />
                <Button variant="secondary" leftIcon={<Copy className="w-3.5 h-3.5" />} onClick={() => void kopyala(baglanti!.sinif!)}>
                  Kopyala
                </Button>
              </div>
            </section>
          )}
          {baglanti!.kisisel && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Eyebrow>Kişisel bağlantılar · {kisiler.length}</Eyebrow>
                <Button variant="secondary" size="sm" leftIcon={<Copy className="w-3.5 h-3.5" />} onClick={() => void kopyala(kisiler.map((k) => `${k.ad}: ${k.url}`).join('\n'), 'Bütün bağlantılar')}>
                  Hepsini kopyala
                </Button>
              </div>
              <p className="text-xs text-muted">Her bağlantı yalnız o öğrenciye aittir. Adıyla birlikte kopyalayıp mesaj olarak gönderebilirsiniz.</p>
              {kisiler.length > 8 && <input type="search" aria-label="Öğrenci ara" value={arama} onChange={(e) => setArama(e.target.value)} placeholder="Öğrenci ara" className="ui-field w-full" />}
              <ul className="max-h-72 space-y-1.5 overflow-y-auto rounded-xl border border-line p-1.5">
                {gorunenKisiler.map((k) => (
                  <li key={k.id} className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-surface-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-fg">{k.ad}</span>
                    <Button variant="ghost" size="sm" ikon aria-label={`${k.ad} bağlantısını kopyala`} title="Bağlantıyı kopyala" onClick={() => void kopyala(k.url, `${k.ad} bağlantısı`)}>
                      <Link2 className="w-3.5 h-3.5" />
                    </Button>
                  </li>
                ))}
                {gorunenKisiler.length === 0 && <li className="py-4 text-center text-xs text-muted">Öğrenci bulunamadı.</li>}
              </ul>
            </section>
          )}
        </div>
      )}
      {silOnay && (
        <OyunSilOnayi
          ad={oyun.ad}
          etki={silOnay.etki}
          acik={!oyun.kapaliAt && durum === 'acik'}
          mesgul={mesgul}
          onKapat={() => void silYerineKapat()}
          onSil={() => void silOnayla()}
          onClose={() => setSilOnay(null)}
        />
      )}
      {duzelt && <AnahtarDuzelt oyunId={oyun.id} savunma={oyun.mod === 'savunma'} soru={duzelt} onClose={() => setDuzelt(null)} onDuzeltildi={() => void anahtarDuzeltildi()} />}
    </Modal>
  );
};
