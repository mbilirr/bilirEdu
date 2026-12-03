// ============================================================================
// Aşama 410: VELİ TOPLANTISI RANDEVU SAYFASI (girişsiz; …/?randevu=<imzalı bağlantı>).
// Aşama 477: öğle arası satırı; öğle arasından önceki saatte "tam saatinde gelin" notu.
// Aşama 476: aynı velinin diğer çocuğunun sınıfı ve saati (ad yok); "telefonla görüşmek istiyorum".
// Aşama 474: randevu kartında tarih + sınıf ve "Takvime ekle"; "Katılamayacağım" (yer boşalır, öğretmen görür);
//  bütün saatler doluysa ne yapılacağı yazılır.
//  Veli saatini seçer, kaydeder; kapanışa kadar değiştirebilir. Sayfada yalnız kendi çocuğunun kısaltılmış adı ve
//  saatlerdeki boş yer sayısı vardır; başka öğrenci, öğretmen notu, telefon yoktur (367 kuralı).
//  Karar sunucudadır: dolu saatte "Bu saat doldu, başka saat seçin." yazılır, saatler yeniden okunur.
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CalendarCheck, CalendarPlus, CheckCircle2, Lock, UserX } from 'lucide-react';
import { cx } from '../ui/kit';
import { kapanisYazi, molaNotu, ogleArasiyla, saatAraligi, saatYazi, toplantiGunu, type VeliRandevuSayfa } from '../../lib/veliRandevu';

async function call(action: 'veli-randevu-get' | 'veli-randevu-save' | 'veli-randevu-birak' | 'veli-randevu-tercih', payload: Record<string, unknown>) {
  let res: Response;
  try {
    res = await fetch('/api/mail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...payload }) });
  } catch {
    throw Object.assign(new Error('İnternet bağlantısı yok gibi görünüyor. Bağlantınızı kontrol edip tekrar deneyin.'), { code: 'ag' });
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || !data || !data.ok) throw Object.assign(new Error((data && data.error) || 'Sunucuya ulaşılamadı. Biraz sonra tekrar deneyin.'), { code: data?.code || '', durum: res.status });
  return data as VeliRandevuSayfa & { ok: true };
}

export const VeliRandevuPage: React.FC<{ token: string }> = ({ token }) => {
  const [veri, setVeri] = useState<VeliRandevuSayfa | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [uyari, setUyari] = useState<string | null>(null);
  const [secili, setSecili] = useState<number | null>(null);
  const [degistir, setDegistir] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  // Aşama 474: "Katılamayacağım" (isteğe bağlı kısa neden)
  const [birakAcik, setBirakAcik] = useState(false);
  const [neden, setNeden] = useState('');
  // Aşama 476: telefonla görüşme tercihi
  const tercih = async (telefonla: boolean) => {
    setMesgul(true);
    setUyari(null);
    try {
      setVeri(await call('veli-randevu-tercih', { token, telefonla }));
    } catch (e) {
      setUyari(e instanceof Error ? e.message : 'Kaydedilemedi.');
      if ((e as { code?: string }).code === 'kapandi') await oku();
    } finally {
      setMesgul(false);
    }
  };

  const oku = useCallback(async () => {
    try {
      const d = await call('veli-randevu-get', { token });
      setVeri(d);
      setHata(null);
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Sayfa açılamadı.');
    }
  }, [token]);
  useEffect(() => {
    void oku();
  }, [oku]);
  // Aşama 451: sekme başlığında gönderen kurumun adı
  useEffect(() => {
    if (veri?.kurum) document.title = `${veri.kurum} · Veli toplantısı randevusu`;
  }, [veri?.kurum]);

  const kaydet = async () => {
    if (secili === null) return;
    setMesgul(true);
    setUyari(null);
    try {
      const d = await call('veli-randevu-save', { token, saat: secili });
      setVeri(d);
      setDegistir(false);
      setSecili(null);
    } catch (e) {
      const k = (e as { code?: string }).code;
      setUyari(e instanceof Error ? e.message : 'Kaydedilemedi.');
      if (k === 'dolu' || k === 'kapali' || k === 'kapandi') {
        setSecili(null);
        await oku(); // saatler sunucudan yeniden
      }
    } finally {
      setMesgul(false);
    }
  };

  const birak = async () => {
    setMesgul(true);
    setUyari(null);
    try {
      const d = await call('veli-randevu-birak', { token, neden: neden.trim() });
      setVeri(d);
      setBirakAcik(false);
      setDegistir(false);
      setSecili(null);
      setNeden('');
    } catch (e) {
      setUyari(e instanceof Error ? e.message : 'Bildirilemedi.');
      if ((e as { code?: string }).code === 'kapandi') await oku();
    } finally {
      setMesgul(false);
    }
  };

  // Aşama 474: veli katılamayacağını bildirdiyse önce bu durum gösterilir; "Saat seç" ile seçime döner
  const katilmayacakEkrani = !!veri && !veri.kapandi && !!veri.katilmayacak && veri.saat === null && !degistir;
  const secimEkrani = veri && !veri.kapandi && !katilmayacakEkrani && (veri.saat === null || degistir);
  // Aşama 474: bütün saatler doluysa veli ne yapacağını bilsin
  const hepsiDolu = !!veri && veri.saatler.length > 0 && veri.saatler.filter((s) => s.saat !== veri.mola).every((s) => s.bos <= 0 && veri.saat !== s.saat);
  const birakKutusu = (
    <div className="ui-card p-4 space-y-3" id="veli-randevu-birak">
      <label className="block">
        <span className="text-sm font-semibold text-fg block">Katılamayacağınızı okula bildirin</span>
        <span className="text-xs text-muted block mt-0.5">Saatiniz başka veliye açılır. Nedeni yazmak isteğe bağlıdır.</span>
        <textarea
          className="ui-field mt-2 min-h-20 resize-y text-sm"
          value={neden}
          maxLength={200}
          onChange={(e) => setNeden(e.target.value)}
          placeholder="Ör. o gün şehir dışındayım"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-lg w-full" disabled={mesgul} onClick={() => (setBirakAcik(false), setNeden(''))}>
          Vazgeç
        </button>
        <button type="button" className="ui-btn ui-btn-primary ui-btn-lg w-full" disabled={mesgul} onClick={() => void birak()}>
          {mesgul ? 'Bildiriliyor…' : 'Bildir'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-fg" id="veli-randevu-page">
      <header className="bg-surface border-b border-line">
        <div className="max-w-md mx-auto px-4 py-4 flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-brand-soft text-brand-fg flex items-center justify-center shrink-0">
            <CalendarCheck className="w-5 h-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-fg truncate">{veri?.kurum || 'Veli toplantısı'}</h1>
            <p className="text-xs text-muted truncate">{veri ? veri.toplanti : 'biliredu'}</p>
          </div>
        </div>
      </header>

      <main className="max-w-md mx-auto px-4 py-5 pb-16 space-y-4">
        {!veri && !hata && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted" role="status">
            <span className="w-4 h-4 rounded-full border-2 border-line-strong border-t-brand animate-spin" />
            Randevu sayfası yükleniyor…
          </div>
        )}
        {hata && !veri && (
          <div role="alert" className="ui-card p-5 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-danger-fg shrink-0 mt-0.5" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-fg">Sayfa açılamadı</p>
              <p className="text-sm text-muted mt-1">{hata}</p>
            </div>
          </div>
        )}

        {veri && (
          <>
            <section>
              <p className="ui-eyebrow">Veli toplantısı</p>
              <h2 className="text-2xl font-bold tracking-tight text-fg mt-1">{toplantiGunu(veri.tarih)}</h2>
              <p className="text-sm text-muted mt-1">
                {veri.ogrenci} · {veri.sinif}
              </p>
            </section>
            {/* Aşama 476: aynı velinin bu toplantıdaki diğer çocukları (yalnız sınıf ve saat) */}
            {!!veri.kardesler?.length && (
              <div className="rounded-2xl bg-brand-soft px-4 py-3 text-sm text-fg" role="note">
                <b className="font-semibold">Diğer çocuğunuz:</b>{' '}
                {veri.kardesler.map((k) => `${k.sinif} · ${k.saat === null ? 'saat seçilmedi' : saatYazi(k.saat)}`).join(', ')}
                <span className="block text-xs text-muted mt-0.5">Saatleri çakışmayacak şekilde seçebilirsiniz.</span>
              </div>
            )}

            {veri.kapandi ? (
              <div className="ui-card p-5 flex items-start gap-3" role="status">
                <Lock className="w-5 h-5 text-muted shrink-0 mt-0.5" aria-hidden />
                <div>
                  <p className="text-sm font-semibold text-fg">Randevular kapandı</p>
                  <p className="text-sm text-muted mt-1">
                    {veri.saat !== null ? `Randevunuz: ${saatAraligi(veri.saat)}. ` : veri.katilmayacak ? 'Katılamayacağınızı bildirmiştiniz. ' : ''}Saat değişikliği için okulu arayın.
                  </p>
                </div>
              </div>
            ) : katilmayacakEkrani ? (
              <>
                <div className="ui-card p-6 text-center" role="status">
                  <UserX className="w-8 h-8 text-muted mx-auto" aria-hidden />
                  <p className="text-sm font-semibold text-fg mt-2">Katılamayacağınızı bildirdiniz</p>
                  <p className="text-sm text-muted mt-1">Okulunuz bilgilendirildi. Fikriniz değişirse saat seçebilirsiniz.</p>
                </div>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-lg w-full" onClick={() => (setDegistir(true), setUyari(null))}>
                  Saat seç
                </button>
              </>
            ) : !secimEkrani && veri.saat !== null ? (
              <>
                <div className="ui-card p-6 text-center" role="status">
                  <CheckCircle2 className="w-8 h-8 text-success mx-auto" aria-hidden />
                  <p className="text-sm font-semibold text-fg mt-2">Randevunuz alındı</p>
                  <p className="text-4xl font-bold tracking-tight text-fg tabular-nums mt-2">{saatYazi(veri.saat)}</p>
                  <p className="text-sm text-muted mt-1">{saatAraligi(veri.saat)} arası</p>
                  {veri.telefonla && <p className="text-sm font-semibold text-fg mt-2">Öğretmeniniz bu saatte sizi telefonla arayacak.</p>}
                  {/* Aşama 477: öğle arasından hemen önceki saat */}
                  {veri.mola_notu && <p className="text-sm text-warning-fg bg-warning-soft rounded-xl px-3 py-2 mt-3">{veri.mola_notu}</p>}
                </div>
                {/* Aşama 476: okula gelemeyecek veli için telefonla görüşme */}
                <label className="ui-card px-4 py-3 flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" className="mt-1 w-4 h-4" checked={!!veri.telefonla} disabled={mesgul} onChange={(e) => void tercih(e.target.checked)} />
                  <span className="text-sm text-fg">
                    Okula gelemeyeceğim, telefonla görüşmek istiyorum
                    <span className="block text-xs text-muted mt-0.5">Randevu saatinizde sınıf öğretmeni kayıtlı numaranızdan arar.</span>
                  </span>
                </label>
                {/* Aşama 474: telefonun takvimine ekleme dosyası (1 saat önce uyarır; öğrencinin adı yok) */}
                <a className="ui-btn ui-btn-primary ui-btn-lg w-full" href={`/api/mail?ics=${encodeURIComponent(token)}`} download="veli-toplantisi.ics">
                  <CalendarPlus className="w-4 h-4" aria-hidden />
                  Takvime ekle
                </a>
                {birakAcik ? (
                  birakKutusu
                ) : (
                  <>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-lg w-full" onClick={() => (setDegistir(true), setUyari(null))}>
                      Saati değiştir
                    </button>
                    <button type="button" className="ui-link w-full justify-center text-danger-fg" onClick={() => (setBirakAcik(true), setUyari(null))}>
                      Katılamayacağım
                    </button>
                  </>
                )}
                {uyari && (
                  <p role="alert" className="text-xs text-danger-fg text-center">
                    {uyari}
                  </p>
                )}
                <p className="text-xs text-muted text-center">{kapanisYazi(veri.kapanis_at)}'a kadar değiştirebilirsiniz.</p>
              </>
            ) : (
              <>
                {uyari && (
                  <div role="alert" className="rounded-2xl bg-danger-soft text-danger-fg px-4 py-3 text-sm font-semibold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                    {uyari}
                  </div>
                )}
                {hepsiDolu && (
                  <div className="rounded-2xl bg-warning-soft text-warning-fg px-4 py-3 text-sm flex items-start gap-2" role="status">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                    <span>
                      <b className="font-semibold">Bütün saatler doldu.</b> Toplantı günü okula gelebilir ya da sınıf öğretmeninizle görüşebilirsiniz.
                    </span>
                  </div>
                )}
                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold text-fg mb-2">Saatinizi seçin</legend>
                  {ogleArasiyla(veri.saatler, veri.mola).map((s) => {
                    // Aşama 477: öğle arası satırı (seçilemez)
                    if ('ogle' in s)
                      return (
                        <div key="ogle" className="w-full rounded-2xl border border-dashed border-line-strong bg-surface-2 px-4 py-3 flex items-center gap-3 opacity-80" aria-label="Öğle arası, randevu verilmez">
                          <span className="text-lg font-bold tabular-nums text-muted w-14">{saatYazi(s.saat)}</span>
                          <span className="flex-1 text-xs text-muted">{saatAraligi(s.saat)}</span>
                          <span className="ui-chip ui-chip-neutral">Öğle arası</span>
                        </div>
                      );
                    const i = veri.saatler.findIndex((x) => x.saat === s.saat);
                    const dolu = s.bos <= 0 && veri.saat !== s.saat;
                    const kapali = !s.acik && !dolu;
                    const on = secili === s.saat;
                    return (
                      <button
                        key={s.saat}
                        type="button"
                        disabled={dolu || kapali || mesgul}
                        aria-pressed={on}
                        onClick={() => (setSecili(s.saat), setUyari(null))}
                        className={cx(
                          'w-full text-left rounded-2xl border bg-surface px-4 py-3 flex items-center gap-3 transition-colors',
                          on ? 'border-brand ring-2 ring-brand/20' : 'border-line-strong',
                          (dolu || kapali) && 'opacity-60 cursor-not-allowed bg-surface-2',
                          kapali && 'border-dashed'
                        )}
                      >
                        <span className="text-lg font-bold tabular-nums text-fg w-14">{saatYazi(s.saat)}</span>
                        <span className="flex-1 text-xs text-muted">
                          {saatAraligi(s.saat)}
                          {veri.kardesler?.some((k) => k.saat === s.saat) && <span className="block text-warning-fg font-semibold">Diğer çocuğunuzun saati</span>}
                        </span>
                        <span
                          className={cx(
                            'ui-chip',
                            dolu ? 'ui-chip-danger' : kapali ? 'ui-chip-neutral' : s.bos === 1 ? 'ui-chip-warning' : 'ui-chip-success'
                          )}
                        >
                          {dolu ? 'Dolu' : kapali ? `${saatYazi(veri.saatler[i - 1]?.saat ?? s.saat)} dolunca açılır` : veri.saat === s.saat ? 'Sizin saatiniz' : s.bos === 1 ? 'Son 1 yer' : `${s.bos} yer`}
                        </span>
                      </button>
                    );
                  })}
                </fieldset>
                {molaNotu(secili, veri.mola) && (
                  <p className="rounded-2xl bg-warning-soft text-warning-fg px-4 py-3 text-sm" role="note">
                    {molaNotu(secili, veri.mola)}
                  </p>
                )}
                <button type="button" className="ui-btn ui-btn-primary ui-btn-lg w-full" disabled={secili === null || mesgul} onClick={() => void kaydet()}>
                  {mesgul ? 'Kaydediliyor…' : 'Randevuyu kaydet'}
                </button>
                {veri.saat !== null && (
                  <button type="button" className="ui-link w-full justify-center" onClick={() => (setDegistir(false), setSecili(null), setUyari(null))}>
                    Vazgeç, {saatYazi(veri.saat)} kalsın
                  </button>
                )}
                {veri.saat === null && degistir && veri.katilmayacak && (
                  <button type="button" className="ui-link w-full justify-center" onClick={() => (setDegistir(false), setSecili(null), setUyari(null))}>
                    Vazgeç
                  </button>
                )}
                {/* Aşama 474: saat seçmeden de "katılamayacağım" denebilir */}
                {veri.saat === null && !veri.katilmayacak &&
                  (birakAcik ? (
                    birakKutusu
                  ) : (
                    <button type="button" className="ui-link w-full justify-center text-danger-fg" onClick={() => (setBirakAcik(true), setUyari(null))}>
                      Katılamayacağım
                    </button>
                  ))}
                <p className="text-xs text-muted text-center">Randevu {kapanisYazi(veri.kapanis_at)}'da kapanır.</p>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default VeliRandevuPage;
