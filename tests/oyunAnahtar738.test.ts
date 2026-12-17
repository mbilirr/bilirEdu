import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import * as o from '../api/_oyun.js';
import { anahtarSuphesi } from '../src/lib/oyunOzet';

// Aşama 738 (Oyunlar paket D): anahtarı düzelt ve yeniden puanla. Ağ ve gerçek veritabanı yok; sahte rest.
// Yeniden puanlama kuralının kendisi (sql/738 oyun_anahtar_duzelt) yerel Postgres + PostgREST ile sınandı: KURULUM-738.txt.
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const OYUN = '3f2b8c1e-9a47-4d65-8e10-0b7a5c6d4e21';
const SORU = '11111111-2222-4333-8444-555555555555';
const SIKLAR = ['a', 'b', 'c', 'd'];
const soru = (ek: Record<string, unknown> = {}) => ({ id: SORU, metin: 'S', siklar: SIKLAR, dogru: 0, kazanim_kodu: 'K1', ...ek });

test('cevap satırına seçilen şık ASIL sırasıyla yazılır; boş / süre doldu = -1', () => {
  const now = 1_000_000;
  const d = { mod: 'quiz', sira: [SORU], sik: { [SORU]: [2, 0, 3, 1] }, i: 0, servis: now - 1000 };
  // ekranda 2. sıradaki şık (indeks 1) = asıl 0 (anahtar)
  const r = o.quizCevapla(d, [soru()], 1, 1, 20, now);
  assert.equal(r.kayit.secilen, 0);
  assert.equal(r.kayit.dogru, true);
  const y = o.quizCevapla(d, [soru()], 1, 2, 20, now);
  assert.equal(y.kayit.secilen, 3);
  assert.equal(y.kayit.dogru, false);
  const bos = o.quizCevapla(d, [soru()], 1, null, 20, now);
  assert.equal(bos.kayit.secilen, -1);
  // süre dolduktan sonra gelen cevap: geçersiz, seçilen kaydedilmez
  const gec = o.quizCevapla({ ...d, servis: now - 60_000 }, [soru()], 1, 1, 20, now);
  assert.equal(gec.kayit.secilen, -1);
  assert.equal(gec.kayit.dogru, false);
  const c = o.calismaCevapla({ ...d, mod: 'calisma', tekrar: [] }, [soru()], 1, 3);
  assert.equal(c.kayit.secilen, 1);
});

test('öğretmen "herkese doğru say" dediyse açık oyunda sonraki cevap da doğru sayılır', () => {
  const now = 1_000_000;
  const d = { mod: 'quiz', sira: [SORU], sik: { [SORU]: [0, 1, 2, 3] }, i: 0, servis: now - 10_000 };
  const r = o.quizCevapla(d, [soru({ herkese: true })], 1, 3, 20, now);
  assert.equal(r.sonuc.dogru, true);
  assert.equal(r.kayit.dogru, true);
  assert.equal(r.kayit.secilen, 3);
  assert.ok(r.kayit.puan >= o.QUIZ_TABAN);
  const s = o.savunmaCevapla({ ...d, mod: 'savunma', can: 3 }, [soru({ herkese: true })], 1, null, 20, now);
  assert.equal(s.sonuc.can, 3);
});

test('çok az doğru yapılan soru uyarısı: en az 5 cevap ve %20 altı', () => {
  assert.equal(anahtarSuphesi({ dogru: 0, toplam: 4 }), false);
  assert.equal(anahtarSuphesi({ dogru: 0, toplam: 5 }), true);
  assert.equal(anahtarSuphesi({ dogru: 1, toplam: 6 }), true);
  assert.equal(anahtarSuphesi({ dogru: 1, toplam: 5 }), false);
  assert.equal(anahtarSuphesi({ dogru: 9, toplam: 10 }), false);
});

function sunucu(s: { rpc?: 'var' | 'yok' | 'degisti'; mod?: string; banka?: Record<string, unknown> | null; bankaYaz?: 'ok' | 'hata' } = {}) {
  const cagri: Array<{ yol: string; govde: any; token: string }> = [];
  const rest = async (path: string, opt: { method?: string; body?: any; token?: string } = {}) => {
    const tablo = path.split('?')[0];
    const m = opt.method || 'GET';
    if (m !== 'GET') cagri.push({ yol: tablo, govde: opt.body, token: String(opt.token) });
    if (tablo === 'rpc/oyun_yetkili') return true;
    if (tablo === 'oyun_oyunlari') return [{ id: OYUN, kurum_id: 'k1', kapsam: 'sinif', class_id: 'c1', bitis: '', mod: s.mod || 'quiz', ad: 'Oyun', sorular: [soru()] }];
    if (tablo === 'rpc/oyun_anahtar_duzelt') {
      if (s.rpc === 'yok') throw Object.assign(new Error('yok'), { status: 404, code: 'PGRST202' });
      if (s.rpc === 'degisti') throw Object.assign(new Error('Veritabanı isteği başarısız (400): Bu sorunun anahtarı bu arada değişti.'), { status: 409, code: 'PT409' });
      return { cevap: 6, yanlistanDogruya: 4, dogrudanYanlisa: 2, bilinmeyen: 0, ogrenci: 6, dagilim: { A: 2, B: 4, C: 0, D: 0, bos: 0, eski: 0 }, uygulandi: opt.body.p_uygula };
    }
    if (tablo === 'oyun_sorulari') return s.banka ? [s.banka] : [];
    if (tablo === 'rpc/oyun_soru_kaydet') {
      if (s.bankaYaz === 'hata') throw Object.assign(new Error('yetki yok'), { status: 400 });
      return SORU;
    }
    return [];
  };
  const api = o.oyunApi({ rest, env: () => ({ service: 'gizli' }), HttpError, inList: (a: string[]) => `(${a.join(',')})`, appUrl: () => 'https://www.biliredu.com', clean: (x: string) => String(x || '').trim() });
  const caller = { token: 'ogretmen-oturumu', kurumId: 'k1', authId: 'u1', name: 'Öğretmen' };
  return { api, cagri, caller };
}
const istek = (ek: Record<string, unknown> = {}) => ({ op: 'anahtar', oyunId: OYUN, soruId: SORU, eski: 0, yeni: 1, herkese: false, uygula: false, ...ek });

test('önizleme hiçbir şey yazmaz; uygula tek veritabanı çağrısıdır (servis rolü)', async () => {
  const { api, cagri, caller } = sunucu();
  const on = await api.ogretmen(caller, istek());
  assert.equal(on.sonuc.uygulandi, false);
  assert.deepEqual(cagri.map((c) => c.yol), ['rpc/oyun_yetkili', 'rpc/oyun_anahtar_duzelt']);
  assert.equal(cagri[1].govde.p_uygula, false);
  assert.equal(cagri[1].token, 'service');
  const { api: a2, cagri: c2, caller: k2 } = sunucu();
  const r = await a2.ogretmen(k2, istek({ uygula: true }));
  assert.equal(r.sonuc.uygulandi, true);
  assert.deepEqual(c2.map((c) => c.yol), ['rpc/oyun_yetkili', 'rpc/oyun_anahtar_duzelt']);
  assert.deepEqual(c2[1].govde, { p_oyun: OYUN, p_soru: SORU, p_eski: 0, p_yeni: 1, p_herkese: false, p_uygula: true });
});

test('kelime oyunlarında, geçersiz şıkta, SQL yokken ve anahtar bu arada değiştiyse anlaşılır hata', async () => {
  await assert.rejects(sunucu({ mod: 'cark' }).api.ogretmen(sunucu().caller, istek()), (e: any) => e.status === 400 && /Soru yarışı ve Savunma/.test(e.message));
  await assert.rejects(sunucu().api.ogretmen(sunucu().caller, istek({ yeni: 4 })), (e: any) => e.status === 400 && /Doğru şıkkı/.test(e.message));
  await assert.rejects(sunucu({ rpc: 'yok' }).api.ogretmen(sunucu().caller, istek()), (e: any) => /738 numaralı SQL/.test(e.message));
  await assert.rejects(sunucu({ rpc: 'degisti' }).api.ogretmen(sunucu().caller, istek({ uygula: true })), (e: any) => e.status === 409);
});

test('soru bankasındaki aslı: yalnız oyundaki kopyayla aynıysa, öğretmenin KENDİ yetkisiyle düzeltilir', async () => {
  const asil = { id: SORU, tur: 'coktan', sinif: 8, ders: 'Fen', konu: '', kazanim_kodu: 'K1', zorluk: 'orta', metin: 'S', siklar: SIKLAR, dogru: 0, cevap: '', aciklama: '', gorsel_id: null };
  const a = sunucu({ banka: asil });
  const r = await a.api.ogretmen(a.caller, istek({ uygula: true, banka: true }));
  assert.equal(r.banka, 'duzeltildi');
  const yaz = a.cagri.find((c) => c.yol === 'rpc/oyun_soru_kaydet')!;
  assert.equal(yaz.token, 'ogretmen-oturumu');
  assert.equal(yaz.govde.p.dogru, 1);
  assert.equal(yaz.govde.p.id, SORU);
  // bankadaki soru sonradan değiştirilmişse dokunulmaz
  const b = sunucu({ banka: { ...asil, siklar: ['a', 'b', 'c', 'e'] } });
  assert.equal((await b.api.ogretmen(b.caller, istek({ uygula: true, banka: true }))).banka, 'farkli');
  assert.ok(!b.cagri.some((c) => c.yol === 'rpc/oyun_soru_kaydet'));
  // başkasının sorusu (yetki yok) → oyun yine düzeltilmiştir
  const c = sunucu({ banka: asil, bankaYaz: 'hata' });
  assert.equal((await c.api.ogretmen(c.caller, istek({ uygula: true, banka: true }))).banka, 'yetki');
  // önizlemede bankaya hiç bakılmaz
  const d = sunucu({ banka: asil });
  assert.equal((await d.api.ogretmen(d.caller, istek({ banka: true }))).banka, null);
});
