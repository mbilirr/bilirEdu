// ============================================================================================================
// Aşama 750 (B23-01): TALEP VERİTABANI KURALLARI — gerçek talep işlevleri ve kuralları (supabase/schema.sql'den),
// gerçek Postgres (YEREL; tests/veritabani/OKU.md). PostgREST gerekmez: her çağrı psql'de giriş yapmış kullanıcı
// (request.jwt.claims) olarak çalışır. `npm test` bu dosyayı çalıştırmaz; `npm run test:veritabani` çalıştırır.
// Veritabanına ulaşılamazsa bütün sınamalar "atlandı" der. Henüz şemaya girmemiş paket SQL'i (747, 749 …)
// kurulu değilse o sınama atlanır ve nedeni yazılır. Canlı adres reddedilir: yalnız 127.0.0.1 / localhost.
// ============================================================================================================
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const VT = process.env.TALEP_VT || 'postgres://postgres:x@127.0.0.1:5432/talep_sinama';
if (!['127.0.0.1', 'localhost'].includes(new URL(VT).hostname)) throw new Error('Yalnız yerel Postgres kullanılır (canlı veritabanına bağlanılmaz).');

const A = 'aaaaaaaa-0000-0000-0000-000000000001';
const U = (son: string) => `00000000-0000-0000-0000-0000000000${son}`;
const OGR1 = U('a1'), OGR2 = U('a2'), MY1 = U('a3'), MY2 = U('a4'), MUD = U('a5'), YON = U('a6'), OGRB = U('b1'), MYB = U('b2'), OGRC = U('c1');

type Sonuc = { ok: boolean; deger: any; hata: string };
/** sql'i verilen kullanıcı olarak (kim: uid | 'anon' | 'service_role' | 'postgres') çalıştırır; son satır JSON ise çözülür */
function calis(kim: string, sql: string): Sonuc {
  const giris =
    kim === 'postgres'
      ? ''
      : kim === 'anon' || kim === 'service_role'
        ? `set role ${kim};\n`
        : `set role authenticated;\nselect set_config('request.jwt.claims', '${JSON.stringify({ sub: kim, role: 'authenticated' })}', false) \\g /dev/null\n`;
  try {
    const out = execFileSync('psql', [VT, '-v', 'ON_ERROR_STOP=1', '-q', '-At'], { input: giris + sql, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
    const son = out.split('\n').pop() || '';
    let deger: any = son;
    try {
      deger = JSON.parse(son);
    } catch {
      /* düz metin */
    }
    return { ok: true, deger, hata: '' };
  } catch (e: any) {
    return { ok: false, deger: null, hata: String(e.stderr || e.message).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] };
  }
}
const olustur = (kim: string, p: object) => calis(kim, `select public.talep_olustur('${JSON.stringify(p).replace(/'/g, "''")}'::jsonb);`);
const islevVar = (imza: string) => calis('postgres', `select to_regprocedure('public.${imza}') is not null;`).deger === 't';

let ulasilir = false;
let neden = '';
before(() => {
  const r = calis('postgres', 'select count(*) from public.teachers;');
  ulasilir = r.ok && Number(r.deger) > 0;
  if (!ulasilir) neden = 'yerel talep_sinama veritabanı yok (node tests/veritabani/kurTalep.mjs)';
  else calis('postgres', 'alter table public.talep disable trigger user; delete from public.talep; delete from public.talep_ayar; alter table public.talep enable trigger user;');
});
const atla = (t: { skip: (m: string) => void }, gerek?: string, paket?: string) => {
  if (!ulasilir) return t.skip(neden), true;
  if (gerek && !islevVar(gerek)) return t.skip(`${paket} SQL kurulu değil`), true;
  return false;
};

test('öğretmen talep açar; yalnız seçtiği alıcı ve yönetici görür, başka kurum ve ilgisiz öğretmen görmez', (t) => {
  if (atla(t)) return;
  const r = olustur(OGR1, { tur: 'satin_alma', baslik: 'Deney malzemesi', urunler: [{ ad: 'Beher', adet: 5, not: '' }], alici: MY1 });
  assert.ok(r.ok, r.hata);
  assert.equal(r.deger.durum, 'bekliyor');
  const id = r.deger.id;
  const gor = (kim: string) => (calis(kim, 'select public.talep_gelen();').deger || []).some((x: any) => x.id === id);
  assert.equal(gor(MY1), true, 'alıcı görmeli');
  assert.equal(gor(YON), true, 'kurum yöneticisi görmeli');
  assert.equal(gor(MY2), false, 'başka yardımcı görmemeli');
  assert.equal(gor(MYB), false, 'başka kurum görmemeli');
  assert.equal(calis(OGR2, `select count(*) from public.talep where id = '${id}';`).deger, 0, 'ilgisiz öğretmen tablodan okuyamamalı');
  assert.equal(calis(OGRB, `select count(*) from public.talep where id = '${id}';`).deger, 0, 'başka kurum tablodan okuyamamalı');
  assert.match(calis(OGR2, 'select public.talep_gelen();').hata, /yalnız idareye/);
});

test('karar: ilgisiz yardımcı ve talep eden karar veremez; alıcı onaylar, ikinci karar reddedilir', (t) => {
  if (atla(t)) return;
  const id = olustur(OGR1, { tur: 'ariza', baslik: 'Projeksiyon bozuk', yer: '5-A', alici: MY1 }).deger.id;
  assert.match(calis(MY2, `select public.talep_karar('${id}', 'onay', '');`).hata, /yetkiniz yok/);
  assert.match(calis(OGR1, `select public.talep_karar('${id}', 'onay', '');`).hata, /Kendi talebinize|yetkiniz yok|idare/);
  assert.match(calis(MY1, `select public.talep_karar('${id}', 'red', '');`).hata, /gerekçe/);
  const r = calis(MY1, `select public.talep_karar('${id}', 'onay', '');`);
  assert.ok(r.ok, r.hata);
  assert.equal(r.deger.durum, 'onaylandi');
  assert.match(calis(MY1, `select public.talep_karar('${id}', 'red', 'Gerek yok');`).hata, /daha önce karar/);
});

test('girdi denetimi: alıcı kendisi olamaz, başka kurumdan alıcı seçilemez, satın almada ürün zorunlu', (t) => {
  if (atla(t)) return;
  assert.match(olustur(MY1, { tur: 'ariza', baslik: 'Kendime', alici: MY1 }).hata, /yöneticiyi seçin/);
  assert.match(olustur(OGR1, { tur: 'ariza', baslik: 'Başka kurum', alici: MYB }).hata, /bulunamadı/);
  assert.match(olustur(OGR1, { tur: 'satin_alma', baslik: 'Ürünsüz', alici: MY1 }).hata, /en az bir ürün/);
  assert.match(olustur(OGR1, { tur: 'gezi', baslik: 'Tarihsiz gezi', alici: MY1 }).hata, /tarihi seçin/);
});

test('Talepler bölümü kapalı kurumda talep açılamaz', (t) => {
  if (atla(t)) return;
  assert.match(olustur(OGRC, { tur: 'ariza', baslik: 'Kapalı', alici: U('c2') }).hata, /açık değil/);
});

test('yetki: sunucu işlevleri girişli kullanıcıya ve girişsize kapalı; talep işlevleri girişsize kapalı', (t) => {
  if (atla(t)) return;
  assert.match(calis(MY1, `select public.talep_bildirim_bilgi('${A}');`).hata, /permission denied/);
  assert.match(calis(MY1, 'select public.talep_bildirim_bekleyen();').hata, /permission denied/);
  assert.match(calis(MY1, 'select public.talep_hatirlat_tara();').hata, /permission denied/);
  assert.match(calis('anon', 'select public.talep_gelen();').hata, /permission denied/);
  assert.match(calis('anon', 'select count(*) from public.talep;').hata, /permission denied/);
  assert.ok(calis('service_role', 'select public.talep_bildirim_bekleyen();').ok);
});

test('747: Ayarlar kaydı kendisine verilen varsayılan alıcıyı silmez; öğretmen formu kişiyi kendisine önermez', (t) => {
  if (atla(t, 'talep_varsayilan_ayar_oku()', '747')) return;
  assert.ok(calis(MY1, `select public.talep_varsayilan_yaz('{"ariza":"${MY1}","satin_alma":"${MY2}"}'::jsonb);`).ok);
  const ayar = calis(MY1, 'select public.talep_varsayilan_ayar_oku();').deger;
  assert.deepEqual(ayar, { ariza: MY1, satin_alma: MY2 });
  assert.ok(calis(MY1, 'select public.talep_varsayilan_yaz(public.talep_varsayilan_ayar_oku());').ok);
  assert.deepEqual(calis('postgres', `select varsayilan_alici from public.talep_ayar where kurum_id = '${A}';`).deger, { ariza: MY1, satin_alma: MY2 });
  assert.deepEqual(calis(MY1, 'select public.talep_varsayilan_oku();').deger, { satin_alma: MY2 }, 'form okuması kendisini eler');
  assert.match(calis(OGR1, 'select public.talep_varsayilan_ayar_oku();').hata, /yalnız idareye/);
  assert.deepEqual(calis(MYB, 'select public.talep_varsayilan_ayar_oku();').deger, {});
});

test('749: sonuçlanan talepler 300\'er sayfalanır; tekrar ve eksik yok, yardımcı yalnız kendisininkini alır', (t) => {
  if (atla(t, 'talep_gelen_eski(timestamptz,uuid)', '749')) return;
  calis(
    'postgres',
    `alter table public.talep disable trigger user;
     insert into public.talep (kurum_id, eden_uid, eden_ad, tur, baslik, alici_uid, alici_ad, durum, created_at)
     select '${A}', '${OGR1}', 'Öğretmen Bir', 'etkinlik', 'Sınama ' || g, case when g % 2 = 0 then '${MY1}'::uuid else '${MY2}'::uuid end, 'Y',
            case when g % 3 = 0 then 'reddedildi' else 'onaylandi' end, timestamptz '2026-01-01' - (g || ' minutes')::interval
       from generate_series(1, 800) g;
     update public.talep set created_at = (select created_at from public.talep where baslik = 'Sınama 400') where baslik in ('Sınama 401', 'Sınama 402');
     alter table public.talep enable trigger user;`
  );
  const bitti = (x: any) => !(x.durum === 'bekliyor' || (x.durum === 'onaylandi' && ['satin_alma', 'ariza'].includes(x.tur)));
  const topla = (kim: string) => {
    const ilk: any[] = calis(kim, 'select public.talep_gelen();').deger;
    const gorulen = new Set(ilk.map((x) => x.id));
    let son = ilk.filter(bitti).pop();
    let tekrar = 0;
    for (let i = 0; i < 10 && son; i++) {
      const r: any[] = calis(kim, `select public.talep_gelen_eski('${son.created_at}', '${son.id}');`).deger;
      r.forEach((x) => (gorulen.has(x.id) ? tekrar++ : gorulen.add(x.id)));
      if (r.length < 300) break;
      son = r[r.length - 1];
    }
    return { gorulen, tekrar };
  };
  const yon = topla(YON);
  assert.equal(yon.tekrar, 0);
  assert.equal(yon.gorulen.size, Number(calis('postgres', `select count(*) from public.talep where kurum_id = '${A}';`).deger));
  const my1 = topla(MY1);
  assert.equal(my1.tekrar, 0);
  assert.equal(my1.gorulen.size, Number(calis('postgres', `select count(*) from public.talep where alici_uid = '${MY1}';`).deger));
  assert.match(calis(OGR1, `select public.talep_gelen_eski(now(), '${A}');`).hata, /yalnız idareye/);
});

test('751: bozuk tarih, alıcı ve adet Türkçe hata verir; doğru talep eskisi gibi açılır', (t) => {
  if (!ulasilir) return t.skip(neden);
  if (calis('postgres', "select position('Aşama 751' in pg_get_functiondef('public.talep_olustur(jsonb)'::regprocedure)) > 0;").deger !== 't') return t.skip('751 SQL kurulu değil');
  assert.equal(olustur(OGR1, { tur: 'etkinlik', baslik: 'Bozuk tarih', tarih: '2026-13-45', alici: MY1 }).hata, 'Tarih geçersiz.');
  assert.equal(olustur(OGR1, { tur: 'etkinlik', baslik: 'Bozuk tarih', tarih: 'yarın', alici: MY1 }).hata, 'Tarih geçersiz.');
  assert.equal(olustur(OGR1, { tur: 'ariza', baslik: 'Bozuk alıcı', alici: 'abc' }).hata, 'Talebin gideceği yöneticiyi seçin.');
  assert.equal(olustur(OGR1, { tur: 'satin_alma', baslik: 'Bozuk adet', urunler: [{ ad: 'Kalem', adet: 'abc' }], alici: MY1 }).hata, 'Ürün adedi sayı olmalı.');
  const r = olustur(OGR1, { tur: 'satin_alma', baslik: 'Doğru talep', urunler: [{ ad: 'Kalem', adet: '12' }, { ad: 'Silgi' }, 'metin'], alici: MY1 });
  assert.ok(r.ok, r.hata);
  assert.deepEqual(r.deger.urunler.map((u: any) => [u.ad, u.adet]), [['Kalem', 12], ['Silgi', 1]]);
});

test('751: talep özetinde "açık" yalnız bekleyen ve takipteki satın alma / arıza', (t) => {
  if (!ulasilir) return t.skip(neden);
  if (calis('postgres', "select position('Aşama 751' in pg_get_functiondef('public.talep_ozet()'::regprocedure)) > 0;").deger !== 't') return t.skip('751 SQL kurulu değil');
  const say = () => calis(OGR2, 'select public.talep_ozet();').deger.benim.acik;
  const once = say();
  const e = olustur(OGR2, { tur: 'etkinlik', baslik: 'Şenlik', alici: MY1 }).deger.id;
  const s = olustur(OGR2, { tur: 'satin_alma', baslik: 'Kağıt', urunler: [{ ad: 'A4', adet: 2 }], alici: MY1 }).deger.id;
  assert.equal(say(), once + 2);
  calis(MY1, `select public.talep_karar('${e}', 'onay', '');`);
  calis(MY1, `select public.talep_karar('${s}', 'onay', '');`);
  assert.equal(say(), once + 1, 'onaylı etkinlik açık sayılmaz, onaylı satın alma takipte sayılır');
});

test('748: kapalı bölüm, yanıt beklenen talep ve hafta sonu taramalardan çıkar; yanıt soruyu sorana da gider', (t) => {
  if (!ulasilir) return t.skip(neden);
  if (calis('postgres', "select position('Aşama 748' in pg_get_functiondef('public.talep_hatirlat_tara()'::regprocedure)) > 0;").deger !== 't') return t.skip('748 SQL kurulu değil');
  const C = 'cccccccc-0000-0000-0000-000000000003';
  const ekle = (kurum: string, alici: string, baslik: string, notlar = '[]') =>
    calis(
      'postgres',
      `alter table public.talep disable trigger user;
       insert into public.talep (kurum_id, eden_uid, eden_ad, tur, baslik, alici_uid, alici_ad, durum, created_at, notlar, not_at)
       values ('${kurum}', '${kurum === A ? OGR1 : OGRC}', 'Ö', 'ariza', '${baslik}', '${alici}', 'Y', 'bekliyor', now() - interval '12 days', '${notlar}'::jsonb,
               ${notlar === '[]' ? 'null' : "now() - interval '1 hour'"})
       returning id;
       alter table public.talep enable trigger user;`
    ).deger;
  // calis son satırı döndürür (ALTER); kimlikleri başlıktan oku
  ekle(A, MY1, 'Açık okul arıza');
  ekle(C, U('c2'), 'Kapalı okul arıza');
  ekle(A, MY1, 'Bilgi bekleyen arıza', JSON.stringify([{ k: 'i', uid: MUD, ad: 'Müdür Bey', m: 'Hangi sınıf?', t: '2026-01-01' }]));
  ekle(A, MY1, 'Yanıtlanan arıza', JSON.stringify([{ k: 'i', uid: MUD, ad: 'Müdür Bey', m: 'Hangi sınıf?', t: '2026-01-01' }, { k: 'y', uid: OGR1, ad: 'Ö', m: '5-A', t: '2026-01-02' }]));
  const id = (b: string) => calis('postgres', `select id from public.talep where baslik = '${b}';`).deger;
  const tara = calis('service_role', 'select public.talep_hatirlat_tara();').deger;
  const aliciIds = tara.alici.map((x: any) => x.id);
  const ozetIds = tara.yonetici.flatMap((g: any) => g.talepler.map((x: any) => x.id));
  const haftaSonu = Number(calis('postgres', "select extract(isodow from (now() at time zone 'Europe/Istanbul'));").deger) >= 6;
  if (haftaSonu) {
    assert.deepEqual(aliciIds, []);
    assert.deepEqual(ozetIds, []);
  } else {
    assert.ok(aliciIds.includes(id('Açık okul arıza')) && ozetIds.includes(id('Açık okul arıza')));
    assert.ok(aliciIds.includes(id('Yanıtlanan arıza')), 'yanıtlanınca yeniden hatırlatılır');
  }
  for (const l of [aliciIds, ozetIds]) {
    assert.ok(!l.includes(id('Kapalı okul arıza')), 'kapalı bölüm');
    assert.ok(!l.includes(id('Bilgi bekleyen arıza')), 'öğretmen yanıtı bekleniyor');
  }
  const bek = calis('service_role', 'select public.talep_bildirim_bekleyen();').deger.map((x: any) => x.id);
  assert.ok(bek.includes(id('Yanıtlanan arıza')) && !bek.includes(id('Kapalı okul arıza')));
  const bilgi = calis('service_role', `select public.talep_bildirim_bilgi('${id('Yanıtlanan arıza')}');`).deger;
  assert.equal(bilgi.soran_uid, MUD);
  assert.equal(bilgi.soran_email, 'mud@ornek.test');
  assert.equal(bilgi.birim_kanal, '');
});

test('760: sistem sahibi talep tablolarını okur (yedek), yazamaz; diğerleri ayar / yer tablolarını göremez', (t) => {
  if (!ulasilir) return t.skip(neden);
  if (calis('postgres', "select count(*) from pg_policies where policyname = 'tp760_sahip_okur';").deger !== 1) return t.skip('760 SQL kurulu değil');
  const sahip = (sql: string) =>
    calis('postgres', `set role authenticated;\nselect set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ff","role":"authenticated","sahip":true}', false) \\g /dev/null\n${sql}`);
  const hepsi = Number(calis('postgres', 'select count(*) from public.talep;').deger);
  assert.ok(hepsi > 0);
  assert.equal(Number(sahip('select count(*) from public.talep;').deger), hepsi);
  assert.equal(Number(sahip('select count(*) from public.talep_ayar;').deger), Number(calis('postgres', 'select count(*) from public.talep_ayar;').deger));
  assert.ok(sahip('select count(*) from public.talep_yer;').ok);
  assert.match(sahip("update public.talep set baslik = 'Değişti';").hata, /permission denied/);
  assert.match(sahip('delete from public.talep_ayar;').hata, /permission denied/);
  assert.equal(calis(MY1, 'select count(*) from public.talep_ayar;').deger, 0, 'idare tabloyu doğrudan okuyamaz');
  assert.equal(calis(OGR2, `select count(*) from public.talep where eden_uid <> '${OGR2}';`).deger, 0, 'öğretmen yine yalnız kendi talebini görür');
  assert.equal(calis(OGRB, 'select count(*) from public.talep;').deger, 0, 'başka kurum yine göremez');
});
