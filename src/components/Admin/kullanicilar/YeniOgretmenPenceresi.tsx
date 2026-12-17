// Kullanıcı yönetimi › yeni öğretmen hesabı penceresi (Aşama 354d: ayrı parça, yalnız açılınca yüklenir)
import React, { useState, useMemo } from 'react';
import { RefreshCw, Copy, Check } from 'lucide-react';
import { dataService } from '../../../services/dataService';
import { InfoTip } from '../../ui/Compact';
import { FieldLabel, MailOptIn, SelectBox } from '../../Teacher/FormParts';
import { ROLE_DEFS, roleLabel, roleFromBranch, type TeacherRole } from '../../../lib/teacherRoles';
import { EMPTY_GRADES, gradeOptionsFrom, gradesLabel, type TeacherGrades } from '../../../lib/teacherGrades';
import { GradeTicks, secimCls } from '../GradeTicks';
import { normalizeTurkishPhone, PHONE_ERROR, trFold } from '../../../lib/importNormalize';
import { teacherTcExists, teacherTcHash } from '../../../lib/teacherTc';
import { ekBilgiVar, ogretmenEkBilgiKaydet, type OgretmenEkBilgi } from '../../../lib/kisiKaydet'; // Aşama 757
import { sifreSorunu } from '../../../lib/sifreKurali';
import { appCopyFallback } from '../../../lib/appDialog';
import { KisiPenceresi, KisiBolum, KisiIzgara, KisiAlan, kisiKutu } from '../../kisi/KisiFormu'; // Aşama 756
import { TcSatiri } from '../../kisi/TcSatiri';
import { profilResmi, ogretmenProfilRol } from '../../../lib/profilResmi';
import { bugunTarih } from '../../../lib/dogumTarihi';
import { useBildirimKanali } from '../../../lib/bildirim';
import { WIDE_ROLES, wideRoleText, notifyTeacherByMail, ProfilResmiSecModal } from './ortak';

// =============================================================================
// Yeni öğretmen hesabı (yalnızca yönetici). Kayıt + giriş hesabı birlikte açılır.
// =============================================================================
export interface CreateTeacherAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (name: string) => void;
}

export const toUsernameSuggestion = (name: string) =>
  name
    .toLocaleLowerCase('tr')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .replace(/\./g, '')
    .slice(0, 30);

export const CreateTeacherAccountContent: React.FC<CreateTeacherAccountModalProps> = ({ onClose, onCreated }) => {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [branch, setBranch] = useState('');
  const [email, setEmail] = useState('');
  // Aşama 144: telefon ve doğum tarihi korumalı tabloya yazılır (Excel ile eklemeyle aynı veri)
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  // Aşama 171: cinsiyet (elle seçilmediyse addan tahmin)
  const [gender, setGender] = useState<'' | 'K' | 'E'>('');
  const genderTouched = React.useRef(false);
  const [contactNote, setContactNote] = useState<string | null>(null);
  // Aşama 254: kaydedilen yalnız geri çevrilemez parmak izidir (Aşama 755: sonradan Düzenle penceresinden de girilir)
  const [tc, setTc] = useState('');
  // Aşama 756: profil resmi yeni kayıtta da seçilir (öğrenci formuyla aynı); hesap açılınca yazılır
  const [avatar, setAvatar] = useState('');
  const [resimAcik, setResimAcik] = useState(false);
  const [password, setPassword] = useState(() => dataService.generatePassword());
  // Aşama 755: şifre kuralı yazarken denetlenir (sunucudaki createTeacherAccount ile aynı kural, sifreKurali.ts)
  const sifreUyari = password ? sifreSorunu(password, { identifier: username, name, personel: true }) : null;
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [created, setCreated] = useState<{ name: string; username: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [sendMail, setSendMail] = useState(true);
  const setMailNotice = useBildirimKanali(); // Aşama 353: ortak bildirim
  // Aşama 99b: kurumda açılan hesaba unvan / rol (genel yöneticinin kendi panelinde roller uygulanmadığı için yok)
  const roleUi = !dataService.isHeadAdmin() && dataService.isKurumAdmin() && !!dataService.getMyKurumId();
  const canMudur = dataService.isKurumGecis();
  const rolesOff = roleUi && dataService.getMyKurum().rolesEnabled !== true;
  const [roles, setRoles] = useState<TeacherRole[]>(['ogretmen']);
  const [roleNote, setRoleNote] = useState<{ ok: boolean; text: string } | null>(null);
  // Aşama 102: görebileceği kademeler (kurumdaki sınıflardan)
  const gradeOptions = useMemo(() => gradeOptionsFrom(dataService.getAllClasses()), []);
  const [grades, setGrades] = useState<TeacherGrades>(EMPTY_GRADES);
  const [gradeNote, setGradeNote] = useState<{ ok: boolean; text: string } | null>(null);
  // Aşama 107: geniş görüşlü rol seçilince kademeler "Tümü" kilitli görünür (rol yetkileri açıkken)
  const createWide = roleUi ? roles.filter((r) => WIDE_ROLES.includes(r)) : [];
  const createSeesAll = createWide.length > 0 && !rolesOff;
  // Aşama 147: unvan elle değiştirilmediyse branşa göre otomatik işaretlenir (Rehberlik → Rehberlik, diğer → Öğretmen)
  const [rolesTouched, setRolesTouched] = useState(false);
  const changeBranch = (v: string) => {
    setBranch(v);
    if (!rolesTouched) setRoles([roleFromBranch(v)]);
  };
  const toggleRole = (r: TeacherRole) => {
    setRolesTouched(true);
    setRoles((cur) => {
      if (cur.includes(r)) return cur.filter((x) => x !== r);
      // Zümre başkanı öğretmen rolüyle birlikte verilir
      return r === 'zumre_baskani' && !cur.includes('ogretmen') ? [...cur, r, 'ogretmen'] : [...cur, r];
    });
  };

  // Aşama 757: ek bilgiler yazılamazsa bekletilir; "Tekrar dene" aynı bilgiyi yeniden gönderir (hesap yeniden açılmaz)
  const [ekBekleyen, setEkBekleyen] = useState<{ teacherId: string; ek: OgretmenEkBilgi; hata: string } | null>(null);
  const [ekDeneniyor, setEkDeneniyor] = useState(false);
  const ekBilgiYaz = async (teacherId: string, ek: OgretmenEkBilgi) => {
    if (!ekBilgiVar(ek)) {
      setEkBekleyen(null);
      return;
    }
    try {
      await ogretmenEkBilgiKaydet(teacherId, ek);
      setEkBekleyen(null);
      if (ek.roller) setRoleNote({ ok: true, text: `Unvan: ${ek.roller.map(roleLabel).join(', ')}` });
      if (ek.kademe) setGradeNote({ ok: true, text: `Kademe: ${gradesLabel(ek.kademe.sel)}` });
    } catch (er: any) {
      setEkBekleyen({ teacherId, ek, hata: er?.message || 'hata' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const phoneN = normalizeTurkishPhone(phone);
    if (!phoneN.valid) {
      setError(PHONE_ERROR);
      return;
    }
    if (sifreUyari) {
      setError(sifreUyari); // Aşama 755: hesap açılmadan önce
      return;
    }
    setIsSaving(true);
    try {
      // Aşama 254: TC yazıldıysa hesap açılmadan önce denetlenir (geçersiz ya da kurumda kayıtlıysa hesap açılmaz)
      let tcHash: string | null = null;
      if (tc.trim()) {
        tcHash = await teacherTcHash(tc);
        if (await teacherTcExists(tcHash)) throw new Error('Bu TC kimlik numarasıyla kayıtlı bir öğretmen zaten var.');
      }
      const wanted = roleUi ? roles.filter((r) => r !== 'zumre_baskani' || branch.trim()) : [];
      const res = await dataService.createTeacherAccount({ name, username, branch, email, password, gender: gender || undefined });
      // Aşama 757: telefon / doğum tarihi, TC, unvan ve kademe TEK işlemde yazılır (kisi_ogretmen_kaydet).
      // Biri hata verirse hiçbiri yazılmaz; hesap açık kalır ve sonuç ekranındaki "Tekrar dene" aynı işi yeniden yapar.
      const ek: OgretmenEkBilgi = {
        ...(phoneN.value || birthDate ? { iletisim: { phone: phoneN.value, birthDate } } : {}),
        ...(tcHash ? { tc: { islem: 'yaz' as const, hash: tcHash } } : {}),
        ...(wanted.length ? { roller: wanted } : {}),
        ...(!createSeesAll && (grades.all || grades.grades.length) ? { kademe: { sel: grades, authId: res.teacher.auth_user_id } } : {}),
      };
      await ekBilgiYaz(res.teacher.id, ek);
      if (avatar) {
        try {
          await dataService.adminUpdateUserProfile(res.teacher.id, { avatar });
        } catch (er: any) {
          setContactNote(`Profil resmi kaydedilemedi (${er?.message || 'hata'}). Düzenle penceresinden yeniden seçin.`);
        }
      }
      setTc('');
      setCreated({ name: res.teacher.name, username: res.teacher.username, password: res.password });
      onCreated(res.teacher.name);
      // Hesap bilgileri öğretmenin e-posta adresine gönderilir (adres kayıttan okunur)
      if (sendMail && email.trim()) {
        setMailNotice({ tone: 'info', text: 'Giriş bilgileri öğretmene e-postayla gönderiliyor…' });
        notifyTeacherByMail(res.teacher.id, 'created', { password: res.password }).then(setMailNotice);
      } else if (sendMail) {
        setMailNotice({ tone: 'warning', text: 'E-posta adresi yazılmadığı için e-posta gönderilmedi; bilgileri aşağıdan kopyalayıp iletin.' });
      }
    } catch (err: any) {
      setError(err?.message || 'Öğretmen hesabı açılamadı.');
    } finally {
      setIsSaving(false);
    }
  };

  const credentialText = created
    ? `Merhaba ${created.name},\nbiliredu öğretmen giriş bilgileriniz:\nAdres: ${window.location.origin}\nGiriş ekranında "Öğretmen" sekmesini seçiniz.\nKullanıcı adı: ${created.username}\nŞifre: ${created.password}\nGiriş yaptıktan sonra profil menüsünden şifrenizi değiştiriniz.`
    : '';

  // Aşama 236: kutular ui-field (32 px, 12 px yazı), seçim düğmeleri GradeTicks ile aynı ölçü (secimCls).
  const noteCls = (tone: 'ok' | 'warn' | 'info' | 'danger') =>
    `px-3 py-2 rounded-lg text-xs font-medium ${
      tone === 'ok'
        ? 'bg-success-soft text-success-fg'
        : tone === 'warn'
          ? 'bg-warning-soft text-warning-fg'
          : tone === 'danger'
            ? 'bg-danger-soft text-danger-fg'
            : 'bg-info-soft text-info-fg'
    }`;

  // Aşama 756: ortak kişi formu (öğretmen/öğrenci, yeni/düzenle aynı pencere ve sıra: Kimlik, İletişim, Görev ve erişim, Giriş).
  // Alanlar ve kayıt işi aynı; yalnız yerleşim ortak parçaya taşındı. Profil resmi seçilirse hesap açılınca yazılır.
  const profilRol = ogretmenProfilRol({ branch }, roles);
  const resim = profilResmi({ id: 'yeni', name: name || '?', avatar: avatar || undefined, gender: gender || undefined }, profilRol);
  const sonuc = created ? (
    <>
      <div className={noteCls('ok')}>Hesap açıldı. Şifre güvenlik nedeniyle saklanmaz; bu pencereyi kapatmadan önce öğretmene iletiniz.</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="px-3 py-2 rounded-lg bg-surface-2 border border-line">
          <span className="block text-xs text-muted">Kullanıcı adı</span>
          <span className="font-mono text-sm font-semibold text-fg select-all">{created.username}</span>
        </div>
        <div className="px-3 py-2 rounded-lg bg-surface-2 border border-line">
          <span className="block text-xs text-muted">Şifre</span>
          <span className="font-mono text-sm font-semibold text-fg select-all">{created.password}</span>
        </div>
      </div>
      {ekBekleyen && (
        <div className={`${noteCls('warn')} flex flex-wrap items-center gap-2`} id="teacher-create-ek-bekleyen">
          <span className="flex-1 min-w-0">
            Hesap açıldı, ancak telefon / TC / unvan / kademe bilgileri kaydedilemedi ({ekBekleyen.hata}). Hiçbiri yarım yazılmadı.
          </span>
          <button
            type="button"
            className="ui-btn ui-btn-secondary ui-btn-sm"
            disabled={ekDeneniyor}
            onClick={async () => {
              setEkDeneniyor(true);
              await ekBilgiYaz(ekBekleyen.teacherId, ekBekleyen.ek);
              setEkDeneniyor(false);
            }}
          >
            {ekDeneniyor ? 'Deneniyor…' : 'Tekrar dene'}
          </button>
        </div>
      )}
      {contactNote && <div className={noteCls('warn')}>{contactNote}</div>}
      {roleNote && (
        <div id="teacher-create-role-note" className={noteCls(roleNote.ok ? 'info' : 'warn')}>
          {roleNote.text}
        </div>
      )}
      {gradeNote && (
        <div id="teacher-create-grade-note" className={noteCls(gradeNote.ok ? 'info' : 'warn')}>
          {gradeNote.text}
        </div>
      )}
    </>
  ) : null;

  return (
    <>
    <KisiPenceresi
      id="teacher-create-modal"
      formId="teacher-create-form"
      rol="ogretmen"
      yeni
      baslik={created ? created.name : name.trim() || 'Yeni öğretmen'}
      resim={resim}
      onResim={created ? undefined : () => setResimAcik(true)}
      rozetler={created ? <span className="ui-chip ui-chip-success">Hesap açıldı</span> : <span className="ui-chip ui-chip-neutral">Hesap birlikte açılır</span>}
      hata={error}
      kaydediliyor={isSaving}
      anaYazi={isSaving ? 'Hesap açılıyor...' : 'Hesabı aç'}
      altNot="* zorunlu alanlar"
      onClose={onClose}
      onSubmit={handleSubmit}
      sonuc={sonuc}
      sonucDugmeleri={
        <>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(credentialText);
                setCopied(true);
              } catch {
                void appCopyFallback('Giriş bilgileri', credentialText);
              }
            }}
            className="ui-btn ui-btn-secondary"
          >
            {copied ? <Check className="text-success-fg" /> : <Copy />}
            <span>{copied ? 'Kopyalandı' : 'Bilgileri Kopyala'}</span>
          </button>
          <button type="button" onClick={onClose} className="ui-btn ui-btn-primary">
            Kapat
          </button>
        </>
      }
    >
      <KisiBolum formId="teacher-create-form" kod="kimlik" rol="ogretmen">
        <KisiIzgara>
          <KisiAlan id="teacher-create-name" etiket="Ad Soyad" zorunlu>
            <input
              id="teacher-create-name"
              autoComplete="off"
              autoFocus
              required
              value={name}
              onChange={(e) => {
                const v = e.target.value;
                setName(v);
                if (!usernameTouched) setUsername(toUsernameSuggestion(v));
                if (!genderTouched.current) {
                  void import('../../../lib/cinsiyetTahmin').then(({ cinsiyetTahmin }) => {
                    if (!genderTouched.current) setGender(cinsiyetTahmin(v) || '');
                  });
                }
              }}
              placeholder="Örn: Ayşe Demir"
              className={kisiKutu()}
            />
          </KisiAlan>
          <KisiAlan id="teacher-create-branch" etiket="Branş / Görev">
            <input id="teacher-create-branch" autoComplete="off" value={branch} onChange={(e) => changeBranch(e.target.value)} placeholder="Örn: Matematik" className={kisiKutu()} />
          </KisiAlan>
        </KisiIzgara>
        {/* Aşama 254/755: TC yalnız parmak izi olarak saklanır; sonra Düzenle penceresinden de girilir */}
        <TcSatiri
          id="teacher-create-tc"
          yeni
          kayitli={null}
          deger={tc}
          setDeger={setTc}
          sil={false}
          setSil={() => {}}
          acik
          setAcik={() => {}}
          hata={null}
          setHata={() => {}}
          bilgi="İsteğe bağlı; kurumda aynı TC ile ikinci öğretmen açılmasını önler."
        />
        <KisiIzgara>
          <KisiAlan id="teacher-create-gender" etiket="Cinsiyet">
            <SelectBox
              id="teacher-create-gender"
              value={gender}
              onChange={(e) => {
                genderTouched.current = true;
                setGender(e.target.value as '' | 'K' | 'E');
              }}
            >
              <option value="">Seçiniz</option>
              <option value="K">Kadın</option>
              <option value="E">Erkek</option>
            </SelectBox>
          </KisiAlan>
          <KisiAlan id="teacher-create-birth" etiket="Doğum tarihi">
            <input autoComplete="off" type="date" id="teacher-create-birth" min="1900-01-01" max={bugunTarih()} value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className={kisiKutu(null, 'tabular-nums')} />
          </KisiAlan>
        </KisiIzgara>
      </KisiBolum>

      <KisiBolum formId="teacher-create-form" kod="iletisim" rol="ogretmen">
        <KisiIzgara>
          <KisiAlan id="teacher-create-phone" etiket="Telefon">
            <input autoComplete="off" type="tel" inputMode="tel" id="teacher-create-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05XX XXX XX XX" className={kisiKutu()} />
          </KisiAlan>
          <KisiAlan id="teacher-create-email" etiket="E-posta" ipucu="Giriş bilgileri bu adrese gönderilebilir.">
            <input id="teacher-create-email" autoComplete="off" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="isteğe bağlı" className={kisiKutu()} />
          </KisiAlan>
        </KisiIzgara>
      </KisiBolum>

      <KisiBolum formId="teacher-create-form" kod="gorev" rol="ogretmen">
        {/* Aşama 99b: unvan / rol (kurumda) */}
        {roleUi && (
          <div id="teacher-create-roles">
            <FieldLabel>Unvan / Rol</FieldLabel>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Unvan / Rol">
              {ROLE_DEFS.filter((r) => r.code !== 'mudur' || canMudur).map((r) => {
                const on = roles.includes(r.code);
                const locked = r.code === 'zumre_baskani' && !branch.trim();
                return (
                  <button
                    key={r.code}
                    type="button"
                    id={`teacher-create-role-${r.code}`}
                    aria-pressed={on}
                    disabled={locked || (r.code === 'ogretmen' && on && roles.includes('zumre_baskani'))}
                    title={locked ? 'Zümre başkanı için önce branşı yazın' : r.description}
                    onClick={() => toggleRole(r.code)}
                    className={secimCls(on)}
                  >
                    {on && <Check className="w-3.5 h-3.5" />}
                    {r.short}
                  </button>
                );
              })}
            </div>
            {rolesOff && (
              <p className="text-xs font-medium text-warning-fg mt-1.5" id="teacher-create-roles-off">
                Kurumda rol yetkileri kapalı: roller kaydedilir, rol yetkileri açılınca uygulanır.
              </p>
            )}
            <p className="text-xs text-muted mt-1.5">Sonradan Düzenle › Yetkiler bölümünden değiştirilir.</p>
          </div>
        )}
        <GradeTicks
          id="teacher-create-grades"
          options={gradeOptions}
          value={grades}
          onChange={setGrades}
          roleNote={createSeesAll ? `${wideRoleText(createWide)} rolü gereği kurumdaki bütün sınıf ve öğrencileri görür; kademe seçmek gerekmez.` : undefined}
        />
        <p className="text-xs text-muted flex items-center gap-1">
          Sınıflar ve dersler, tek tek sınıf / öğrenci erişimi
          <InfoTip text="Hesap açıldıktan sonra Düzenle penceresindeki Sınıflar ve dersler / Yetkiler düğmeleriyle ya da listedeki kalkan (erişim) düğmesiyle verilir." />
        </p>
      </KisiBolum>

      <KisiBolum formId="teacher-create-form" kod="giris" rol="ogretmen">
        <KisiIzgara>
          <KisiAlan id="teacher-create-username" etiket="Kullanıcı adı" zorunlu ipucu="Küçük harf, rakam, - ve _ ; Türkçe karakter ve boşluk olmadan.">
            <input
              id="teacher-create-username"
              autoComplete="off"
              required
              value={username}
              onChange={(e) => {
                setUsernameTouched(true);
                setUsername(trFold(e.target.value)); // Aşama 154: ş→s, ı→i (giriş adı yalnız ASCII)
              }}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Örn: aysedemir"
              className={kisiKutu(null, 'font-mono')}
            />
          </KisiAlan>
          <KisiAlan id="teacher-create-password" etiket="Giriş şifresi" zorunlu hata={sifreUyari} ipucu="En az 8 karakter, harf ve rakam.">
            <div className="flex items-center gap-2">
              <input
                id="teacher-create-password"
                required
                minLength={8}
                aria-invalid={!!sifreUyari}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="off" data-lpignore="true" data-1p-ignore="true" data-form-type="other"
                className={kisiKutu(sifreUyari, 'font-mono font-semibold')}
              />
              <button type="button" onClick={() => setPassword(dataService.generatePassword())} className="ui-btn ui-btn-secondary shrink-0" title="Yeni şifre üret">
                <RefreshCw />
                <span>Üret</span>
              </button>
            </div>
          </KisiAlan>
        </KisiIzgara>
        <MailOptIn
          id="teacher-create-notify"
          checked={sendMail}
          onChange={setSendMail}
          label="Giriş bilgilerini öğretmene e-postayla gönder"
          hint={email.trim() ? 'Kullanıcı adı, şifre ve giriş adresi öğretmenin e-posta adresine gider.' : 'Göndermek için İletişim bölümüne öğretmenin e-posta adresini yazın.'}
        />
      </KisiBolum>
    </KisiPenceresi>
      {resimAcik && (
        <React.Suspense fallback={null}>
          <ProfilResmiSecModal
            open
            onClose={() => setResimAcik(false)}
            kind="teacher"
            rol={profilRol}
            person={{ id: 'yeni', name: name || 'Öğretmen', avatar: avatar || undefined, gender: gender || undefined }}
            onSave={async (a: string | undefined) => setAvatar(a || '')}
          />
        </React.Suspense>
      )}
    </>
  );
};

export const CreateTeacherAccountModal: React.FC<CreateTeacherAccountModalProps> = (props) =>
  props.isOpen ? <CreateTeacherAccountContent {...props} /> : null;
