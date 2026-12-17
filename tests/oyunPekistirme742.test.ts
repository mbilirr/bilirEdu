import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import * as o from '../api/_oyun.js';
import { ogrenciOrani } from '../src/lib/oyunOzet';

// Aşama 742 (K3 devamı): Öğrenciler paneli — pekiştirme (hafıza, çark) hariç doğru oranı; sql/742 kurulu değilse eski hesap.
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

test('öğrencinin doğru oranı: sql/742 kuruluysa pekiştirme hariç, değilse eskisi gibi', () => {
  // 10 cevap: 6'sı soru yarışından (3 doğru), 4'ü hafızadan (4 doğru)
  assert.equal(ogrenciOrani({ soru: 10, dogru: 7, olcum: 6, olcumDogru: 3 }), 50);
  assert.equal(ogrenciOrani({ soru: 10, dogru: 7 }), 70, '742 kurulmadıysa eski hesap');
  assert.equal(ogrenciOrani({ soru: 4, dogru: 4, olcum: 0, olcumDogru: 0 }), null, 'yalnız pekiştirme oynadı');
  assert.equal(ogrenciOrani({ soru: 0, dogru: 0 }), null);
});

function sunucu(rpcYaniti: unknown) {
  const rest = async (path: string) => {
    const tablo = path.split('?')[0];
    if (tablo === 'rpc/oyun_yetkili') return true;
    if (tablo === 'classes') return [{ id: 'c1', name: '8/A' }];
    if (tablo === 'students') return [{ id: 's1', name: 'Ali Yılmaz', status: 'active' }];
    if (tablo === 'rpc/oyun_sinif_gelisim') return rpcYaniti;
    return [];
  };
  const api = o.oyunApi({ rest, env: () => ({ service: 'gizli' }), HttpError, inList: (a: string[]) => `(${a.join(',')})`, appUrl: () => 'https://www.biliredu.com', clean: (x: string) => String(x || '').trim() });
  return api.ogretmen({ token: 't', kurumId: 'k1', authId: 'u1', name: 'Öğretmen' }, { op: 'sinif-gelisim', classId: 'c1' });
}

test('sınıf gelişimi: 742 alanları (olcum, olcumDogru, pekistirmeAyri) sunucudan geçer; eski SQL ile alan eklenmez', async () => {
  const yeni = await sunucu({ pekistirmeAyri: true, ogrenciler: [{ id: 's1', soru: 10, dogru: 7, olcum: 6, olcumDogru: 3, seri: 2, rozet: 1 }], zayif: [] });
  assert.equal(yeni.pekistirmeAyri, true);
  assert.deepEqual(yeni.ogrenciler[0], { id: 's1', ad: 'Ali Yılmaz', soru: 10, dogru: 7, olcum: 6, olcumDogru: 3, seri: 2, rozet: 1 });
  const eski = await sunucu({ ogrenciler: [{ id: 's1', soru: 10, dogru: 7, seri: 2, rozet: 1 }], zayif: [] });
  assert.equal(eski.pekistirmeAyri, false);
  assert.equal('olcum' in eski.ogrenciler[0], false);
});
