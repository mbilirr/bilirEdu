import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Shuffle, UsersRound } from 'lucide-react';
import type { ClassGroup } from '../../types';
import { Panel, Segmented, cx } from '../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../ui/Durum';
import { dataService } from '../../services/dataService';
import { DersGrup, DersGrupUye, SinifDersOgretmen, dersCanliDinle, dersGrupKaydet, dersGruplari, sinifDersOgretmenleri } from '../../services/dersService';

// ============================================================================
// Aşama 648: DERS GRUPLARI — sınıfın bir dersi 1–4 gruba bölünür (1 = sınıf bütün). Grup listesi SABİTTİR
// (Mustafa, 9 Ara): her öğrenci o derste bir gruptadır; dersler farklı bölünebilir (Mat 4, Fen 2 grup).
// Her grubun adı ve (isteğe bağlı) öğretmeni olur. Kayıt tek işlemde (ders_grup_kaydet); yalnız ders programı yöneticisi.
// Programdaki "Grup dersi" saatleri (647) ve grup yoklaması (649) bu listeyi kullanır.
// ============================================================================

const BTN = 'ui-btn ui-btn-sm h-8';
type Taslak = { sayi: number; gruplar: { ad: string; teacherId: string }[]; uye: Map<string, number> };

export const DersGruplariPanel: React.FC<{ kurumId: string; classes: ClassGroup[] }> = ({ kurumId, classes }) => {
  const siniflar = useMemo(() => {
    const granted = new Set(dataService.getMyKurum().grantedClassIds || []);
    return classes
      .filter((c) => (c.kurumId || '') === kurumId || granted.has(c.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
  }, [classes, kurumId]);
  const ogretmenAd = useMemo(
    () => new Map(dataService.getAllTeachersInternal().filter((t) => (t.kurumId || '') === kurumId).map((t) => [t.id, t.name])),
    [kurumId]
  );

  const [atamalar, setAtamalar] = useState<SinifDersOgretmen[] | null>(null);
  const [veri, setVeri] = useState<{ gruplar: DersGrup[]; uyeler: DersGrupUye[] } | null | undefined>(undefined);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  const yukle = useCallback(async () => {
    try {
      const [a, g] = await Promise.all([sinifDersOgretmenleri(kurumId), dersGruplari(kurumId)]);
      setAtamalar(a);
      setVeri(g);
      setHata(null);
    } catch (e: any) {
      setHata(e?.message || 'Gruplar okunamadı.');
    }
  }, [kurumId]);
  useEffect(() => {
    void yukle();
    return dersCanliDinle(kurumId, ['sinif_ders_ogretmen'], () => void yukle());
  }, [kurumId, yukle]);

  const [classId, setClassId] = useState('');
  const [ders, setDers] = useState('');
  useEffect(() => {
    if (siniflar.length && !siniflar.some((c) => c.id === classId)) setClassId(siniflar[0].id);
  }, [siniflar, classId]);

  // Sınıfın dersleri ve dersin öğretmenleri
  const dersler = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const a of atamalar || []) {
      if (a.classId !== classId) continue;
      if (!m.has(a.ders)) m.set(a.ders, []);
      m.get(a.ders)!.push(a.teacherId);
    }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0], 'tr'));
  }, [atamalar, classId]);
  useEffect(() => {
    if (!dersler.some(([d]) => d === ders)) setDers(dersler[0]?.[0] || '');
  }, [dersler, ders]);
  const dersOgretmenleri = dersler.find(([d]) => d === ders)?.[1] || [];

  const ogrenciler = useMemo(
    () =>
      dataService
        .getAllStudents()
        .filter((s) => s.classId === classId && (s.status || 'active') === 'active')
        .sort((a, b) => (Number(a.studentNumber) || 0) - (Number(b.studentNumber) || 0) || a.name.localeCompare(b.name, 'tr')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [classId, atamalar]
  );

  // Kayıtlı hâl → düzenleme taslağı
  const kayitli = useMemo((): Taslak => {
    const gs = (veri?.gruplar || []).filter((g) => g.classId === classId && g.ders === ders).sort((a, b) => a.no - b.no);
    const uye = new Map((veri?.uyeler || []).filter((u) => u.classId === classId && u.ders === ders).map((u) => [u.studentId, u.grupNo]));
    return { sayi: Math.max(1, gs.length), gruplar: gs.map((g) => ({ ad: g.ad, teacherId: g.teacherId })), uye };
  }, [veri, classId, ders]);
  const [t, setT] = useState<Taslak>(kayitli);
  useEffect(() => {
    setT(kayitli);
    setBilgi(null);
  }, [kayitli]);

  const sayiDegis = (n: number) =>
    setT((cur) => {
      const gruplar = Array.from({ length: n }, (_, i) => cur.gruplar[i] || { ad: `Grup ${i + 1}`, teacherId: dersOgretmenleri[i] || '' });
      const uye = new Map(Array.from(cur.uye).filter(([, g]) => g <= n));
      return { sayi: n, gruplar, uye };
    });
  const grupDegis = (i: number, alan: 'ad' | 'teacherId', v: string) =>
    setT((cur) => ({ ...cur, gruplar: cur.gruplar.map((g, k) => (k === i ? { ...g, [alan]: v } : g)) }));
  const uyeDegis = (sid: string, g: number) => setT((cur) => ({ ...cur, uye: new Map(cur.uye).set(sid, g) }));
  // Sırayla dağıt: okul numarasına göre sırayla 1, 2, …, n (gruplar eşit büyüklükte olur)
  const dagit = () => setT((cur) => ({ ...cur, uye: new Map(ogrenciler.map((s, i) => [s.id, (i % cur.sayi) + 1])) }));

  const grupsuz = t.sayi > 1 ? ogrenciler.filter((s) => !t.uye.get(s.id)).length : 0;
  const imza = (x: Taslak) =>
    JSON.stringify([x.sayi, x.sayi > 1 ? x.gruplar.slice(0, x.sayi) : [], x.sayi > 1 ? ogrenciler.map((s) => x.uye.get(s.id) || 0) : []]);
  const degisti = imza(t) !== imza(kayitli);

  const kaydet = async () => {
    if (!classId || !ders || mesgul) return;
    setMesgul(true);
    setHata(null);
    setBilgi(null);
    try {
      await dersGrupKaydet(
        classId,
        ders,
        t.sayi < 2
          ? []
          : t.gruplar.slice(0, t.sayi).map((g, i) => ({
              no: i + 1,
              ad: g.ad.trim() || `Grup ${i + 1}`,
              teacherId: g.teacherId,
              ogrenciler: ogrenciler.filter((s) => t.uye.get(s.id) === i + 1).map((s) => s.id),
            }))
      );
      await yukle();
      setBilgi(t.sayi < 2 ? `${ders}: sınıf bütün (grup yok).` : `${ders}: ${t.sayi} grup kaydedildi.${grupsuz ? ` ${grupsuz} öğrencinin grubu yok.` : ''}`);
    } catch (e: any) {
      setHata(e?.message || 'Kaydedilemedi.');
    } finally {
      setMesgul(false);
    }
  };

  const sinifAd = siniflar.find((c) => c.id === classId)?.name || '';

  return (
    <Panel
      title="Ders grupları"
      icon={UsersRound}
      id="ders-gruplari"
      description="Bir dersi 2, 3 ya da 4 gruba bölün; her öğrenci o derste tek gruptadır. Programdaki Grup dersi saatleri bu listeyi kullanır."
    >
      {veri === undefined && !hata ? (
        <Yukleniyor satir={4} />
      ) : veri === null ? (
        <p className="text-xs font-semibold text-warning-fg">Ders grupları veritabanında henüz kurulu değil (648 numaralı SQL).</p>
      ) : hata && !atamalar ? (
        <YuklemeHatasi mesaj={hata} onTekrar={yukle} />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="block text-xs font-semibold text-fg-2">Sınıf</span>
              <select className="ui-field w-36" value={classId} onChange={(e) => setClassId(e.target.value)} id="grup-sinif">
                {siniflar.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-xs font-semibold text-fg-2">Ders</span>
              <select className="ui-field w-48" value={ders} onChange={(e) => setDers(e.target.value)} id="grup-ders" disabled={!dersler.length}>
                {dersler.map(([d]) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <div className="space-y-1">
              <span className="block text-xs font-semibold text-fg-2" id="grup-sayi-etiket">
                Grup sayısı
              </span>
              <Segmented
                size="sm"
                value={String(t.sayi)}
                onChange={(v) => sayiDegis(Number(v))}
                items={[
                  { value: '1', label: 'Sınıf bütün', id: 'grup-sayi-1' },
                  { value: '2', label: '2', id: 'grup-sayi-2' },
                  { value: '3', label: '3', id: 'grup-sayi-3' },
                  { value: '4', label: '4', id: 'grup-sayi-4' },
                ]}
              />
            </div>
          </div>

          {!dersler.length ? (
            <p className="text-xs text-muted">{sinifAd || 'Bu sınıf'} için ders yazılmamış. Önce yukarıdan derse öğretmen ekleyin.</p>
          ) : t.sayi < 2 ? (
            <p className="text-xs text-muted">
              {ders} dersinde {sinifAd} bölünmez; bütün sınıf birlikte işler.
            </p>
          ) : (
            <>
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                {t.gruplar.slice(0, t.sayi).map((g, i) => {
                  const say = ogrenciler.filter((s) => t.uye.get(s.id) === i + 1).length;
                  return (
                    <div key={i} className="rounded-xl border border-line bg-surface-2 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-fg">{i + 1}. grup</span>
                        <span className="text-xs tabular-nums text-muted">{say} öğrenci</span>
                      </div>
                      <label className="block">
                        <span className="sr-only">{i + 1}. grubun adı</span>
                        <input className="ui-field" maxLength={40} value={g.ad} onChange={(e) => grupDegis(i, 'ad', e.target.value)} id={`grup-ad-${i + 1}`} />
                      </label>
                      <label className="block">
                        <span className="sr-only">{i + 1}. grubun öğretmeni</span>
                        <select className="ui-field" value={g.teacherId} onChange={(e) => grupDegis(i, 'teacherId', e.target.value)} id={`grup-ogretmen-${i + 1}`}>
                          <option value="">Öğretmen seçilmedi</option>
                          {dersOgretmenleri.map((tid) => (
                            <option key={tid} value={tid}>
                              {ogretmenAd.get(tid) || 'Bilinmeyen öğretmen'}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className={cx('text-xs font-semibold', grupsuz ? 'text-warning-fg' : 'text-muted')} aria-live="polite">
                  {grupsuz ? `${grupsuz} öğrencinin grubu seçilmedi.` : `${ogrenciler.length} öğrencinin hepsi bir grupta.`}
                </p>
                <button type="button" className={cx(BTN, 'ui-btn-secondary')} onClick={dagit} disabled={!ogrenciler.length} id="grup-dagit">
                  <Shuffle className="w-3.5 h-3.5" /> Sırayla dağıt
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-xs">
                  <caption className="sr-only">
                    {sinifAd} {ders} grupları: her öğrencinin grubu
                  </caption>
                  <thead>
                    <tr className="bg-surface-2 text-fg-2">
                      <th scope="col" className="w-14 px-3 py-2 text-left font-semibold">
                        No
                      </th>
                      <th scope="col" className="px-3 py-2 text-left font-semibold">
                        Öğrenci
                      </th>
                      <th scope="col" className="px-3 py-2 text-left font-semibold">
                        Grup
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ogrenciler.map((s) => {
                      const secili = t.uye.get(s.id) || 0;
                      return (
                        <tr key={s.id} className="border-t border-line">
                          <td className="px-3 py-1.5 tabular-nums text-muted">{s.studentNumber}</td>
                          <th scope="row" className="px-3 py-1.5 text-left font-medium text-fg">
                            {s.name}
                          </th>
                          <td className="px-3 py-1.5">
                            <div role="radiogroup" aria-label={`${s.name} grubu`} className="flex gap-1">
                              {Array.from({ length: t.sayi }, (_, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  role="radio"
                                  aria-checked={secili === i + 1}
                                  title={t.gruplar[i]?.ad || `Grup ${i + 1}`}
                                  onClick={() => uyeDegis(s.id, i + 1)}
                                  className="ui-secim w-9 px-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40" // ortak seçim etiketi (seçili = aria-checked; gece okunur)
                                >
                                  {i + 1}
                                </button>
                              ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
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
          {dersler.length > 0 && (
            <div className="flex justify-end gap-2">
              <button type="button" className={cx(BTN, 'ui-btn-secondary')} onClick={() => setT(kayitli)} disabled={!degisti || mesgul}>
                Vazgeç
              </button>
              <button type="button" className={cx(BTN, 'ui-btn-primary')} onClick={() => void kaydet()} disabled={!degisti || mesgul} id="grup-kaydet">
                {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
              </button>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
};
