import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowRightLeft, CheckCircle2, Clock, NotebookPen, Pencil, RotateCcw, Users } from 'lucide-react';
import { cx } from '../ui/kit';

// ============================================================================
// Aşama 423: GİRİŞSİZ ETÜT KONUSU SAYFASI
// Rehberlik öğretmeninin yazdığı etütlerin konusu, sınıfın o dersine giren öğretmene e-postayla sorulur.
// Öğretmen bu sayfada her etüt için "Böyle kalsın" der ya da yeni konuyu yazar; hiçbir şey yapmazsa
// rehberliğin yazdığı konu geçerlidir. Sunucu her istekte bağlantının imzasını denetler.
// ============================================================================

interface KonuEtut {
  id: string;
  ders: string;
  konu: string;
  // Aşama 469: etüt öğretmeni adı/adları ve etüt saatinin kaçıncı ders olduğu (0 = ders saatine denk gelmiyor)
  ogretmenler: string[];
  dersNo: number;
  // Aşama 458: etüt formundaki "Öğrencilere not" (boş olabilir)
  not: string;
  tarih: string;
  saat: string;
  durum: 'gonderildi' | 'kaldi' | 'degisti';
  yanitAt: string | null;
  acik: boolean;
  // Aşama 729: etüdün yeri ve öğrenci taşımaya açık mı (başlamadı, yoklama yok)
  yer?: string;
  tasinabilir?: boolean;
  ogrenciler: Array<{ id?: string; ad: string; sinif: string }>;
}
// Aşama 729: bu bağlantıyla yapılmış, geri alınmamış taşıma
interface Tasima {
  id: string;
  ogrenci: string;
  ogrenciId: string;
  kaynak: string;
  hedef: string;
  geriAlinabilir: boolean;
}
interface KonuData {
  ogretmen: string;
  rehber: string;
  ders: string;
  etutler: KonuEtut[];
  tasimaVar?: boolean;
  tasimalar?: Tasima[];
}
type Karar = { durum: 'kaldi' | 'degisti'; konu: string };

const KONU_MAX = 200;
const NOT_MAX = 300;
// Sunucuyla aynı biçim: boşluklar tek, uçlar kırpılı
const notTemiz = (s: string) => s.replace(/\s+/g, ' ').trim();

async function call(action: 'etut-konu-get' | 'etut-konu-save' | 'etut-konu-geri-al', payload: Record<string, unknown>) {
  let res: Response;
  try {
    res = await fetch('/api/mail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...payload }) });
  } catch {
    throw new Error('İnternet bağlantısı yok gibi görünüyor. Bağlantınızı kontrol edip tekrar deneyin.');
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || 'Sunucuya ulaşılamadı. Biraz sonra tekrar deneyin.');
  return data;
}

const tarihYazi = (ymd: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }) : ymd;
};

const OGRENCI_ILK = 8;

// Aşama 729: aynı gün ve saatteki diğer etüt; seçim listesinde öğretmen adı ve yeriyle anılır
const etutAdi = (e: KonuEtut) => `${e.ogretmenler.join(', ') || 'Etüt'}${e.yer ? ` (${e.yer})` : ''}`;
const tasiAnahtar = (kaynak: string, ogrenci: string) => `${kaynak}|${ogrenci}`;

export const EtutKonuPage: React.FC<{ token: string }> = ({ token }) => {
  const [data, setData] = useState<KonuData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kararlar, setKararlar] = useState<Record<string, Karar>>({});
  // Aşama 458: düzenlenen öğrenci notları (etüt kimliği → yazılan metin)
  const [notlar, setNotlar] = useState<Record<string, string>>({});
  const [acikListe, setAcikListe] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [kaydedildi, setKaydedildi] = useState(false);
  // Aşama 729: öğrenci taşıma (kaynak|öğrenci → hedef etüt), açık taşıma panelleri, geri alınan kayıt
  const [tasi, setTasi] = useState<Record<string, string>>({});
  const [tasiAcik, setTasiAcik] = useState<Record<string, boolean>>({});
  const [geriAliniyor, setGeriAliniyor] = useState<string | null>(null);

  const yukle = () =>
    call('etut-konu-get', { token })
      .then((d: KonuData) => {
        setData(d);
        setKararlar({});
        setNotlar({});
        setTasi({});
        setTasiAcik({});
      })
      .catch((e) => setError(e.message));

  useEffect(() => {
    document.title = 'Etüt konuları';
    void yukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Aşama 458: değişmiş notlar (yazılan, etüdün kayıtlı notundan farklıysa)
  const degisenNotlar = useMemo(() => {
    const out: Record<string, string> = {};
    if (!data) return out;
    for (const e of data.etutler) {
      if (e.acik && notlar[e.id] !== undefined && notTemiz(notlar[e.id]) !== e.not) out[e.id] = notTemiz(notlar[e.id]);
    }
    return out;
  }, [data, notlar]);
  const secili = useMemo(() => new Set([...Object.keys(kararlar), ...Object.keys(degisenNotlar)]).size, [kararlar, degisenNotlar]);
  // Aşama 729: bekleyen taşımalar (hedefi kendi etüdünden farklı olanlar)
  const tasimalar = useMemo(
    () =>
      Object.entries(tasi)
        .map(([k, hedef]) => {
          const [kaynak, ogrenci] = k.split('|');
          return { ogrenci, kaynak, hedef };
        })
        .filter((t) => t.hedef && t.hedef !== t.kaynak),
    [tasi],
  );
  const kardesler = (e: KonuEtut) =>
    data && data.tasimaVar && e.tasinabilir ? data.etutler.filter((x) => x.id !== e.id && x.tasinabilir && x.tarih === e.tarih && x.saat === e.saat) : [];
  const gelenler = (e: KonuEtut) =>
    tasimalar
      .filter((t) => t.hedef === e.id)
      .map((t) => data?.etutler.find((x) => x.id === t.kaynak)?.ogrenciler.find((o) => o.id === t.ogrenci))
      .filter(Boolean) as KonuEtut['ogrenciler'];
  const tasiSec = (kaynak: string, ogrenci: string, hedef: string) => {
    setKaydedildi(false);
    setSaveError(null);
    setTasi((t) => ({ ...t, [tasiAnahtar(kaynak, ogrenci)]: hedef }));
  };
  const tasiPaneli = (e: KonuEtut) => {
    const acik = !tasiAcik[e.id];
    setTasiAcik((a) => ({ ...a, [e.id]: acik }));
    // panel kapanınca o etüdün bekleyen taşımaları da bırakılır
    if (!acik) setTasi((t) => Object.fromEntries(Object.entries(t).filter(([k]) => !k.startsWith(`${e.id}|`))));
  };
  const geriAl = async (t: Tasima) => {
    if (geriAliniyor) return;
    setGeriAliniyor(t.id);
    setSaveError(null);
    setKaydedildi(false);
    try {
      await call('etut-konu-geri-al', { token, id: t.id });
      await yukle();
    } catch (err: any) {
      setSaveError(err.message);
    } finally {
      setGeriAliniyor(null);
    }
  };
  const yanitli = data ? data.etutler.filter((e) => e.durum !== 'gonderildi').length : 0;

  const sec = (e: KonuEtut, durum: Karar['durum']) => {
    setKaydedildi(false);
    setSaveError(null);
    setKararlar((k) => ({ ...k, [e.id]: { durum, konu: durum === 'degisti' ? k[e.id]?.konu ?? e.konu : e.konu } }));
  };
  const konuYaz = (id: string, konu: string) => setKararlar((k) => ({ ...k, [id]: { durum: 'degisti', konu } }));
  const notYaz = (id: string, not: string) => {
    setKaydedildi(false);
    setSaveError(null);
    setNotlar((n) => ({ ...n, [id]: not }));
  };
  const hepsiKalsin = () => {
    if (!data) return;
    setKaydedildi(false);
    setKararlar(Object.fromEntries(data.etutler.filter((e) => e.acik).map((e) => [e.id, { durum: 'kaldi', konu: e.konu } as Karar])));
  };

  const kaydet = async () => {
    if ((!secili && !tasimalar.length) || saving) return;
    const bos = Object.entries(kararlar).find(([, k]) => k.durum === 'degisti' && !k.konu.trim());
    if (bos) {
      setSaveError('Değiştirdiğiniz etüdün yeni konusunu yazın.');
      return;
    }
    // Aşama 729: sunucu da denetler; burada erken uyarı
    const bosKalan = data?.etutler.find(
      (e) => e.ogrenciler.length > 0 && e.ogrenciler.length - tasimalar.filter((t) => t.kaynak === e.id).length + gelenler(e).length === 0,
    );
    if (bosKalan) {
      setSaveError(`${etutAdi(bosKalan)} boş kalamaz; her etütte en az bir öğrenci olmalı.`);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      // Aşama 458: konu kararı ve (değiştiyse) öğrenci notu etüt başına tek kayıtta gider
      const gonder: Record<string, { durum?: Karar['durum']; konu?: string; not?: string }> = {};
      for (const [id, k] of Object.entries(kararlar)) gonder[id] = { durum: k.durum, konu: k.konu };
      for (const [id, not] of Object.entries(degisenNotlar)) gonder[id] = { ...gonder[id], not };
      await call('etut-konu-save', { token, kararlar: gonder, ...(tasimalar.length ? { tasimalar } : {}) });
      setKaydedildi(true);
      await yukle();
    } catch (e: any) {
      setSaveError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-fg" id="etut-konu-page">
      <header className="bg-surface border-b border-line">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-brand-soft text-brand-fg flex items-center justify-center shrink-0">
            <NotebookPen className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-fg">Etüt konuları</h1>
            <p className="text-xs text-muted truncate">{data ? `${data.ders} · ${data.rehber}` : 'biliredu'}</p>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5 pb-28 space-y-4">
        {!data && !error && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted" role="status">
            <span className="w-4 h-4 rounded-full border-2 border-line-strong border-t-brand animate-spin" />
            Etütler yükleniyor…
          </div>
        )}
        {error && (
          <div role="alert" id="etut-konu-error" className="ui-card p-5 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-danger-fg shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-fg">Sayfa açılamadı</p>
              <p className="text-sm text-muted mt-1">{error}</p>
            </div>
          </div>
        )}
        {data && (
          <>
            <section className="ui-card p-4 flex items-start justify-between gap-3" id="etut-konu-ozet">
              <p className="text-sm text-fg-2">
                {data.ogretmen ? `${data.ogretmen}, ` : ''}
                {data.rehber} dersine girdiğiniz sınıflara bu etütleri yazdı. Konuyu değiştirebilir ya da “Böyle kalsın” diyebilirsiniz. İsterseniz
                öğrencilere getirmeleri gereken kitap ya da materyali not olarak yazabilirsiniz. Bir şey yapmazsanız yazılan konu ve not geçerli olur.
                {data.etutler.some((e) => kardesler(e).length > 0) && ' Aynı saatteki etütler arasında “Yer değiştir” ile öğrencilerin etüdünü değiştirebilirsiniz.'}
              </p>
              <p className="text-right shrink-0">
                <span className="block text-2xl font-bold tabular-nums" id="etut-konu-sayi">
                  {yanitli}/{data.etutler.length}
                </span>
                <span className="text-xs text-muted">yanıtlandı</span>
              </p>
            </section>

            {/* Aşama 425: bağlantıdaki etütlerin hepsi silindiyse boş sayfa yerine açıklama */}
            {data.etutler.length === 0 && (
              <div className="ui-card p-5 text-sm text-muted" id="etut-konu-bos">
                Bu bağlantıdaki etütler silinmiş. Yapmanız gereken bir şey yok.
              </div>
            )}
            {/* Aşama 729: yapılan taşımalar; etüt başlamadan ve yoklama alınmadan geri alınabilir */}
            {!!data.tasimalar?.length && (
              <section className="ui-card overflow-hidden" id="etut-konu-tasimalar" aria-labelledby="etut-konu-tasimalar-baslik">
                <h2 id="etut-konu-tasimalar-baslik" className="px-4 py-2.5 border-b border-line bg-surface-2/60 text-sm font-bold text-fg">
                  Taşınan Öğrenciler
                </h2>
                <ul className="divide-y divide-line">
                  {data.tasimalar.map((t) => {
                    const kaynak = data.etutler.find((x) => x.id === t.kaynak);
                    const hedef = data.etutler.find((x) => x.id === t.hedef);
                    return (
                      <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5" data-tasima={t.id}>
                        <p className="min-w-0 text-xs text-fg-2">
                          <span className="block text-sm font-semibold text-fg truncate">{t.ogrenci}</span>
                          <span className="block truncate" title={`${kaynak ? etutAdi(kaynak) : ''} → ${hedef ? etutAdi(hedef) : ''}`}>
                            {kaynak ? etutAdi(kaynak) : '-'} → {hedef ? etutAdi(hedef) : '-'}
                          </span>
                        </p>
                        {t.geriAlinabilir ? (
                          <button
                            type="button"
                            className="ui-btn ui-btn-secondary ui-btn-sm w-24 shrink-0"
                            onClick={() => void geriAl(t)}
                            disabled={!!geriAliniyor || saving}
                            data-geri-al={t.id}
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> {geriAliniyor === t.id ? 'Alınıyor…' : 'Geri al'}
                          </button>
                        ) : (
                          <span className="text-2xs text-muted shrink-0">Etüt başladı</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {data.etutler.some((e) => e.acik) && (
              <div className="flex justify-end">
                <button type="button" id="etut-konu-hepsi" onClick={hepsiKalsin} className="ui-btn ui-btn-secondary ui-btn-sm">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Hepsi böyle kalsın
                </button>
              </div>
            )}

            {data.etutler.map((e) => {
              const k = kararlar[e.id];
              const durum = k?.durum ?? (e.durum === 'gonderildi' ? null : e.durum);
              const liste = acikListe[e.id] ? e.ogrenciler : e.ogrenciler.slice(0, OGRENCI_ILK);
              const diger = kardesler(e); // Aşama 729
              const tasiyor = diger.length > 0 && !!tasiAcik[e.id];
              const gelen = gelenler(e);
              return (
                <section key={e.id} className={cx('ui-card overflow-hidden', !e.acik && 'opacity-70')} data-etut-konu={e.id}>
                  <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-line bg-surface-2/60">
                    <p className="text-sm font-bold text-fg min-w-0 truncate">
                      {tarihYazi(e.tarih)}
                      {e.dersNo > 0 && <span> · {e.dersNo}. ders</span>}
                      {e.saat && <span className="font-medium text-muted"> · {e.saat}</span>}
                    </p>
                    {e.durum !== 'gonderildi' && !k && (
                      <span className="text-2xs font-bold uppercase tracking-wide text-success-fg shrink-0">
                        {e.durum === 'degisti' ? 'Değiştirildi' : 'Böyle kalsın'}
                      </span>
                    )}
                  </div>
                  <div className="px-4 py-3 space-y-3">
                    <div>
                      <p className="text-xs text-muted">Konu</p>
                      <p className="text-sm font-bold text-fg break-words">{e.konu || '-'}</p>
                    </div>
                    {e.ogretmenler.length > 0 && (
                      <div>
                        <p className="text-xs text-muted">Etüt öğretmeni</p>
                        <p className="text-sm font-semibold text-fg break-words">
                          {e.ogretmenler.join(', ')}
                          {e.yer && <span className="font-medium text-muted"> · {e.yer}</span>}
                        </p>
                      </div>
                    )}
                    {e.ogrenciler.length > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-xs text-muted flex items-center gap-1">
                            <Users className="w-3.5 h-3.5" /> {e.ogrenciler.length} öğrenci
                          </p>
                          {diger.length > 0 && (
                            <button
                              type="button"
                              className="ui-btn ui-btn-secondary ui-btn-sm shrink-0"
                              aria-expanded={tasiyor}
                              onClick={() => tasiPaneli(e)}
                              data-tasi-ac={e.id}
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" /> {tasiyor ? 'Vazgeç' : 'Yer değiştir'}
                            </button>
                          )}
                        </div>
                        {tasiyor ? (
                          <ul className="rounded-xl border border-line divide-y divide-line" aria-label="Öğrencilerin etüdü">
                            {e.ogrenciler.map((o) => {
                              const hedef = (o.id && tasi[tasiAnahtar(e.id, o.id)]) || e.id;
                              return (
                                <li key={o.id || o.ad} className={cx('flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5', hedef !== e.id && 'bg-surface-2')}>
                                  <span className="min-w-0 text-xs text-fg truncate">
                                    {o.ad}
                                    {o.sinif && <span className="text-muted"> ({o.sinif})</span>}
                                  </span>
                                  <select
                                    className="ui-field w-full sm:w-44 shrink-0 text-xs"
                                    value={hedef}
                                    aria-label={`${o.ad} hangi etüde gitsin`}
                                    disabled={!o.id}
                                    onChange={(ev) => o.id && tasiSec(e.id, o.id, ev.target.value)}
                                  >
                                    <option value={e.id}>Burada kalsın</option>
                                    {diger.map((x) => (
                                      <option key={x.id} value={x.id}>
                                        {etutAdi(x)}
                                      </option>
                                    ))}
                                  </select>
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                        <p className="text-xs text-fg-2 leading-relaxed">
                          {liste.map((o) => `${o.ad}${o.sinif ? ` (${o.sinif})` : ''}`).join(', ')}
                          {e.ogrenciler.length > OGRENCI_ILK && (
                            <button
                              type="button"
                              data-serbest="metin bağlantısı"
                              onClick={() => setAcikListe((a) => ({ ...a, [e.id]: !a[e.id] }))}
                              className="ml-1 font-semibold text-brand-fg hover:underline cursor-pointer"
                            >
                              {acikListe[e.id] ? 'daha az' : `+${e.ogrenciler.length - OGRENCI_ILK} öğrenci`}
                            </button>
                          )}
                        </p>
                        )}
                        {gelen.length > 0 && (
                          <p className="text-xs font-semibold text-brand-fg" data-gelen={e.id}>
                            Bu etüde gelecek: {gelen.map((o) => o.ad).join(', ')}
                          </p>
                        )}
                      </div>
                    )}
                    {e.acik ? (
                      <>
                        <div className="ui-seg" role="group" aria-label="Konu kararı">
                          <button type="button" className="ui-seg-btn" aria-pressed={durum === 'kaldi'} onClick={() => sec(e, 'kaldi')} data-karar="kaldi">
                            <CheckCircle2 /> Böyle kalsın
                          </button>
                          <button type="button" className="ui-seg-btn" aria-pressed={durum === 'degisti'} onClick={() => sec(e, 'degisti')} data-karar="degisti">
                            <Pencil /> Konuyu değiştir
                          </button>
                        </div>
                        {k?.durum === 'degisti' && (
                          <div className="space-y-1">
                            <label className="ui-label" htmlFor={`konu-${e.id}`}>
                              Yeni konu
                            </label>
                            <input
                              id={`konu-${e.id}`}
                              className="ui-field w-full"
                              value={k.konu}
                              maxLength={KONU_MAX}
                              autoFocus
                              onChange={(ev) => konuYaz(e.id, ev.target.value)}
                              placeholder="Etütte anlatılacak konu"
                            />
                          </div>
                        )}
                        <div className="space-y-1">
                          <label className="ui-label" htmlFor={`not-${e.id}`}>
                            Öğrencilere not <span className="font-normal text-muted">(isteğe bağlı)</span>
                          </label>
                          <input
                            id={`not-${e.id}`}
                            className="ui-field w-full"
                            value={notlar[e.id] ?? e.not}
                            maxLength={NOT_MAX}
                            onChange={(ev) => notYaz(e.id, ev.target.value)}
                            placeholder="Örn: Soru bankanızı getirin"
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        {e.not && (
                          <div>
                            <p className="text-xs text-muted">Öğrencilere not</p>
                            <p className="text-sm text-fg break-words">{e.not}</p>
                          </div>
                        )}
                        <p className="text-xs text-muted flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> Etüt günü geçti; konu ve not değiştirilemez.
                        </p>
                      </>
                    )}
                  </div>
                </section>
              );
            })}
            <p className="text-xs text-muted text-center">Bu bağlantı size özeldir; başkasıyla paylaşmayın.</p>
          </>
        )}
      </main>

      {data && data.etutler.some((e) => e.acik) && (
        <div className="fixed inset-x-0 bottom-0 bg-surface/95 backdrop-blur border-t border-line">
          <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <p className="text-xs min-w-0" role="status">
              {saveError ? (
                <span className="font-bold text-danger-fg">{saveError}</span>
              ) : kaydedildi && !secili && !tasimalar.length ? (
                <span className="font-bold text-success-fg">Kaydedildi. Rehberlik öğretmeni değişikliği görür.</span>
              ) : (
                <span className="text-muted">
                  {secili || tasimalar.length
                    ? [secili ? `${secili} etüt için seçim yaptınız` : '', tasimalar.length ? `${tasimalar.length} öğrenci taşınacak` : ''].filter(Boolean).join(' · ') + '.'
                    : 'Her etüt için bir seçim yapın.'}
                </span>
              )}
            </p>
            <button
              type="button"
              id="etut-konu-kaydet"
              onClick={kaydet}
              disabled={(!secili && !tasimalar.length) || saving}
              className="ui-btn ui-btn-primary shrink-0"
            >
              {saving ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
