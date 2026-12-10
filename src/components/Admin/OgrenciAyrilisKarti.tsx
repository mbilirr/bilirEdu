// ============================================================================
// Aşama 664: Kurum ayarları › "Ayrıldı / Nakil" kartı — ayar ve Ayrılanlar listesi (geri getirme)
// Aşama 683: ayar varsayılan AÇIK (çöp kutusu yerine arşiv). Arşivde 30 günü geçenler ayrıca sayılır ve ELLE kalıcı silinir
// (otomatik silme yok). Kalıcı silme her zamanki silme yolundan gider ve öğrencinin adı yazılmadan açılmaz.
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Loader2, RotateCcw, Trash2, Users } from 'lucide-react';
import { Modal, cx } from '../ui/kit';
import { InfoTip } from '../ui/Compact';
import { bildir } from '../../lib/bildirim';
import { dataService } from '../../services/dataService';
import { ConfirmDeleteModal } from '../Common/ConfirmDeleteModal';
import { arsivGunu, arsivSuresiDoldu, ARSIV_GUN } from '../../lib/silmeOnayi';
import { ayrilisAyarOku, ayrilisAyarKaydet, ayrilanlariOku, ayrildiGeriAl, NEDEN_YAZI, AYRILIS_KURULU_DEGIL, type AyrilanOgrenci } from '../../services/ogrenciAyrilis';

const tarihYaz = (t: string | null) => (t ? new Date(t).toLocaleDateString('tr-TR') : '');

const AyrilanlarPenceresi: React.FC<{ kurumId: string; onClose: () => void }> = ({ kurumId, onClose }) => {
  const [liste, setListe] = useState<AyrilanOgrenci[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const oku = useCallback(() => {
    setHata(null);
    ayrilanlariOku(kurumId)
      .then(setListe)
      .catch((e) => setHata(e?.message || 'Liste okunamadı.'));
  }, [kurumId]);
  useEffect(oku, [oku]);

  const geriAl = async (o: AyrilanOgrenci) => {
    if (busy) return;
    setBusy(o.id);
    try {
      await ayrildiGeriAl(o.id);
      setListe((l) => (l || []).filter((x) => x.id !== o.id));
      bildir({ tur: 'basari', baslik: `${o.ad} geri getirildi`, ayrinti: 'Listelerde yeniden görünür; giriş açıldı.' });
      void dataService.revalidateAndSyncAll(true);
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Geri getirilemedi', ayrinti: e?.message });
    } finally {
      setBusy(null);
    }
  };

  // Aşama 683: arşivde 30 günü geçen öğrenciyi ELLE kalıcı silme (aynı silme yolu: giriş hesabı + kayıt)
  const [silinecek, setSilinecek] = useState<AyrilanOgrenci | null>(null);
  const kaliciSil = async (o: AyrilanOgrenci) => {
    if (busy) return;
    setBusy(o.id);
    try {
      await dataService.deleteStudents([o.id]);
      setListe((l) => (l || []).filter((x) => x.id !== o.id));
      bildir({ tur: 'basari', baslik: `${o.ad} kalıcı olarak silindi`, ayrinti: 'Giriş hesabı ve kayıtları silindi.' });
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Silinemedi', ayrinti: e?.message });
    } finally {
      setBusy(null);
    }
  };
  const suresiDolan = (liste || []).filter((o) => arsivSuresiDoldu(o.tarih)).length;

  return (
    <>
    <Modal open onClose={onClose} icon={Users} title="Ayrılan öğrenciler" description="Nakil giden ve okuldan ayrılan öğrenciler" size="md" id="ayrilanlar-modal">
      {suresiDolan > 0 && (
        <p className="text-xs text-fg-2 mb-2" id="ayrilanlar-suresi-dolan">
          Arşivde {ARSIV_GUN} günü geçen: <b>{suresiDolan}</b>. Kendiliğinden silinmez; isterseniz satırdaki “Kalıcı sil” ile silebilirsiniz.
        </p>
      )}
      {hata ? (
        <p role="alert" className="text-xs font-semibold text-danger-fg">
          {hata}
        </p>
      ) : liste === null ? (
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Okunuyor…
        </p>
      ) : liste.length === 0 ? (
        <p className="text-xs text-muted" id="ayrilanlar-bos">
          Ayrılan öğrenci yok.
        </p>
      ) : (
        <ul className="rounded-lg border border-line divide-y divide-line" id="ayrilanlar-liste">
          {liste.map((o) => (
            <li key={o.id} className="flex items-center gap-2 px-2.5 py-1.5" data-ayrilan={o.id}>
              <span className="flex-1 min-w-0">
                <span className="block text-xs font-semibold text-fg truncate">
                  {o.ad} <span className="text-muted font-normal">· {o.sinif} · #{o.no}</span>
                </span>
                <span className="block text-xs text-muted truncate">
                  {NEDEN_YAZI[o.neden]} · {tarihYaz(o.tarih)}
                  {o.kim ? ` · ${o.kim}` : ''}
                  {o.arsivde ? ' · sınıfı arşivde' : ''}
                  {arsivGunu(o.tarih) !== null ? ` · ${arsivGunu(o.tarih)} gündür arşivde` : ''}
                </span>
              </span>
              {arsivSuresiDoldu(o.tarih) && (
                <button
                  type="button"
                  className="ui-btn ui-btn-sm ui-btn-danger h-8 shrink-0"
                  onClick={() => setSilinecek(o)}
                  disabled={!!busy}
                  data-kalici-sil={o.id}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Kalıcı sil
                </button>
              )}
              <button
                type="button"
                className="ui-btn ui-btn-sm ui-btn-secondary h-8 shrink-0"
                onClick={() => geriAl(o)}
                disabled={!!busy || o.arsivde}
                title={o.arsivde ? 'Sınıfı geçen yılın arşivinde: önce Eğitim yılı ekranından yeni sınıfa alın' : undefined}
                data-geri-al={o.id}
              >
                {busy === o.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />} Geri getir
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
    <ConfirmDeleteModal
      isOpen={!!silinecek}
      onClose={() => setSilinecek(null)}
      onConfirm={() => {
        if (silinecek) void kaliciSil(silinecek);
      }}
      title="Öğrenciyi Kalıcı Olarak Sil"
      itemBadge={silinecek ? `${silinecek.sinif} • #${silinecek.no}` : undefined}
      description={`"${silinecek?.ad || ''}" arşivden ve sistemden giriş hesabıyla birlikte kalıcı olarak silinecek. Bu işlem geri alınamaz.`}
      confirmButtonText="Kalıcı Olarak Sil"
      onayMetni={silinecek?.ad}
    />
    </>
  );
};

export const OgrenciAyrilisKarti: React.FC<{ kurumId: string; switchCls: (on: boolean) => string }> = ({ kurumId, switchCls }) => {
  const [acik, setAcik] = useState<boolean | null | undefined>(undefined); // undefined okunuyor, null kurulu değil
  const [busy, setBusy] = useState(false);
  const [liste, setListe] = useState(false);
  useEffect(() => {
    let iptal = false;
    setAcik(undefined);
    ayrilisAyarOku(kurumId).then((a) => !iptal && setAcik(a));
    return () => {
      iptal = true;
    };
  }, [kurumId]);

  const degistir = async () => {
    if (busy || typeof acik !== 'boolean') return;
    setBusy(true);
    try {
      const a = await ayrilisAyarKaydet(kurumId, !acik);
      setAcik(a);
      bildir({ tur: 'basari', baslik: a ? '"Ayrıldı / Nakil" açıldı' : '"Ayrıldı / Nakil" kapatıldı', ayrinti: a ? 'Öğrenci silme penceresinde arşive alma seçeneği görünür.' : 'Arşivdeki öğrenciler aynen durur.' });
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Kaydedilemedi', ayrinti: e?.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-line p-3 space-y-2.5" id="kurum-ayrilis">
      <h3 className="text-xs font-bold text-fg flex items-center gap-1.5">
        <Archive className="w-3.5 h-3.5 text-brand-fg" /> Ayrılan Öğrenciler
      </h3>
      {acik === null ? (
        <p className="text-xs text-muted">{AYRILIS_KURULU_DEGIL}</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 h-8">
            <span className="text-xs text-fg-2 flex items-center gap-1">
              Silmek yerine “Ayrıldı / Nakil”
              <InfoTip text="Açıkken (varsayılan) öğrenci silme penceresinde önce arşive alma seçeneği çıkar: giriş kapanır, öğrenci listelerden düşer; ödev, not, yoklama ve deneme geçmişi silinmez. Buradan geri getirilir. Arşivdekiler kendiliğinden silinmez." />
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={acik === true}
              aria-label="Silmek yerine Ayrıldı / Nakil"
              id="ayrilis-switch"
              disabled={busy || acik === undefined}
              onClick={degistir}
              className={switchCls(acik === true)}
            >
              <span className={cx('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', acik ? 'translate-x-4' : 'translate-x-0.5')} />
            </button>
          </div>
          <div className="flex justify-end">
            <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-28 justify-center" onClick={() => setListe(true)} id="ayrilanlar-ac">
              <Users className="w-3.5 h-3.5" /> Ayrılanlar
            </button>
          </div>
        </>
      )}
      {liste && <AyrilanlarPenceresi kurumId={kurumId} onClose={() => setListe(false)} />}
    </section>
  );
};
