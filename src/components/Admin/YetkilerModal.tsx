import React, { useEffect, useMemo, useState } from 'react';
import { InfoTip } from '../ui/Compact'; // Aşama 187
import { ShieldCheck, Save, Loader2, Lock, AlertTriangle, Info, Check } from 'lucide-react';
import type { Teacher } from '../../types';
import { dataService } from '../../services/dataService';
import { Modal, cx } from '../ui/kit';
import {
  ROLE_DEFS,
  ROLE_BY_CODE,
  roleLabel,
  sortRoles,
  SECTION_DEFS,
  roleOpensSection,
  PERM_DEFS,
  PERM_PREFIX,
  isPermEntry,
  isIdare,
  roleOpensPerm,
  roleFromBranch,
  saveTeacherRoles,
  saveTeacherSections,
  saveTeacherYetkiler,
  fetchTeacherRoles,
  fetchTeacherSections,
  ALAN_DEFS,
  fetchIdareAlan,
  saveIdareAlan,
  fetchTakipDuzey,
  saveTakipDuzey,
  type IdareAlan,
  type TeacherRole,
  type SectionAccess,
  type SectionMode,
} from '../../lib/teacherRoles';
import { secimCls } from './GradeTicks'; // Aşama 459: düzey seçimi ortak seçim etiketiyle
import { gradeOptionsFrom } from '../../lib/teacherGrades';
import { duzeyYazi } from '../../lib/takipKapsami';
import { yetkiOnizle, type YetkiOnizleme } from '../../services/yonetimService'; // Aşama 663

// ============================================================================
// Aşama 143: YETKİLER PENCERESİ — bir kişinin unvanı (rolü), bölümleri ve işlem izinleri tek yerde.
//  - Unvan: bugünkü "Rol ver" (set_teacher_roles)
//  - Bölümler / İşlemler: Rolden / Açık / Kapalı; ikisi aynı kayıtta (set_teacher_yetkiler, sql/143)
//  - "Rolden" yazısı, seçili unvana göre o an ne olacağını gösterir (veritabanı kurallarıyla aynı).
// Küçük pencere; tüm kutu ve düğmeler aynı yükseklikte (2rem), düğmeler eşit genişlikte.
// ============================================================================

const BTN = 'ui-btn ui-btn-sm h-8 w-28 justify-center';
const SEG = 'h-8 w-14 inline-flex items-center justify-center text-xs font-semibold transition-colors'; // Aşama 352: 32 px
const TAB = 'ui-seg-btn flex-1'; // Aşama 352: ortak bölmeli seçim
const MODE_OPTS: Array<{ mode: SectionMode; label: string }> = [
  { mode: 'role', label: 'Rolden' },
  { mode: 'allow', label: 'Açık' },
  { mode: 'deny', label: 'Kapalı' },
];

// Aşama 146: Kullanıcı Bilgileri penceresi (z-(--z-pencere)) ve bildirim (z-(--z-bildirim)) üstünde açılır
const YETKI_LAYER = 'z-(--z-pencere-ust)';

export type YetkiTab = 'unvan' | 'bolum' | 'islem' | 'onizle'; // Aşama 663: onizle = Ne görür?
type RoleSettings = { rehberlik_ogrenci_ekle?: boolean; olcme_ogrenci_ekle?: boolean } | null;

// Aşama 98: rol yetkileri kapalıyken verilen rol ve izinler uygulanmaz
export const RolesOffWarning: React.FC<{ id: string }> = ({ id }) => (
  <p id={id} role="note" className="flex items-start gap-1.5 rounded-lg bg-warning-soft text-warning-fg px-2.5 py-1.5 text-xs font-semibold">
    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
    <span>
      Bu kurumda <b>Rol yetkileri kapalı</b>. Verdiğiniz roller ve izinler kaydedilir ama uygulanmaz; açmak için Roller ve yetkiler &gt; Rol
      yetkileri (genel yönetici). Tek istisna: İşlemler &gt; <b>Öğrenci düzenleme</b> “Açık” ise rol yetkileri kapalıyken de geçerlidir.
    </span>
  </p>
);

const modeOf = (access: SectionAccess, key: string): SectionMode =>
  access.allow.includes(key) ? 'allow' : access.deny.includes(key) ? 'deny' : 'role';

const SegRow: React.FC<{
  label: string;
  hint?: string;
  mode: SectionMode;
  byRole: boolean | null;
  disabled?: boolean;
  onMode: (m: SectionMode) => void;
  dataKey: string;
}> = ({ label, hint, mode, byRole, disabled, onMode, dataKey }) => {
  const effective = mode === 'allow' ? true : mode === 'deny' ? false : byRole;
  return (
    <li className="flex items-center gap-2 px-2.5 py-1.5" data-yetki={dataKey} title={hint}>
      <span className="flex-1 min-w-0">
        <span className="block text-xs font-semibold text-fg truncate">{label}</span>
        <span className={cx('block text-xs', effective === true ? 'text-success-fg' : effective === false ? 'text-subtle' : 'text-muted')}>
          {effective === null ? 'Kurum ayarına göre' : effective ? 'Açık' : 'Kapalı'}
          {mode === 'role' ? ' (rolüne göre)' : ' (özel izin)'}
        </span>
      </span>
      <span className="inline-flex rounded-lg border border-line-strong overflow-hidden shrink-0 divide-x divide-line-strong">
        {MODE_OPTS.map((o) => {
          const on = mode === o.mode;
          // Aşama 147: "Rolden" seçiliyken unvanın verdiği sonuç Açık / Kapalı düğmesinde açık renkle işaretlenir
          const fromRole = mode === 'role' && byRole !== null && o.mode === (byRole ? 'allow' : 'deny');
          return (
            <button
              key={o.mode}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => onMode(o.mode)}
              title={fromRole ? `Unvanından ${byRole ? 'açık' : 'kapalı'}` : undefined}
              className={cx(
                SEG,
                'disabled:cursor-not-allowed',
                on
                  ? o.mode === 'deny'
                    ? 'bg-danger-soft text-danger-fg'
                    : o.mode === 'allow'
                      ? 'bg-success-soft text-success-fg'
                      : 'bg-brand-soft text-fg'
                  : fromRole
                    ? byRole
                      ? 'bg-success-soft text-success-fg'
                      : 'bg-danger-soft text-danger-fg' // Aşama 148: unvanın vermediği yetki kırmızı
                    : 'bg-surface text-muted hover:bg-surface-2 disabled:opacity-60'
              )}
              data-mode={o.mode}
              data-rolden={fromRole ? '1' : undefined}
            >
              {o.label}
            </button>
          );
        })}
      </span>
    </li>
  );
};

// Aşama 434: görev alanı satırı (Açık / Kapalı). Kapalı alanda kişi kayıt yapamaz, görmeye devam eder.
const AlanRow: React.FC<{ alan: IdareAlan; label: string; hint: string; kapali: boolean; disabled?: boolean; onChange: (kapali: boolean) => void }> = ({
  alan,
  label,
  hint,
  kapali,
  disabled,
  onChange,
}) => (
  <li className="flex items-center gap-2 px-2.5 py-1.5" data-alan={alan}>
    <span className="flex-1 min-w-0">
      <span className="block text-xs font-semibold text-fg truncate">{label}</span>
      <span className={cx('block text-xs truncate', kapali ? 'text-danger-fg' : 'text-muted')} title={hint}>
        {kapali ? 'Kapalı · yalnız görür' : hint}
      </span>
    </span>
    <span className="inline-flex rounded-lg border border-line-strong overflow-hidden shrink-0 divide-x divide-line-strong" role="group" aria-label={label}>
      {([false, true] as const).map((k) => {
        const on = kapali === k;
        return (
          <button
            key={String(k)}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(k)}
            className={cx(
              SEG,
              'disabled:cursor-not-allowed',
              on ? (k ? 'bg-danger-soft text-danger-fg' : 'bg-success-soft text-success-fg') : 'bg-surface text-muted hover:bg-surface-2 disabled:opacity-60'
            )}
            data-alan-mode={k ? 'kapali' : 'acik'}
          >
            {k ? 'Kapalı' : 'Açık'}
          </button>
        );
      })}
    </span>
  </li>
);

// Aşama 663: "Bu kişi ne görür?" — KAYITLI duruma göre, veritabanının kendi kurallarıyla (sql/663). Yalnız okur.
const DURUM_YAZI: Record<string, string> = { suspended: 'askıda', pending: 'onay bekliyor', rejected: 'reddedildi' };
const OnizlemeSekmesi: React.FC<{ teacherId: string; roleSettings: RoleSettings; degisti: boolean }> = ({ teacherId, roleSettings, degisti }) => {
  const [o, setO] = useState<YetkiOnizleme | string | null>(null);
  useEffect(() => {
    let iptal = false;
    yetkiOnizle(teacherId)
      .then((r) => !iptal && setO(r))
      .catch(() => !iptal && setO('Önizleme okunamadı.'));
    return () => {
      iptal = true;
    };
  }, [teacherId]);
  if (o === null)
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted" id="yetkiler-onizle-yukleniyor">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Okunuyor…
      </p>
    );
  if (typeof o === 'string')
    return (
      <p role="alert" className="text-xs font-semibold text-danger-fg" id="yetkiler-onizle-hata">
        {o}
      </p>
    );
  const not = (metin: string, id: string) => (
    <p className="flex items-start gap-1.5 rounded-lg bg-warning-soft text-warning-fg px-2.5 py-1.5 text-xs font-semibold" id={id}>
      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
      <span>{metin}</span>
    </p>
  );
  if (!o.giris)
    return not(
      o.durum && o.durum !== 'approved' ? `Hesap ${DURUM_YAZI[o.durum] || o.durum}: sisteme giremez.` : 'Giriş hesabı yok: sisteme giremez.',
      'yetkiler-onizle-giris'
    );
  const satir = (key: string, label: string, acik: boolean, neden: string, [evet, hayir] = ['Görür', 'Görmez']) => (
    <li key={key} className="flex items-center gap-2 px-2.5 py-1.5" data-onizle={key}>
      <span className="flex-1 min-w-0 text-xs font-semibold text-fg truncate">{label}</span>
      <span className={cx('text-xs shrink-0', acik ? 'text-success-fg font-semibold' : 'text-subtle')}>
        {acik ? evet : hayir}
        {neden && <span className="text-muted font-normal"> · {neden}</span>}
      </span>
    </li>
  );
  return (
    <div className="space-y-2.5" id="yetkiler-onizle">
      <p className="text-xs text-muted flex items-center gap-1">
        <span>{o.idare ? 'İdare: bütün bölüm ve işlemler açık.' : o.roller.length ? `Unvan: ${sortRoles(o.roller as TeacherRole[]).map(roleLabel).join(', ')}` : 'Kayıtlı unvanı yok.'}</span>
        <InfoTip text="Kişinin kayıtlı unvanı, kişiye özel izinleri, kurumun açık bölümleri ve rol yetkileri birlikte hesaplanır; sunucu da aynı kuralı uygular." />
      </p>
      {degisti && not("Kaydedilmemiş değişiklik var; bu liste kayıtlı duruma göredir. Kaydet'ten sonra yeniden açın.", 'yetkiler-onizle-kaydedilmedi')}
      <p className="ui-eyebrow">Bölümler</p>
      <ul className="rounded-lg border border-line divide-y divide-line" aria-label="Görebildiği bölümler">
        {SECTION_DEFS.map((d) =>
          satir(d.key, d.label, !!o.bolumler[d.key], o.kurumKapali.includes(d.key) ? 'kurumda kapalı' : '')
        )}
      </ul>
      <p className="ui-eyebrow">İşlemler</p>
      {!o.rollerAcik && !o.idare ? (
        <p className="text-xs text-muted" id="yetkiler-onizle-roller-kapali">Rol yetkileri kapalı: işlemlerde kurumun genel ayarı geçerlidir.</p>
      ) : (
        <ul className="rounded-lg border border-line divide-y divide-line" aria-label="Yapabildiği işlemler">
          {PERM_DEFS.map((d) => {
            const m = o.izinler[d.key];
            const acik = o.idare || (m ? m === 'allow' : roleOpensPerm(o.roller, d.key, roleSettings) === true);
            return satir(PERM_PREFIX + d.key, d.label, acik, o.idare ? '' : m ? 'özel izin' : 'unvanından', ['Yapar', 'Yapamaz']);
          })}
        </ul>
      )}
    </div>
  );
};

export const YetkilerModal: React.FC<{
  teacher: Teacher;
  roles: TeacherRole[];
  access: SectionAccess;
  canGiveMudur: boolean;
  rolesOff?: boolean;
  roleSettings: RoleSettings;
  initialTab?: YetkiTab;
  onClose: () => void;
  onSaved: (r: { roles: TeacherRole[]; access: SectionAccess }) => void;
}> = ({ teacher, roles, access, canGiveMudur, rolesOff, roleSettings, initialTab = 'unvan', onClose, onSaved }) => {
  const [tab, setTab] = useState<YetkiTab>(initialTab);
  // Aşama 147: kayıtlı unvanı olmayan öğretmende branşına göre unvan işaretli gelir (Kaydet ile kaydedilir)
  const suggested = roles.length === 0 && !teacher.isAdmin ? roleFromBranch(teacher.branch) : null;
  const [sel, setSel] = useState<TeacherRole[]>(suggested ? [suggested] : roles);
  const initialModes = useMemo(() => {
    const m: Record<string, SectionMode> = {};
    SECTION_DEFS.forEach((d) => (m[d.key] = modeOf(access, d.key)));
    PERM_DEFS.forEach((d) => (m[PERM_PREFIX + d.key] = modeOf(access, PERM_PREFIX + d.key)));
    return m;
  }, [access]);
  const [modes, setModes] = useState<Record<string, SectionMode>>(initialModes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Aşama 434: Müdür Yardımcısının görev alanları (veritabanında yalnız kapalılar; açılınca bir kez okunur)
  // undefined = okunuyor, null = 434 SQL'i kurulu değil (bölüm gösterilmez)
  const [alanIlk, setAlanIlk] = useState<IdareAlan[] | null | undefined>(undefined);
  const [alanKapali, setAlanKapali] = useState<IdareAlan[]>([]);
  useEffect(() => {
    let iptal = false;
    if (!teacher.kurumId) {
      setAlanIlk(null);
      return;
    }
    fetchIdareAlan(teacher.id)
      .then((k) => {
        if (iptal) return;
        setAlanIlk(k);
        setAlanKapali(k || []);
      })
      .catch(() => !iptal && setAlanIlk(null));
    return () => {
      iptal = true;
    };
  }, [teacher.id, teacher.kurumId]);

  // Aşama 459: takip ettiği sınıf düzeyleri (Müdür Yardımcısı ve Rehberlik). undefined = okunuyor, null = 459 SQL'i yok
  const [duzeyIlk, setDuzeyIlk] = useState<number[] | null | undefined>(undefined);
  const [duzeySec, setDuzeySec] = useState<number[]>([]);
  useEffect(() => {
    let iptal = false;
    if (!teacher.kurumId) {
      setDuzeyIlk(null);
      return;
    }
    fetchTakipDuzey(teacher.id)
      .then((d) => {
        if (iptal) return;
        setDuzeyIlk(d);
        setDuzeySec(d || []);
      })
      .catch(() => !iptal && setDuzeyIlk(null));
    return () => {
      iptal = true;
    };
  }, [teacher.id, teacher.kurumId]);
  const duzeySecenek = useMemo(() => {
    const kurumun = dataService.getAllClasses().filter((c) => c.kurumId === teacher.kurumId);
    return Array.from(new Set([...gradeOptionsFrom(kurumun), ...duzeySec])).sort((a, b) => a - b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacher.kurumId, duzeyIlk]);

  const hasBranch = !!(teacher.branch || '').trim();
  const idare = isIdare(sel, teacher.isAdmin);
  // Aşama 434: görev alanı yalnız Müdür Yardımcısında (Müdür / kurum yöneticisi hesabında bütün işler açık); yalnız Müdür,
  // kurum yöneticisi hesabı ve genel yönetici değiştirir (idare_alan_kaydet ile aynı)
  const alanHedef = sel.includes('mudur_yardimcisi') && !sel.includes('mudur') && !teacher.isAdmin && alanIlk !== null;
  const alanVerir =
    dataService.isHeadAdmin() || dataService.isKurumGecis() || dataService.isCurrentUserAdmin() || dataService.hasRole('mudur');
  const alanChanged =
    alanHedef && alanVerir && Array.isArray(alanIlk) && [...alanKapali].sort().join(',') !== [...alanIlk].sort().join(',');
  // Aşama 459: yalnız Müdür Yardımcısı / Rehberlikte (Müdür ve kurum yöneticisi hesabı her zaman tüm okulu görür); yazan alanVerir ile aynı
  const duzeyHedef =
    (sel.includes('mudur_yardimcisi') || sel.includes('rehberlik')) && !sel.includes('mudur') && !teacher.isAdmin && duzeyIlk !== null;
  const duzeyChanged = duzeyHedef && alanVerir && Array.isArray(duzeyIlk) && duzeySec.join(',') !== duzeyIlk.join(',');
  const rolesChanged = sortRoles(sel).join(',') !== sortRoles(roles).join(',');
  const accessChanged = Object.keys(initialModes).some((k) => modes[k] !== initialModes[k]);
  const changed = rolesChanged || accessChanged || alanChanged || duzeyChanged;
  const permCount = alanHedef ? alanKapali.length : PERM_DEFS.filter((d) => modes[PERM_PREFIX + d.key] !== 'role').length;
  const secCount = SECTION_DEFS.filter((d) => modes[d.key] !== 'role').length;

  const toggleRole = (code: TeacherRole) => {
    setError(null);
    setSel((prev) => {
      if (prev.includes(code)) {
        if (code === 'ogretmen' && prev.includes('zumre_baskani')) return prev; // zümre başkanı öğretmen rolüyle verilir
        return prev.filter((x) => x !== code);
      }
      const next = [...prev, code];
      if (code === 'zumre_baskani' && !next.includes('ogretmen')) next.push('ogretmen');
      return next;
    });
  };
  const setMode = (key: string, m: SectionMode) => {
    setError(null);
    setModes((p) => ({ ...p, [key]: m }));
  };

  const handleSave = async () => {
    if (!changed || saving) return;
    if (sel.includes('zumre_baskani') && !hasBranch) {
      setTab('unvan');
      setError('Zümre başkanı rolü için öğretmenin branşı kayıtlı olmalıdır.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let savedRoles = roles;
      if (rolesChanged) savedRoles = await saveTeacherRoles(teacher.id, sortRoles(sel) as TeacherRole[]);
      let savedAccess = access;
      if (accessChanged) {
        const allow = Object.keys(modes).filter((k) => modes[k] === 'allow');
        const deny = Object.keys(modes).filter((k) => modes[k] === 'deny');
        const usesPerms = [...allow, ...deny, ...access.allow, ...access.deny].some(isPermEntry);
        try {
          savedAccess = await saveTeacherYetkiler(teacher.id, { allow, deny });
        } catch (e: any) {
          // 143 SQL'i kurulmadıysa yalnız bölüm değişikliği eski yolla kaydedilir
          if (usesPerms || !/sql\/143/.test(e?.message || '')) throw e;
          savedAccess = await saveTeacherSections(teacher.id, { allow, deny });
        }
      }
      // Aşama 434: rol kaydından SONRA (yeni Müdür Yardımcısına aynı kayıtta alan verilebilsin)
      if (alanChanged) {
        const k = await saveIdareAlan(teacher.id, alanKapali);
        setAlanIlk(k);
        setAlanKapali(k);
      }
      // Aşama 459: rol kaydından SONRA (yeni verilen Müdür Yardımcısı / Rehberlik rolüne aynı kayıtta düzey verilebilsin)
      if (duzeyChanged) {
        const d = await saveTakipDuzey(teacher.id, duzeySec);
        setDuzeyIlk(d);
        setDuzeySec(d);
      }
      onSaved({ roles: savedRoles as TeacherRole[], access: savedAccess });
    } catch (e: any) {
      setError(e?.message || 'Yetkiler kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      icon={ShieldCheck}
      title="Yetkiler"
      description={`${teacher.name}${teacher.branch ? ` · ${teacher.branch}` : ''}`}
      size="sm"
      id="yetkiler-modal"
      layerClass={YETKI_LAYER}
      footer={
        <>
          <button type="button" onClick={onClose} className={cx(BTN, 'ui-btn-secondary')}>
            İptal
          </button>
          <button type="button" onClick={handleSave} disabled={!changed || saving} className={cx(BTN, 'ui-btn-primary')} id="yetkiler-save">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Kaydet
          </button>
        </>
      }
    >
      <div className="space-y-2.5">
        <div className="flex gap-1 rounded-lg bg-surface-2 border border-line p-1" role="tablist" aria-label="Yetki türü">
          {(
            [
              ['unvan', 'Unvan', sel.length],
              ['bolum', 'Bölümler', secCount],
              ['islem', 'İşlemler', permCount],
              ['onizle', 'Ne görür?', 0],
            ] as Array<[YetkiTab, string, number]>
          ).map(([k, label, n]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={TAB}
              data-yetki-tab={k}
            >
              {label}
              {n > 0 && <span className="ml-1 text-2xs text-brand-fg tabular-nums">({n})</span>}
            </button>
          ))}
        </div>

        {rolesOff && <RolesOffWarning id="yetkiler-off-warning" />}

        {suggested && (
          <p className="flex items-start gap-1.5 rounded-lg bg-warning-soft text-warning-fg px-2.5 py-1.5 text-xs font-semibold" id="yetkiler-oneri-note">
            <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
            <span>
              Kayıtlı unvanı yok; branşına göre <b>{roleLabel(suggested)}</b> işaretlendi. Bölüm ve işlemler bu unvana göre gösteriliyor; Kaydet'e basınca kaydedilir.
            </span>
          </p>
        )}

        {tab === 'unvan' && (
          <>
            <p className="text-xs text-muted flex items-center gap-1">Birden fazla unvan seçebilirsiniz.<InfoTip text='Bölüm ve işlem izinleri "Rolden" iken seçili unvana göre çalışır.' /></p>
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Roller">
              {ROLE_DEFS.map((r) => {
                const on = sel.includes(r.code);
                const mudurLocked = !canGiveMudur;
                const locked =
                  (r.code === 'mudur' && mudurLocked) || (r.code === 'ogretmen' && on && sel.includes('zumre_baskani')) || (r.code === 'zumre_baskani' && !hasBranch && !on);
                const reason =
                  r.code === 'mudur' && mudurLocked
                    ? 'Müdür rolünü yalnızca genel yönetici verebilir'
                    : r.code === 'zumre_baskani' && !hasBranch
                      ? 'Önce öğretmenin branşını kaydedin'
                      : r.code === 'ogretmen' && locked
                        ? 'Zümre başkanı öğretmen rolüyle birlikte verilir'
                        : r.description;
                return (
                  <label
                    key={r.code}
                    title={reason}
                    className={cx(
                      'flex items-center gap-2 h-8 px-2.5 rounded-lg border text-xs transition-colors select-none',
                      locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                      on ? 'border-brand bg-brand-soft text-fg font-semibold' : 'border-line bg-surface text-fg-2 hover:bg-surface-2'
                    )}
                  >
                    <input type="checkbox" checked={on} disabled={locked} onChange={() => toggleRole(r.code)} className="accent-brand" data-role={r.code} />
                    <span className="truncate">{r.label}</span>
                    {r.code === 'mudur' && mudurLocked && <Lock className="w-3 h-3 ml-auto shrink-0" />}
                  </label>
                );
              })}
            </div>
            {sel.length > 0 && (
              <ul className="space-y-0.5 text-xs text-fg-2">
                {sortRoles(sel).map((c) => (
                  <li key={c}>
                    <b>{roleLabel(c)}:</b> {ROLE_BY_CODE[c as TeacherRole]?.description}
                  </li>
                ))}
              </ul>
            )}
            {duzeyHedef && (
              <div className="space-y-1.5" id="yetkiler-takip">
                <p className="ui-eyebrow">Takip ettiği sınıflar</p>
                {duzeySecenek.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Takip ettiği sınıflar">
                    {duzeySecenek.map((g) => {
                      const on = duzeySec.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          aria-pressed={on}
                          disabled={!alanVerir || duzeyIlk === undefined || saving}
                          onClick={() => {
                            setError(null);
                            setDuzeySec((p) => (on ? p.filter((x) => x !== g) : [...p, g].sort((a, b) => a - b)));
                          }}
                          className={secimCls(on)}
                          data-duzey={g}
                        >
                          {on && <Check className="w-3.5 h-3.5" />}
                          {g}. Sınıf
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-muted">Kurumda henüz sınıf yok.</p>
                )}
                {alanVerir ? (
                  <p className="text-xs text-muted flex items-center gap-1" id="yetkiler-takip-not">
                    {duzeySec.length ? `Açılışta ${duzeyYazi(duzeySec)} gösterilir; “Tüm okul” tek dokunuşla görünür.` : 'Seçilmezse bütün okul görünür.'}
                    <InfoTip text="Yalnız ekranı sadeleştirir, yetkiyi değiştirmez. Ana sayfa, Ders › Okul geneli ve Etüt › Takip bu düzeylerle açılır. Yoklama ve devamsızlık uyarı e-postaları (kurumun uyarı listesi boşsa) Müdür Yardımcısına yalnız bu düzeyler için gider; kimseye verilmemiş düzeyin uyarısı bütün Müdür Yardımcılarına gider." />
                  </p>
                ) : (
                  <p className="flex items-start gap-1.5 rounded-lg bg-warning-soft text-warning-fg px-2.5 py-1.5 text-xs font-semibold" id="yetkiler-takip-kilit">
                    <Lock className="w-3.5 h-3.5 shrink-0 mt-px" />
                    <span>Takip ettiği sınıfları yalnız Müdür ve kurum yöneticisi seçer.</span>
                  </p>
                )}
              </div>
            )}
          </>
        )}

        {tab === 'bolum' && (
          <>
            {/* Aşama 187: kısaltıldı, ayrıntı ⓘ içinde */}
            <p className="text-xs text-muted flex items-center gap-1">
              <span><b>Rolden</b>: unvanına göre. <b>Açık</b> / <b>Kapalı</b>: unvandan bağımsız.</span>
              <InfoTip text="Rolden seçiliyken unvanın verdiği yetki Açık düğmesinde yeşil, vermediği Kapalı düğmesinde kırmızı işaretlidir. Kurumda kapalı olan bölüm yine açılmaz." />
            </p>
            <ul className="rounded-lg border border-line divide-y divide-line" role="group" aria-label="Bölümler">
              {SECTION_DEFS.map((d) => (
                <SegRow
                  key={d.key}
                  dataKey={d.key}
                  label={d.label}
                  mode={modes[d.key]}
                  byRole={roleOpensSection(sel, d.key)}
                  onMode={(m) => setMode(d.key, m)}
                />
              ))}
            </ul>
          </>
        )}

        {tab === 'islem' && alanHedef && (
          <>
            {/* Aşama 434: Müdür Yardımcısında kişiye özel işlem izni yerine görev alanları */}
            <p className="ui-eyebrow">Görev alanları</p>
            <ul className="rounded-lg border border-line divide-y divide-line" role="group" aria-label="Görev alanları" id="yetkiler-alanlar">
              {ALAN_DEFS.map((d) => (
                <AlanRow
                  key={d.key}
                  alan={d.key}
                  label={d.label}
                  hint={d.hint}
                  kapali={alanKapali.includes(d.key)}
                  disabled={!alanVerir || alanIlk === undefined || saving}
                  onChange={(k) => {
                    setError(null);
                    setAlanKapali((p) => (k ? [...p.filter((x) => x !== d.key), d.key] : p.filter((x) => x !== d.key)));
                  }}
                />
              ))}
            </ul>
            {alanVerir ? (
              <p className="flex items-start gap-1.5 rounded-lg bg-info-soft text-info-fg px-2.5 py-1.5 text-xs font-semibold" id="yetkiler-alan-note">
                <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span>Kapatılan alanda kişi kayıt yapamaz, yalnız görür. Kaydet'ten sonra kişinin ekranında 1–2 saniyede geçerli olur.</span>
              </p>
            ) : (
              <p className="flex items-start gap-1.5 rounded-lg bg-warning-soft text-warning-fg px-2.5 py-1.5 text-xs font-semibold" id="yetkiler-alan-kilit">
                <Lock className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span>Görev alanlarını yalnız Müdür ve kurum yöneticisi verir.</span>
              </p>
            )}
          </>
        )}

        {tab === 'islem' && !alanHedef && (
          <>
            {idare ? (
              <p className="flex items-start gap-1.5 rounded-lg bg-info-soft text-info-fg px-2.5 py-1.5 text-xs font-semibold" id="yetkiler-idare-note">
                <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span>Kurum yöneticisi, Müdür ve Müdür Yardımcısında bütün işlemler açıktır; kişiye özel işlem izni uygulanmaz.</span>
              </p>
            ) : (
              <p className="text-xs text-muted flex items-center gap-1">
                <span><b>Rolden</b>: unvanına göre. <b>Açık</b> / <b>Kapalı</b>: unvandan bağımsız.</span>
                <InfoTip text="Rolden seçiliyken unvanın verdiği yetki (yetki tablosu) Açık düğmesinde yeşil, vermediği Kapalı düğmesinde kırmızı işaretlidir. Ekrandaki düğmeler ve sunucu aynı kuralı uygular; kişi sayfayı yenileyince geçerli olur." />
              </p>
            )}
            <ul className="rounded-lg border border-line divide-y divide-line" role="group" aria-label="İşlemler">
              {PERM_DEFS.map((d) => {
                const key = PERM_PREFIX + d.key;
                return (
                  <SegRow
                    key={key}
                    dataKey={key}
                    label={d.label}
                    hint={d.hint}
                    mode={idare ? 'role' : modes[key]}
                    byRole={idare ? true : roleOpensPerm(sel, d.key, roleSettings)}
                    disabled={idare}
                    onMode={(m) => setMode(key, m)}
                  />
                );
              })}
            </ul>
          </>
        )}

        {tab === 'onizle' && <OnizlemeSekmesi teacherId={teacher.id} roleSettings={roleSettings} degisti={changed} />}

        {error && (
          <p role="alert" className="text-xs font-semibold text-danger-fg">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
};

// ----------------------------------------------------------------------------- Aşama 143: ortak kilit kuralı ve açıcı
/** Bu kişinin yetkilerini değiştirebilir miyim? (veritabanındaki set_teacher_roles / set_teacher_yetkiler ile aynı) */
export function yetkiLockReason(t: { id: string; kurumId?: string | null; isAdmin?: boolean }, rolesOfT: string[]): string | null {
  if (dataService.isHeadAdmin()) return null;
  const me = dataService.getCurrentTeacher();
  if (dataService.isKurumGecis()) return t.kurumId && t.kurumId === me?.kurumId ? null : 'Yalnızca bu kurumdaki kişilere yetki verebilirsiniz';
  if (me && t.id === me.id) return 'Kendi yetkilerinizi değiştiremezsiniz';
  if (!t.kurumId || t.kurumId !== me?.kurumId) return 'Yalnızca kendi kurumunuzdaki kişilere yetki verebilirsiniz';
  if (t.isAdmin) return 'Kurum yöneticisinin yetkilerini yalnızca genel yönetici değiştirebilir';
  if (rolesOfT.includes('mudur')) return 'Müdürün yetkilerini yalnızca genel yönetici değiştirebilir';
  return null;
}

/**
 * Yetkiler penceresini başka ekranlardan (kullanıcı listesi, Kullanıcı Bilgilerini Güncelle) açar: kişinin güncel rolünü ve
 * izin kaydını okur, sonra pencereyi gösterir. Okuma yalnızca açılınca yapılır (hız).
 */
export const YetkilerAcici: React.FC<{
  teacherId: string;
  roleSettings?: RoleSettings;
  onClose: () => void;
  onSaved?: (msg: string) => void;
}> = ({ teacherId, roleSettings, onClose, onSaved }) => {
  const [state, setState] = useState<{ teacher: Teacher; roles: TeacherRole[]; access: SectionAccess } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    const teacher = dataService.getAllTeachersInternal().find((x) => x.id === teacherId);
    if (!teacher) {
      setErr('Öğretmen bulunamadı.');
      return;
    }
    Promise.all([fetchTeacherRoles(), fetchTeacherSections().catch(() => new Map<string, SectionAccess>())])
      .then(([r, s]) => {
        if (!alive) return;
        const roles = (r.get(teacherId) || []) as TeacherRole[];
        const lock = yetkiLockReason(teacher, roles);
        if (lock) setErr(lock);
        else setState({ teacher, roles, access: s.get(teacherId) || { allow: [], deny: [] } });
      })
      .catch((e: any) => alive && setErr(e?.message || 'Yetkiler okunamadı.'));
    return () => {
      alive = false;
    };
  }, [teacherId]);
  if (err) {
    return (
      <Modal open onClose={onClose} icon={ShieldCheck} title="Yetkiler" size="sm" id="yetkiler-modal-err" layerClass={YETKI_LAYER}>
        <p role="alert" className="text-xs font-semibold text-danger-fg">
          {err}
        </p>
      </Modal>
    );
  }
  if (!state) return null;
  const isHead = dataService.isHeadAdmin();
  const rs = roleSettings !== undefined ? roleSettings : isHead ? null : dataService.getMyKurum().roleSettings || {};
  return (
    <YetkilerModal
      teacher={state.teacher}
      roles={state.roles}
      access={state.access}
      canGiveMudur={isHead || dataService.isKurumGecis()}
      rolesOff={!isHead && dataService.getMyKurum().rolesEnabled !== true}
      roleSettings={rs}
      onClose={onClose}
      onSaved={() => {
        onSaved?.(`${state.teacher.name} için yetkiler kaydedildi.`);
        onClose();
      }}
    />
  );
};
