import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
// @ts-ignore — sunucu dosyası düz JavaScript
import * as o from '../api/_oyun.js';
import { MOD_AD, PEKISTIRME_MODLARI, SAVUNMA_CAN, pekistirmeMi } from '../src/lib/oyunTurleri';
import { oyunlarimOzeti, okulOzeti, type KatilimSatiri } from '../src/lib/oyunOzet';
import { kapatOnerilir, silmeYazisi } from '../src/lib/oyunSilme';

// Aşama 740 (Oyunlar paket F): B6-01, B5-01, B5-04, B4-02, B9-03 (K3), B2-01/02, B3-02, B3-03.
// Ağ ve gerçek veritabanı yok; sahte rest.
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const OYUN = '3f2b8c1e-9a47-4d65-8e10-0b7a5c6d4e21';
const S = ['11111111-2222-4333-8444-555555555551', '11111111-2222-4333-8444-555555555552', '11111111-2222-4333-8444-555555555553'];
const sorular = S.map((id, i) => ({ id, tur: 'coktan', metin: `S${i}`, siklar: ['a', 'b', 'c', 'd'], dogru: 0, kazanim_kodu: null }));
const deps = (rest: any) => ({ rest, env: () => ({ service: 'gizli' }), HttpError, inList: (a: string[]) => `(${a.join(',')})`, appUrl: () => 'https://www.biliredu.com', clean: (x: string) => String(x || '').trim() });
const key = o.linkKey('gizli');

// ----------------------------------------------------------------------------- B2-01 / B2-02: tür adları tek yerden
test('tür adları ve savunma canı: istemcinin tek kaynağı sunucuyla aynı', () => {
  for (const m of Object.keys(MOD_AD) as Array<keyof typeof MOD_AD>) assert.equal(o.MOD_ADI[m], MOD_AD[m], m);
  assert.equal(SAVUNMA_CAN, o.SAVUNMA_CAN);
  assert.deepEqual([...PEKISTIRME_MODLARI].sort(), ['cark', 'hafiza']);
  assert.equal(pekistirmeMi('hafiza'), true);
  assert.equal(pekistirmeMi('quiz'), false);
});

test('tür adı istemcide yalnız lib/oyunTurleri içinde yazılı (başka dosyada ikinci liste yok)', () => {
  const dosyalar: string[] = [];
  const gez = (d: string) => {
    for (const a of readdirSync(d)) {
      const y = join(d, a);
      if (statSync(y).isDirectory()) gez(y);
      else if (/\.(ts|tsx)$/.test(a)) dosyalar.push(y);
    }
  };
  gez('src');
  const bulunan = dosyalar.filter((f) => /['"]Kelime çarkı['"]/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(bulunan.map((f) => f.replace(/\\/g, '/')), ['src/lib/oyunTurleri.ts']);
  assert.ok(!/3 canla/.test(readFileSync('src/components/Public/OyunOynaPage.tsx', 'utf8')));
});

// ----------------------------------------------------------------------------- B3-03: gecikme payı
test('soru yarışı: ağ gecikmesi payı (1 sn) hız bonusundan düşülür; kayda geçen süre payı düşülmüş süre', () => {
  const t0 = 1_000_000;
  const d = { mod: 'quiz', sira: [S[0]], sik: { [S[0]]: [0, 1, 2, 3] }, i: 0, servis: t0 };
  // 1 sn içinde gelen doğru cevap tam bonus alır (eskiden 147)
  const a = o.quizCevapla(d, sorular, 1, 0, 20, t0 + 1000);
  assert.equal(a.sonuc.kazanilan, 150);
  assert.equal(a.kayit.sureMs, 0);
  // 11. saniyede: net 10 sn → 100 + 25 (eskiden 122)
  const b = o.quizCevapla(d, sorular, 1, 0, 20, t0 + 11_000);
  assert.equal(b.sonuc.kazanilan, 125);
  assert.equal(b.kayit.sureMs, 10_000);
  // 738 anahtar düzeltmesinin SQL kuralı sure_ms'den aynı puanı verir: 100 + floor(50 * (1 - sure_ms / sure))
  assert.equal(100 + Math.floor(50 * Math.max(0, 1 - Math.min(b.kayit.sureMs, 20_000) / 20_000)), b.sonuc.kazanilan);
  // süre + tolerans geçtiyse geçersiz; pay geçersiz cevaba uygulanmaz
  const c = o.quizCevapla(d, sorular, 1, 0, 20, t0 + 30_000);
  assert.equal(c.sonuc.dogru, false);
  assert.equal(c.kayit.sureMs, 30_000);
});

// ----------------------------------------------------------------------------- B3-02: hız sınırı bağlantı başına
function oyunSunucusu(mod = 'quiz', kapsam = 'kisisel', ogrenciSayisi = 60) {
  const ogrenciler = Array.from({ length: ogrenciSayisi }, (_, i) => ({ id: `s${i}`, name: `Öğrenci ${i}`, class_id: 'c1', status: 'active' }));
  let veritabani = 0;
  const rest = async (path: string) => {
    veritabani += 1;
    const tablo = path.split('?')[0];
    const u = new URL('http://x/' + path);
    if (tablo === 'oyun_oyunlari') return [{ id: OYUN, kurum_id: 'k1', ad: 'Oyun', mod, kapsam, class_id: 'c1', class_ad: '8/A', soru_sn: 20, sorular, ayar: null, bitis: new Date(Date.now() + 86400000).toISOString(), kapali_at: null }];
    if (tablo === 'kurumlar') return [{ modules: { oyun: true } }];
    if (tablo === 'students') {
      const id = (u.searchParams.get('id') || '').replace(/^eq\./, '');
      if (id) return ogrenciler.filter((s) => s.id === id);
      const lim = Number(u.searchParams.get('limit') || 1e9);
      const off = Number(u.searchParams.get('offset') || 0);
      return ogrenciler.slice(off, off + lim);
    }
    return [];
  };
  return { api: o.oyunApi(deps(rest)), veritabani: () => veritabani };
}

test('hız sınırı: okulun tek IP adresinden 60 öğrenci × 120 istek (eski 6.000 sınırının üstü) durdurulmaz', async () => {
  const { api } = oyunSunucusu();
  let red = 0;
  for (let n = 0; n < 120; n++) {
    for (let i = 0; i < 60; i++) {
      await api.play({ op: 'bilgi', token: o.makeToken(key, OYUN, `s${i}`) }, '81.0.0.1').catch((e: any) => {
        if (e.status === 429) red += 1;
        else throw e;
      });
    }
  }
  assert.equal(red, 0);
});

test('hız sınırı: tek öğrenci döngüsü ve sınıf bağlantısı ayrı ayrı frenlenir; geçersiz bağlantı veritabanına gitmez', async () => {
  const { api, veritabani } = oyunSunucusu('quiz', 'sinif');
  const sinifBag = o.makeToken(key, OYUN, null);
  // sınıf bağlantısı: bağlantı sınırı (testte küçültülür) bütün sınıfa ortak
  const eski = o.OYUN_HIZ.baglanti;
  o.OYUN_HIZ.baglanti = 30;
  try {
    let red: any = null;
    for (let i = 0; i < 40 && !red; i++) await api.play({ op: 'bilgi', token: sinifBag }, `10.0.0.${i}`).catch((e: any) => (red = e));
    assert.equal(red?.status, 429, 'adres değişse de bağlantı sınırı işler');
  } finally {
    o.OYUN_HIZ.baglanti = eski;
  }
  // geçersiz imza: adres başına sınır, veritabanına hiç gidilmez
  const once = veritabani();
  let red: any = null;
  for (let i = 0; i < o.OYUN_HIZ.gecersiz + 5 && !red; i++) {
    await api.play({ op: 'bilgi', token: 'AAAAAAAAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA' }, '66.6.6.6').catch((e: any) => e.status === 429 && (red = e));
  }
  assert.equal(red?.status, 429);
  assert.equal(veritabani(), once, 'geçersiz bağlantı için veritabanı okunmadı');
});

// ----------------------------------------------------------------------------- B2-02: can sayısı sunucudan
test('savunma bilgisi can sayısını kuraldan verir; diğer türlerde can alanı yok', async () => {
  const sav = await oyunSunucusu('savunma').api.play({ op: 'bilgi', token: o.makeToken(key, OYUN, 's1') }, '1.1.1.1');
  assert.equal(sav.oyun.can, o.SAVUNMA_CAN);
  const qz = await oyunSunucusu('quiz').api.play({ op: 'bilgi', token: o.makeToken(key, OYUN, 's1') }, '1.1.1.1');
  assert.equal('can' in qz.oyun, false);
});

// ----------------------------------------------------------------------------- B5-04: sınıf öğrencileri sayfalı
test('sınıf bağlantısının ad listesi 400 öğrenciyle kesilmez (1.000\'lik sayfalar)', async () => {
  const { api } = oyunSunucusu('quiz', 'sinif', 1250);
  const r = await api.play({ op: 'bilgi', token: o.makeToken(key, OYUN, null) }, '1.1.1.1');
  assert.equal(r.ogrenciler.length, 1250);
});

function ogretmenSunucusu(ogrenciSayisi: number) {
  const ogr = Array.from({ length: ogrenciSayisi }, (_, i) => ({ id: `s${i}`, name: `Ö ${i}`, status: 'active', class_id: 'c1' }));
  const sayfalar: string[] = [];
  const rest = async (path: string, opt: { method?: string; body?: any } = {}) => {
    const tablo = path.split('?')[0];
    const m = opt.method || 'GET';
    const u = new URL('http://x/' + path);
    if (tablo === 'rpc/oyun_yetkili') return true;
    if (tablo === 'oyun_sorulari') return sorular;
    if (tablo === 'classes') return [{ id: 'c1', name: '8/A' }];
    if (tablo === 'students') {
      sayfalar.push(`${u.searchParams.get('offset')}`);
      const lim = Number(u.searchParams.get('limit') || 1e9);
      const off = Number(u.searchParams.get('offset') || 0);
      return ogr.slice(off, off + lim);
    }
    if (tablo === 'oyun_oyunlari' && m === 'POST') return [{ id: OYUN, ...opt.body }];
    if (tablo === 'oyun_oyunlari') return [];
    return [];
  };
  const api = o.oyunApi(deps(rest));
  const caller = { token: 'ogretmen-oturumu', kurumId: 'k1', authId: 'u1', name: 'Öğretmen' };
  return { olustur: () => api.ogretmen(caller, { op: 'olustur', mod: 'quiz', kapsam: 'sinif', ad: 'Oyun', sureSn: 20, gun: 7, soruIds: S, classId: 'c1', bildir: false }), sayfalar };
}

test('oyun hazırlama: büyük sınıf sayfalı okunur; sınıra ulaşılırsa öğretmene uyarı döner (sessiz değil)', async () => {
  const kucuk = ogretmenSunucusu(30);
  const a = await kucuk.olustur();
  assert.equal(a.uyari, undefined);
  const buyuk = ogretmenSunucusu(o.SINIF_OGRENCI_SINIR + 10);
  const b = await buyuk.olustur();
  assert.match(b.uyari, /öğrenci kaydı var/);
  assert.equal(buyuk.sayfalar.length, o.SINIF_OGRENCI_SINIR / o.SINIF_OGRENCI_SAYFA);
});

// ----------------------------------------------------------------------------- K3 / B9-03: pekiştirme orana katılmaz
test('ortalama başarı: hafıza ve çark (pekiştirme) katılmaz; katılım yine sayılır', () => {
  const oy = (id: string, mod: string) => ({ id, mod, classId: 'c1', classAd: '8/A', olusturan: 'u1', olusturanAd: 'Öğretmen', bitis: '2099-01-01T00:00:00Z', kapaliAt: null });
  const oyunlar = [oy('q', 'quiz'), oy('h', 'hafiza'), oy('c', 'cark')];
  const sat = (oyunId: string, studentId: string, dogru: number, toplam: number): KatilimSatiri => ({ oyunId, studentId, bitti: true, dogru, toplam, baslangic: '2026-12-15T09:00:00Z' });
  const satirlar = [sat('q', 's1', 6, 10), sat('q', 's2', 4, 10), sat('h', 's1', 8, 8), sat('c', 's2', 1, 6)];
  const ben = oyunlarimOzeti(oyunlar, satirlar, () => 2, new Date('2026-12-16T10:00:00Z'));
  assert.equal(ben.basari, 50, 'yalnız soru yarışı: 10/20');
  assert.equal(ben.bitenDeneme, 4);
  assert.equal(ben.basariDeneme, 2);
  assert.equal(ben.pekistirmeVar, true);
  const okul = okulOzeti(oyunlar, satirlar, () => 2);
  assert.equal(okul.basari, 50);
  assert.equal(okul.siniflar[0].basari, 50);
  assert.equal(okul.siniflar[0].katilim, 67, 'katılım pekiştirme oyunlarını da sayar: 4 / 6');
  // tür bilinmiyorsa (eski çağıran) eskisi gibi katılır
  const eski = oyunlarimOzeti(oyunlar.map(({ mod: _m, ...x }) => x), satirlar, () => 2);
  assert.equal(eski.basari, Math.round((19 / 34) * 100));
});

// ----------------------------------------------------------------------------- B5-01: silme onayı
test('silme onayı: kaç öğrencinin sonucu gideceği ve turnuva yazılır; sonucu olan açık oyunda Kapat önerilir', () => {
  const e = { ogrenci: 24, bitiren: 20, turnuva: 1 };
  const y = silmeYazisi('Kesirler', e);
  assert.match(y, /24 öğrencinin sonucu \(20 bitirdi, 4 yarım\) kalıcı olarak silinir/);
  assert.match(y, /1 turnuvadan çıkar/);
  assert.match(silmeYazisi('X', { ogrenci: 0, bitiren: 0, turnuva: 0 }), /Henüz oynayan yok/);
  assert.match(silmeYazisi('X', null), /bütün sonuçları silinir/);
  assert.equal(kapatOnerilir(e, true), true);
  assert.equal(kapatOnerilir(e, false), false, 'zaten kapalı');
  assert.equal(kapatOnerilir({ ogrenci: 0, bitiren: 0, turnuva: 0 }, true), false);
  assert.equal(kapatOnerilir(null, true), false);
});
