// ============================================================================================================
// Aşama 743 (B20-01): OYUN SUNUCUSU + VERİTABANI BİRLİKTE — eşzamanlı istek, sınıf bağlantısı, savunma, sıfırlama,
// anahtar düzeltme, pekiştirme. Gerçek api/_oyun.js, gerçek PostgREST, gerçek Postgres (YEREL; tests/veritabani/OKU.md).
// `npm test` bu dosyayı çalıştırmaz; `npm run test:veritabani` çalıştırır. PostgREST'e ulaşılamazsa bütün sınamalar
// "atlandı" der (hata vermez). Canlı adres reddedilir: yalnız 127.0.0.1 / localhost.
// Henüz şemaya girmemiş paket SQL'i (735, 737, 738, 742, 745) kurulu değilse o sınama atlanır ve nedeni yazılır.
// ============================================================================================================
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
// @ts-ignore — sunucu dosyası düz JavaScript
import * as o from '../../api/_oyun.js';

const REST = process.env.OYUN_VT_REST || 'http://127.0.0.1:3998';
const SIR = process.env.OYUN_VT_SIR || 'yerel-sinama-sirri-en-az-otuz-iki-karakter-uzun';
if (!['127.0.0.1', 'localhost'].includes(new URL(REST).hostname)) throw new Error('Yalnız yerel PostgREST kullanılır (canlı veritabanına bağlanılmaz).');

const b64 = (x: string) => Buffer.from(x).toString('base64url');
const jwt = (p: object) => {
  const h = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const b = b64(JSON.stringify(p));
  return `${h}.${b}.${crypto.createHmac('sha256', SIR).update(`${h}.${b}`).digest('base64url')}`;
};
const SERVIS = jwt({ role: 'service_role' });
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string, ek: object = {}) {
    super(message);
    this.status = status;
    Object.assign(this, ek);
  }
}
async function rest(path: string, { method = 'GET', body, prefer, token }: { method?: string; body?: unknown; prefer?: string; token?: string } = {}): Promise<any> {
  const tok = !token || token === 'service' ? SERVIS : token;
  const r = await fetch(`${REST}/${path}`, { method, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  let d: any = null;
  try {
    d = t ? JSON.parse(t) : null;
  } catch {
    d = t;
  }
  if (!r.ok) {
    const e: any = new Error(`DB (${r.status}): ${(d && d.message) || t}`);
    e.status = r.status;
    e.code = d && d.code;
    throw e;
  }
  return d;
}
const api = o.oyunApi({ rest, env: () => ({ service: 'x', secretKey: 'yerel-sinama' }), HttpError, inList: (a: string[]) => `(${a.map((x) => `"${x}"`).join(',')})`, appUrl: () => 'http://yerel', clean: (s: string) => String(s || '').trim() });
const key = o.linkKey('yerel-sinama');

let ulasilir = false;
/** PostgREST'in OpenAPI belgesi (servis rolüyle) kurulu işlevleri listeler */
let yollar: string[] = [];
const islevVar = (ad: string) => yollar.includes(`/rpc/${ad}`);
let SQL: Record<string, boolean> = {};
before(async () => {
  try {
    ulasilir = (await fetch(`${REST}/`)).ok;
  } catch {
    ulasilir = false;
  }
  if (!ulasilir) return;
  yollar = Object.keys((await (await fetch(`${REST}/`, { headers: { Authorization: `Bearer ${SERVIS}` } })).json()).paths || {});
  SQL = { s735: islevVar('oyun_hamle_yaz'), s738: islevVar('oyun_anahtar_duzelt'), s742: islevVar('oyun_pekistirme_modu'), s745: islevVar('oyun_farkli_dogru') };
});
const atla = (t: any, neden: string | null) => {
  if (!ulasilir) return t.skip(`PostgREST'e ulaşılamadı (${REST}); tests/veritabani/OKU.md`), true;
  if (neden) return t.skip(neden), true;
  return false;
};

/** her sınama kendi kurumunu, sınıfını ve öğrencilerini açar (birbirini etkilemez) */
async function okul(n: number) {
  const [k] = await rest('kurumlar', { method: 'POST', prefer: 'return=representation', body: { ad: 'Sınama', modules: { oyun: true } } });
  const sinif = 'c-' + crypto.randomUUID().slice(0, 8);
  await rest('classes', { method: 'POST', body: { id: sinif, name: '8/A' } });
  const ogr = Array.from({ length: n }, (_, i) => ({ id: `${sinif}-s${i}`, name: `Öğrenci ${i}`, class_id: sinif, class_name: '8/A', kurum_id: k.id }));
  for (let i = 0; i < ogr.length; i += 1000) await rest('students', { method: 'POST', body: ogr.slice(i, i + 1000) });
  const uid = crypto.randomUUID();
  const caller = { token: jwt({ role: 'authenticated', sub: uid, kurum: k.id }), kurumId: k.id, authId: uid, name: 'Öğretmen' };
  const soru = async (tur: 'coktan' | 'kelime', adet: number, konu = 'Basınç') =>
    (
      await rest('oyun_sorulari', {
        method: 'POST',
        prefer: 'return=representation',
        body: Array.from({ length: adet }, (_, i) => ({
          kurum_id: k.id,
          olusturan: uid,
          tur,
          ders: 'Fen',
          konu,
          metin: `Soru ${i}`,
          siklar: tur === 'coktan' ? ['a', 'b', 'c', 'd'] : [],
          dogru: tur === 'coktan' ? 0 : null,
          cevap: tur === 'kelime' ? ['KUVVET', 'BASINC', 'ENERJI', 'HIZ', 'IVME', 'KUTLE'][i % 6] + (i >= 6 ? i : '') : '',
          zorluk: 'orta',
          aciklama: '',
          kaynak: 'elle',
        })),
      })
    ).map((r: any) => r.id as string);
  const olustur = async (mod: string, ids: string[], kapsam = 'kisisel') => (await api.ogretmen(caller, { op: 'olustur', mod, kapsam, ad: `Oyun ${mod}`, sureSn: 20, gun: 7, soruIds: ids, classId: sinif, bildir: false })).oyun.id as string;
  const play = (oyunId: string, sid: string, body: object) => api.play({ token: o.makeToken(key, oyunId, sid), ...body }, `10.0.0.${sid.length}`);
  const deneme = async (oyunId: string, sid: string) => (await rest(`oyun_denemeleri?oyun_id=eq.${oyunId}&student_id=eq.${encodeURIComponent(sid)}`))[0];
  /** deneme ile cevap satırları aynı şeyi söylüyor mu (doğru sayısı; soru yarışında puan) */
  const tutarsiz = async (oyunId: string) => {
    const dn = await rest(`oyun_denemeleri?oyun_id=eq.${oyunId}`);
    const cv = await rest(`oyun_cevaplari?oyun_id=eq.${oyunId}&limit=100000`);
    return dn.filter((d: any) => {
      const c = cv.filter((x: any) => x.deneme_id === d.id);
      return d.dogru !== c.filter((x: any) => x.dogru).length || (d.durum_json?.mod === 'quiz' && d.puan !== c.reduce((t: number, x: any) => t + x.puan, 0));
    }).length;
  };
  return { k, sinif, ogr, caller, soru, olustur, play, deneme, tutarsiz };
}

test('735: aynı soruya iki eşzamanlı cevap (çift dokunma) — deneme ile cevap satırları hiç çelişmez', async (t) => {
  if (atla(t, SQL.s735 ? null : '735 SQL kurulu değil (oyun_hamle_yaz yok)')) return;
  const o_ = await okul(20);
  const ids = await o_.soru('coktan', 3);
  const oyun = await o_.olustur('quiz', ids);
  await Promise.all(
    o_.ogr.map(async (s) => {
      await o_.play(oyun, s.id, { op: 'basla' });
      for (let no = 1; no <= 3; no++) {
        await o_.play(oyun, s.id, { op: 'durum' });
        // iki dokunma: biri doğru, biri yanlış şık; ikisi aynı anda
        const d = await o_.deneme(oyun, s.id);
        const dj = d.durum_json;
        const dogruSik = dj.sik[dj.sira[dj.i]].indexOf(0);
        await Promise.allSettled([o_.play(oyun, s.id, { op: 'cevap', no, secim: dogruSik }), o_.play(oyun, s.id, { op: 'cevap', no, secim: (dogruSik + 1) % 4 })]);
      }
    })
  );
  assert.equal(await o_.tutarsiz(oyun), 0);
  const cv = await rest(`oyun_cevaplari?oyun_id=eq.${oyun}&select=deneme_id,soru_id`);
  assert.equal(new Set(cv.map((c: any) => c.deneme_id + c.soru_id)).size, cv.length, 'bir soruya tek cevap satırı');
});

test('savunma: 3 yanlışta oyun biter, sorulan 3; sıfırlamada öğrencinin toplam doğrusu geri düşer (735)', async (t) => {
  if (atla(t, SQL.s735 ? null : '735 SQL kurulu değil')) return;
  const o_ = await okul(2);
  const ids = await o_.soru('coktan', 6);
  const oyun = await o_.olustur('savunma', ids);
  const s = o_.ogr[0].id;
  await o_.play(oyun, s, { op: 'basla' });
  let bitti = false;
  for (let no = 1; no <= 6 && !bitti; no++) {
    await o_.play(oyun, s, { op: 'durum' });
    const dj = (await o_.deneme(oyun, s)).durum_json;
    const yanlis = (dj.sik[dj.sira[dj.i]].indexOf(0) + 1) % 4;
    bitti = !!(await o_.play(oyun, s, { op: 'cevap', no, secim: yanlis })).bitti;
  }
  const d = await o_.deneme(oyun, s);
  assert.equal(d.durum, 'bitti');
  assert.equal(d.sorulan, 3);
  assert.equal(d.toplam, 6);
  // doğrulu bir quiz + sıfırla
  const q = await o_.olustur('quiz', await o_.soru('coktan', 3));
  await o_.play(q, s, { op: 'basla' });
  for (let no = 1; no <= 3; no++) {
    await o_.play(q, s, { op: 'durum' });
    const dj = (await o_.deneme(q, s)).durum_json;
    await o_.play(q, s, { op: 'cevap', no, secim: dj.sik[dj.sira[dj.i]].indexOf(0) });
  }
  const once = (await rest(`oyun_ogrenci_ozet?student_id=eq.${encodeURIComponent(s)}`))[0].toplam_dogru;
  await api.ogretmen(o_.caller, { op: 'sifirla', oyunId: q, studentId: s });
  const sonra = (await rest(`oyun_ogrenci_ozet?student_id=eq.${encodeURIComponent(s)}`))[0].toplam_dogru;
  assert.equal(once - sonra, 3);
});

test('sınıf bağlantısı: 1.250 öğrencinin adı listede (740); başka sınıftan öğrenci oynayamaz', async (t) => {
  if (atla(t, null)) return;
  const o_ = await okul(1250);
  const baska = await okul(1);
  const oyun = await o_.olustur('quiz', await o_.soru('coktan', 3), 'sinif');
  const bag = o.makeToken(key, oyun, null);
  const b = await api.play({ op: 'bilgi', token: bag }, '1.1.1.1');
  assert.equal(b.ogrenciler.length, 1250);
  await assert.rejects(() => api.play({ op: 'basla', token: bag, studentId: baska.ogr[0].id, cihaz: 'cihaz-anahtari-0123456789abcdef' }, '1.1.1.1'), (e: any) => e.status === 403);
});

test('738: öğrenciler oynarken anahtar düzeltilir — çelişki yok, puan sure_ms kuralıyla (740 gecikme payı) aynı', async (t) => {
  if (atla(t, SQL.s738 ? null : '738 SQL kurulu değil (oyun_anahtar_duzelt yok)')) return;
  const o_ = await okul(10);
  const ids = await o_.soru('coktan', 3);
  const oyun = await o_.olustur('quiz', ids);
  // Düzeltme sırasında süren hamle 409 "Bir önceki işlem sürüyor" alır; öğrenci gibi yeniden denenir
  const dene = async (sid: string, body: object) => {
    for (let k = 0; ; k++) {
      try {
        return await o_.play(oyun, sid, body);
      } catch (e: any) {
        if (k >= 5 || e?.status !== 409 || !/önceki işlem/.test(String(e?.message))) throw e;
      }
    }
  };
  // öğrenciler B şıkkını (asıl 1) seçer: kayıtlı anahtar A (0) → yanlış sayılır
  const oyna = async (sid: string) => {
    await dene(sid, { op: 'basla' });
    for (let no = 1; no <= 3; no++) {
      await dene(sid, { op: 'durum' });
      const dj = (await o_.deneme(oyun, sid)).durum_json;
      // yeniden denemede soru zaten cevaplanmışsa (ilk istek yazıldıysa) sunucu 409 "cevaplandı" der: o soru geçilir
      await dene(sid, { op: 'cevap', no, secim: dj.sik[dj.sira[dj.i]].indexOf(1) });
    }
  };
  const [duz] = await Promise.all([
    (async () => {
      await new Promise((r) => setTimeout(r, 30));
      return api.ogretmen(o_.caller, { op: 'anahtar', oyunId: oyun, soruId: ids[0], eski: 0, yeni: 1, herkese: false, uygula: true, banka: false });
    })(),
    ...o_.ogr.map((s) => oyna(s.id)),
  ]);
  assert.ok(duz.ok);
  assert.equal(await o_.tutarsiz(oyun), 0);
  // düzeltilen sorunun her doğru satırı: 100 + floor(50 × (1 − sure_ms / 20 sn))
  const cv = await rest(`oyun_cevaplari?oyun_id=eq.${oyun}&soru_id=eq.${ids[0]}`);
  const kotu = cv.filter((c: any) => !(c.dogru && c.puan === 100 + Math.floor(50 * Math.max(0, 1 - Math.min(c.sure_ms, 20000) / 20000))));
  assert.deepEqual(kotu, [], 'eski anahtarla puanlanmış cevap kalmamalı');
  assert.equal(cv.length, 10);
});

test('742: hafıza / çark öğrenci panelindeki orana ve zorlanılan konuya sayılmaz', async (t) => {
  if (atla(t, SQL.s742 ? null : '742 SQL kurulu değil (oyun_pekistirme_modu yok)')) return;
  const o_ = await okul(1);
  const s = o_.ogr[0].id;
  // soru yarışı: 10 sorunun 3'ü doğru
  const q = await o_.olustur('quiz', await o_.soru('coktan', 10));
  await o_.play(q, s, { op: 'basla' });
  for (let no = 1; no <= 10; no++) {
    await o_.play(q, s, { op: 'durum' });
    const dj = (await o_.deneme(q, s)).durum_json;
    const d0 = dj.sik[dj.sira[dj.i]].indexOf(0);
    await o_.play(q, s, { op: 'cevap', no, secim: no <= 3 ? d0 : (d0 + 1) % 4 });
  }
  // hafıza: bütün çiftler doğru (cevap satırları doğrudan, oyun hafıza türünde)
  const h = await o_.olustur('hafiza', await o_.soru('kelime', 6));
  const [dn] = await rest('oyun_denemeleri', { method: 'POST', prefer: 'return=representation', body: { oyun_id: h, kurum_id: o_.k.id, student_id: s, ogrenci_ad: 'x', durum: 'suruyor', puan: 0, dogru: 0, toplam: 6, durum_json: {}, v: 1, sorulan: 6 } });
  const hs = (await rest(`oyun_oyunlari?id=eq.${h}&select=sorular`))[0].sorular;
  await rest('oyun_cevaplari', { method: 'POST', body: hs.map((x: any) => ({ deneme_id: dn.id, oyun_id: h, kurum_id: o_.k.id, student_id: s, soru_id: x.id, dogru: true, puan: 0, sure_ms: 0 })) });
  const g = await api.ogretmen(o_.caller, { op: 'sinif-gelisim', classId: o_.sinif });
  const ben = g.ogrenciler.find((x: any) => x.id === s);
  assert.equal(g.pekistirmeAyri, true);
  assert.deepEqual([ben.soru, ben.olcum, ben.olcumDogru], [16, 10, 3]);
  assert.deepEqual(g.zayif.map((z: any) => `${z.konu} ${z.dogru}/${z.toplam}`), ['Basınç 3/10']);
});

test('745: "Yüz doğru" rozeti 100 FARKLI soruyla; aynı soruları tekrar oynamak ve hafıza sayılmaz', async (t) => {
  if (atla(t, SQL.s745 ? null : '745 SQL kurulu değil (oyun_farkli_dogru yok)')) return;
  const o_ = await okul(3);
  const [a, b, c] = o_.ogr.map((x) => x.id);
  /** oyunu açar, öğrenciye her soruyu doğru bilmiş bir deneme yazar ve bitirir (özet / rozet tetiği çalışır) */
  const oyna = async (mod: string, ids: string[], sid: string) => {
    const oyun = await o_.olustur(mod, ids);
    const [dn] = await rest('oyun_denemeleri', { method: 'POST', prefer: 'return=representation', body: { oyun_id: oyun, kurum_id: o_.k.id, student_id: sid, ogrenci_ad: 'x', durum: 'suruyor', puan: 0, dogru: ids.length, toplam: ids.length, durum_json: {}, v: 1, sorulan: ids.length } });
    await rest('oyun_cevaplari', { method: 'POST', body: ids.map((id) => ({ deneme_id: dn.id, oyun_id: oyun, kurum_id: o_.k.id, student_id: sid, soru_id: id, dogru: true, puan: 100, sure_ms: 0 })) });
    await rest(`oyun_denemeleri?id=eq.${dn.id}`, { method: 'PATCH', body: { durum: 'bitti' } });
  };
  const rozet = async (sid: string) => (await rest(`oyun_rozetleri?student_id=eq.${encodeURIComponent(sid)}&rozet=eq.yuz_dogru`)).length > 0;
  const ozet = async (sid: string) => (await rest(`oyun_ogrenci_ozet?student_id=eq.${encodeURIComponent(sid)}`))[0].toplam_dogru;
  const gelisim = (sid: string) => rest('rpc/oyun_gelisim', { method: 'POST', body: { p_student: sid } });
  // a: aynı 10 soruyu 10 kez → toplam 100, farklı 10
  const on = await o_.soru('coktan', 10);
  for (let i = 0; i < 10; i++) await oyna('quiz', on, a);
  // b: 10 oyunda 100 farklı soru
  for (let i = 0; i < 10; i++) await oyna('quiz', await o_.soru('coktan', 10), b);
  // c: 50 farklı soru (soru yarışı) + 60 kelime hafızada → toplam 110, ölçen farklı 50
  for (let i = 0; i < 5; i++) await oyna('quiz', await o_.soru('coktan', 10), c);
  for (let i = 0; i < 10; i++) await oyna('hafiza', await o_.soru('kelime', 6), c);
  assert.deepEqual([await ozet(a), await ozet(b), await ozet(c)], [100, 100, 110], 'toplam doğru (seri / özet) değişmedi');
  assert.deepEqual([await rozet(a), await rozet(b), await rozet(c)], [false, true, false]);
  const [ga, gb, gc] = [await gelisim(a), await gelisim(b), await gelisim(c)];
  assert.deepEqual([ga.farkliDogru, gb.farkliDogru, gc.farkliDogru], [10, 100, 50]);
  assert.equal(ga.yuzDogruFarkli, true);
  assert.equal(ga.toplamDogru, 100);
});
