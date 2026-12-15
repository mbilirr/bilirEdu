// Aşama 717: son teslim dakika sonu (B12-05), tarih değişince yeniden değerlendirme (B5-02), işaret kaldırma (B3-04),
// kontrol kilidi (B3-03), "Kontrolü bitir" onayı (B3-07), ödev düzenleme çakışması (B18-04), örtüşmeli teslim okuması
// (B18-05), bildirim kutusu (B14-02 / B5-05). Ağ yok: fetch ve oturum taklit edilir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function load(u, c, n) {
      const r = await n(u, c);
      if (r.source && /\\/src\\//.test(u)) r.source = String(r.source).replace(/import\\.meta\\.env/g, '({})');
      return r;
    }`)
);

// tarayıcı depolaması taklidi
const depo = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (depo.has(k) ? depo.get(k)! : null),
  setItem: (k: string, v: string) => void depo.set(k, String(v)),
  removeItem: (k: string) => void depo.delete(k),
};

const { sonTeslimAni, sonTeslimMs, istanbulTarih } = await import('../src/lib/sonTeslim');
const { homeworkStateFor } = await import('../src/components/Student/StudentHomeUtils');
const { supabase } = await import('../src/lib/supabase');
const kutu = await import('../src/lib/bildirimKutusu');

const oku = (p: string) => readFileSync(p, 'utf8');

test('saniyesiz son teslim o dakikanın sonuna kadar sürer; takvim / yazı aynı kalır', () => {
  assert.equal(sonTeslimAni('2026-12-15T23:59')!.toISOString(), '2026-12-15T20:59:59.999Z');
  assert.equal(sonTeslimAni('2026-12-15')!.toISOString(), '2026-12-15T20:59:59.999Z');
  assert.equal(sonTeslimAni('2026-12-15T14:30:00')!.toISOString(), '2026-12-15T11:30:00.000Z');
  assert.equal(sonTeslimAni('2026-12-15T11:30:00Z')!.toISOString(), '2026-12-15T11:30:00.000Z');
  assert.equal(sonTeslimAni(''), null);
  assert.equal(istanbulTarih('2026-12-15T23:59')!.toISOString(), '2026-12-15T20:59:00.000Z', 'takvim saati değişmez');
  assert.equal(sonTeslimMs('2026-12-15T23:59'), Date.parse('2026-12-15T20:59:59.999Z'));
  const hw: any = { id: 'h', dueDate: '2026-12-15T23:59' };
  assert.equal(homeworkStateFor(hw, undefined, Date.parse('2026-12-15T20:59:30Z')), 'open', '23:59:30 henüz süre içinde');
  assert.equal(homeworkStateFor(hw, undefined, Date.parse('2026-12-15T21:00:00Z')), 'overdue');
});

test('kontrol ekranı: kilit, ikinci dokunuşla kaldırma, bitirme onayı', () => {
  const s = oku('src/components/Teacher/odevler/OdevKontrol.tsx');
  assert.ok(s.includes('if (kilit.current.has(anahtar)) return;'), 'B3-03 kilit');
  assert.ok(s.includes("sub?.checkStatus === d ? isaretle(hw, std.id, null)"), 'B3-04 kaldırma');
  assert.ok(s.includes('Yine de kontrol bitirilsin mi?') && s.includes('setBitirOnay(hw.id)'), 'B3-07 onay');
  const v = oku('src/services/veri/odevEtut.ts');
  assert.ok(v.includes("d: d ?? 'temizle'"), 'sunucuya temizle gider');
});

test('ödev düzenleme: yalnız değişen sütun ve sürüm denetimi; tarih değişince teslimler yenilenir', () => {
  const v = oku('src/services/veri/odevEtut.ts');
  const bas = v.indexOf('public async updateHomework(');
  const g = v.slice(bas, v.indexOf('public async setHomeworkKontrolBitti(', bas));
  assert.ok(g.includes(".update(yazilacak)") && !g.includes('.update(row)'), 'bütün satır yazılmaz');
  assert.ok(g.includes("q.eq('updated_at', surum)"), 'sürüm denetimi');
  assert.ok(g.includes("code: 'CAKISMA'") && g.includes('syncHomeworksFromSupabase(true)'), 'çakışmada son hâl getirilir');
  assert.ok(g.includes('refreshSubmissionsForHomework(id)'), 'B5-02 ekran yenilenir');
  const e = oku('src/services/veri/esitleme.ts');
  assert.ok(e.includes('isaretMs - 15000') && e.includes('let mark = isaret;'), 'B18-05 örtüşmeli okuma, işaret geri gitmez');
});

test('bildirim kutusu: yolda kalan bildirim bekler, bağlantı gelince gider; sunucu yanıt verince silinir', async () => {
  let hesap = 'u1';
  (supabase as any).auth.getSession = async () => ({ data: { session: { user: { id: hesap }, access_token: 't' } } });
  const giden: string[] = [];
  let ag = false;
  (globalThis as any).fetch = async (url: string, init: any) => {
    giden.push(`${url} ${init.body}`);
    if (!ag) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify({ ok: true, sent: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  await kutu.bildirimGonder('push', 'homework-created', { homeworkId: 'hw1' });
  const r = await kutu.bildirimGonder('mail', 'homework-created', { homeworkId: 'hw1' });
  assert.equal(r.gecici, true, 'e-posta sonucu "yeniden denenecek" der');
  assert.equal(kutu.bekleyenBildirimSayisi(), 2);
  ag = true;
  await kutu.bildirimKutusunuBosalt();
  assert.equal(kutu.bekleyenBildirimSayisi(), 0);
  assert.equal(giden.filter((x) => x.startsWith('/api/push')).length, 2);
  assert.equal(giden.filter((x) => x.startsWith('/api/mail')).length, 2);

  // kalıcı hata (403) yeniden denenmez
  (globalThis as any).fetch = async () => new Response(JSON.stringify({ ok: false, error: 'yetki' }), { status: 403 });
  await kutu.bildirimGonder('push', 'homework-due-changed', { homeworkId: 'hw2', due: '2026-12-20T23:59' });
  assert.equal(kutu.bekleyenBildirimSayisi(), 0);

  // başka hesabın bekleyen bildirimi bu oturumda gönderilmez
  (globalThis as any).fetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  await kutu.bildirimGonder('push', 'homework-created', { homeworkId: 'hw3' });
  assert.equal(kutu.bekleyenBildirimSayisi(), 1);
  hesap = 'u2';
  let sayi = 0;
  (globalThis as any).fetch = async () => {
    sayi++;
    return new Response('{}', { status: 200 });
  };
  await kutu.bildirimKutusunuBosalt();
  assert.equal(sayi, 0);
  assert.equal(kutu.bekleyenBildirimSayisi(), 1);

  // 12 saatten eski kayıt bırakılır
  const l = JSON.parse(depo.get('biliredu.bildirimKutusu.v1')!);
  l[0].at = Date.now() - 13 * 3600000;
  depo.set('biliredu.bildirimKutusu.v1', JSON.stringify(l));
  hesap = 'u1';
  await kutu.bildirimKutusunuBosalt();
  assert.equal(kutu.bekleyenBildirimSayisi(), 0);
  assert.equal(sayi, 0);
});

test('yeni ödev bildirimleri kutudan gider', () => {
  const v = oku('src/services/veri/odevEtut.ts');
  assert.ok(v.includes("bildirimGonder('push', 'homework-created'") && v.includes("bildirimGonder('push', 'homework-due-changed'"));
  assert.ok(!/notifyPush\(/.test(v));
  const y = oku('src/components/Teacher/odevler/useOdevYonetimi.tsx');
  assert.ok(y.includes("bildirimGonder('mail', 'homework-created'") && !y.includes('callMail('));
  assert.ok(oku('src/services/veri/esitleme.ts').includes('bildirimKutusunuBosalt()'));
});
