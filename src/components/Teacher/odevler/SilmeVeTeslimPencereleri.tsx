// Ödevler › ödev silme onayı ve öğrenci teslimini görüntüleme (Aşama 361: ayrı parça)
import { dataService } from '../../../services/dataService';
import { ConfirmDeleteModal } from '../../Common/ConfirmDeleteModal';
import { SubmissionViewModal } from '../SubmissionViewModal';
import { useOdevBaglam } from './useOdevYonetimi';
import { sonTeslimYazisi } from '../../../lib/sonTeslim'; // Aşama 713
import { useEffect, useState } from 'react';
import { storedPathsOf } from '../../../lib/fileStorage';
import { kayitliSonuc } from '../../../lib/odevDurum';

export function SilmeVeTeslimPencereleri() {
  const { homeworks, students, submissions, selectedHomeworkId, setSelectedHomeworkId, setSaveFeedback, showSaveError, homeworkToDelete, setHomeworkToDelete, viewingSubmissionKey, setViewingSubmissionKey } = useOdevBaglam();
  // Aşama 716 (B9-02): silmeden önce ne silineceği sayılarla; Silinenler (sql/716) kuruluysa geri alma süresi
  const [geriAlinir, setGeriAlinir] = useState(false);
  useEffect(() => {
    if (homeworkToDelete) dataService.silinenlerVar().then(setGeriAlinir, () => setGeriAlinir(false));
  }, [homeworkToDelete]);
  const etki = (() => {
    if (!homeworkToDelete) return '';
    const l = submissions.filter((sb) => sb.homeworkId === homeworkToDelete.id);
    const teslim = l.filter((sb) => sb.status === 'on_time' || sb.status === 'late').length;
    const isaret = l.filter((sb) => !!kayitliSonuc(sb)).length;
    const dosya = l.reduce((t, sb) => t + storedPathsOf(sb.resources).length, 0);
    const parca = [teslim && `${teslim} öğrenci teslimi`, isaret && `${isaret} kontrol işareti`, dosya && `${dosya} öğrenci dosyası`].filter(Boolean);
    return parca.length ? `Birlikte silinecek: ${parca.join(', ')}.` : 'Bu ödevde henüz teslim ya da kontrol işareti yok.';
  })();
  return (
    <>
      <ConfirmDeleteModal
        isOpen={!!homeworkToDelete}
        onClose={() => setHomeworkToDelete(null)}
        onConfirm={async () => {
          if (homeworkToDelete) {
            const deletedId = homeworkToDelete.id;
            setHomeworkToDelete(null);
            try {
              await dataService.deleteHomework(deletedId);
              if (selectedHomeworkId === deletedId) {
                setSelectedHomeworkId('');
              }
              setSaveFeedback(geriAlinir ? 'Ödev silindi. 30 gün içinde Silinenler\'den geri alabilirsiniz.' : 'Ödev başarıyla silindi.');
            } catch (err: any) {
              if (!err?.gosterildi) showSaveError(err, 'Ödev silinemedi.'); // Aşama 716 (B9-04): mesaj bir kez
            }
          }
        }}
        title="Ödevi Sil"
        itemBadge={homeworkToDelete ? `${homeworkToDelete.subject} • Son Teslim: ${sonTeslimYazisi(homeworkToDelete.dueDate, { day: '2-digit', month: '2-digit', year: 'numeric' })}` : undefined}
        description={`"${homeworkToDelete?.title}" başlıklı ödevi silmek istediğinize emin misiniz? ${etki} ${geriAlinir ? 'Ödev 30 gün Silinenler\'de durur, bu sürede geri alabilirsiniz.' : 'Bu işlem geri alınamaz.'}`}
        confirmButtonText="Ödevi Sil"
      />
      {/* ÖĞRENCİ TESLİMİNİ GÖRÜNTÜLEME */}
      <SubmissionViewModal
        homework={viewingSubmissionKey ? homeworks.find((h) => h.id === viewingSubmissionKey.homeworkId) || null : null}
        student={viewingSubmissionKey ? students.find((st) => st.id === viewingSubmissionKey.studentId) || null : null}
        submission={
          viewingSubmissionKey
            ? submissions.find(
                (sb) => sb.homeworkId === viewingSubmissionKey.homeworkId && sb.studentId === viewingSubmissionKey.studentId
              ) || null
            : null
        }
        onClose={() => setViewingSubmissionKey(null)}
        yazabilir={(() => {
          // Aşama 712: Ödev kontrolündeki işaretleme yetkisiyle aynı
          const hw = viewingSubmissionKey ? homeworks.find((h) => h.id === viewingSubmissionKey.homeworkId) : undefined;
          return !!hw && (dataService.isMine(hw) || dataService.isHeadAdmin());
        })()}
      />
    </>
  );
}
export default SilmeVeTeslimPencereleri;
