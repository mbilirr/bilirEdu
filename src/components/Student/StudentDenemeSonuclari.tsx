import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { EmptyState, PageHeader, Segmented } from '../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../ui/Durum'; // Aşama 305
import type { Student } from '../../types';
import { useHistoryState } from '../../lib/useHistoryState'; // Aşama 448
import { getTarget, isSetupError, listKazanimlar, loadMyDenemeler, type BankRow, type DenemeExam, type DenemeResult } from '../../services/denemeService';
import { useDenemeSurumu } from '../../lib/denemeCanli'; // Aşama 349c
import { siraGizle } from '../../lib/deneme/karneDetay';
import { denemeSiraGoster } from '../../services/denemeSiraAyar'; // Aşama 704
import { SCOPES, pickScope, scopeLabel, type ScopeKey } from '../../lib/deneme/karneModel';
import { buildStudentKarne, ogrenciKapsami } from '../../lib/deneme/karneBuilder'; // Aşama 502b: tek karne üreticisi
import { KatilmadigiNot } from '../Deneme/KatilmadigiNot';
import { priorityKarne } from '../../lib/deneme/veliKurumKarne';
import { OncelikKarneView } from '../Deneme/VeliKurumKarneleri';
import { downloadKarnePdf } from '../../lib/deneme/karnePdf';
import { StudentKarneView } from '../Deneme/KarneViews';
import { CalismaPlaniView, KARNE_TURLERI, KazanimTakipView, type KarneTur } from '../Deneme/KarneIleri';

// ============================================================================
// Öğrenci: Deneme Sonuçlarım (Aşama 47)
// Öğrenci yalnızca öğretmeninin "öğrencilere açtığı" denemelerdeki KENDİ sonucunu görür
// (veritabanı kuralı: 38 numaralı SQL). Başka öğrencilerin sonuçları hiçbir zaman gelmez;
// sınıf ortalaması ve sıralaması yalnızca sayı olarak görünür.
// ============================================================================

export const StudentDenemeSonuclari: React.FC<{ currentStudent: Student }> = ({ currentStudent }) => {
  const [exams, setExams] = useState<DenemeExam[]>([]);
  const [results, setResults] = useState<DenemeResult[]>([]);
  const [target, setTarget] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<ScopeKey>('all');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [detailExamId, setDetailExamId] = useState(''); // Aşama 50: ayrıntılı karnesi görülen deneme
  // Aşama 54: birleştirilmiş / kazanım takip / çalışma planı · Aşama 448: tür sol menüden seçilir (sayfadaki düğmeler kaldırıldı)
  const [turHam] = useHistoryState<KarneTur>('ogr.deneme.tur', 'genel');
  const tur: KarneTur = KARNE_TURLERI.some((t) => t.value === turHam && t.value !== 'veli') ? turHam : 'genel';
  const [bank, setBank] = useState<BankRow[] | null | undefined>(undefined);

  // Aşama 54: "Henüz sorulmadı" için kazanım bankası (okunamazsa yalnızca sorulan kazanımlar gösterilir)
  useEffect(() => {
    if (tur !== 'kazanim' || bank !== undefined) return;
    let alive = true;
    listKazanimlar()
      .then((b) => alive && setBank(b))
      .catch(() => alive && setBank(null));
    return () => {
      alive = false;
    };
  }, [tur, bank]);

  // Aşama 305: "Tekrar dene" okumayı yeniden başlatır
  const [deneme, setDeneme] = useState(0);
  const denemeSurum = useDenemeSurumu(true); // Aşama 349c: deneme değişince yeniden okunur
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await loadMyDenemeler({ anahtar: currentStudent.id, yenile: denemeSurum > 0 || deneme > 0 }); // Aşama 633: oturum içi önbellek; sinyal ve Tekrar dene tazeler
        // Aşama 704: kurum sırayı öğrenciye göstermiyorsa sıra yerine sınıf ortalamasına göre fark ve yüzdelik (okunamazsa bugünkü gibi)
        const [tg, goster] = await Promise.all([getTarget(currentStudent.id).catch(() => null), denemeSiraGoster().catch(() => true)]);
        if (!alive) return;
        const mine = r.results.filter((x) => x.studentId === currentStudent.id);
        setExams(r.exams);
        setResults(goster === false ? siraGizle(mine) : mine);
        setTarget(tg);
      } catch (e: any) {
        if (alive) setError(isSetupError(e) ? null : e?.message || 'Deneme sonuçların yüklenemedi.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [currentStudent.id, deneme, denemeSurum]);

  const scoped = useMemo(() => pickScope(exams, scope, (e) => picked.has(e.id)), [exams, scope, picked]);
  // Aşama 502b: girdiği denemeler + sondaki not (öğretmenin aldığı karneyle aynı kural)
  const kapsam = useMemo(() => ogrenciKapsami(scoped, results, currentStudent.id), [scoped, results, currentStudent.id]);

  const onPdf = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Aşama 502b: PDF öğretmenin aldığı karneyle aynı üreticiden (girmediği denemeler atlanır, sonda not)
      const k = buildStudentKarne(
        { tur, exams: scoped, scopeLabel: scopeLabel(scope), bank: bank ?? null },
        { id: currentStudent.id, name: currentStudent.name, className: currentStudent.className || '', no: currentStudent.studentNumber },
        results,
        { target, detailExamId }
      );
      if (k) await downloadKarnePdf(k.blocks, k.footer, k.file, k.orientation);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4" id="student-deneme">
      <PageHeader
        icon={BarChart3}
        tone="brand"
        ust="Deneme sonuçlarım"
        title={KARNE_TURLERI.find((t) => t.value === tur)?.label || 'Deneme sonuçlarım'}
        description="Deneme puanların, ders netlerin ve konu analizin"
        actions={
          results.length > 0 ? (
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" disabled={busy} onClick={() => void onPdf()}>
              <Download /> {busy ? 'Hazırlanıyor…' : 'Karnemi indir (PDF)'}
            </button>
          ) : undefined
        }
      />
      {loading ? (
        <Yukleniyor satir={4} />
      ) : error ? (
        <YuklemeHatasi
          mesaj={error}
          onTekrar={() => {
            setError(null);
            setLoading(true);
            setDeneme((n) => n + 1);
          }}
        />
      ) : !results.length ? (
        <div className="ui-card ui-card-pad">
          <EmptyState icon={BarChart3} title="Henüz deneme sonucun yok" description="Öğretmenin deneme sonuçlarını açtığında burada göreceksin." />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={scope} onChange={(v) => setScope(v)} size="sm" items={SCOPES} />
          </div>
          {scope === 'custom' && (
            <div className="flex flex-wrap gap-1.5">
              {exams.map((e) => {
                const on = picked.has(e.id);
                return (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setPicked((cur) => {
                        const n = new Set(cur);
                        if (on) n.delete(e.id);
                        else n.add(e.id);
                        return n;
                      })
                    }
                    className={`ui-chip cursor-pointer border ${on ? 'ui-chip-brand border-brand/30' : 'ui-chip-neutral border-line'}`}
                  >
                    {e.name}
                  </button>
                );
              })}
            </div>
          )}
          {/* Aşama 628: karne B alanında */}
          <div className="karne-b space-y-3">
          {tur === 'kazanim' ? (
            <KazanimTakipView exams={scoped} results={kapsam.results} bank={bank} bankLoading={bank === undefined} />
          ) : tur === 'plan' ? (
            <CalismaPlaniView exams={scoped} results={kapsam.results} />
          ) : tur === 'oncelik' ? (
            <OncelikKarneView pk={priorityKarne(scoped, kapsam.results)} />
          ) : (
          <StudentKarneView
            exams={scoped}
            results={kapsam.results}
            target={target}
            studentName={currentStudent.name}
            className={currentStudent.className || ''}
            detailExamId={detailExamId}
            onDetailExamChange={setDetailExamId}
          />
          )}
          </div>
          <KatilmadigiNot not={kapsam.not} />
        </>
      )}
    </div>
  );
};
