// ============================================================================
// Aşama 781: ERİŞİLEBİLİRLİK DENETİMİ (yalnız geliştirme; canlıya, gerçek veriye ve Vercel'e dokunmaz)
// Sahte veri sunucusunu açar, siteyi sahte adresle derler, bütün rollerin bütün sayfalarını tarayıcıda açıp
// axe-core ile WCAG 2.2 AA denetler. Yeni sorun varsa satır satır yazar ve 1 ile çıkar.
//
//   npm run denetim:erisilebilirlik                     bilgisayar görünümü, Chrome (yüklü değilse Playwright Chromium)
//   npm run denetim:erisilebilirlik -- --motor=webkit   Safari motoru (bir kez: npx playwright-core install webkit)
//   npm run denetim:erisilebilirlik -- --roller=kurum,ogrenci --sadece=home   seçili rol / sayfa (düzenli ifade)
//   npm run denetim:erisilebilirlik -- --koyu           koyu tema da
//   npm run denetim:erisilebilirlik -- --derleme=dist-x hazır derlemeyi kullan (derleme sahte adresle yapılmış olmalı)
//
// SINIRLAR (bilerek): pencereler (Modal) açılmaz, yalnız sayfalar taranır; sahte veride boş kalan bölümler boş hâliyle
// taranır; dışarıya hiçbir istek çıkmaz (127.0.0.1 dışı adresler engellenir).
// Bilinen ve kabul edilmiş bulgular bilinen.json'da (gerekçeli); listede olmayan her bulgu denetimi kırmızı yapar.
// ============================================================================
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
// Geliştirme paketleri (playwright-core, axe-core) projede yoksa EK_MODUL ile başka bir node_modules yolu verilebilir.
const modul = (ad) => {
  try {
    return require.resolve(ad);
  } catch (e) {
    if (process.env.EK_MODUL) return createRequire(path.join(process.env.EK_MODUL, 'x.js')).resolve(ad);
    throw e;
  }
};
const arg = (ad, varsayilan) => {
  const a = process.argv.find((x) => x === `--${ad}` || x.startsWith(`--${ad}=`));
  if (!a) return varsayilan;
  return a.includes('=') ? a.split('=').slice(1).join('=') : true;
};
const MOTOR = arg('motor', 'chromium');
const ROLLER = String(arg('roller', 'kurum,sistem,ogrenci,mudur,mudur_yrd,rehberlik,olcme,etut,ogretmen')).split(',');
const SADECE = arg('sadece', null) ? new RegExp(String(arg('sadece'))) : null;
const KOYU = !!arg('koyu', false);
const HAZIR = arg('derleme', null);

// ---- sayfa listesi (kurum yöneticisi bütün bölümleri görür; diğer roller ana sayfa)
const OGRT = [['home'], ['students', 'students.tab', ['students', 'classes', 'teachers', 'zumreler', 'kocluk']], ['homework', 'hw.tab', ['tracker', 'all', 'plan']], ['etuts', 'etut.view', ['calendar', 'cards', 'attendance', 'takip']], ['messages', 'messages.section', ['inbox', 'etutNotes', 'announce', 'parents']], ['grades', 'dersler.bolum', ['okul', 'program', 'notlar']], ['talepler', 'talep.sekme', ['taleplerim', 'gelen']], ['bursluluk', 'burs.sekme', ['sinavlar', 'adaylar', 'salonlar', 'belgeler', 'gun', 'sonuclar', 'kayit', 'iokbs', 'raporlar']], ['veli_iletisim'], ['haftam', 'haftam.sekme', ['planlarim', 'dagitim']], ['oyunlar', 'oyun.sekme', ['oyunlarim', 'ogrenciler', 'turnuva', 'banka']], ['deneme', 'deneme.tab', ['denemeler', 'karne', 'etut', 'kazanim']], ['akademik_takvim'], ['archive'], ['question_tracking'], ['user_management', 'yonetim.alt', ['ogretmen', 'ogrenci', 'roller', 'dersler', 'yil', 'genel', 'bolumler', 'guvenlik', 'gecmis']]];
const SISTEM = [['home'], ['user_management', 'yonetim.ust', ['kurumlar', 'bildirim', 'guvenlik', 'yedek', 'kendi']]];
const OGR = [['home'], ['homework'], ['etuts', 'ogr.etut.view', ['calendar', 'cards']], ['questions'], ['grades'], ['deneme', 'ogr.deneme.tur', ['genel', 'kazanim', 'plan', 'oncelik']], ['messages']];
const sayfalar = (rol) => {
  const L = rol === 'ogrenci' ? OGR : rol === 'sistem' ? SISTEM : rol === 'kurum' ? OGRT : [['home']];
  const out = [];
  for (const [tab, an, alt] of L) {
    if (!alt) out.push({ tab, ad: tab });
    else for (const a of alt) out.push({ tab, an, a, ad: `${tab}-${a}` });
  }
  return out.filter((s) => !SADECE || SADECE.test(s.ad));
};

// ---- yardımcılar
const bosPort = () =>
  new Promise((ok, red) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => ok(p));
    });
    s.on('error', red);
  });
const cocuklar = [];
const calistir = (komut, args, env = {}, sessiz = true) => {
  const c = spawn(komut, args, { cwd: KOK, env: { ...process.env, ...env }, stdio: sessiz ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
  cocuklar.push(c);
  return c;
};
const bekle = (c) => new Promise((ok, red) => c.on('exit', (k) => (k === 0 ? ok() : red(new Error(`çıkış ${k}`)))));
const hazirOl = async (url, sure = 30000) => {
  const son = Date.now() + sure;
  while (Date.now() < son) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {
      /* henüz açılmadı */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${url} açılmadı`);
};
const kapat = () => cocuklar.forEach((c) => c.exitCode === null && c.kill());
process.on('exit', kapat);
process.on('SIGINT', () => process.exit(130));

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const oturum = (rol) => {
  const ogr = rol === 'ogrenci';
  const uid = ogr ? '00000000-0000-4000-8000-000000000002' : '00000000-0000-4000-8000-000000000001';
  const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'ornek@ornek.local', app_metadata: { role: ogr ? 'student' : 'teacher' }, user_metadata: {}, created_at: '2026-09-01T00:00:00Z' };
  const exp = Math.floor(Date.now() / 1000) + 30000;
  const sess = { access_token: b64({ alg: 'HS256' }) + '.' + b64({ sub: uid, exp, role: 'authenticated', aal: 'aal1' }) + '.x', token_type: 'bearer', expires_in: 30000, expires_at: exp, refresh_token: 's', user };
  const kisi = ogr
    ? { role: 'student', user: { id: 's4', name: 'Can Şahin', username: '104', studentNumber: '104', classId: 'c5', className: '5/A', schoolLevel: 'Ortaokul', gradeLevel: '5', status: 'active', createdAt: '2026-09-01', kurumId: 'k1', authUserId: uid } }
    : { role: 'teacher', user: { id: 't1', auth_user_id: uid, name: 'Deneme Öğretmen', username: 'deneme', email: 'ornek@ornek.local', branch: 'Matematik', role: 'teacher', status: 'approved', isAdmin: rol === 'sistem' || rol === 'kurum', kurumId: rol === 'sistem' ? null : 'k1', createdAt: '2026-09-01T00:00:00Z' } };
  return { ogr, sess, kisi };
};

// ---- bilinen (kabul edilmiş) bulgular: { "rol/sayfa/gorunum": ["kural-id", ...] }
const BILINEN_YOLU = path.join(KOK, 'scripts/erisilebilirlik/bilinen.json');
const BILINEN = fs.existsSync(BILINEN_YOLU) ? JSON.parse(fs.readFileSync(BILINEN_YOLU, 'utf8')).bulgular || {} : {};

async function main() {
  let pw;
  try {
    pw = require(modul('playwright-core'));
  } catch {
    console.error('playwright-core yüklü değil: npm install çalıştırın.');
    process.exit(2);
  }
  const AXE = fs.readFileSync(modul('axe-core/axe.min.js'), 'utf8');

  // 1) sahte sunucu
  const sahtePort = await bosPort();
  calistir(process.execPath, ['scripts/erisilebilirlik/sahte-sunucu.mjs'], { SAHTE_PORT: String(sahtePort) });
  await hazirOl(`http://127.0.0.1:${sahtePort}/__istek`);
  const sahte = `http://127.0.0.1:${sahtePort}`;

  // 2) sahte adresle derleme (canlı anahtar kullanılmaz)
  const dist = HAZIR ? path.resolve(KOK, String(HAZIR)) : path.join(KOK, 'node_modules/.erisilebilirlik-derleme');
  if (!HAZIR) {
    console.log('Derleniyor (sahte adresle)…');
    await bekle(calistir(process.execPath, [path.join(KOK, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { VITE_SUPABASE_URL: sahte, VITE_SUPABASE_ANON_KEY: 'sahte-anahtar' }, false));
  }
  const onPort = await bosPort();
  calistir(process.execPath, [path.join(KOK, 'node_modules/vite/bin/vite.js'), 'preview', '--outDir', dist, '--port', String(onPort), '--strictPort', '--host', '127.0.0.1']);
  const site = `http://127.0.0.1:${onPort}`;
  await hazirOl(site);

  // 3) tarayıcı
  let browser;
  if (MOTOR === 'webkit')
    browser = await pw.webkit.launch().catch((e) => {
      throw new Error('Safari motoru yüklü değil. Bir kez çalıştırın: npx playwright-core install webkit (' + String(e?.message || e).split('\n')[0] + ')');
    });
  else {
    browser = await pw.chromium.launch({ channel: 'chrome' }).catch(() => null);
    if (!browser && process.env.CHROME_YOLU) browser = await pw.chromium.launch({ executablePath: process.env.CHROME_YOLU });
    if (!browser) browser = await pw.chromium.launch(); // Chrome yoksa bir kez: npx playwright-core install chromium
  }

  const gorunumler = [['masa-acik', 'light'], ...(KOYU ? [['masa-koyu', 'dark']] : [])];
  const yeni = [];
  const kabul = [];
  let sayi = 0;
  for (const rol of ROLLER) {
    await fetch(`${sahte}/__rol?r=${rol}`);
    const { ogr, sess, kisi } = oturum(rol);
    for (const [g, tema] of gorunumler) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: tema, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' });
      await ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (r) => r.abort()); // dışarıya istek çıkmaz
      await ctx.addInitScript(
        ({ sess, kisi, tema }) => {
          localStorage.setItem('bilir_acik_kal_v1', JSON.stringify({ son: Date.now() + 864e6 }));
          localStorage.setItem('sb-127-auth-token', JSON.stringify(sess));
          localStorage.setItem('edu_ui_theme', tema);
          sessionStorage.setItem('edu_sys_last_activity_ts', String(Date.now()));
          if (!sessionStorage.getItem('edu_sys_auth_session_v6')) sessionStorage.setItem('edu_sys_auth_session_v6', JSON.stringify(kisi));
          sessionStorage.setItem('edu_hesap_secildi_v1', '1');
        },
        { sess, kisi, tema }
      );
      const page = await ctx.newPage();
      for (const s of sayfalar(rol)) {
        const anahtar = `${rol}/${s.ad}/${g}`;
        const yol = ogr ? `#/student/${s.tab === 'home' ? '' : s.tab}` : `#/teacher/${s.tab}`;
        try {
          await page.goto(`${site}/${yol}`, { waitUntil: 'load' });
          if (s.an) {
            await page.evaluate(([k, v]) => {
              const st = history.state || {};
              history.replaceState({ ...st, __ui: { ...(st.__ui || {}), [k]: v } }, '', location.href);
            }, [s.an, s.a]);
            await page.reload({ waitUntil: 'load' });
          }
          await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {}); // geç gelen veriler de görünsün
          await page.waitForTimeout(600);
          await page.waitForFunction(() => !/Yükleniyor/.test(document.body.innerText.slice(0, 400)), null, { timeout: 8000 }).catch(() => {});
          await page.waitForTimeout(400);
          await page.evaluate(AXE);
          const ihlal = await page.evaluate(async () => {
            const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } });
            return r.violations.map((v) => ({ id: v.id, etki: v.impact, aciklama: v.help, ornek: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) , adet: v.nodes.length }));
          });
          sayi++;
          const izinli = new Set(BILINEN[anahtar] || []);
          for (const v of ihlal) (izinli.has(v.id) ? kabul : yeni).push({ anahtar, ...v });
          process.stdout.write(ihlal.some((v) => !izinli.has(v.id)) ? 'x' : '.');
        } catch (e) {
          yeni.push({ anahtar, id: 'sayfa-acilmadi', etki: 'serious', aciklama: String(e?.message || e).slice(0, 160), ornek: [], adet: 1 });
          process.stdout.write('!');
        }
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log(`\n${sayi} sayfa tarandı (${MOTOR}). Kabul edilmiş bilinen bulgu: ${kabul.length}.`);
  if (yeni.length) {
    console.error(`Erişilebilirlik denetimi: ${yeni.length} yeni sorun`);
    for (const v of yeni) console.error(`  ${v.anahtar}  [${v.etki}] ${v.id}: ${v.aciklama} (${v.adet} öğe)${v.ornek.length ? '\n      ' + v.ornek.join('\n      ') : ''}`);
    process.exitCode = 1;
  } else console.log('Erişilebilirlik denetimi geçti.');
}

main()
  .catch((e) => {
    console.error('Denetim çalışamadı:', e?.message || e);
    process.exitCode = 2;
  })
  .finally(kapat);
