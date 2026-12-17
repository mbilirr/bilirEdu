// Öğrenciler sayfası › öğrenci ekle / düzenle penceresi (Aşama 354a: ayrı parça, yalnız gerekince yüklenir)
import React, { Suspense, useState } from 'react';
import { KayitliSifre } from '../../ui/KayitliSifre';
import { Eye, EyeOff, Key, RefreshCw, Link2 } from 'lucide-react';
import { dataService } from '../../../services/dataService';
import { bugunTarih, yasHesapla } from '../../../lib/dogumTarihi';
import { formatClassDisplayName } from '../../../constants/schoolConstants';
import { cx } from '../../ui/kit';
import { KisiPenceresi, KisiBolum, KisiIzgara, KisiAlan, kisiKutu, VeliAlanlari } from '../../kisi/KisiFormu'; // Aşama 756
import { TcSatiri } from '../../kisi/TcSatiri';
import { CompactRow } from '../../ui/Compact';
import { emailIssue, normalizeTurkishPhone, PHONE_ERROR } from '../../../lib/importNormalize';
import { profilResmi } from '../../../lib/profilResmi';
import { ProfilResmiSecModal } from '../../ProfilResmiSecModal';
import { useOgrenciBaglam } from './useOgrenciYonetimi';
import { lazyNamed } from '../../../lib/lazyLoad';
import { useVeliDurumum } from '../../../services/veliService';

// Aşama 367: kayıtlı öğrencide Veliler başlığından açılır (bağlantı KAYITLI veli bilgisine gider)
const VeliBaglantisiPenceresi = lazyNamed<React.ComponentProps<typeof import('../../Veli/VeliBaglantisiPenceresi').VeliBaglantisiPenceresi>>(
  () => import('../../Veli/VeliBaglantisiPenceresi'),
  'VeliBaglantisiPenceresi'
);

export function OgrenciFormPenceresi() {
  const veli = useVeliDurumum();
  const [veliAcik, setVeliAcik] = useState(false);
  const { classes, canAddStudents, studentClassOptions, NO_CLASS, isNoBranchClass, gradeNumOf, PENDING_GRADE, pendingNoBranchGrades, setIsAddStudentOpen, editingStudent, isSavingStudent, studentName, setStudentName, studentEmail, setStudentEmail, studentPassword, setStudentPassword, showStudentPassword, setShowStudentPassword, studentClassId, setStudentClassId, studentNumber, setStudentNumber, studentPhone, setStudentPhone, studentAvatar, setStudentAvatar, studentGender, setStudentGender, genderTouchedRef, studentBirthDate, setStudentBirthDate, resimAcik, setResimAcik, studentFormError, studentEmailError, setStudentEmailError, studentPhoneError, setStudentPhoneError, parents, setParents, parentErrors, setParentErrors, setParentField, canTc, studentTc, setStudentTc, studentTcSaved, tcEditOpen, setTcEditOpen, pwEditOpen, setPwEditOpen, studentTcRemove, setStudentTcRemove, studentTcError, setStudentTcError, handleSaveStudent } = useOgrenciBaglam();
  // Aşama 756: ortak kişi formu (components/kisi/KisiFormu) — öğretmen ve öğrenci, yeni ve düzenle aynı pencere ve sıra:
  // Kimlik, İletişim, Sınıf, Giriş. Alanlar, denetimler ve kayıt işi (handleSaveStudent) aynı; yalnız yerleşim ortak parçada.
  const F = 'student-form';
  const pwOpen = !editingStudent || pwEditOpen || !!studentPassword;
  const yas = yasHesapla(studentBirthDate);
  return (
    <>
      <KisiPenceresi
        id="student-form-modal"
        formId={F}
        rol="ogrenci"
        yeni={!editingStudent}
        baslik={editingStudent ? studentName.trim() || editingStudent.name : studentName.trim() || 'Yeni öğrenci'}
        resim={profilResmi({ id: editingStudent?.id, name: studentName, avatar: studentAvatar, gender: studentGender || undefined }, 'student')}
        onResim={() => setResimAcik(true)}
        rozetler={
          editingStudent ? (
            <>
              {canTc && studentTcSaved === true && <span className="ui-chip ui-chip-success">TC kayıtlı</span>}
              {canTc && studentTcSaved === false && <span className="ui-chip ui-chip-warning">TC eksik</span>}
            </>
          ) : (
            <span className="ui-chip ui-chip-neutral">Hesap birlikte açılır</span>
          )
        }
        hata={studentFormError}
        kaydediliyor={isSavingStudent}
        anaYazi={editingStudent ? 'Kaydet' : 'Öğrenciyi ekle'}
        altNot={editingStudent ? undefined : '* zorunlu alanlar'}
        onClose={() => setIsAddStudentOpen(false)}
        onSubmit={handleSaveStudent}
      >
        {/* ---------------- Kimlik ---------------- */}
        <KisiBolum formId={F} kod="kimlik" rol="ogrenci">
          <KisiIzgara>
            <KisiAlan id="student-form-name" etiket="Ad Soyad" zorunlu>
              <input
                autoComplete="off"
                id="student-form-name"
                type="text"
                required
                value={studentName}
                onChange={(e) => {
                  const v = e.target.value;
                  setStudentName(v);
                  // Aşama 171: cinsiyet elle seçilmediyse addan tahmin (liste yalnız gerektiğinde yüklenir)
                  if (!genderTouchedRef.current) {
                    void import('../../../lib/cinsiyetTahmin').then(({ cinsiyetTahmin }) => {
                      if (!genderTouchedRef.current) setStudentGender(cinsiyetTahmin(v) || '');
                    });
                  }
                }}
                placeholder="Örn: Elif Kaya"
                className={kisiKutu()}
              />
            </KisiAlan>
            <KisiAlan id="student-form-number" etiket="Okul numarası" zorunlu ipucu="Öğrencinin giriş adıdır; kurumda tek olmalı.">
              <input
                autoComplete="off"
                id="student-form-number"
                type="text"
                required
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={studentNumber}
                onChange={(e) => setStudentNumber(e.target.value)}
                placeholder="Örn: 482"
                className={kisiKutu()}
              />
            </KisiAlan>
          </KisiIzgara>
          {/* Aşama 50/755: TC kimlik (isteğe bağlı) — yalnızca geri çevrilemez parmak izi saklanır */}
          {canTc && (
            <TcSatiri
              id="student-form-tc"
              yeni={!editingStudent}
              kayitli={studentTcSaved}
              deger={studentTc}
              setDeger={setStudentTc}
              sil={studentTcRemove}
              setSil={setStudentTcRemove}
              acik={tcEditOpen}
              setAcik={setTcEditOpen}
              hata={studentTcError}
              setHata={setStudentTcError}
              bilgi="İsteğe bağlı; deneme sonuçlarını öğrenciyle eşleştirmek için kullanılır."
            />
          )}
          <KisiIzgara>
            <KisiAlan id="student-form-gender" etiket="Cinsiyet">
              <select
                id="student-form-gender"
                value={studentGender}
                onChange={(e) => {
                  genderTouchedRef.current = true;
                  setStudentGender(e.target.value as '' | 'K' | 'E');
                }}
                className={kisiKutu(null, 'font-semibold cursor-pointer')}
              >
                <option value="">Seçiniz</option>
                <option value="K">Kız</option>
                <option value="E">Erkek</option>
              </select>
            </KisiAlan>
            <KisiAlan id="student-form-birth" etiket="Doğum tarihi" sag={yas !== null ? <span className="font-medium text-muted tabular-nums shrink-0">{yas} yaş</span> : undefined}>
              <input
                autoComplete="off"
                id="student-form-birth"
                type="date"
                min="1900-01-01"
                max={bugunTarih()}
                value={studentBirthDate}
                onChange={(e) => setStudentBirthDate(e.target.value)}
                className={kisiKutu(null, 'tabular-nums')}
              />
            </KisiAlan>
          </KisiIzgara>
        </KisiBolum>

        {/* ---------------- İletişim ---------------- */}
        <KisiBolum formId={F} kod="iletisim" rol="ogrenci">
          <KisiIzgara>
            <KisiAlan id="student-form-phone" etiket="Telefon" hata={studentPhoneError}>
              <input
                autoComplete="off"
                id="student-form-phone"
                type="tel"
                inputMode="tel"
                value={studentPhone}
                onChange={(e) => {
                  setStudentPhone(e.target.value);
                  if (studentPhoneError) setStudentPhoneError(null);
                }}
                onBlur={() => {
                  const n = normalizeTurkishPhone(studentPhone);
                  if (n.valid) setStudentPhone(n.value);
                  setStudentPhoneError(n.valid ? null : PHONE_ERROR);
                }}
                placeholder="05XX XXX XX XX"
                aria-invalid={!!studentPhoneError}
                aria-describedby={studentPhoneError ? 'student-form-phone-hata' : undefined}
                className={kisiKutu(studentPhoneError)}
              />
            </KisiAlan>
            <KisiAlan id="student-form-email" etiket="E-posta" hata={studentEmailError} ipucu="Öğrenci e-postası personel adresi olamaz.">
              <input
                autoComplete="off"
                id="student-form-email"
                type="email"
                value={studentEmail}
                onChange={(e) => {
                  setStudentEmail(e.target.value);
                  if (studentEmailError) setStudentEmailError(null);
                }}
                onBlur={() => setStudentEmailError(emailIssue(studentEmail))}
                placeholder="isteğe bağlı"
                aria-invalid={!!studentEmailError}
                aria-describedby={studentEmailError ? 'student-form-email-hata' : undefined}
                className={kisiKutu(studentEmailError)}
              />
            </KisiAlan>
          </KisiIzgara>
          {/* Aşama 69: veliler (isteğe bağlı, en çok 3) — K12'deki Veli (1), (2), (3) ile aynı */}
          <VeliAlanlari
            idOnEki="student-form"
            parents={parents}
            setParents={setParents}
            setParentField={setParentField}
            parentErrors={parentErrors}
            setParentErrors={setParentErrors}
            ek={
              editingStudent && veli?.gonderebilir ? (
                <button
                  type="button"
                  id="student-form-veli-baglanti"
                  className="ui-btn ui-btn-secondary ui-btn-sm"
                  onClick={() => setVeliAcik(true)}
                  title="Kayıtlı velilere haftalık özet bağlantısı (değişikliği önce kaydedin)"
                >
                  <Link2 className="w-3.5 h-3.5" /> Veli Bağlantısı
                </button>
              ) : null
            }
          />
        </KisiBolum>

        {/* ---------------- Sınıf ---------------- */}
        <KisiBolum formId={F} kod="gorev" rol="ogrenci">
          <KisiIzgara>
            <KisiAlan id="student-form-class" etiket="Sınıf" zorunlu>
              {/* Sınıf Seçimi (yalnızca sistemde kayıtlı / yetkili sınıflar) */}
              <select
                id="student-form-class"
                required
                value={studentClassId}
                onChange={(e) => setStudentClassId(e.target.value)}
                className={kisiKutu(null, 'font-semibold cursor-pointer')}
              >
                <option value="">Sınıf seçiniz *</option>
                {canAddStudents && <option value={NO_CLASS}>Sınıfsız (sınıfa bağlı değil)</option>}
                {editingStudent &&
                  studentClassId &&
                  studentClassId !== NO_CLASS &&
                  !studentClassOptions.some((c) => c.id === studentClassId) &&
                  classes
                    .filter((c) => c.id === studentClassId)
                    .map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {formatClassDisplayName(cls.name, cls.branch, cls.gradeLevel)}
                      </option>
                    ))}
                {studentClassOptions.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {formatClassDisplayName(cls.name, cls.branch, cls.gradeLevel)}
                    {isNoBranchClass(cls) ? ' (şubesiz)' : ''}
                  </option>
                ))}
                {pendingNoBranchGrades.length > 0 && (
                  <optgroup label="Şubesiz (kaydedince açılır)">
                    {pendingNoBranchGrades.map((c) => (
                      <option key={`g-${gradeNumOf(c)}`} value={`${PENDING_GRADE}${gradeNumOf(c)}`}>
                        {gradeNumOf(c)}. Sınıf (şubesiz)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </KisiAlan>
          </KisiIzgara>
        </KisiBolum>

        {/* ---------------- Giriş ---------------- */}
        <KisiBolum formId={F} kod="giris" rol="ogrenci">
          <KisiIzgara>
            <KisiAlan id="student-form-kadi" etiket="Kullanıcı adı" ipucu="Öğrenci, Öğrenci Portalı'ndan okul numarasıyla girer.">
              <input id="student-form-kadi" readOnly tabIndex={-1} value={studentNumber} placeholder="okul numarası" className={kisiKutu(null, 'font-mono text-muted')} />
            </KisiAlan>
          </KisiIzgara>
          {/* Giriş şifresi: gerçek giriş hesabı bu şifreyle açılır / güncellenir (yeni öğrencide zorunlu, hep açık) */}
          <CompactRow
            icon={Key}
            title={editingStudent ? 'Giriş şifresi' : 'Giriş şifresi *'}
            info="Öğrenci, giriş ekranındaki Öğrenci Portalı'ndan öğrenci numarası ve bu şifreyle girer; ilk girişte şifresini değiştirir. Kaydedince giriş bilgilerini WhatsApp / e-posta ile iletebileceğiniz pencere açılır. Verdiğiniz şifre, öğrenci değiştirene kadar yalnız yöneticilere noktalı gösterilir; öğrencinin kendi koyduğu şifre hiçbir yerde görünmez, unutulursa Yeni şifre verilir."
            actions={
              pwOpen ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setStudentPassword(dataService.generatePassword());
                      setShowStudentPassword(true);
                    }}
                    className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24"
                    title="Rastgele şifre oluştur"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Rastgele</span>
                  </button>
                  {editingStudent && (
                    <button
                      type="button"
                      onClick={() => {
                        setStudentPassword('');
                        setPwEditOpen(false);
                      }}
                      className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-24"
                    >
                      Vazgeç
                    </button>
                  )}
                </>
              ) : (
                <button type="button" onClick={() => setPwEditOpen(true)} className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24">
                  Yeni şifre
                </button>
              )
            }
          >
            {pwOpen ? (
              <div className="relative">
                <input
                  id="student-form-password"
                  type="text"
                  spellCheck={false}
                  autoCapitalize="none"
                  required={!editingStudent}
                  minLength={6}
                  autoFocus={!!editingStudent && pwEditOpen && !studentPassword}
                  autoComplete="off" data-lpignore="true" data-1p-ignore="true" data-form-type="other"
                  value={studentPassword}
                  onChange={(e) => setStudentPassword(e.target.value)}
                  placeholder="En az 6 karakter"
                  aria-label="Giriş şifresi"
                  className={cx(kisiKutu(), 'pr-10 font-mono font-bold tracking-wider', !showStudentPassword && 'pw-mask')}
                />
                <button
                  type="button"
                  onClick={() => setShowStudentPassword(!showStudentPassword)}
                  className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm absolute right-0.5 top-1/2 -translate-y-1/2"
                  title={showStudentPassword ? 'Gizle' : 'Göster'}
                  aria-label={showStudentPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showStudentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            ) : editingStudent ? (
              <KayitliSifre tur="student" kayitId={editingStudent.id} />
            ) : null}
          </CompactRow>
        </KisiBolum>
      </KisiPenceresi>
      {/* Aşama 334: profil resmi ortak pencereden (çizim, fotoğraf yükle, otomatik); Kaydet ile yazılır */}
      {resimAcik && (
        <ProfilResmiSecModal
          open
          onClose={() => setResimAcik(false)}
          kind="student"
          rol="student"
          person={{ id: editingStudent?.id || 'yeni', name: studentName || 'Öğrenci', avatar: studentAvatar || undefined, gender: studentGender || undefined }}
          onSave={async (avatar) => setStudentAvatar(avatar || '')}
        />
      )}
      {veliAcik && editingStudent && (
        <Suspense fallback={null}>
          <VeliBaglantisiPenceresi
            ogrenci={{ id: editingStudent.id, name: editingStudent.name }}
            altBaslik={classes.find((c) => c.id === editingStudent.classId)?.name}
            layerClass="z-(--z-pencere-ust)"
            onClose={() => setVeliAcik(false)}
          />
        </Suspense>
      )}
    </>
  );
}
export default OgrenciFormPenceresi;
