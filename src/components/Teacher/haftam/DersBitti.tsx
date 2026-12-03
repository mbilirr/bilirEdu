// ============================================================================
// Aşama 431: Haftam › DERS BİTTİ (üç dokunuş) — kim zorlandı, nerede kaldınız, sonraki ders için not.
// Kaydedilince sonraki dersin "Geçen ders bu sınıfta" kutusuna gelir; "yarım / kapanış yok" ise sonraki dersin başına
// "önce tamamlayın" uyarısı çıkar. Okuyan: öğretmenin kendisi; aynı kurumda Rehberlik ve idare (konu sonu etüt önerisi).
// Öğrenci listesi yalnız o şubenin öğrencileri (veritabanı da denetler).
// Aşama 482: dersin kilit sorusu varsa "nasıl geçti?" (Hepsi · Çoğu · Yarısı · Azı); yarısı ve azı sonraki derste 5 dk tekrar uyarısı çıkarır.
// ============================================================================
import React, { useMemo, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { Modal, Segmented, cx } from '../../ui/kit';
import { basariBildir } from '../../../lib/bildirim';
import { dataService } from '../../../services/dataService';
import type { Ders } from '../../../lib/dersPlani/okuyucu';
import { haftamNotKaydet, type DersKaldi, type HaftamDersNotu, type KilitSonuc } from '../../../services/haftamService';
import { kilitSoru } from '../../../lib/dersPlani/rehber';
import { BTN } from './parcalar';

export const DersBitti: React.FC<{
  planId: string;
  ders: Ders;
  sube: { id: string; ad: string };
  mevcut?: HaftamDersNotu | null;
  /** Aşama 432: derste "göz kulak"ta dokunulan öğrenciler (seçili gelir) */
  dokunulan?: string[];
  onClose: () => void;
  onKaydedildi: () => void;
}> = ({ planId, ders, sube, mevcut, dokunulan = [], onClose, onKaydedildi }) => {
  const ogrenciler = useMemo(
    () =>
      dataService
        .getStudents()
        .filter((s) => s.classId === sube.id)
        .sort((a, b) => a.name.localeCompare(b.name, 'tr')),
    [sube.id]
  );
  const [secili, setSecili] = useState<string[]>(() => [...new Set([...(mevcut?.zorlananlar || []), ...dokunulan])]);
  const [kaldi, setKaldi] = useState<DersKaldi>(mevcut?.kaldi || 'tamam');
  const [notu, setNotu] = useState(mevcut?.notu || '');
  const kilit = useMemo(() => kilitSoru(ders), [ders]);
  const [kilitSonuc, setKilitSonuc] = useState<KilitSonuc | ''>(mevcut?.kilit_sonuc || '');
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState('');
  const kaydet = async () => {
    setKaydediliyor(true);
    setHata('');
    try {
      await haftamNotKaydet({ plan_id: planId, class_id: sube.id, ders_no: ders.no, kaldi, notu: notu.trim(), zorlananlar: secili, kilit_sonuc: kilitSonuc || null });
      basariBildir('Ders notu kaydedildi', `${sube.ad} · Ders ${ders.no}`);
      onKaydedildi();
      onClose();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      icon={ClipboardCheck}
      title={`Ders ${ders.no} bitti · ${sube.ad}`}
      description="Üç dokunuş; sonraki dersin girişine gelir"
      id="haftam-ders-bitti"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={onClose}>
            Sonra
          </button>
          <button type="button" className={cx(BTN, 'ui-btn-primary w-28')} disabled={kaydediliyor} onClick={() => void kaydet()}>
            {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="ui-eyebrow">1 · Kim zorlandı?</div>
          {ogrenciler.length ? (
            <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
              {ogrenciler.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="ui-secim"
                  aria-pressed={secili.includes(o.id)}
                  onClick={() => setSecili((l) => (l.includes(o.id) ? l.filter((x) => x !== o.id) : [...l, o.id]))}
                >
                  {o.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted">Bu şubenin öğrenci listesi görünmüyor.</p>
          )}
          <p className="text-2xs text-muted">{secili.length ? `${secili.length} öğrenci seçildi` : 'Kimse zorlanmadıysa boş bırakın.'}</p>
        </div>
        <div className="space-y-1.5">
          <div className="ui-eyebrow">2 · Nerede kaldınız?</div>
          <Segmented
            size="sm"
            value={kaldi}
            onChange={setKaldi}
            items={[
              { value: 'tamam', label: 'Hepsi tamam' },
              { value: 'yarim', label: 'İşleniş yarım' },
              { value: 'kapanis_yok', label: 'Kapanış yok' },
            ]}
          />
          {kaldi !== 'tamam' && <p className="text-xs text-warning-fg">Ders {ders.no + 1}’in başında “önce bunu tamamlayın” uyarısı çıkar.</p>}
        </div>
        {kilit && (
          <div className="space-y-1.5">
            <div className="ui-eyebrow">3 · Kilit soru nasıl geçti?</div>
            <p className="text-xs text-fg-2 leading-snug">“{kilit.metin}”</p>
            <Segmented
              size="sm"
              value={kilitSonuc}
              onChange={(v) => setKilitSonuc(v === kilitSonuc ? '' : v)}
              items={[
                { value: 'hepsi', label: 'Hepsi' },
                { value: 'cogu', label: 'Çoğu' },
                { value: 'yarisi', label: 'Yarısı' },
                { value: 'az', label: 'Azı' },
              ]}
            />
            {(kilitSonuc === 'yarisi' || kilitSonuc === 'az') && <p className="text-xs text-warning-fg">Ders {ders.no + 1}’in girişinde “5 dk tekrar” uyarısı çıkar.</p>}
            {!kilitSonuc && <p className="text-2xs text-muted">Sorulmadıysa boş bırakın.</p>}
          </div>
        )}
        <div className="space-y-1.5">
          <div className="ui-eyebrow">{kilit ? '4' : '3'} · Sonraki ders için not</div>
          <textarea className="ui-field w-full text-xs min-h-[4.5rem]" maxLength={500} value={notu} onChange={(e) => setNotu(e.target.value)} placeholder="Ör. tablo çok vakit aldı, yarı hazır verilsin" />
          {ders.sonrasi.ogretmen && !notu && (
            <button type="button" className="ui-link text-2xs" onClick={() => setNotu(ders.sonrasi.ogretmen.slice(0, 500))}>
              Plandaki “ders sonrası” satırını ekle
            </button>
          )}
        </div>
        {hata && <p className="text-xs text-danger-fg">{hata}</p>}
      </div>
    </Modal>
  );
};

export default DersBitti;
