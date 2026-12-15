import { supabase } from './supabase';
import { callMail, type MailAction, type MailResult } from './mailApi';
import { notifyPushSonuc, type PushEvent } from './push';

// =====================================================================================================================
// Aşama 717 (B14-02, B5-05): BİLDİRİM KUTUSU. "Yeni ödev" telefon bildirimi, öğrencilere e-posta ve "son teslim değişti"
// bildirimi öğretmenin tarayıcısından, kayıttan sonra gider. Eskiden istek yolda kaybolursa (zayıf Wi-Fi, sekme
// kapandı, sunucu geçici hata verdi) bildirim hiç gitmiyordu. Artık istek önce cihaza yazılır; sunucu yanıt verince
// silinir. Ulaşılamadıysa bağlantı gelince, uygulamaya dönünce ya da sonraki açılışta yeniden gönderilir.
// Tekrar gönderim güvenlidir: sunucu bu olayları ödev başına bir kez gönderir (mail ONCE_EVENTS, push dedupe anahtarı).
// Kayıt yalnız onu bırakan hesabın oturumunda gönderilir; 12 saatten eski ya da 8 kez denenmiş kayıt bırakılır.
// =====================================================================================================================
const ANAHTAR = 'biliredu.bildirimKutusu.v1';
const OMUR_MS = 12 * 3600000;
const EN_COK_DENEME = 8;

type Oge = {
  k: string;
  tur: 'mail' | 'push';
  olay: string;
  veri: Record<string, string>;
  hesap: string;
  at: number;
  deneme: number;
};

const oku = (): Oge[] => {
  try {
    const v = JSON.parse(localStorage.getItem(ANAHTAR) || '[]');
    return Array.isArray(v) ? v.filter((o) => o && typeof o.k === 'string') : [];
  } catch {
    return [];
  }
};
const yaz = (l: Oge[]) => {
  try {
    if (l.length) localStorage.setItem(ANAHTAR, JSON.stringify(l.slice(-50)));
    else localStorage.removeItem(ANAHTAR);
  } catch {
    /* gizli sekme / dolu depo: kutu yalnız bellekte kalmaz, istek yine bir kez gider */
  }
};
const guncelle = (k: string, f: (o: Oge) => Oge | null) =>
  yaz(
    oku().flatMap((o) => {
      if (o.k !== k) return [o];
      const y = f(o);
      return y ? [y] : [];
    })
  );

async function hesapKimligi(): Promise<string> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.id || '';
  } catch {
    return '';
  }
}

const gidenler = new Set<string>();

async function gonder(o: Oge): Promise<MailResult | { ok: boolean; gecici: boolean } | null> {
  if (gidenler.has(o.k)) return null;
  gidenler.add(o.k);
  try {
    const r =
      o.tur === 'mail' ? await callMail(o.olay as MailAction, o.veri) : await notifyPushSonuc(o.olay as PushEvent, o.veri);
    if (r && r.gecici) guncelle(o.k, (x) => (x.deneme + 1 >= EN_COK_DENEME ? null : { ...x, deneme: x.deneme + 1 }));
    else guncelle(o.k, () => null);
    return r;
  } finally {
    gidenler.delete(o.k);
  }
}

/** Bildirimi kutuya yazar ve hemen gönderir. E-postada sunucunun yanıtı döner (ekrandaki sonuç yazısı için). */
export async function bildirimGonder(tur: 'mail', olay: MailAction, veri: Record<string, string>): Promise<MailResult>;
export async function bildirimGonder(tur: 'push', olay: PushEvent, veri: Record<string, string>): Promise<void>;
export async function bildirimGonder(tur: 'mail' | 'push', olay: string, veri: Record<string, string>): Promise<any> {
  const o: Oge = { k: `${tur}:${olay}:${JSON.stringify(veri)}`, tur, olay, veri, hesap: await hesapKimligi(), at: Date.now(), deneme: 0 };
  yaz([...oku().filter((x) => x.k !== o.k), o]);
  const r = await gonder(o);
  return tur === 'mail' ? (r as MailResult) || { ok: true } : undefined;
}

/** Bekleyen bildirimleri sırayla yeniden gönderir (bağlantı gelince, uygulamaya dönünce, açılışta). */
export async function bildirimKutusunuBosalt(): Promise<void> {
  const simdi = Date.now();
  const hepsi = oku();
  const gecerli = hepsi.filter((o) => simdi - o.at < OMUR_MS && o.deneme < EN_COK_DENEME);
  if (gecerli.length !== hepsi.length) yaz(gecerli);
  if (!gecerli.length) return;
  const hesap = await hesapKimligi();
  if (!hesap) return;
  for (const o of gecerli) {
    if (o.hesap !== hesap) continue;
    await gonder(o).catch(() => undefined);
  }
}

/** Test ve tanı için: kutudaki bekleyen kayıt sayısı */
export const bekleyenBildirimSayisi = (): number => oku().length;

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void bildirimKutusunuBosalt());
}
