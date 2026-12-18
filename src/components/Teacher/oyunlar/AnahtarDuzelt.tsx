// ============================================================================
// Aşama 738 (B5-02): ANAHTARI DÜZELT VE YENİDEN PUANLA — oyun ayrıntısı › Sorular › bir soru.
// Oyun başladıktan sonra yanlış girilmiş cevap anahtarı düzeltilir; o sorunun bütün cevapları, öğrencilerin doğru
// sayıları ve puanları sunucuda TEK İŞLEMDE yeniden hesaplanır (sql/738 oyun_anahtar_duzelt). Önce önizleme:
// kaç öğrencinin sonucu değişecek, hangi şık kaç kez seçilmiş. "Herkese doğru say" seçeneği soruyu herkese doğru sayar
// (seçilen şıkkı bilinmeyen eski cevaplar dahil). İstenirse soru bankasındaki aslı da düzeltilir.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { Button } from '../../ui/Button';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { SIK_HARF } from '../../../services/oyunService';
import { anahtarDuzelt, type AnahtarSonucu, type SoruMetni } from '../../../services/oyunOturumService';

const BANKA_YAZI: Record<string, string> = {
  duzeltildi: 'Soru bankasındaki aslı da düzeltildi.',
  farkli: 'Soru bankasındaki aslı bu oyundan sonra değiştirilmiş; ona dokunulmadı.',
  yok: 'Sorunun bankadaki aslı silinmiş.',
  yetki: 'Soru bankasındaki aslını düzeltme yetkiniz yok (soruyu yazan öğretmen ya da idare düzeltebilir).',
};

export const AnahtarDuzelt: React.FC<{ oyunId: string; savunma?: boolean; soru: SoruMetni; onClose: () => void; onDuzeltildi: () => void }> = ({ oyunId, savunma = false, soru, onClose, onDuzeltildi }) => {
  const eski = soru.dogru ?? 0;
  const [yeni, setYeni] = useState<number>(eski);
  const [herkese, setHerkese] = useState(!!soru.herkese);
  const [banka, setBanka] = useState(true);
  const [onizleme, setOnizleme] = useState<AnahtarSonucu | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const degisiklikYok = yeni === eski && herkese === !!soru.herkese;

  // önizleme: seçim değişince sunucudan (hiçbir şey yazılmaz)
  useEffect(() => {
    if (degisiklikYok) {
      setOnizleme(null);
      setHata(null);
      return;
    }
    let iptal = false;
    setOnizleme(null);
    const t = window.setTimeout(() => {
      anahtarDuzelt({ oyunId, soruId: soru.id, eski, yeni, herkese, uygula: false })
        .then((r) => {
          if (!iptal) {
            setOnizleme(r);
            setHata(null);
          }
        })
        .catch((e) => {
          if (!iptal) setHata(e instanceof Error ? e.message : 'Önizleme alınamadı.');
        });
    }, 250);
    return () => {
      iptal = true;
      window.clearTimeout(t);
    };
  }, [oyunId, soru.id, eski, yeni, herkese, degisiklikYok]);

  const uygula = async () => {
    if (!onizleme) return;
    const onay = await appConfirm({
      title: 'Anahtar düzeltilsin mi?',
      message: `${onizleme.ogrenci} öğrencinin doğru sayısı ve puanı yeniden hesaplanır. Bu işlem geri alınmaz; gerekirse anahtarı yeniden düzeltebilirsiniz.`,
      confirmText: 'Düzelt ve yeniden puanla',
      danger: true,
    });
    if (!onay) return;
    setMesgul(true);
    try {
      const r = await anahtarDuzelt({ oyunId, soruId: soru.id, eski, yeni, herkese, uygula: true, banka: banka && yeni !== eski });
      basariBildir('Anahtar düzeltildi', [`${r.ogrenci} öğrencinin sonucu yeniden hesaplandı.`, r.banka ? BANKA_YAZI[r.banka] : ''].filter(Boolean).join(' '));
      onDuzeltildi();
      onClose();
    } catch (e) {
      hataBildir('Anahtar düzeltilemedi', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(false);
    }
  };

  const d = onizleme?.dagilim;
  const secimSayisi = d ? [d.A, d.B, d.C, d.D] : null;
  return (
    <Modal size="md"
      open
      onClose={onClose}
      icon={KeyRound}
      tone="warning"
      title="Anahtarı düzelt"
      description={`${soru.no}. soru · cevaplar yeniden puanlanır`}
      layerClass="z-(--z-pencere-ust)"
      id="anahtar-duzelt"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </Button>
          <Button variant="danger" onClick={() => void uygula()} disabled={mesgul || degisiklikYok || !onizleme} isLoading={mesgul}>
            Düzelt ve yeniden puanla
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm leading-snug text-fg">{soru.metin}</p>
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-xs font-medium text-fg-2">Doğru şık</legend>
          {(soru.siklar || []).map((sik, i) => (
            <label key={i} className={cx('flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm', yeni === i ? 'border-brand bg-brand-soft text-fg' : 'border-line bg-surface text-fg-2')}>
              <input type="radio" name="anahtar-yeni" className="shrink-0" checked={yeni === i} onChange={() => setYeni(i)} />
              <b className="w-4 shrink-0">{SIK_HARF[i]}</b>
              <span className="min-w-0 flex-1">{sik}</span>
              {i === eski && <span className="shrink-0 rounded-lg bg-surface-2 px-1.5 py-0.5 text-2xs font-semibold text-muted">şimdiki anahtar</span>}
              {secimSayisi && <span className="w-14 shrink-0 text-right text-2xs tabular-nums text-muted">{secimSayisi[i]} seçim</span>}
            </label>
          ))}
        </fieldset>
        <label className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg">
          <input type="checkbox" checked={herkese} onChange={(e) => setHerkese(e.target.checked)} className="mt-0.5 shrink-0" />
          <span className="min-w-0">
            <span className="font-medium">Herkese doğru say</span>
            <span className="block text-xs text-muted">Soru hatalıysa (iki doğru şık, eksik bilgi) bütün öğrencilere doğru sayılır; oyun açıksa sonraki cevaplar da.</span>
          </span>
        </label>
        {yeni !== eski && (
          <label className="flex items-start gap-2.5 px-1 text-sm text-fg">
            <input type="checkbox" checked={banka} onChange={(e) => setBanka(e.target.checked)} className="mt-0.5 shrink-0" />
            <span>Soru bankasındaki aslını da düzelt</span>
          </label>
        )}

        <div aria-live="polite" className="rounded-xl bg-surface-2 px-3.5 py-3 text-xs leading-relaxed text-fg-2" id="anahtar-onizleme">
          {degisiklikYok ? (
            'Yeni doğru şıkkı seçin ya da "Herkese doğru say"ı işaretleyin.'
          ) : hata ? (
            <span className="text-danger-fg">{hata}</span>
          ) : !onizleme ? (
            'Önizleme hazırlanıyor…'
          ) : (
            <>
              <p className="font-semibold text-fg">
                {onizleme.ogrenci} öğrencinin sonucu değişir · {onizleme.cevap} cevap
              </p>
              <p>
                {onizleme.yanlistanDogruya} cevap yanlıştan doğruya, {onizleme.dogrudanYanlisa} cevap doğrudan yanlışa döner.
              </p>
              {onizleme.bilinmeyen > 0 && (
                <p className="text-warning-fg">
                  {onizleme.bilinmeyen} eski cevapta hangi şıkkın seçildiği kayıtlı değil; bunlar yanlış kalır. Hepsini doğru saymak için “Herkese doğru say”ı işaretleyin.
                </p>
              )}
              {d && d.bos > 0 && <p>{d.bos} öğrenci boş bıraktı ya da süresi doldu.</p>}
              <p className="text-muted">{savunma ? 'Can sayısı ve erken biten oyunlar değişmez; kazanılmış rozetler kalır.' : 'Kazanılmış rozetler kalır.'}</p>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};
