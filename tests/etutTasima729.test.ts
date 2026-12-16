// Aşama 729: etüt konusu sayfasından öğrenci taşıma ve geri alma. Ağ yok: veritabanı (PostgREST) istekleri taklit edilir.
// Sınananlar: taşınabilirlik (aynı gün + saat, başlamamış, yoklamasız, SQL kurulu), sunucu denetimleri, RPC'ye giden istek,
// geri alma yalnız bu bağlantının kaydı için. SQL kuralları ayrıca yerel PostgreSQL'de sınandı (paket notu).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.SUPABASE_URL = 'https://ornek.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'servis-anahtari-729';
delete process.env.MAIL_SECRET_KEY;

const { default: handler } = await import('../api/mail.js');

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const GRUP = '11111111-1111-4111-8111-111111111111';
function token(grup = GRUP, ogretmen = 'T1') {
  const payload = b64u(JSON.stringify({ g: grup, t: ogretmen, x: Math.floor(Date.now() / 1000) + 3600 }));
  const key = crypto.createHash('sha256').update(`etut-konu:${process.env.SUPABASE_SERVICE_ROLE_KEY}`).digest();
  return `${payload}.${b64u(crypto.createHmac('sha256', key).update(payload).digest())}`;
}
const gun = (n: number) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });

type Durum = { tasimaTablosu: boolean; yoklama: string[]; tasimaKayit: any[]; rpc: any[]; rpcYanit: any };
let d: Durum;
function sifirla() {
  d = { tasimaTablosu: true, yoklama: [], tasimaKayit: [], rpc: [], rpcYanit: { ok: true, tasimalar: [{ id: 'yeni-1' }] } };
}
const ETUTLER = () => [
  { id: 'e1', subject: 'Matematik', topic: 'Kesirler', date: gun(1), time: '10:00', location: 'A-101', assigned_student_ids: ['s1', 's2'], user_notes: '' },
  { id: 'e2', subject: 'Matematik', topic: 'Kesirler', date: gun(1), time: '10:00', location: 'B-202', assigned_student_ids: ['s3'], user_notes: '' },
  { id: 'e3', subject: 'Matematik', topic: 'Oran', date: gun(1), time: '11:00', location: 'C', assigned_student_ids: ['s4'], user_notes: '' },
  { id: 'e4', subject: 'Matematik', topic: 'Oran', date: gun(-1), time: '10:00', location: 'D', assigned_student_ids: ['s1'], user_notes: '' },
];
const OGRENCI: Record<string, any> = {
  s1: { id: 's1', name: 'Ali Yılmaz', class_id: 'c1', class_name: '6-A' },
  s2: { id: 's2', name: 'Ayşe Kaya', class_id: 'c1', class_name: '6-A' },
  s3: { id: 's3', name: 'Can Er', class_id: 'c1', class_name: '6-A' },
  s4: { id: 's4', name: 'Deniz Ak', class_id: 'c1', class_name: '6-A' },
  s9: { id: 's9', name: 'Başka Sınıf', class_id: 'c9', class_name: '7-B' },
};
const json = (v: any, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
(globalThis as any).fetch = async (url: string, init: any = {}) => {
  const u = new URL(url);
  const yol = decodeURIComponent(u.pathname.replace('/rest/v1/', '')) + decodeURIComponent(u.search);
  if (yol.startsWith('etut_konu_onay?'))
    return json(['e1', 'e2', 'e3', 'e4'].map((id) => ({ etut_id: id, kurum_id: '22222222-2222-4222-8222-222222222222', rehber_id: null, ders: 'Matematik', durum: 'gonderildi' })));
  if (yol.startsWith('etuts?')) return json(ETUTLER());
  if (yol.startsWith('sinif_ders_ogretmen?')) return json([{ class_id: 'c1' }]);
  if (yol.startsWith('students?')) {
    const m = /id=in\.\(([^)]*)\)/.exec(yol);
    const ids = m ? m[1].split(',').map((x) => x.replace(/"/g, '')) : [];
    return json(ids.map((id) => OGRENCI[id]).filter(Boolean));
  }
  if (yol.startsWith('etut_tasima?')) return d.tasimaTablosu ? json(d.tasimaKayit) : json({ code: '42P01', message: 'yok' }, 404);
  if (yol.startsWith('etut_yoklama?')) return json(d.yoklama.map((etut_id) => ({ etut_id })));
  if (yol.startsWith('rpc/etut_ogrenci_tasi') || yol.startsWith('rpc/etut_tasima_geri_al')) {
    d.rpc.push({ fn: yol.slice(4), body: JSON.parse(init.body) });
    return json(d.rpcYanit);
  }
  return json([]);
};

async function istek(body: any) {
  let kod = 0;
  let cevap: any = null;
  const res: any = {
    setHeader() {},
    status(c: number) {
      kod = c;
      return res;
    },
    json(v: any) {
      cevap = v;
      return res;
    },
    end() {
      return res;
    },
  };
  await handler({ method: 'POST', headers: {}, query: {}, body } as any, res);
  return { kod, cevap };
}

test('sayfa: aynı gün + saatteki gelecek etütler taşınabilir, geçmiş etüt değil; öğrenci kimliği ve yer gelir', async () => {
  sifirla();
  const { kod, cevap } = await istek({ action: 'etut-konu-get', token: token() });
  assert.equal(kod, 200, JSON.stringify(cevap));
  assert.equal(cevap.tasimaVar, true);
  const e = Object.fromEntries(cevap.etutler.map((x: any) => [x.id, x]));
  assert.equal(e.e1.tasinabilir, true);
  assert.equal(e.e2.tasinabilir, true);
  assert.equal(e.e4.tasinabilir, false, 'günü geçmiş');
  assert.equal(e.e1.yer, 'A-101');
  assert.deepEqual(e.e1.ogrenciler.map((o: any) => o.id), ['s1', 's2']);
});

test('yoklaması alınmış etüt ve SQL kurulu değilken taşıma kapalı', async () => {
  sifirla();
  d.yoklama = ['e2'];
  let r = await istek({ action: 'etut-konu-get', token: token() });
  assert.equal(r.cevap.etutler.find((x: any) => x.id === 'e2').tasinabilir, false);
  sifirla();
  d.tasimaTablosu = false;
  r = await istek({ action: 'etut-konu-get', token: token() });
  assert.equal(r.cevap.tasimaVar, false);
  assert.ok(r.cevap.etutler.every((x: any) => !x.tasinabilir));
  r = await istek({ action: 'etut-konu-save', token: token(), tasimalar: [{ ogrenci: 's1', kaynak: 'e1', hedef: 'e2' }] });
  assert.equal(r.kod, 409);
  assert.equal(d.rpc.length, 0);
});

test('kaydet: doğru taşıma RPC ile gider; farklı saat, başka sınıf, geçmiş etüt reddedilir', async () => {
  sifirla();
  let r = await istek({ action: 'etut-konu-save', token: token(), tasimalar: [{ ogrenci: 's1', kaynak: 'e1', hedef: 'e2' }] });
  assert.equal(r.kod, 200, JSON.stringify(r.cevap));
  assert.equal(r.cevap.moved, 1);
  assert.equal(d.rpc[0].fn, 'etut_ogrenci_tasi');
  assert.deepEqual(d.rpc[0].body, { p_grup: GRUP, p_ogretmen: 'T1', p_tasimalar: [{ ogrenci: 's1', kaynak: 'e1', hedef: 'e2' }] });

  for (const [t, kod] of [
    [{ ogrenci: 's4', kaynak: 'e3', hedef: 'e1' }, 400], // farklı saat
    [{ ogrenci: 's9', kaynak: 'e1', hedef: 'e2' }, 400], // öğretmenin sınıfında değil / etütte değil
    [{ ogrenci: 's1', kaynak: 'e4', hedef: 'e1' }, 400], // geçmiş etüt (saat de farklı değil ama gün farklı)
    [{ ogrenci: 's1', kaynak: 'e1', hedef: 'e1' }, 400],
  ] as const) {
    sifirla();
    r = await istek({ action: 'etut-konu-save', token: token(), tasimalar: [t] });
    assert.equal(r.kod, kod, JSON.stringify(t) + ' ' + JSON.stringify(r.cevap));
    assert.equal(d.rpc.length, 0, 'veritabanına gitmez');
  }
});

test('kaydet: veritabanı reddederse hata metni öğretmene döner', async () => {
  sifirla();
  d.rpcYanit = { ok: false, hata: 'Etüt boş kalamaz; her etütte en az bir öğrenci olmalı.' };
  const r = await istek({ action: 'etut-konu-save', token: token(), tasimalar: [{ ogrenci: 's3', kaynak: 'e2', hedef: 'e1' }] });
  assert.equal(r.kod, 409);
  assert.match(r.cevap.error, /boş kalamaz/);
});

test('geri al: yalnız bu bağlantının taşıma kaydı, öğrenci hâlâ hedefteyse', async () => {
  sifirla();
  d.tasimaKayit = [{ id: 'k1', student_id: 's3', kaynak_etut: 'e1', hedef_etut: 'e2', created_at: new Date().toISOString() }];
  d.rpcYanit = { ok: true };
  let r = await istek({ action: 'etut-konu-get', token: token() });
  assert.deepEqual(
    r.cevap.tasimalar.map((t: any) => [t.id, t.ogrenci, t.kaynak, t.hedef, t.geriAlinabilir]),
    [['k1', 'Can Er', 'e1', 'e2', true]],
  );
  r = await istek({ action: 'etut-konu-geri-al', token: token(), id: 'baska' });
  assert.equal(r.kod, 404);
  assert.equal(d.rpc.length, 0);
  r = await istek({ action: 'etut-konu-geri-al', token: token(), id: 'k1' });
  assert.equal(r.kod, 200, JSON.stringify(r.cevap));
  assert.deepEqual(d.rpc[0], { fn: 'etut_tasima_geri_al', body: { p_grup: GRUP, p_ogretmen: 'T1', p_id: 'k1' } });
  sifirla();
  d.yoklama = ['e2'];
  d.tasimaKayit = [{ id: 'k1', student_id: 's3', kaynak_etut: 'e1', hedef_etut: 'e2', created_at: new Date().toISOString() }];
  r = await istek({ action: 'etut-konu-geri-al', token: token(), id: 'k1' });
  assert.equal(r.kod, 409, 'yoklama alındıktan sonra geri alınamaz');
});

test('imzasız / başka öğretmenin bağlantısı reddedilir', async () => {
  sifirla();
  const r = await istek({ action: 'etut-konu-save', token: token().replace(/.$/, 'x'), tasimalar: [{ ogrenci: 's1', kaynak: 'e1', hedef: 'e2' }] });
  assert.equal(r.kod, 400);
  assert.equal(d.rpc.length, 0);
});
