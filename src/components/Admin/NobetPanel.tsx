import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { Panel, cx } from '../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../ui/Durum';
import { dataService } from '../../services/dataService';
import { GUN_ADLARI, NobetYeri, dersAyarOku, nobetCizelgesi, nobetKaydet } from '../../services/dersService';

// ============================================================================
// Aşama 651: NÖBET ÇİZELGESİ (haftalık sabit) — satırlar nöbet yerleri, sütunlar ders günleri.
// Her hücrede o gün o yerde nöbetçi öğretmenler. Bir öğretmen bir günde tek yerde nöbetçi olur.
// Öğretmen kendi nöbetini ana sayfasında ve Derslerim'de görür.
// ============================================================================

const BTN = 'ui-btn ui-btn-sm h-8';
const EN_COK_YER = 30;
const EN_COK_KISI = 6;

export const NobetPanel: React.FC<{ kurumId: string }> = ({ kurumId }) => {
  const [kayitli, setKayitli] = useState<NobetYeri[] | null | undefined>(undefined); // undefined = yükleniyor, null = SQL 651 yok
  const [taslak, setTaslak] = useState<NobetYeri[]>([]);
  const [gunler, setGunler] = useState<number[]>([1, 2, 3, 4, 5]);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  const ogretmenler = useMemo(
    () =>
      dataService
        .getAllTeachersInternal()
        .filter((t) => (t.kurumId || '') === kurumId && (t.status || 'approved') === 'approved')
        .sort((a, b) => a.name.localeCompare(b.name, 'tr')),
    [kurumId]
  );
  const ad = useMemo(() => new Map(ogretmenler.map((t) => [t.id, t.name])), [ogretmenler]);

  const yukle = useCallback(async () => {
    setYukHata(null);
    try {
      const [a, c] = await Promise.all([dersAyarOku().catch(() => null), nobetCizelgesi(kurumId)]);
      if (a?.gunler.length) setGunler(a.gunler);
      setKayitli(c);
      setTaslak(c || []);
    } catch (e: any) {
      setYukHata(e?.message || 'Nöbet çizelgesi okunamadı.');
    }
  }, [kurumId]);
  useEffect(() => {
    void yukle();
  }, [yukle]);

  if (yukHata) {
    return (
      <Panel title="Nöbet çizelgesi" icon={ShieldCheck} id="nobet-cizelgesi">
        <YuklemeHatasi mesaj={yukHata} onTekrar={yukle} />
      </Panel>
    );
  }
  if (kayitli === undefined) {
    return (
      <Panel title="Nöbet çizelgesi" icon={ShieldCheck} id="nobet-cizelgesi">
        <Yukleniyor satir={3} />
      </Panel>
    );
  }

  const degisti = JSON.stringify(taslak) !== JSON.stringify(kayitli || []);
  const adlar = taslak.map((y) => y.ad.trim().toLocaleLowerCase('tr'));
  const kontrol = taslak.some((y) => !y.ad.trim())
    ? 'Her nöbet yerine bir ad verin.'
    : adlar.some((a, i) => adlar.indexOf(a) !== i)
      ? 'Aynı adda iki nöbet yeri olamaz.'
      : null;
  // o gün nöbeti olan öğretmenler (bir öğretmen bir günde tek yerde)
  const gunDolu = (gun: number) => new Set(taslak.flatMap((y) => y.gorevler.filter((g) => g.gun === gun).map((g) => g.teacherId)));
  const nobetsiz = ogretmenler.filter((t) => !taslak.some((y) => y.gorevler.some((g) => g.teacherId === t.id))).length;

  const degis = (i: number, y: NobetYeri) => {
    setBilgi(null);
    setTaslak((cur) => cur.map((x, k) => (k === i ? y : x)));
  };
  const ekle = (i: number, gun: number, teacherId: string) =>
    teacherId && degis(i, { ...taslak[i], gorevler: [...taslak[i].gorevler, { gun, teacherId }].sort((a, b) => a.gun - b.gun) });
  const cikar = (i: number, gun: number, teacherId: string) =>
    degis(i, { ...taslak[i], gorevler: taslak[i].gorevler.filter((g) => !(g.gun === gun && g.teacherId === teacherId)) });

  const kaydet = async () => {
    if (mesgul || kontrol) return;
    setMesgul(true);
    setHata(null);
    setBilgi(null);
    try {
      await nobetKaydet(taslak);
      await yukle();
      setBilgi(taslak.length ? `Nöbet çizelgesi kaydedildi (${taslak.length} yer).` : 'Nöbet çizelgesi boşaltıldı.');
    } catch (e: any) {
      setHata(e?.message || 'Kaydedilemedi.');
    } finally {
      setMesgul(false);
    }
  };

  return (
    <Panel
      title="Nöbet çizelgesi"
      icon={ShieldCheck}
      id="nobet-cizelgesi"
      description="Her hafta aynı. Öğretmen kendi nöbetini ana sayfasında ve Derslerim'de görür."
    >
      {kayitli === null ? (
        <p className="text-xs font-semibold text-warning-fg">Nöbet çizelgesi veritabanında henüz kurulu değil (651).</p>
      ) : (
        <div className="space-y-3">
          {taslak.length === 0 ? (
            <p className="text-xs text-subtle">Henüz nöbet yeri yok. "Nöbet yeri ekle" ile başlayın (ör. Bahçe, 1. kat, Kantin).</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] table-fixed border-separate border-spacing-1 text-xs">
                <caption className="sr-only">Haftalık nöbet çizelgesi: satırlar nöbet yerleri, sütunlar günler</caption>
                <colgroup>
                  <col className="w-44" />
                  {gunler.map((g) => (
                    <col key={g} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="text-left font-semibold text-fg-2">
                      Nöbet yeri
                    </th>
                    {gunler.map((g) => (
                      <th key={g} scope="col" className="text-left font-semibold text-fg-2">
                        {GUN_ADLARI[g - 1]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {taslak.map((y, i) => (
                    <tr key={i}>
                      <th scope="row" className="align-top text-left font-normal">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            maxLength={40}
                            className="ui-field h-8 min-w-0 flex-1 text-xs"
                            placeholder="ör. Bahçe"
                            aria-label={`${i + 1}. nöbet yerinin adı`}
                            value={y.ad}
                            onChange={(e) => degis(i, { ...y, ad: e.target.value })}
                          />
                          <button
                            type="button"
                            className="ui-btn-mini ui-btn-mini-danger"
                            onClick={() => setTaslak((cur) => cur.filter((_, k) => k !== i))}
                            aria-label={`${y.ad || 'Nöbet yeri'} sil`}
                            title="Sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </th>
                      {gunler.map((g) => {
                        const burada = y.gorevler.filter((x) => x.gun === g);
                        const dolu = gunDolu(g);
                        const bos = ogretmenler.filter((t) => !dolu.has(t.id));
                        return (
                          <td key={g} className="align-top rounded-lg border border-line bg-surface p-1.5">
                            <ul className="space-y-1">
                              {burada.map((x) => (
                                <li key={x.teacherId} className="flex items-center gap-1 rounded-lg bg-brand-soft px-1.5 py-0.5 text-brand-fg">
                                  <span className="min-w-0 flex-1 truncate font-semibold" title={ad.get(x.teacherId) || x.teacherId}>
                                    {ad.get(x.teacherId) || x.teacherId}
                                  </span>
                                  <button
                                    type="button"
                                    className="ui-chip-x"
                                    onClick={() => cikar(i, g, x.teacherId)}
                                    aria-label={`${ad.get(x.teacherId) || 'Öğretmen'} ${GUN_ADLARI[g - 1]} nöbetinden çıkar`}
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </li>
                              ))}
                            </ul>
                            {burada.length < EN_COK_KISI && bos.length > 0 && (
                              <select
                                className="ui-field mt-1 h-8 w-full text-xs"
                                value=""
                                aria-label={`${y.ad || 'Nöbet yeri'} ${GUN_ADLARI[g - 1]}: öğretmen ekle`}
                                onChange={(e) => ekle(i, g, e.target.value)}
                              >
                                <option value="">+ Öğretmen</option>
                                {bos.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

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
            <button
              type="button"
              className={cx(BTN, 'ui-btn-secondary')}
              onClick={() => setTaslak((cur) => [...cur, { ad: '', gorevler: [] }])}
              disabled={taslak.length >= EN_COK_YER}
              id="nobet-yer-ekle"
            >
              <Plus className="w-3.5 h-3.5" /> Nöbet yeri ekle
            </button>
            {taslak.length > 0 && <span className="text-xs text-muted">Nöbeti olmayan öğretmen: {nobetsiz}</span>}
            <span className="ml-auto" />
            <button type="button" className={cx(BTN, 'ui-btn-secondary')} onClick={() => setTaslak(kayitli || [])} disabled={!degisti || mesgul}>
              Vazgeç
            </button>
            <button type="button" className={cx(BTN, 'ui-btn-primary')} onClick={() => void kaydet()} disabled={!degisti || !!kontrol || mesgul} id="nobet-kaydet">
              {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
};
