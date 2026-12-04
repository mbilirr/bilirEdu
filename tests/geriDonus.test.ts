import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import * as g from '../api/_geriDonus.js';

// Aşama 511: geri dönen e-posta çözümleyici ve IMAP okuyucu (ağ yok; sahte bağlantı).
const CRLF = (s: string) => s.replace(/\r?\n/g, '\r\n');
const MID = '0123456789abcdef0123456789abcdef@gmail.com';

const GMAIL_KUTU_DOLU = CRLF(`Delivered-To: kurum@gmail.com
Return-Path: <>
From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>
To: kurum@gmail.com
X-Failed-Recipients: ebru.hoca@example.com
Subject: Delivery Status Notification (Failure)
Message-ID: <kendi-kimligi@mx.google.com>
Date: Thu, 04 Dec 2026 07:12:44 -0800 (PST)
References: <${MID}>
In-Reply-To: <${MID}>
MIME-Version: 1.0
Content-Type: multipart/report; boundary="000000000000aaa"; report-type=delivery-status

--000000000000aaa
Content-Type: multipart/related; boundary="000000000000bbb"

--000000000000bbb
Content-Type: text/html; charset="UTF-8"
Content-Transfer-Encoding: quoted-printable

<html><body><h2>Message not delivered</h2><p>The recipient's inbox is full.</p></body></html>
--000000000000bbb--

--000000000000aaa
Content-Type: message/delivery-status

Reporting-MTA: dns; googlemail.com
Arrival-Date: Thu, 04 Dec 2026 07:12:40 -0800 (PST)

Final-Recipient: rfc822; ebru.hoca@example.com
Action: failed
Status: 5.2.2
Remote-MTA: dns; mx.example.com. (1.2.3.4, the server for the domain example.com.)
Diagnostic-Code: smtp; 552-5.2.2 The email account that you tried to reach is over quota.
 Please direct the recipient to https://support.google.com/mail/?p=OverQuotaPerm
Last-Attempt-Date: Thu, 04 Dec 2026 07:12:44 -0800 (PST)

--000000000000aaa
Content-Type: message/rfc822

From: "Kurum" <kurum@gmail.com>
To: "Ebru Hoca" <ebru.hoca@example.com>
Subject: =?UTF-8?B?RXTDvHQ=?=
Message-ID: <${MID}>
MIME-Version: 1.0
Content-Type: text/plain; charset=UTF-8

Merhaba
--000000000000aaa--
`);

test('Gmail "posta kutusu dolu": alıcı, neden, kimlik, tarih', () => {
  const r = g.geriDonusCoz(GMAIL_KUTU_DOLU);
  assert.ok(r);
  assert.equal(r.alicilar.length, 1);
  assert.equal(r.alicilar[0].alici, 'ebru.hoca@example.com');
  assert.equal(r.alicilar[0].tur, 'kutu_dolu');
  assert.match(r.alicilar[0].detay, /552-5\.2\.2/);
  assert.deepEqual(r.mid, [MID]); // geri dönüşün kendi kimliği alınmaz
  assert.equal(r.tarih, '2026-12-04T15:12:44.000Z');
});

const ADRES_YOK = CRLF(`From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>
Subject: Delivery Status Notification (Failure)
Date: Fri, 05 Dec 2026 09:00:00 +0300
MIME-Version: 1.0
Content-Type: multipart/report; boundary="b1"; report-type=delivery-status

--b1
Content-Type: text/plain; charset=UTF-8
Content-Transfer-Encoding: base64

${Buffer.from("Address not found. Your message wasn't delivered to veli@ornek.com.tr because the address couldn't be found.").toString('base64')}
--b1
Content-Type: message/delivery-status

Reporting-MTA: dns; googlemail.com

Final-Recipient: rfc822; Veli@Ornek.com.tr
Action: failed
Status: 5.1.1
Diagnostic-Code: smtp; 550 5.1.1 <veli@ornek.com.tr>: Recipient address rejected: User unknown

--b1
Content-Type: text/rfc822-headers

From: kurum@gmail.com
To: veli@ornek.com.tr
Message-ID: <ffffffffffffffffffffffffffffffff@gmail.com>
--b1--
`);

test('adres yok: rapor + başlık parçası, adres küçük harfe', () => {
  const r = g.geriDonusCoz(ADRES_YOK);
  assert.ok(r);
  assert.equal(r.alicilar[0].alici, 'veli@ornek.com.tr');
  assert.equal(r.alicilar[0].tur, 'adres_yok');
  assert.deepEqual(r.mid, ['ffffffffffffffffffffffffffffffff@gmail.com']);
});

test('yalnız "gecikiyor" uyarısı geri dönüş sayılmaz', () => {
  const r = g.geriDonusCoz(
    CRLF(`From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>
Subject: Delivery Status Notification (Delay)
Content-Type: multipart/report; boundary="d"

--d
Content-Type: message/delivery-status

Reporting-MTA: dns; googlemail.com

Final-Recipient: rfc822; x@example.com
Action: delayed
Status: 4.4.1
--d--
`)
  );
  assert.equal(r, null);
});

test('raporsuz eski geri dönüş: konu + özgün iletinin alıcısı', () => {
  const r = g.geriDonusCoz(
    CRLF(`From: MAILER-DAEMON@mail.example.org (Mail Delivery System)
Subject: Undelivered Mail Returned to Sender
Content-Type: multipart/mixed; boundary="m"

--m
Content-Type: text/plain

<ogrenci@example.org>: host mx.example.org said: 550 Mailbox not found
--m
Content-Type: message/rfc822

To: ogrenci@example.org
Message-ID: <aaaa@gmail.com>
Subject: x

y
--m--
`)
  );
  assert.ok(r);
  assert.equal(r.alicilar[0].alici, 'ogrenci@example.org');
  assert.equal(r.alicilar[0].tur, 'adres_yok');
  assert.deepEqual(r.mid, ['aaaa@gmail.com']);
});

test('geri dönüş olmayan ileti (postmaster bilgi yazısı) atlanır', () => {
  assert.equal(g.geriDonusCoz(CRLF('From: postmaster@example.com\nSubject: Hoş geldiniz\n\nMerhaba')), null);
});

test('neden türleri', () => {
  assert.equal(g.geriDonusTuru('550 5.2.1 The email account that you tried to reach is disabled'), 'hesap_kapali');
  assert.equal(g.geriDonusTuru("DNS Error: Domain name not found"), 'alan_yok');
  assert.equal(g.geriDonusTuru("The domain okul.k12.tr couldn't be found"), 'alan_yok');
  assert.equal(g.geriDonusTuru('550 5.7.1 Message rejected as spam'), 'reddedildi');
  assert.equal(g.geriDonusTuru('452 4.2.2 Mailbox full'), 'kutu_dolu');
  assert.equal(g.geriDonusTuru('bilinmeyen bir şey'), 'diger');
});

test('IMAP tarih biçimi', () => {
  assert.equal(g.imapTarih(new Date(Date.UTC(2026, 11, 4))), '4-Dec-2026');
});

// Sahte bağlantı: komut yazıldıkça sunucu cevabı okuyucuya beslenir (literal {n} dahil)
function sahte(cevap: (tag: string, komut: string) => string) {
  const c = new g.ImapOkuyucu();
  c.sock = {
    write(line: string) {
      const m = /^(\S+) (.*)\r\n$/.exec(line);
      const out = Buffer.from(cevap(m![1], m![2]), 'latin1');
      // parça parça gelir: literal sınırında bölünse de doğru okunmalı
      setImmediate(() => {
        for (let i = 0; i < out.length; i += 7) {
          const p = out.subarray(i, i + 7);
          c.buf = c.buf.length ? Buffer.concat([c.buf, p]) : p;
          c.pump();
        }
      });
    },
    end() {},
  };
  return c;
}

test('IMAP okuyucu: EXAMINE, SEARCH, FETCH literal, NO cevabı', async () => {
  const govde = 'Subject: a\r\n\r\nÇ gövde';
  const bayt = Buffer.byteLength(govde, 'utf8');
  const c = sahte((tag, komut) => {
    if (komut.startsWith('LOGIN')) return komut.includes('yanlis') ? `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials\r\n` : `${tag} OK giris\r\n`;
    if (komut.startsWith('EXAMINE')) return `* 3 EXISTS\r\n* OK [UIDVALIDITY 77] x\r\n* OK [UIDNEXT 120] y\r\n${tag} OK [READ-ONLY] tamam\r\n`;
    if (komut.startsWith('UID SEARCH')) return `* SEARCH 101 118\r\n${tag} OK bitti\r\n`;
    if (komut.startsWith('UID FETCH')) return `* 2 FETCH (UID 118 BODY[]<0> {${bayt}}\r\n${Buffer.from(govde, 'utf8').toString('latin1')})\r\n${tag} OK bitti\r\n`;
    return `${tag} OK\r\n`;
  });
  await c.login('kurum@gmail.com', 'abcdabcdabcdabcd');
  assert.deepEqual(await c.inbox(), { uidvalidity: 77, uidnext: 120 });
  assert.deepEqual(await c.uidSearch(`UID 101:119 ${g.GERI_DONUS_KIMDEN}`), [101, 118]);
  const f = await c.uidFetch([118]);
  assert.equal(f.length, 1);
  assert.equal(f[0].uid, 118);
  assert.equal(Buffer.from(f[0].raw, 'latin1').toString('utf8'), govde);
  await assert.rejects(() => c.login('kurum@gmail.com', 'yanlis'), (e: any) => e.auth === true && /girilemedi/.test(e.message));
});
