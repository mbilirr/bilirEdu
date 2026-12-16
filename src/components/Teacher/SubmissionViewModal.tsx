import React, { useEffect, useState } from 'react';
import { dataService } from '../../services/dataService'; // Aşama 711

import { FileText, Clock, CheckCircle2, AlertTriangle, MessageSquareText, Paperclip } from 'lucide-react';
import { Homework, HomeworkSubmission, Student, HomeworkCheckStatus } from '../../types';
import { HomeworkResourceViewer } from '../Common/HomeworkResourceViewer';
import { Modal } from '../ui/kit'; // Aşama 351: ortak pencere
import { OGRETMEN_KONTROL_NOTLARI, ilkTeslimZamani, ogrenciNotu, kontroldenSonraTeslim, ogrenciTeslimEtti, teslimGuncellendi } from '../../lib/odevTeslimZamani'; // Aşama 708, 711

// Öğretmenin "Yaptı / Eksik ..." işaretlerken otomatik yazılan notlar (öğrencinin yazdığı not değildir).
// Aşama 708: liste ortak dosyada ("Ödev getirilmedi" eksikti)
const TEACHER_CHECK_NOTES = OGRETMEN_KONTROL_NOTLARI;

const CHECK_LABELS: Record<HomeworkCheckStatus, { label: string; cls: string }> = {
  yapti: { label: 'Yaptı', cls: 'bg-success-soft text-success-fg border-success/30' },
  yapmadi: { label: 'Yapmadı', cls: 'bg-danger-soft text-danger-fg border-danger/30' },
  eksik: { label: 'Eksik', cls: 'bg-warning-soft text-warning-fg border-warning/30' },
  izinli: { label: 'İzinli', cls: 'bg-info-soft text-info-fg border-info/30' },
  gelmedi: { label: 'Gelmedi', cls: 'bg-surface-2 text-fg-2 border-line-strong' },
  getirmedi: { label: 'Getirmedi', cls: 'bg-brand-soft text-brand-fg border-brand/30' }, // Aşama 624
};

// Öğrencinin kendi yazdığı not (öğretmenin otomatik notu sayılmaz)
export const getStudentNote = (sub?: HomeworkSubmission | null): string => {
  const note = (sub?.notes || '').trim();
  if (!note) return '';
  return ogrenciNotu(sub); // Aşama 719 (B8-04, B19-06): kural lib/odevTeslimZamani.ts
};

// Öğrencinin teslimle birlikte gönderdiği ek (dosya / bağlantı) sayısı
export const getSubmissionAttachmentCount = (sub?: HomeworkSubmission | null): number => {
  if (!sub) return 0;
  const resources = Array.isArray(sub.resources) ? sub.resources : [];
  const extraLink = sub.attachmentLink && !resources.some((r) => r.url === sub.attachmentLink) ? 1 : 0;
  return resources.length + extraLink;
};

// Öğretmenin bakabileceği bir içerik (not, dosya veya bağlantı) var mı?
// Aşama 711: ayrıntısı henüz inmemiş satırda öğrencinin gerçek teslimine bakılır (708'den beri boş teslim yok)
export const submissionHasContent = (sub?: HomeworkSubmission | null): boolean =>
  !!sub && (sub.ayrintiYok ? ogrenciTeslimEtti(sub) : getSubmissionAttachmentCount(sub) > 0 || getStudentNote(sub) !== '');

const formatDateTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

interface SubmissionViewModalProps {
  homework: Homework | null;
  student: Student | null;
  submission: HomeworkSubmission | null;
  onClose: () => void;
  /** Aşama 712: öğretmen geri bildirim / puan yazabilir (ödevi veren öğretmen ya da başyönetici) */
  yazabilir?: boolean;
}

// Aşama 712 (B13-01): sık kullanılan kısa geri bildirimler (dokunup metne eklenir, değiştirilebilir)
const HAZIR_CUMLELER = ['Emeğine sağlık, çok güzel.', 'Eksik kısımları tamamla.', 'Yanlışlarını düzeltip yeniden getir.', 'Daha özenli yazmalısın.', 'Konuyu yeniden çalış.'];

const GeriBildirimAlani: React.FC<{ homework: Homework; studentId: string; submission: HomeworkSubmission | null; yazabilir: boolean }> = ({
  homework,
  studentId,
  submission,
  yazabilir,
}) => {
  const [metin, setMetin] = useState(submission?.feedback || '');
  const [puan, setPuan] = useState(submission?.score === null || submission?.score === undefined ? '' : String(submission.score));
  const [durum, setDurum] = useState<'' | 'kaydediliyor' | 'kaydedildi' | 'hata'>('');
  const [hata, setHata] = useState('');
  const kayitli = (submission?.feedback || '') !== '' || (submission?.score !== null && submission?.score !== undefined);
  if (!yazabilir) {
    if (!kayitli) return null;
    return (
      <div className="mt-4 p-3 rounded-xl border border-line bg-surface-2 text-sm" id="teslim-geri-bildirim">
        <h4 className="text-xs font-bold text-fg-2 mb-1">Öğretmen geri bildirimi{submission?.score !== null && submission?.score !== undefined ? ` · ${submission.score}/100` : ''}</h4>
        {submission?.feedback && <p className="whitespace-pre-wrap break-words text-fg">{submission.feedback}</p>}
      </div>
    );
  }
  const puanSayi = puan.trim() === '' ? null : Number(puan.replace(',', '.'));
  const puanHatali = puanSayi !== null && (!Number.isFinite(puanSayi) || puanSayi < 0 || puanSayi > 100);
  const degisti = metin.trim() !== (submission?.feedback || '').trim() || puanSayi !== (submission?.score ?? null);
  const kaydet = async () => {
    if (puanHatali) return;
    setDurum('kaydediliyor');
    setHata('');
    try {
      await dataService.odevGeriBildirimKaydet(homework.id, studentId, metin, puanSayi);
      setDurum('kaydedildi');
    } catch (e: any) {
      setDurum('hata');
      setHata(e?.message || 'Kaydedilemedi.');
    }
  };
  return (
    <div className="mt-4 pt-4 border-t border-line" id="teslim-geri-bildirim">
      <label htmlFor="geri-bildirim-metin" className="text-xs font-bold text-fg-2 mb-1.5 flex items-center gap-1.5">
        <MessageSquareText className="w-4 h-4 text-brand-fg" />
        Öğretmen geri bildirimi <span className="font-normal text-subtle">(öğrenci ve veli görür)</span>
      </label>
      <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label="Hazır cümleler">
        {HAZIR_CUMLELER.map((c) => (
          <button
            key={c}
            type="button"
            className="ui-btn ui-btn-secondary ui-btn-sm min-h-9"
            onClick={() => {
              setMetin((m) => (m.trim() ? `${m.trim()} ${c}` : c).slice(0, 500));
              setDurum('');
            }}
          >
            {c}
          </button>
        ))}
      </div>
      <textarea
        id="geri-bildirim-metin"
        value={metin}
        maxLength={500}
        rows={3}
        onChange={(e) => {
          setMetin(e.target.value);
          setDurum('');
        }}
        placeholder="Örn. 3. soruyu yeniden çöz."
        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-base sm:text-sm text-fg"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label htmlFor="geri-bildirim-puan" className="text-xs font-semibold text-fg-2">
          Puan (isteğe bağlı)
        </label>
        <input
          id="geri-bildirim-puan"
          inputMode="decimal"
          value={puan}
          onChange={(e) => {
            setPuan(e.target.value);
            setDurum('');
          }}
          placeholder="0-100"
          aria-invalid={puanHatali || undefined}
          className="w-24 h-10 rounded-xl border border-line bg-surface px-3 text-base sm:text-sm text-fg"
        />
        <span className="text-xs text-subtle">{metin.length}/500</span>
        <button
          type="button"
          id="geri-bildirim-kaydet"
          className="ui-btn ui-btn-primary ui-btn-sm min-h-10 ml-auto"
          disabled={!degisti || puanHatali || durum === 'kaydediliyor'}
          onClick={() => void kaydet()}
        >
          {durum === 'kaydediliyor' ? 'Kaydediliyor…' : 'Geri bildirimi kaydet'}
        </button>
      </div>
      <p className="mt-1 text-xs min-h-4" role="status" aria-live="polite">
        {puanHatali ? <span className="text-danger-fg">Puan 0 ile 100 arasında olmalı.</span> : durum === 'kaydedildi' ? <span className="text-success-fg">Kaydedildi.</span> : durum === 'hata' ? <span className="text-danger-fg">{hata}</span> : null}
      </p>
    </div>
  );
};

export const SubmissionViewModal: React.FC<SubmissionViewModalProps> = ({ homework, student, submission: gelen, onClose, yazabilir = false }) => {
  // Aşama 711 (B21-02): öğretmen cihazında teslimin notu ve dosyaları pencere açılınca okunur
  const [tam, setTam] = useState<HomeworkSubmission | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const eksikId = gelen?.ayrintiYok ? gelen.id : '';
  useEffect(() => {
    setTam(null);
    if (!eksikId) return;
    let iptal = false;
    setYukleniyor(true);
    void dataService.teslimAyrintisiniGetir(eksikId).then((s) => {
      if (iptal) return;
      setTam(s);
      setYukleniyor(false);
    });
    return () => {
      iptal = true;
    };
  }, [eksikId]);
  const submission = gelen?.ayrintiYok ? tam || gelen : gelen;
  const bekliyor = !!gelen?.ayrintiYok && !tam;
  const isOpen = !!homework && (!!submission || !!student); // Aşama 712: teslimi olmayan öğrenciye geri bildirim

// Aşama 191: Esc ile kapanma ortak katmandan (OverlayLayer)

  if (!isOpen || !homework) return null;
  if (!submission) {
    return (
      <Modal
        open
        onClose={onClose}
        size="lg"
        title={student?.name || 'Öğrenci'}
        description={`Öğrenci teslimi · ${student?.studentNumber ? `No: ${student.studentNumber} · ` : ''}${homework.title}`}
        footer={
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary min-w-24">
            Kapat
          </button>
        }
      >
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border bg-surface-2 text-muted border-line">
          Öğrenci sistemden teslim göndermemiş
        </span>
        <GeriBildirimAlani homework={homework} studentId={student!.id} submission={null} yazabilir={yazabilir} />
      </Modal>
    );
  }

  const studentName = student?.name || submission.studentName || 'Öğrenci';
  const note = getStudentNote(submission);
  const resources = Array.isArray(submission.resources) ? submission.resources : [];
  const hasAttachments = getSubmissionAttachmentCount(submission) > 0;
  const isLate = submission.status === 'late';
  const isTeacherOnly = bekliyor ? !ogrenciTeslimEtti(submission) : !note && !hasAttachments;
  const check = submission.checkStatus ? CHECK_LABELS[submission.checkStatus] : null;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={studentName}
      description={`Öğrenci teslimi · ${student?.studentNumber ? `No: ${student.studentNumber} · ` : ''}${homework.title}`}
      footer={
        <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary min-w-24">
          Kapat
        </button>
      }
    >
          {/* Durum rozetleri */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            {isTeacherOnly ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border bg-surface-2 text-muted border-line">
                Öğrenci sistemden teslim göndermemiş
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border ${
                  isLate ? 'bg-warning-soft text-warning-fg border-warning/30' : 'bg-success-soft text-success-fg border-success/30'
                }`}
              >
                {isLate ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {isLate ? 'Geç teslim' : 'Zamanında teslim'}
              </span>
            )}
            {/* Aşama 708: ilk teslim saati (durum buna göre) ve varsa son güncelleme ayrı gösterilir */}
            {!isTeacherOnly && formatDateTime(ilkTeslimZamani(submission) || submission.submittedAt) && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border bg-surface-2 text-muted border-line">
                <Clock className="w-3.5 h-3.5" />
                {teslimGuncellendi(submission) ? 'İlk teslim: ' : ''}
                {formatDateTime(ilkTeslimZamani(submission) || submission.submittedAt)}
              </span>
            )}
            {!isTeacherOnly && teslimGuncellendi(submission) && formatDateTime(submission.submittedAt) && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border bg-surface-2 text-muted border-line">
                Son güncelleme: {formatDateTime(submission.submittedAt)}
              </span>
            )}
            {check && (
              <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border ${check.cls}`}>
                Kontrol: {check.label}
              </span>
            )}
            {kontroldenSonraTeslim(submission) && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border bg-info-soft text-info-fg border-info/30">
                Kontrolden sonra teslim edildi
              </span>
            )}
          </div>

          {/* Öğrenci notu */}
          <div className="mb-4">
            <h4 className="text-xs font-bold text-fg-2 mb-1.5 flex items-center gap-1.5">
              <MessageSquareText className="w-4 h-4 text-brand-fg" />
              Öğrencinin Notu
            </h4>
            {bekliyor ? (
              <p className="text-xs text-subtle italic" id="teslim-ayrinti-yukleniyor">
                {yukleniyor ? 'Yükleniyor…' : 'Teslim ayrıntısı okunamadı; bağlantınızı denetleyip pencereyi yeniden açın.'}
              </p>
            ) : note ? (
              <p className="text-sm text-fg whitespace-pre-wrap break-words bg-surface-2 border border-line rounded-xl p-3">
                {note}
              </p>
            ) : (
              <p className="text-xs text-subtle italic">Not yazılmamış.</p>
            )}
          </div>

          {/* Ekler */}
          <div>
            <h4 className="text-xs font-bold text-fg-2 mb-1.5 flex items-center gap-1.5">
              <Paperclip className="w-4 h-4 text-brand-fg" />
              Gönderilen Dosya ve Bağlantılar
            </h4>
            {bekliyor ? (
              <p className="text-xs text-subtle italic">{yukleniyor ? 'Yükleniyor…' : 'Okunamadı.'}</p>
            ) : hasAttachments ? (
              <div className="bg-fg rounded-xl p-3">
                <HomeworkResourceViewer resources={resources} legacyAttachmentUrl={submission.attachmentLink} />
              </div>
            ) : (
              <p className="text-xs text-subtle italic flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                Dosya veya bağlantı eklenmemiş.
              </p>
            )}
          </div>

          <GeriBildirimAlani
            key={submission.id}
            homework={homework}
            studentId={submission.studentId}
            submission={submission}
            yazabilir={yazabilir}
          />

    </Modal>
  );
};
