import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import * as o from '../api/_oyun.js';
import { sayiEki, sonucYazisi, sorulanSayi, katilimHaritasi } from '../src/lib/oyunOzet';

// Aşama 735 (Oyunlar paket A): hamle tek işlemde + tek doğru oranı. Ağ ve gerçek veritabanı yok; sahte rest.
// Gerçek Postgres + PostgREST sınaması KURULUM-735.txt'te (60 çift istekte çelişki 13 → 0).
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const OYUN = '3f2b8c1e-9a47-4d65-8e10-0b7a5c6d4e21';
const SORU = '11111111-2222-4333-8444-555555555555';
const key = o.linkKey('gizli');

function sunucu(rpc: 'var' | 'yok' | 'cakisma') {
  const cagri: string[] = [];
  const dn = { id: 'd1', oyun_id: OYUN, kurum_id: 'k1', student_id: 's1', durum: 'suruyor', puan: 0, dogru: 0, toplam: 1, v: 3, durum_json: { mod: 'quiz', sira: [SORU], sik: { [SORU]: [0, 1, 2, 3] }, i: 0, servis: Date.now() - 1000 } };
  const rest = async (path: string, opt: { method?: string; body?: any } = {}) => {
    const tablo = path.split('?')[0];
    const m = opt.method || 'GET';
    if (m !== 'GET') cagri.push(`${m} ${tablo}`);
    if (tablo === 'oyun_oyunlari')
      return [{ id: OYUN, kurum_id: 'k1', ad: 'Oyun', mod: 'quiz', kapsam: 'kisisel', class_id: 'c1', soru_sn: 20, sorular: [{ id: SORU, metin: 'S', siklar: ['a', 'b', 'c', 'd'], dogru: 0, kazanim_kodu: 'K1' }], bitis: new Date(Date.now() + 86400000).toISOString(), kapali_at: null }];
    if (tablo === 'kurumlar') return [{ modules: { oyun: true } }];
    if (tablo === 'kurum_durumlari') return [];
    if (tablo === 'students') return [{ id: 's1', name: 'Ali Yılmaz', class_id: 'c1', status: 'active' }];
    if (tablo === 'oyun_denemeleri' && m === 'GET') return [dn];
    if (tablo === 'oyun_denemeleri' && m === 'PATCH') return [{ ...dn, ...opt.body }];
    if (tablo === 'rpc/oyun_hamle_yaz') {
      if (rpc === 'yok') throw Object.assign(new Error('yok'), { status: 404, code: 'PGRST202' });
      if (rpc === 'cakisma') return null;
      assert.equal(opt.body.p_v, 3);
      assert.equal(opt.body.p_cevaplar.length, 1);
      return { ...dn, durum_json: opt.body.p_durum, puan: opt.body.p_puan, dogru: opt.body.p_cevaplar.filter((c: any) => c.dogru).length, sorulan: 1, v: 4, durum: opt.body.p_bitti ? 'bitti' : 'suruyor' };
    }
    return [];
  };
  const api = o.oyunApi({ rest, env: () => ({ service: 'gizli' }), HttpError, inList: (a: string[]) => `(${a.join(',')})`, appUrl: () => 'https://www.biliredu.com', clean: (s: string) => String(s || '').trim() });
  return { api, cagri };
}
const cevap = (api: any) => api.play({ token: o.makeToken(key, OYUN, 's1'), op: 'cevap', no: 1, secim: 0 }, '1.2.3.4');

test('hamle tek çağrıda yazılır: cevap + puan + sürüm (oyun_hamle_yaz)', async () => {
  const { api, cagri } = sunucu('var');
  const r = await cevap(api);
  assert.equal(r.sonuc.dogru, true);
  assert.deepEqual(cagri, ['POST rpc/oyun_hamle_yaz']);
  assert.equal(r.ozet.sorulan, 1);
});

test('aynı hamle başka istekle yazıldıysa (sürüm tutmadı) 409, cevap da puan da yazılmaz', async () => {
  const { api, cagri } = sunucu('cakisma');
  await assert.rejects(cevap(api), (e: any) => e.status === 409);
  assert.deepEqual(cagri, ['POST rpc/oyun_hamle_yaz']);
});

test('735 SQL yoksa eski yol: ÖNCE deneme kilidi, SONRA cevap satırı', async () => {
  const { api, cagri } = sunucu('yok');
  await cevap(api);
  assert.deepEqual(cagri, ['POST rpc/oyun_hamle_yaz', 'PATCH oyun_denemeleri', 'POST oyun_cevaplari']);
});

test('tek doğru oranı: payda sorulan soru; sorulan yoksa toplam', () => {
  assert.equal(sorulanSayi({ toplam: 6, sorulan: 3 }), 3);
  assert.equal(sorulanSayi({ toplam: 6, sorulan: null }), 6);
  assert.equal(sorulanSayi({ toplam: 6, sorulan: 0 }), 6);
  assert.equal(sorulanSayi({ toplam: 6, sorulan: 6 }), 6);
  assert.equal(sonucYazisi({ toplam: 6, dogru: 0, sorulan: 3 }, 'sorudan'), "6 sorudan 3'ü soruldu, 0 doğru");
  assert.equal(sonucYazisi({ toplam: 6, dogru: 4, sorulan: 6 }, 'sorudan'), '6 sorudan 4 doğru');
  assert.equal(sonucYazisi({ toplam: 5, dogru: 2 }, 'kelimeden'), '5 kelimeden 2 doğru');
  const h = katilimHaritasi([
    { oyunId: 'o', studentId: 'a', bitti: true, dogru: 0, toplam: 6, sorulan: 3, baslangic: '' },
    { oyunId: 'o', studentId: 'b', bitti: true, dogru: 6, toplam: 6, sorulan: 6, baslangic: '' },
  ]);
  assert.deepEqual(h.get('o'), { bitti: 2, suruyor: 0, dogru: 6, toplam: 9 });
});

test('sayı ekleri okunuşa göre', () => {
  const b: Record<number, string> = { 1: "1'i", 2: "2'si", 3: "3'ü", 4: "4'ü", 5: "5'i", 6: "6'sı", 7: "7'si", 8: "8'i", 9: "9'u", 10: "10'u", 20: "20'si", 30: "30'u", 40: "40'ı", 50: "50'si", 60: "60'ı", 70: "70'i", 80: "80'i", 90: "90'ı", 100: "100'ü", 13: "13'ü", 26: "26'sı" };
  for (const [n, y] of Object.entries(b)) assert.equal(sayiEki(Number(n)), y);
});

