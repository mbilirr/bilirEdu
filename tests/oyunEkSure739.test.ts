import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import * as o from '../api/_oyun.js';

// Aşama 739 (Oyunlar paket E): öğrenciye ek süre (B18-02), "süre sen yokken doldu" (B7-01), çark 29 harf (B9-04).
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

test('ek süre çarpanı yalnız ×1,5 ve ×2; liste sınıfın öğrencileriyle sınırlı', () => {
  const oy = { soru_sn: 20, ayar: { ekSure: { s1: 2, s2: 1.5, s3: 3, s4: 'x' } } };
  assert.equal(o.ogrenciSoruSn(oy, 's1'), 40);
  assert.equal(o.ogrenciSoruSn(oy, 's2'), 30);
  assert.equal(o.ogrenciSoruSn(oy, 's3'), 20);
  assert.equal(o.ogrenciSoruSn(oy, 's9'), 20);
  assert.equal(o.ogrenciSoruSn({ soru_sn: 20, ayar: null }, 's1'), 20);
  assert.deepEqual(o.ekSureTemizle({ s1: 2, s2: '1.5', yabanci: 2, s3: 5 }, ['s1', 's2', 's3']), { s1: 2, s2: 1.5 });
  assert.deepEqual(o.ekSureTemizle(null, ['s1']), {});
  assert.deepEqual(o.ekSureTemizle(['s1'], ['s1']), {});
});

test('dönüşte süresi dolmuş soru "sen yokken doldu" diye işaretlenir; ilk açılışta işaret yok', () => {
  const now = 1_000_000;
  const d = { mod: 'quiz', sira: [S[0]], sik: { [S[0]]: [0, 1, 2, 3] }, i: 0, servis: null };
  assert.equal(o.quizSoru(d, sorular, 20, now).soru.yokkenDoldu, undefined);
  assert.equal(o.quizSoru({ ...d, servis: now - 5000 }, sorular, 20, now).soru.yokkenDoldu, undefined);
  const r = o.quizSoru({ ...d, servis: now - 25_000 }, sorular, 20, now);
  assert.equal(r.soru.yokkenDoldu, true);
  assert.equal(r.soru.kalanMs, 0);
});

test('çark klavyesi: Q / W / X yalnız oyundaki bir kelimede geçiyorsa eklenir', () => {
  const k = (cevap: string) => ({ id: cevap, tur: 'kelime', metin: 'ipucu', cevap });
  const d = o.carkBaslat([k('KALEM'), k('SİLGİ')], () => 0);
  assert.deepEqual(o.carkGorunum(d, [k('KALEM'), k('SİLGİ')]).ekHarfler, []);
  const d2 = o.carkBaslat([k('KALEM'), k('TAKSİ'), k('WEB')], () => 0);
  assert.deepEqual(o.carkGorunum(d2, [k('KALEM'), k('TAKSİ'), k('WEB')]).ekHarfler, ['W']);
  // sunucu Q / W / X harfini yine kabul eder (kelimede geçebilir)
  assert.ok(o.HARFLER.includes('W'));
});

function oyunSunucusu(ayar: unknown) {
  const dn: any = { id: 'd1', oyun_id: OYUN, kurum_id: 'k1', student_id: 's1', durum: 'suruyor', puan: 0, dogru: 0, toplam: 3, v: 1, durum_json: { mod: 'quiz', sira: S, sik: Object.fromEntries(S.map((id) => [id, [0, 1, 2, 3]])), i: 0, servis: null } };
  const rest = async (path: string, opt: { method?: string; body?: any } = {}) => {
    const tablo = path.split('?')[0];
    const m = opt.method || 'GET';
    if (tablo === 'oyun_oyunlari') return [{ id: OYUN, kurum_id: 'k1', ad: 'Oyun', mod: 'quiz', kapsam: 'kisisel', class_id: 'c1', soru_sn: 20, sorular, ayar, bitis: new Date(Date.now() + 86400000).toISOString(), kapali_at: null }];
    if (tablo === 'kurumlar') return [{ modules: { oyun: true } }];
    if (tablo === 'students') return [{ id: 's1', name: 'Ali Yılmaz', class_id: 'c1', status: 'active' }];
    if (tablo === 'oyun_denemeleri' && m === 'GET') return [{ ...dn }];
    if (tablo === 'oyun_denemeleri' && m === 'PATCH') {
      Object.assign(dn, opt.body, { v: dn.v + 1 });
      return [{ ...dn }];
    }
    if (tablo === 'rpc/oyun_hamle_yaz') {
      const b = opt.body;
      Object.assign(dn, { durum_json: b.p_durum, puan: b.p_puan, dogru: dn.dogru + b.p_cevaplar.filter((c: any) => c.dogru).length, v: dn.v + 1 });
      return { ...dn };
    }
    return [];
  };
  const api = o.oyunApi({ rest, env: () => ({ service: 'gizli' }), HttpError, inList: (a: string[]) => `(${a.join(',')})`, appUrl: () => 'https://www.biliredu.com', clean: (x: string) => String(x || '').trim() });
  const key = o.linkKey('gizli');
  const token = o.makeToken(key, OYUN, 's1');
  return { api, dn, token };
}

test('ek süreli öğrenci: süre sunucuda ×2 sayılır (30. saniyedeki cevap geçerli), sayfada süre de ×2 yazar', async () => {
  for (const [ayar, beklenenSn, gecerli] of [
    [{ ekSure: { s1: 2 } }, 40, true],
    [null, 20, false],
  ] as const) {
    const { api, dn, token } = oyunSunucusu(ayar);
    const g = await api.play({ op: 'durum', token }, '1.2.3.4');
    assert.equal(g.soru.sureSn, beklenenSn);
    assert.equal(g.oyun.sureSn, beklenenSn);
    dn.durum_json = { ...dn.durum_json, servis: Date.now() - 30_000 }; // soru 30 sn önce açıldı
    const r = await api.play({ op: 'cevap', token, no: 1, secim: 0 }, '1.2.3.4');
    assert.equal(r.sonuc.dogru, gecerli);
  }
});

function ogretmenSunucusu(oncekiAyar: unknown) {
  const cagri: Array<{ yol: string; govde: any; path: string }> = [];
  const rest = async (path: string, opt: { method?: string; body?: any } = {}) => {
    const tablo = path.split('?')[0];
    const m = opt.method || 'GET';
    cagri.push({ yol: `${m} ${tablo}`, govde: opt.body, path });
    if (tablo === 'rpc/oyun_yetkili') return true;
    if (tablo === 'oyun_sorulari') return sorular;
    if (tablo === 'classes') return [{ id: 'c1', name: '8/A' }];
    if (tablo === 'students') return [{ id: 's1', status: 'active', class_id: 'c1' }, { id: 's2', status: 'active', class_id: 'c1' }, { id: 's3', status: 'passive', class_id: 'c1' }];
    if (tablo === 'oyun_oyunlari' && m === 'GET' && path.includes('ekSure')) return oncekiAyar ? [{ ayar: oncekiAyar }] : [];
    if (tablo === 'oyun_oyunlari' && m === 'GET') return [{ id: OYUN, kurum_id: 'k1', kapsam: 'kisisel', class_id: 'c1', bitis: '', mod: 'quiz', ad: 'Oyun', soru_sn: 20, sorular, ayar: { ekSure: { s1: 2 } } }];
    if (tablo === 'oyun_oyunlari' && m === 'POST') return [{ id: OYUN, ...opt.body }];
    return [];
  };
  const api = o.oyunApi({ rest, env: () => ({ service: 'gizli' }), HttpError, inList: (a: string[]) => `(${a.join(',')})`, appUrl: () => 'https://www.biliredu.com', clean: (x: string) => String(x || '').trim() });
  const caller = { token: 'ogretmen-oturumu', kurumId: 'k1', authId: 'u1', name: 'Öğretmen' };
  const olustur = (ek: Record<string, unknown> = {}) => api.ogretmen(caller, { op: 'olustur', mod: 'quiz', kapsam: 'kisisel', ad: 'Oyun', sureSn: 20, gun: 7, soruIds: S, classId: 'c1', bildir: false, ...ek });
  const yazilan = () => cagri.find((c) => c.yol === 'POST oyun_oyunlari')!.govde;
  return { api, caller, cagri, olustur, yazilan };
}

test('yeni süreli oyun: ek süre gönderilmezse sınıfın son süreli oyunundan devralınır; açıkça boş gönderilirse kalkar', async () => {
  const a = ogretmenSunucusu({ ekSure: { s1: 2, s3: 1.5, ayrilan: 2 } });
  await a.olustur();
  assert.deepEqual(a.yazilan().ayar, { ekSure: { s1: 2 } }); // pasif ve ayrılan öğrenci düşer
  const b = ogretmenSunucusu({ ekSure: { s1: 2 } });
  await b.olustur({ ekSure: {} });
  assert.deepEqual(b.yazilan().ayar, { ekSure: {} });
  const c = ogretmenSunucusu(null);
  await c.olustur({ ekSure: { s2: 1.5, s1: 4 } });
  assert.deepEqual(c.yazilan().ayar, { ekSure: { s2: 1.5 } });
  // süresiz türde ek süre yazılmaz
  const d = ogretmenSunucusu({ ekSure: { s1: 2 } });
  await d.olustur({ mod: 'hafiza', soruIds: [] }).catch(() => undefined);
  assert.ok(!d.cagri.some((x) => x.yol === 'POST oyun_oyunlari' && x.govde.ayar));
});

test('oyun sürerken ek süre değişir; yalnız sınıfın etkin öğrencileri, yalnız süreli türler', async () => {
  const a = ogretmenSunucusu(null);
  const r = await a.api.ogretmen(a.caller, { op: 'ek-sure', oyunId: OYUN, ekSure: { s2: 1.5, s3: 2, yabanci: 2 } });
  assert.deepEqual(r.ekSure, { s2: 1.5 });
  const yaz = a.cagri.find((c) => c.yol === 'PATCH oyun_oyunlari')!;
  assert.deepEqual(yaz.govde, { ayar: { ekSure: { s2: 1.5 } } });
  const oku = await a.api.ogretmen(a.caller, { op: 'ek-sure-oku', classId: 'c1' });
  assert.deepEqual(oku.ekSure, {});
});
