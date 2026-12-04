// Aşama 491: Koçluk grubu › öğrenci ayrıntısı. Öğrenci başka sınıfta olduğu için Öğrenci 360° penceresi koça açılmaz;
// bu pencere yalnız akademik başarıyı gösterir: son denemeler, hedef puan (koç yazabilir), son 14 gün soru çözümü, uyarılar.
// İletişim bilgisi, yoklama, etüt yok.
// Aşama 499: grubun koçuna "Verdiğiniz soru hedefleri" bölümü (KocSoruHedefleri).
// Aşama 504: "Öz değerlendirme" ve "Öğretmen görüşleri" (KocOgrenciEki; sql/504 yoksa bölüm çizilmez).
// Aşama 505: uyarıya "İlgilendim" (kısa sonuç notuyla kapatır; koç ya da bütün grupları okuyan, açık grupta).
//   Uyarının imzası yoksa (sql/505 kurulu değil) düğme çıkmaz.
// Aşama 509: "Son denemeler"in altında öğrencinin önceki düzey denemeleri (sınıf atladıysa geçen yılın; karşılaştırmaya girmez).
// Aşama 507: hedef puanın altında "Hedefi X yazdı · tarih"; başkasının hedefi değişecekse önce onay sorulur.
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ClassGroup, Student } from '../../../types';
import { lazyNamed } from '../../../lib/lazyLoad';
import { Check, Target, User } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { koclukHedefKaydet, koclukOgrenciAyrinti, koclukUyariKapat } from '../../../services/koclukService';
import { appConfirm } from '../../../lib/appDialog';
import { hedefKimYazisi, hedefOnayGerekir, hedefOrani, hedefeKalan, kisaTarih, netYaz, puanYaz, uyariAciklamasi, uyariKapatilir, KAPANIS_EN_COK, type KoclukAyrinti, type KoclukUyariKaydi } from '../../../lib/kocluk';
import { classBtnCls, classCtrlCls } from '../ogrenciler/ortak';

const KocOgrenciEki = lazyNamed<React.ComponentProps<typeof import('./KocOgrenciEki').default>>(() => import('./KocOgrenciEki'), 'default'); // Aşama 504
const KocSoruHedefleri = lazyNamed<React.ComponentProps<typeof import('./KocSoruHedefleri').default>>(() => import('./KocSoruHedefleri'), 'default');

const Baslik: React.FC<{ children: React.ReactNode }> = ({ children }) => <h3 className="ui-eyebrow mb-1.5">{children}</h3>;

export const OgrenciPenceresi: React.FC<{ acik: boolean; grupId: string; ogrenciId: string | null; yazar: boolean; koc?: { ogrenci: Student; siniflar: ClassGroup[] } | null; ekVar?: boolean; surum?: number; uyariKapatir?: boolean; onKapat: () => void; onDegisti: () => void }> = ({ acik, grupId, ogrenciId, yazar, koc, ekVar, surum = 0, uyariKapatir = false, onKapat, onDegisti }) => {
  const [a, setA] = useState<KoclukAyrinti | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [hedef, setHedef] = useState('');
  const [bekle, setBekle] = useState(false);
  const istek = useRef(0);
  // Aşama 505: "İlgilendim" satırı (hangi uyarı açık, sonuç notu) ve ek bölümün yerel yenileme sayacı
  const [kapat, setKapat] = useState<{ kod: string; imza: string; sonuc: string } | null>(null);
  const [kapatBekle, setKapatBekle] = useState(false);
  const [ekSurum, setEkSurum] = useState(0);

  const oku = useCallback(async () => {
    if (!ogrenciId) return;
    const no = ++istek.current;
    setHata(null);
    try {
      const v = await koclukOgrenciAyrinti(grupId, ogrenciId);
      if (no !== istek.current) return;
      setA(v);
      setHedef(v.hedef == null ? '' : String(v.hedef));
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Öğrenci bilgisi okunamadı.');
    }
  }, [grupId, ogrenciId]);
  useEffect(() => {
    if (!acik) return;
    setA(null);
    setKapat(null);
    void oku();
  }, [acik, oku]);

  // Aşama 505
  const uyariKapat = async (u: KoclukUyariKaydi) => {
    if (!ogrenciId || !kapat || !u.imza || kapatBekle) return;
    const sonuc = kapat.sonuc.trim();
    if (sonuc.length < 3) {
      hataBildir('Ne yaptığınızı kısaca yazın', 'Örn. Öğrenciyle konuştum, haftalık plan yapıldı.');
      return;
    }
    setKapatBekle(true);
    try {
      await koclukUyariKapat(grupId, ogrenciId, u.kod, u.imza, sonuc);
      basariBildir('Uyarı kapatıldı', 'Durum değişirse (yeni deneme, yeni hafta) yeniden açılır.');
      setKapat(null);
      setEkSurum((n) => n + 1);
      await oku();
      onDegisti();
    } catch (e: any) {
      hataBildir('Uyarı kapatılamadı', e?.message);
    } finally {
      setKapatBekle(false);
    }
  };
  const ekDegisti = () => {
    void oku();
    onDegisti();
  };

  const kaydet = async (sil = false) => {
    if (!ogrenciId) return;
    const puan = sil ? null : Number(hedef.replace(',', '.'));
    if (!sil && (!hedef.trim() || !Number.isFinite(puan as number) || (puan as number) < 0 || (puan as number) > 500)) {
      hataBildir('Hedef puan geçersiz', '0 ile 500 arasında bir puan yazın.');
      return;
    }
    // Aşama 507: deneme hedefi öğrenci başına tektir; başkasının yazdığı hedef sessizce değişmesin
    if (a && hedefOnayGerekir(a.hedef_bilgi, a.hedef, puan)) {
      const kim = hedefKimYazisi(a.hedef_bilgi);
      const tamam = await appConfirm({
        title: sil ? 'Hedef silinsin mi?' : 'Hedef değişsin mi?',
        message: `${kim}. Öğrencinin tek bir deneme hedefi vardır; ${sil ? 'silerseniz' : 'değiştirirseniz'} herkes yeni hâlini görür.`,
        confirmText: sil ? 'Evet, sil' : 'Evet, değiştir',
        danger: sil,
      });
      if (!tamam) return;
    }
    setBekle(true);
    try {
      await koclukHedefKaydet(grupId, ogrenciId, puan);
      basariBildir(sil ? 'Hedef silindi' : 'Hedef kaydedildi');
      await oku();
      onDegisti();
    } catch (e: any) {
      hataBildir('Hedef kaydedilemedi', e?.message);
    } finally {
      setBekle(false);
    }
  };

  const son = a?.sinavlar.find((s) => s.puan !== null) || null;
  const kalan = a ? hedefeKalan({ puan: son?.puan ?? null, hedef: a.hedef }) : null;
  const azami = a?.soru ? Math.max(1, ...a.soru.hafta) : 1;

  return (
    <Modal
      open={acik}
      onClose={() => !bekle && onKapat()}
      size="md"
      icon={User}
      tone="brand"
      title={a?.ad || 'Öğrenci'}
      description={a ? [a.sinif, a.duzey ? `${a.duzey}. sınıf` : ''].filter(Boolean).join(' · ') : undefined}
      footer={
        <button type="button" onClick={onKapat} disabled={bekle} className={classBtnCls('ui-btn-secondary')}>
          Kapat
        </button>
      }
    >
      {hata ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !a ? (
        <Yukleniyor satir={4} />
      ) : (
        <div className="space-y-5">
          {a.uyarilar.length > 0 && (
            <section aria-label="Uyarılar">
              <Baslik>Uyarılar</Baslik>
              {uyariKapatir && a.uyarilar.some(uyariKapatilir) ? (
                <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                  {a.uyarilar.map((u, i) => {
                    const acikMi = !!kapat && kapat.kod === u.kod && kapat.imza === u.imza;
                    return (
                      <li key={`${u.kod}-${u.imza || i}`} className="px-3 py-2 text-xs">
                        <div className="flex items-center gap-2 min-h-8">
                          <span className="w-1.5 h-1.5 rounded-full bg-warning shrink-0" aria-hidden />
                          <span className="min-w-0 flex-1 font-semibold text-warning-fg">{uyariAciklamasi(u)}</span>
                          {uyariKapatilir(u) && !acikMi && (
                            <button type="button" className={classBtnCls('ui-btn-secondary')} disabled={kapatBekle} onClick={() => setKapat({ kod: u.kod, imza: u.imza!, sonuc: '' })}>
                              <Check className="w-3.5 h-3.5" aria-hidden /> İlgilendim
                            </button>
                          )}
                        </div>
                        {acikMi && (
                          <form
                            className="mt-2 flex flex-col sm:flex-row sm:items-center gap-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void uyariKapat(u);
                            }}
                          >
                            <input
                              className={cx(classCtrlCls, 'flex-1 min-w-0')}
                              value={kapat!.sonuc}
                              maxLength={KAPANIS_EN_COK}
                              disabled={kapatBekle}
                              onChange={(e) => setKapat((k) => (k ? { ...k, sonuc: e.target.value } : k))}
                              placeholder="Ne yaptınız? Örn. Öğrenciyle konuştum, plan yapıldı."
                              aria-label="Yapılan"
                              autoComplete="off"
                              autoFocus
                            />
                            <span className="flex items-center justify-end gap-2">
                              <button type="button" className={classBtnCls('ui-btn-secondary')} disabled={kapatBekle} onClick={() => setKapat(null)}>
                                Vazgeç
                              </button>
                              <button type="submit" className={classBtnCls('ui-btn-primary')} disabled={kapatBekle || kapat!.sonuc.trim().length < 3}>
                                {kapatBekle ? 'Kapatılıyor' : 'Kapat'}
                              </button>
                            </span>
                          </form>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <ul className="space-y-1">
                  {a.uyarilar.map((u, i) => (
                    <li key={i} className="flex items-center gap-2 text-xs text-warning-fg font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-warning shrink-0" aria-hidden />
                      {uyariAciklamasi(u)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {ekVar && (
            <Suspense fallback={null}>
              <KocOgrenciEki grupId={grupId} ogrenciId={a.id} ogrenciAd={a.ad} sinif={a.sinif} surum={surum + ekSurum} onDegisti={ekDegisti} />
            </Suspense>
          )}

          {a.deneme_acik && (
            <section aria-label="Son denemeler">
              <Baslik>Son denemeler</Baslik>
              {a.sinavlar.length === 0 ? (
                <p className="text-xs text-muted">Bu düzey için yayımlanmış deneme yok.</p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                  {a.sinavlar.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-fg truncate" title={s.ad}>{s.ad}</span>
                        <span className="block text-muted">{kisaTarih(s.tarih)}</span>
                      </span>
                      {s.net === null ? (
                        <span className="ui-chip ui-chip-neutral">Girmedi</span>
                      ) : (
                        <span className="text-right tabular-nums">
                          <span className="block text-sm font-semibold text-fg">{netYaz(s.net)} <span className="text-xs font-normal text-muted">net</span></span>
                          <span className="block text-muted">{puanYaz(s.puan)} puan</span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!!a.onceki?.length && (
                <div className="mt-2">
                  <p className="text-xs text-muted mb-1">Önceki düzey denemeleri · karşılaştırmaya girmez</p>
                  <ul className="divide-y divide-line rounded-xl border border-dashed border-line overflow-hidden">
                    {a.onceki.map((s) => (
                      <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-fg-2 truncate" title={s.ad}>{s.ad}</span>
                          <span className="block text-muted">{[s.duzey ? `${s.duzey}. sınıf` : '', kisaTarih(s.tarih)].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className="text-right tabular-nums text-muted">
                          <span className="block text-sm font-semibold text-fg-2">{netYaz(s.net)} <span className="text-xs font-normal">net</span></span>
                          <span className="block">{puanYaz(s.puan)} puan</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {a.deneme_acik && (
            <section aria-label="Hedef puan">
              <Baslik>Hedef puan</Baslik>
              {a.hedef !== null && son?.puan != null && (
                <div className="mb-2">
                  <span className="block h-1.5 rounded-full bg-surface-3 overflow-hidden" aria-hidden>
                    <span className={cx('block h-full w-full origin-left rounded-full', kalan !== null && kalan <= 0 ? 'bg-success' : 'bg-brand')} style={{ transform: `scaleX(${hedefOrani({ puan: son.puan, hedef: a.hedef }).toFixed(3)})` }} />
                  </span>
                  <p className="mt-1 text-xs text-muted tabular-nums">
                    Son puan {puanYaz(son.puan)} · hedef {puanYaz(a.hedef)} · {kalan !== null && kalan <= 0 ? 'hedefte' : `${puanYaz(kalan)} puan kaldı`}
                  </p>
                </div>
              )}
              {yazar ? (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void kaydet(false);
                  }}
                >
                  <div className="relative flex-1 min-w-0">
                    <Target className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
                    <input id="kocluk-hedef-puan" className={cx(classCtrlCls, 'pl-8')} inputMode="decimal" value={hedef} onChange={(e) => setHedef(e.target.value)} placeholder="Örn. 470" aria-label="Hedef puan" autoComplete="off" name="hedef-puan" />
                  </div>
                  <button type="submit" disabled={bekle} className={classBtnCls('ui-btn-primary')}>
                    {bekle ? 'Kaydediliyor' : 'Kaydet'}
                  </button>
                  {a.hedef !== null && (
                    <button type="button" disabled={bekle} onClick={() => void kaydet(true)} className={classBtnCls('ui-btn-secondary')}>
                      Sil
                    </button>
                  )}
                </form>
              ) : (
                <p className="text-xs text-muted">{a.hedef === null ? 'Hedef puan girilmemiş.' : `Hedef puan: ${puanYaz(a.hedef)}`}</p>
              )}
              {a.hedef !== null && a.hedef_bilgi && <p className="mt-1 text-xs text-muted">{hedefKimYazisi(a.hedef_bilgi)}</p>}
            </section>
          )}

          {a.soru_acik && a.soru && (
            <section aria-label="Soru çözümü">
              <Baslik>Soru çözümü · son 14 gün</Baslik>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-2xl font-bold tabular-nums text-fg">{a.soru.son14}<span className="text-xs font-normal text-muted"> soru</span></p>
                  <p className="text-xs text-muted tabular-nums">
                    {a.soru.dogru} doğru · {a.soru.yanlis} yanlış · {a.soru.bos} boş
                  </p>
                </div>
                <div className="flex items-end gap-1.5 h-12" role="img" aria-label={`Son 4 haftada çözülen soru: ${a.soru.hafta.join(', ')}`}>
                  {a.soru.hafta.map((t, i) => (
                    <span key={i} className="flex flex-col items-center gap-1 justify-end h-full">
                      <span className={cx('w-5 rounded-t-sm', i === a.soru!.hafta.length - 1 ? 'bg-brand' : 'bg-brand/35')} style={{ height: `${Math.max(t > 0 ? 8 : 2, Math.round((t / azami) * 100))}%` }} title={`${t} soru`} />
                    </span>
                  ))}
                </div>
              </div>
              <p className="mt-1 text-xs text-muted">Çubuklar: son 4 hafta (en sağ: bu hafta).</p>
            </section>
          )}

          {a.soru_acik && koc && koc.ogrenci.id === a.id && (
            <Suspense fallback={null}>
              <KocSoruHedefleri grupId={grupId} ogrenci={koc.ogrenci} siniflar={koc.siniflar} />
            </Suspense>
          )}
        </div>
      )}
    </Modal>
  );
};
export default OgrenciPenceresi;
