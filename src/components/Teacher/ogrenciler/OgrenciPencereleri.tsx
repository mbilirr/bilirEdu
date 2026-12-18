// Öğrenciler sayfası › Excel, silme onayı, giriş bilgisi ve şifre pencereleri (Aşama 354a: ayrı parça)
import { Suspense } from 'react';
import { AlertCircle, Key } from 'lucide-react';
import { StudentCredential, StudentAccountResult } from '../../../types';
import { dataService } from '../../../services/dataService';
import { ConfirmDeleteModal } from '../../Common/ConfirmDeleteModal';
import { SilmeEtkisi } from '../../Common/SilmeEtkisi'; // Aşama 662
import { AyrildiSecenegi } from '../../Common/AyrildiSecenegi'; // Aşama 664
import { TOPLU_ONAY } from '../../../lib/silmeOnayi'; // Aşama 683
import { inputCls } from '../FormParts';
import { Modal, cx } from '../../ui/kit';
import { ExcelStudentUploadModal, ExcelStudentUpdateModal, ExcelClassUploadModal, StudentListExportModal, CinsiyetDoldurModal, StudentWelcomeCredentialsModal, CredentialSendModal, StudentCredentialPickModal, Ogrenci360Pencere } from './ortak';
import { useOgrenciBaglam } from './useOgrenciYonetimi';
import { lazyNamed } from '../../../lib/lazyLoad';

const SifreQrBolumu = lazyNamed(() => import('./SifreQrBolumu'), 'SifreQrBolumu'); // Aşama 765

export function OgrenciPencereleri() {
  const { karne360, setKarne360, students, classes, selectedClassFilter, gradeFilter, selectedStudentIds, credSendList, setCredSendList, credPickOpen, setCredPickOpen, credPickStudents, isBulkDeleteModalOpen, setIsBulkDeleteModalOpen, isExcelModalOpen, setIsExcelModalOpen, isExcelUpdateOpen, setIsExcelUpdateOpen, isListExportOpen, setIsListExportOpen, isExcelClassModalOpen, setIsExcelClassModalOpen, everExcelOpen, everExcelUpdateOpen, everExcelClassOpen, studentToDelete, setStudentToDelete, classToDelete, setClassToDelete, credentialsResult, setCredentialsResult, passwordTarget, setPasswordTarget, passwordTargetValue, setPasswordTargetValue, passwordTargetError, isSettingPassword, setStudentSuccessFeedback, isGenderFillOpen, setIsGenderFillOpen, handleConfirmBulkDelete, handleConfirmSetPassword } = useOgrenciBaglam();
  return (
    <>
      {/* Aşama 435: öğrenci 360° karnesi (tek ya da seçilenler) */}
      {karne360 && karne360.length > 0 && (
        <Suspense fallback={null}>
          <Ogrenci360Pencere ogrenciler={karne360} onClose={() => setKarne360(null)} />
        </Suspense>
      )}
      {everExcelOpen && (
        <Suspense fallback={null}>
          <ExcelStudentUploadModal
            isOpen={isExcelModalOpen}
            onClose={() => setIsExcelModalOpen(false)}
            classes={classes}
            existingStudents={students}
            onAccountsCreated={(result: StudentAccountResult) =>
              setCredentialsResult({ credentials: result.created, failures: result.failed, title: "Excel'den Eklenen Öğrenciler" })
            }
          />
        </Suspense>
      )}

      {/* Aşama 49: EXCEL İLE MEVCUT ÖĞRENCİLERİ GÜNCELLEME */}
      {isListExportOpen && (
        <Suspense fallback={null}>
          <StudentListExportModal open={isListExportOpen} onClose={() => setIsListExportOpen(false)} students={students} classes={classes} />
        </Suspense>
      )}
      {/* Aşama 171: cinsiyeti addan doldur */}
      {isGenderFillOpen && (
        <Suspense fallback={null}>
          <CinsiyetDoldurModal
            open
            kind="student"
            onClose={() => setIsGenderFillOpen(false)}
            people={students
              .filter((s) => dataService.canManageStudent(s))
              .map((s) => ({ id: s.id, name: s.name, gender: s.gender, avatar: s.avatar, sub: s.className }))}
            onDone={(msg: string) => setStudentSuccessFeedback(msg)}
          />
        </Suspense>
      )}
      {everExcelUpdateOpen && (
        <Suspense fallback={null}>
          <ExcelStudentUpdateModal
            isOpen={isExcelUpdateOpen}
            onClose={() => setIsExcelUpdateOpen(false)}
            classes={classes}
            students={students}
            initialGrade={gradeFilter}
            initialClassId={selectedClassFilter}
            initialStudentIds={selectedStudentIds}
            onDone={(msg: string) => setStudentSuccessFeedback(msg)}
          />
        </Suspense>
      )}

      {/* EXCEL BULK UPLOAD MODAL - CLASSES */}
      {everExcelClassOpen && (
        <Suspense fallback={null}>
          <ExcelClassUploadModal
            isOpen={isExcelClassModalOpen}
            onClose={() => setIsExcelClassModalOpen(false)}
          />
        </Suspense>
      )}

      {/* CONFIRM DELETE STUDENT MODAL */}
      <ConfirmDeleteModal
        isOpen={!!studentToDelete}
        onClose={() => setStudentToDelete(null)}
        onConfirm={async () => {
          if (studentToDelete) {
            const target = studentToDelete;
            setStudentToDelete(null);
            try {
              await dataService.deleteStudent(target.id);
              setStudentSuccessFeedback(`"${target.name}" ve giriş hesabı sistemden silindi.`);
            } catch (err: any) {
              setStudentSuccessFeedback(`⚠️ "${target.name}" silinemedi: ${err?.message || 'bilinmeyen hata'}`);
            }
          }
        }}
        title="Öğrenciyi Sil"
        itemBadge={studentToDelete ? `${studentToDelete.className} • #${studentToDelete.studentNumber}` : undefined}
        description={`"${studentToDelete?.name}" adlı öğrenciyi ve giriş hesabını sistemden kalıcı olarak silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`}
        confirmButtonText="Kalıcı Olarak Sil"
        onayMetni={studentToDelete?.name} // Aşama 683: ad yazılmadan kalıcı silme açılmaz
      >
        {/* Aşama 683: önce geri alınabilir arşiv seçeneği, sonra silme etkisi */}
        {studentToDelete && <AyrildiSecenegi ids={[studentToDelete.id]} id="ogrenci-ayrildi" onDone={() => setStudentToDelete(null)} />}
        {studentToDelete && <SilmeEtkisi tur="ogrenci" ids={[studentToDelete.id]} id="ogrenci-sil-etki" />}
      </ConfirmDeleteModal>

      {/* CONFIRM BULK DELETE STUDENTS MODAL */}
      <ConfirmDeleteModal
        isOpen={isBulkDeleteModalOpen}
        onClose={() => setIsBulkDeleteModalOpen(false)}
        onConfirm={handleConfirmBulkDelete}
        title="Seçilen Öğrencileri Sil"
        itemBadge={`${selectedStudentIds.length} Öğrenci Seçildi`}
        description={`Seçtiğiniz ${selectedStudentIds.length} öğrenciyi ve giriş hesaplarını sistemden kalıcı olarak silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`}
        confirmButtonText={`${selectedStudentIds.length} Öğrenciyi Kalıcı Sil`}
        isDanger={true}
        onayMetni={TOPLU_ONAY} // Aşama 683
      >
        {isBulkDeleteModalOpen && <AyrildiSecenegi ids={selectedStudentIds} id="ogrenci-toplu-ayrildi" onDone={() => setIsBulkDeleteModalOpen(false)} />}
        {isBulkDeleteModalOpen && <SilmeEtkisi tur="ogrenci" ids={selectedStudentIds} id="ogrenci-toplu-sil-etki" />}
      </ConfirmDeleteModal>

      {/* CONFIRM DELETE CLASS MODAL */}
      <ConfirmDeleteModal
        isOpen={!!classToDelete}
        onClose={() => setClassToDelete(null)}
        onConfirm={async () => {
          if (classToDelete) {
            const target = classToDelete;
            setClassToDelete(null);
            await dataService.deleteClass(target.id);
            setStudentSuccessFeedback(`"${target.name}" sınıfı sistemden başarıyla silindi.`);
          }
        }}
        title="Sınıfı Sil"
        itemBadge={classToDelete?.branch}
        description={`"${classToDelete?.name}" sınıfını silmek istediğinize emin misiniz? Bu sınıfa kayıtlı öğrencilerin sınıf atamaları sıfırlanacaktır.`}
        confirmButtonText="Sınıfı Sil"
      />

      {/* Aşama 142: seçilenlere giriş bilgisi gönder (yeni şifre verilenler kapanınca giriş bilgileri penceresinde görünür) */}
      {credSendList && (
        <Suspense fallback={null}>
          <CredentialSendModal
            open
            onClose={() => setCredSendList(null)}
            students={credSendList}
            allowReset
            onNewCredentials={(creds: StudentCredential[]) => setCredentialsResult({ credentials: creds, failures: [], title: 'Yeni Giriş Bilgileri' })}
          />
        </Suspense>
      )}

      {/* Aşama 151: başlıktaki "Giriş Bilgisi" — sınıf seçimli pencere (sınıf süzgeci seçiliyse o sınıfla açılır) */}
      {credPickOpen && (
        <Suspense fallback={null}>
          <StudentCredentialPickModal
            open
            onClose={() => setCredPickOpen(false)}
            students={credPickStudents}
            initialClassKey={selectedClassFilter}
            onNewCredentials={(creds: StudentCredential[]) => setCredentialsResult({ credentials: creds, failures: [], title: 'Yeni Giriş Bilgileri' })}
          />
        </Suspense>
      )}

      {/* GİRİŞ BİLGİLERİ (hesap açıldıktan / şifre belirlendikten sonra, yalnızca bir kez gösterilir) */}
      {!!credentialsResult && (
        <Suspense fallback={null}>
          <StudentWelcomeCredentialsModal
            isOpen={!!credentialsResult}
            onClose={() => setCredentialsResult(null)}
            credentials={credentialsResult?.credentials || []}
            failures={credentialsResult?.failures || []}
            title={credentialsResult?.title}
          />
        </Suspense>
      )}

      {/* ŞİFRE BELİRLEME PENCERESİ */}
      <Modal
        open={!!passwordTarget}
        onClose={() => setPasswordTarget(null)}
        closeOnBackdrop={false}
        size="sm"
        icon={Key}
        tone="brand"
        title={passwordTarget?.auth_user_id ? 'Yeni Şifre Belirle' : 'Giriş Hesabı Aç'}
        description={passwordTarget ? `${passwordTarget.name} • No: ${passwordTarget.studentNumber || '-'}` : undefined}
        footer={
          <>
            <button type="button" onClick={() => setPasswordTarget(null)} className="ui-btn ui-btn-secondary">
              Vazgeç
            </button>
            <button type="button" onClick={handleConfirmSetPassword} disabled={isSettingPassword} className="ui-btn ui-btn-primary">
              {isSettingPassword ? 'Kaydediliyor...' : passwordTarget?.auth_user_id ? 'Şifreyi Kaydet' : 'Hesabı Aç'}
            </button>
          </>
        }
      >
        {passwordTarget && (
          <div className="space-y-4">
            <p className="text-xs text-muted leading-relaxed">
              {passwordTarget.auth_user_id
                ? 'Öğrencinin eski şifresi geçersiz olur. Öğrenci yeni şifreyle giriş yapınca şifresini değiştirmesi istenir.'
                : 'Bu öğrencinin henüz giriş hesabı yok. Belirlediğiniz şifreyle hesap açılır; öğrenci, öğrenci numarası ve bu şifreyle giriş yapar.'}
            </p>
            {passwordTargetError && (
              <div role="alert" className="p-3 bg-danger-soft rounded-xl text-xs font-semibold text-danger-fg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{passwordTargetError}</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={passwordTargetValue}
                onChange={(e) => setPasswordTargetValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmSetPassword();
                }}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-label="Yeni şifre"
                className={cx(inputCls, 'flex-1 font-mono font-bold tracking-wider')}
                placeholder="En az 6 karakter"
              />
              <button
                type="button"
                onClick={() => setPasswordTargetValue(dataService.generatePassword())}
                className="ui-btn ui-btn-secondary"
              >
                🎲 Üret
              </button>
            </div>
            {/* Aşama 765: hesabı olan öğrencide ikinci yol — QR ile öğrenci şifresini kendisi belirler */}
            {passwordTarget.auth_user_id && (
              <Suspense fallback={null}>
                <SifreQrBolumu key={passwordTarget.id} studentId={passwordTarget.id} ad={passwordTarget.name} />
              </Suspense>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
export default OgrenciPencereleri;
