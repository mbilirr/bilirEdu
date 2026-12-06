import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import * as o from '../api/_oyun.js';

// Aşama 576: dondurulmuş kurumun girişsiz oyun bağlantısı açılmaz. Ağ ve gerçek veritabanı yok.
// (Ayrı dosya: _dondurma.js 30 sn önbellek tutar; her test dosyası kendi sürecinde çalışır.)
class HttpError extends Error {
  status: number;
  extra: unknown;
  constructor(status: number, message: string, extra?: unknown) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const OYUN = '3f2b8c1e-9a47-4d65-8e10-0b7a5c6d4e21';
const key = o.linkKey('gizli');

function sunucu(donmusKurumlar: string[]) {
  const rest = async (path: string) => {
    const tablo = path.split('?')[0];
    if (tablo === 'oyun_oyunlari')
      return [{ id: OYUN, kurum_id: 'k1', ad: 'Oyun', mod: 'quiz', kapsam: 'sinif', class_id: 'c1', sorular: [], bitis: new Date(Date.now() + 86400000).toISOString(), kapali_at: null }];
    if (tablo === 'kurumlar') return [{ modules: { oyun: true } }];
    if (tablo === 'kurum_durumlari') return donmusKurumlar.map((k) => ({ kurum_id: k }));
    if (tablo === 'students') return [{ id: 's1', name: 'Ali Yılmaz', class_id: 'c1', status: 'active' }];
    return [];
  };
  return o.oyunApi({ rest, env: () => ({ secretKey: 'gizli', service: 'x' }), HttpError, inList: (a: string[]) => `(${a.join(',')})`, appUrl: () => '', clean: (s: string) => String(s || '').trim() });
}

test('dondurulmuş kurumun oyun bağlantısı 410 + "geçici olarak kapalı" döner', async () => {
  const api = sunucu(['k1']);
  await assert.rejects(
    () => api.play({ op: 'bilgi', token: o.makeToken(key, OYUN, null) }),
    (e: any) => e.status === 410 && /geçici olarak kapalı/.test(e.message) && e.extra?.code === 'donduruldu'
  );
});
