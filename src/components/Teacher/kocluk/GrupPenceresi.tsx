// Aşama 490: Koçluk grupları › grup kur / adı değiştir / arşivle (küçük pencere). Koç seçimi yalnız bütün grupları okuyanlara görünür.
// Aşama 515: kapak deseni seçimi (6 hazır desen ya da Otomatik).
// Aşama 522: "Plan ve hedefi yalnız koç verir" grup ayarı (varsayılan açık; SQL 522 yoksa görünmez).
import React, { useEffect, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Users } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { SelectBox } from '../FormParts';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { dataService } from '../../../services/dataService';
import { koclukGrupKaydet, koclukPlanKurali } from '../../../services/koclukService';
import { cx } from '../../ui/kit';
import { GRUP_AD_EN_COK, type KoclukGrup } from '../../../lib/kocluk';
import { KapakSecici } from './GrupKapagi';
import { classBtnCls, classLabelCls, classCtrlCls } from '../ogrenciler/ortak';

export const GrupPenceresi: React.FC<{ acik: boolean; grup: KoclukGrup | null; kocSecebilir: boolean; onKapat: () => void; onKaydedildi: (id: string, yeni: boolean) => void }> = ({ acik, grup, kocSecebilir, onKapat, onKaydedildi }) => {
  const [ad, setAd] = useState('');
  const [koc, setKoc] = useState('');
  const [kapak, setKapak] = useState<number | null>(null); // Aşama 515
  const [planKurali, setPlanKurali] = useState<boolean | null>(null); // Aşama 522: null = SQL yok / okunmadı
  const [planKuraliIlk, setPlanKuraliIlk] = useState<boolean | null>(null);
  const [bekle, setBekle] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const hocalar = useMemo(() => (kocSecebilir && acik ? dataService.getTeachers().filter((t) => !!t.auth_user_id) : []), [kocSecebilir, acik]);
  useEffect(() => {
    if (!acik) return;
    setAd(grup?.ad || '');
    setKoc(grup?.koc_id || '');
    setKapak(typeof grup?.kapak === 'number' ? grup.kapak : null);
    setHata(null);
    setBekle(false);
    setPlanKurali(null);
    setPlanKuraliIlk(null);
    if (!grup?.id) return;
    let canli = true;
    void koclukPlanKurali(grup.id).then((v) => {
      if (!canli) return;
      setPlanKurali(v);
      setPlanKuraliIlk(v);
    });
    return () => {
      canli = false;
    };
  }, [acik, grup]);

  const kaydet = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const temiz = ad.trim();
    if (!temiz) return setHata('Grup adı yazın.');
    setBekle(true);
    setHata(null);
    try {
      const id = await koclukGrupKaydet({ id: grup?.id, ad: temiz, kapak, ...(kocSecebilir && koc ? { koc_id: koc } : {}) });
      if (grup?.id && planKurali !== null && planKurali !== planKuraliIlk) await koclukPlanKurali(grup.id, planKurali);
      basariBildir(grup ? 'Grup kaydedildi' : 'Grup kuruldu');
      onKaydedildi(id || grup?.id || '', !grup);
    } catch (err: any) {
      setHata(err?.message || 'Grup kaydedilemedi.');
    } finally {
      setBekle(false);
    }
  };
  const arsivle = async () => {
    if (!grup) return;
    const arsivde = !!grup.arsiv_at;
    const tamam = await appConfirm({
      title: arsivde ? 'Grup açılsın mı?' : 'Grup arşive alınsın mı?',
      message: arsivde ? `"${grup.ad}" yeniden açık gruplara taşınır.` : `"${grup.ad}" arşive taşınır; üyeler ve geçmiş sonuçlar korunur, istediğiniz zaman yeniden açabilirsiniz.`,
      confirmText: arsivde ? 'Aç' : 'Arşivle',
    });
    if (!tamam) return;
    setBekle(true);
    try {
      const id = await koclukGrupKaydet({ id: grup.id, ad: grup.ad, arsiv: !arsivde });
      basariBildir(arsivde ? 'Grup açıldı' : 'Grup arşive alındı');
      onKaydedildi(id || grup.id, false);
    } catch (err: any) {
      hataBildir('İşlem yapılamadı', err?.message);
    } finally {
      setBekle(false);
    }
  };

  return (
    <Modal
      open={acik}
      onClose={() => !bekle && onKapat()}
      size="sm"
      icon={Users}
      tone="brand"
      title={grup ? 'Grubu düzenle' : 'Yeni koçluk grubu'}
      description="Yalnız deneme sonuçları ve soru çözümü izlenir."
      closeOnBackdrop={false}
      footer={
        <>
          {grup && (
            <button type="button" id="kocluk-arsivle-btn" onClick={() => void arsivle()} disabled={bekle} className={classBtnCls('ui-btn-ghost', 'mr-auto')}>
              {grup.arsiv_at ? <ArchiveRestore className="w-3.5 h-3.5" aria-hidden /> : <Archive className="w-3.5 h-3.5" aria-hidden />}
              {grup.arsiv_at ? 'Aç' : 'Arşivle'}
            </button>
          )}
          <button type="button" onClick={onKapat} disabled={bekle} className={classBtnCls('ui-btn-secondary')}>
            İptal
          </button>
          <button type="submit" form="kocluk-grup-form" disabled={bekle || !ad.trim()} className={classBtnCls('ui-btn-primary')}>
            {bekle ? 'Kaydediliyor' : grup ? 'Kaydet' : 'Kur'}
          </button>
        </>
      }
    >
      <form id="kocluk-grup-form" onSubmit={kaydet} className="space-y-3">
        {hata && (
          <div role="alert" className="p-2.5 bg-danger-soft rounded-xl text-xs font-semibold text-danger-fg">
            {hata}
          </div>
        )}
        <div>
          <label htmlFor="kocluk-grup-ad" className={classLabelCls}>
            Grubun adı
          </label>
          <input id="kocluk-grup-ad" className={classCtrlCls} value={ad} maxLength={GRUP_AD_EN_COK} onChange={(e) => setAd(e.target.value)} placeholder="Örn. LGS koçluğu" autoFocus autoComplete="off" />
        </div>
        <KapakSecici deger={kapak} onDegis={setKapak} grupId={grup?.id || 'yeni'} devreDisi={bekle} />
        {planKurali !== null && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2.5" title="Açıkken gruptaki öğrencilere haftalık plan görevi ve soru hedefini yalnız koç verir; diğer öğretmenler eski planları görür, yenisini veremez.">
            <span className="text-xs font-semibold text-fg-2" id="kocluk-plan-kurali-etiket">
              Plan ve Hedefi Yalnız Koç Verir
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={planKurali}
              aria-labelledby="kocluk-plan-kurali-etiket"
              id="kocluk-plan-kurali"
              disabled={bekle}
              onClick={() => setPlanKurali((v) => !v)}
              className={cx(
                'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                planKurali ? 'bg-brand' : 'bg-surface-3 border border-line-strong'
              )}
            >
              <span className={cx('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-300', planKurali ? 'translate-x-4' : 'translate-x-0.5')} />
            </button>
          </div>
        )}
        {kocSecebilir && (
          <div>
            <label htmlFor="kocluk-grup-koc" className={classLabelCls}>
              Koç
            </label>
            <SelectBox id="kocluk-grup-koc" className={classCtrlCls} value={koc} onChange={(e) => setKoc(e.target.value)}>
              <option value="">{grup ? 'Değiştirme' : 'Ben (koç)'}</option>
              {hocalar.map((t) => (
                <option key={t.id} value={t.auth_user_id}>
                  {t.name}
                </option>
              ))}
            </SelectBox>
          </div>
        )}
      </form>
    </Modal>
  );
};
export default GrupPenceresi;
