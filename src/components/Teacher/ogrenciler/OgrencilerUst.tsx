// Öğrenciler sayfası › başlık ve sekmeler (Aşama 354a: ayrı parça)
// Aşama 438: Kişiler sayfası — idarede Öğretmenler, idare ve zümre başkanında Zümreler sekmesi de var
import { Users, Plus, FileSpreadsheet, Download, ShieldCheck, KeyRound, VenusAndMars } from 'lucide-react';
import { PageHeader } from '../../ui/kit';
import { MoreMenu } from '../../ui/MoreMenu';
import { useOgrenciBaglam } from './useOgrenciYonetimi';
import { altSayfaAdi } from '../../Layout/altSayfalar'; // Aşama 571: alt sayfa adları tek kaynak

// Aşama 448: sekme düğmeleri kaldırıldı (alt sayfalar sol menüde); başlık bulunulan alt sayfanın adı, sayısı yanında

export function OgrencilerUst() {
  const { isAdmin, students, classes, setCredPickOpen, canSendAnyCred, activeTab, kisilerOgretmen, zumrelerAcik, canAddStudents, canAddClasses, setIsAddStudentOpen, setIsExcelModalOpen, setIsExcelUpdateOpen, setIsListExportOpen, setIsExcelClassModalOpen, setEditingStudent, setIsAddClassOpen, setIsGenderFillOpen, genderCounts, resetStudentForm, resetClassForm } = useOgrenciBaglam();
  if (activeTab === 'kocluk') return null; // Aşama 490: Koçluk grupları kendi başlığını çizer
  return (
    <>
      <PageHeader
        icon={Users}
        tone="brand"
        ust="Kişiler"
        title={altSayfaAdi('students', activeTab) || 'Kişiler'}
        sayi={activeTab === 'students' ? students.length : activeTab === 'classes' ? classes.length : undefined}
        description={kisilerOgretmen ? 'Öğrenci, sınıf, öğretmen ve zümreler tek sayfada' : 'Öğrenci hesapları ve sınıflar'}
        actions={
          activeTab === 'teachers' || activeTab === 'zumreler' ? null : activeTab === 'students' ? (
            <>
            {/* Aşama 207: seyrek işlemler "Diğer" menüsünde; yalnız Öğrenci ekle açıkta */}
            <MoreMenu
              id="student-more-btn"
              label="Diğer"
              sheetTitle="Öğrenciler"
              items={[
                {
                  id: 'student-list-export-btn',
                  label: 'Liste al',
                  icon: Download,
                  title: 'Sınıf ya da tüm sınıflar için öğrenci listesini Excel olarak al',
                  onClick: () => setIsListExportOpen(true),
                },
                {
                  id: 'ogrenciler-giris-bilgisi-btn',
                  label: 'Giriş bilgisi gönder',
                  icon: KeyRound,
                  title: 'Sınıf seçip öğrencilere ve/veya velilerine giriş bilgisini SMS / e-posta ile gönder',
                  show: !!canSendAnyCred,
                  onClick: () => setCredPickOpen(true),
                },
                {
                  id: 'student-excel-upload-btn',
                  label: "Excel'den toplu yükle",
                  icon: FileSpreadsheet,
                  title: 'Excel (.xlsx, .xls) veya CSV dosyasından toplu öğrenci ekle',
                  show: !!canAddStudents,
                  onClick: () => setIsExcelModalOpen(true),
                },
                {
                  id: 'student-excel-update-btn',
                  label: 'Excel ile güncelle',
                  icon: FileSpreadsheet,
                  title: "Sistemdeki öğrencilerin bilgilerini Excel'den toplu güncelle (yeni öğrenci eklemez)",
                  show: !!canAddStudents,
                  onClick: () => setIsExcelUpdateOpen(true),
                },
                {
                  /* Aşama 171 */
                  id: 'ogrenci-cinsiyet-doldur-btn',
                  label: genderCounts.none > 0 ? `Cinsiyeti doldur (${genderCounts.none})` : 'Cinsiyeti doldur',
                  icon: VenusAndMars,
                  title: 'Cinsiyeti boş öğrencileri adlarından tahmin edip doldur (kaydetmeden önce kontrol edersiniz)',
                  show: !!canAddStudents,
                  onClick: () => setIsGenderFillOpen(true),
                },
              ]}
            />
            {canAddStudents ? (
                <button
                  type="button"
                  id="student-add-btn"
                  onClick={() => {
                    resetStudentForm();
                    setEditingStudent(null);
                    setIsAddStudentOpen(true);
                  }}
                  className="ui-btn ui-btn-primary w-28"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Öğrenci ekle</span>
                </button>
            ) : isAdmin ? (
              <span className="ui-chip ui-chip-warning py-1.5 px-3 text-xs">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Öğrenci ekleme ve çıkarma yöneticiye aittir
              </span>
            ) : null /* Aşama 605: yönetici olmayan öğretmende aynı bilgi listenin üstündeki şeritte var (iki kez yazılıyordu) */}
            </>
          ) : canAddClasses ? (
            <>
              <button
                type="button"
                onClick={() => setIsExcelClassModalOpen(true)}
                className="ui-btn ui-btn-secondary w-28"
                title="Excel (.xlsx, .xls) veya CSV dosyasından toplu sınıf ekle"
              >
                {/* Aşama 207: iki düğme aynı en ve boy, kısa yazı */}
                <FileSpreadsheet className="w-3.5 h-3.5 text-success-fg" />
                <span>Excel'den</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  resetClassForm();
                  setIsAddClassOpen(true);
                }}
                className="ui-btn ui-btn-primary w-28"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sınıf ekle</span>
              </button>
            </>
          ) : (
            <span className="ui-chip ui-chip-warning py-1.5 px-3 text-xs">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              Sınıf ekleme yetkisi yalnızca yöneticiye aittir
            </span>
          )
        }
      />
    </>
  );
}
export default OgrencilerUst;
