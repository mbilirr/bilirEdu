// Aşama 528: Soru Takibi haftalık panosunun dört duvarı. Her duvarın kendi görevi var, aynı bilgi iki duvarda tekrar etmez
// (toplam soru grafikte/dağılımda, günlük hedef tabloda olduğu için o duvarlar kalktı — Mustafa kararı):
// Sınıftaki Yeri = sınıf sırası + kıyas, Zayıf Dersler = doğruluğu düşük dersler + derse hedef ver,
// Çalışma Disiplini = seri + 4 haftalık ısı haritası, Dağılım = ders ders plan ya da ders payları.
import { BookOpen, Flame, Minus, Target, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import type { ReactNode } from 'react';
import { dataService } from '../../../services/dataService';
import { sameSubjectName } from '../../../lib/subjects';
import { useSoruTakibiBaglam } from './useSoruTakibi';

const gunEkle = (ymd: string, n: number) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const gunFarki = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
const yuzde = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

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
const Buyuk = ({ deger, birim, ek }: { deger: ReactNode; birim: string; ek?: ReactNode }) => (
  <div className="flex items-baseline gap-1.5 flex-wrap">
    <span className="text-3xl font-bold text-fg tracking-tight tabular-nums leading-none">{deger}</span>
    <span className="text-xs font-semibold text-muted">{birim}</span>
    {ek && <span className="ml-auto">{ek}</span>}
  </div>
);

export function HaftaKartlari() {
  const { activeStudent, weeklyAnalytics: w, activeLogs, todayIsoStr, planWall, myActiveTarget, handleOpenStudentTargetModal, openNewTarget, classOverviewData } = useSoruTakibiBaglam();
  if (!activeStudent || !w) return null;

  // Günlük toplamlar (seri ve ısı haritası için; yalnız seçili öğrenci)
  const gunToplam = new Map<string, number>();
  for (const l of activeLogs) {
    if (l.studentId !== activeStudent.id) continue;
    gunToplam.set(l.date, (gunToplam.get(l.date) || 0) + (l.totalQuestions || 0));
  }
  const capa = w.endDateStr < todayIsoStr ? w.endDateStr : todayIsoStr; // geçmiş haftada hafta sonu, bu hafta bugün

  // ---- 1. Sınıftaki Yeri: bu haftaki soru sayısıyla sınıf sırası + sınıf ortalaması/en yüksek ile kıyas
  const sinif = classOverviewData;
  const benim = sinif.find((x) => x.student.id === activeStudent.id);
  const sinifVar = !!benim && sinif.length > 1;
  const sira = benim ? 1 + sinif.filter((x) => x.weeklyTotal > benim.weeklyTotal).length : 0;
  const sinifOrt = sinif.length ? Math.round(sinif.reduce((a, x) => a + x.weeklyTotal, 0) / sinif.length) : 0;
  const sinifEnCok = sinif.reduce((m, x) => Math.max(m, x.weeklyTotal), 0);
  const dogruluklar = sinif.filter((x) => x.weeklyTotal > 0 && x.accuracyPercentage > 0).map((x) => x.accuracyPercentage);
  const sinifDogruluk = dogruluklar.length ? Math.round(dogruluklar.reduce((a, x) => a + x, 0) / dogruluklar.length) : 0;
  const dilim = sinifVar ? Math.max(1, Math.round((sira / sinif.length) * 100)) : 0;
  const kiyas = [
    { ad: activeStudent.name.split(' ')[0], n: w.totalQuestions, renk: 'bg-brand', vurgu: true },
    { ad: 'Sınıf Ort.', n: sinifOrt, renk: 'bg-line-strong', vurgu: false },
    { ad: 'En Yüksek', n: sinifEnCok, renk: 'bg-line-strong', vurgu: false },
  ];
  const kiyasMax = Math.max(1, ...kiyas.map((x) => x.n));
  const fark = w.weeklyDifference;

  // ---- 2. Zayıf Dersler: doğruluğu en düşük dersler (yalnız doğru/yanlış girilmiş, en az 5 soru)
  const dersMap = new Map<string, { n: number; d: number; y: number }>();
  for (const day of w.days)
    for (const s of day.subjects) {
      const r = dersMap.get(s.subject) || { n: 0, d: 0, y: 0 };
      r.n += s.count;
      r.d += s.correct || 0;
      r.y += s.wrong || 0;
      dersMap.set(s.subject, r);
    }
  const olculen = [...dersMap.entries()]
    .filter(([, r]) => r.d + r.y >= 5)
    .map(([ad, r]) => ({ ad, ...r, oran: Math.round((r.d / (r.d + r.y)) * 100) }))
    .sort((a, b) => a.oran - b.oran || b.y - a.y);
  const zayif = olculen.slice(0, 3);
  const genelDogruluk = w.totalCorrect + w.totalWrong > 0 ? w.accuracyPercentage : null;
  const benimDerslerim = dataService.getMySubjects(); // null = yönetici, her ders
  const dersBenim = (ad: string) => !benimDerslerim || benimDerslerim.some((x) => sameSubjectName(x, ad));
  const oranRenk = (o: number) => (o >= 75 ? 'bg-success' : o >= 50 ? 'bg-warning' : 'bg-danger');
  const hedefDugme = (
    <button
      type="button"
      onClick={() => handleOpenStudentTargetModal(activeStudent)}
      className="w-7 h-7 rounded-lg bg-brand-soft text-brand-fg flex items-center justify-center hover:bg-brand hover:text-white transition-colors"
      title={myActiveTarget ? 'Hedefimi Düzenle' : 'Hedef Ver'}
      aria-label={myActiveTarget ? 'Hedefimi düzenle' : 'Hedef ver'}
    >
      <Target className="w-4 h-4" />
    </button>
  );

  // ---- 3. Çalışma Disiplini: seri + 4 hafta
  let seri = 0;
  let g = capa;
  if (g === todayIsoStr && !(gunToplam.get(g)! > 0)) g = gunEkle(g, -1); // bugün henüz bitmedi, seriyi bozmaz
  while ((gunToplam.get(g) || 0) > 0 && seri < 400) {
    seri++;
    g = gunEkle(g, -1);
  }
  const izgaraBas = gunEkle(w.startDateStr, -21);
  const izgara = Array.from({ length: 28 }, (_, i) => {
    const ymd = gunEkle(izgaraBas, i);
    return { ymd, n: gunToplam.get(ymd) || 0, gelecek: ymd > capa };
  });
  const izgaraEnCok = izgara.reduce((m, x) => Math.max(m, x.n), 0);
  const calisilan28 = izgara.filter((x) => !x.gelecek && x.n > 0).length;
  const gecen28 = izgara.filter((x) => !x.gelecek).length;
  let sonCalisma = '';
  for (const [ymd, n] of gunToplam) if (n > 0 && ymd <= capa && ymd > sonCalisma) sonCalisma = ymd;
  const sonFark = sonCalisma ? gunFarki(capa, sonCalisma) : -1;
  const sonYazi = !sonCalisma ? 'Kayıt Yok' : sonFark === 0 ? (capa === todayIsoStr ? 'Bugün' : 'Hafta Sonu') : sonFark === 1 && capa === todayIsoStr ? 'Dün' : `${sonFark} Gün Önce`;
  const ton = (n: number) => {
    if (n <= 0 || !izgaraEnCok) return 'bg-surface-2';
    const r = n / izgaraEnCok;
    return r > 0.75 ? 'bg-brand' : r > 0.5 ? 'bg-brand/70' : r > 0.25 ? 'bg-brand/45' : 'bg-brand/25';
  };

  // ---- 4. Dağılım: plan varsa ders ders plan, yoksa ders payları
  const planli = planWall.walls.length > 0;
  const dersler = planli
    ? [...planWall.weekly]
        .map((x) => ({ ad: x.subject, n: x.solved, hedef: x.target, oran: x.target ? Math.min(1, x.solved / x.target) : 1 }))
        .sort((a, b) => a.oran - b.oran || b.hedef - a.hedef)
    : w.subjectBreakdown.map((x) => ({ ad: x.subject, n: x.count, hedef: 0, oran: x.percentage / 100 }));
  const tamamDers = planli ? dersler.filter((x) => x.n >= x.hedef).length : 0;
  const pToplam = planli ? planWall.weekly.reduce((a, x) => a + x.target, 0) : 0;
  const pCozulen = planli ? planWall.weekly.reduce((a, x) => a + Math.min(x.solved, x.target), 0) : 0;
  const GOSTER = 4;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. Sınıftaki Yeri */}
      <Kart
        baslik="Sınıftaki Yeri"
        simge={<Simge><Trophy /></Simge>}
        alt={
          <>
            <span className="inline-flex items-center gap-1" title={`Geçen hafta ${w.previousWeekTotal} soru`}>
              {fark > 0 ? <TrendingUp className="w-3 h-3 text-success-fg" /> : fark < 0 ? <TrendingDown className="w-3 h-3 text-danger-fg" /> : <Minus className="w-3 h-3" />}
              Geçen Haftaya <strong className={`tabular-nums ${fark > 0 ? 'text-success-fg' : fark < 0 ? 'text-danger-fg' : 'text-fg-2'}`}>{fark > 0 ? '+' : ''}{fark}</strong>
            </span>
            {sinifVar && sinifDogruluk > 0 && genelDogruluk !== null && (
              <span className="truncate">
                Doğruluk <strong className={genelDogruluk >= sinifDogruluk ? 'text-success-fg' : 'text-danger-fg'}>%{genelDogruluk}</strong> / %{sinifDogruluk}
              </span>
            )}
          </>
        }
      >
        {sinifVar ? (
          <Buyuk
            deger={`${sira}.`}
            birim={`/ ${sinif.length} Öğrenci`}
            ek={<span className="text-2xs font-semibold text-muted bg-surface-2 px-2 py-0.5 rounded-full tabular-nums">İlk %{dilim}</span>}
          />
        ) : (
          <Buyuk deger={w.totalQuestions} birim="Soru" />
        )}
        <ul className="mt-auto pt-4 space-y-2 text-2xs">
          {(sinifVar ? kiyas : kiyas.slice(0, 1)).map((x) => (
            <li key={x.ad} className="grid grid-cols-[4.5rem_1fr_2.5rem] items-center gap-2">
              <span className={`truncate ${x.vurgu ? 'font-semibold text-fg-2' : 'text-muted'}`}>{x.ad}</span>
              <span className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                <span className={`block h-full rounded-full transition-[width] duration-500 ${x.renk}`} style={{ width: `${Math.round((x.n / kiyasMax) * 100)}%` }} />
              </span>
              <strong className={`text-right tabular-nums ${x.vurgu ? 'text-fg' : 'text-muted'}`}>{x.n}</strong>
            </li>
          ))}
        </ul>
      </Kart>

      {/* 2. Zayıf Dersler */}
      <Kart
        baslik="Zayıf Dersler"
        simge={hedefDugme}
        alt={
          <>
            <span>
              Genel Doğruluk <strong className="text-fg-2 tabular-nums">{genelDogruluk === null ? '—' : `%${genelDogruluk}`}</strong>
            </span>
            {olculen.length > 3 && <span>+{olculen.length - 3} Ders</span>}
          </>
        }
      >
        {zayif.length ? (
          <Buyuk deger={`%${zayif[0].oran}`} birim={zayif[0].ad} />
        ) : (
          <Buyuk deger="—" birim={dersMap.size ? 'Doğru/Yanlış Girilmedi' : 'Bu Hafta Kayıt Yok'} />
        )}
        <ul className="mt-auto pt-4 space-y-2 text-2xs">
          {zayif.map((x) => (
            <li key={x.ad} className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-fg-2">{x.ad}</span>
                <span className="shrink-0 flex items-center gap-1.5 tabular-nums text-muted">
                  <span title={`${x.d} doğru, ${x.y} yanlış`}>
                    <strong className="text-fg">%{x.oran}</strong> · {x.y} Y
                  </span>
                  {dersBenim(x.ad) && (
                    <button
                      type="button"
                      onClick={() => openNewTarget('student', activeStudent.id, activeStudent.classId, x.ad)}
                      className="w-5 h-5 rounded-md text-brand-fg hover:bg-brand-soft flex items-center justify-center"
                      title={`${x.ad} Dersine Hedef Ver`}
                      aria-label={`${x.ad} dersine hedef ver`}
                    >
                      <Target className="w-3 h-3" />
                    </button>
                  )}
                </span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-surface-2 overflow-hidden">
                <div className={`h-full rounded-full transition-[width] duration-500 ${oranRenk(x.oran)}`} style={{ width: `${x.oran}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </Kart>

      {/* 3. Çalışma Disiplini */}
      <Kart
        baslik="Çalışma Disiplini"
        simge={<Simge><Flame /></Simge>}
        alt={
          <>
            <span>
              4 Hafta <strong className="text-fg-2 tabular-nums">{calisilan28}/{gecen28}</strong> Gün
            </span>
            <span className="truncate">
              Son Çalışma <strong className="text-fg-2">{sonYazi}</strong>
            </span>
          </>
        }
      >
        <Buyuk
          deger={seri}
          birim="Gün Art Arda"
          ek={<span className="text-2xs font-semibold text-muted bg-surface-2 px-2 py-0.5 rounded-full tabular-nums">Bu Hafta {w.solvedDaysCount}/7</span>}
        />
        <div className="mt-auto pt-4 grid grid-cols-7 gap-1" role="img" aria-label="Son 4 haftanın çalışma günleri">
          {izgara.map((x) => (
            <span
              key={x.ymd}
              className={`h-3.5 rounded ${x.gelecek ? 'border border-dashed border-line' : ton(x.n)} ${x.ymd >= w.startDateStr && x.ymd <= w.endDateStr ? '' : 'opacity-80'}`}
              title={`${x.ymd.split('-').reverse().join('.')} · ${x.gelecek ? 'Henüz Gelmedi' : `${x.n} Soru`}`}
            />
          ))}
        </div>
      </Kart>

      {/* 4. Dağılım */}
      <Kart
        baslik={planli ? 'Haftalık Soru Dağılımı' : 'Ders Dağılımı'}
        simge={<Simge><BookOpen /></Simge>}
        alt={
          planli ? (
            <>
              <span>
                Plan <strong className="text-fg-2 tabular-nums">{pCozulen}/{pToplam}</strong> · %{yuzde(pCozulen, pToplam)}
              </span>
              {dersler.length > GOSTER && <span>+{dersler.length - GOSTER} Ders</span>}
            </>
          ) : dersler.length > GOSTER ? (
            <span>+{dersler.length - GOSTER} Ders Daha</span>
          ) : undefined
        }
      >
        <div id={planli ? 'teacher-plan-week-summary' : undefined} data-testid={planli ? 'plan-week-summary' : undefined} className="contents">
          {planli ? (
            <Buyuk deger={`${tamamDers}/${dersler.length}`} birim="Ders Tamam" />
          ) : (
            <Buyuk deger={dersler.length} birim="Ders" />
          )}
          <ul className="mt-auto pt-4 space-y-2 text-2xs">
            {dersler.length === 0 && <li className="text-muted">Bu Hafta Kayıt Yok</li>}
            {dersler.slice(0, GOSTER).map((x) => {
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
                    <div className={`h-full rounded-full transition-[width] duration-500 ${ok ? 'bg-success' : 'bg-brand'}`} style={{ width: `${Math.round(x.oran * 100)}%` }} />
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
