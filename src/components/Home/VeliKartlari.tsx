// ============================================================================
// Aşama 409: ana sayfa veli iletişimi kartları (kaynak: sql/409 veli_ozet; Veli sayfasıyla aynı hesap).
//  • VeliYonlendirmeKarti: rehberlik (ve idare) — size yönlendirilen yeni veli notları (en çok 4 satır, not metni yok).
//  • VeliIletisimKarti: müdür / müdür yrd. — ayın okul geneli oranı + en geride 3 sınıf + size gelen not sayısı.
//  Bölüm kapalıysa ya da kişinin o bölümü yoksa kart çizilmez ve istek atılmaz. Liste büyümez (sabit boy).
// ============================================================================
import React from 'react';
import { ArrowRight } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { ayAdi, kayitZamani, kisaAd, oran, veliGorunumIste, type VeliGorunum } from '../../lib/veliArama';
import { useVeliOzet } from '../Teacher/veli/useVeliOzet';
import { OkIsareti } from './AnaSayfaKabuk';
import type { TeacherTabType } from '../../types';

type Go = (tab: TeacherTabType) => void;
const ac = (go: Go, g: VeliGorunum) => {
  veliGorunumIste(g);
  go('veli_iletisim');
};

export function VeliYonlendirmeKarti({ go }: { go: Go }) {
  const { ozet } = useVeliOzet(dataService.canUseTab('veli_iletisim'));
  const gelen = ozet?.gelen;
  if (!gelen || gelen.son === 0) return null;
  return (
    <section className="od-card" aria-labelledby="veli-h-gelen" id="veli-yonlendirilenler-karti">
      <div className="od-card-h">
        <div>
          <h2 id="veli-h-gelen">
            Size yönlendirilen veli notları {gelen.yeni > 0 && <span className="tnum">{gelen.yeni} yeni</span>}
          </h2>
          <p>Öğretmenlerin aylık veli aramalarından</p>
        </div>
        <button type="button" className="od-link" onClick={() => ac(go, 'gelen')}>
          Listeyi aç <ArrowRight aria-hidden="true" />
        </button>
      </div>
      {gelen.liste.length ? (
        <ul className="divide-y divide-line">
          {gelen.liste.map((y) => (
            <li key={y.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <b className="block text-sm text-fg truncate">
                  {y.ogrenci} · {y.sinif}
                </b>
                <span className="block text-xs text-muted truncate">
                  {y.ogretmen ? kisaAd(y.ogretmen) : 'Öğretmen'} · {kayitZamani(y.created_at)}
                </span>
              </span>
              <button type="button" className="ak-btn w-24 primary" onClick={() => ac(go, 'gelen')}>
                Oku
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="od-empty">
          <OkIsareti />
          Yeni not yok; son 90 günde {gelen.son} not yönlendirildi.
        </div>
      )}
    </section>
  );
}

export function VeliIletisimKarti({ go }: { go: Go }) {
  const { ozet } = useVeliOzet(dataService.canUseTab('veli_iletisim'));
  const idare = ozet?.idare;
  if (!ozet || !idare || idare.toplam === 0) return null;
  const yeni = ozet.gelen?.yeni || 0;
  return (
    <section className="od-card" aria-labelledby="veli-h-ozet" id="veli-iletisim-karti">
      <div className="od-card-h">
        <div>
          <h2 id="veli-h-ozet">Veli İletişimi</h2>
          <p>
            {ayAdi(ozet.ay)} · {idare.sinif} sınıfın aylık veli araması
          </p>
        </div>
        <button type="button" className="od-link" onClick={() => ac(go, 'okul')}>
          Okul geneli <ArrowRight aria-hidden="true" />
        </button>
      </div>
      <ul className="od-rows">
        <li>
          <span className="who">
            <b>Okul geneli</b>
            <span>
              {idare.gorusuldu} / {idare.toplam} veliyle görüşüldü
            </span>
          </span>
          <span className="od-meter" aria-hidden="true">
            <i className={oran(idare.gorusuldu, idare.toplam) < 50 ? 'bad' : ''} style={{ width: `${oran(idare.gorusuldu, idare.toplam)}%` }} />
          </span>
          <span className="od-pct tnum">%{oran(idare.gorusuldu, idare.toplam)}</span>
        </li>
        {idare.geride.map((g) => (
          <li key={g.ad}>
            <span className="who">
              <b>{g.ad}</b>
              <span>En geride</span>
            </span>
            <span className="od-meter" aria-hidden="true">
              <i className={g.oran < 50 ? 'bad' : ''} style={{ width: `${g.oran}%` }} />
            </span>
            <span className={'od-pct tnum' + (g.oran < 50 ? ' bad' : '')}>%{g.oran}</span>
          </li>
        ))}
      </ul>
      {yeni > 0 && (
        <p className="od-sub">
          <button type="button" className="od-link" onClick={() => ac(go, 'gelen')}>
            Size {yeni} yeni veli notu yönlendirildi <ArrowRight aria-hidden="true" />
          </button>
        </p>
      )}
    </section>
  );
}
