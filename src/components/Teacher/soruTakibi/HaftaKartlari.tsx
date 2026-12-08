// Aşama 528: Soru Takibi haftalık panosunun dört duvarı. Her duvarın kendi görevi var, aynı bilgi iki duvarda tekrar etmez
// (Mustafa kararları: toplam soru grafikte, günlük hedef tabloda, gün gün çalışma grafikte olduğu için o duvarlar kalktı):
// Ders Payları (532) = bu haftaki soruların derslere dağılımı (halka grafik), Yapılmayan Çalışmalar = geçen günlerde yapılmayan plan görevleri / eksik ders soruları,
// Çalışma Disiplini = son 4 haftanın haftalık plan yapılma yüzdesi (mavi yapılan, kırmızı yapılmayan),
// Haftalık Soru Dağılımı = plandaki bütün dersler (plan yoksa boş; ders payları zaten 1. duvarda).
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen, CalendarCheck, Minus, PieChart as PieIcon, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { dersStil } from '../../../lib/dersRenk'; // Aşama 637
import { loadSentPlanItemsInRange, type DatedPlanItem } from '../../../services/studyPlanService';
import { usePlanCanli } from '../../../lib/planCanli';
import { useSoruTakibiBaglam } from './useSoruTakibi';

const gunEkle = (ymd: string, n: number) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const yuzde = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const GUN = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const kisaTarih = (ymd: string) => {
  const [, m, d] = ymd.split('-').map(Number);
  return `${d} ${AY[m - 1]}`;
};
const haftaEtiket = (bas: string, bit: string) => {
  const [, m1, d1] = bas.split('-').map(Number);
  const [, m2, d2] = bit.split('-').map(Number);
  return m1 === m2 ? `${d1}–${d2} ${AY[m2 - 1]}` : `${d1} ${AY[m1 - 1]}–${d2} ${AY[m2 - 1]}`;
};
const gunKisa = (ymd: string) => GUN[new Date(`${ymd}T12:00:00Z`).getUTCDay()];
const gorevYazi = (it: DatedPlanItem) =>
  [it.book, it.note]
    .map((x) => (x || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' – ');

function Kart({ baslik, simge, children, alt }: { baslik: string; simge: ReactNode; children: ReactNode; alt?: ReactNode }) {
  return (
    <section className="bg-surface border border-line rounded-2xl p-5 shadow-sm flex flex-col min-w-0">
      <header className="flex items-center justify-between gap-2 h-7">
        <h4 className="text-xs font-semibold text-muted truncate">{baslik}</h4>
        {simge}
      </header>
      <div className="flex-1 flex flex-col mt-2 min-w-0">{children}</div>
      {alt && <footer className="mt-4 pt-3 border-t border-line flex items-center justify-between gap-2 text-2xs text-muted min-w-0">{alt}</footer>}
    </section>
  );
}
const Simge = ({ children }: { children: ReactNode }) => (
  <span className="w-7 h-7 rounded-lg bg-surface-2 text-fg-2 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4">{children}</span>
);
const Buyuk = ({ deger, birim, ek, ton = 'text-fg' }: { deger: ReactNode; birim: string; ek?: ReactNode; ton?: string }) => (
  <div className="flex items-baseline gap-1.5 flex-wrap">
    <span className={`text-3xl font-bold tracking-tight tabular-nums leading-none ${ton}`}>{deger}</span>
    <span className="text-xs font-semibold text-muted">{birim}</span>
    {ek && <span className="ml-auto">{ek}</span>}
  </div>
);
const Bos = ({ children }: { children: ReactNode }) => <li className="text-muted">{children}</li>;

export function HaftaKartlari() {
  const { activeStudent, weeklyAnalytics: w, todayIsoStr, planWall, gun, myActiveTarget, handleOpenStudentTargetModal } = useSoruTakibiBaglam();

  // Son 4 haftanın gönderilmiş plan görevleri (Çalışma Disiplini + Yapılmayan Çalışmalar; tek okuma)
  const ogrId = activeStudent?.id || '';
  const bas4 = w ? gunEkle(w.startDateStr, -21) : '';
  const son = w?.endDateStr || '';
  const [gorevler, setGorevler] = useState<{ anahtar: string; liste: DatedPlanItem[] }>({ anahtar: '', liste: [] });
  const anahtar = `${ogrId}|${bas4}|${son}`;
  const [tazele, setTazele] = useState(0);
  usePlanCanli(!!ogrId, () => setTazele((n) => n + 1), { studentId: ogrId, yedekMs: 120_000 }); // öğrenci "yaptım" deyince yenilenir
  useEffect(() => {
    if (!ogrId || !bas4 || !son) return;
    let canli = true;
    loadSentPlanItemsInRange(ogrId, bas4, son)
      .then((liste) => canli && setGorevler({ anahtar, liste }))
      .catch(() => canli && setGorevler({ anahtar, liste: [] }));
    return () => {
      canli = false;
    };
  }, [anahtar, ogrId, bas4, son, tazele]);
  const yuklendi = gorevler.anahtar === anahtar;

  if (!activeStudent || !w) return null;
  const capa = w.endDateStr < todayIsoStr ? w.endDateStr : todayIsoStr; // geçmiş haftada hafta sonu, bu hafta bugün

  // ---- 1. Ders Payları (Aşama 532, Mustafa: Sınıftaki Yeri yerine): bu haftaki soruların derslere dağılımı, halka grafik
  const PAY_RENK = [10, 6, 3, 4, 7, 5].map((n) => `var(--seri-${n})`); // Aşama 618: açık/koyu çift seri renkleri (index.css)
  const payDers = w.subjectBreakdown.filter((x) => x.count > 0);
  const paylar = (payDers.length > 6 ? [...payDers.slice(0, 5), { subject: 'Diğer', count: payDers.slice(5).reduce((a, x) => a + x.count, 0), percentage: 0 }] : payDers).map((x, i) => ({
    ad: x.subject,
    n: x.count,
    oran: yuzde(x.count, w.totalQuestions),
    renk: x.subject === 'Diğer' && payDers.length > 6 ? 'var(--color-line-strong)' : PAY_RENK[i % PAY_RENK.length],
  }));
  const fark = w.weeklyDifference;

  // ---- 2. Yapılmayan Çalışmalar: haftanın GEÇEN günlerinde yapılmayan plan görevleri; plan yoksa eksik kalan ders soruları
  const buHaftaGorev = gorevler.liste.filter((it) => it.date >= w.startDateStr && it.date <= w.endDateStr);
  const gecenGorev = buHaftaGorev.filter((it) => it.date < todayIsoStr);
  const yapilmayan = planVarMi(buHaftaGorev)
    ? gecenGorev
        .filter((it) => !it.doneAt)
        .map((it) => ({ anahtar: it.id, gun: it.date, ders: it.subject || 'Genel', yazi: gorevYazi(it) || (it.questionCount ? `${it.questionCount} Soru` : 'Görev') }))
    : w.days
        .filter((d) => d.dateStr < todayIsoStr)
        .flatMap((d) =>
          gun(d.dateStr)
            .dersler.filter((x) => x.solved < x.target)
            .map((x) => ({ anahtar: `${d.dateStr}-${x.subject}`, gun: d.dateStr, ders: x.subject, yazi: `${x.target - x.solved} Soru Eksik` }))
        );
  const gecenSayi = planVarMi(buHaftaGorev) ? gecenGorev.length : w.days.filter((d) => d.dateStr < todayIsoStr && gun(d.dateStr).goal > 0).length;
  const GOSTER = 5;
  const hedefDugme = (
    <button
      type="button"
      data-serbest="kart başlığı simgesi (yanındaki 28 px simgelerle aynı boy)"
      onClick={() => handleOpenStudentTargetModal(activeStudent)}
      className="w-7 h-7 rounded-lg bg-brand-soft text-brand-fg flex items-center justify-center hover:bg-brand hover:text-white transition-colors"
      title={myActiveTarget ? 'Hedefimi Düzenle' : 'Hedef Ver'}
      aria-label={myActiveTarget ? 'Hedefimi düzenle' : 'Hedef ver'}
    >
      <Target className="w-4 h-4" />
    </button>
  );

  // ---- 3. Çalışma Disiplini: son 4 haftanın plan yapılma yüzdesi (bu hafta yalnız bugüne kadarki görevler)
  const haftalar = [0, 1, 2, 3].map((k) => {
    const hb = gunEkle(w.startDateStr, -7 * k);
    const hs = gunEkle(hb, 6);
    const ust = hs < capa ? hs : capa;
    const ici = gorevler.liste.filter((it) => it.date >= hb && it.date <= ust);
    const yapilan = ici.filter((it) => !!it.doneAt).length;
    return { hb, hs, toplam: ici.length, yapilan, oran: yuzde(yapilan, ici.length) };
  });
  const planliHafta = haftalar.filter((h) => h.toplam > 0);
  const t4 = planliHafta.reduce((a, h) => a + h.toplam, 0);
  const y4 = planliHafta.reduce((a, h) => a + h.yapilan, 0);

  // ---- 4. Haftalık Soru Dağılımı: plandaki BÜTÜN dersler (plan yoksa bütün çözülen dersler)
  const planli = planWall.walls.length > 0;
  const dersler = planli
    ? planWall.weekly.map((x) => ({ ad: x.subject, n: x.solved, hedef: x.target, oran: x.target ? Math.min(1, x.solved / x.target) : 1 }))
    : [];
  const tamamDers = planli ? dersler.filter((x) => x.n >= x.hedef).length : 0;
  const pToplam = planli ? planWall.weekly.reduce((a, x) => a + x.target, 0) : 0;
  const pCozulen = planli ? planWall.weekly.reduce((a, x) => a + Math.min(x.solved, x.target), 0) : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. Ders Payları: halka grafik */}
      <Kart
        baslik="Ders Payları"
        simge={<Simge><PieIcon /></Simge>}
        alt={
          <>
            <span className="inline-flex items-center gap-1" title={`Geçen hafta ${w.previousWeekTotal} soru`}>
              {fark > 0 ? <TrendingUp className="w-3 h-3 text-success-fg" /> : fark < 0 ? <TrendingDown className="w-3 h-3 text-danger-fg" /> : <Minus className="w-3 h-3" />}
              Geçen Haftaya{' '}
              <strong className={`tabular-nums ${fark > 0 ? 'text-success-fg' : fark < 0 ? 'text-danger-fg' : 'text-fg-2'}`}>
                {fark > 0 ? '+' : ''}
                {fark}
              </strong>
            </span>
            {paylar.length > 0 && (
              <span className="truncate">
                En Çok <strong className="text-fg-2">{paylar[0].ad}</strong>
              </span>
            )}
          </>
        }
      >
        {paylar.length === 0 ? (
          <Buyuk deger={0} birim="Bu Hafta Soru Yok" ton="text-subtle" />
        ) : (
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <div className="relative w-32 h-32 shrink-0" role="img" aria-label={paylar.map((x) => `${x.ad} yüzde ${x.oran}`).join(', ')}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={paylar} dataKey="n" nameKey="ad" innerRadius="70%" outerRadius="100%" paddingAngle={paylar.length > 1 ? 2 : 0} cornerRadius={4} stroke="none" startAngle={90} endAngle={-270} isAnimationActive>
                    {paylar.map((x) => (
                      <Cell key={x.ad} fill={x.renk} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-bold text-fg tabular-nums leading-none">{w.totalQuestions}</span>
                <span className="text-3xs font-semibold text-muted mt-1">Soru</span>
              </div>
            </div>
            <ul className="flex-1 min-w-0 space-y-1.5 text-2xs">
              {paylar.map((x) => (
                <li key={x.ad} className="grid grid-cols-[0.5rem_1fr_auto] items-center gap-2 min-w-0" title={`${x.ad}: ${x.n} soru (%${x.oran})`}>
                  <span className="w-2 h-2 rounded-full" style={{ background: x.renk }} />
                  <span className="truncate text-fg-2 font-semibold">{x.ad}</span>
                  <span className="tabular-nums text-muted">
                    <strong className="text-fg">%{x.oran}</strong> · {x.n}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Kart>

      {/* 2. Yapılmayan Çalışmalar */}
      <Kart
        baslik="Yapılmayan Çalışmalar"
        simge={hedefDugme}
        alt={
          <>
            <span>
              Geçen Günler <strong className="text-fg-2 tabular-nums">{gecenSayi - (planVarMi(buHaftaGorev) ? yapilmayan.length : 0)}/{gecenSayi}</strong>
              {planVarMi(buHaftaGorev) ? ' Görev' : ''}
            </span>
            {yapilmayan.length > GOSTER && <span>+{yapilmayan.length - GOSTER} Çalışma</span>}
          </>
        }
      >
        {!yuklendi ? (
          <Buyuk deger="…" birim="Yükleniyor" ton="text-subtle" />
        ) : yapilmayan.length ? (
          <Buyuk deger={yapilmayan.length} birim="Yapılmadı" ton="text-danger-fg" />
        ) : (
          <Buyuk deger={0} birim={gecenSayi ? 'Hepsi Yapıldı' : 'Henüz Geçen Gün Yok'} ton={gecenSayi ? 'text-success-fg' : 'text-fg'} />
        )}
        <ul className="mt-auto pt-4 space-y-1.5 text-2xs">
          {yuklendi &&
            yapilmayan.slice(0, GOSTER).map((x) => (
              <li key={x.anahtar} className="grid grid-cols-[2rem_1fr] items-baseline gap-2 min-w-0" title={`${kisaTarih(x.gun)} · ${x.ders} · ${x.yazi}`}>
                <span className="font-semibold text-danger-fg">{gunKisa(x.gun)}</span>
                <span className="truncate">
                  <strong className="text-fg-2">{x.ders}</strong> <span className="text-muted">· {x.yazi}</span>
                </span>
              </li>
            ))}
        </ul>
      </Kart>

      {/* 3. Çalışma Disiplini: son 4 haftanın plan yapılma şeritleri */}
      <Kart
        baslik="Çalışma Disiplini"
        simge={<Simge><CalendarCheck /></Simge>}
        alt={
          <>
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-info" />Yapılan</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-danger" />Yapılmayan</span>
          </>
        }
      >
        {!yuklendi ? (
          <Buyuk deger="…" birim="Yükleniyor" ton="text-subtle" />
        ) : t4 ? (
          <Buyuk deger={`%${yuzde(y4, t4)}`} birim="4 Haftada Plan Yapıldı" />
        ) : (
          <Buyuk deger="—" birim="Son 4 Hafta Plan Yok" />
        )}
        <ul className="mt-auto pt-4 space-y-2.5 text-2xs">
          {haftalar.map((h) => (
            <li key={h.hb} className="grid grid-cols-[2.25rem_1fr_5.5rem] items-center gap-2" title={`${kisaTarih(h.hb)} – ${kisaTarih(h.hs)} · ${h.toplam ? `${h.yapilan}/${h.toplam} Görev Yapıldı` : 'Plan Yok'}`}>
              <strong className="tabular-nums text-fg-2 text-right">{h.toplam ? `%${h.oran}` : '—'}</strong>
              <span className="flex h-2 rounded-full overflow-hidden bg-surface-2">
                {h.toplam > 0 && (
                  <>
                    <span className="bg-info h-full" style={{ width: `${h.oran}%` }} />
                    <span className="bg-danger h-full flex-1" />
                  </>
                )}
              </span>
              <span className="text-muted tabular-nums truncate text-right">{haftaEtiket(h.hb, h.hs)}</span>
            </li>
          ))}
        </ul>
      </Kart>

      {/* 4. Haftalık Soru Dağılımı: bütün dersler */}
      <Kart
        baslik="Haftalık Soru Dağılımı"
        simge={<Simge><BookOpen /></Simge>}
        alt={
          planli ? (
            <span>
              Plan <strong className="text-fg-2 tabular-nums">{pCozulen}/{pToplam}</strong> · %{yuzde(pCozulen, pToplam)}
            </span>
          ) : undefined
        }
      >
        <div id={planli ? 'teacher-plan-week-summary' : undefined} data-testid={planli ? 'plan-week-summary' : undefined} className="contents">
          {planli ? <Buyuk deger={`${tamamDers}/${dersler.length}`} birim="Ders Tamam" /> : <Buyuk deger="—" birim="Bu Hafta Plan Yok" ton="text-subtle" />}
          <ul className="mt-auto pt-4 space-y-2 text-2xs">
            {planli && dersler.length === 0 && <Bos>Bu Hafta Kayıt Yok</Bos>}
            {dersler.map((x) => {
              const ok = planli && x.n >= x.hedef;
              return (
                <li key={x.ad} className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`truncate font-semibold ${ok ? 'text-success-fg' : 'text-fg-2'}`}>{x.ad}</span>
                    <span className="shrink-0 tabular-nums text-muted">
                      {planli ? (
                        <>
                          <strong className={ok ? 'text-success-fg' : 'text-fg'}>{x.n}</strong>/{x.hedef}
                        </>
                      ) : (
                        <>
                          <strong className="text-fg">{x.n}</strong> · %{Math.round(x.oran * 100)}
                        </>
                      )}
                    </span>
                  </div>
                  <div className="mt-1 h-1 rounded-full bg-surface-2 overflow-hidden">
                    {/* Aşama 637: çubuk dersin rengi (daire grafiğiyle aynı); tamamlanan ders yazısı yeşil kalır */}
                    <div className="ders-dolgu h-full w-full rounded-full origin-left transition-transform duration-500" style={{ ...dersStil(x.ad), transform: `scaleX(${Math.min(1, x.oran)})` }} /* Aşama 618: transform */ />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </Kart>
    </div>
  );
}

function planVarMi(liste: DatedPlanItem[]) {
  return liste.length > 0;
}
