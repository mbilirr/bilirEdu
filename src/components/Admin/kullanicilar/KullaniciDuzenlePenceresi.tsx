// Kullanıcı yönetimi › bilgi ve şifre güncelleme penceresi (Aşama 354d: ayrı parça, yalnız gerekince yüklenir)
// Aşama 756: ortak kişi formu (components/kisi/KisiFormu). Öğretmen ve öğrenci, yeni ve düzenle aynı pencere ve sıra:
// Kimlik, İletişim, Görev ve erişim / Sınıf, Giriş. Öğrencide Öğrenciler sayfasıyla aynı alanlar (doğum tarihi, TC, veliler).
import React from 'react';
import { RefreshCw, Copy, Check, Eye, EyeOff, BadgeCheck, LayoutGrid, Key } from 'lucide-react';
import { dataService } from '../../../services/dataService';
import { TcSatiri } from '../../kisi/TcSatiri'; // Aşama 755
import { KisiPenceresi, KisiBolum, KisiIzgara, KisiAlan, kisiKutu, VeliAlanlari } from '../../kisi/KisiFormu';
import { CompactRow } from '../../ui/Compact';
import { KayitliSifre } from '../../ui/KayitliSifre';
import { MailOptIn } from '../../Teacher/FormParts';
import { trFold } from '../../../lib/importNormalize';
import { bugunTarih } from '../../../lib/dogumTarihi';
import { profilResmi, ogretmenProfilRol } from '../../../lib/profilResmi';
import { ProfilResmiSecModal, isTeacherAccount } from './ortak';
import { roleLabel } from '../../../lib/teacherRoles';
import { useKullaniciBaglam } from './useKullaniciYonetimi';

const FORM_ID = 'kullanici-duzenle-formu';

export function KullaniciDuzenlePenceresi() {
  const {
    currentAdmin,
    classes,
    setYetkiTeacherId,
    setSinifDersUser,
    editModalUser,
    setEditModalUser,
    editFormData,
    setEditFormData,
    resimAcik,
    setResimAcik,
    showPassword,
    setShowPassword,
    editPwOpen,
    setEditPwOpen,
    copiedPassword,
    setCopiedPassword,
    notifyTeacher,
    setNotifyTeacher,
    unvanlar,
    handleSaveEdit,
    handleGeneratePassword,
    handleCopyPassword,
    canEditTeacherTc,
    canEditStudentTc,
    editParents,
    setEditParents,
    editParentErrors,
    setEditParentErrors,
    setEditParentField,
    editHata,
    editTc,
    setEditTc,
    editTcKayitli,
    editTcSil,
    setEditTcSil,
    editTcAcik,
    setEditTcAcik,
    editTcHata,
    setEditTcHata,
    editKaydediliyor,
  } = useKullaniciBaglam();
  if (!editModalUser) return null;

  const ogrenci = editModalUser.role === 'student';
  const ogretmen = isTeacherAccount(editModalUser);
  const rol = ogrenci ? 'ogrenci' : 'ogretmen';
  const profilRol = ogrenci ? 'student' : ogretmenProfilRol(editModalUser, unvanlar.get(editModalUser.id));
  const tcYetki = ogrenci ? canEditStudentTc : canEditTeacherTc;
  const unvanYazi = (unvanlar.get(editModalUser.id) || []).map(roleLabel).join(', ');
  // Aşama 377/434: girdiği ve gördüğü sınıflar (ders programı görev alanı kapalı Müdür Yardımcısında çizilmez)
  const sinifDersVar = !ogrenci && !!editModalUser.kurumId && editModalUser.kurumId === dataService.getMyKurumId() && dataService.idareAlan('ders');
  // Aşama 143: Yetkiler penceresi (unvan, bölümler, işlem izinleri); kendi hesabında yok
  const yetkiVar = !ogrenci && !!editModalUser.kurumId && editModalUser.id !== currentAdmin?.id;
  const pwOpen = editPwOpen || !!editFormData.newPassword;

  return (
    <>
      <KisiPenceresi
        id="kullanici-duzenle-pencere"
        formId={FORM_ID}
        rol={rol}
        yeni={false}
        baslik={editFormData.name.trim() || editModalUser.name || 'Kullanıcı'}
        resim={profilResmi({ id: editModalUser.id, name: editFormData.name, avatar: editFormData.avatar, gender: editFormData.gender || undefined }, profilRol)}
        onResim={() => setResimAcik(true)}
        rozetler={
          <>
            {editModalUser.role === 'admin' && <span className="ui-chip ui-chip-neutral">Yönetici</span>}
            {tcYetki && editTcKayitli === true && <span className="ui-chip ui-chip-success">TC kayıtlı</span>}
            {tcYetki && editTcKayitli === false && <span className="ui-chip ui-chip-warning">TC eksik</span>}
          </>
        }
        hata={editHata}
        kaydediliyor={editKaydediliyor}
        onClose={() => setEditModalUser(null)}
        onSubmit={handleSaveEdit}
      >
        {/* ---------------- Kimlik ---------------- */}
        <KisiBolum formId={FORM_ID} kod="kimlik" rol={rol}>
          <KisiIzgara>
            <KisiAlan id="kullanici-duzen-ad" etiket="Ad Soyad" zorunlu>
              <input
                id="kullanici-duzen-ad"
                autoComplete="off"
                type="text"
                required
                value={editFormData.name}
                onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                className={kisiKutu()}
              />
            </KisiAlan>
            {ogrenci ? (
              <KisiAlan id="kullanici-duzen-no" etiket="Okul numarası">
                <input
                  id="kullanici-duzen-no"
                  autoComplete="off"
                  type="text"
                  placeholder="Örn: 482"
                  value={editFormData.studentNumber}
                  onChange={(e) => setEditFormData({ ...editFormData, studentNumber: e.target.value })}
                  className={kisiKutu()}
                />
              </KisiAlan>
            ) : (
              <KisiAlan id="kullanici-duzen-brans" etiket="Branş / Görev">
                <input
                  id="kullanici-duzen-brans"
                  autoComplete="off"
                  type="text"
                  placeholder="Örn: Matematik, Kurum Müdürü"
                  value={editFormData.branch}
                  onChange={(e) => setEditFormData({ ...editFormData, branch: e.target.value })}
                  className={kisiKutu()}
                />
              </KisiAlan>
            )}
          </KisiIzgara>
          {/* Aşama 755/756: TC (öğretmen: yönetici; öğrenci: Öğrenciler sayfasıyla aynı yetki) */}
          {tcYetki && (
            <TcSatiri
              id={ogrenci ? 'ogrenci-duzen-tc' : 'ogretmen-duzen-tc'}
              yeni={false}
              kayitli={editTcKayitli}
              deger={editTc}
              setDeger={setEditTc}
              sil={editTcSil}
              setSil={setEditTcSil}
              acik={editTcAcik}
              setAcik={setEditTcAcik}
              hata={editTcHata}
              setHata={setEditTcHata}
              bilgi={ogrenci ? 'İsteğe bağlı; deneme sonuçlarını öğrenciyle eşleştirmek için kullanılır.' : 'İsteğe bağlı; kurumda aynı TC ile ikinci öğretmen açılmasını önler.'}
            />
          )}
          <KisiIzgara>
            {/* Aşama 171: cinsiyet (öğretmen + öğrenci) */}
            <KisiAlan id="kullanici-duzen-cinsiyet" etiket="Cinsiyet">
              <select
                id="kullanici-duzen-cinsiyet"
                value={editFormData.gender}
                onChange={(e) => setEditFormData({ ...editFormData, gender: e.target.value as '' | 'K' | 'E' })}
                className={kisiKutu(null, 'font-semibold cursor-pointer')}
              >
                <option value="">Seçiniz</option>
                <option value="K">{ogrenci ? 'Kız' : 'Kadın'}</option>
                <option value="E">Erkek</option>
              </select>
            </KisiAlan>
            {/* Aşama 144 (öğretmen) / 756 (öğrenci): doğum tarihi */}
            <KisiAlan id="ogretmen-duzen-dogum" etiket="Doğum tarihi">
              <input
                autoComplete="off"
                type="date"
                id="ogretmen-duzen-dogum"
                min="1900-01-01"
                max={bugunTarih()}
                value={editFormData.birthDate}
                onChange={(e) => setEditFormData({ ...editFormData, birthDate: e.target.value })}
                className={kisiKutu(null, 'tabular-nums')}
              />
            </KisiAlan>
          </KisiIzgara>
        </KisiBolum>

        {/* ---------------- İletişim ---------------- */}
        <KisiBolum formId={FORM_ID} kod="iletisim" rol={rol}>
          <KisiIzgara>
            <KisiAlan id="kullanici-duzen-telefon" etiket="Telefon">
              <input
                id="kullanici-duzen-telefon"
                autoComplete="off"
                type="tel"
                inputMode="tel"
                placeholder="05XX XXX XX XX"
                value={editFormData.phone}
                onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                className={kisiKutu()}
              />
            </KisiAlan>
            <KisiAlan id="kullanici-duzen-eposta" etiket="E-posta" ipucu={ogrenci ? 'Öğrenci e-postası personel adresi olamaz.' : 'Değişiklik bildirimi bu adrese gider.'}>
              <input
                id="kullanici-duzen-eposta"
                autoComplete="off"
                type="email"
                value={editFormData.email}
                onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                className={kisiKutu()}
              />
            </KisiAlan>
          </KisiIzgara>
          {ogrenci && (
            <VeliAlanlari
              idOnEki="kullanici-duzen"
              parents={editParents}
              setParents={setEditParents}
              setParentField={setEditParentField}
              parentErrors={editParentErrors}
              setParentErrors={setEditParentErrors}
            />
          )}
        </KisiBolum>

        {/* ---------------- Görev ve erişim / Sınıf ---------------- */}
        <KisiBolum formId={FORM_ID} kod="gorev" rol={rol}>
          {ogrenci ? (
            <KisiIzgara>
              <KisiAlan id="kullanici-duzen-sinif" etiket="Sınıf">
                <select
                  id="kullanici-duzen-sinif"
                  value={editFormData.classId}
                  onChange={(e) => {
                    const cls = classes.find((c) => c.id === e.target.value);
                    setEditFormData({ ...editFormData, classId: e.target.value, className: cls ? cls.name : editFormData.className });
                  }}
                  className={kisiKutu(null, 'cursor-pointer')}
                >
                  {classes
                    .filter((c) => dataService.canManageClass(c) || c.id === editFormData.classId)
                    .map((c) => (
                      <option key={c.id} value={c.id} className="bg-surface text-fg">
                        {c.name} ({c.gradeLevel || c.branch || 'Genel'})
                      </option>
                    ))}
                </select>
              </KisiAlan>
            </KisiIzgara>
          ) : (
            <CompactRow
              icon={BadgeCheck}
              title="Unvan, yetkiler ve sınıflar"
              info="Unvan, bölümler ve işlem izinleri Yetkiler penceresinden; derse girdiği ve gördüğü sınıflar Sınıflar ve dersler penceresinden verilir."
              actions={
                sinifDersVar || yetkiVar ? (
                  <>
                    {sinifDersVar && (
                      <button type="button" onClick={() => setSinifDersUser(editModalUser)} className="ui-btn ui-btn-secondary ui-btn-sm" id="edit-siniflar-btn" title="Derse girdiği ve gördüğü sınıflar, sınıf öğretmenliği">
                        <LayoutGrid className="w-3.5 h-3.5" /> Sınıflar ve dersler
                      </button>
                    )}
                    {yetkiVar && (
                      <button type="button" onClick={() => setYetkiTeacherId(editModalUser.id)} className="ui-btn ui-btn-secondary ui-btn-sm" id="edit-yetkiler-btn" title="Unvan, bölümler ve işlem izinleri">
                        <BadgeCheck className="w-3.5 h-3.5" /> Yetkiler
                      </button>
                    )}
                  </>
                ) : null
              }
            >
              <p className="text-xs text-muted">{unvanYazi ? `Unvan: ${unvanYazi}` : 'Unvan verilmemiş.'}</p>
            </CompactRow>
          )}
        </KisiBolum>

        {/* ---------------- Giriş ---------------- */}
        <KisiBolum formId={FORM_ID} kod="giris" rol={rol}>
          <KisiIzgara>
            <KisiAlan id="kullanici-duzen-kadi" etiket="Kullanıcı adı" zorunlu ipucu={ogrenci ? undefined : 'Küçük harf, rakam, - ve _ ; Türkçe karakter ve boşluk olmadan.'}>
              <input
                id="kullanici-duzen-kadi"
                autoComplete="off"
                type="text"
                required
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={editFormData.username}
                onChange={(e) => setEditFormData({ ...editFormData, username: trFold(e.target.value) })} // Aşama 154
                className={kisiKutu(null, 'font-mono')}
              />
            </KisiAlan>
          </KisiIzgara>
          {/* Aşama 182: şifre bölümü tek satır; kutu yalnız "Yeni şifre" ile açılır, açıklama ⓘ içinde */}
          <CompactRow
            icon={Key}
            title="Giriş şifresi"
            info="Verdiğiniz son şifre, kişi kendisi değiştirene kadar burada noktalı görünür (göz ile açılır). Kişinin kendi belirlediği şifre kimseye görünmez; unuttuysa Yeni şifre verin."
            actions={
              pwOpen ? (
                <>
                  <button type="button" onClick={handleGeneratePassword} className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" title="Rastgele şifre oluştur">
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Rastgele</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditFormData({ ...editFormData, newPassword: '' });
                      setEditPwOpen(false);
                      setCopiedPassword(false);
                    }}
                    className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-24"
                  >
                    Vazgeç
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setEditPwOpen(true)} className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" id="kullanici-duzen-yeni-sifre">
                  Yeni şifre
                </button>
              )
            }
          >
            {pwOpen && (
              <div className="relative mb-2">
                <input
                  autoComplete="off"
                  type="text"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-form-type="other"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoFocus={editPwOpen && !editFormData.newPassword}
                  aria-label="Yeni şifre"
                  placeholder={ogrenci ? 'En az 6 karakter' : 'En az 8 karakter, harf ve rakam'}
                  value={editFormData.newPassword}
                  onChange={(e) => setEditFormData({ ...editFormData, newPassword: e.target.value })}
                  className={`ui-field w-full pl-3 pr-16 font-mono ${showPassword ? '' : 'pw-mask'}`}
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  {editFormData.newPassword && (
                    <button
                      type="button"
                      onClick={handleCopyPassword}
                      className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm"
                      title={copiedPassword ? 'Kopyalandı' : 'Şifreyi kopyala'}
                      aria-label="Şifreyi kopyala"
                    >
                      {copiedPassword ? <Check className="w-3.5 h-3.5 text-success-fg" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm"
                    title={showPassword ? 'Gizle' : 'Göster'}
                    aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}
            {/* Aşama 262: verilen son şifre (öğrencideki gibi noktalı; yalnız yöneticiler, kendi hesabı hariç) */}
            {!pwOpen && editModalUser.id !== dataService.getCurrentTeacher()?.id && (
              <KayitliSifre tur={ogretmen ? 'teacher' : 'student'} kayitId={editModalUser.id} className="mb-2" />
            )}
            <label className="flex items-center gap-2 text-xs text-fg-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editFormData.mustChangePassword}
                onChange={(e) => setEditFormData({ ...editFormData, mustChangePassword: e.target.checked })}
                className="rounded border-line focus:ring-0"
              />
              <span>İlk girişte şifresini değiştirsin</span>
            </label>
          </CompactRow>
          {ogretmen && (
            <MailOptIn
              id="teacher-edit-notify"
              checked={notifyTeacher}
              onChange={setNotifyTeacher}
              label="Öğretmene değişiklikleri e-postayla bildir"
              hint={
                editFormData.newPassword
                  ? 'Değişen bilgiler ve yeni şifre öğretmenin e-posta adresine gider.'
                  : 'Yalnızca değişen bilgiler gider; hiçbir şey değişmediyse e-posta gönderilmez.'
              }
            />
          )}
        </KisiBolum>
      </KisiPenceresi>
      {/* Aşama 334: bilgileri düzenleme izni olan profil resmini de değiştirir (Kaydet ile yazılır) */}
      {resimAcik && (
        <React.Suspense fallback={null}>
          <ProfilResmiSecModal
            open
            onClose={() => setResimAcik(false)}
            kind={ogrenci ? 'student' : 'teacher'}
            rol={profilRol}
            person={{ id: editModalUser.id, name: editFormData.name, avatar: editFormData.avatar || undefined, gender: editFormData.gender || undefined }}
            onSave={async (avatar: string | undefined) => setEditFormData((f) => ({ ...f, avatar: avatar || '' }))}
          />
        </React.Suspense>
      )}
    </>
  );
}
export default KullaniciDuzenlePenceresi;
