import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BellPlus, Minus, Plus, Trash2 } from 'lucide-react';
import type { ClassGroup } from '../../types';
import { Panel, cx } from '../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../ui/Durum';
import { dataService } from '../../services/dataService';
import { classLevelOf } from '../../services/kayitKurallari';
import { DersAyar, DersSaati, EkZil, GUN_KISA, dersAyarOku, ekZilKaydet, ekZiller } from '../../services/dersService';

// ============================================================================
// Aşama 650: EK ZİLLER (isteğe bağlı) — bir gün (ör. Cuma) ya da kademe (ör. lise) için farklı ders saatleri.
// Girilmezse her şey kurumun tek zil listesiyle (Ders saatleri) çalışır. Yoklama, bekleyen yoklama, gecikme,
// hatırlatma, veli bildirimi ve haftalık programlar sınıfın o günkü zilini okur (SQL 650).
// ============================================================================

const BTN = 'ui-btn ui-btn-sm h-8';
const EN_COK = 10;
// Aşama 651: Ders saatleri bölümündeki −/+ ile aynı (odak halkası dahil)
const STEP_BTN =
  'grid h-8 w-8 place-items-center bg-surface-2 text-fg-2 transition-colors duration-150 hover:bg-surface-3 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand';
const SAAT = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/** Saatler dolu ve sıralı mı (SQL ders_saatler_gecerli ile aynı kural) */
function saatlerHatasi(s: DersSaati[]): string | null {
  let onceki = '00:00';
  for (let i = 0; i < s.length; i++) {
    const { bas, bit } = s[i];
    if (!SAAT.test(bas) || !SAAT.test(bit)) return `${i + 1}. dersin saati eksik.`;
    if (bas >= bit) return `${i + 1}. ders bitmeden başlamalı.`;
    if (bas < onceki) return `${i + 1}. ders bir öncekinden sonra başlamalı.`;
    onceki = bit;
  }
  return null;
}

function hataYazisi(liste: EkZil[]): string | null {
  const gorulen = new Set<string>();
  for (const z of liste) {
    const ad = z.ad.trim() || 'Adsız zil';
    if (!z.ad.trim()) return 'Her ek zile bir ad verin.';
    if (!z.gunler.length && !z.seviyeler.length) return `"${ad}": en az bir gün ya da kademe seçin.`;
    const k = `${[...z.gunler].sort().join(',')}|${[...z.seviyeler].sort((a, b) => a - b).join(',')}`;
    if (gorulen.has(k)) return `"${ad}": aynı gün ve kademe için iki ek zil olamaz.`;
    gorulen.add(k);
    const h = saatlerHatasi(z.saatler);
    if (h) return `"${ad}": ${h}`;
  }
  return null;
}

const kapsam = (z: EkZil) => {
  const g = z.gunler.length ? [...z.gunler].sort().map((n) => GUN_KISA[n - 1]).join(', ') : 'Her gün';
  const s = z.seviyeler.length ? [...z.seviyeler].sort((a, b) => a - b).map((n) => `${n}.`).join(', ') + ' sınıflar' : 'bütün sınıflar';
  return `${g} · ${s}`;
};

export const EkZilPanel: React.FC<{ kurumId: string; classes: ClassGroup[] }> = ({ kurumId, classes }) => {
  const [ayar, setAyar] = useState<DersAyar | null>(null);
  const [kayitli, setKayitli] = useState<EkZil[] | null | undefined>(undefined); // undefined = yükleniyor, null = SQL 650 yok
  const [taslak, setTaslak] = useState<EkZil[]>([]);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  // Kurumdaki sınıf düzeyleri (kademe seçimi için)
  const seviyeler = useMemo(() => {
    const granted = new Set(dataService.getMyKurum().grantedClassIds || []);
    const s = new Set<number>();
    for (const c of classes) if ((c.kurumId || '') === kurumId || granted.has(c.id)) s.add(classLevelOf(c));
    return [...s].filter((n) => n > 0).sort((a, b) => a - b);
  }, [classes, kurumId]);

  const yukle = useCallback(async () => {
    setYukHata(null);
    try {
      const [a, z] = await Promise.all([dersAyarOku(), ekZiller(kurumId)]);
      setAyar(a);
      setKayitli(z);
      setTaslak(z || []);
    } catch (e: any) {
      setYukHata(e?.message || 'Ek ziller okunamadı.');
    }
  }, [kurumId]);
  useEffect(() => {
    void yukle();
  }, [yukle]);

  if (yukHata) {
    return (
      <Panel title="Ek ziller" icon={BellPlus} id="ek-ziller">
        <YuklemeHatasi mesaj={yukHata} onTekrar={yukle} />
      </Panel>
    );
  }
  if (kayitli === undefined) {
    return (
      <Panel title="Ek ziller" icon={BellPlus} id="ek-ziller">
        <Yukleniyor satir={2} />
      </Panel>
    );
  }

  const dersSayisi = ayar?.dersSayisi || 0;
  const gunler = ayar?.gunler.length ? ayar.gunler : [1, 2, 3, 4, 5];
  const degisti = JSON.stringify(taslak) !== JSON.stringify(kayitli || []);
  const kontrol = hataYazisi(taslak);

  const degis = (i: number, p: Partial<EkZil>) => {
    setBilgi(null);
    setTaslak((cur) => cur.map((z, k) => (k === i ? { ...z, ...p } : z)));
  };
  const ac = (dizi: number[], n: number) => (dizi.includes(n) ? dizi.filter((x) => x !== n) : [...dizi, n].sort((a, b) => a - b));
  const ekle = () => {
    setBilgi(null);
    setTaslak((cur) => [...cur, { ad: '', gunler: [], seviyeler: [], saatler: (ayar?.saatler || []).slice(0, dersSayisi).map((s) => ({ ...s })) }]);
  };
  const saatDegis = (i: number, j: number, k: keyof DersSaati, v: string) =>
    degis(i, { saatler: taslak[i].saatler.map((s, m) => (m === j ? { ...s, [k]: v } : s)) });
  const sayiDegis = (i: number, n: number) => {
    const s = taslak[i].saatler.slice(0, n);
    while (s.length < n) s.push({ ...(ayar?.saatler[s.length] || { bas: '', bit: '' }) });
    degis(i, { saatler: s });
  };

  const kaydet = async () => {
    if (mesgul || kontrol) return;
    setMesgul(true);
    setHata(null);
    setBilgi(null);
    try {
      await ekZilKaydet(taslak);
      await yukle();
      setBilgi(taslak.length ? `${taslak.length} ek zil kaydedildi.` : 'Ek zil yok: bütün günler ve sınıflar Ders saatleriyle çalışır.');
    } catch (e: any) {
      setHata(e?.message || 'Kaydedilemedi.');
    } finally {
      setMesgul(false);
    }
  };

  return (
    <Panel
      title="Ek ziller"
      icon={BellPlus}
      id="ek-ziller"
      description="İsteğe bağlı. Girilmezse bütün günler ve sınıflar yukarıdaki Ders saatleriyle çalışır."
    >
      {kayitli === null ? (
        <p className="text-xs font-semibold text-warning-fg">Ek ziller veritabanında henüz kurulu değil (650).</p>
      ) : !ayar?.kayitli ? (
        <p className="text-xs text-muted">Önce Ders saatlerini kaydedin.</p>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted">
            Bir gün (ör. Cuma) ya da kademe (ör. lise) farklı saatte başlıyorsa ekleyin. Bir sınıfa iki ek zil uyarsa önce gün ve kademesi seçili olan, sonra
            yalnız kademe, sonra yalnız gün seçili olan geçer.
          </p>

          {taslak.length === 0 && <p className="text-xs text-subtle">Ek zil yok.</p>}

          {taslak.map((z, i) => (
            <fieldset key={i} className="rounded-xl border border-line bg-surface-2 p-3 space-y-3" aria-label={`Ek zil ${i + 1}`}>
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
                  Ad
                  <input
                    type="text"
                    maxLength={40}
                    className="ui-field w-48 bg-surface"
                    placeholder="ör. Cuma zili"
                    value={z.ad}
                    onChange={(e) => degis(i, { ad: e.target.value })}
                  />
                </label>
                <span className="pb-2 text-xs text-muted">{kapsam(z)}</span>
                <button
                  type="button"
                  className={cx(BTN, 'ui-btn-ghost ml-auto')}
                  onClick={() => setTaslak((cur) => cur.filter((_, k) => k !== i))}
                  aria-label={`${z.ad || 'Ek zil'} sil`}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Sil
                </button>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-3">
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-fg-2">Günler (boş = her gün)</span>
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Günler">
                    {gunler.map((g) => (
                      <button
                        key={g}
                        type="button"
                        aria-pressed={z.gunler.includes(g)}
                        onClick={() => degis(i, { gunler: ac(z.gunler, g) })}
                        className={cx('ui-btn ui-btn-sm h-8 w-11 justify-center', z.gunler.includes(g) ? 'ui-btn-primary' : 'ui-btn-secondary')}
                      >
                        {GUN_KISA[g - 1]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-fg-2">Kademe (boş = bütün sınıflar)</span>
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Kademe">
                    {seviyeler.length === 0 && <span className="text-xs text-subtle">Sınıf yok</span>}
                    {seviyeler.map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={z.seviyeler.includes(s)}
                        onClick={() => degis(i, { seviyeler: ac(z.seviyeler, s) })}
                        className={cx('ui-btn ui-btn-sm h-8 min-w-11 justify-center', z.seviyeler.includes(s) ? 'ui-btn-primary' : 'ui-btn-secondary')}
                      >
                        {s}.
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-fg-2" id={`ek-zil-sayi-${i}`}>
                    Ders sayısı
                  </span>
                  <div className="inline-flex h-8 items-stretch overflow-hidden rounded-lg border border-line-strong" role="group" aria-labelledby={`ek-zil-sayi-${i}`}>
                    <button
                      type="button"
                      className={STEP_BTN}
                      onClick={() => sayiDegis(i, z.saatler.length - 1)}
                      disabled={z.saatler.length <= 1}
                      aria-label="Bir ders azalt"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <output className="grid w-10 place-items-center bg-surface text-sm font-bold tabular-nums text-fg" aria-live="polite">
                      {z.saatler.length}
                    </output>
                    <button
                      type="button"
                      className={STEP_BTN}
                      onClick={() => sayiDegis(i, z.saatler.length + 1)}
                      disabled={z.saatler.length >= dersSayisi}
                      aria-label="Bir ders ekle"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <ol className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3" aria-label={`${z.ad || 'Ek zil'} saatleri`}>
                {z.saatler.map((s, j) => (
                  <li key={j} className="flex items-center gap-1.5 text-xs">
                    <span className="w-5 text-right font-bold tabular-nums text-muted">{j + 1}</span>
                    <input type="time" aria-label={`${j + 1}. ders başlangıç`} className="ui-field w-28 bg-surface" value={s.bas} onChange={(e) => saatDegis(i, j, 'bas', e.target.value)} />
                    <span className="text-subtle" aria-hidden="true">
                      –
                    </span>
                    <input type="time" aria-label={`${j + 1}. ders bitiş`} className="ui-field w-28 bg-surface" value={s.bit} onChange={(e) => saatDegis(i, j, 'bit', e.target.value)} />
                  </li>
                ))}
              </ol>
            </fieldset>
          ))}

          {degisti && kontrol && (
            <p role="alert" className="text-xs font-semibold text-danger-fg">
              {kontrol}
            </p>
          )}
          {hata && (
            <p role="alert" className="text-xs font-semibold text-danger-fg">
              {hata}
            </p>
          )}
          {bilgi && (
            <p role="status" className="text-xs font-semibold text-success-fg">
              {bilgi}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={cx(BTN, 'ui-btn-secondary')} onClick={ekle} disabled={taslak.length >= EN_COK} id="ek-zil-ekle">
              <Plus className="w-3.5 h-3.5" /> Ek zil ekle
            </button>
            <span className="ml-auto" />
            <button type="button" className={cx(BTN, 'ui-btn-secondary')} onClick={() => setTaslak(kayitli || [])} disabled={!degisti || mesgul}>
              Vazgeç
            </button>
            <button type="button" className={cx(BTN, 'ui-btn-primary')} onClick={() => void kaydet()} disabled={!degisti || !!kontrol || mesgul} id="ek-zil-kaydet">
              {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
};
