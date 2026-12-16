// Ödevler › Tüm Ödevler sekmesi (Aşama 361: ayrı parça, yalnız gerekince yüklenir)
import { ExpandableStrip, StripAction, StripProgress } from '../../ui/ExpandableStrip';
import { ShowMoreBar } from '../../../lib/listPaging';
import { Plus, Clock, CheckCircle2, X, Trash2, Paperclip, Search, Edit3, Download, Eye, School, Copy } from 'lucide-react';
import { HomeworkResourceViewer } from '../../Common/HomeworkResourceViewer';
import { MoreMenu } from '../../ui/MoreMenu';
import { submissionHasContent } from '../SubmissionViewModal';
import { normalizeSubject } from '../../../lib/subjects';
import { MINE } from './ortak';
import { GecmisYillarSeridi } from '../../Common/GecmisYillarSeridi'; // Aşama 711
import { useOdevBaglam } from './useOdevYonetimi';
import { ODEV_DURUM, gecTeslimMi, kayitliSonuc, odevOzeti, teslimAnahtari } from '../../../lib/odevDurum';
import { sonTeslimGecti, sonTeslimMs, sonTeslimYazisi } from '../../../lib/sonTeslim'; // Aşama 713, 718
import { SilinenOdevlerDugmesi } from './SilinenOdevler'; // Aşama 716
import { dataService } from '../../../services/dataService';
import { kazanimlariBirlestir } from '../../../lib/odevDurum'; // Aşama 718 (B2-05)

export function TumOdevler() {
  const { homeworks, classes, activeTab, hwSort, setHwSort, filtreleriSifirla, focusHomeworkInTracker, expandedHwId, setExpandedHwId, setHomeworkToDelete, setViewingSubmissionKey, hwSearchQuery, setHwSearchQuery, hwFilterSubject, setHwFilterSubject, hwFilterClassId, setHwFilterClassId, seesOthers, hwFilterTeacher, setHwFilterTeacher, setActiveViewingHomework, formatDueDateTurkish, handleDownloadHomeworkDoc, canGive, openHomeworkForm, handleOpenEditResources, submissionsByHw, studentsForHw, ownerOptions, allTabHomeworks, pagedAllHw, visibleAllHw } = useOdevBaglam();
  return (
    <>
      {activeTab === 'all' && (() => {
        // Aşama 116: eski ders adları (Fen Bilgisi, Edebiyat) güncel adla tek seçenek (Etütler'deki kuralla aynı)
        const availableSubjects = Array.from(new Set(homeworks.map((h) => normalizeSubject(h.subject)))).filter(Boolean);
        const filteredHomeworks = allTabHomeworks;

        const isFiltered = hwSearchQuery.trim() !== '' || hwFilterSubject !== 'all' || hwFilterClassId !== 'all' || hwFilterTeacher !== 'all';

        return (
          <div className="space-y-5">
            {/* Minimalist Beyaz Filtreleme ve Arama Çubuğu */}
            <div className="bg-surface border border-line rounded-2xl p-4 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Sol: Arama Kutusu ve Dropdown Filtreler */}
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                  {/* Hızlı Arama Kutusu */}
                  <div className="relative min-w-[220px] flex-1 max-w-sm">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
                    <input
                      type="text"
                      value={hwSearchQuery}
                      onChange={(e) => setHwSearchQuery(e.target.value)}
                      placeholder="Ödev başlığı, ders veya konu ara..."
                      className="ui-field w-full pl-9 pr-8"
                    />
                    {hwSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setHwSearchQuery('')}
                        className="ui-input-btn right-2.5"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Sınıf Filtresi (Aşama 718, B2-14: telefonda tam genişlik, ad kesilmez) */}
                  <div className="flex items-center max-sm:w-full">
                    <select
                      value={hwFilterClassId}
                      onChange={(e) => setHwFilterClassId(e.target.value)}
                      aria-label="Sınıfa göre"
                      className="ui-field w-auto max-sm:w-full text-fg-2 font-medium cursor-pointer"
                    >
                      <option value="all">Tüm sınıflar</option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Aşama 98: Öğretmen Filtresi (birden fazla öğretmenin ödevi görünüyorsa) */}
                  {(ownerOptions.length > 1 || hwFilterTeacher !== 'all') && (
                    <div className="flex items-center max-sm:w-full">
                      <select
                        id="hw-filter-teacher"
                        aria-label="Öğretmene göre"
                        value={hwFilterTeacher}
                        onChange={(e) => setHwFilterTeacher(e.target.value)}
                        className="ui-field w-auto max-sm:w-full max-sm:max-w-none text-fg-2 font-medium cursor-pointer max-w-[12rem]"
                      >
                        <option value="all">Tüm öğretmenler</option>
                        {seesOthers && <option value={MINE}>Benim ödevlerim</option>}
                        {hwFilterTeacher !== 'all' && hwFilterTeacher !== MINE && !ownerOptions.some((o) => o.id === hwFilterTeacher) && (
                          <option value={hwFilterTeacher}>Seçilen öğretmen</option>
                        )}
                        {ownerOptions.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Ders Filtresi */}
                  <div className="flex items-center max-sm:w-full">
                    <select
                      value={hwFilterSubject}
                      onChange={(e) => setHwFilterSubject(e.target.value)}
                      aria-label="Derse göre"
                      className="ui-field w-auto max-sm:w-full text-fg-2 font-medium cursor-pointer"
                    >
                      <option value="all">Tüm dersler</option>
                      {availableSubjects.map((sub) => (
                        <option key={sub} value={sub}>
                          {sub}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Aşama 718 (B2-12): sıralama */}
                  <div className="flex items-center max-sm:w-full">
                    <select
                      id="hw-sort"
                      value={hwSort}
                      onChange={(e) => setHwSort(e.target.value as 'yeni' | 'teslim')}
                      aria-label="Sıralama"
                      className="ui-field w-auto max-sm:w-full text-fg-2 font-medium cursor-pointer"
                    >
                      <option value="yeni">Yeni verilen önce</option>
                      <option value="teslim">Son teslimi yakın önce</option>
                    </select>
                  </div>

                  {/* Filtreleri Temizle */}
                  {isFiltered && (
                    <button
                      type="button"
                      onClick={filtreleriSifirla}
                      className="ui-btn ui-btn-sm bg-surface-2 hover:bg-surface-3 text-muted min-w-24"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Filtreleri Temizle</span>
                    </button>
                  )}
                </div>

                {/* Sağ: Sayaç & Yeni Ödev Butonu */}
                <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
                  <span className="text-xs text-muted font-medium">
                    Toplam <strong>{filteredHomeworks.length}</strong> / {homeworks.length} ödev
                  </span>
                  {canGive && <SilinenOdevlerDugmesi />}
                  {/* Aşama 718 (B1-08): "Yeni Ödev Oluştur" kaldırıldı; sayfa başındaki "Ödev Oluştur" her ekranda tek düğme */}
                </div>
              </div>
            </div>

            {/* Aşama 711 (B21-03): yalnız bu eğitim yılının ödevleri iner; eski yıl ödevi varsa buradan açılır */}
            <GecmisYillarSeridi tablolar={['homeworks']} id="hw-gecmis-yillar" />

            {/* Sade, Minimalist ve Beyaz Arka Yüzeyli Ödev Kartları Grid */}
            {/* Aşama 718 (B2-06, B2-07): hiç ödev yoksa sade boş durum; süzgeç boşaltıyorsa tek sıfırlama (öğretmen dahil) */}
            {filteredHomeworks.length === 0 && (homeworks.length === 0 || !isFiltered) ? (
              <div className="bg-surface border border-line rounded-2xl p-10 text-center space-y-3 shadow-sm" id="hw-all-bos">
                <p className="text-sm font-bold text-fg">Henüz ödev yok.</p>
                {canGive && (
                  <button type="button" onClick={() => openHomeworkForm('create')} className="ui-btn ui-btn-primary ui-btn-sm">
                    <Plus className="w-3.5 h-3.5" /> Ödev Oluştur
                  </button>
                )}
              </div>
            ) : filteredHomeworks.length === 0 ? (
              <div className="bg-surface border border-line rounded-2xl p-12 text-center text-muted space-y-3 shadow-sm">
                <Search className="w-10 h-10 mx-auto text-subtle" />
                <p className="text-sm font-bold text-fg">Seçilen süzgeçlere uyan ödev yok.</p>
                <button type="button" onClick={filtreleriSifirla} className="ui-btn ui-btn-secondary ui-btn-sm min-w-24">
                  Filtreleri temizle
                </button>
              </div>
            ) : (
              <>
              <div className="space-y-2" id="hw-all-strips">
                {visibleAllHw.map((hw) => {
                  const hwSubmissions = submissionsByHw.get(hw.id) || [];
                  const isExpanded = expandedHwId === hw.id;

                  const hwStudents = studentsForHw(hw);
                  const assignedCount = hwStudents.length;
                  // Aşama 709 (B2-01): sayılar Ödev kontrolüyle aynı kuraldan ve yalnız hedef öğrencilerden; İzinli paydada yok
                  const hwHarita = new Map(hwSubmissions.map((x) => [teslimAnahtari(x.homeworkId, x.studentId), x] as const));
                  const ozet = odevOzeti(hw.id, hwStudents, hwHarita);

                  const isOverdue = sonTeslimGecti(hw.dueDate); // Aşama 713
                  const targetClassNames = (hw.targetClassIds || [])
                    .map((cid) => classes.find((c) => c.id === cid)?.name)
                    .filter(Boolean);
                  const resourceCount = (hw.resources?.length || 0) + (hw.attachmentUrl ? 1 : 0);
                  // Aşama 718 (B2-03): sınıf listede yoksa "Tüm Sınıflar" yazılmaz (yanlıştı); öğrenci sayısı hedef listesinden
                  const classText =
                    targetClassNames.length > 0
                      ? targetClassNames.join(', ')
                      : (hw.targetClassIds || []).length > 0
                        ? 'Sınıf listenizde olmayan sınıf'
                        : Array.isArray(hw.assignedTo) && hw.assignedTo.length > 0
                          ? 'Seçili öğrenciler'
                          : 'Sınıf belirtilmemiş';
                  const whoText = assignedCount > 0 ? `${assignedCount} öğrenci` : hw.assignedTo === 'all' ? 'Sınıfın tamamı' : 'Öğrenci yok';
                  const allOutcomes = kazanimlariBirlestir(hw.outcomes, hw.learningOutcomes);
                  const duzenleyebilir = dataService.canEditHomework(hw); // Aşama 718 (B2-04)
                  // Aşama 718 (B2-10): süresi geçen ödev yalnız işaretsiz öğrenci varsa kırmızı; 2 günden uzaksa nötr
                  const kalanMs = sonTeslimMs(hw.dueDate) - Date.now();
                  const tarihRozeti = isOverdue
                    ? ozet.sayilar.bos > 0
                      ? 'bg-danger-soft text-danger-fg'
                      : 'bg-surface-2 text-muted'
                    : kalanMs <= 2 * 864e5
                      ? 'bg-warning-soft text-warning-fg'
                      : 'bg-surface-2 text-fg-2';

                  return (
                    <ExpandableStrip
                      key={hw.id}
                      id={`hw-card-${hw.id}`}
                      noun="Ödev"
                      open={isExpanded}
                      onToggle={() => setExpandedHwId(isExpanded ? null : hw.id)}
                      accent={isOverdue ? 'border-l-line-strong' : 'border-l-brand'}
                      badges={
                        <>
                          <span className="px-2 py-0.5 rounded-lg text-xs font-bold bg-brand-soft text-brand-fg">
                            {hw.subject}
                          </span>
                          <span className={`px-2 py-0.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${tarihRozeti}`}>
                            <Clock className="w-3 h-3" />
                            {sonTeslimYazisi(hw.dueDate, { day: '2-digit', month: '2-digit', year: 'numeric' })}
                          </span>
                          {resourceCount > 0 && (
                            <span className="px-2 py-0.5 rounded-lg text-xs font-medium bg-surface-2 text-muted inline-flex items-center gap-1">
                              <Paperclip className="w-3 h-3" />
                              {resourceCount}
                            </span>
                          )}
                        </>
                      }
                      title={hw.title}
                      meta={`${classText} · ${whoText}${hw.description ? ` · ${hw.description}` : ''}`}
                      stats={<StripProgress label="Yaptı" value={ozet.yapti} total={ozet.hedef - ozet.sayilar.izinli} />}
                      actions={
                        <>
                          <StripAction label="Kontrol Et" tone="success" onClick={() => focusHomeworkInTracker(hw)}>
                            <CheckCircle2 className="w-4 h-4" />
                          </StripAction>
                          {/* Aşama 207: görüntüle / indir / kopyala / düzenle / sil "⋯" menüsünde (sil onay penceresi aynen) */}
                          <MoreMenu
                            quiet
                            id={`btn-more-hw-${hw.id}`}
                            ariaLabel="Ödev işlemleri"
                            sheetTitle={hw.title}
                            items={[
                              { id: `btn-view-hw-${hw.id}`, label: 'Görüntüle', icon: Eye, onClick: () => setActiveViewingHomework(hw) },
                              { id: `btn-download-hw-${hw.id}`, label: 'İndir (.doc)', icon: Download, onClick: () => handleDownloadHomeworkDoc(hw) },
                              {
                                id: `btn-copy-hw-${hw.id}`,
                                label: 'Kopyala',
                                icon: Copy,
                                title: 'Başka sınıfa da ver',
                                show: !!canGive,
                                onClick: () => openHomeworkForm('copy', hw),
                              },
                              { id: `btn-edit-hw-${hw.id}`, label: 'Düzenle', icon: Edit3, show: duzenleyebilir, onClick: () => openHomeworkForm('edit', hw) },
                              { id: `btn-delete-hw-${hw.id}`, label: 'Sil', icon: Trash2, danger: true, show: duzenleyebilir, onClick: () => setHomeworkToDelete(hw) },
                            ]}
                          />
                        </>
                      }
                    >
                      <div className="grid gap-4 lg:grid-cols-2" data-hw-detail>
                        <div className="space-y-3 min-w-0">
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wide text-muted">Açıklama</p>
                            <p className="text-sm text-fg-2 whitespace-pre-wrap break-words mt-1">
                              {hw.description || 'Ödev açıklaması bulunmuyor.'}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                            <span className="inline-flex items-center gap-1">
                              <School className="w-3.5 h-3.5" /> <strong className="text-fg-2">{classText}</strong>
                            </span>
                            <span>{whoText}</span>
                            <span>Son teslim: {formatDueDateTurkish(hw.dueDate)}</span>
                            {hw.schoolLevel && <span>{hw.schoolLevel}</span>}
                          </div>
                          {allOutcomes.length > 0 && (
                            <div>
                              <p className="text-xs font-bold uppercase tracking-wide text-muted">Kazanımlar</p>
                              <ul className="mt-1 space-y-0.5 text-xs text-fg-2 list-disc pl-4">
                                {allOutcomes.map((o, i) => (
                                  <li key={i}>{o}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {resourceCount > 0 && (
                            <HomeworkResourceViewer resources={hw.resources} legacyAttachmentUrl={hw.attachmentUrl} isCompact />
                          )}
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveViewingHomework(hw)}
                              className="ui-btn ui-btn-primary ui-btn-sm"
                              title="Ödev detayını tam sayfa görüntüle"
                            >
                              <Eye className="w-3.5 h-3.5" /> Görüntüle
                            </button>
                            <button
                              type="button"
                              onClick={() => focusHomeworkInTracker(hw)}
                              className="ui-btn ui-btn-secondary ui-btn-sm"
                              title="Ödev kontrol çizelgesini aç"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Kontrol Et
                            </button>
                            {duzenleyebilir && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditResources(hw)}
                                className="ui-btn ui-btn-secondary ui-btn-sm"
                                title="Materyalleri yönet"
                              >
                                <Paperclip className="w-3.5 h-3.5" /> Materyal
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <h4 className="text-xs font-bold uppercase tracking-wide text-muted mb-1.5">
                            Öğrenci Sonuçları ({ozet.isaretli}/{assignedCount} işaretli)
                          </h4>
                          <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                            {hwStudents.length === 0 && <p className="text-xs text-muted">Bu ödeve atanmış öğrenci yok.</p>}
                            {hwStudents.map((student) => {
                              const sub = hwHarita.get(teslimAnahtari(hw.id, student.id));
                              // Aşama 709 (B2-02): satır rengi ve yazısı tek kuraldan: öğretmen işareti, yoksa öğrencinin
                              // gerçek teslimi, yoksa süreye göre "Bekleniyor" / "Teslim edilmedi"
                              const d = kayitliSonuc(sub);
                              const yazi = d
                                ? `${!sub?.checkStatus ? 'Teslim etti' : ODEV_DURUM[d].ad}${gecTeslimMi(sub) ? ' · Geç' : ''}`
                                : isOverdue
                                  ? 'Teslim edilmedi'
                                  : 'Bekleniyor';
                              return (
                                <div
                                  key={student.id}
                                  className={`flex items-center justify-between p-2 rounded-xl text-xs border ${
                                    d ? ODEV_DURUM[d].secili : 'bg-surface-2 border-line text-muted'
                                  }`}
                                >
                                  <span className="font-semibold truncate">{student.name}</span>
                                  <span className="flex items-center gap-2 shrink-0">
                                    <span className="text-xs font-bold">{yazi}</span>
                                    {sub && submissionHasContent(sub) && (
                                      <button
                                        type="button"
                                        onClick={() => setViewingSubmissionKey({ homeworkId: hw.id, studentId: student.id })}
                                        className="ui-btn ui-btn-secondary ui-btn-sm"
                                      >
                                        Gör
                                      </button>
                                    )}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </ExpandableStrip>
                  );
                })}
              </div>
              <ShowMoreBar
                id="hw-all-show-more"
                remaining={pagedAllHw.remaining}
                total={pagedAllHw.total}
                shown={pagedAllHw.visible.length}
                onMore={pagedAllHw.showMore}
                onAll={pagedAllHw.showAll}
              />
              </>
            )}
          </div>
        );
      })()}
    </>
  );
}
export default TumOdevler;
