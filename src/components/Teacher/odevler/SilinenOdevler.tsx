// Aşama 716 (B9-03): Tüm ödevler › Silinenler. Silinen ödev teslimleri ve kontrol işaretleriyle 30 gün burada durur;
// ödevi veren öğretmen geri alır. Süre dolunca ödev ve dosyaları sunucu kalıcı siler (api/mail.js günlük görev).
// Liste ve geri alma veritabanı kuralıyla korunur (sql/716: yalnız sahibi ve sistem yöneticisi).
import { useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { dataService } from '../../../services/dataService';
import { bildir } from '../../../lib/bildirim';
import { sonTeslimYazisi } from '../../../lib/sonTeslim';
import type { SilinenOdev } from '../../../types';
import { Yukleniyor } from '../../ui/Durum'; // Aşama 780: ortak yükleniyor görünümü

const kalanGun = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86400000));

export function SilinenOdevlerDugmesi() {
  const [var_, setVar] = useState(false);
  const [acik, setAcik] = useState(false);
  useEffect(() => {
    let iptal = false;
    dataService.silinenlerVar().then((v) => !iptal && setVar(v), () => {});
    return () => {
      iptal = true;
    };
  }, []);
  if (!var_) return null;
  return (
    <>
      <button type="button" id="hw-silinenler-ac" className="ui-btn ui-btn-sm ui-btn-secondary" onClick={() => setAcik(true)}>
        <Trash2 className="w-3.5 h-3.5" />
        <span>Silinenler</span>
      </button>
      {acik && <SilinenOdevler onClose={() => setAcik(false)} />}
    </>
  );
}

export function SilinenOdevler({ onClose }: { onClose: () => void }) {
  const [liste, setListe] = useState<SilinenOdev[] | null>(null);
  const [hata, setHata] = useState('');
  const [isleniyor, setIsleniyor] = useState('');
  const yukle = () =>
    dataService.silinenOdevler().then(
      (l) => {
        setListe(l);
        setHata('');
      },
      (e) => setHata(e?.message || 'Silinen ödevler okunamadı.'),
    );
  useEffect(() => {
    yukle();
  }, []);
  const geriAl = async (o: SilinenOdev) => {
    setIsleniyor(o.id);
    try {
      await dataService.odevGeriYukle(o.id);
      bildir({ tur: 'basari', baslik: 'Ödev geri alındı', ayrinti: `${o.ders ? `${o.ders} · ` : ''}${o.baslik} teslimleri ve kontrol işaretleriyle listede.` });
      setListe((l) => (l || []).filter((x) => x.id !== o.id));
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Geri alınamadı', ayrinti: e?.message || 'Bilinmeyen hata' });
    } finally {
      setIsleniyor('');
    }
  };
  return (
    <Modal open yan onClose={onClose} title="Silinenler" description="Silinen ödevler 30 gün burada durur; sonra dosyalarıyla birlikte kalıcı silinir.">
      <div id="hw-silinenler" className="space-y-2 text-sm">
        {hata && <p className="text-danger-fg text-xs" role="alert">{hata}</p>}
        {!hata && liste === null && <Yukleniyor satir={3} />}
        {liste && liste.length === 0 && <p className="text-muted text-xs">Son 30 günde silinen ödev yok.</p>}
        {(liste || []).map((o) => (
          <div key={o.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-fg truncate">{o.baslik}</p>
              <p className="text-xs text-muted">
                {[o.ders, o.sonTeslim && `son teslim ${sonTeslimYazisi(o.sonTeslim, { day: 'numeric', month: 'short' })}`, `${o.teslimSayisi} öğrenci kaydı`, `${kalanGun(o.temizlenecekAt)} gün kaldı`].filter(Boolean).join(' · ')}
              </p>
            </div>
            <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary shrink-0" disabled={!!isleniyor} aria-busy={isleniyor === o.id} onClick={() => geriAl(o)}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isleniyor === o.id ? 'Geri alınıyor…' : 'Geri al'}</span>
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
export default SilinenOdevler;
