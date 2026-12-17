// =============================================================================
// Aşama 756: ORTAK KİŞİ FORMU — öğretmen ve öğrenci, yeni kayıt ve düzenleme AYNI pencere ve AYNI sıra.
// Taslak: taslaklar/kisi-formu/kisi-formu-v1.html (Mustafa onayı, 17 Ara).
//   Üst: profil resmi + ad + durum rozetleri, altında bölüm kısayolları (Kimlik · İletişim · Görev/Sınıf · Giriş)
//   Gövde: dört bölüm hep bu sırada; yalnız role özgü alanlar değişir
//   Alt: değişiklik notu + Vazgeç / ana düğme (telefonda alttan levha, düğmeler hep görünür — ortak Modal)
// Bu dosya yalnız görünüm parçalarıdır; kayıt işini her pencere kendi bağlamında yapar.
// =============================================================================
import React, { useRef } from 'react';
import { AlertTriangle, Plus, Users, X } from 'lucide-react';
import { Modal, cx } from '../ui/kit';
import { MAX_PARENTS, PARENT_RELATIONS, hasParentInfo } from '../../lib/parents';
import { normalizeTurkishPhone } from '../../lib/importNormalize';
import type { StudentParent } from '../../types';

export type KisiRol = 'ogretmen' | 'ogrenci';
export type KisiBolumKodu = 'kimlik' | 'iletisim' | 'gorev' | 'giris';

export const kisiBolumleri = (rol: KisiRol): Array<{ kod: KisiBolumKodu; ad: string }> => [
  { kod: 'kimlik', ad: 'Kimlik' },
  { kod: 'iletisim', ad: 'İletişim' },
  { kod: 'gorev', ad: rol === 'ogretmen' ? 'Görev ve erişim' : 'Sınıf' },
  { kod: 'giris', ad: 'Giriş' },
];

const bolumId = (formId: string, kod: KisiBolumKodu) => `${formId}-bolum-${kod}`;

export interface KisiPenceresiProps {
  /** Pencere kutusunun kimliği (eski sınamalar ve bağlantılar için korunur) */
  id?: string;
  /** form öğesinin kimliği; ana düğme form={formId} ile gönderir */
  formId: string;
  rol: KisiRol;
  yeni: boolean;
  /** Başlık: yeni kayıtta "Yeni öğretmen" / "Yeni öğrenci", düzenlemede kişinin adı */
  baslik: string;
  /** Profil resmi önizlemesi (img src); onResim verilirse tıklanınca resim seçilir */
  resim: string;
  onResim?: () => void;
  /** Ad altındaki durum rozetleri */
  rozetler?: React.ReactNode;
  /** Başlık sağındaki ek düğmeler (ör. Sınıflar ve dersler, Yetkiler) */
  baslikSag?: React.ReactNode;
  hata?: string | null;
  kaydediliyor?: boolean;
  /** Ana düğme yazısı (varsayılan: yeni → "Hesabı aç", düzenle → "Kaydet") */
  anaYazi?: string;
  /** Alt çubuktaki kısa not (ör. "* zorunlu alanlar") */
  altNot?: React.ReactNode;
  /** Kayıttan sonra gösterilen sonuç (giriş bilgileri): verilirse form yerine çizilir, alt çubuk sonucDugmeleri olur */
  sonuc?: React.ReactNode;
  sonucDugmeleri?: React.ReactNode;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}

export const KisiPenceresi: React.FC<KisiPenceresiProps> = ({
  id,
  formId,
  rol,
  yeni,
  baslik,
  resim,
  onResim,
  rozetler,
  baslikSag,
  hata,
  kaydediliyor,
  anaYazi,
  altNot,
  sonuc,
  sonucDugmeleri,
  onClose,
  onSubmit,
  children,
}) => {
  const formRef = useRef<HTMLFormElement | null>(null);
  const git = (kod: KisiBolumKodu) => {
    const el = formRef.current?.querySelector<HTMLElement>(`#${bolumId(formId, kod)}`);
    el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const resimKutusu = (
    <span className="relative block w-12 h-12 rounded-xl overflow-hidden bg-surface-2 border border-line shrink-0">
      <img decoding="async" src={resim} alt="" className="w-full h-full object-cover" />
    </span>
  );
  return (
    <Modal
      open
      onClose={onClose}
      id={id}
      size="lg"
      closeOnBackdrop={false}
      ariaLabel={baslik}
      layerClass="z-(--z-pencere)"
      govdeClass="px-5 pb-5 pt-1"
      ust={
        <div className="border-b border-line">
          <div className="flex items-center gap-3 px-5 pt-4 pb-3">
            {onResim ? (
              <button
                type="button"
                onClick={onResim}
                id={`${formId}-resim`}
                className="ui-link relative shrink-0 rounded-xl"
                title="Profil resmini değiştir"
                aria-label="Profil resmini değiştir"
              >
                {resimKutusu}
                <span className="absolute -right-1 -bottom-1 rounded-lg border border-line bg-surface px-1 text-3xs font-semibold text-muted">Resim</span>
              </button>
            ) : (
              resimKutusu
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-base sm:text-lg font-semibold text-fg truncate">{baslik}</h2>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className="ui-chip ui-chip-neutral">{rol === 'ogretmen' ? 'Öğretmen' : 'Öğrenci'}</span>
                {rozetler}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 self-start">
              <span className="hidden sm:flex items-center gap-1.5">{baslikSag}</span>
              <button type="button" onClick={onClose} aria-label="Kapat" className="ui-btn ui-btn-ghost ui-btn-icon">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          {baslikSag && <div className="sm:hidden flex flex-wrap gap-1.5 px-5 pb-3">{baslikSag}</div>}
          {!sonuc && (
            <nav className="flex gap-1 px-4 pb-2 overflow-x-auto" aria-label="Bölümler">
              {kisiBolumleri(rol).map((b) => (
                <button key={b.kod} type="button" className="ui-seg-btn" onClick={() => git(b.kod)} id={`${formId}-git-${b.kod}`}>
                  {b.ad}
                </button>
              ))}
            </nav>
          )}
        </div>
      }
      footer={
        sonuc ? (
          sonucDugmeleri
        ) : (
          <>
            {altNot && <span className="mr-auto self-center text-xs text-muted">{altNot}</span>}
            <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary w-32">
              Vazgeç
            </button>
            <button type="submit" form={formId} disabled={kaydediliyor} className="ui-btn ui-btn-primary w-32">
              {kaydediliyor ? 'Kaydediliyor…' : anaYazi || (yeni ? 'Hesabı aç' : 'Kaydet')}
            </button>
          </>
        )
      }
    >
      {sonuc ? (
        <div className="pt-4 space-y-3">{sonuc}</div>
      ) : (
        <form id={formId} ref={formRef} onSubmit={onSubmit} noValidate className="divide-y divide-line">
          {hata && (
            <div role="alert" className="my-3 px-3 py-2 rounded-lg bg-danger-soft text-danger-fg text-xs font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
              <span>{hata}</span>
            </div>
          )}
          {children}
        </form>
      )}
    </Modal>
  );
};

/** Bölüm: kısayol düğmesi buraya kaydırır. Dört bölüm her formda aynı sırayla yazılır. */
export const KisiBolum: React.FC<{ formId: string; kod: KisiBolumKodu; rol: KisiRol; children: React.ReactNode }> = ({ formId, kod, rol, children }) => (
  <section id={bolumId(formId, kod)} className="py-4 space-y-3 scroll-mt-2">
    <h3 className="ui-eyebrow">{kisiBolumleri(rol).find((b) => b.kod === kod)?.ad}</h3>
    {children}
  </section>
);

/** İki sütunlu ızgara (telefonda tek sütun) */
export const KisiIzgara: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{children}</div>
);

/** Etiketli alan: etiket, kutu, altında ipucu ya da hata */
export const KisiAlan: React.FC<{
  id: string;
  etiket: React.ReactNode;
  zorunlu?: boolean;
  ipucu?: React.ReactNode;
  hata?: string | null;
  tam?: boolean;
  sag?: React.ReactNode;
  children: React.ReactNode;
}> = ({ id, etiket, zorunlu, ipucu, hata, tam, sag, children }) => (
  <div className={cx('min-w-0', tam && 'sm:col-span-2')}>
    <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-xs font-bold text-fg-2 mb-1">
      <span className="truncate">
        {etiket}
        {zorunlu ? ' *' : ''}
      </span>
      {sag}
    </label>
    {children}
    {hata ? (
      <p id={`${id}-hata`} className="mt-1 text-xs font-semibold text-danger-fg">
        {hata}
      </p>
    ) : ipucu ? (
      <p id={`${id}-ipucu`} className="mt-1 text-xs text-muted">
        {ipucu}
      </p>
    ) : null}
  </div>
);

/** Kutu sınıfı (hatada kırmızı çerçeve) */
export const kisiKutu = (hata?: unknown, ek?: string) => cx('ui-field', ek, !!hata && 'border-danger focus:border-danger');

/**
 * Veliler (isteğe bağlı, en çok 3): Öğrenciler sayfası ve Yönetim › Öğrenciler düzenlemesinde aynı parça.
 * (Aşama 69/70 bloğu buraya taşındı; davranış aynı.)
 */
export const VeliAlanlari: React.FC<{
  idOnEki: string;
  parents: StudentParent[];
  setParents: React.Dispatch<React.SetStateAction<StudentParent[]>>;
  setParentField: (i: number, field: keyof StudentParent, value: string) => void;
  parentErrors: Array<string | null>;
  setParentErrors: React.Dispatch<React.SetStateAction<Array<string | null>>>;
  /** Başlık yanındaki ek düğme (ör. Veli Bağlantısı) */
  ek?: React.ReactNode;
}> = ({ idOnEki, parents, setParents, setParentField, parentErrors, setParentErrors, ek }) => (
  <div className="p-2.5 bg-surface-2 rounded-xl border border-line space-y-2" id={`${idOnEki}-parents`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-bold text-fg-2 flex items-center gap-1.5">
        <Users className="w-4 h-4 text-brand-fg" />
        Veliler <span className="font-normal text-muted">(isteğe bağlı, en çok {MAX_PARENTS})</span>
      </span>
      <span className="flex flex-wrap items-center gap-2">
        {ek}
        {parents.length < MAX_PARENTS && (
          <button
            type="button"
            id={`${idOnEki}-parent-add`}
            className="ui-btn ui-btn-secondary ui-btn-sm"
            onClick={() => setParents((list) => [...list, {}].slice(0, MAX_PARENTS))}
          >
            <Plus className="w-3.5 h-3.5" /> Veli ekle
          </button>
        )}
      </span>
    </div>
    <datalist id={`${idOnEki}-parent-relation-options`}>
      {PARENT_RELATIONS.map((r) => (
        <option key={r} value={r} />
      ))}
    </datalist>
    {parents.map((p, i) => (
      <div key={i} className="rounded-lg border border-line bg-surface p-2 space-y-1.5" data-testid={`${idOnEki}-parent-row`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-fg">
            {i + 1}. veli{p.relation ? ` · ${p.relation}` : ''}
          </span>
          {(parents.length > 1 || hasParentInfo(p)) && (
            <button
              type="button"
              className="ui-link ui-link-muted hover:text-danger-fg"
              onClick={() => {
                setParents((list) => {
                  const next = list.filter((_, k) => k !== i);
                  return next.length ? next : [{}];
                });
                setParentErrors((e) => e.filter((_, k) => k !== i));
              }}
            >
              Kaldır
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <input
            autoComplete="off"
            list={`${idOnEki}-parent-relation-options`}
            aria-label={`${i + 1}. veli yakınlığı`}
            placeholder="Yakınlık (Anne, Baba…)"
            value={p.relation || ''}
            onChange={(e) => setParentField(i, 'relation', e.target.value)}
            className="ui-field min-w-0"
          />
          <input
            autoComplete="off"
            aria-label={`${i + 1}. veli adı soyadı`}
            placeholder="Ad soyad"
            value={p.name || ''}
            onChange={(e) => setParentField(i, 'name', e.target.value)}
            className="ui-field min-w-0"
          />
          <input
            autoComplete="off"
            type="tel"
            inputMode="tel"
            aria-label={`${i + 1}. veli cep telefonu`}
            placeholder="Cep telefonu"
            value={p.phone || ''}
            onChange={(e) => setParentField(i, 'phone', e.target.value)}
            onBlur={() => {
              const n = normalizeTurkishPhone(p.phone || '');
              if (n.valid && n.value !== (p.phone || '')) setParentField(i, 'phone', n.value);
            }}
            className={kisiKutu(parentErrors[i] && /telefon/i.test(parentErrors[i] || ''), 'min-w-0')}
          />
          <input
            autoComplete="off"
            type="email"
            aria-label={`${i + 1}. veli e-postası`}
            placeholder="E-posta"
            value={p.email || ''}
            onChange={(e) => setParentField(i, 'email', e.target.value)}
            className={kisiKutu(parentErrors[i] && !/telefon/i.test(parentErrors[i] || ''), 'min-w-0')}
          />
        </div>
        {parentErrors[i] && <p className="text-xs font-semibold text-danger-fg">{parentErrors[i]}</p>}
      </div>
    ))}
  </div>
);
