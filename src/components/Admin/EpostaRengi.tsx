import React, { useEffect, useState } from 'react';
import { Loader2, Save, Wand2, RotateCcw } from 'lucide-react';
import { cx } from '../ui/kit';
import { InfoTip } from '../ui/Compact';
import { kurumEpostaRenkOku, kurumEpostaRenkKaydet } from '../../lib/kurumSettings';
import { kurumRenkHazirla, logodanEpostaRenk, epostaSeritArkaPlan, hexGecerli } from '../../lib/kurumRenk';
import { useBildirimKanali } from '../../lib/bildirim';

// ============================================================================
// Aşama 601: KURUM E-POSTA ŞERİDİ RENGİ (Yönetim › Genel › Kurum Gönderim E-postası)
// E-postanın üstündeki şerit soldan sağa iki renkle boyanır; kurum adı ve logo aynen kalır.
// Renk seçilmemişse e-postalar eski mor şeritle gider. "Logodan al" logonun canlı ve koyu rengini önerir.
// Önizleme sunucudaki hesapla aynı (lib/kurumRenk.epostaSeritArkaPlan ↔ api/mail.js seritStili).
// ============================================================================

const BTN = 'ui-btn ui-btn-sm h-8 w-28 justify-center';
type Renk = [string, string];
const ayni = (a: Renk | null, b: Renk | null) => (a ? a.join() : '') === (b ? b.join() : '');

export const EpostaRengi: React.FC<{ kurumId: string; kurumAdi: string; logo: string }> = ({ kurumId, kurumAdi, logo }) => {
  const setNotice = useBildirimKanali();
  const [kayitli, setKayitli] = useState<Renk | null | undefined>(undefined); // undefined = okunuyor
  const [renk, setRenk] = useState<Renk | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  useEffect(() => {
    let canli = true;
    setKayitli(undefined);
    setHata(null);
    kurumEpostaRenkOku(kurumId)
      .then((r) => {
        if (!canli) return;
        setKayitli(r);
        setRenk(r);
      })
      .catch((e: any) => {
        if (!canli) return;
        setKayitli(null);
        setRenk(null);
        setHata(e?.message || 'Okunamadı.');
      });
    return () => {
      canli = false;
    };
  }, [kurumId]);

  const degisti = kayitli !== undefined && !ayni(renk, kayitli);
  const gosterilen: Renk | null = renk && hexGecerli(renk[0]) && hexGecerli(renk[1]) ? renk : null;

  const logodanAl = async () => {
    const r = await kurumRenkHazirla(logo);
    if (!r) return setNotice({ tone: 'err', text: 'Logodan renk okunamadı; renkleri elle seçiniz.' });
    setRenk(logodanEpostaRenk(r));
  };
  const kaydet = async () => {
    if (!degisti || mesgul) return;
    setMesgul(true);
    try {
      await kurumEpostaRenkKaydet(kurumId, renk);
      setKayitli(renk);
      setNotice({ tone: 'ok', text: renk ? 'E-posta rengi kaydedildi.' : 'E-posta rengi varsayılana döndü.' });
    } catch (e: any) {
      setNotice({ tone: 'err', text: e?.message || 'Kaydedilemedi.' });
    } finally {
      setMesgul(false);
    }
  };
  const sec = (i: 0 | 1, v: string) => setRenk((r) => {
    // Aşama 638b: varsayılan ikinci renk koyu indigo yerine lacivert (mavi-mor yok)
    const yeni: Renk = r ? [r[0], r[1]] : ['#ff7a00', '#1f2a44'];
    yeni[i] = v.toLowerCase();
    return yeni;
  });

  return (
    <div className="border-t border-line pt-2.5 space-y-2" id="kurum-eposta-renk">
      <p className="ui-eyebrow flex items-center gap-1">
        E-posta şeridi
        <InfoTip text="Kurumdan giden e-postaların üstündeki şerit soldan sağa bu iki renkle boyanır. Kurum adı ve logo aynen kalır. Renk seçilmezse mor şerit kullanılır." />
      </p>
      {/* Önizleme: e-postadaki şeridin aynısı (kurum rengi seçilmemişse marka rengi) */}
      <div
        className={cx('rounded-lg px-3 py-2.5 flex items-center gap-2 text-xs font-semibold text-white overflow-hidden', !gosterilen && 'bg-brand')}
        style={gosterilen ? { backgroundColor: gosterilen[1], backgroundImage: epostaSeritArkaPlan(gosterilen) } : undefined}
        id="kurum-eposta-renk-onizleme"
        aria-label="E-posta şeridi önizlemesi"
      >
        {logo ? <img src={logo} alt="" className="w-6 h-6 rounded-lg bg-white p-0.5 object-contain shrink-0" /> : null}
        <span className="truncate">{kurumAdi}</span>
      </div>
      {kayitli === undefined ? (
        <p className="text-xs text-muted">Okunuyor…</p>
      ) : hata ? (
        <p className="text-xs text-warning-fg" role="alert">{hata}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            {([0, 1] as const).map((i) => (
              <label key={i} className="flex items-center gap-2 h-8 px-2 bg-surface border border-line-strong rounded-lg text-xs text-fg focus-within:ring-2 focus-within:ring-brand/25 focus-within:border-brand cursor-pointer">
                <input
                  type="color"
                  value={(renk && renk[i]) || (i === 0 ? '#ff7a00' : '#1f2a44')}
                  onChange={(e) => sec(i, e.target.value)}
                  className="w-5 h-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                  aria-label={i === 0 ? 'Başlangıç rengi (sol)' : 'Bitiş rengi (sağ)'}
                  id={i === 0 ? 'kurum-eposta-renk-bas' : 'kurum-eposta-renk-bit'}
                />
                <span className="truncate">{i === 0 ? 'Sol' : 'Sağ'} · {renk ? renk[i] : 'varsayılan'}</span>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={cx(BTN, 'ui-btn-secondary')} onClick={logodanAl} disabled={!logo || mesgul}>
              <Wand2 className="w-3.5 h-3.5" /> Logodan al
            </button>
            <button type="button" className={cx(BTN, 'ui-btn-secondary')} onClick={() => setRenk(null)} disabled={!renk || mesgul}>
              <RotateCcw className="w-3.5 h-3.5" /> Varsayılan
            </button>
            <button type="button" className={cx(BTN, 'ui-btn-primary')} onClick={kaydet} disabled={!degisti || mesgul} id="kurum-eposta-renk-kaydet">
              {mesgul ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Kaydet
            </button>
          </div>
        </>
      )}
    </div>
  );
};
