// ============================================================================
// Aşama 456: ana sayfa "Talepler" kartı (idare: müdür, müdür yrd., kurum yöneticisi; kaynak: sql/456 talep_ozet).
//  Bekleyen talepler (en çok 4 satır, ayrıntı yok) + onaylı satın alma / arıza sayısı. "Listeyi aç" Gelen talepler'e gider.
//  Bölüm kapalıysa ya da kişi idare değilse kart çizilmez ve istek atılmaz. Liste büyümez (sabit boy).
// ============================================================================
import React from 'react';
import { ArrowRight } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { beklemeYazi, talepKisaAd, talepZamani, turAdi } from '../../lib/talep';
import { altSayfaIste } from '../../lib/useHistoryState';
import { useTalepOzet } from '../Teacher/talep/useTalepOzet';
import { OkIsareti } from './AnaSayfaKabuk';
import type { TeacherTabType } from '../../types';

export function TalepKarti({ go }: { go: (tab: TeacherTabType) => void }) {
  const aktif = dataService.talepIdare();
  const { ozet } = useTalepOzet(aktif);
  const gelen = ozet?.gelen;
  if (!aktif || !gelen) return null;
  const ac = () => {
    altSayfaIste('talep.sekme', 'gelen');
    go('talepler');
  };
  return (
    <section className="od-card" aria-labelledby="talep-h" id="talep-karti">
      <div className="od-card-h">
        <div>
          <h2 id="talep-h">
            Talepler {gelen.bekleyen > 0 && <span className="tnum">{gelen.bekleyen} bekliyor</span>}
          </h2>
          <p>{gelen.tamamlanacak > 0 ? `${gelen.tamamlanacak} onaylı satın alma / arıza tamamlanmayı bekliyor` : 'Öğretmenlerin satın alma, arıza, etkinlik ve gezi talepleri'}</p>
        </div>
        <button type="button" className="od-link" onClick={ac}>
          Listeyi aç <ArrowRight aria-hidden="true" />
        </button>
      </div>
      {gelen.son.length ? (
        <ul className="divide-y divide-line">
          {gelen.son.map((t) => (
            <li key={t.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <b className="block text-sm text-fg truncate" title={t.baslik}>
                  {t.baslik}
                </b>
                <span className="block text-xs text-muted truncate" title={t.eden_ad}>
                  {t.oncelik === 'acil' ? 'ACİL · ' : ''}{turAdi(t.tur)} · {talepKisaAd(t.eden_ad)} · {beklemeYazi(t.bekleme_gun) || talepZamani(t.created_at)}
                </span>
              </span>
              <button type="button" className="ak-btn w-24 primary" onClick={ac}>
                İncele
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="od-empty">
          <OkIsareti />
          Bekleyen talep yok.
        </div>
      )}
    </section>
  );
}
