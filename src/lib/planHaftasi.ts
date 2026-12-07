// ============================================================================
// Aşama 590: seçilince planı aç — öğrenci ve sınıf modu aynı kural.
// Plan TARİH bazlıdır ve haftanın herhangi bir gününde başlayabilir (519). Öğrenci ya da sınıf seçilince ekran
// öğretmenin o anki başlangıç günüyle hesaplanan haftada kalıyordu; plan başka günde başlıyorsa "plan yok" görünüyordu.
// Kural: bugünü kapsayan plan (birden çoksa en geç başlayan); yoksa en yakın gelecek plan; biten plan açılmaz.
// Saf işlev (veritabanı yok), testte doğrudan denenir.
// ============================================================================
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const altiGunSonra = (ws: string) => {
  const [y, m, d] = ws.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 6));
  return t.toISOString().slice(0, 10);
};

export function enYakinPlanHaftasi(haftalar: string[], gun: string): string | null {
  let kapsayan: string | null = null;
  let gelecek: string | null = null;
  for (const ws of haftalar) {
    if (!YMD.test(ws)) continue;
    if (ws <= gun && altiGunSonra(ws) >= gun) {
      if (!kapsayan || ws > kapsayan) kapsayan = ws;
    } else if (ws > gun && (!gelecek || ws < gelecek)) gelecek = ws;
  }
  return kapsayan || gelecek;
}

// ============================================================================
// Aşama 593: öğrenci planında hafta ileri / geri — plan hangi günde başlarsa başlasın o haftanın planı açılır.
// Hedef = şu anki başlangıç ± 7 gün. Hedefe en yakın (en çok 6 gün uzak) plan başlangıcı seçilir; yalnız gidilen
// yöndekiler (ileri: şu ankinden sonra, geri: önce) — aynı plana takılıp kalınmaz. Eşitlikte gidilen yöndeki seçilir.
// Plan yoksa null (ekran düz hedef haftaya geçer).
// ============================================================================
const gunNo = (ws: string) => {
  const [y, m, d] = ws.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};
export function yondekiPlanHaftasi(haftalar: string[], simdiki: string, yon: 1 | -1): string | null {
  if (!YMD.test(simdiki)) return null;
  const hedef = gunNo(simdiki) + 7 * yon;
  let en: string | null = null;
  let enFark = Infinity;
  for (const ws of haftalar) {
    if (!YMD.test(ws)) continue;
    const g = gunNo(ws);
    if (yon > 0 ? g <= gunNo(simdiki) : g >= gunNo(simdiki)) continue;
    const fark = Math.abs(g - hedef);
    if (fark > 6) continue;
    if (fark < enFark || (fark === enFark && en !== null && (yon > 0 ? g > gunNo(en) : g < gunNo(en)))) {
      en = ws;
      enFark = fark;
    }
  }
  return en;
}
