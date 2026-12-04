// ============================================================================
// Aşama 506: Koçluk › koçtan öğrenciye not ve gruba toplu çağrı.
//  • Grup sayfasından: alıcılar grubun üyeleri (Hepsi / Uyarısı olanlar hızlı seçimi, tek tek işaretleme).
//  • Öğrenci penceresinden: tek alıcı (liste gösterilmez).
//  • Hazır metinler (Görüşme çağrısı, Plan hatırlatma, Öz değerlendirme, Tebrik) forma yazılır; koç düzeltebilir.
//  • Öğrenci notu ana sayfasındaki Duyurular bölümünde görür, telefonuna bildirim gider (sql/506 kocluk_not_gonder).
//    Veritabanı yalnız grubun koçuna ve grubun AKTİF üyelerine izin verir; başka mesajlara erişim açılmaz.
// Aşama 512: "Deneme sonrası" kartından açılınca alıcılar ve hazır metin baştan dolu gelir (ilk); koç değiştirebilir.
// ============================================================================
import React, { useEffect, useMemo, useState } from "react";
import { Send } from "lucide-react";
import { Modal, cx } from "../../ui/kit";
import { basariBildir, hataBildir } from "../../../lib/bildirim";
import { koclukNotGonder } from "../../../services/koclukService";
import {
  kisaAd,
  notHatasi,
  NOT_ALICI_EN_COK,
  NOT_BASLIK_EN_COK,
  NOT_METIN_EN_COK,
  NOT_SABLONLARI,
} from "../../../lib/kocluk";
import { classBtnCls, classCtrlCls } from "../ogrenciler/ortak";

export interface KocMesajAlicisi {
  id: string;
  ad: string;
  sinif: string | null;
  uyari: number;
}

export const KocMesajPenceresi: React.FC<{
  acik: boolean;
  grupId: string;
  alicilar: KocMesajAlicisi[];
  /** tek öğrenciye yazılıyorsa (öğrenci penceresi) liste gösterilmez */
  tek?: boolean;
  /** Aşama 512: açılışta seçili alıcılar ve metin (deneme sonrası kartı) */
  ilk?: { secili: string[]; baslik: string; metin: string } | null;
  onKapat: () => void;
  onGonderildi?: () => void;
}> = ({ acik, grupId, alicilar, tek = false, ilk = null, onKapat, onGonderildi }) => {
  const [baslik, setBaslik] = useState("");
  const [metin, setMetin] = useState("");
  const [secili, setSecili] = useState<Set<string>>(new Set());
  const [bekle, setBekle] = useState(false);
  const [denendi, setDenendi] = useState(false);

  useEffect(() => {
    if (!acik) return;
    setBaslik(ilk?.baslik || "");
    setMetin(ilk?.metin || "");
    setDenendi(false);
    setSecili(new Set(tek ? alicilar.map((a) => a.id) : ilk?.secili || []));
    // alıcı listesi pencere açıkken canlı yenilenebilir; seçim yalnız açılışta sıfırlanır
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acik, grupId, tek, ilk]);

  const uyarililar = useMemo(
    () => alicilar.filter((a) => a.uyari > 0),
    [alicilar],
  );
  // pencere açıkken gruptan çıkan öğrenci seçili kalmasın
  const gecerli = useMemo(
    () => alicilar.filter((a) => secili.has(a.id)).map((a) => a.id),
    [alicilar, secili],
  );
  const hata = notHatasi(baslik, metin, gecerli.length);

  const sec = (id: string) =>
    setSecili((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const hepsiSecili =
    alicilar.length > 0 &&
    gecerli.length === Math.min(alicilar.length, NOT_ALICI_EN_COK);
  const uyariliSecili =
    uyarililar.length > 0 &&
    gecerli.length === uyarililar.length &&
    uyarililar.every((a) => secili.has(a.id));

  const gonder = async () => {
    setDenendi(true);
    if (hata || bekle) return;
    setBekle(true);
    try {
      const n = await koclukNotGonder(grupId, gecerli, baslik, metin);
      basariBildir(
        n === 1 ? "Not öğrenciye gitti" : `Not ${n} öğrenciye gitti`,
        "Öğrenci ana sayfasındaki Duyurular bölümünde görür.",
      );
      onGonderildi?.();
      onKapat();
    } catch (e: any) {
      hataBildir("Not gönderilemedi", e?.message);
    } finally {
      setBekle(false);
    }
  };

  const tekAd = tek && alicilar[0] ? alicilar[0].ad : "";
  return (
    <Modal
      open={acik}
      onClose={() => !bekle && onKapat()}
      size="md"
      icon={Send}
      tone="brand"
      title={tek ? "Öğrenciye not" : "Gruba not gönder"}
      description={
        tek ? tekAd : "Öğrenciler ana sayfalarındaki Duyurular bölümünde görür."
      }
      closeOnBackdrop={false}
      footer={
        <>
          <span className="mr-auto text-xs text-muted tabular-nums min-w-0 truncate">
            {denendi && hata ? (
              <span className="text-danger-fg">{hata}</span>
            ) : tek ? (
              "Ana sayfasındaki Duyurular bölümünde görür"
            ) : gecerli.length ? (
              `${gecerli.length} öğrenci seçili`
            ) : (
              "Öğrenci seçin"
            )}
          </span>
          <button
            type="button"
            onClick={onKapat}
            disabled={bekle}
            className={classBtnCls("ui-btn-secondary")}
          >
            Vazgeç
          </button>
          <button
            type="button"
            id="kocluk-not-gonder"
            data-yazma
            onClick={() => void gonder()}
            disabled={bekle || (denendi && !!hata)}
            className={classBtnCls("ui-btn-primary")}
          >
            <Send className="w-3.5 h-3.5" aria-hidden />{" "}
            {bekle ? "Gidiyor" : "Gönder"}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <p className="block text-xs font-semibold text-fg-2 mb-1">
            Hazır metin
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {NOT_SABLONLARI.map((s) => (
              <button
                key={s.ad}
                type="button"
                className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-full min-w-0 px-2 justify-center"
                disabled={bekle}
                onClick={() => {
                  setBaslik(s.baslik);
                  setMetin(s.metin);
                }}
              >
                <span className="truncate">{s.ad}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="kocluk-not-baslik"
            className="block text-xs font-semibold text-fg-2 mb-1"
          >
            Başlık
          </label>
          <input
            id="kocluk-not-baslik"
            className={classCtrlCls}
            value={baslik}
            maxLength={NOT_BASLIK_EN_COK}
            disabled={bekle}
            onChange={(e) => setBaslik(e.target.value)}
            placeholder="Örn. Görüşmeye bekliyorum"
            autoComplete="off"
          />
        </div>
        <div>
          <label
            htmlFor="kocluk-not-metin"
            className="flex items-baseline justify-between text-xs font-semibold text-fg-2 mb-1"
          >
            <span>Mesaj</span>
            <span className="font-normal text-muted tabular-nums">
              {metin.trim().length}/{NOT_METIN_EN_COK}
            </span>
          </label>
          <textarea
            id="kocluk-not-metin"
            className="ui-input w-full resize-none text-sm"
            rows={4}
            value={metin}
            maxLength={NOT_METIN_EN_COK}
            disabled={bekle}
            onChange={(e) => setMetin(e.target.value)}
          />
        </div>

        {!tek && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <p className="text-xs font-semibold text-fg-2">Alıcılar</p>
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  id="kocluk-not-hepsi"
                  className={classBtnCls("ui-btn-secondary")}
                  aria-pressed={hepsiSecili}
                  disabled={bekle || !alicilar.length}
                  onClick={() =>
                    setSecili(
                      new Set(
                        alicilar.slice(0, NOT_ALICI_EN_COK).map((a) => a.id),
                      ),
                    )
                  }
                >
                  Hepsi
                </button>
                <button
                  type="button"
                  id="kocluk-not-uyarili"
                  className={classBtnCls("ui-btn-secondary")}
                  aria-pressed={uyariliSecili}
                  disabled={bekle || !uyarililar.length}
                  onClick={() =>
                    setSecili(new Set(uyarililar.map((a) => a.id)))
                  }
                  title="Dikkat gerektiren öğrenciler"
                >
                  Uyarılılar
                </button>
              </span>
            </div>
            {!alicilar.length ? (
              <p className="py-6 text-center text-xs text-muted">
                Grupta öğrenci yok.
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden max-h-[34vh] overflow-y-auto">
                {alicilar.map((a) => (
                  <li key={a.id}>
                    <label className="flex items-center gap-3 px-3 py-2 text-xs cursor-pointer transition-colors hover:bg-surface-2">
                      <input
                        type="checkbox"
                        className="w-4 h-4 rounded border-line-strong text-brand-fg focus:ring-brand cursor-pointer shrink-0"
                        checked={secili.has(a.id)}
                        disabled={bekle}
                        onChange={() => sec(a.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          className="block font-semibold text-fg truncate"
                          title={a.ad}
                        >
                          {kisaAd(a.ad)}
                        </span>
                        <span className="block text-muted truncate">
                          {a.sinif || "Sınıfsız"}
                        </span>
                      </span>
                      {a.uyari > 0 && (
                        <span
                          className={cx(
                            "ui-chip shrink-0",
                            a.uyari > 1 ? "ui-chip-danger" : "ui-chip-warning",
                          )}
                        >
                          {a.uyari} uyarı
                        </span>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
export default KocMesajPenceresi;
