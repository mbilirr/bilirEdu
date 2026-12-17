# Oyun veritabanı sınaması (Aşama 743, denetim bulgusu B20-01)

`npm test` yalnız saf işlevleri ve sahte veritabanıyla sunucuyu sınar. Bu klasördeki sınama **gerçek** `api/_oyun.js`'i
**gerçek** PostgREST ve Postgres ile birlikte çalıştırır: eşzamanlı cevap (çift dokunma), sınıf bağlantısı, savunma,
sıfırlama, öğrenciler oynarken anahtar düzeltme, pekiştirme ayrımı. Önceki 735 hatası (60 çift dokunmada 11 çelişki)
bu sınamayla görülür: 735 öncesi sunucu koduyla 1. sınama "9 çelişki" diye kırılır.
Bu sınama 738'de bir yarış da buldu: öğrenci cevaplarken öğretmen anahtarı düzeltirse cevap bazen eski anahtarla
puanlanıyordu. 743'te sunucu anahtarı denemeden sonra yeniden okur (eski kod 15 turda 2 kez kırıldı, yeni kod 40 turda hiç).

**Yalnız yerel.** Betikler 127.0.0.1 / localhost dışındaki adresi reddeder; canlı Supabase'e bağlanılmaz, gerçek
öğrenci verisi kullanılmaz (öğrenciler "Öğrenci 0, 1, …").

## Gerekenler
- Postgres 16 (`psql` komutu) — kullanıcı `postgres`
- PostgREST 12.2.3 (github.com/PostgREST/postgrest sürümler sayfası, `postgrest-v12.2.3-linux-static-x64.tar.xz`)
- Postgres'te bir kez: `create role authenticator login password 'x' noinherit; grant anon, authenticated, service_role to authenticator;`
  (roller yoksa önce `kur.mjs`'i bir kez çalıştırın; rolleri o açar)

## Kurulum ve çalıştırma
1. Veritabanı (her seferinde sıfırdan; `oyun_sinama` silinip yeniden açılır):
   `npm run veritabani:kur -- --pg postgres://postgres:SIFRE@127.0.0.1:5432/postgres --ek <paket sql klasörü>`
   - Oyun tabloları, işlevleri ve tetikleri `supabase/schema.sql`'den olduğu gibi alınır; Supabase'in yerini
     `temel.sql` tutar (roller, auth.uid(), kurumlar / classes / students gibi sade tablolar).
   - `--ek`: şemaya henüz girmemiş paket SQL'leri (ör. 735, 737, 738, 742, 745 dosyalarının kopyası). Ad sırasıyla
     çalışır, `_geri_al` dosyaları atlanır. Yeni sistem zip'inin `schema.sql`'i bunları içeriyorsa `--ek` gerekmez.
2. PostgREST (ayrı pencerede), `sinama.conf`:
   ```
   db-uri = "postgres://authenticator:x@127.0.0.1:5432/oyun_sinama"
   db-schemas = "public"
   db-anon-role = "anon"
   jwt-secret = "yerel-sinama-sirri-en-az-otuz-iki-karakter-uzun"
   server-port = 3998
   ```
   `postgrest sinama.conf`
3. `npm run test:veritabani`
   - Adres / sır başka ise: `OYUN_VT_REST=http://127.0.0.1:3998 OYUN_VT_SIR=... npm run test:veritabani`
   - PostgREST kapalıysa sınamalar hata vermez, "atlandı" der. Bir paket SQL'i kurulu değilse o sınama
     nedeniyle birlikte atlanır (ör. "738 SQL kurulu değil").

## Yeni oyun SQL'i eklenince
Paketin SQL'ini `--ek` klasörüne koyup kurulumu yeniden çalıştırın; paketin davranışı için bu dosyaya bir sınama ekleyin.
`tests/oyunVtKur743.test.ts` (normal `npm test`) şemadan oyun nesnelerinin doğru seçildiğini denetler.

---

# Talep veritabanı sınaması (Aşama 750, denetim bulgusu B23-01)

`talepVt.test.ts` talep işlevlerini ve kurallarını **gerçek** Postgres'te sınar: kim hangi talebi görür, kurumlar arası
ayrım, karar yetkisi, girdi denetimi, kapalı bölüm, sunucu işlevlerinin yetkisi, 747 (Ayarlar varsayılan alıcıyı silmez)
ve 749 (sonuçlanan talepler 300'er, tekrar / eksik yok). PostgREST **gerekmez**; her çağrı psql'de giriş yapmış kullanıcı
olarak çalışır. Kişiler uydurmadır (`talepTohum.sql`); canlıya bağlanılmaz.

1. `node tests/veritabani/kurTalep.mjs --pg postgres://postgres:SIFRE@127.0.0.1:5432/postgres --ek <paket sql klasörü>`
   - Talep tabloları, işlevleri, tetikleri ve kuralları `supabase/schema.sql`'den alınır; temel `talepTemel.sql`.
   - `--ek`: şemaya henüz girmemiş talep paket SQL'leri (747, 749 …). Kurulu değilse o paketin sınaması "atlandı" der.
2. `npm run test:veritabani` (ya da yalnız bu dosya: `node --import tsx --test tests/veritabani/talepVt.test.ts`)
   - Adres başka ise: `TALEP_VT=postgres://postgres:SIFRE@127.0.0.1:5432/talep_sinama`
   - Veritabanı yoksa bütün sınamalar "atlandı" der (hata vermez).

Yeni talep SQL'i eklenince: paketin SQL'ini `--ek` klasörüne koyun, davranışı için `talepVt.test.ts`'e bir sınama ekleyin.
`tests/talepVtKur750.test.ts` (normal `npm test`) şemadan talep nesnelerinin eksiksiz seçildiğini denetler.
