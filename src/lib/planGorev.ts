import { dataService } from '../services/dataService';
import { dateOfDay, setTaskDone, shortDayLabel, ymd, type PlanItem } from '../services/studyPlanService';
import { notifyPush } from './push'; // Aşama 620

// ============================================================================
// Aşama 253: plan görevini "yaptım" işaretleme — TEK YER
// Öğrenci ana sayfasındaki "Bugünkü planım" ve "Bugün yapılması gerekenler" (StudentTodayPlan) aynı işi yapar:
//  1) işaret veritabanına yazılır (hata olursa fırlatılır; çağıran ekran işareti geri alır)
//  2) Aşama 46: görevde soru sayısı varsa soru kaydına aktarılır; işaret kaldırılınca geri alınır.
//     Aktarım kaydedildikten sonra pay görünmüyorsa (Aşama 67: gecikmiş eşitleme) bir kez daha yazılır;
//     sorular iki kez eklenmez (görevin payı varsa yalnız aynı sayıya güncellenir).
// Dönüş: öğrenciye gösterilecek bilgi ya da soru kaydı güncellenemediyse uyarı.
// ============================================================================

const gunYazi = (d: string) => (d === ymd(new Date()) ? 'bugün' : shortDayLabel(d));

export interface PlanIsaretSonuc {
  bilgi?: string;
  uyari?: string;
  /** soru kaydından çıkarıldı (ekran düzenleme kutusunu kapatsın) */
  cikarildi?: boolean;
}

export async function planGorevIsaretle(it: PlanItem, done: boolean, weekStart: string): Promise<PlanIsaretSonuc> {
  // Aşama 516: işaret + soru kaydı veritabanında tek işlem (yarıda kalmaz, iki cihaz birbirini ezmez)
  const once = dataService.getPlanTaskQuestionShare(it.id); // çıkarılınca mesajda kaç soru olduğu
  const r = await dataService.planGorevIsaretle(it.id, done);
  // Aşama 620: "yaptım" kaydedilince koçluk öğrencisinin koçuna anlık bildirim (koçluk öğrencisi değilse sunucu göndermez)
  if (done) notifyPush('kocluk-ilerleme', { tur: 'plan' });
  if (r) {
    if (r.uyari) return { uyari: `Görev işaretlendi ama soru kaydı güncellenemedi: ${r.uyari}. Soru Kaydet bölümünden elle girebilirsin.` };
    if (r.pay?.islem === 'eklendi') {
      return {
        bilgi: `${r.pay.subject}: ${r.pay.count} soru, ${gunYazi(r.pay.date)} soru kaydına otomatik eklendi ve kaydedildi. Fazlasını çözdüysen "Düzenle" ile güncelleyebilirsin.`,
      };
    }
    if (r.pay?.islem === 'cikarildi') {
      return { bilgi: `${r.pay.subject}: ${once?.count || it.questionCount} soru, ${gunYazi(r.pay.date)} soru kaydından çıkarıldı.`, cikarildi: true };
    }
    return {};
  }
  // 516 SQL'i kurulmadıysa eski yol
  await setTaskDone(it.id, done);
  if (done) notifyPush('kocluk-ilerleme', { tur: 'plan' }); // Aşama 620
  try {
    const before = dataService.getPlanTaskQuestionShare(it.id);
    if (done && it.questionCount > 0 && !before) {
      const req = { itemId: it.id, subject: it.subject, date: dateOfDay(weekStart, it.day), count: it.questionCount };
      let r = await dataService.setPlanTaskQuestions(req);
      if (!dataService.getPlanTaskQuestionShare(it.id)) r = await dataService.setPlanTaskQuestions(req);
      return {
        bilgi: `${r.subject}: ${r.count} soru, ${gunYazi(r.date)} soru kaydına otomatik eklendi ve kaydedildi. Fazlasını çözdüysen "Düzenle" ile güncelleyebilirsin.`,
      };
    }
    if (!done && before) {
      await dataService.setPlanTaskQuestions({ itemId: it.id, subject: it.subject, date: before.date, count: 0 });
      return { bilgi: `${before.subject}: ${before.count} soru, ${gunYazi(before.date)} soru kaydından çıkarıldı.`, cikarildi: true };
    }
    return {};
  } catch (e: any) {
    return {
      uyari: `Görev işaretlendi ama soru kaydı güncellenemedi: ${e?.message || 'bağlantı sorunu'}. Soru Kaydet bölümünden elle girebilirsin.`,
    };
  }
}
