// Deneme sihirbazı › 4. adım: kontrol ve kayıt (Aşama 363: ayrı parça, yalnız gerekince yüklenir)
import { CheckCircle2, Download } from 'lucide-react';
import { Panel } from '../../ui/kit';
import { InfoTip } from '../../ui/Compact';
import { puanNotu, fmtNet, fmtScore, tamOturum, SIRA_ADI, OTURUM_ADI } from '../../../lib/deneme/lgs';
import { siraRiskli } from '../../../lib/deneme/bKitapcik';
import { cx } from '../../ui/kit';
import { useSihirbazBaglam } from './useSihirbaz';
import { yuklemeOzetiIndir, type YuklemeOzetiGirdi } from '../../../lib/deneme/olcmeKontrol'; // Aşama 699

export function Adim4Kayit() {
  const { existing, grade, lgs, scoring, step, counts, computed, siraOnay, setSiraOnay, matches, name } = useSihirbazBaglam();
  // Aşama 699: yükleme özeti (Excel; TC yazılmaz)
  const ozetIndir = () => {
    if (!computed) return;
    const g: YuklemeOzetiGirdi = {
      denemeAdi: name || 'Deneme',
      sayilar: counts,
      kaydedilen: computed.list.length,
      atlananlar: matches
        .filter((m) => m.skip || !m.studentId)
        .map((m) => ({ kaynak: m.group.sources.join(', '), numara: m.group.number, ad: m.group.name, neden: m.skip ? `Atlandı${m.reason ? ` (${m.reason})` : ''}` : m.reason || 'Öğrenci bulunamadı' })),
      uyarilar: [
        ...computed.list.filter((r) => r.stats.bookletGuessed).map((r) => ({ ogrenci: r.studentName, uyari: 'Kitapçık türü boştu; cevaplarına göre belirlendi' })),
        ...computed.list.filter((r) => r.stats.missing?.length).map((r) => ({ ogrenci: r.studentName, uyari: `${(r.stats.missing || []).map((o) => OTURUM_ADI[o] || o).join(', ')} oturumunda cevap yok; sıralama dışı` })),
        ...computed.kitapSuphe.map((k) => ({ ogrenci: k.result.studentName, uyari: `${k.ad}: ${k.mevcut} kitapçığıyla ${k.dMevcut} doğru, ${k.oneri} kitapçığıyla ${k.dOneri} doğru; kitapçık yanlış kodlanmış olabilir` })),
      ],
      anahtar: computed.anahtar,
    };
    void yuklemeOzetiIndir(g, `${name || 'Deneme'} yükleme özeti`);
  };
  return (
    <>
      {step === 4 && computed && (
        <Panel title="Kontrol ve kayıt" icon={CheckCircle2} tone="success">
          {(() => {
            const n = computed.list.length;
            // Aşama 289: puan ortalaması yalnız bütün oturumlara girenlerle
            const scores = computed.list.filter(tamOturum).map((r) => r.score ?? 0);
            const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
            const missingSozel = computed.list.filter((r) => r.stats.missing?.includes('sozel')).length;
            const missingSayisal = computed.list.filter((r) => r.stats.missing?.includes('sayisal')).length;
            return (
              <div className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-4">
                  <div className="rounded-xl border border-line px-3 py-2">
                    <p className="ui-eyebrow">Öğrenci</p>
                    <p className="text-xl font-bold text-fg tabular-nums">{n}</p>
                  </div>
                  <div className="rounded-xl border border-line px-3 py-2">
                    <p className="ui-eyebrow">Ortalama puan</p>
                    <p className="text-xl font-bold text-fg tabular-nums">{fmtScore(avg)}</p>
                  </div>
                  <div className="rounded-xl border border-line px-3 py-2">
                    <p className="ui-eyebrow">Değerlendirilen dersler</p>
                    <p className="text-sm font-semibold text-fg">{computed.active.map((s) => s.short).join(', ')}</p>
                  </div>
                  <div className="rounded-xl border border-line px-3 py-2">
                    <p className="ui-eyebrow">Atlanan satır</p>
                    <p className="text-xl font-bold text-fg tabular-nums">{counts.skip}</p>
                  </div>
                </div>
                {(missingSozel > 0 || missingSayisal > 0 || computed.guessed > 0) && (
                  <ul className="text-xs text-warning-fg bg-warning-soft rounded-xl px-3 py-2 space-y-0.5">
                    {missingSozel > 0 && <li>• {missingSozel} öğrencinin sözel oturumunda hiç cevap yok: sözel dersleri ortalamaya girmez, öğrenci sıralama dışı kalır.</li>}
                    {missingSayisal > 0 && <li>• {missingSayisal} öğrencinin sayısal oturumunda hiç cevap yok: sayısal dersleri ortalamaya girmez, öğrenci sıralama dışı kalır.</li>}
                    {computed.guessed > 0 && <li>• {computed.guessed} öğrencinin kitapçık türü boştu; cevaplarına göre tahmin edildi.</li>}
                  </ul>
                )}
                {/* Aşama 658: kitapçık sırası kontrolü (B / C / D kitapçıklı öğrenci varsa) */}
                {computed.kitapSira.length > 0 && (
                  <div id="deneme-kitapcik-sirasi" className={cx('rounded-xl border px-3 py-2.5 space-y-2 text-xs', computed.kitapSira.some(siraRiskli) ? 'border-danger/40 bg-danger-soft' : 'border-line bg-surface-2/40')}>
                    <p className="font-semibold text-fg">Kitapçık sırası</p>
                    <ul className="space-y-1">
                      {computed.kitapSira.map((r) => (
                        <li key={`${r.subject.key}-${r.kitapcik}`} className="flex flex-wrap items-baseline gap-x-2" data-sira={r.durum}>
                          <span className="font-semibold text-fg min-w-32">{r.subject.name}</span>
                          <span className="text-fg-2 tabular-nums">
                            {r.kitapcik} kitapçığı · {r.ogrenci} öğrenci ·
                          </span>
                          <span className={cx('font-semibold', siraRiskli(r) ? 'text-danger-fg' : 'text-fg')}>{SIRA_ADI[r.durum]}</span>
                        </li>
                      ))}
                    </ul>
                    {computed.kitapSira.some((r) => r.durum === 'girilmedi') && (
                      <p className="text-danger-fg">Sırası girilmeyen derslerde bu öğrenciler A kitapçığının sırasıyla okunur. Kitapçık farklı sıradaysa net, puan ve kazanımları yanlış çıkar: 1. adıma dönüp ders satırından sırayı seçin.</p>
                    )}
                    {computed.kitapSira.some((r) => r.durum === 'tahmini') && (
                      <p className="text-danger-fg">Tahmini sırada net ve puan doğrudur, ama aynı cevaplı sorular yer değiştirmiş olabileceği için kazanım analizi kesin değildir. Gerçek sırayı 1. adımda “Sorular” bölümünden girin ya da “Kitapçıkla A / B eşleştir” ile doğrulayın.</p>
                    )}
                    {computed.onayGerekir && (
                      <label className="flex items-start gap-2 font-semibold text-fg cursor-pointer">
                        <input type="checkbox" className="h-4 w-4 mt-0.5 cursor-pointer" checked={siraOnay} onChange={(e) => setSiraOnay(e.target.checked)} id="deneme-sira-onay" />
                        Kitapçık sırasını yayınevinin cevap anahtarıyla karşılaştırdım; yukarıdaki sıra doğru.
                      </label>
                    )}
                  </div>
                )}
                {/* Aşama 699: kayıttan önce ölçme kontrolleri */}
                {computed.anahtar.length > 0 && (
                  <div role="alert" id="sihirbaz-anahtar-suphesi" className="rounded-xl border border-danger/40 bg-danger-soft px-3 py-2.5 text-xs text-danger-fg space-y-1">
                    <p className="font-bold">Cevap anahtarını kontrol edin: {computed.anahtar.length} soruda anahtar yanlış girilmiş olabilir. Kaydetmeden önce 1. adıma dönüp düzeltebilirsiniz.</p>
                    <ul className="space-y-0.5">
                      {computed.anahtar.slice(0, 10).map((a) => (
                        <li key={`${a.subject.key}-${a.no}`}>
                          <b>{a.subject.name} {a.no}. soru</b> (anahtar {a.answer}): {a.neden}.
                        </li>
                      ))}
                      {computed.anahtar.length > 10 && <li>… ve {computed.anahtar.length - 10} soru daha.</li>}
                    </ul>
                  </div>
                )}
                {computed.kitapSuphe.length > 0 && (
                  <div role="alert" id="sihirbaz-kitapcik-suphesi" className="rounded-xl border border-warning/40 bg-warning-soft px-3 py-2.5 text-xs text-warning-fg space-y-1">
                    <p className="font-bold">{new Set(computed.kitapSuphe.map((k) => k.result.studentId)).size} öğrenci kitapçık türünü yanlış kodlamış olabilir. Kayıttan sonra Sonuçlar ekranında öğrencinin adına dokunup kitapçığını değiştirebilirsiniz.</p>
                    <ul className="space-y-0.5">
                      {computed.kitapSuphe.slice(0, 10).map((k) => (
                        <li key={`${k.result.studentId}-${k.oturum}`}>
                          <b>{k.result.studentName}</b> · {k.ad}: {k.mevcut} kitapçığıyla {k.dMevcut} doğru, {k.oneri} kitapçığıyla {k.dOneri} doğru
                        </li>
                      ))}
                      {computed.kitapSuphe.length > 10 && <li>… ve {computed.kitapSuphe.length - 10} kayıt daha.</li>}
                    </ul>
                  </div>
                )}
                <div className="flex justify-end">
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm min-h-11 sm:min-h-0" onClick={ozetIndir} id="sihirbaz-yukleme-ozeti">
                    <Download /> Yükleme özetini indir (Excel)
                  </button>
                </div>
                {existing && (
                  <p className="text-xs text-info-fg bg-info-soft rounded-xl px-3 py-2">
                    Bu denemede daha önce kaydedilmiş sonuçlar korunur; yeni yüklenen derslerin cevapları eklenir ve sıralamalar yeniden hesaplanır.
                  </p>
                )}
                <div className="bg-surface border border-line rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto max-h-[50vh] overflow-y-auto">
                    <table className="w-full text-left text-xs text-fg-2">
                      <thead className="bg-surface-2/60 uppercase tracking-wider text-muted border-b border-line sticky top-0">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Öğrenci</th>
                          <th className="px-3 py-2 font-semibold">Sınıf</th>
                          {computed.active.map((s) => (
                            <th key={s.key} className="px-3 py-2 font-semibold text-center">{s.short} net</th>
                          ))}
                          <th className="px-3 py-2 font-semibold text-right">Puan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {computed.list
                          .slice()
                          .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
                          .map((r) => (
                            <tr key={r.studentId}>
                              <td className="px-3 py-1.5 font-semibold text-fg">{r.studentName}</td>
                              <td className="px-3 py-1.5">{r.className || '—'}</td>
                              {computed.active.map((s) => (
                                <td key={s.key} className="px-3 py-1.5 text-center tabular-nums">{fmtNet(r.stats.subjects[s.key]?.net)}</td>
                              ))}
                              <td className="px-3 py-1.5 text-right font-bold text-fg tabular-nums">{fmtScore(r.score)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <p className="text-xs text-muted flex items-center gap-1">
                  {lgs ? 'Puan yaklaşık LGS puanıdır.' : 'Puan LGS yöntemiyle hesaplanır (tam net 500).'}
                  <InfoTip text={puanNotu({ grade, scoring })} />
                </p>
              </div>
            );
          })()}
        </Panel>
      )}
    </>
  );
}
export default Adim4Kayit;
