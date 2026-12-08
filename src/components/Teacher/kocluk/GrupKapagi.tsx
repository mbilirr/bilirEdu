// ============================================================================
// Aşama 514: Koçluk grup kartı KAPAK desenleri. Hazır, özgün, sistemde çizilen 6 desen (resim dosyası yok, ağ isteği yok,
// her ekranda keskin). Desen grup kimliğinden türetilir: aynı grup her cihazda aynı kapağı taşır, komşu kartlar farklı olur.
// Aşama 515: koç grubu düzenlerken kapağı elle seçebilir (KapakSecici); seçilmemişse (null) otomatik desen kullanılır.
// Renkler Odak paletinden (lacivert zemin, indigo vurgu); yazı her zaman açık renk, altta okunurluk için koyu geçiş vardır.
// ============================================================================
import React from 'react';

export interface KapakTemasi {
  id: string;
  ad: string;
  /** zemin geçişi: [üst-sol, alt-sağ] */
  zemin: [string, string];
  vurgu: string;
}
export const KAPAKLAR: KapakTemasi[] = [
  { id: 'hedef', ad: 'Hedef', zemin: ['#1f2a44', '#0f172a'], vurgu: '#cbd5e8' }, // Aşama 638: lacivert (eski indigo)
  { id: 'zirve', ad: 'Zirve', zemin: ['#0c3440', '#0b1220'], vurgu: '#22d3ee' }, // Aşama 638: camgöbeği
  { id: 'yildiz', ad: 'Yıldız', zemin: ['#1f2a44', '#0f172a'], vurgu: '#fbbf24' }, // Aşama 638: mor yerine lacivert + altın
  { id: 'dalga', ad: 'Dalga', zemin: ['#0b3b3a', '#0b1220'], vurgu: '#5eead4' },
  { id: 'kristal', ad: 'Kristal', zemin: ['#3a1a2e', '#111827'], vurgu: '#f9a8d4' }, // Aşama 638: mor yerine gül
  { id: 'safak', ad: 'Şafak', zemin: ['#4a2511', '#1a1410'], vurgu: '#fbbf24' },
];

/** Kimlikten kararlı sıra (aynı kimlik = aynı kapak) */
export function kapakSirasi(id: string): number {
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = ((h << 5) + h + id.charCodeAt(i)) >>> 0;
  return h % KAPAKLAR.length;
}
/** Seçilen kapak (0–5) varsa o, yoksa kimlikten türeyen desen */
export const kapakTemasi = (id: string, secilen?: number | null): KapakTemasi =>
  typeof secilen === 'number' && secilen >= 0 && secilen < KAPAKLAR.length ? KAPAKLAR[secilen] : KAPAKLAR[kapakSirasi(id)];

const Desen: React.FC<{ t: KapakTemasi }> = ({ t }) => {
  const v = t.vurgu;
  switch (t.id) {
    case 'hedef':
      return (
        <g fill="none" stroke={v}>
          {[34, 64, 94, 124, 154].map((r, i) => (
            <circle key={r} cx="300" cy="40" r={r} strokeOpacity={0.32 - i * 0.05} strokeWidth="1.5" />
          ))}
          <circle cx="300" cy="40" r="9" fill={v} stroke="none" fillOpacity="0.85" />
          <path d="M300 40 L214 112" strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'zirve':
      return (
        <g>
          <circle cx="292" cy="46" r="20" fill={v} fillOpacity="0.28" />
          <path d="M0 150 L70 92 L118 128 L196 58 L276 130 L330 96 L400 150 Z" fill={v} fillOpacity="0.16" />
          <path d="M0 170 L84 118 L150 154 L226 100 L308 160 L400 120 L400 200 L0 200 Z" fill={v} fillOpacity="0.2" />
          <path d="M196 58 L176 80 L190 76 L198 86 L208 74 L218 80 Z" fill="#fff" fillOpacity="0.55" />
        </g>
      );
    case 'yildiz': {
      const n: Array<[number, number, number]> = [[236, 30, 3], [270, 62, 2], [316, 24, 2.6], [352, 70, 2], [300, 104, 3.2], [250, 118, 2], [364, 120, 2.4]];
      return (
        <g>
          <polyline points="236,30 270,62 316,24 352,70 300,104 250,118" fill="none" stroke={v} strokeOpacity="0.4" strokeWidth="1.2" />
          <polyline points="352,70 364,120 300,104" fill="none" stroke={v} strokeOpacity="0.3" strokeWidth="1.2" />
          {n.map(([x, y, r]) => (
            <g key={`${x}${y}`}>
              <circle cx={x} cy={y} r={r * 3} fill={v} fillOpacity="0.12" />
              <circle cx={x} cy={y} r={r} fill={v} />
            </g>
          ))}
        </g>
      );
    }
    case 'dalga':
      return (
        <g fill="none" stroke={v} strokeWidth="1.6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <path key={i} d={`M0 ${60 + i * 22} C 70 ${30 + i * 22}, 130 ${96 + i * 22}, 200 ${60 + i * 22} S 330 ${30 + i * 22}, 400 ${64 + i * 22}`} strokeOpacity={0.42 - i * 0.055} />
          ))}
        </g>
      );
    case 'kristal':
      return (
        <g>
          <polygon points="250,10 330,34 300,96" fill={v} fillOpacity="0.22" />
          <polygon points="330,34 400,16 400,100 300,96" fill={v} fillOpacity="0.13" />
          <polygon points="300,96 400,100 372,170" fill={v} fillOpacity="0.2" />
          <polygon points="250,10 300,96 220,120" fill={v} fillOpacity="0.1" />
          <polygon points="300,96 372,170 262,176 220,120" fill={v} fillOpacity="0.16" />
          <path d="M250 10 L300 96 L372 170 M330 34 L300 96 L220 120" fill="none" stroke="#fff" strokeOpacity="0.2" strokeWidth="1" />
        </g>
      );
    default:
      return (
        <g>
          <circle cx="300" cy="170" r="74" fill={v} fillOpacity="0.28" />
          <circle cx="300" cy="170" r="112" fill={v} fillOpacity="0.14" />
          <circle cx="300" cy="170" r="156" fill={v} fillOpacity="0.07" />
          {[-60, -30, 0, 30, 60].map((a) => (
            <line key={a} x1="300" y1="170" x2={300 + 190 * Math.sin((a * Math.PI) / 180)} y2={170 - 190 * Math.cos((a * Math.PI) / 180)} stroke={v} strokeOpacity="0.28" strokeWidth="1.4" />
          ))}
        </g>
      );
  }
};

/** Kartın arkasını kaplayan kapak (kartın "relative overflow-hidden" kutusunun içine konur) */
export const GrupKapagi: React.FC<{ grupId: string; kapak?: number | null; hafif?: boolean }> = ({ grupId, kapak, hafif = false }) => {
  const t = kapakTemasi(grupId, kapak);
  const gid = `gk-${t.id}-${grupId.replace(/[^a-z0-9]/gi, '').slice(0, 8)}`;
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden>
      <svg className="w-full h-full block" viewBox="0 0 400 200" preserveAspectRatio="xMaxYMin slice">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={t.zemin[0]} />
            <stop offset="1" stopColor={t.zemin[1]} />
          </linearGradient>
        </defs>
        <rect width="400" height="200" fill={`url(#${gid})`} />
        <Desen t={t} />
      </svg>
      {/* alt kısımda yazı okunurluğu için koyu geçiş */}
      {!hafif && <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />}
    </div>
  );
};

/** Grup penceresindeki kapak seçici: 6 desen küçük önizleme + "Otomatik" (null) */
export const KapakSecici: React.FC<{ deger: number | null; onDegis: (k: number | null) => void; grupId: string; devreDisi?: boolean }> = ({ deger, onDegis, grupId, devreDisi }) => (
  <div>
    <div className="flex items-center justify-between gap-2 mb-1">
      <span className="block text-xs font-semibold text-fg-2" id="kocluk-kapak-etiket">Kapak</span>
      <button
        type="button"
        id="kocluk-kapak-otomatik"
        aria-pressed={deger === null}
        disabled={devreDisi}
        onClick={() => onDegis(null)}
        className={'ui-btn ui-btn-sm px-3 ' + (deger === null ? 'ui-btn-primary' : 'ui-btn-secondary')}
      >
        Otomatik
      </button>
    </div>
    <div role="group" aria-labelledby="kocluk-kapak-etiket" className="grid grid-cols-3 gap-2">
      {KAPAKLAR.map((k, i) => {
        const secili = deger === i;
        return (
          <button
            key={k.id}
            type="button"
            id={`kocluk-kapak-${i}`}
            aria-pressed={secili}
            aria-label={`${k.ad} kapağı`}
            disabled={devreDisi}
            onClick={() => onDegis(i)}
            data-serbest="Kapak önizleme karosu (seçim yüzeyi); düğme ailesi değil"
            className={
              'relative isolate overflow-hidden h-16 rounded-xl text-left transition-[transform,box-shadow] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ' +
              (secili ? 'ring-2 ring-brand shadow-card' : 'ring-1 ring-line hover:ring-line-strong')
            }
          >
            <GrupKapagi grupId={grupId} kapak={i} hafif />
            <span className="absolute left-2 bottom-1.5 text-xs font-semibold text-white drop-shadow">{k.ad}</span>
          </button>
        );
      })}
    </div>
  </div>
);
export default GrupKapagi;
