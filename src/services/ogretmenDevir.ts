// ============================================================================
// Aşama 665: ÖĞRETMEN DEVRET VE "AYRILDI" (sql/665)
// Devret: sınıf öğretmenliği, sınıf-ders eşleşmesi, koçluk grupları. Ders programı saatleri Program kurulumu'ndan taşınır.
// Ayrıldı: program bugünden kapanır (geçmiş satırlar kalır) + hesap askıya alınır (mevcut askıya alma işlemi).
// ============================================================================
import { supabase } from '../lib/supabase';

export type GorevOzeti = { ders_saati: number; sinif_ogretmenligi: number; sinif_dersi: number; kocluk: number };
export type DevirSonucu = { sinif_ogretmenligi: number; sinif_dersi: number; kocluk: number; kocluk_atlanan: number };
export const DEVIR_KURULU_DEGIL = "Devret için veritabanı kurulu değil. Supabase SQL Editor'de sql/665_ogretmen_devret.sql dosyasını çalıştırın.";
const kuruluDegil = (e: { code?: string; message?: string }) => e.code === 'PGRST202' || /ogretmen_(devret|ayrildi|gorev_ozeti)|schema cache/i.test(e.message || '');
const hata = (e: { code?: string; message?: string }) => new Error(kuruluDegil(e) ? DEVIR_KURULU_DEGIL : e.message || 'İşlem yapılamadı.');
const sayi = (o: any, k: string) => Number(o?.[k]) || 0;

/** null: kurulu değil ya da okunamadı (kutu görünmez, silme eskisi gibi) */
export async function gorevOzetiOku(teacherId: string): Promise<GorevOzeti | null> {
  const { data, error } = await supabase.rpc('ogretmen_gorev_ozeti', { p_teacher_id: teacherId });
  if (error || !data) return null;
  return { ders_saati: sayi(data, 'ders_saati'), sinif_ogretmenligi: sayi(data, 'sinif_ogretmenligi'), sinif_dersi: sayi(data, 'sinif_dersi'), kocluk: sayi(data, 'kocluk') };
}

export async function ogretmenDevret(from: string, to: string): Promise<DevirSonucu> {
  const { data, error } = await supabase.rpc('ogretmen_devret', { p_from: from, p_to: to });
  if (error) throw hata(error);
  return { sinif_ogretmenligi: sayi(data, 'sinif_ogretmenligi'), sinif_dersi: sayi(data, 'sinif_dersi'), kocluk: sayi(data, 'kocluk'), kocluk_atlanan: sayi(data, 'kocluk_atlanan') };
}

export async function ogretmenAyrildi(teacherId: string): Promise<number> {
  const { data, error } = await supabase.rpc('ogretmen_ayrildi', { p_teacher_id: teacherId });
  if (error) throw hata(error);
  return sayi(data, 'kapanan_saat');
}

/** "1 sınıf öğretmenliği, 2 sınıf-ders" — sıfırlar yazılmaz */
export function gorevSatirlari(o: Partial<GorevOzeti & DevirSonucu> | null): string[] {
  if (!o) return [];
  const E: Array<[keyof (GorevOzeti & DevirSonucu), string]> = [
    ['ders_saati', 'ders programı saati'],
    ['sinif_ogretmenligi', 'sınıf öğretmenliği'],
    ['sinif_dersi', 'sınıf-ders eşleşmesi'],
    ['kocluk', 'koçluk grubu'],
  ];
  return E.filter(([k]) => (o[k] || 0) > 0).map(([k, ad]) => `${o[k]} ${ad}`);
}

// ============================================================================
// Aşama 669: ders programı saatleri ve gelecek etütlerin devri (sql/669). Kurulu değilse önizleme null döner, bölüm görünmez.
// ============================================================================
export type ProgramSatiri = { gun: number; sira: number; sinif: string; ders: string; ilk: string; cakisma: string | null };
export type EtutSatiri = { tarih: string; saat: string; ders: string; cakisma: boolean };
export type DevirOnizleme = { baslangic: string; program: ProgramSatiri[]; etut: EtutSatiri[]; idare: boolean };
export type ProgramDevirSonucu = { program: number; program_atlanan: number; sinif_dersi_eklenen: number; etut: number; etut_atlanan: number; ilk_hata: string | null };
export const PROGRAM_DEVIR_KURULU_DEGIL = "Program devri için veritabanı kurulu değil. Supabase SQL Editor'de sql/669_program_etut_devri.sql dosyasını çalıştırın.";
const kurulu669Degil = (e: { code?: string; message?: string }) => e.code === 'PGRST202' || /ogretmen_(devir_onizle|program_devret)|zz669_|schema cache/i.test(e.message || '');
const GUNLER = ['', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
export const gunKisa = (g: number) => GUNLER[g] || String(g);

/** null: 669 kurulu değil (bölüm gizlenir). Hata (yetki, tarih) Error olarak atılır. */
export async function devirOnizle(from: string, to: string, bas: string): Promise<DevirOnizleme | null> {
  const { data, error } = await supabase.rpc('ogretmen_devir_onizle', { p_from: from, p_to: to, p_bas: bas });
  if (error) {
    if (kurulu669Degil(error)) return null;
    throw new Error(error.message || 'Önizleme alınamadı.');
  }
  const d: any = data || {};
  return {
    baslangic: String(d.baslangic || bas),
    program: (Array.isArray(d.program) ? d.program : []).map((p: any) => ({
      gun: Number(p.gun) || 0,
      sira: Number(p.sira) || 0,
      sinif: String(p.sinif || ''),
      ders: String(p.ders || ''),
      ilk: String(p.ilk || ''),
      cakisma: p.cakisma ? String(p.cakisma) : null,
    })),
    etut: (Array.isArray(d.etut) ? d.etut : []).map((e: any) => ({ tarih: String(e.tarih || ''), saat: String(e.saat || ''), ders: String(e.ders || ''), cakisma: !!e.cakisma })),
    idare: !!d.idare,
  };
}

export async function programDevret(from: string, to: string, bas: string): Promise<ProgramDevirSonucu> {
  const { data, error } = await supabase.rpc('ogretmen_program_devret', { p_from: from, p_to: to, p_bas: bas });
  if (error) throw new Error(kurulu669Degil(error) ? PROGRAM_DEVIR_KURULU_DEGIL : error.message || 'Devredilemedi.');
  return {
    program: sayi(data, 'program'),
    program_atlanan: sayi(data, 'program_atlanan'),
    sinif_dersi_eklenen: sayi(data, 'sinif_dersi_eklenen'),
    etut: sayi(data, 'etut'),
    etut_atlanan: sayi(data, 'etut_atlanan'),
    ilk_hata: (data as any)?.ilk_hata ? String((data as any).ilk_hata) : null,
  };
}

/** "3 ders saati, 2 etüt devredildi · 1 ders saati, 1 etüt çakıştığı için atlandı" */
export function programDevirYazisi(s: ProgramDevirSonucu): string {
  const parca = (p: number, e: number) => [p ? `${p} ders saati` : '', e ? `${e} etüt` : ''].filter(Boolean).join(', ');
  const tasinan = parca(s.program, s.etut);
  const atlanan = parca(s.program_atlanan, s.etut_atlanan);
  return [tasinan ? `${tasinan} devredildi` : 'Devredilecek ders saati ya da etüt yoktu', atlanan ? `${atlanan} çakıştığı için atlandı` : ''].filter(Boolean).join(' · ');
}
