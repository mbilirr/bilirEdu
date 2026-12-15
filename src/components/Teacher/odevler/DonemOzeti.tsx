// Aşama 712 (B13-03): Ödev kontrolü › "Dönem özeti": bir sınıfın dönem içindeki ödev sonuçları öğrenci başına ve
// önerilen ödev notu. Yalnız gösterir ve Excel'e (CSV) indirir; not çizelgesine öğretmen kendisi yazar.
import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Modal } from '../../ui/kit';
import type { ClassGroup, Homework, HomeworkSubmission, Student } from '../../../types';
import { DONEM_ADI, ONERI_KURALI, buDonem, donemAraligi, donemOzeti, donemOzetiCsv, type Donem } from '../../../lib/odevDonemOzeti';
import { normalizeSubject } from '../../../lib/subjects';

export const DonemOzeti: React.FC<{
  homeworks: Homework[];
  teslimler: Map<string, HomeworkSubmission>;
  students: Student[];
  classes: ClassGroup[];
  ilkSinif: string;
  ilkDers: string;
  onClose: () => void;
}> = ({ homeworks, teslimler, students, classes, ilkSinif, ilkDers, onClose }) => {
  const [sinif, setSinif] = useState(ilkSinif || classes[0]?.id || '');
  const [donem, setDonem] = useState<Donem>(buDonem());
  const [ders, setDers] = useState(ilkDers);
  const dersler = useMemo(() => Array.from(new Set(homeworks.map((h) => normalizeSubject(h.subject)).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'tr')), [homeworks]);
  const aralik = donemAraligi(donem);
  const sonuc = useMemo(() => {
    const hw = ders ? homeworks.filter((h) => normalizeSubject(h.subject) === ders) : homeworks;
    return donemOzeti(hw, teslimler, students, classes, sinif, aralik);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeworks, teslimler, students, classes, sinif, aralik.bas, aralik.bit, ders]);
  const sinifAd = classes.find((c) => c.id === sinif)?.name || '';
  const indir = () => {
    const blob = new Blob([donemOzetiCsv(sonuc.satirlar)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `odev-ozeti-${sinifAd || 'sinif'}-${DONEM_ADI[donem]}${ders ? `-${ders}` : ''}.csv`.replace(/[\\/:*?"<>|\s]+/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const th = 'px-2 py-2 text-right font-semibold text-fg-2 whitespace-nowrap';
  const td = 'px-2 py-1.5 text-right tabular-nums';
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title="Dönem ödev özeti"
      description={`${sinifAd} · ${DONEM_ADI[donem]}${ders ? ` · ${ders}` : ''} · ${sonuc.odevSayisi} ödev`}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary min-w-24" onClick={onClose}>
            Kapat
          </button>
          <button type="button" id="donem-ozeti-indir" className="ui-btn ui-btn-primary min-w-24" disabled={!sonuc.satirlar.length} onClick={indir}>
            <Download className="w-4 h-4" />
            Excel'e indir
          </button>
        </>
      }
    >
      <div className="flex flex-wrap gap-2 mb-3">
        <select id="donem-ozeti-sinif" aria-label="Sınıf" value={sinif} onChange={(e) => setSinif(e.target.value)} className="ui-field w-auto">
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select id="donem-ozeti-donem" aria-label="Dönem" value={donem} onChange={(e) => setDonem(e.target.value as Donem)} className="ui-field w-auto">
          {(Object.keys(DONEM_ADI) as Donem[]).map((d) => (
            <option key={d} value={d}>
              {DONEM_ADI[d]}
            </option>
          ))}
        </select>
        <select id="donem-ozeti-ders" aria-label="Ders" value={ders} onChange={(e) => setDers(e.target.value)} className="ui-field w-auto">
          <option value="">Tüm dersler</option>
          {dersler.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      {sonuc.odevSayisi === 0 ? (
        <p className="text-sm text-muted py-6 text-center">Bu sınıfa bu dönemde verilmiş ödev yok.</p>
      ) : (
        <div className="overflow-x-auto border border-line rounded-xl">
          <table className="w-full text-xs" id="donem-ozeti-tablo">
            <thead className="bg-surface-2">
              <tr>
                <th className="px-2 py-2 text-left font-semibold text-fg-2">Öğrenci</th>
                <th className={th}>Verilen</th>
                <th className={th}>Yaptı</th>
                <th className={th}>Geç</th>
                <th className={th}>Eksik</th>
                <th className={th}>Yapmadı</th>
                <th className={th}>Gelmedi</th>
                <th className={th}>İzinli</th>
                <th className={th}>İşaretsiz</th>
                <th className={th}>Oran</th>
                <th className={th}>Önerilen not</th>
              </tr>
            </thead>
            <tbody>
              {sonuc.satirlar.map((r) => (
                <tr key={r.ogrenci.id} className="border-t border-line">
                  <td className="px-2 py-1.5 text-left font-medium text-fg whitespace-nowrap">{r.ogrenci.name}</td>
                  <td className={td}>{r.verilen}</td>
                  <td className={`${td} text-success-fg`}>{r.yapti}</td>
                  <td className={td}>{r.gec || ''}</td>
                  <td className={`${td} text-warning-fg`}>{r.eksik || ''}</td>
                  <td className={`${td} text-danger-fg`}>{r.yapmadi || ''}</td>
                  <td className={td}>{r.gelmedi || ''}</td>
                  <td className={td}>{r.izinli || ''}</td>
                  <td className={`${td} text-subtle`}>{r.isaretsiz || ''}</td>
                  <td className={td}>{r.oran === null ? '–' : `%${r.oran}`}</td>
                  <td className={`${td} font-bold text-fg`}>{r.oneri ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-2xs text-subtle">{ONERI_KURALI} Not çizelgesine siz yazarsınız; bu tablo yalnız öneridir.</p>
    </Modal>
  );
};
export default DonemOzeti;
