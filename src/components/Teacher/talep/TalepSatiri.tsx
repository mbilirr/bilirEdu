// ============================================================================
// Aşama 456: tek talep satırı (Taleplerim ve Gelen talepler ortak). Ayrıntı satıra dokununca açılır.
//  Eylem düğmeleri (onay, red, tamamlandı, birime gönder, WhatsApp) üst bileşenden gelir; burada yalnız görünüm.
// ============================================================================
import React, { useState } from 'react';
import { ChevronDown, Paperclip } from 'lucide-react';
import { cx } from '../../ui/kit';
import { hataBildir } from '../../../lib/bildirim';
import { talepEkAc } from '../../../services/talepService';
import { DURUM_AD, DURUM_TON, beklemeYazi, sonrakiAdim, talepGunu, talepZamani, turAdi, urunSatiri, type Talep } from '../../../lib/talep';

export const TalepSatiri: React.FC<{ t: Talep; gelen?: boolean; eylemler?: React.ReactNode }> = ({ t, gelen, eylemler }) => {
  const [acik, setAcik] = useState(false);
  const detayVar = !!(t.aciklama || t.yer || t.tarih || t.urunler.length || t.ekler.length || t.notlar.length);
  const ozet = gelen ? `${t.eden_ad}${t.zumre ? ` · ${t.zumre}` : ''}` : `Alıcı: ${t.alici_ad}`;
  return (
    <li className="ui-card px-4 py-3" data-testid="talep-satiri">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="ui-chip ui-chip-neutral">{turAdi(t.tur)}</span>
        {t.oncelik === 'acil' && t.durum === 'bekliyor' && <span className="ui-chip ui-chip-danger">Acil</span>}
        <span className={cx('ui-chip', DURUM_TON[t.durum])}>{DURUM_AD[t.durum]}</span>
        <span className="text-2xs text-muted tabular-nums">{talepZamani(t.created_at)}</span>
        {t.bilgi_bekliyor && <span className="ui-chip ui-chip-info">Bilgi bekleniyor</span>}
        {t.durum === 'bekliyor' && beklemeYazi(t.bekleme_gun) && <span className="ui-chip ui-chip-warning">{beklemeYazi(t.bekleme_gun)}</span>}
      </div>
      <h3 className="text-sm font-semibold text-fg mt-1.5 break-words">{t.baslik}</h3>
      <p className="text-xs text-muted mt-0.5 break-words">{ozet}</p>

      {t.bilgi_bekliyor && t.notlar.length > 0 && (
        <p className="text-xs text-fg-2 mt-1.5 break-words border-l-2 border-line pl-2">
          <span className="text-muted">{t.notlar[t.notlar.length - 1].ad || 'Yönetici'}: </span>
          {t.notlar[t.notlar.length - 1].m}
        </p>
      )}
      {t.durum !== 'bekliyor' && t.durum !== 'iptal' && (
        <p className="text-xs text-fg-2 mt-1.5 break-words">
          {t.durum === 'reddedildi' ? 'Reddeden' : 'Onaylayan'}: {t.karar_ad}
          {t.karar_at ? ` · ${talepZamani(t.karar_at)}` : ''}
          {t.karar_notu ? ` — ${t.karar_notu}` : ''}
        </p>
      )}
      {t.durum === 'tamamlandi' && t.tamam_at && (
        <p className="text-xs text-fg-2 mt-0.5">
          {t.tur === 'satin_alma' ? 'Satın alma tamamlandı' : 'Arıza giderildi'}: {t.tamam_ad} · {talepZamani(t.tamam_at)}
          {t.teslim_at ? ` · teslim alındı ${talepZamani(t.teslim_at)}` : ''}
        </p>
      )}
      {(t.tur === 'satin_alma' || t.tur === 'ariza') && t.durum !== 'bekliyor' && t.durum !== 'reddedildi' && t.durum !== 'iptal' && (
        <p className="text-2xs text-muted mt-0.5">
          {sonrakiAdim(t)}
          {t.birim_at ? ` · ${t.birim_kanal === 'whatsapp' ? 'WhatsApp' : 'e-posta'} ${talepZamani(t.birim_at)}` : ''}
        </p>
      )}

      {acik && detayVar && (
        <div className="mt-2 space-y-1.5 border-t border-line pt-2 text-xs text-fg-2">
          {t.yer && (
            <p>
              <span className="text-muted">Yer: </span>
              {t.yer}
            </p>
          )}
          {t.tarih && (
            <p>
              <span className="text-muted">Tarih: </span>
              {talepGunu(t.tarih)}
            </p>
          )}
          {t.aciklama && <p className="whitespace-pre-line break-words">{t.aciklama}</p>}
          {t.notlar.length > 0 && (
            <ul className="space-y-1 border-l-2 border-line pl-2">
              {t.notlar.map((n, i) => (
                <li key={i} className="break-words">
                  <span className="text-muted">
                    {n.ad || (n.k === 'i' ? 'Yönetici' : t.eden_ad)} · {talepZamani(n.t)}:{' '}
                  </span>
                  {n.m}
                </li>
              ))}
            </ul>
          )}
          {t.ekler.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {t.ekler.map((e) => (
                <button key={e.yol} type="button" className="ui-link inline-flex items-center gap-1 max-w-full" title={e.ad} onClick={() => void talepEkAc(e.yol).catch((x) => hataBildir('Dosya açılamadı', x instanceof Error ? x.message : undefined))}>
                  <Paperclip className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{e.ad}</span>
                </button>
              ))}
            </div>
          )}
          {t.urunler.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5">
              {t.urunler.map((u, i) => (
                <li key={i} className="break-words">
                  {urunSatiri(u)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {detayVar && (
          <button type="button" className="ui-link inline-flex items-center gap-1" onClick={() => setAcik((a) => !a)} aria-expanded={acik}>
            <ChevronDown className={cx('w-3.5 h-3.5 transition-transform', acik && 'rotate-180')} aria-hidden />
            {acik ? 'Ayrıntıyı gizle' : 'Ayrıntı'}
          </button>
        )}
        {eylemler && <div className="ml-auto flex flex-wrap items-center gap-2">{eylemler}</div>}
      </div>
    </li>
  );
};
