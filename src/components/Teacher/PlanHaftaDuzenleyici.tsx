// Aşama 531: haftalık plan düzenleyicisi (öğrenci ve sınıf görünümü ortak) — taslak "haftalik-plan-v1".
//  * Görevler: haftanın 7 günü yan yana (geniş ekranda tek satır), gün başlığında o günün soru toplamı, dipte "+ Görev".
//  * Soru Hedefi: ders × gün ızgarası. Sayılar GÖREVLERİN soru sayısıdır (tek kaynak): hücreye yazınca o gün o dersin
//    görevi güncellenir; görev yoksa yalnız soru sayılı bir görev eklenir; birden çok görevi olan hücre görevlerden düzenlenir.
//    Gönderilmiş planda değişiklik öğrencinin soru hedefine her zamanki eşitlemeyle (planToTarget) işlenir.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ListChecks, Plus, Target } from 'lucide-react';
import { cx, Segmented } from '../ui/kit';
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
}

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
}

const GUN_KISA: Record<string, string> = { Pazartesi: 'Pzt', Salı: 'Sal', Çarşamba: 'Çar', Perşembe: 'Per', Cuma: 'Cum', Cumartesi: 'Cmt', Pazar: 'Paz' };
const gunKisa = (ws: string, d: number) => GUN_KISA[planDayName(ws, d)] || planDayName(ws, d).slice(0, 3);
const sk = (s: string) => normalizeSubject(s).toLocaleLowerCase('tr-TR');

export function PlanHaftaDuzenleyici({ weekStart, todayStr, loading, gorevler, kart, onEkle, dersler, dersYetkili, onSoru }: Props) {
  const [sekme, setSekme] = useState<'gorev' | 'soru'>('gorev');
  const gunler = Array.from({ length: 7 }, (_, d) => d);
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
        <span className="ml-auto text-xs text-muted tabular-nums" id="plan-ozet">
          <strong className="text-fg">{gorevler.length}</strong> Görev · <strong className="text-fg">{toplamSoru}</strong> Soru
        </span>
      </div>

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
                className={cx('ui-card flex flex-col min-h-[16rem] min-w-0 p-2.5 gap-2', bugun && 'border-brand ring-2 ring-brand/20')}
              >
                <header className="flex items-baseline justify-between gap-2 px-0.5" title={`${planDayName(weekStart, d)} · ${shortDayLabel(date)}`}>
                  <h4 className={cx('text-sm font-bold', bugun ? 'text-brand-fg' : 'text-fg')}>
                    {gunKisa(weekStart, d)} <span className="tabular-nums">{Number(date.slice(8))}</span>
                  </h4>
                  {gunSoru[d] > 0 && <span className="text-2xs font-semibold text-muted tabular-nums">{gunSoru[d]} Soru</span>}
                </header>
                <div className="flex-1 min-h-0 space-y-2">
                  {gunGorev[d].map((g) => (
                    <div key={g.key}>{kart(g.key)}</div>
                  ))}
                </div>
                {onEkle && (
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
