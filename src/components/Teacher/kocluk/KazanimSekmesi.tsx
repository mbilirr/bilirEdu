// Aşama 535: Koçluk öğrenci dosyası › KAZANIMLAR. Öğrencinin son denemelerindeki her soru kazanımına göre toplanır:
// hangi kazanım kazanıldı, hangisi gelişiyor, hangisi eksik; ders ders ilerleme, deneme deneme sonuç, yükseliyor/düşüyor.
// HESAP TEK YERDE: Deneme Analizi › öğrenci karnesindeki "Kazanım takibi" ve "Çalışma planı" görünümleri (KarneIleri)
// aynen kullanılır; iki ekran asla farklı sonuç göstermez. Veri sql/535'ten (518b ortak öğrenci kuralıyla, yalnız bu öğrenci).
// Koç (plan yazabilen) önerilen kazanımları tek tuşla öğrencinin haftalık planına aktarır (Deneme'deki PlanaAktarModal).
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Segmented } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { lazyNamed } from '../../../lib/lazyLoad';
import { examFromRowBase, listKazanimlar, resultFromRow, type BankRow, type DenemeExam, type DenemeResult } from '../../../services/denemeService';
import { koclukOgrenciKazanim } from '../../../services/koclukService';
import { kisaTarih } from '../../../lib/kocluk';
import { CalismaPlaniView, KazanimTakipView } from '../../Deneme/KarneIleri';
import type { StudySuggestion } from '../../../lib/deneme/kazanimKarne';
import type { Student } from '../../../types';

const PlanaAktarModal = lazyNamed<React.ComponentProps<typeof import('../../Deneme/PlanaAktarModal').PlanaAktarModal>>(() => import('../../Deneme/PlanaAktarModal'), 'PlanaAktarModal');

type Gorunum = 'takip' | 'oneri';

export const KazanimSekmesi: React.FC<{ grupId: string; ogrenciId: string; planOgrenci?: Student | null; surum?: number }> = ({ grupId, ogrenciId, planOgrenci = null, surum = 0 }) => {
  const [veri, setVeri] = useState<{ acik: boolean; exams: DenemeExam[]; results: DenemeResult[] } | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [gorunum, setGorunum] = useState<Gorunum>('takip');
  const [aktar, setAktar] = useState<StudySuggestion[] | null>(null);
  const istek = useRef(0);
  // kazanım bankası (MEB kazanımları, kişisel bilgi yok): "Henüz sorulmadı" kazanımlar da görünsün; öğrenci sayfasındaki gibi
  const [bank, setBank] = useState<BankRow[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    listKazanimlar()
      .then((b) => alive && setBank(b))
      .catch(() => alive && setBank(null));
    return () => {
      alive = false;
    };
  }, []);

  const oku = useCallback(async () => {
    const no = ++istek.current;
    try {
      const v = await koclukOgrenciKazanim(grupId, ogrenciId);
      if (no !== istek.current) return;
      setVeri({ acik: v.acik, exams: v.sinavlar.map(examFromRowBase), results: v.sonuclar.map(resultFromRow) });
      setHata(null);
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Kazanımlar okunamadı.');
    }
  }, [grupId, ogrenciId]);
  useEffect(() => {
    setVeri(null);
    void oku();
  }, [oku]);
  // canlı: öğrenci dosyası yenilenince (yeni deneme sonucu) kazanımlar da yenilenir
  const ilk = useRef(true);
  useEffect(() => {
    if (ilk.current) {
      ilk.current = false;
      return;
    }
    void oku();
  }, [surum]); // eslint-disable-line react-hooks/exhaustive-deps

  const aralik = useMemo(() => {
    const ex = veri?.exams || [];
    if (!ex.length) return '';
    const a = kisaTarih(ex[0].examDate);
    const b = kisaTarih(ex[ex.length - 1].examDate);
    return ex.length === 1 ? a : `${a} – ${b}`;
  }, [veri]);

  if (hata && !veri) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!veri) return <Yukleniyor satir={4} />;
  if (!veri.acik) return <p className="py-6 text-center text-xs text-muted">Deneme bölümü kurumunuzda kapalı.</p>;
  if (!veri.exams.length) return <p className="py-6 text-center text-xs text-muted">Bu öğrencinin kazanım analizi yapılabilecek denemesi yok.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented<Gorunum>
          size="sm"
          value={gorunum}
          onChange={setGorunum}
          items={[
            { value: 'takip', label: 'Kazanım durumu', id: 'kocluk-kazanim-takip' },
            { value: 'oneri', label: 'Çalışma önerisi', id: 'kocluk-kazanim-oneri' },
          ]}
        />
        <p className="text-xs text-muted tabular-nums">
          Son {veri.exams.length} deneme · {aralik}
        </p>
      </div>
      {/* Aşama 628: deneme karnesi parçaları B alanında */}
      {gorunum === 'takip' ? (
        <div className="karne-b">
          <KazanimTakipView exams={veri.exams} results={veri.results} bank={bank} bankLoading={bank === undefined} />
        </div>
      ) : (
        <>
          <div className="karne-b">
            <CalismaPlaniView exams={veri.exams} results={veri.results} editable={!!planOgrenci} onTransfer={planOgrenci ? (l) => setAktar(l) : undefined} />
          </div>
          {!planOgrenci && <p className="text-xs text-muted">Önerileri öğrencinin haftalık planına grubun koçu aktarır.</p>}
        </>
      )}
      {planOgrenci && aktar && (
        <Suspense fallback={null}>
          <PlanaAktarModal open={!!aktar} onClose={() => setAktar(null)} student={planOgrenci} suggestions={aktar} />
        </Suspense>
      )}
    </div>
  );
};
export default KazanimSekmesi;
