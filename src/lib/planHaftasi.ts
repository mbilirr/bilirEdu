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
