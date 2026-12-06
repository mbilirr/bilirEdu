// Aşama 587: GECE DIŞ YEDEĞİ — depo (Storage) dosyalarını indirir (haftada bir; .github/workflows/gece-yedegi.yml çağırır).
// Yalnız GitHub'ın kendi bilgisayarında çalışır; anahtarlar GitHub Secrets'tan ortam değişkeni olarak gelir, hiçbir yere yazılmaz.
// Ek kütüphane yok (Node 20+ fetch). Kullanım: node scripts/gece-yedegi-dosyalar.mjs <hedef-klasör>
import fs from 'node:fs';
import path from 'node:path';

const URL_ = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const HEDEF = process.argv[2] || 'yedek-dosyalar';
if (!URL_ || !KEY) {
  console.error('SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekli (GitHub › Settings › Secrets).');
  process.exit(1);
}
// Aşama 588: anahtarın rolü denetlenir (anahtar hiçbir yere yazılmaz). anon anahtarıyla kutu listesi boş gelir ve
// yedek sessizce "0 dosya" olurdu; artık açık hata verir.
const rol = (() => {
  try {
    return JSON.parse(Buffer.from(KEY.split('.')[1] || '', 'base64url').toString('utf8')).role || '';
  } catch {
    return '';
  }
})();
if (rol && rol !== 'service_role') {
  console.error(`SUPABASE_SERVICE_ROLE_KEY yanlış anahtar: rolü "${rol}". Supabase › Project Settings › API Keys › Legacy API Keys › service_role (secret) anahtarı girilmeli.`);
  process.exit(1);
}
const bas = { apikey: KEY, Authorization: `Bearer ${KEY}` };

async function json(yol, govde) {
  const r = await fetch(`${URL_}/storage/v1/${yol}`, {
    method: govde ? 'POST' : 'GET',
    headers: { ...bas, ...(govde ? { 'Content-Type': 'application/json' } : {}) },
    body: govde ? JSON.stringify(govde) : undefined,
  });
  if (!r.ok) throw new Error(`${yol}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

// Klasörleri gezerek kutudaki bütün dosya yollarını toplar (klasör satırının id'si yoktur)
async function dosyalar(kutu, onek = '') {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const l = await json(`object/list/${encodeURIComponent(kutu)}`, { prefix: onek, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
    for (const o of l) {
      const yol = onek ? `${onek}/${o.name}` : o.name;
      if (o.id) out.push(yol);
      else out.push(...(await dosyalar(kutu, yol)));
    }
    if (l.length < 1000) break;
  }
  return out;
}

const kutular = await json('bucket');
if (!Array.isArray(kutular) || kutular.length === 0) {
  console.error('Dosya kutusu listesi boş geldi: anahtar kutuları göremiyor. SUPABASE_SERVICE_ROLE_KEY service_role (secret) anahtarı olmalı.');
  process.exit(1);
}
fs.mkdirSync(HEDEF, { recursive: true }); // dosyasız kutularda da arşiv oluşur (tar boş klasörde durmaz)
let say = 0;
let hata = 0;
for (const k of kutular) {
  const liste = await dosyalar(k.id);
  for (const yol of liste) {
    const r = await fetch(`${URL_}/storage/v1/object/${encodeURIComponent(k.id)}/${yol.split('/').map(encodeURIComponent).join('/')}`, { headers: bas });
    if (!r.ok) {
      hata++;
      console.error(`indirilemedi: ${k.id}/${yol} (${r.status})`);
      continue;
    }
    const hedef = path.join(HEDEF, k.id, ...yol.split('/'));
    fs.mkdirSync(path.dirname(hedef), { recursive: true });
    fs.writeFileSync(hedef, Buffer.from(await r.arrayBuffer()));
    say++;
  }
  console.log(`${k.id}: ${liste.length} dosya`);
}
console.log(`toplam ${say} dosya indirildi, ${hata} hata`);
if (hata) process.exit(1); // eksik kopya sessiz kalmasın: iş kırmızı görünür
