// ============================================================================
// Aşama 455: AYNI ÖĞRENCİ NUMARASI BAŞKA OKULDA
// Numara yalnız kurum içinde tektir. Var olan hesaplar std_<no>@okul.internal.net ile girer (değişmedi); başka
// kurumda kullanılan numaraya açılan hesap std_<no>+<6 harf>@okul.internal.net alır (create-user).
// Öğrenci yine yalnız numara + şifre yazar:
//   1) Bugünkü adresler sırayla denenir (signInWithCandidates) ve AYNI ANDA sunucuya o numaranın '+' ekli öteki
//      hesapları sorulur (api/giris.js 'adaylar'). Öteki hesap yoksa giriş tam eskisi gibi biter (ek bekleme yok).
//   2) Varsa onlar da, oturum saklamayan ayrı bir istemciyle (uygulamanın oturumu değişmeden) denenir.
//   3) Şifre tek hesapta tutarsa o açılır; birden çok hesapta tutarsa "Okulunu seç" penceresi (okul adı + sınıf,
//      yalnız şifresi tutan hesapların kendi oturumuyla okunur). Seçilmeyen oturumlar sunucuda kapatılır.
// ============================================================================
import { createClient } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../lib/supabase';
import { robotJetonu } from '../lib/robotKoruma';
import { loginErrorMessage } from './hataMetinleri';
import { signInWithCandidates } from './girisYardimci';

type Giris = { user: any; session: any };

const EK_ADRES = /^std_[a-z0-9_-]{1,20}\+[a-z0-9]{6}@okul\.internal\.net$/;

async function girisApi(govde: Record<string, unknown>, token?: string): Promise<any> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const zaman = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
  try {
    const r = await fetch('/api/giris', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(govde),
      signal: ctrl?.signal,
    });
    return r.ok ? await r.json().catch(() => null) : null;
  } catch {
    return null; // sunucuya ulaşılamazsa giriş eskisi gibi sürer
  } finally {
    if (zaman) clearTimeout(zaman);
  }
}

/** Aynı numaranın '+' ekli öteki hesapları (yoksa boş) */
export async function ekAdresleriOku(kimlik: string): Promise<string[]> {
  const d = await girisApi({ action: 'adaylar', kimlik: (kimlik || '').trim() });
  const list: unknown[] = Array.isArray(d?.adresler) ? d.adresler : [];
  return Array.from(new Set(list.filter((a): a is string => typeof a === 'string' && EK_ADRES.test(a)))).slice(0, 10);
}

/** Oturumu sunucuda kapatır (seçilmeyen hesap). Yalnız o oturum (scope=local); hata girişi durdurmaz. */
function oturumuKapat(token: string | undefined): void {
  if (!token) return;
  void fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
  }).catch(() => {});
}

/** Tek seçenekten fazlası varsa seçtirir; seçilenin sırası ya da vazgeçilirse null */
async function okulSec(tutan: Giris[]): Promise<number | null> {
  const bilgiler = await Promise.all(tutan.map((t) => girisApi({ action: 'okul' }, t.session?.access_token)));
  const { appSecim } = await import('../lib/appDialog'); // yalnız bu nadir durumda iner
  return appSecim({
    title: 'Okulunu seç',
    message: 'Bu numara ve şifre birden fazla okulda kayıtlı. Hangi okula giriş yapmak istiyorsun?',
    okText: 'Giriş yap',
    secenekler: bilgiler.map((b, i) => ({
      ad: String(b?.okul || '').trim() || `Okul ${i + 1}`,
      ek: String(b?.sinif || '').trim() || undefined,
    })),
  });
}

/**
 * Öğrenci girişi: aday adresler + aynı numaranın öteki okullardaki hesapları.
 * Dönen oturum her zaman uygulamanın kendi istemcisinde (supabase) açıktır.
 */
export async function ogrenciAdaylariylaGir(candidates: string[], kimlik: string, password: string): Promise<Giris | null> {
  const ekP = kimlik.includes('@') ? Promise.resolve<string[]>([]) : ekAdresleriOku(kimlik);
  const ilk = await signInWithCandidates(candidates, password, 'student');
  const ek = (await ekP).filter((a) => !candidates.includes(a));
  if (!ek.length) return ilk; // numara başka okulda yok: eskisi gibi

  // Öteki hesaplar oturum saklamayan ayrı istemciyle denenir (uygulama oturum olayı görmez)
  const deneme = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'bilir-455-aday' },
  });
  const tutan: Giris[] = ilk ? [ilk] : [];
  for (const email of ek) {
    const captchaToken = await robotJetonu();
    const { data, error } = await deneme.auth.signInWithPassword({ email, password, options: captchaToken ? { captchaToken } : undefined });
    if (!error && data?.user && data.session) {
      tutan.push({ user: data.user, session: data.session });
      continue;
    }
    const friendly = loginErrorMessage(error, 'student'); // çok deneme, robot vb.: bulunanlarla devam
    if (friendly) {
      if (!tutan.length) throw new Error(friendly);
      break;
    }
  }
  if (!tutan.length) return null;

  let secilen = tutan[0];
  if (tutan.length > 1) {
    const i = await okulSec(tutan);
    if (i === null || !tutan[i]) {
      for (const t of tutan) if (t !== ilk) oturumuKapat(t.session?.access_token);
      if (ilk) await supabase.auth.signOut({ scope: 'local' });
      throw new Error('Giriş yapılmadı. Okulunu seçerek yeniden deneyebilirsin.');
    }
    secilen = tutan[i];
  }
  for (const t of tutan) if (t !== secilen) oturumuKapat(t.session?.access_token);
  if (secilen === ilk) return ilk;

  // Seçilen hesap uygulamanın istemcisine aktarılır (öncekinin yerine geçer)
  const { data, error } = await supabase.auth.setSession({
    access_token: secilen.session.access_token,
    refresh_token: secilen.session.refresh_token,
  });
  if (error || !data?.session) throw new Error('Giriş tamamlanamadı. Lütfen yeniden deneyin.');
  return { user: data.user || secilen.user, session: data.session };
}
