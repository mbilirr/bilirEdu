// Aşama 531: haftalık plan düzenleyicisi (öğrenci ve sınıf görünümü ortak) — taslak "haftalik-plan-v1".
//  * Görevler: haftanın 7 günü yan yana (geniş ekranda tek satır), gün başlığında o günün soru toplamı, dipte "+ Görev".
//  * Soru Hedefi: ders × gün ızgarası. Sayılar GÖREVLERİN soru sayısıdır (tek kaynak): hücreye yazınca o gün o dersin
//    görevi güncellenir; görev yoksa yalnız soru sayılı bir görev eklenir; birden çok görevi olan hücre görevlerden düzenlenir.
//    Gönderilmiş planda değişiklik öğrencinin soru hedefine her zamanki eşitlemeyle (planToTarget) işlenir.
// Aşama 779 (Mustafa, 18 Ara; taslak taslaklar/haftalik-plan-779): görevi tutup başka güne sürükle (onTasi), "Seç" ile
//    görev seç (tek tek ya da "Dersi seç" ile bir dersin bütün görevleri), seçilenleri toplu sil / toplu düzenle / aktar.
//    Yalnız düzenleme yetkisi olan görev taşınır ve seçilir. Özellikler yalnız ilgili geri çağrı verilince görünür.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, CheckSquare, X, ListChecks, Pencil, Plus, Target, Trash2, CalendarPlus } from 'lucide-react';
import { cx, Segmented } from '../ui/kit';
import { ConfirmDeleteModal } from '../Common/ConfirmDeleteModal';
import { PlanTopluDuzenle, type TopluDegisim } from './PlanTopluDuzenle';
import { dateOfDay, planDayName, shortDayLabel } from '../../services/studyPlanService';
import { normalizeSubject } from '../../lib/subjects';
import { dersStil } from '../../lib/dersRenk'; // Aşama 637

export interface DuzenleyiciGorev {
  key: string;
  day: number;
  subject: string;
  book: string;
  note: string;
  questionCount: number;
  editable: boolean;
  /** Aşama 779: öğrenci yaptı (Seç › Yapılmayanlar süzgeci) */
  done?: boolean;
}
export type { TopluDegisim };

interface Props {
  weekStart: string;
  todayStr: string;
  loading?: boolean;
  gorevler: DuzenleyiciGorev[];
  /** Görev kartının kendisi (her görünüm kendi kartını çizer: öğrenci "Yaptı", sınıf "Yaptı 12/24" vb.) */
  kart: (key: string) => ReactNode;
  /** null: görev eklenemez (plan kapalı / yetki yok) */
  onEkle: ((day: number) => void) | null;
  /** Soru Hedefi ızgarasında satır olarak çıkacak dersler (öğretmenin dersleri); görevi olan dersler kendiliğinden eklenir */
  dersler: string[];
  dersYetkili: (subject: string) => boolean;
  onSoru: (subject: string, day: number, n: number, mevcut: DuzenleyiciGorev | null) => Promise<void>;
  /** Aşama 779: sürükle-bırak ile görevi başka güne taşı */
  onTasi?: (key: string, day: number) => Promise<void>;
  /** Aşama 779: Seç › Sil (seçilen görevler) */
  onTopluSil?: (keys: string[]) => Promise<void>;
  /** Aşama 779: Seç › Toplu Düzenle (boş bırakılan alan değişmez) */
  onTopluDuzenle?: (keys: string[], degisim: TopluDegisim) => Promise<void>;
  /** Aşama 779: Seç › Aktar (öğrenci planı: başka haftaya) */
  onAktar?: (keys: string[]) => void;
  /** Aşama 779: araç satırına ek düğme (ör. Yapılmayanları Aktar) */
  ekDugme?: ReactNode;
}

const GUN_KISA: Record<string, string> = { Pazartesi: 'Pzt', Salı: 'Sal', Çarşamba: 'Çar', Perşembe: 'Per', Cuma: 'Cum', Cumartesi: 'Cmt', Pazar: 'Paz' };
const gunKisa = (ws: string, d: number) => GUN_KISA[planDayName(ws, d)] || planDayName(ws, d).slice(0, 3);
const sk = (s: string) => normalizeSubject(s).toLocaleLowerCase('tr-TR');

export function PlanHaftaDuzenleyici({ weekStart, todayStr, loading, gorevler, kart, onEkle, dersler, dersYetkili, onSoru, onTasi, onTopluSil, onTopluDuzenle, onAktar, ekDugme }: Props) {
  const [sekme, setSekme] = useState<'gorev' | 'soru'>('gorev');
  const gunler = Array.from({ length: 7 }, (_, d) => d);
  // ---- Aşama 779: Seç
  const secilebilir = !!(onTopluSil || onTopluDuzenle || onAktar);
  const [secim, setSecim] = useState(false);
  const [secili, setSecili] = useState<Set<string>>(() => new Set());
  const [silOnay, setSilOnay] = useState(false);
  const [duzenleAcik, setDuzenleAcik] = useState(false);
  const [isliyor, setIsliyor] = useState(false);
  const [hata, setHata] = useState('');
  const secilir = useMemo(() => gorevler.filter((g) => g.editable), [gorevler]);
  // Görev listesi değişince artık olmayan (silinmiş) seçimler düşer
  useEffect(() => {
    setSecili((cur) => {
      const var_ = new Set(secilir.map((g) => g.key));
      const yeni = new Set([...cur].filter((k) => var_.has(k)));
      return yeni.size === cur.size ? cur : yeni;
    });
  }, [secilir]);
  const secimDersleri = useMemo(() => {
    const l: string[] = [];
    for (const g of secilir) if (!l.some((x) => sk(x) === sk(g.subject))) l.push(g.subject);
    return l;
  }, [secilir]);
  const degistir = (key: string) =>
    setSecili((cur) => {
      const n = new Set(cur);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const dersiSec = (ders: string) => {
    const keys = secilir.filter((g) => sk(g.subject) === sk(ders)).map((g) => g.key);
    setSecili((cur) => {
      const hepsi = keys.every((k) => cur.has(k));
      const n = new Set(cur);
      for (const k of keys) {
        if (hepsi) n.delete(k);
        else n.add(k);
      }
      return n;
    });
  };
  const secimKapat = () => {
    setSecim(false);
    setSecili(new Set());
    setHata('');
  };
  const seciliListe = secilir.filter((g) => secili.has(g.key));
  const topluSil = async () => {
    setSilOnay(false);
    if (!onTopluSil || !seciliListe.length) return;
    setIsliyor(true);
    setHata('');
    try {
      await onTopluSil(seciliListe.map((g) => g.key));
      setSecili(new Set());
    } catch (e: any) {
      setHata(e?.message || 'Görevler silinemedi.');
    } finally {
      setIsliyor(false);
    }
  };
  // ---- Aşama 779: sürükle-bırak (fare / kalem / iPad; telefonda Düzenle penceresindeki gün seçimi aynı işi yapar)
  const [surukle, setSurukle] = useState<{ key: string; gun: number } | null>(null);
  const [hedefGun, setHedefGun] = useState<number | null>(null);
  const [tasinan, setTasinan] = useState<string | null>(null);
  const birak = async (gun: number) => {
    const s = surukle;
    setSurukle(null);
    setHedefGun(null);
    if (!s || !onTasi || s.gun === gun) return;
    setTasinan(s.key);
    try {
      await onTasi(s.key, gun);
    } finally {
      setTasinan(null);
    }
  };
  const gunGorev = gunler.map((d) => gorevler.filter((g) => g.day === d));
  const gunSoru = gunGorev.map((l) => l.reduce((a, g) => a + (g.questionCount || 0), 0));
  const toplamSoru = gunSoru.reduce((a, n) => a + n, 0);

  return (
    <div className="space-y-3" id="plan-duzenleyici">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          value={sekme}
          onChange={setSekme}
          items={[
            { value: 'gorev', label: 'Görevler', icon: ListChecks, id: 'plan-sekme-gorev' },
            { value: 'soru', label: 'Soru Hedefi', icon: Target, id: 'plan-sekme-soru' },
          ]}
        />
        {secilebilir && sekme === 'gorev' && secilir.length > 0 && (
          <button
            type="button"
            id="plan-sec"
            className={cx('ui-btn ui-btn-secondary ui-btn-sm', secim && 'border-brand text-brand-fg')}
            aria-pressed={secim}
            onClick={() => (secim ? secimKapat() : setSecim(true))}
            title="Görevleri seçip toplu silin, düzenleyin ya da aktarın"
          >
            <CheckSquare className="w-3.5 h-3.5" /> Seç
          </button>
        )}
        {ekDugme}
        <span className="ml-auto text-xs text-muted tabular-nums" id="plan-ozet">
          <strong className="text-fg">{gorevler.length}</strong> Görev · <strong className="text-fg">{toplamSoru}</strong> Soru
        </span>
      </div>

      {secim && sekme === 'gorev' && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted" id="plan-ders-sec">
          <span className="font-semibold mr-0.5">Dersi seç:</span>
          {secimDersleri.map((d) => {
            const keys = secilir.filter((g) => sk(g.subject) === sk(d)).map((g) => g.key);
            const on = keys.length > 0 && keys.every((k) => secili.has(k));
            return (
              <button key={d} type="button" data-ders-sec={d} aria-pressed={on} className={cx('ui-secim ders-cip', on && 'is-on')} style={dersStil(d)} onClick={() => dersiSec(d)}>
                {d}
              </button>
            );
          })}
          <button type="button" className="ui-secim" id="plan-sec-tumu" onClick={() => setSecili(new Set(secilir.map((g) => g.key)))}>
            Tümü
          </button>
          <button type="button" className="ui-secim" id="plan-sec-yapilmayan" onClick={() => setSecili(new Set(secilir.filter((g) => !g.done).map((g) => g.key)))}>
            Yapılmayanlar
          </button>
          {secili.size > 0 && (
            <button type="button" className="ui-secim" id="plan-sec-temizle" onClick={() => setSecili(new Set())}>
              Temizle
            </button>
          )}
        </div>
      )}

      {sekme === 'gorev' ? (
        <div className={cx('grid gap-2.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7', loading && 'opacity-60 transition-opacity')} id="plan-days" aria-busy={loading}>
          {gunler.map((d) => {
            const date = dateOfDay(weekStart, d);
            const bugun = date === todayStr;
            return (
              <section
                key={d}
                data-day={d}
                aria-label={`${planDayName(weekStart, d)} görevleri`}
                className={cx(
                  'ui-card flex flex-col min-h-[16rem] min-w-0 p-2.5 gap-2',
                  bugun && 'border-brand ring-2 ring-brand/20',
                  surukle && hedefGun === d && surukle.gun !== d && 'border-dashed border-brand bg-brand-soft/40'
                )}
                data-birak={surukle && hedefGun === d && surukle.gun !== d ? '1' : undefined}
                onDragOver={
                  surukle
                    ? (e) => {
                        if (surukle.gun === d) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (hedefGun !== d) setHedefGun(d);
                      }
                    : undefined
                }
                onDragLeave={surukle ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHedefGun((h) => (h === d ? null : h)); } : undefined}
                onDrop={
                  surukle
                    ? (e) => {
                        e.preventDefault();
                        void birak(d);
                      }
                    : undefined
                }
              >
                <header className="flex items-baseline justify-between gap-2 px-0.5" title={`${planDayName(weekStart, d)} · ${shortDayLabel(date)}`}>
                  <h4 className={cx('text-sm font-bold', bugun ? 'text-brand-fg' : 'text-fg')}>
                    {gunKisa(weekStart, d)} <span className="tabular-nums">{Number(date.slice(8))}</span>
                  </h4>
                  {gunSoru[d] > 0 && <span className="text-2xs font-semibold text-muted tabular-nums">{gunSoru[d]} Soru</span>}
                </header>
                <div className="flex-1 min-h-0 space-y-2">
                  {gunGorev[d].map((g) => {
                    const tasinir = !!onTasi && g.editable && !secim;
                    const sec = secim && g.editable;
                    const on = sec && secili.has(g.key);
                    return (
                      <div
                        key={g.key}
                        data-gorev-kap={g.key}
                        className={cx(
                          'relative rounded-xl',
                          tasinir && 'cursor-grab active:cursor-grabbing',
                          surukle?.key === g.key && 'opacity-40',
                          tasinan === g.key && 'opacity-60 animate-pulse',
                          sec && '[&_[data-edit]]:invisible [&_[data-delete]]:invisible',
                          on && 'ring-2 ring-brand'
                        )}
                        draggable={tasinir}
                        onDragStart={
                          tasinir
                            ? (e) => {
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', g.key);
                                setSurukle({ key: g.key, gun: d });
                              }
                            : undefined
                        }
                        onDragEnd={
                          tasinir
                            ? () => {
                                setSurukle(null);
                                setHedefGun(null);
                              }
                            : undefined
                        }
                        title={tasinir ? 'Başka güne taşımak için tutup sürükleyin' : undefined}
                      >
                        {kart(g.key)}
                        {sec && (
                          <button
                            type="button"
                            data-sec-gorev={g.key}
                            aria-pressed={on}
                            aria-label={`${g.subject} görevini ${on ? 'seçimden çıkar' : 'seç'}`}
                            className="absolute inset-0 w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            onClick={() => degistir(g.key)}
                          >
                            <span
                              className={cx(
                                'absolute top-2 right-2 grid place-items-center w-4 h-4 rounded border',
                                on ? 'bg-brand border-brand text-(--on-fill)' : 'bg-surface border-line-strong'
                              )}
                            >
                              {on && <Check className="w-3 h-3" strokeWidth={3} />}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {surukle && hedefGun === d && surukle.gun !== d && (
                    <div className="grid place-items-center h-12 rounded-xl border border-dashed border-brand text-xs font-semibold text-brand-fg" aria-hidden="true">
                      {planDayName(weekStart, d)} gününe bırak
                    </div>
                  )}
                </div>
                {onEkle && !secim && (
                  <button
                    type="button"
                    id={`plan-add-${d}`}
                    aria-label={`${planDayName(weekStart, d)} gününe görev ekle`}
                    className="ui-btn ui-btn-ghost w-full border border-dashed border-line-strong text-muted hover:border-brand hover:text-brand-fg"
                    onClick={() => onEkle(d)}
                  >
                    <Plus className="w-3.5 h-3.5" /> Görev
                  </button>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <SoruIzgarasi weekStart={weekStart} todayStr={todayStr} gorevler={gorevler} dersler={dersler} dersYetkili={dersYetkili} ekleyebilir={!!onEkle} onSoru={onSoru} gunSoru={gunSoru} toplamSoru={toplamSoru} />
      )}

      {/* Aşama 779: seçim çubuğu (sayfanın altında yapışkan) */}
      {secim && sekme === 'gorev' && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-3 z-20 flex justify-center pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-line-strong bg-surface px-3 py-2 shadow-lg" id="plan-secim-cubugu" role="toolbar" aria-label="Seçilen görevler">
            <strong className="text-sm text-fg tabular-nums mr-1" id="plan-secili-sayi">
              {seciliListe.length}
              <span className="hidden sm:inline"> görev</span> seçili
            </strong>
            {onTopluDuzenle && (
              <button type="button" id="plan-toplu-duzenle" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={!seciliListe.length || isliyor} onClick={() => setDuzenleAcik(true)}>
                <Pencil className="w-3.5 h-3.5" /> Toplu Düzenle
              </button>
            )}
            {onAktar && (
              <button type="button" id="plan-toplu-aktar" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={!seciliListe.length || isliyor} onClick={() => onAktar(seciliListe.map((g) => g.key))}>
                <CalendarPlus className="w-3.5 h-3.5" /> Aktar
              </button>
            )}
            {onTopluSil && (
              <button type="button" id="plan-toplu-sil" className="ui-btn ui-btn-danger ui-btn-sm" disabled={!seciliListe.length || isliyor} onClick={() => setSilOnay(true)}>
                <Trash2 className="w-3.5 h-3.5" /> Sil
              </button>
            )}
            <button type="button" id="plan-secim-kapat" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={secimKapat} aria-label="Seçimi kapat">
              <X className="w-3.5 h-3.5 sm:hidden" />
              <span className="hidden sm:inline">Vazgeç</span>
            </button>
            {hata && (
              <span role="alert" className="basis-full text-xs font-semibold text-danger-fg">
                {hata}
              </span>
            )}
          </div>
        </div>
      )}
      {onTopluSil && (
        <ConfirmDeleteModal
          isOpen={silOnay}
          onClose={() => setSilOnay(false)}
          onConfirm={() => void topluSil()}
          title={`${seciliListe.length} görev silinsin mi?`}
          description="Seçilen görevler plandan kaldırılır. Öğrenciye gönderilmiş planda öğrencinin ekranından da kalkar."
          itemBadge={[...new Set(seciliListe.map((g) => g.subject))].join(', ')}
          confirmButtonText={`${seciliListe.length} Görevi Sil`}
        />
      )}
      {onTopluDuzenle && duzenleAcik && (
        <PlanTopluDuzenle
          weekStart={weekStart}
          gorevler={seciliListe}
          dersler={dersler.filter((d) => dersYetkili(d))}
          onClose={() => setDuzenleAcik(false)}
          onKaydet={async (dg) => {
            await onTopluDuzenle(
              seciliListe.map((g) => g.key),
              dg
            );
            setDuzenleAcik(false);
          }}
        />
      )}
    </div>
  );
}

function SoruIzgarasi({
  weekStart,
  todayStr,
  gorevler,
  dersler,
  dersYetkili,
  ekleyebilir,
  onSoru,
  gunSoru,
  toplamSoru,
}: {
  weekStart: string;
  todayStr: string;
  gorevler: DuzenleyiciGorev[];
  dersler: string[];
  dersYetkili: (s: string) => boolean;
  ekleyebilir: boolean;
  onSoru: Props['onSoru'];
  gunSoru: number[];
  toplamSoru: number;
}) {
  // Satırlar: görevi olan dersler (önce) + öğretmenin dersleri; aynı ders tek satır
  const satirlar: string[] = [];
  for (const s of [...gorevler.map((g) => g.subject), ...dersler]) if (s && !satirlar.some((x) => sk(x) === sk(s))) satirlar.push(s);
  const gunler = Array.from({ length: 7 }, (_, d) => d);

  return (
    <div className="ui-card overflow-x-auto" id="plan-soru-izgara">
      <table className="w-full min-w-[46rem] border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-2xs font-semibold text-muted">
            <th className="text-left font-semibold px-4 py-2.5 border-b border-line w-44">Ders</th>
            {gunler.map((d) => {
              const date = dateOfDay(weekStart, d);
              return (
                <th key={d} className={cx('px-1 py-2.5 border-b border-line text-center font-semibold', date === todayStr && 'text-brand-fg')} title={`${planDayName(weekStart, d)} · ${shortDayLabel(date)}`}>
                  {gunKisa(weekStart, d)} <span className="tabular-nums">{Number(date.slice(8))}</span>
                </th>
              );
            })}
            <th className="px-4 py-2.5 border-b border-line text-right font-semibold w-20">Hafta</th>
          </tr>
        </thead>
        <tbody>
          {satirlar.length === 0 && (
            <tr>
              <td colSpan={9} className="px-4 py-6 text-center text-xs text-muted">
                Ders Yok
              </td>
            </tr>
          )}
          {satirlar.map((s) => {
            const yetkili = dersYetkili(s);
            const hucreler = gunler.map((d) => gorevler.filter((g) => g.day === d && sk(g.subject) === sk(s)));
            const satirTop = hucreler.reduce((a, l) => a + l.reduce((b, g) => b + (g.questionCount || 0), 0), 0);
            return (
              <tr key={s} data-ders={s} className="group">
                <td className="px-4 py-1.5 border-b border-line font-semibold text-fg-2 max-w-44" title={s}>
                  {/* Aşama 637: ders rengi noktası (görev kartı ve Soru Takibi ile aynı renk) */}
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="ders-dolgu w-2 h-2 rounded-full shrink-0" style={dersStil(s)} />
                    <span className="truncate">{s}</span>
                  </span>
                </td>
                {hucreler.map((l, d) => (
                  <td key={d} className="px-1 py-1.5 border-b border-line text-center">
                    <SoruHucresi
                      ders={s}
                      gun={planDayName(weekStart, d)}
                      liste={l}
                      duzenlenir={yetkili && (l.length === 1 ? l[0].editable : l.length === 0 && ekleyebilir)}
                      onKaydet={(n) => onSoru(s, d, n, l.length === 1 ? l[0] : null)}
                    />
                  </td>
                ))}
                <td className="px-4 py-1.5 border-b border-line text-right font-bold tabular-nums text-fg">{satirTop || '–'}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="text-xs">
            <td className="px-4 py-2.5 font-semibold text-muted">Günlük Toplam</td>
            {gunSoru.map((n, d) => (
              <td key={d} className="px-1 py-2.5 text-center font-bold tabular-nums text-fg">
                {n || '–'}
              </td>
            ))}
            <td className="px-4 py-2.5 text-right font-bold tabular-nums text-brand-fg">{toplamSoru}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function SoruHucresi({ ders, gun, liste, duzenlenir, onKaydet }: { ders: string; gun: string; liste: DuzenleyiciGorev[]; duzenlenir: boolean; onKaydet: (n: number) => Promise<void> }) {
  const deger = liste.reduce((a, g) => a + (g.questionCount || 0), 0);
  const [yazi, setYazi] = useState(deger ? String(deger) : '');
  const [kayit, setKayit] = useState(false);
  const [hata, setHata] = useState('');
  const odak = useRef(false);
  useEffect(() => {
    if (!odak.current) setYazi(deger ? String(deger) : '');
  }, [deger]);

  // Birden çok görevi olan hücre (ya da yetkisiz ders) yalnız okunur
  if (!duzenlenir) {
    return (
      <span
        className={cx('inline-flex items-center justify-center w-14 h-8 rounded-lg tabular-nums text-sm', deger ? 'font-semibold text-fg bg-surface-2' : 'text-subtle')}
        title={liste.length > 1 ? `${gun} · ${ders}: ${liste.length} görev — Görevler sekmesinden düzenleyin` : `${gun} · ${ders}`}
        data-serbest="ızgara hücresi (yalnız okunur sayı)"
      >
        {deger || '–'}
      </span>
    );
  }
  const kaydet = async () => {
    odak.current = false;
    const n = Math.max(0, Math.min(2000, parseInt(yazi, 10) || 0));
    if (n === deger) {
      setYazi(deger ? String(deger) : '');
      return;
    }
    setKayit(true);
    setHata('');
    try {
      await onKaydet(n);
    } catch (e: any) {
      setHata(e?.message || 'Kaydedilemedi.');
      setYazi(deger ? String(deger) : '');
    } finally {
      setKayit(false);
    }
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      value={yazi}
      placeholder="–"
      disabled={kayit}
      aria-label={`${gun} ${ders} soru sayısı`}
      title={hata || `${gun} · ${ders}`}
      onFocus={(e) => {
        odak.current = true;
        e.currentTarget.select();
      }}
      onChange={(e) => setYazi(e.target.value.replace(/\D/g, '').slice(0, 4))}
      onBlur={() => void kaydet()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setYazi(deger ? String(deger) : '');
          odak.current = false;
          e.currentTarget.blur();
        }
      }}
      className={cx(
        'w-14 h-8 rounded-lg border bg-surface-2 text-center tabular-nums text-sm font-semibold text-fg placeholder:text-subtle placeholder:font-normal',
        'focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand transition',
        hata ? 'border-danger' : 'border-line',
        kayit && 'opacity-60'
      )}
    />
  );
}
