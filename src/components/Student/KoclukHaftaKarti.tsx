// ============================================================================
// Aşama 504: Öğrenci ana sayfası › "Haftam nasıl geçti?" — haftalık öz değerlendirme (koçluk).
// Yalnız öğrenci açık bir koçluk grubundaysa ve bölüm açıksa çizilir (kocluk_ozdeg_durum, sql/504).
// Haftada bir kayıt (Pazartesi başlar); aynı hafta içinde değiştirilebilir. Yalnız koçu ve grubu okuyanlar görür.
// Ders seçenekleri öğrencinin sınıfına yazılmış derslerdir. Hiçbir bilgi yapay zekâya gitmez.
// Aşama 506 ("Koçum"): koçun planladığı sonraki görüşme ve son görüşmede alınan karar (sql/506; görüşme notu gelmez).
//   Yalnız veri varsa çizilir; koçun notları Duyurular bölümünde görünür.
// Aşama 509: "Koçuna yaz": koçuna kısa mesaj (500 harf); son yazdığı ve koç okuduysa "Okundu". Koç okuyunca kişinin
//   canlı kanalındaki 'kocluk' sinyaliyle kart yenilenir.
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { koclukKocaYaz, koclukOzdegDurum, koclukOzdegKaydet } from '../../services/koclukService';
import { useTabloSurumu } from '../../lib/tabloSurumu';
import { basariBildir, hataBildir } from '../../lib/bildirim';
import { gunYazisi, haftaYazisi, kisaAd, puanAdi, puanTonu, sonrakiGorusmeYazisi, KOCA_YAZI_EN_COK, OZDEG_NOT_EN_COK, PUAN_YAZI, type KoclukOzdegDurum } from '../../lib/kocluk';

const PUANLAR = [1, 2, 3, 4, 5] as const;
const TON_CHIP = { success: 'ok', warning: 'warn', danger: 'bad', neutral: '' } as const;
const CANLI = ['kocluk'] as const; // Aşama 509: koç okuyunca "Okundu"

export const KoclukHaftaKarti: React.FC = () => {
  const [d, setD] = useState<KoclukOzdegDurum | null>(null);
  const [duzenle, setDuzenle] = useState(false);
  const [puan, setPuan] = useState<number | null>(null);
  const [ders, setDers] = useState('');
  const [not, setNot] = useState('');
  const [bekle, setBekle] = useState(false);
  const [yaz, setYaz] = useState<string | null>(null); // Aşama 509: null = kapalı
  const [yazBekle, setYazBekle] = useState(false);
  const surum = useTabloSurumu(CANLI, true);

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
  useEffect(() => {
    if (surum) yukle();
  }, [surum, yukle]);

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
  const gonder = async () => {
    const m = (yaz || '').trim();
    if (!m || yazBekle) return;
    setYazBekle(true);
    try {
      await koclukKocaYaz(m);
      basariBildir('Mesajın koçuna gitti');
      setD((x) => (x ? { ...x, yazdiklarim: [{ metin: m, at: new Date().toISOString(), okundu: false }, ...x.yazdiklarim].slice(0, 3) } : x));
      setYaz(null);
    } catch (err: any) {
      hataBildir('Gönderilemedi', err?.message);
    } finally {
      setYazBekle(false);
    }
  };
  const sonYazi = d.yazdiklarim[0] || null;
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

      {d.yazabilir &&
        (yaz === null ? (
          <div className="mb-3 flex items-center gap-2 text-xs min-w-0">
            <span className="min-w-0 flex-1 truncate text-muted" title={sonYazi?.metin}>
              {sonYazi ? (
                <>
                  Son yazdığın ({gunYazisi(sonYazi.at)}): <span className="text-fg-2">{sonYazi.metin}</span>
                </>
              ) : (
                'Koçuna sormak istediğin bir şey var mı?'
              )}
            </span>
            {sonYazi && <span className={'kl-chip ' + (sonYazi.okundu ? 'ok' : '')}>{sonYazi.okundu ? 'Okundu' : 'İletildi'}</span>}
            <button type="button" id="ogr-koca-yaz" className="ak-btn sm shrink-0" data-yazma onClick={() => setYaz('')}>
              Koçuna yaz
            </button>
          </div>
        ) : (
          <div className="mb-3 space-y-2">
            <label htmlFor="ogr-koca-metin" className="flex items-baseline justify-between text-xs font-semibold text-fg-2">
              <span>Koçuna mesaj</span>
              <span className="font-normal text-muted tabular-nums">
                {yaz.trim().length}/{KOCA_YAZI_EN_COK}
              </span>
            </label>
            <textarea
              id="ogr-koca-metin"
              className="ui-input w-full resize-none text-sm"
              rows={3}
              value={yaz}
              maxLength={KOCA_YAZI_EN_COK}
              disabled={yazBekle}
              autoFocus
              onChange={(e) => setYaz(e.target.value)}
              placeholder="Örn. Fen konularında zorlanıyorum, görüşebilir miyiz?"
            />
            <div className="flex items-center justify-end gap-2">
              <button type="button" className="ak-btn sm" disabled={yazBekle} onClick={() => setYaz(null)}>
                Vazgeç
              </button>
              <button type="button" id="ogr-koca-gonder" className="ak-btn sm dark" data-yazma disabled={yazBekle || !yaz.trim()} onClick={() => void gonder()}>
                {yazBekle ? 'Gidiyor' : 'Gönder'}
              </button>
            </div>
          </div>
        ))}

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
