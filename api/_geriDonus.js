// ============================================================================
// Aşama 511: GERİ DÖNEN (İLETİLEMEYEN) E-POSTA — IMAP okuyucu + geri dönüş iletisi çözümleyici
// Adı "_" ile başladığı için Vercel bunu ayrı bir adres olarak yayınlamaz; yalnız api/mail.js içe aktarır.
//
// Neden IMAP: e-postalar Gmail SMTP ile gider. Gmail iletiyi kabul eder, alıcının sunucusu SONRA reddederse
// (posta kutusu dolu, adres yok…) bunu yalnız gönderen Gmail kutusuna düşen "Mail Delivery Subsystem" iletisiyle
// bildirir; Gmail'in başka bir bildirim yolu (webhook) yoktur. Kutu, gönderimde kullanılan AYNI uygulama şifresiyle
// IMAP'ten (imap.gmail.com:993) yalnız okunur: iletiler "okundu" yapılmaz, silinmez, taşınmaz (BODY.PEEK).
// Ek paket gerekmez (Node.js'in kendi TLS bağlantısı).
// ============================================================================
import tls from 'node:tls';

const IMAP_TIMEOUT_MS = 10000;
const GOVDE_SINIRI = 98304; // bir geri dönüş iletisinin ilk 96 KB'ı okunur (başlıklar + rapor yeter)

// ----------------------------------------------------------------------------- IMAP istemcisi (yalnız okuma)
export class ImapOkuyucu {
  constructor({ host = 'imap.gmail.com', port = 993, insecure = false, timeoutMs = IMAP_TIMEOUT_MS } = {}) {
    this.opts = { host, port, insecure, timeoutMs };
    this.buf = Buffer.alloc(0);
    this.need = 0;
    this.item = null;
    this.cur = null;
    this.greet = null;
    this.seq = 0;
    this.closedError = null;
  }
  connect() {
    const { host, port, insecure, timeoutMs } = this.opts;
    return new Promise((resolve, reject) => {
      this.greet = { resolve, reject };
      const sock = tls.connect({ host, port, servername: host, rejectUnauthorized: !insecure });
      this.sock = sock;
      sock.setTimeout(timeoutMs, () => sock.destroy(new Error('Posta kutusu zaman aşımına uğradı')));
      sock.on('data', (d) => {
        this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
        this.pump();
      });
      const bitir = (err) => {
        if (!this.closedError) this.closedError = err || new Error('Posta kutusu bağlantıyı kapattı');
        if (this.greet) {
          const g = this.greet;
          this.greet = null;
          g.reject(this.closedError);
        }
        if (this.cur) {
          const c = this.cur;
          this.cur = null;
          c.reject(this.closedError);
        }
      };
      sock.on('error', bitir);
      sock.on('close', () => bitir(null));
    });
  }
  pump() {
    for (;;) {
      if (this.need > 0) {
        if (this.buf.length < this.need) return;
        this.item.lits.push(this.buf.subarray(0, this.need));
        this.buf = this.buf.subarray(this.need);
        this.need = 0;
        continue;
      }
      const idx = this.buf.indexOf('\r\n');
      if (idx < 0) return;
      const line = this.buf.subarray(0, idx).toString('latin1');
      this.buf = this.buf.subarray(idx + 2);
      if (!this.item) this.item = { text: '', lits: [] };
      this.item.text += line;
      const m = /\{(\d+)\}$/.exec(line);
      if (m) {
        this.need = Number(m[1]);
        if (this.need === 0) this.item.lits.push(Buffer.alloc(0));
        continue;
      }
      const it = this.item;
      this.item = null;
      this.onItem(it);
    }
  }
  onItem(it) {
    if (this.greet) {
      const g = this.greet;
      this.greet = null;
      if (/^\* (OK|PREAUTH)/i.test(it.text)) g.resolve();
      else g.reject(new Error(`Posta kutusu bağlantıyı reddetti: ${it.text.slice(0, 160)}`));
      return;
    }
    const c = this.cur;
    if (!c) return;
    if (it.text.startsWith(`${c.tag} `)) {
      this.cur = null;
      const rest = it.text.slice(c.tag.length + 1);
      if (/^OK/i.test(rest)) c.resolve(c.items);
      else {
        const err = new Error(rest.replace(/^(NO|BAD)\s*/i, '').slice(0, 200) || 'Posta kutusu komutu reddetti');
        err.imapNo = /^NO/i.test(rest);
        c.reject(err);
      }
      return;
    }
    if (it.text.startsWith('+')) return; // devam isteği (kullanılmıyor)
    c.items.push(it);
  }
  command(text) {
    if (this.closedError) return Promise.reject(this.closedError);
    const tag = `B${++this.seq}`;
    return new Promise((resolve, reject) => {
      this.cur = { tag, items: [], resolve, reject };
      this.sock.write(`${tag} ${text}\r\n`);
    });
  }
  async login(user, pass) {
    const q = (s) => `"${String(s).replace(/[\\"]/g, (c) => `\\${c}`)}"`;
    try {
      await this.command(`LOGIN ${q(user)} ${q(pass)}`);
    } catch (err) {
      const e2 = new Error(err.imapNo ? `Posta kutusuna girilemedi (IMAP): ${err.message}` : err.message);
      e2.auth = !!err.imapNo;
      throw e2;
    }
  }
  /** Gelen kutusunu yalnız okuma için açar: { uidvalidity, uidnext } */
  async inbox() {
    const items = await this.command('EXAMINE INBOX');
    let uidvalidity = null;
    let uidnext = null;
    for (const it of items) {
      const v = /\[UIDVALIDITY (\d+)\]/i.exec(it.text);
      if (v) uidvalidity = Number(v[1]);
      const n = /\[UIDNEXT (\d+)\]/i.exec(it.text);
      if (n) uidnext = Number(n[1]);
    }
    return { uidvalidity, uidnext };
  }
  async uidSearch(criteria) {
    const items = await this.command(`UID SEARCH ${criteria}`);
    const out = [];
    for (const it of items) {
      const m = /^\* SEARCH\b(.*)$/i.exec(it.text);
      if (m) for (const x of m[1].trim().split(/\s+/)) if (/^\d+$/.test(x)) out.push(Number(x));
    }
    return out;
  }
  /** İletilerin ilk GOVDE_SINIRI baytı (okundu işareti konmaz): [{ uid, raw }] */
  async uidFetch(uids) {
    if (!uids.length) return [];
    const items = await this.command(`UID FETCH ${uids.join(',')} (UID BODY.PEEK[]<0.${GOVDE_SINIRI}>)`);
    const out = [];
    for (const it of items) {
      if (!/^\* \d+ FETCH/i.test(it.text)) continue;
      const u = /\bUID (\d+)/i.exec(it.text);
      if (!u || !it.lits.length) continue;
      out.push({ uid: Number(u[1]), raw: it.lits[0].toString('latin1') });
    }
    return out;
  }
  async logout() {
    try {
      if (!this.closedError) await Promise.race([this.command('LOGOUT'), new Promise((r) => setTimeout(r, 1500))]);
    } catch {}
    try {
      this.sock.end();
    } catch {}
  }
}

// ----------------------------------------------------------------------------- IMAP tarih / arama
const AYLAR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function imapTarih(d) {
  return `${d.getUTCDate()}-${AYLAR[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
}
/** Geri dönüş göndericileri: Gmail "mailer-daemon@googlemail.com", diğer sunucular çoğunlukla "postmaster@…" */
export const GERI_DONUS_KIMDEN = 'OR FROM "mailer-daemon" FROM "postmaster"';

// ----------------------------------------------------------------------------- MIME çözümleme (yalnız gereken kadar)
function basGovde(raw) {
  const m = /\r?\n\r?\n/.exec(raw);
  if (!m) return { head: raw, body: '' };
  return { head: raw.slice(0, m.index), body: raw.slice(m.index + m[0].length) };
}
export function basliklar(text) {
  const out = new Map();
  const unfolded = String(text || '').replace(/\r?\n[ \t]+/g, ' ');
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    if (!/^[\x21-\x7e]+$/.test(k)) continue;
    const v = line.slice(i + 1).trim();
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(v);
  }
  return out;
}
const ilk = (h, k) => (h.get(k) || [])[0] || '';
const utf8 = (latin1) => Buffer.from(latin1, 'latin1').toString('utf8');
function qpCoz(s) {
  const bytes = s.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return utf8(bytes);
}
function govdeCoz(body, cte) {
  const t = String(cte || '').toLowerCase();
  if (t.includes('base64')) {
    try {
      return Buffer.from(body.replace(/[^A-Za-z0-9+/=]/g, ''), 'base64').toString('utf8');
    } catch {
      return '';
    }
  }
  if (t.includes('quoted-printable')) return qpCoz(body);
  return utf8(body);
}
/** =?UTF-8?B?...?= / =?UTF-8?Q?...?= başlık kodlaması */
export function kelimeCoz(s) {
  return String(s || '').replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs, enc, txt) => {
    try {
      const buf = /b/i.test(enc)
        ? Buffer.from(txt, 'base64')
        : Buffer.from(txt.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (__, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');
      return /utf-?8/i.test(cs) ? buf.toString('utf8') : buf.toString('latin1');
    } catch {
      return txt;
    }
  });
}
function parcala(raw, depth, out) {
  if (depth > 5) return;
  const { head, body } = basGovde(raw);
  const h = basliklar(head);
  const ct = ilk(h, 'content-type').toLowerCase();
  const tur = ct.split(';')[0].trim() || 'text/plain';
  const cte = ilk(h, 'content-transfer-encoding');
  if (tur.startsWith('multipart/')) {
    const b = /boundary="?([^";]+)"?/i.exec(ilk(h, 'content-type'));
    if (!b) return;
    const sinir = `--${b[1]}`;
    const parcalar = body.split(sinir);
    for (let i = 1; i < parcalar.length; i++) {
      const p = parcalar[i];
      if (p.startsWith('--')) break;
      parcala(p.replace(/^\r?\n/, ''), depth + 1, out);
    }
    return;
  }
  if (tur === 'message/rfc822' || tur === 'message/global') {
    out.ic.push(basliklar(basGovde(govdeCoz(body, cte)).head));
    return;
  }
  if (tur === 'text/rfc822-headers' || tur === 'message/global-headers') {
    out.ic.push(basliklar(govdeCoz(body, cte)));
    return;
  }
  if (tur === 'message/delivery-status' || tur === 'message/global-delivery-status') {
    out.dsn.push(govdeCoz(body, cte));
    return;
  }
  if (tur === 'text/plain' || tur === 'text/html') {
    let t = govdeCoz(body, cte);
    if (tur === 'text/html') t = t.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
    out.metin.push(t.replace(/\s+/g, ' ').slice(0, 4000));
  }
}
const KIMLIK_RE = /<([^<>\s]+@[^<>\s]+)>/g;
const kimlikler = (v) => Array.from(String(v || '').matchAll(KIMLIK_RE), (m) => m[1]);
const ADRES_RE = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const adres = (v) => {
  const m = ADRES_RE.exec(String(v || '').replace(/^rfc822;\s*/i, ''));
  return m ? m[0].toLowerCase() : '';
};

const HATA_KONU_RE = /undeliver|not (been )?delivered|delivery (status notification )?\(?fail|failure notice|returned mail|mail delivery failed|delivery has failed|could not be delivered|teslim edilemedi|iletilemedi|ulaştırılamadı|unzustellbar|non remis/i;
const GECIKME_RE = /\(delay\)|delivery delayed|delayed mail|warning: could not send|gecikme/i;

/**
 * Bir geri dönüş iletisini çözer. Geri dönüş değilse ya da yalnız "gecikiyor" uyarısıysa null.
 * Dönen: { alicilar: [{ alici, status, detay }], mid: [...], tarih, tur, detay }
 */
export function geriDonusCoz(raw) {
  const out = { ic: [], dsn: [], metin: [] };
  parcala(String(raw || ''), 0, out);
  const { head } = basGovde(String(raw || ''));
  const ust = basliklar(head);
  const konu = kelimeCoz(ilk(ust, 'subject'));

  // 1) Teslim raporu (RFC 3464): alıcı başına Action / Status / Diagnostic-Code
  const raporlu = [];
  let gecikmeVar = false;
  for (const d of out.dsn) {
    for (const blok of d.split(/\r?\n\s*\r?\n/)) {
      const h = basliklar(blok);
      const alici = adres(ilk(h, 'final-recipient') || ilk(h, 'original-recipient'));
      if (!alici) continue;
      const action = ilk(h, 'action').toLowerCase();
      const status = ilk(h, 'status');
      if (action.startsWith('delayed') || /^4\./.test(status)) {
        gecikmeVar = true;
        if (!action.startsWith('failed')) continue;
      }
      if (action && !action.startsWith('failed')) continue; // delivered / relayed / expanded
      raporlu.push({ alici, status, detay: ilk(h, 'diagnostic-code').replace(/^smtp;\s*/i, '') });
    }
  }
  let alicilar = raporlu;
  // 2) Gmail'in kendi başlığı
  if (!alicilar.length) {
    const xf = (ust.get('x-failed-recipients') || []).join(',');
    alicilar = xf
      .split(',')
      .map((x) => adres(x))
      .filter(Boolean)
      .map((alici) => ({ alici, status: '', detay: '' }));
  }
  // 3) Raporsuz geri dönüş (eski sunucular): konu "teslim edilemedi" diyorsa özgün iletinin alıcısı
  if (!alicilar.length) {
    if (gecikmeVar || GECIKME_RE.test(konu) || !HATA_KONU_RE.test(konu)) return null;
    const to = out.ic.map((h) => adres(ilk(h, 'to'))).find(Boolean);
    if (!to) return null;
    alicilar = [{ alici: to, status: '', detay: '' }];
  }
  // tekil alıcılar
  const gor = new Set();
  alicilar = alicilar.filter((a) => (gor.has(a.alici) ? false : (gor.add(a.alici), true)));

  const mid = new Set();
  for (const h of out.ic) for (const k of kimlikler(ilk(h, 'message-id'))) mid.add(k);
  for (const k of kimlikler(ilk(ust, 'in-reply-to'))) mid.add(k);
  for (const k of kimlikler((ust.get('references') || []).join(' '))) mid.add(k);
  for (const k of kimlikler(ilk(ust, 'message-id'))) mid.delete(k); // geri dönüş iletisinin kendi kimliği değil

  const t = Date.parse(ilk(ust, 'date'));
  const metin = out.metin.join(' ').slice(0, 4000);
  return {
    alicilar: alicilar.map((a) => {
      const ham = `${a.status} ${a.detay}`.trim();
      const tur = geriDonusTuru(`${ham} ${ham ? '' : metin} ${ham ? '' : konu}`);
      return { alici: a.alici, tur, detay: kisaDetay(a.detay || a.status || metinOzeti(metin)) };
    }),
    mid: Array.from(mid).slice(0, 10),
    tarih: Number.isFinite(t) ? new Date(t).toISOString() : null,
  };
}

/** Sunucunun cevabından neden türü (ekranda Türkçesi src/lib/gonderimOlaylari.ts'te) */
export function geriDonusTuru(s) {
  const t = String(s || '');
  if (/\b[45]\.2\.2\b|quota|mailbox (is )?full|over ?quota|storage (space|limit|quota)|out of storage|insufficient (system )?storage|(gelen|posta) kutusu dolu/i.test(t)) return 'kutu_dolu';
  if (/\b5\.2\.1\b|account (is |has been )?(disabled|inactive|suspended|closed|deactivated)|user (account )?(is )?(disabled|inactive|suspended)|hesap (devre dışı|kapatıl)/i.test(t)) return 'hesap_kapali';
  if (/\b5\.1\.2\b|\b5\.4\.4\b|domain (name )?(not found|does not exist)|host or domain name not found|domain \S+ (couldn.t|could not) be found|\bno mx\b|nxdomain|unrouteable/i.test(t)) return 'alan_yok';
  if (/\b5\.1\.[01]\b|user unknown|unknown user|does ?n[o']t exist|no such (user|mailbox|recipient)|address not found|address couldn.t be found|recipient (address )?rejected|invalid recipient|unknown recipient|mailbox not found|mailbox unavailable|adres bulunamad/i.test(t)) return 'adres_yok';
  if (/\b5\.7\.\d+\b|spam|blocked|blacklist|block ?list|\bpolicy\b|not authori[sz]ed|dmarc|\bspf\b|rejected/i.test(t)) return 'reddedildi';
  return 'diger';
}
function metinOzeti(metin) {
  const m = /(The response (from the remote server )?was:?|Technical details[^:]*:)\s*(.{10,200})/i.exec(metin);
  return m ? m[3] : '';
}
function kisaDetay(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 300);
}
