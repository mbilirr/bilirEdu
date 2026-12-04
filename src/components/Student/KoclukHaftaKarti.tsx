// ============================================================================
// Aşama 504: Öğrenci ana sayfası › "Haftam nasıl geçti?" — haftalık öz değerlendirme (koçluk).
// Yalnız öğrenci açık bir koçluk grubundaysa ve bölüm açıksa çizilir (kocluk_ozdeg_durum, sql/504).
// Haftada bir kayıt (Pazartesi başlar); aynı hafta içinde değiştirilebilir. Yalnız koçu ve grubu okuyanlar görür.
// Ders seçenekleri öğrencinin sınıfına yazılmış derslerdir. Hiçbir bilgi yapay zekâya gitmez.
// Aşama 506 ("Koçum"): koçun planladığı sonraki görüşme ve son görüşmede alınan karar (sql/506; görüşme notu gelmez).
//   Yalnız veri varsa çizilir; koçun notları Duyurular bölümünde görünür.
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { koclukOzdegDurum, koclukOzdegKaydet } from '../../services/koclukService';
import { basariBildir, hataBildir } from '../../lib/bildirim';
import { gunYazisi, haftaYazisi, kisaAd, puanAdi, puanTonu, sonrakiGorusmeYazisi, OZDEG_NOT_EN_COK, PUAN_YAZI, type KoclukOzdegDurum } from '../../lib/kocluk';

const PUANLAR = [1, 2, 3, 4, 5] as const;
const TON_CHIP = { success: 'ok', warning: 'warn', danger: 'bad', neutral: '' } as const;

export const KoclukHaftaKarti: React.FC = () => {
  const [d, setD] = useState<KoclukOzdegDurum | null>(null);
  const [duzenle, setDuzenle] = useState(false);
  const [puan, setPuan] = useState<number | null>(null);
  const [ders, setDers] = useState('');
  const [not, setNot] = useState('');
  const [bekle, setBekle] = useState(false);

  const yukle = useCallback(() => {
    koclukOzdegDurum()
      .then(setD)
      .catch(() => setD(null)); // ana sayfa kartı sessiz: okunamazsa çizilmez
  }, []);
  useEffect(() => {
    yukle();
    const f = () => document.visibilityState === 'visible' && yukle();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [yukle]);

  if (!d?.acik) return null;
  const kayit = d.kayit;
  const formAcik = !kayit || duzenle;

  const ac = () => {
    setPuan(kayit?.puan ?? null);
    setDers(kayit?.ders ?? '');
    setNot(kayit?.not ?? '');
    setDuzenle(true);
  };
  const kaydet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!puan || bekle) return;
    setBekle(true);
    try {
      await koclukOzdegKaydet(puan, ders, not);
      basariBildir('Bu haftan koçuna iletildi');
      setD((x) => (x ? { ...x, kayit: { puan, ders: ders.trim() || null, not: not.trim() || null } } : x));
      setDuzenle(false);
    } catch (err: any) {
      hataBildir('Kaydedilemedi', err?.message);
    } finally {
      setBekle(false);
    }
  };
  const koc = d.koclar.length ? d.koclar.map(kisaAd).join(', ') : '';
  const sonraki = sonrakiGorusmeYazisi(d.gorusme?.sonraki);
  const karar = d.gorusme?.karar || null;

  return (
    <section className="kl-card" aria-label="Haftam nasıl geçti" id="ogr-ozdeg">
      <div className="kl-card-h">
        <div>
          <h3>Haftam Nasıl Geçti?</h3>
          <p>{[haftaYazisi(d.hafta), koc && `Koçun: ${koc}`].filter(Boolean).join(' · ')}</p>
        </div>
        {kayit && !duzenle && <span className={'kl-chip ' + TON_CHIP[puanTonu(kayit.puan)]}>{puanAdi(kayit.puan)}</span>}
      </div>

      {(sonraki || karar) && (
        <div className="mb-3 rounded-lg bg-surface-2 px-2.5 py-2 text-xs space-y-1" aria-label="Koçunla görüşme">
          {sonraki && (
            <p className="flex items-baseline justify-between gap-3">
              <span className="text-muted">Sonraki görüşme</span>
              <b className="font-semibold text-fg">{sonraki}</b>
            </p>
          )}
          {karar && (
            <p className="text-fg-2 break-words">
              <span className="text-muted">Son karar{d.gorusme?.karar_tarih ? ` (${gunYazisi(d.gorusme.karar_tarih)})` : ''}: </span>
              {karar}
            </p>
          )}
        </div>
      )}

      {formAcik ? (
        <form onSubmit={kaydet} className="space-y-3">
          <div>
            <p className="block text-xs font-semibold text-fg-2 mb-1" id="ogr-ozdeg-puan">
              Bu hafta derslerin nasıl gidiyor?
            </p>
            <div className="ui-seg w-full" role="group" aria-labelledby="ogr-ozdeg-puan">
              {PUANLAR.map((p) => (
                <button key={p} type="button" className="ui-seg-btn flex-1 px-1" aria-pressed={puan === p} disabled={bekle} onClick={() => setPuan(p)}>
                  {PUAN_YAZI[p]}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ogr-ozdeg-ders" className="block text-xs font-semibold text-fg-2 mb-1">
                En çok zorlandığın ders
              </label>
              <select id="ogr-ozdeg-ders" className="ui-field w-full" value={ders} disabled={bekle} onChange={(e) => setDers(e.target.value)}>
                <option value="">Yok</option>
                {d.dersler.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
                {ders && !d.dersler.includes(ders) && <option value={ders}>{ders}</option>}
              </select>
            </div>
            <div>
              <label htmlFor="ogr-ozdeg-not" className="block text-xs font-semibold text-fg-2 mb-1">
                Koçuna not <span className="font-normal text-muted">(isteğe bağlı)</span>
              </label>
              <textarea
                id="ogr-ozdeg-not"
                className="ui-input w-full resize-none text-sm"
                rows={2}
                value={not}
                maxLength={OZDEG_NOT_EN_COK}
                disabled={bekle}
                onChange={(e) => setNot(e.target.value)}
                placeholder="Örn. Fen konuları birikti."
              />
            </div>
          </div>
          <div className="kl-foot">
            <span>Yalnız koçun görür</span>
            <span className="flex items-center gap-2">
              {kayit && (
                <button type="button" className="ak-btn sm" disabled={bekle} onClick={() => setDuzenle(false)}>
                  Vazgeç
                </button>
              )}
              <button type="submit" className="ak-btn sm dark" data-yazma disabled={bekle || !puan}>
                {bekle ? 'Kaydediliyor' : 'Kaydet'}
              </button>
            </span>
          </div>
        </form>
      ) : (
        <>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-fg">
              {kayit!.puan}
              <span className="text-xs font-normal text-muted">/5</span>
            </span>
            {kayit!.ders && (
              <span className="min-w-0 truncate text-xs text-muted">
                · En zorlandığın: <b className="font-semibold text-fg-2">{kayit!.ders}</b>
              </span>
            )}
          </div>
          {kayit!.not && <p className="mt-2 text-xs text-fg-2 bg-surface-2 rounded-lg px-2.5 py-2 whitespace-pre-line break-words">{kayit!.not}</p>}
          <div className="kl-foot">
            <span>Bu hafta içinde değiştirebilirsin</span>
            <button type="button" className="ak-btn sm" data-yazma onClick={ac}>
              Değiştir
            </button>
          </div>
        </>
      )}
    </section>
  );
};
export default KoclukHaftaKarti;
