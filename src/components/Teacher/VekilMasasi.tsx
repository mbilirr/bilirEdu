import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { UserCheck, X } from 'lucide-react';
import { Panel, cx } from '../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../ui/Durum';
import { dataService } from '../../services/dataService';
import { vekilBildir } from '../../lib/push';
import { VekilAday, VekilMasasiDers, gunEkle, tarihUzun, trBugun, vekilMasasi, vekilMasasiAta } from '../../services/dersService';

// ============================================================================
// Aşama 652: VEKİL MASASI (yalnız idare, Dersler › Okul geneli) — gün + gelemeyen öğretmen seçilir;
// o günkü dersleri ve her ders için o saatte boş öğretmenler listelenir (önce o sınıfa girenler, sonra
// aynı dersi verenler, sonra bu hafta az vekil girenler). Seçilen vekile telefon bildirimi gider.
// Grup saatinde vekil, yerine girdiği öğretmenin grubunun yoklamasını alır (SQL 652).
// ============================================================================

const adayYazi = (a: VekilAday) =>
  [a.ad, a.sinif ? 'bu sınıfa giriyor' : a.brans ? 'aynı dersi veriyor' : '', a.hafta ? `bu hafta ${a.hafta} vekil` : ''].filter(Boolean).join(' · ');

export const VekilMasasi: React.FC = () => {
  const bugun = trBugun();
  const kurumId = dataService.getMyKurum().kurumId || '';
  const ogretmenler = useMemo(
    () =>
      dataService
        .getAllTeachersInternal()
        .filter((t) => (t.kurumId || '') === kurumId && (t.status || 'approved') === 'approved')
        .sort((a, b) => a.name.localeCompare(b.name, 'tr')),
    [kurumId]
  );
  const [tarih, setTarih] = useState(bugun);
  const [ogretmen, setOgretmen] = useState('');
  const [veri, setVeri] = useState<{ tatil: boolean; dersler: VekilMasasiDers[] } | null>(null);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState<string | null>(null); // işlenen ders anahtarı

  const yukle = useCallback(async () => {
    if (!ogretmen || !tarih) {
      setVeri(null);
      return;
    }
    setYukHata(null);
    try {
      setVeri(await vekilMasasi(tarih, ogretmen));
    } catch (e: any) {
      setYukHata(e?.message || 'Dersler okunamadı.');
    }
  }, [tarih, ogretmen]);
  useEffect(() => {
    setVeri(null);
    setBilgi(null);
    setHata(null);
    void yukle();
  }, [yukle]);

  const yaz = async (d: VekilMasasiDers, teacherId: string | null) => {
    const k = `${d.classId}|${d.sira}`;
    if (mesgul) return;
    setMesgul(k);
    setHata(null);
    setBilgi(null);
    try {
      await vekilMasasiAta(d.classId, tarih, d.sira, teacherId, ogretmen);
      if (teacherId) vekilBildir(d.classId, tarih, d.sira);
      await yukle();
      const ad = d.adaylar.find((a) => a.id === teacherId)?.ad || '';
      setBilgi(teacherId ? `${d.classAd} ${d.sira}. ders: vekil ${ad}. Öğretmene bildirim gönderildi.` : `${d.classAd} ${d.sira}. ders: vekil kaldırıldı.`);
    } catch (e: any) {
      setHata(e?.message || 'Vekil kaydedilemedi.');
    } finally {
      setMesgul(null);
    }
  };

  const yazilan = veri ? veri.dersler.filter((d) => d.vekil).length : 0;

  return (
    <Panel
      title="Vekil masası"
      icon={UserCheck}
      id="vekil-masasi"
      description="Gelemeyen öğretmenin derslerine vekil yazın. Vekile telefon bildirimi gider."
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            Gün
            <input
              type="date"
              className="ui-field w-40"
              value={tarih}
              min={gunEkle(bugun, -7)}
              max={gunEkle(bugun, 30)}
              onChange={(e) => setTarih(e.target.value || bugun)}
              id="vekil-masasi-tarih"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            Gelemeyen öğretmen
            <select className="ui-field w-60 max-w-full" value={ogretmen} onChange={(e) => setOgretmen(e.target.value)} id="vekil-masasi-ogretmen">
              <option value="">Öğretmen seçin</option>
              {ogretmenler.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {veri && veri.dersler.length > 0 && (
            <p className="pb-2 text-xs text-muted" role="status">
              {tarihUzun(tarih)}: {veri.dersler.length} ders, {yazilan} vekil yazılı
            </p>
          )}
        </div>

        {!ogretmen ? null : yukHata ? (
          <YuklemeHatasi mesaj={yukHata} onTekrar={yukle} />
        ) : !veri ? (
          <Yukleniyor satir={3} />
        ) : veri.tatil ? (
          <p className="text-xs text-muted">Bu gün tatil.</p>
        ) : veri.dersler.length === 0 ? (
          <p className="text-xs text-muted">Bu öğretmenin bu gün dersi yok.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line" aria-label="Öğretmenin o günkü dersleri">
            {veri.dersler.map((d) => {
              const k = `${d.classId}|${d.sira}`;
              const secenekler = d.vekil && !d.adaylar.some((a) => a.id === d.vekil!.id) ? [{ id: d.vekil.id, ad: d.vekil.ad, sinif: false, brans: false, hafta: 0 }, ...d.adaylar] : d.adaylar;
              return (
                <li key={k} className={cx('flex flex-wrap items-center gap-3 px-3 py-2.5', d.vekil && 'bg-success-soft/40')}>
                  <span className="w-24 shrink-0 text-xs tabular-nums text-muted">
                    <b className="block text-sm text-fg-2">{d.sira}. ders</b>
                    {d.bas}–{d.bit}
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <b className="text-fg">{d.classAd}</b> <span className="text-fg-2">{d.ders}</span>
                    {d.ortak && <span className="block text-xs text-muted">Ortak ders: diğer öğretmen derse girer</span>}
                  </span>
                  <select
                    className="ui-field h-8 w-72 max-w-full text-xs"
                    value={d.vekil?.id || ''}
                    disabled={mesgul !== null}
                    onChange={(e) => e.target.value && void yaz(d, e.target.value)}
                    aria-label={`${d.classAd} ${d.sira}. ders vekili`}
                  >
                    <option value="">{secenekler.length ? 'Vekil seçin' : 'O saatte boş öğretmen yok'}</option>
                    {secenekler.map((a) => (
                      <option key={a.id} value={a.id}>
                        {adayYazi(a)}
                      </option>
                    ))}
                  </select>
                  {d.vekil && (
                    <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost h-8" onClick={() => void yaz(d, null)} disabled={mesgul !== null}>
                      <X className="w-3.5 h-3.5" /> Kaldır
                    </button>
                  )}
                  {mesgul === k && <span className="text-xs text-muted">Kaydediliyor…</span>}
                </li>
              );
            })}
          </ul>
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
      </div>
    </Panel>
  );
};
