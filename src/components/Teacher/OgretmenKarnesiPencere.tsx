// ============================================================================
// Aşama 436: ÖĞRETMEN ÇALIŞMA KARNESİ
//  - İdare: Kurum raporu › Öğretmenler (öğretmen adı) ve Yönetim › Öğretmenler (satırdaki simge).
//  - Öğretmen: kullanıcı menüsü › Çalışma karnem (yalnız kendisi).
//  - Puan ve öğretmenler arası sıralama YOK; yalnız gerçek sayılar ("yapılması gereken / yapılan").
//  - Ders yoklaması, mesaj, plan, hedef ve etüt konu soruları veritabanındaki ogretmen_karnesi'nden; ödev, etüt ve
//    not sayıları Kurum raporuyla aynı işlevden (lib/ogretmenEtkinlik, lib/odevTeslim) aynı veriden hesaplanır.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ClipboardCheck, GraduationCap, ListChecks, MessageSquare, NotebookPen, Printer, UserRound } from 'lucide-react';
import { Modal, Panel, Segmented, cx } from '../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../ui/Durum';
import { dataService } from '../../services/dataService';
import { ogretmenKarnesiOku } from '../../services/ogretmenKarnesiService';
import { trBugun } from '../../lib/trSaat';
import { donemAraligi, type Donem360 } from '../../lib/ogrenci360';
import { etkinlikSay, type EtkinlikSatiri } from '../../lib/ogretmenEtkinlik';
import { odevTeslimGruplari } from '../../lib/odevTeslim';
import { tabloYazdir } from '../../lib/tabloYazdir';
import { ogrenciTeslimEtti } from '../../lib/odevTeslimZamani'; // Aşama 709
import { odevHedefIdleri } from '../../services/satirDonusumleri'; // Aşama 719

const BTN = 'ui-btn ui-btn-sm ui-btn-secondary h-8 w-28 justify-center';
const DONEMLER: Array<{ value: Donem360; label: string }> = [
  { value: 'hafta', label: 'Bu hafta' },
  { value: 'ay', label: 'Bu ay' },
  { value: 'donem', label: 'Dönem' },
  { value: 'yil', label: 'Eğitim yılı' },
];
const trTarih = (ymd: string) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(ymd || '')) return ymd || '';
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' });
};
const n = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);

const Kutu: React.FC<{ v: React.ReactNode; e: string; ton?: string }> = ({ v, e, ton }) => (
  <div className="rounded-lg bg-surface-2 px-2.5 py-1.5 min-w-0">
    <div className={cx('text-sm font-semibold tabular-nums', ton || 'text-fg')}>{v}</div>
    <div className="text-xs text-muted truncate">{e}</div>
  </div>
);
const Kart: React.FC<{ baslik: string; icon: any; ek?: string; alt?: React.ReactNode; children: React.ReactNode }> = ({ baslik, icon, ek, alt, children }) => (
  <Panel title={baslik} icon={icon} actions={ek ? <span className="text-xs text-muted">{ek}</span> : undefined} className="flex flex-col h-full" bodyClassName="flex flex-col gap-2.5 flex-1">
    {children}
    {alt && <div className="mt-auto pt-1 flex items-center justify-between gap-2 text-xs text-muted min-w-0">{alt}</div>}
  </Panel>
);
const Oran: React.FC<{ yapilan: number; gereken: number; e: string }> = ({ yapilan, gereken, e }) => (
  <div className="space-y-1.5">
    <div className="flex items-baseline gap-1.5">
      <span className="text-2xl font-bold tracking-tight tabular-nums text-fg">{yapilan}</span>
      <span className="text-xs text-muted">/ {gereken} {e}</span>
    </div>
    <span className="block h-1.5 rounded-full bg-surface-2 overflow-hidden">
      <span className="block h-full rounded-full bg-brand" style={{ width: `${gereken ? Math.round((yapilan / gereken) * 100) : 0}%` }} />
    </span>
  </div>
);
const Bos: React.FC<{ yazi: string }> = ({ yazi }) => <p className="text-xs text-muted text-center py-3">{yazi}</p>;

export const OgretmenKarnesiPencere: React.FC<{ teacherId: string; ad: string; onClose: () => void }> = ({ teacherId, ad, onClose }) => {
  const [donem, setDonem] = useState<Donem360>('ay');
  const bugun = useMemo(() => trBugun(), []);
  const [bas, bit] = useMemo(() => donemAraligi(donem, bugun), [donem, bugun]);
  const [veri, setVeri] = useState<any>(null);
  const [hata, setHata] = useState<string | null>(null);
  const istek = useRef(0);
  const yukle = useCallback(async () => {
    const no = ++istek.current;
    setHata(null);
    setVeri(null);
    try {
      const v = await ogretmenKarnesiOku(teacherId, bas, bit);
      if (no === istek.current) setVeri(v);
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Karne okunamadı.');
    }
  }, [teacherId, bas, bit]);
  useEffect(() => {
    void yukle();
  }, [yukle]);

  // Ödev / etüt / not: Kurum raporuyla aynı hesap, aynı veri (bölüm kapalıysa kart çizilmez)
  const yerel = useMemo(() => {
    const t = dataService.getTeachers().find((x) => x.id === teacherId);
    const row: EtkinlikSatiri = { odev: 0, etut: 0, etutYok: 0, not: 0 };
    const rows = new Map([[teacherId, row]]);
    const byAuth = new Map<string, string>(t?.auth_user_id ? [[t.auth_user_id, teacherId]] : []);
    const homeworks = dataService.getHomeworks();
    etkinlikSay(rows, byAuth, homeworks, dataService.getVisibleEtuts(), dataService.getGrades(), bas, bit, bugun);
    const subs = dataService.getSubmissions();
    const g = odevTeslimGruplari(homeworks, subs, dataService.getStudents(), dataService.getClasses(), bas, bit, 'ogretmen').get(teacherId);
    const benimOdev = new Set(homeworks.filter((h) => dataService.homeworkOwner(h).id === teacherId).map((h) => h.id));
    // Aşama 719 (B16-05): "Kontrol bekleyen" = öğrencinin teslim ettiği, öğretmenin henüz işaretlemediği; hedeften
    // çıkan öğrencinin teslimi sayılmaz (dondurulmuş liste varsa)
    const hedefOgr = new Map(homeworks.filter((h) => benimOdev.has(h.id)).map((h) => [h.id, odevHedefIdleri(h)] as const));
    const bekleyen = subs.filter((s) => {
      if (!benimOdev.has(s.homeworkId) || !ogrenciTeslimEtti(s) || s.checkStatus || (s as any).score != null) return false;
      const l = hedefOgr.get(s.homeworkId);
      return !l || l.includes(s.studentId);
    }).length;
    return { ...row, teslimBeklenen: g?.exp || 0, teslim: g?.done || 0, bekleyen };
  }, [teacherId, bas, bit, bugun]);

  const d = veri?.ders;
  const m = veri?.mesaj;
  const ogr = veri?.ogretmen;
  const altBaslik = ogr ? [...(ogr.dersler || []), (ogr.siniflar || []).join(', ')].filter(Boolean).join(' · ') : '';
  const goster = { odev: dataService.canUseTab('homework'), etut: dataService.canUseTab('etuts'), not: dataService.canUseNotlar() };

  const yazdir = () => {
    const satir = (a: string, b: React.ReactNode) => [a, String(b ?? '—')];
    const rows: string[][] = [];
    if (d) rows.push(satir('Ders yoklaması: alınan / ders', `${n(d.alinan)} / ${n(d.planli)}`), satir('Zamanında', n(d.alinan) - n(d.gec)), satir('Geç alınan', n(d.gec)), satir('Alınmayan', n(d.alinmayan)));
    if (goster.etut) rows.push(satir('Etüt', yerel.etut), satir('Etüt yoklaması alınmayan', yerel.etutYok));
    if (veri?.konu) rows.push(satir('Rehberlik konu sorusu: yanıtlanan / gelen', `${n(veri.konu.yanit)} / ${n(veri.konu.gelen)}`));
    if (goster.odev) rows.push(satir('Verilen ödev', yerel.odev), satir('Teslim / beklenen', `${yerel.teslim} / ${yerel.teslimBeklenen}`), satir('Kontrol bekleyen teslim', yerel.bekleyen));
    if (veri?.plan) rows.push(satir('Plan verilen öğrenci', n(veri.plan.ogrenci)), satir('Plan tamamlama', veri.plan.oran == null ? '—' : `%${veri.plan.oran}`));
    if (veri?.hedef !== undefined) rows.push(satir('Soru hedefi', n(veri.hedef)));
    if (m) rows.push(satir('Öğrenci sorusu: cevaplanan / gelen', `${n(m.cevaplanan)} / ${n(m.gelen)}`), satir('Ortalama yanıt (saat)', m.ort_saat ?? '—'));
    if (goster.not) rows.push(satir('Girilen not', yerel.not));
    tabloYazdir({
      kurum: dataService.getMyKurum().kurumName || '',
      baslik: `${ad} · çalışma karnesi`,
      alt: `${trTarih(bas)} – ${trTarih(bit)} · puan ve sıralama yok`,
      tablolar: [{ head: ['Konu', 'Sayı'], rows, sayiDan: 1 }],
      yatay: false,
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="full"
      icon={UserRound}
      tone="brand"
      title={`${ad} · çalışma karnesi`}
      description={altBaslik || undefined}
      id="ogretmen-karnesi"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          <button type="button" className={BTN} onClick={yazdir} disabled={!veri} id="ogretmen-karnesi-yazdir" title="Yazdır ya da yazdırma penceresinden PDF olarak kaydet">
            <Printer className="w-3.5 h-3.5" /> Yazdır / PDF
          </button>
          <button type="button" className={cx(BTN, 'ui-btn-primary')} onClick={onClose}>
            Kapat
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented size="sm" value={donem} onChange={setDonem} items={DONEMLER.map((x) => ({ ...x, id: `ogretmen-karnesi-${x.value}` }))} />
          <span className="text-xs text-muted">{trTarih(bas)} – {trTarih(bit)} · puan ve sıralama yok, yalnız gerçek sayılar</span>
        </div>
        {hata ? (
          <YuklemeHatasi mesaj={hata} onTekrar={yukle} />
        ) : !veri ? (
          <Yukleniyor satir={6} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 items-stretch" id="ogretmen-karnesi-kartlar">
            {d && (
              <Kart baslik="Ders yoklaması" icon={ClipboardCheck} ek="başlamış dersler" alt={<span>Gecikme sınırı {n(d.gecikme_dk)} dk</span>}>
                {n(d.planli) === 0 ? (
                  <Bos yazi="Bu dönemde dersi yok." />
                ) : (
                  <>
                    <Oran yapilan={n(d.alinan)} gereken={n(d.planli)} e="derste alındı" />
                    <div className="grid grid-cols-3 gap-1.5">
                      <Kutu v={n(d.alinan) - n(d.gec)} e="Zamanında" ton="text-success-fg" />
                      <Kutu v={n(d.gec)} e="Geç" ton={n(d.gec) ? 'text-warning-fg' : undefined} />
                      <Kutu v={n(d.alinmayan)} e="Alınmadı" ton={n(d.alinmayan) ? 'text-danger-fg' : undefined} />
                    </div>
                    {Array.isArray(d.eksikler) && d.eksikler.length > 0 && (
                      <ul className="text-xs text-fg-2 divide-y divide-line">
                        {d.eksikler.slice(0, 4).map((x: any, i: number) => (
                          <li key={i} className="flex justify-between gap-2 py-1">
                            <span className="truncate">{trTarih(x.t)} · {x.sinif} · {x.s}. ders</span>
                            <span className={cx('shrink-0', x.durum === 'gec' ? 'text-warning-fg' : 'text-danger-fg')}>{x.durum === 'gec' ? `Geç · ${x.dk} dk` : 'Alınmadı'}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </Kart>
            )}

            {goster.etut && (
              <Kart baslik="Etüt" icon={GraduationCap} ek="verdiği" alt={veri.konu ? <span>Rehberlik konu sorusu: {n(veri.konu.yanit)} / {n(veri.konu.gelen)} yanıtlandı</span> : undefined}>
                {yerel.etut === 0 ? (
                  <Bos yazi="Bu dönemde etüt yok." />
                ) : (
                  <>
                    <Oran yapilan={yerel.etut - yerel.etutYok} gereken={yerel.etut} e="etütte yoklama alındı" />
                    <div className="grid grid-cols-2 gap-1.5">
                      <Kutu v={yerel.etut} e="Verdi" />
                      <Kutu v={yerel.etutYok} e="Yoklama yok" ton={yerel.etutYok ? 'text-danger-fg' : undefined} />
                    </div>
                  </>
                )}
              </Kart>
            )}

            {goster.odev && (
              <Kart baslik="Ödev" icon={NotebookPen} ek="verdiği">
                {yerel.odev === 0 && yerel.teslimBeklenen === 0 ? (
                  <Bos yazi="Bu dönemde ödev yok." />
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    <Kutu v={yerel.odev} e="Verdi" />
                    <Kutu v={yerel.teslimBeklenen ? `%${Math.round((yerel.teslim / yerel.teslimBeklenen) * 100)}` : '—'} e="Teslim" />
                    <Kutu v={yerel.bekleyen} e="Kontrol bekleyen" ton={yerel.bekleyen ? 'text-warning-fg' : undefined} />
                  </div>
                )}
              </Kart>
            )}

            {(veri.plan || veri.hedef !== undefined) && (
              <Kart baslik="Plan ve hedef" icon={ListChecks} ek="verdiği">
                <div className="grid grid-cols-3 gap-1.5">
                  {veri.plan && <Kutu v={n(veri.plan.ogrenci)} e="Plan verilen öğrenci" />}
                  {veri.plan && <Kutu v={veri.plan.oran == null ? '—' : `%${veri.plan.oran}`} e="Plan tamamlama" />}
                  {veri.hedef !== undefined && <Kutu v={n(veri.hedef)} e="Soru hedefi" />}
                </div>
              </Kart>
            )}

            {m && (
              <Kart baslik="Mesaj" icon={MessageSquare} ek="öğrenci soruları" alt={m.en_eski ? <span>Cevapsız en eski: {trTarih(String(m.en_eski).slice(0, 10))}</span> : undefined}>
                {n(m.gelen) === 0 ? (
                  <Bos yazi="Bu dönemde soru gelmedi." />
                ) : (
                  <>
                    <Oran yapilan={n(m.cevaplanan)} gereken={n(m.gelen)} e="soru cevaplandı" />
                    <div className="grid grid-cols-2 gap-1.5">
                      <Kutu v={m.ort_saat == null ? '—' : `${String(m.ort_saat).replace('.', ',')} sa`} e="Ortalama yanıt" />
                      <Kutu v={n(m.gelen) - n(m.cevaplanan)} e="Cevapsız" ton={n(m.gelen) - n(m.cevaplanan) ? 'text-warning-fg' : undefined} />
                    </div>
                  </>
                )}
              </Kart>
            )}

            {goster.not && (
              <Kart baslik="Not girişi" icon={BookOpen} ek="girdiği">
                {yerel.not === 0 ? <Bos yazi="Bu dönemde not girilmedi." /> : <Kutu v={yerel.not} e="Girilen not" />}
              </Kart>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
