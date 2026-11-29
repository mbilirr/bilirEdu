// Aşama 436: öğretmen çalışma karnesini her ekrandan açar (Kurum raporu, Kullanıcılar, kullanıcı menüsü).
// Pencere uygulamada bir kez bulunur (OgretmenKarnesiHost); burası yalnız istek gönderir.
export type KarneIstegi = { id: string; ad: string };
type Dinleyici = (k: KarneIstegi | null) => void;
const dinleyiciler = new Set<Dinleyici>();
export function ogretmenKarnesiAc(id: string, ad: string): void {
  dinleyiciler.forEach((d) => d({ id, ad }));
}
export function ogretmenKarnesiDinle(d: Dinleyici): () => void {
  dinleyiciler.add(d);
  return () => {
    dinleyiciler.delete(d);
  };
}
