// =====================================================================================================================
// Aşama 718 (B1-01, B1-02, B1-03, B8-05): ÖDEV BELGESİ (.doc) TEK YERDE. Eskiden Ödevler sayfası ve ödev ayrıntı
// penceresi aynı belgeyi iki kopya kodla üretiyordu: eğitim yılı sabit "2026-2027" yazılıydı, her hesapta
// "T.C. MİLLÎ EĞİTİM BAKANLIĞI" başlığı vardı, kurum adı yoktu; başlık / açıklama / kazanım HTML'e kaçırılmadan
// yazıldığı için "<" içeren metin belgeyi bozuyordu; yalnız seçili öğrencilere verilen ödevde "Tüm Şubeler" yazıyordu.
// =====================================================================================================================
import type { Homework } from '../types';
import { ODEV_YAZDIR_STILI } from './odevYazdirStili';
import { sonTeslimYazisi } from './sonTeslim';
import { kazanimlariBirlestir } from './odevDurum';
import { egitimYiliBasi } from '../services/kayitKurallari';

const kacis = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Ödevin verildiği eğitim yılı ("2026-2027"): verildiği tarihten; yoksa bugünden */
export function odevEgitimYili(hw: Pick<Homework, 'assignedDate' | 'createdAt'>): string {
  const t = Date.parse(hw.assignedDate || hw.createdAt || '');
  const bas = Number(egitimYiliBasi(Number.isFinite(t) ? new Date(t) : new Date()).slice(0, 4));
  return `${bas}-${bas + 1}`;
}

/** Hedef yazısı: sınıflar; yalnız seçili öğrencilere verildiyse bunu söyler (sınıf adı bilinmiyorsa "Tüm Şubeler" yazılmaz) */
export function odevHedefYazisi(hw: Homework, sinifAdlari: string[]): string {
  const secili = Array.isArray(hw.assignedTo) && hw.assignedTo.length > 0;
  if (secili) return sinifAdlari.length ? `${sinifAdlari.join(', ')} (seçili öğrenciler)` : 'Seçili öğrenciler';
  return sinifAdlari.length ? sinifAdlari.join(', ') : 'Belirtilmemiş';
}

export function odevBelgesiHtml(hw: Homework, o: { sinifAdlari: string[]; ogrenciSayisi: number; kurumAdi?: string }): string {
  const yil = odevEgitimYili(hw);
  const tarih = sonTeslimYazisi(hw.dueDate, { day: 'numeric', month: 'long', year: 'numeric' });
  const saat = sonTeslimYazisi(hw.dueDate, { hour: '2-digit', minute: '2-digit' });
  const kazanimlar = kazanimlariBirlestir(hw.outcomes, hw.learningOutcomes);
  const kurum = (o.kurumAdi || '').trim();
  return `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head>
        <meta charset='utf-8'>
        <title>${kacis(hw.title)}</title>
        <style>${ODEV_YAZDIR_STILI}</style>
      </head>
      <body>
        <div class="header">
          ${kurum ? `<h2>${kacis(kurum)}</h2>` : ''}
          <h3>${yil} EĞİTİM-ÖĞRETİM YILI</h3>
          <h4>KAZANIM ODAKLI ÖDEV VE ÇALIŞMA FORMU</h4>
        </div>

        <div class="meta-box">
          <div class="meta-row"><strong>Ödev Başlığı:</strong> ${kacis(hw.title)}</div>
          <div class="meta-row"><strong>Ders${hw.schoolLevel ? ' / Kademe' : ''}:</strong> ${kacis(hw.subject)}${hw.schoolLevel ? ` (${kacis(hw.schoolLevel)})` : ''}</div>
          <div class="meta-row"><strong>Hedef:</strong> ${kacis(odevHedefYazisi(hw, o.sinifAdlari))}</div>
          <div class="meta-row"><strong>Son Teslim Tarihi:</strong> ${kacis(tarih)} - ${kacis(saat)}</div>
          <div class="meta-row"><strong>Hedef Öğrenci Sayısı:</strong> ${o.ogrenciSayisi} Öğrenci</div>
        </div>

        <div class="section-title">ÖDEV YÖNERGESİ VE TALİMATLAR</div>
        <div class="description-box">
          ${kacis(hw.description || 'Belirtilmedi').replace(/\n/g, '<br/>')}
        </div>

        ${
          kazanimlar.length > 0
            ? `
          <div class="section-title">HEDEFLENEN KAZANIMLAR VE ÖĞRENME ALANLARI</div>
          <ul class="outcomes-list">
            ${kazanimlar.map((k) => `<li>${kacis(k)}</li>`).join('')}
          </ul>
        `
            : ''
        }

        <div class="signature-area">
          <div class="sig-box">
            <strong>Ders Öğretmeni</strong><br>
            ${kacis(hw.teacherName || hw.createdByName || '') || '&nbsp;'}<br>
            İmza
          </div>
          <div class="sig-box">
            <strong>Zümre Başkanı / Okul İdaresi</strong><br>
            Kontrol & Onay<br>
            İmza
          </div>
        </div>
      </body>
      </html>
    `;
}

/** Belgeyi .doc olarak indirir */
export function odevBelgesiIndir(hw: Homework, o: { sinifAdlari: string[]; ogrenciSayisi: number; kurumAdi?: string }): void {
  const blob = new Blob([odevBelgesiHtml(hw, o)], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeTitle = hw.title.replace(/[^a-zA-Z0-9çÇğĞıİöÖşŞüÜ_-]/g, '_');
  link.href = url;
  link.download = `${safeTitle}_Odev_Belgesi_${odevEgitimYili(hw).replace('-', '_')}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
