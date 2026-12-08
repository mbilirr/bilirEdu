import React, { useState, useMemo, useEffect, useDeferredValue, Suspense } from 'react';
import { FolderArchive, FileText, FileSpreadsheet, FileCode, Upload, Download, Trash2, Search, Calendar, Layers, BookOpen, Award, Users, Folder, FolderOpen } from 'lucide-react';
import { PageHeader, EmptyState, cx } from '../../ui/kit';
import { MoreMenu } from '../../ui/MoreMenu';
import { TeacherDocument, DocumentCategory } from '../../../types';
import { dataService } from '../../../services/dataService';
import { DocumentViewerModal } from './DocumentViewerModal';
import { lazyNamed } from '../../../lib/lazyLoad';
import { usePagedList, ShowMoreBar } from '../../../lib/listPaging';
// Aşama 124: belge yükleme penceresi (xlsx + mammoth kütüphaneleri) yalnız açılınca indirilir
const UploadDocumentModal = lazyNamed(() => import('./UploadDocumentModal'), 'UploadDocumentModal');
// Aşama 450: sayfa çeviren PDF okuyucu (pdf.js) yalnız bir PDF açılınca iner
const KitapOkuyucu = lazyNamed<React.ComponentProps<typeof import('./KitapOkuyucu').KitapOkuyucu>>(() => import('./KitapOkuyucu'), 'KitapOkuyucu');
import { ConfirmDeleteModal } from '../../Common/ConfirmDeleteModal';
import { normalizeBranch } from '../../../lib/subjects';
import { getSignedFileUrl, getSignedFileUrls, dataUrlToBlobUrl } from '../../../lib/fileStorage';
import { SelectBox, inputCls } from '../FormParts';
import { matchTurkishSearch } from '../../../utils/turkishSearch';
import type { Kapak } from '../../../lib/belgeKapak';
import './arsiv.css';

// ============================================================================
// Aşama 450: ARŞİV — KİTAPLIK GÖRÜNÜMÜ (taslak: taslaklar/arsiv-kitaplik/arsiv-kitaplik-v1.html, Mustafa onaylı)
//  • Üstte süzgeç hapları (Tümü / Benim / Branşım), branş seçimi ve arama.
//  • Klasör kartları: bugünkü 5 kategori, sayılar o anki süzgeçle aynı hesaptan.
//  • Raf: PDF'in ilk sayfası kapak (küçük resim, yalnız ekrandaki kartlar için tek istekte imzalı bağlantı);
//    Word / Excel biçim simgeli düz kapak. Üzerine gelince kâğıt gibi hafif titrer.
//  • PDF kitap gibi sayfa çevrilerek açılır (KitapOkuyucu); Word / Excel bugünkü önizlemeyle.
//  • Gizlilik değişmez: liste veritabanının okuma kurallarından gelir (aynı kurum, 333 belge gizliliği).
// ============================================================================

interface TeacherDocumentsArchiveProps {
  documents: TeacherDocument[];
  onDocumentsChange?: () => void;
}

type KlasorId = 'yearly_plan' | 'weekly_plan' | 'sample_exam' | 'meeting_minutes' | 'curriculum';
const KLASORLER: Array<{ id: KlasorId; ad: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'yearly_plan', ad: 'Yıllık planlar', icon: Calendar },
  { id: 'weekly_plan', ad: 'Haftalık planlar', icon: BookOpen },
  { id: 'sample_exam', ad: 'Örnek yazılılar', icon: Award },
  { id: 'meeting_minutes', ad: 'Zümre tutanakları', icon: Users },
  { id: 'curriculum', ad: 'Müfredat ve kazanım', icon: Layers },
];
const KLASOR_AD: Record<string, string> = Object.fromEntries(KLASORLER.map((k) => [k.id, k.ad]));
const SINIFLAR = ['5. Sınıf', '6. Sınıf', '7. Sınıf', '8. Sınıf', '9. Sınıf', '10. Sınıf', '11. Sınıf', '12. Sınıf'];
type Suzgec = 'tum' | 'benim' | 'brans';
const RAF_ADIM = 24;

// Eski "ders planı" kayıtları yıllık / haftalık klasöre düşer
const klasorOf = (doc: TeacherDocument): string => {
  if (doc.category === 'lesson_plan') return doc.title.toLocaleLowerCase('tr').includes('yıllık') ? 'yearly_plan' : 'weekly_plan';
  return doc.category;
};
// Kısa yazar adı (G.A.); tam ad title'da
const kisaAd = (ad?: string) =>
  (ad || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0]!.toLocaleUpperCase('tr') + '.')
    .join('');

export const TeacherDocumentsArchive: React.FC<TeacherDocumentsArchiveProps> = ({ documents: initialDocs, onDocumentsChange }) => {
  // Belgeler her zaman güncel listeden okunur (başka öğretmen belge ekleyince ekran kendiliğinden yenilenir)
  const documents: TeacherDocument[] = initialDocs || dataService.getTeacherDocuments();

  const teacherBranch = useMemo(() => normalizeBranch(dataService.getCurrentTeacher()?.branch), []);
  // Aşama 116: belgenin dersi öğretmen branşıyla aynı kuralla okunur ("Fen" / "Fen Bilgisi" → "Fen Bilimleri")
  const branchKeyOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of documents) m.set(d.id, normalizeBranch(d.subject) || 'Genel');
    return m;
  }, [documents]);

  const [suzgec, setSuzgec] = useState<Suzgec>('tum');
  const [brans, setBrans] = useState<string>('all');
  const [arama, setArama] = useState('');
  const aramaGecikmeli = useDeferredValue(arama);
  const [klasor, setKlasor] = useState<KlasorId | null>(null);
  const [haftalikSinif, setHaftalikSinif] = useState(''); // haftalık planlarda sınıf süzgeci

  const [actionError, setActionError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [okunan, setOkunan] = useState<{ doc: TeacherDocument; url: string } | null>(null); // PDF okuyucu
  const [activeViewingDoc, setActiveViewingDoc] = useState<TeacherDocument | null>(null); // Word / Excel önizleme
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [docToDelete, setDocToDelete] = useState<TeacherDocument | null>(null);

  const suzgecUyar = (d: TeacherDocument, s: Suzgec) =>
    s === 'tum' || (s === 'benim' && dataService.isMyDocument(d)) || (s === 'brans' && !!teacherBranch && branchKeyOf.get(d.id) === teacherBranch);

  // Süzgeç + branş + arama (klasörden önce): klasör sayıları ve raf aynı listeden
  const suzulmus = useMemo(
    () =>
      documents.filter((d) => {
        if (!suzgecUyar(d, suzgec)) return false;
        if (brans !== 'all' && (branchKeyOf.get(d.id) || 'Genel') !== brans) return false;
        const q = aramaGecikmeli.trim();
        if (q && !matchTurkishSearch(d.title, q) && !matchTurkishSearch(d.subject, q) && !(d.tags || []).some((t) => matchTurkishSearch(t, q))) return false;
        return true;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [documents, suzgec, brans, aramaGecikmeli, branchKeyOf, teacherBranch]
  );
  const hapSayisi = useMemo(
    () => ({
      tum: documents.length,
      benim: documents.filter((d) => suzgecUyar(d, 'benim')).length,
      brans: documents.filter((d) => suzgecUyar(d, 'brans')).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [documents, branchKeyOf, teacherBranch]
  );
  const branslar = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of documents) {
      const k = branchKeyOf.get(d.id) || 'Genel';
      m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr'));
  }, [documents, branchKeyOf]);
  const klasorSayisi = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of suzulmus) m.set(klasorOf(d), (m.get(klasorOf(d)) || 0) + 1);
    return m;
  }, [suzulmus]);

  const raf = useMemo(() => {
    let l = klasor ? suzulmus.filter((d) => klasorOf(d) === klasor) : suzulmus;
    if (klasor === 'weekly_plan' && haftalikSinif) {
      const duzey = haftalikSinif.split('.')[0];
      l = l.filter((d) => d.gradeLevel === haftalikSinif || (d.gradeLevel || '').startsWith(duzey) || (d.tags || []).some((t) => matchTurkishSearch(t, haftalikSinif)));
    }
    return l; // liste zaten en yeniden eskiye
  }, [suzulmus, klasor, haftalikSinif]);
  const sayfali = usePagedList(raf, `${suzgec}|${brans}|${aramaGecikmeli}|${klasor}|${haftalikSinif}`, RAF_ADIM);

  // Kapaklar: yalnız ekrandaki kartlar, tek istekte (imzalı bağlantılar önbellekte 55 dk)
  const [kapaklar, setKapaklar] = useState<Map<string, string>>(() => new Map());
  const kapakAnahtari = sayfali.visible
    .map((d) => d.kapakYolu)
    .filter(Boolean)
    .join('|');
  useEffect(() => {
    const yollar = kapakAnahtari ? kapakAnahtari.split('|') : [];
    if (!yollar.length) return;
    let canli = true;
    void getSignedFileUrls(yollar).then((m) => {
      if (canli && m.size) setKapaklar((eski) => new Map([...eski, ...m]));
    });
    return () => {
      canli = false;
    };
  }, [kapakAnahtari]);

  const clickDownload = (href: string, fileName: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Belgeyi indir: depodaki dosya imzalı bağlantıyla, eski belgeler kayıttaki içerikle indirilir
  const handleDownload = async (doc: TeacherDocument) => {
    setActionError(null);
    try {
      if (doc.storagePath) {
        clickDownload(await getSignedFileUrl(doc.storagePath, doc.fileName || doc.title), doc.fileName || doc.title);
        return;
      }
      const full = await dataService.getTeacherDocumentDetail(doc);
      if (full.fileData && full.fileData.startsWith('data:')) {
        const blobUrl = dataUrlToBlobUrl(full.fileData);
        clickDownload(blobUrl || full.fileData, full.fileName);
        if (blobUrl) setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
        return;
      }
      if (full.fileFormat === 'xlsx' && full.tableSheets && full.tableSheets.length > 0) {
        const XLSX = await import('xlsx'); // Aşama 124: kütüphane yalnız gerektiğinde iner
        const wb = XLSX.utils.book_new();
        full.tableSheets.forEach((sheet) => {
          const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
          XLSX.utils.book_append_sheet(wb, ws, sheet.name.substring(0, 31));
        });
        XLSX.writeFile(wb, full.fileName);
        return;
      }
      const content = full.htmlPreview || `${full.title}\n${full.subject} - ${full.academicYear}\n\n${full.description || ''}`;
      const blob = new Blob([content], { type: full.htmlPreview ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      clickDownload(url, full.htmlPreview ? `${full.title}.html` : `${full.title}.txt`);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setActionError(e?.message || 'Belge indirilemedi.');
    }
  };

  // Belgeyi aç: PDF sayfa çeviren okuyucuda, Word / Excel önizlemede
  const handleOpenDocument = async (doc: TeacherDocument) => {
    setActionError(null);
    setOpening(doc.id);
    try {
      if (doc.fileFormat === 'pdf') {
        let url: string | null = null;
        if (doc.storagePath) url = await getSignedFileUrl(doc.storagePath);
        else {
          const full = await dataService.getTeacherDocumentDetail(doc);
          if (full.fileData && full.fileData.startsWith('data:')) url = dataUrlToBlobUrl(full.fileData);
        }
        if (!url) throw new Error('Belge açılamadı.');
        setOkunan({ doc, url });
      } else {
        setActiveViewingDoc(await dataService.getTeacherDocumentDetail(doc));
      }
    } catch (e: any) {
      setActionError(e?.message || 'Belge açılamadı.');
    } finally {
      setOpening(null);
    }
  };

  const okuyucuKapat = () => {
    if (okunan?.url.startsWith('blob:')) URL.revokeObjectURL(okunan.url);
    setOkunan(null);
  };

  const handleCreateDocument = async (newDocData: Omit<TeacherDocument, 'id' | 'uploadedAt'>, file: File, kapak?: Kapak | null) => {
    await dataService.addTeacherDocument(newDocData, file, kapak); // hata olursa yükleme penceresi mesajı gösterir
    // Yüklenen belge görünsün: süzgeçler açılır, klasörü seçilir
    setSuzgec('tum');
    setBrans('all');
    setArama('');
    const k = klasorOf(newDocData as TeacherDocument);
    setKlasor(KLASOR_AD[k] ? (k as KlasorId) : null);
    setHaftalikSinif('');
    if (onDocumentsChange) onDocumentsChange();
  };

  const handleDeleteDocument = async (id: string) => {
    setActionError(null);
    setDocToDelete(null);
    try {
      await dataService.deleteTeacherDocument(id);
    } catch (e: any) {
      setActionError(e?.message || 'Belge silinemedi.');
    }
    if (onDocumentsChange) onDocumentsChange();
  };

  const rafBasligi = klasor ? KLASOR_AD[klasor] : suzgec === 'tum' && brans === 'all' && !aramaGecikmeli.trim() ? 'Son eklenenler' : 'Belgeler';

  return (
    <div className="space-y-5 arsiv" id="arsiv-sayfasi">
      <PageHeader
        icon={FolderArchive}
        tone="warning"
        title="Arşiv"
        description={`Plan ve zümre evrakları · ${documents.length} belge`}
        actions={
          <button type="button" onClick={() => setIsUploadModalOpen(true)} className="ui-btn ui-btn-primary w-28" id="arsiv-yeni-belge">
            <Upload className="w-3.5 h-3.5" />
            <span>Yeni belge</span>
          </button>
        }
      />

      {actionError && (
        <div role="alert" className="p-3 bg-danger/10 border border-danger/30 rounded-xl text-danger-fg text-xs flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="ui-link ui-link-danger ui-link-satir">
            Tamam
          </button>
        </div>
      )}

      {/* Süzgeç hapları · branş · arama */}
      <div className="flex flex-wrap items-center gap-2" id="arsiv-suzgec">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Süzgeç">
          {(
            [
              ['tum', 'Tümü'],
              ['benim', 'Benim'],
              ...(teacherBranch ? ([['brans', 'Branşım']] as const) : []),
            ] as Array<[Suzgec, string]>
          ).map(([v, ad]) => (
            <button key={v} type="button" className="ui-secim arsiv-hap" aria-pressed={suzgec === v} onClick={() => setSuzgec(v)} id={`arsiv-hap-${v}`}>
              {ad} <span className="tabular-nums font-normal">{hapSayisi[v]}</span>{/* Aşama 623: sayı saydam değil (seçili hapta okunmuyordu) */}
            </button>
          ))}
        </div>
        <SelectBox aria-label="Branş" value={brans} onChange={(e) => setBrans(e.target.value)} className={cx(inputCls, 'w-44 cursor-pointer')}>
          <option value="all">Tüm branşlar</option>
          {branslar.map(([b, n]) => (
            <option key={b} value={b}>
              {b} ({n}){b === teacherBranch ? ' · Branşım' : ''}
            </option>
          ))}
        </SelectBox>
        {klasor === 'weekly_plan' && (
          <SelectBox aria-label="Sınıf" value={haftalikSinif} onChange={(e) => setHaftalikSinif(e.target.value)} className={cx(inputCls, 'w-36 cursor-pointer')}>
            <option value="">Tüm sınıflar</option>
            {SINIFLAR.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectBox>
        )}
        <label className="relative flex-1 min-w-48 sm:max-w-80 sm:ml-auto">
          <span className="sr-only">Belgelerde ara</span>
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle pointer-events-none" aria-hidden />
          <input type="search" value={arama} onChange={(e) => setArama(e.target.value)} placeholder="Başlık, ders ya da etikette ara" className={cx(inputCls, 'pl-8')} />
        </label>
      </div>

      {/* Klasörler (aynı sırada eşit boy) */}
      <section aria-labelledby="arsiv-klasor-bas">
        <h2 id="arsiv-klasor-bas" className="ui-eyebrow mb-2">
          Klasörler
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {KLASORLER.map((k) => {
            const secili = klasor === k.id;
            const Icon = secili ? FolderOpen : k.icon;
            const n = klasorSayisi.get(k.id) || 0;
            return (
              <button
                key={k.id}
                type="button"
                aria-pressed={secili}
                onClick={() => {
                  setKlasor(secili ? null : k.id);
                  setHaftalikSinif('');
                }}
                className="arsiv-klasor flex flex-col text-left"
                id={`arsiv-klasor-${k.id}`}
              >
                <span className="ik">
                  <Icon className="w-4.5 h-4.5" />
                </span>
                <span className="ad">{k.ad}</span>
                <span className="foot tabular-nums">{n ? `${n} belge` : 'Boş'}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Raf */}
      <section aria-labelledby="arsiv-raf-bas">
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <h2 id="arsiv-raf-bas" className="ui-eyebrow">
            {rafBasligi} <span className="tabular-nums">· {raf.length}</span>
          </h2>
          {klasor && (
            <button type="button" className="ui-link ui-link-satir" onClick={() => setKlasor(null)}>
              Bütün klasörler
            </button>
          )}
        </div>
        {raf.length === 0 ? (
          <div className="ui-card ui-card-pad">
            <EmptyState icon={Folder} title="Bu süzgeçte belge yok" description={documents.length ? 'Süzgeci ya da aramayı değiştirin.' : 'İlk belgeyi "Yeni belge" ile ekleyin.'} />
          </div>
        ) : (
          <>
            <ul className="arsiv-raf" aria-live="polite">
              {sayfali.visible.map((doc) => (
                <BelgeKarti
                  key={doc.id}
                  doc={doc}
                  kapakUrl={doc.kapakYolu ? kapaklar.get(doc.kapakYolu) : undefined}
                  aciliyor={opening === doc.id}
                  onAc={() => void handleOpenDocument(doc)}
                  onIndir={() => void handleDownload(doc)}
                  onSil={dataService.canManageDocument(doc) ? () => setDocToDelete(doc) : undefined}
                />
              ))}
            </ul>
            <div className="mt-3 rounded-xl overflow-hidden">
              <ShowMoreBar remaining={sayfali.remaining} total={sayfali.total} shown={sayfali.visible.length} onMore={sayfali.showMore} onAll={sayfali.showAll} step={RAF_ADIM} />
            </div>
          </>
        )}
      </section>

      {okunan && (
        <Suspense fallback={null}>
          <KitapOkuyucu
            belge={okunan.doc}
            url={okunan.url}
            klasorAdi={KLASOR_AD[klasorOf(okunan.doc)] || 'Belge'}
            onKapat={okuyucuKapat}
            onIndir={() => void handleDownload(okunan.doc)}
            kapakIste={!okunan.doc.kapakYolu && dataService.canManageDocument(okunan.doc)}
            onKapak={(k: Kapak) => void dataService.belgeKapakKaydet(okunan.doc, k)}
          />
        </Suspense>
      )}

      {activeViewingDoc && (
        <DocumentViewerModal document={activeViewingDoc} isOpen={!!activeViewingDoc} onClose={() => setActiveViewingDoc(null)} onDownload={handleDownload} />
      )}

      {isUploadModalOpen && (
        <Suspense fallback={null}>
          <UploadDocumentModal
            isOpen={isUploadModalOpen}
            onClose={() => setIsUploadModalOpen(false)}
            onUploadSuccess={handleCreateDocument}
            defaultSubject={brans !== 'all' ? brans : teacherBranch || undefined}
            defaultCategory={(klasor || undefined) as DocumentCategory | undefined}
          />
        </Suspense>
      )}

      {docToDelete && (
        <ConfirmDeleteModal
          isOpen={!!docToDelete}
          title="Belgeyi Sil"
          itemBadge={`${docToDelete.title} (${docToDelete.fileFormat.toUpperCase()})`}
          description={`"${docToDelete.title}" isimli belge arşivden kalıcı olarak silinecektir. Bu işlem geri alınamaz.`}
          confirmButtonText="Belgeyi Sil"
          onConfirm={() => handleDeleteDocument(docToDelete.id)}
          onClose={() => setDocToDelete(null)}
        />
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Kapaklı kart: kapak (ilk sayfa ya da biçim simgesi) + başlık + klasör · yazar + işlemler
// ---------------------------------------------------------------------------
const BICIM: Record<TeacherDocument['fileFormat'], { ad: string; icon: React.ComponentType<{ className?: string }> }> = {
  pdf: { ad: 'PDF', icon: FileText },
  docx: { ad: 'WORD', icon: FileCode },
  xlsx: { ad: 'EXCEL', icon: FileSpreadsheet },
};

const BelgeKarti = React.memo(function BelgeKarti({
  doc,
  kapakUrl,
  aciliyor,
  onAc,
  onIndir,
  onSil,
}: {
  doc: TeacherDocument;
  kapakUrl?: string;
  aciliyor: boolean;
  onAc: () => void;
  onIndir: () => void;
  onSil?: () => void;
}) {
  const [resimHata, setResimHata] = useState(false);
  const b = BICIM[doc.fileFormat] || BICIM.pdf;
  const BIcon = b.icon;
  const yazar = kisaAd(doc.authorName);
  return (
    <li className="arsiv-kitap">
      <button type="button" className="arsiv-kitap-ac" onClick={onAc} disabled={aciliyor} aria-label={`${doc.title}, ${b.ad}${doc.sayfaSayisi ? `, ${doc.sayfaSayisi} sayfa` : ''}. Aç`} data-serbest="kapak kartı">
        <span className={cx('arsiv-kapak', aciliyor && 'yukleniyor')}>
          {kapakUrl && !resimHata ? (
            <img src={kapakUrl} alt="" loading="lazy" decoding="async" onError={() => setResimHata(true)} />
          ) : (
            <span className="arsiv-kapak-duz" aria-hidden="true">
              <BIcon className="w-7 h-7" />
              <b>{b.ad}</b>
            </span>
          )}
          {doc.sayfaSayisi && <span className="arsiv-sayfa tabular-nums">{doc.sayfaSayisi} s.</span>}
        </span>
        <span className="arsiv-baslik" title={doc.title}>
          {doc.title}
        </span>
      </button>
      <div className="arsiv-alt">
        <span className="arsiv-etk">{b.ad}</span>
        <span className="truncate flex-1 min-w-0" title={`${KLASOR_AD[klasorOf(doc)] || 'Diğer'} · ${doc.authorName || ''}`}>
          {doc.subject}
          {yazar ? ` · ${yazar}` : ''}
        </span>
        <MoreMenu
          ariaLabel={`${doc.title}: işlemler`}
          sheetTitle={doc.title}
          quiet
          items={[
            { label: 'İndir', icon: Download, onClick: onIndir },
            { label: 'Sil', icon: Trash2, danger: true, show: !!onSil, onClick: () => onSil?.() },
          ]}
        />
      </div>
    </li>
  );
});
