import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Segmented, cx } from '../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../ui/Durum';
import { basHarf } from '../../lib/dersKisa';
import { DERS_TURU_AD, GUN_KISA, HaftaHucre, HaftaVeri, dersCanliDinle, gunEkle, haftaOku, hucreSaati, tarihUzun } from '../../services/dersService';

// ============================================================================
// Aşama 645: SINIF ÖĞRETMENİ — kendi sınıfının haftalık programı (salt okunur).
// Yalnız sınıf öğretmeni olduğu sınıflar gelir (ders_programi_hafta → siniflarim); veritabanı başka
// sınıfı vermez. Hücre: ders + öğretmen baş harfleri; o gün vekil varsa "Vekil" ve vekilin adı.
// Hafta, üstteki "Ders programım" gezinmesini izler (bas). Telefonda tablo yatay kayar.
// ============================================================================

export const SinifimProgrami: React.FC<{
  kurumId: string | null;
  bas: string; // haftanın pazartesisi
  siniflar: { classId: string; classAd: string }[];
}> = ({ kurumId, bas, siniflar }) => {
  const [secili, setSecili] = useState(siniflar[0]?.classId || '');
  const [veri, setVeri] = useState<HaftaVeri | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    if (!siniflar.some((s) => s.classId === secili)) setSecili(siniflar[0]?.classId || '');
  }, [siniflar, secili]);

  const yukle = useCallback(async () => {
    if (!secili) return;
    try {
      setVeri(await haftaOku(bas, { classId: secili }));
      setHata(null);
    } catch (e: any) {
      setHata(e?.message || 'Sınıfın programı okunamadı.');
    }
  }, [bas, secili]);

  useEffect(() => {
    void yukle();
    return dersCanliDinle(kurumId, ['ders_programi', 'kurum_ders_ayar', 'kurum_ders_tatil', 'ders_vekil'], () => void yukle());
  }, [kurumId, yukle]);

  const ayar = veri?.ayar || null;
  const gunler = useMemo(() => [...(ayar?.gunler || [])].sort((a, b) => a - b), [ayar]);
  const tarihler = useMemo(() => gunler.map((g) => gunEkle(bas, g - 1)), [gunler, bas]);
  const tatil = useMemo(() => new Map((veri?.tatiller || []).map((t) => [t.tarih, t.aciklama])), [veri]);
  const hucre = useMemo(() => {
    const m = new Map<string, HaftaHucre[]>();
    for (const h of veri?.hucreler || []) {
      const k = `${h.tarih}|${h.sira}`;
      m.set(k, [...(m.get(k) || []), h]);
    }
    return m;
  }, [veri]);
  const siralar = Array.from({ length: ayar?.dersSayisi || 0 }, (_, i) => i + 1);
  const ad = siniflar.find((s) => s.classId === secili)?.classAd || '';

  if (!secili) return null;

  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card" id="sinifim-programi" aria-labelledby="sinifim-baslik">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-3">
        <h2 id="sinifim-baslik" className="text-sm font-bold text-fg">
          Sınıfımın programı{siniflar.length === 1 ? ` · ${ad}` : ''}
        </h2>
        {siniflar.length > 1 && (
          <Segmented
            size="sm"
            value={secili}
            onChange={setSecili}
            items={siniflar.map((s) => ({ value: s.classId, label: s.classAd, id: `sinifim-${s.classId}` }))}
          />
        )}
      </div>

      {hata && !veri ? (
        <div className="px-4 pb-4">
          <YuklemeHatasi mesaj={hata} onTekrar={yukle} />
        </div>
      ) : !veri ? (
        <div className="px-4 pb-4">
          <Yukleniyor metin="Sınıfın programı yükleniyor…" />
        </div>
      ) : !ayar?.kayitli ? (
        <p className="px-4 pb-4 text-xs text-muted">Ders saatleri henüz girilmedi.</p>
      ) : (
        <div className="overflow-x-auto px-4 pb-4">
          <table className="w-full min-w-[640px] table-fixed border-separate border-spacing-1 text-xs">
            <caption className="sr-only">{ad} sınıfının haftalık ders programı. Salt okunur.</caption>
            <thead>
              <tr>
                <th scope="col" className="w-16 text-left font-semibold text-muted">
                  Ders
                </th>
                {tarihler.map((t, i) => (
                  <th key={t} scope="col" className="text-left font-semibold text-fg">
                    {GUN_KISA[gunler[i] - 1]} <span className="font-normal text-muted tabular-nums">{tarihUzun(t)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {siralar.map((s) => (
                <tr key={s}>
                  <th scope="row" className="text-left align-top font-semibold text-fg-2 tabular-nums">
                    {s}. <span className="block font-normal text-muted">{ayar.saatler[s - 1]?.bas || ''}</span>
                  </th>
                  {tarihler.map((t) => {
                    if (tatil.has(t)) {
                      return (
                        <td key={t} className="rounded-lg bg-surface-2 px-2 py-1.5 align-top text-muted">
                          {s === 1 ? `Tatil${tatil.get(t) ? ` · ${tatil.get(t)}` : ''}` : ''}
                        </td>
                      );
                    }
                    const hs = hucre.get(`${t}|${s}`) || [];
                    return (
                      <td key={t} className={cx('rounded-lg px-2 py-1.5 align-top', hs.length ? 'border border-line' : 'bg-surface-2/60')}>
                        {hs.map((h) => (
                          <span key={h.ders} className="block min-w-0">
                            <span className="block truncate font-semibold text-fg" title={h.tur !== 'normal' ? `${h.ders} · ${DERS_TURU_AD[h.tur]}` : h.ders}>
                              {h.ders}
                              {/* Aşama 647 */}
                              {h.tur !== 'normal' && <span className="font-normal text-info-fg"> · {DERS_TURU_AD[h.tur]}</span>}
                            </span>
                            {/* Aşama 650: bu gün zil farklıysa dersin kendi saati */}
                            {h.zilBas && h.zilBas !== ayar.saatler[s - 1]?.bas && (
                              <span className="block tabular-nums text-info-fg">{hucreSaati(h, ayar).bas}</span>
                            )}
                            {h.vekilAd ? (
                              <span className="block truncate text-warning-fg" title={`Vekil: ${h.vekilAd}`}>
                                Vekil: {h.vekilAd}
                              </span>
                            ) : (
                              <span className="block truncate text-muted" title={h.teacherAdlari.join(', ')}>
                                {h.teacherAdlari.map(basHarf).join(' ')}
                              </span>
                            )}
                          </span>
                        ))}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
