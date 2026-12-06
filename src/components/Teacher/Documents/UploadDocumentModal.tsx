import React, { useState, useRef, useMemo, useEffect } from 'react';
import { Upload, FileText, FileSpreadsheet, AlertCircle, Save } from 'lucide-react';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import confetti from 'canvas-confetti';
import { TeacherDocument, DocumentCategory } from '../../../types';
import { sanitizeHtml } from '../../../lib/sanitizeHtml';
import { ALL_SUBJECTS } from '../../../lib/subjects';
import { MAX_UPLOAD_BYTES, dosyaSiniriMesaji, formatBytes } from '../../../lib/fileStorage';
import { useDosyaSiniri } from '../../../lib/dosyaSiniri'; // Aşama 560
import { pdfKapakUret, type Kapak } from '../../../lib/belgeKapak';
import { Modal } from '../../ui/kit';
import { SelectBox, inputCls } from '../FormParts';

// ============================================================================
// Aşama 450: SADE YÜKLEME — yalnız Dosya, Başlık, Klasör, Branş, Sınıf düzeyi (Mustafa onaylı).
//  • Eğitim yılı yükleme tarihinden, kademe sınıf düzeyinden kendiliğinden yazılır; etiketler ders + klasör + sınıf.
//  • PDF seçilince ilk sayfası kapak olarak hemen hazırlanır (tarayıcıda, ~20 KB); kapak olmasa da belge kaydedilir.
//  • Word ve Excel önizlemesi bugünkü gibi yüklerken hazırlanır.
// ============================================================================
const SINIFLAR = ['5. Sınıf', '6. Sınıf', '7. Sınıf', '8. Sınıf', '9. Sınıf', '10. Sınıf', '11. Sınıf', '12. Sınıf'];
const KLASORLER: Array<{ value: DocumentCategory; label: string }> = [
  { value: 'yearly_plan', label: 'Yıllık planlar' },
  { value: 'weekly_plan', label: 'Haftalık planlar' },
  { value: 'sample_exam', label: 'Örnek yazılılar' },
  { value: 'meeting_minutes', label: 'Zümre tutanakları' },
  { value: 'curriculum', label: 'Müfredat ve kazanım' },
];
const egitimYili = (t = new Date()) => (t.getMonth() >= 8 ? `${t.getFullYear()}-${t.getFullYear() + 1}` : `${t.getFullYear() - 1}-${t.getFullYear()}`);
const kademe = (sinif: string): 'Ortaokul' | 'Lise' | 'Diğer' => {
  const n = parseInt(sinif, 10);
  return n >= 5 && n <= 8 ? 'Ortaokul' : n >= 9 && n <= 12 ? 'Lise' : 'Diğer';
};

interface UploadDocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
  // Belge bilgileri, dosya ve (PDF ise) kapak; kayıt bitene kadar beklenir, hata olursa pencere açık kalır
  onUploadSuccess: (newDoc: Omit<TeacherDocument, 'id' | 'uploadedAt'>, file: File, kapak?: Kapak | null) => Promise<void>;
  defaultSubject?: string;
  defaultCategory?: DocumentCategory;
}

// Pencere kapalıyken içerik bileşeni hiç kurulmaz; böylece React hook'ları her render'da aynı sırada çalışır.
export const UploadDocumentModal: React.FC<UploadDocumentModalProps> = (props) => {
  if (!props.isOpen) return null;
  return <UploadDocumentModalContent {...props} />;
};

const UploadDocumentModalContent: React.FC<UploadDocumentModalProps> = ({ isOpen, onClose, onUploadSuccess, defaultSubject, defaultCategory }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sinirMb = useDosyaSiniri(); // Aşama 560: kuruma verilen belge boyutu
  const initialSubject = defaultSubject && defaultSubject !== 'all' ? defaultSubject : '';
  const dersler = useMemo(() => (initialSubject && !ALL_SUBJECTS.includes(initialSubject) ? [initialSubject, ...ALL_SUBJECTS] : ALL_SUBJECTS), [initialSubject]);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory | ''>(() => (defaultCategory && KLASORLER.some((k) => k.value === defaultCategory) ? defaultCategory : ''));
  const [subject, setSubject] = useState(initialSubject);
  const [gradeLevel, setGradeLevel] = useState('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileFormat, setFileFormat] = useState<'pdf' | 'docx' | 'xlsx'>('pdf');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Kapak (yalnız PDF): seçilir seçilmez hazırlanır
  const [kapak, setKapak] = useState<Kapak | null>(null);
  const [kapakDurum, setKapakDurum] = useState<'yok' | 'hazirlaniyor' | 'hazir'>('yok');
  const kapakUrl = useMemo(() => (kapak ? URL.createObjectURL(kapak.blob) : null), [kapak]);
  useEffect(() => () => {
    if (kapakUrl) URL.revokeObjectURL(kapakUrl);
  }, [kapakUrl]);
  const kapakIs = useRef(0);

  const handleProcessFile = (file: File) => {
    setErrorMsg(null);
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['pdf', 'docx', 'xlsx', 'xls', 'doc'].includes(ext)) {
      setErrorMsg('Lütfen yalnız .pdf, .docx veya .xlsx/.xls uzantılı belge yükleyin.');
      return;
    }
    if (file.size > sinirMb * 1024 * 1024) {
      setErrorMsg(dosyaSiniriMesaji(sinirMb));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const detectedFormat: 'pdf' | 'docx' | 'xlsx' = ext === 'pdf' ? 'pdf' : ['xlsx', 'xls'].includes(ext) ? 'xlsx' : 'docx';
    setFileFormat(detectedFormat);
    setSelectedFile(file);
    if (!title) {
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
      setTitle(cleanName.charAt(0).toLocaleUpperCase('tr-TR') + cleanName.slice(1));
    }
    setKapak(null);
    const is = ++kapakIs.current;
    if (detectedFormat === 'pdf') {
      setKapakDurum('hazirlaniyor');
      void pdfKapakUret(file).then((k) => {
        if (is !== kapakIs.current) return;
        setKapak(k);
        setKapakDurum(k ? 'hazir' : 'yok');
      });
    } else setKapakDurum('yok');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return setErrorMsg('Lütfen yüklenecek bir belge seçin.');
    if (!title.trim()) return setErrorMsg('Lütfen belge için bir başlık girin.');
    if (!category) return setErrorMsg('Lütfen klasör seçiniz.');
    if (!subject) return setErrorMsg('Lütfen branş seçiniz.');
    if (!gradeLevel) return setErrorMsg('Lütfen sınıf düzeyi seçiniz.');

    setIsProcessing(true);
    setErrorMsg(null);
    try {
      // Aşama 560: 10 MB'tan büyük Word/Excel'de önizleme üretilmez (kayıt satırı şişmez, telefon kasmaz);
      // belge arşivde indirilerek açılır.
      const onizle = selectedFile.size <= MAX_UPLOAD_BYTES && fileFormat !== 'pdf';
      const arrayBuffer = onizle ? await selectedFile.arrayBuffer() : new ArrayBuffer(0);
      let htmlPreview: string | undefined;
      let tableSheets: Array<{ name: string; rows: Array<Array<string | number>> }> | undefined;
      if (onizle && fileFormat === 'xlsx') {
        try {
          const workbook = XLSX.read(arrayBuffer, { type: 'array' });
          tableSheets = workbook.SheetNames.map((sheetName) => ({
            name: sheetName,
            rows: XLSX.utils.sheet_to_json<Array<string | number>>(workbook.Sheets[sheetName], { header: 1, defval: '' }) as Array<Array<string | number>>,
          }));
        } catch (err) {
          console.warn('Excel parse error:', err);
        }
      }
      if (onizle && fileFormat === 'docx') {
        try {
          // GÜVENLİK: Word'den üretilen HTML kaydedilmeden önce temizlenir
          htmlPreview = sanitizeHtml((await mammoth.convertToHtml({ arrayBuffer })).value);
        } catch (err) {
          console.warn('Mammoth docx parse error:', err);
        }
      }
      const klasorAd = KLASORLER.find((k) => k.value === category)?.label || '';
      await onUploadSuccess(
        {
          title: title.trim(),
          category: category as DocumentCategory,
          fileFormat,
          fileName: selectedFile.name,
          fileSize: formatBytes(selectedFile.size),
          uploadedBy: 'Öğretmen',
          academicYear: egitimYili(),
          schoolType: kademe(gradeLevel),
          subject,
          gradeLevel,
          tags: [subject, klasorAd, gradeLevel].filter(Boolean),
          htmlPreview,
          tableSheets,
        },
        selectedFile,
        kapak
      );
      confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Belge kaydedilemedi. Lütfen tekrar deneyin.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      icon={Upload}
      title="Yeni belge"
      description={`PDF, Word veya Excel · en fazla ${sinirMb} MB`}
      size="sm"
      closeOnBackdrop={false}
      id="upload-document-modal"
      footer={
        <>
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary w-28">
            Vazgeç
          </button>
          <button type="submit" form="upload-document-form" disabled={isProcessing || !selectedFile || kapakDurum === 'hazirlaniyor'} className="ui-btn ui-btn-primary w-28">
            {isProcessing ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden />
                <span>Yükleniyor…</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Kaydet</span>
              </>
            )}
          </button>
        </>
      }
    >
      <form id="upload-document-form" onSubmit={handleSubmit} className="space-y-3">
        {errorMsg && (
          <div role="alert" className="p-3 bg-danger/10 border border-danger/30 rounded-xl text-danger-fg text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Dosya */}
        <div>
          <span className="ui-eyebrow block mb-1">Dosya</span>
          <div
            role="button"
            tabIndex={0}
            aria-label={selectedFile ? `Seçili dosya: ${selectedFile.name}. Değiştirmek için seçin` : 'Dosya seçin'}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleProcessFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border border-dashed rounded-xl p-3 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-brand ${
              isDragOver ? 'border-brand bg-brand-soft/40' : selectedFile ? 'border-line-strong bg-canvas' : 'border-line bg-surface-2/50 hover:border-line-strong'
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleProcessFile(f);
              }}
              accept=".docx,.doc,.pdf,.xlsx,.xls"
              className="hidden"
            />
            {selectedFile ? (
              <div className="flex items-center gap-3">
                <span className="relative w-10 shrink-0 aspect-[1/1.414] rounded bg-surface-2 overflow-hidden shadow-card grid place-items-center text-muted">
                  {kapakUrl ? (
                    <img src={kapakUrl} alt="" className="absolute inset-0 w-full h-full object-cover object-top" />
                  ) : fileFormat === 'xlsx' ? (
                    <FileSpreadsheet className="w-4 h-4" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-fg truncate">{selectedFile.name}</span>
                  <span className="block text-xs text-muted">
                    {formatBytes(selectedFile.size)} · {fileFormat.toUpperCase()}
                    {kapakDurum === 'hazirlaniyor' ? ' · Kapak hazırlanıyor…' : kapak ? ` · ${kapak.sayfa} sayfa · kapak hazır` : ''}
                  </span>
                </span>
              </div>
            ) : (
              <div className="text-center py-2">
                <Upload className="w-5 h-5 text-muted mx-auto mb-1" />
                <p className="text-sm font-semibold text-fg">Dosyayı sürükleyin ya da seçin</p>
                <p className="text-xs text-muted">PDF, Word (.docx), Excel (.xlsx, .xls)</p>
              </div>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="doc-title" className="ui-eyebrow block mb-1">
            Başlık
          </label>
          <input id="doc-title" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Örn: 8. Sınıf Fen Bilimleri Yıllık Planı" className={inputCls} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="doc-category" className="ui-eyebrow block mb-1">
              Klasör
            </label>
            <SelectBox id="doc-category" value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory | '')} className={`${inputCls} cursor-pointer`}>
              <option value="">Seçiniz</option>
              {KLASORLER.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </SelectBox>
          </div>
          <div>
            <label htmlFor="doc-subject" className="ui-eyebrow block mb-1">
              Branş
            </label>
            <SelectBox id="doc-subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={`${inputCls} cursor-pointer`}>
              <option value="">Seçiniz</option>
              {dersler.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </SelectBox>
          </div>
        </div>

        <div>
          <label htmlFor="doc-grade" className="ui-eyebrow block mb-1">
            Sınıf düzeyi
          </label>
          <SelectBox id="doc-grade" value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)} className={`${inputCls} cursor-pointer`}>
            <option value="">Seçiniz</option>
            {SINIFLAR.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
            <option value="Tüm Sınıflar">Tüm sınıflar</option>
          </SelectBox>
        </div>
      </form>
    </Modal>
  );
};
