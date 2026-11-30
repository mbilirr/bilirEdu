// ============================================================================
// Aşama 430: Haftam
// .docx → sıralı bloklar (paragraf / tablo). Tarayıcıda okunur (jszip), dosya dışarı gönderilmez.
// Köprü (hyperlink) adresleri de metne eklenir: link tabloları ve "→→ [adres]" satırları okunabilsin.
// ============================================================================
import type { Blok } from './okuyucu';

const ent = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export async function docxBloklari(veri: ArrayBuffer | Uint8Array): Promise<Blok[]> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(veri);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('Bu dosya bir Word (.docx) belgesi değil.');
  const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) || '';
  const rels = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*TargetMode="External"/g)) rels.set(m[1], ent(m[2]));
  for (const m of relsXml.matchAll(/<Relationship[^>]*TargetMode="External"[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) rels.set(m[1], ent(m[2]));
  const pMetin = (p: string) => {
    // köprü: metnin ardına adresi ekle (metinde adres yoksa)
    let out = '';
    const parcalar = p.split(/(<w:hyperlink[^>]*>.*?<\/w:hyperlink>)/s);
    for (const par of parcalar) {
      const yazi = ent(Array.from(par.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g)).map((m) => (m[1] !== undefined ? m[1] : ' ')).join(''));
      const hl = /^<w:hyperlink[^>]*r:id="([^"]+)"/.exec(par);
      const url = hl ? rels.get(hl[1]) : undefined;
      out += url && !yazi.includes(url) ? `${yazi} ${url} ` : yazi;
    }
    return out;
  };
  const govde = xml.slice(xml.indexOf('<w:body>'));
  const bloklar: Blok[] = [];
  // üst düzey tablo ve paragraflar (iç içe tablo hücre metni olarak okunur)
  const re = /<w:tbl>|<w:p[ >]/g;
  let i = 0;
  while (i < govde.length) {
    re.lastIndex = i;
    const m = re.exec(govde);
    if (!m) break;
    if (m[0] === '<w:tbl>') {
      // eşleşen kapanışı bul (iç içe tablolar)
      let derin = 0;
      let j = m.index;
      const tr = /<w:tbl>|<\/w:tbl>/g;
      tr.lastIndex = j;
      let son = govde.length;
      for (let t = tr.exec(govde); t; t = tr.exec(govde)) {
        derin += t[0] === '<w:tbl>' ? 1 : -1;
        if (derin === 0) {
          son = t.index + t[0].length;
          break;
        }
      }
      const tablo = govde.slice(m.index, son);
      const satirlar = Array.from(tablo.matchAll(/<w:tr[ >].*?<\/w:tr>/gs)).map((r) =>
        Array.from(r[0].matchAll(/<w:tc>.*?<\/w:tc>/gs)).map((c) =>
          Array.from(c[0].matchAll(/<w:p[ >].*?<\/w:p>/gs))
            .map((p) => pMetin(p[0]).trim())
            .filter(Boolean)
            .join(' / ')
        )
      );
      bloklar.push({ tur: 'tablo', satirlar });
      i = son;
      continue;
    }
    // boş paragraf (<w:p …/>) kapanış etiketi taşımaz
    const etiketSonu = govde.indexOf('>', m.index);
    if (govde[etiketSonu - 1] === '/') {
      i = etiketSonu + 1;
      continue;
    }
    const kapan = govde.indexOf('</w:p>', m.index);
    if (kapan < 0) break;
    const p = govde.slice(m.index, kapan + 6);
    bloklar.push({ tur: 'p', metin: pMetin(p) });
    i = kapan + 6;
  }
  return bloklar;
}
