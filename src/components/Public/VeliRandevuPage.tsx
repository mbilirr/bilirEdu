// ============================================================================
// Aşama 410: VELİ TOPLANTISI RANDEVU SAYFASI (girişsiz; …/?randevu=<imzalı bağlantı>).
//  Veli saatini seçer, kaydeder; kapanışa kadar değiştirebilir. Sayfada yalnız kendi çocuğunun kısaltılmış adı ve
//  saatlerdeki boş yer sayısı vardır; başka öğrenci, öğretmen notu, telefon yoktur (367 kuralı).
//  Karar sunucudadır: dolu saatte "Bu saat doldu, başka saat seçin." yazılır, saatler yeniden okunur.
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CalendarCheck, CheckCircle2, Lock } from 'lucide-react';
import { cx } from '../ui/kit';
import { kapanisYazi, saatAraligi, saatYazi, toplantiGunu, type VeliRandevuSayfa } from '../../lib/veliRandevu';

async function call(action: 'veli-randevu-get' | 'veli-randevu-save', payload: Record<string, unknown>) {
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

  const secimEkrani = veri && !veri.kapandi && (veri.saat === null || degistir);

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

            {veri.kapandi ? (
              <div className="ui-card p-5 flex items-start gap-3" role="status">
                <Lock className="w-5 h-5 text-muted shrink-0 mt-0.5" aria-hidden />
                <div>
                  <p className="text-sm font-semibold text-fg">Randevular kapandı</p>
                  <p className="text-sm text-muted mt-1">
                    {veri.saat !== null ? `Randevunuz: ${saatAraligi(veri.saat)}. ` : ''}Saat değişikliği için okulu arayın.
                  </p>
                </div>
              </div>
            ) : !secimEkrani && veri.saat !== null ? (
              <>
                <div className="ui-card p-6 text-center" role="status">
                  <CheckCircle2 className="w-8 h-8 text-success mx-auto" aria-hidden />
                  <p className="text-sm font-semibold text-fg mt-2">Randevunuz alındı</p>
                  <p className="text-4xl font-bold tracking-tight text-fg tabular-nums mt-2">{saatYazi(veri.saat)}</p>
                  <p className="text-sm text-muted mt-1">{saatAraligi(veri.saat)} arası</p>
                </div>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-lg w-full" onClick={() => (setDegistir(true), setUyari(null))}>
                  Saati değiştir
                </button>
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
                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold text-fg mb-2">Saatinizi seçin</legend>
                  {veri.saatler.map((s, i) => {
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
                        <span className="flex-1 text-xs text-muted">{saatAraligi(s.saat)}</span>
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
                <button type="button" className="ui-btn ui-btn-primary ui-btn-lg w-full" disabled={secili === null || mesgul} onClick={() => void kaydet()}>
                  {mesgul ? 'Kaydediliyor…' : 'Randevuyu kaydet'}
                </button>
                {veri.saat !== null && (
                  <button type="button" className="ui-link w-full justify-center" onClick={() => (setDegistir(false), setSecili(null), setUyari(null))}>
                    Vazgeç, {saatYazi(veri.saat)} kalsın
                  </button>
                )}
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
