// Aşama 499: Koçluk grubu › öğrenci penceresi › SORU HEDEFİ. Koç, grubundaki öğrenciye (sınıfı başka olsa da) soru hedefi verir.
// Var olan "Soru hedefi ver" penceresi kullanılır (yalnız öğrenciye, e-posta seçeneği yok). Liste yalnız koçun KENDİ verdiği
// hedefleri gösterir; ilerleme öğrencinin kendi ekranındaki hesapla aynıdır (computeTargetDays + öğrencinin soru kayıtları).
// Senkron: hedef değişince (veri konusu 'hedef'), soru kaydı gelince (canlı tablo sinyali) ve pencere açılınca yeniden okunur.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { ClassGroup, Student, StudentQuestionLog, WeeklyQuestionTarget } from '../../../types';
import { dataService } from '../../../services/dataService';
import { koclukSoruKayitlari } from '../../../services/koclukService';
import { computeTargetDays, targetEndDate } from '../../../utils/targetDays';
import { haftaAraligi, kayitAraligi, kisaTarih, kocHedefleri } from '../../../lib/kocluk';
import { trBugun } from '../../../lib/trSaat';
import { lazyNamed } from '../../../lib/lazyLoad';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { cx } from '../../ui/kit';
import { classBtnCls } from '../ogrenciler/ortak';

const WeeklyTargetModal = lazyNamed<React.ComponentProps<typeof import('../WeeklyTargetModal').WeeklyTargetModal>>(() => import('../WeeklyTargetModal'), 'WeeklyTargetModal');
const CANLI = ['question_logs'] as const;

export const KocSoruHedefleri: React.FC<{ grupId: string; ogrenci: Student; siniflar: ClassGroup[] }> = ({ grupId, ogrenci, siniflar }) => {
  const bugun = trBugun();
  const [surum, setSurum] = useState(0);
  useEffect(() => dataService.subscribe(() => setSurum((n) => n + 1), ['hedef']), []);
  const hedefler = useMemo(
    () => kocHedefleri(dataService.getStudentQuestionRecordsInRange(ogrenci.id, '0000-01-01', '9999-12-31'), ogrenci.id, (t) => dataService.isMyQuestionTarget(t), bugun),
    [ogrenci.id, bugun, surum], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ilerleme için öğrencinin soru kayıtları (yalnız hedeflerin aralığı)
  const aralik = useMemo(() => kayitAraligi(hedefler, bugun), [hedefler, bugun]);
  const [kayitlar, setKayitlar] = useState<StudentQuestionLog[] | null>(null);
  const [okumaHata, setOkumaHata] = useState<string | null>(null);
  const istek = useRef(0);
  const canli = useTabloSurumu(CANLI);
  const oku = useCallback(async () => {
    const no = ++istek.current;
    if (!aralik) {
      setKayitlar([]);
      return;
    }
    try {
      const v = await koclukSoruKayitlari(grupId, ogrenci.id, aralik.bas, aralik.bit);
      if (no !== istek.current) return;
      setKayitlar(v);
      setOkumaHata(null);
    } catch (e: any) {
      if (no === istek.current) setOkumaHata(e?.message || 'Soru kayıtları okunamadı.');
    }
  }, [grupId, ogrenci.id, aralik?.bas, aralik?.bit]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void oku();
  }, [oku, canli]);

  const satirlar = useMemo(
    () => hedefler.map((t) => ({ t, d: kayitlar ? computeTargetDays(t, ogrenci.id, kayitlar, bugun) : null })),
    [hedefler, kayitlar, ogrenci.id, bugun],
  );

  const [form, setForm] = useState<{ edit: WeeklyQuestionTarget | null } | null>(null);
  const hafta = useMemo(() => haftaAraligi(bugun, dataService.getStudentWeekStartDay(ogrenci.id)), [bugun, ogrenci.id]);
  const ogrenciler = useMemo(() => [ogrenci], [ogrenci]);

  const sil = async (t: WeeklyQuestionTarget) => {
    if (!t.id) return;
    const tamam = await appConfirm({ title: 'Soru hedefi silinsin mi?', message: 'Hedef öğrencinin ekranından da kalkar. Öğrencinin çözdüğü sorular silinmez.', confirmText: 'Sil', danger: true });
    if (!tamam) return;
    try {
      await dataService.deleteQuestionTargetById(t.id);
      basariBildir('Soru hedefi silindi');
    } catch (e: any) {
      hataBildir('Hedef silinemedi', e?.message);
    }
  };

  return (
    <section aria-label="Soru hedefi">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <h3 className="ui-eyebrow">Verdiğiniz soru hedefleri</h3>
        <button type="button" id="kocluk-soru-hedefi-ver" onClick={() => setForm({ edit: null })} className={classBtnCls('ui-btn-secondary')}>
          <Plus className="w-3.5 h-3.5" aria-hidden /> Hedef ver
        </button>
      </div>
      {okumaHata && <p className="text-xs text-danger-fg mb-1.5">{okumaHata}</p>}
      {hedefler.length === 0 ? (
        <p className="text-xs text-muted">Bu öğrenciye verdiğiniz güncel soru hedefi yok. Hedef, öğrencinin Soru Takibi sayfasında görünür.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
          {satirlar.map(({ t, d }) => {
            const bitti = targetEndDate(t) < bugun;
            const tamam = !!d && d.solved >= d.total;
            return (
              <li key={t.id} className="px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-fg truncate" title={t.subject || 'Tüm dersler'}>
                      {t.subject || 'Tüm dersler'} · {Number(t.targetQuestions ?? t.weeklyTarget) || 0} soru
                    </span>
                    <span className="block text-muted tabular-nums">
                      {kisaTarih(t.weekStartDate || '')} – {kisaTarih(targetEndDate(t))}
                      {bitti ? ' · bitti' : ''}
                    </span>
                  </span>
                  <span className="tabular-nums text-right shrink-0">
                    <span className={cx('block text-sm font-semibold', tamam ? 'text-success-fg' : 'text-fg')}>{d ? `%${d.percent}` : '…'}</span>
                    <span className="block text-muted">{d ? `${d.solved}/${d.total}` : ''}</span>
                  </span>
                  <button type="button" className="ui-btn-mini" onClick={() => setForm({ edit: t })} aria-label="Hedefi düzenle" title="Düzenle">
                    <Pencil className="w-3.5 h-3.5" aria-hidden />
                  </button>
                  <button type="button" className="ui-btn-mini ui-btn-mini-danger" onClick={() => void sil(t)} aria-label="Hedefi sil" title="Sil">
                    <Trash2 className="w-3.5 h-3.5" aria-hidden />
                  </button>
                </div>
                <span className="mt-1.5 block h-1.5 rounded-full bg-surface-3 overflow-hidden" aria-hidden>
                  <span className={cx('block h-full w-full origin-left rounded-full', tamam ? 'bg-success' : 'bg-brand')} style={{ transform: `scaleX(${d ? Math.min(1, d.solved / Math.max(1, d.total)).toFixed(3) : 0})` }} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {form && (
        <WeeklyTargetModal
          open
          onClose={() => setForm(null)}
          students={ogrenciler}
          classes={siniflar}
          editTarget={form.edit}
          presetKind="student"
          presetStudentId={ogrenci.id}
          presetClassId={ogrenci.classId}
          defaultStart={hafta.bas}
          defaultEnd={hafta.bit}
          yalnizOgrenci
          onSaved={() => {
            setForm(null);
            basariBildir('Soru hedefi kaydedildi', 'Öğrencinin Soru Takibi sayfasında görünür.');
          }}
        />
      )}
    </section>
  );
};
export default KocSoruHedefleri;
