// Öğrenci soru modülü › üst çubuk ve sekmeler (Aşama 354c: ayrı parça)
import { Download, BarChart3 } from 'lucide-react';
import { dataService } from '../../../services/dataService';
import { downloadWeeklyPDF, downloadMonthlyPDF } from '../../../utils/questionAnalytics';
import { useSoruModuluBaglam } from './useSoruModulu';
import { PageHeader } from '../../ui/kit';
import { SORU_ALT_SAYFALAR } from '../../../lib/studentRoute';

// Aşama 604: alt sayfa adları lib/studentRoute.ts'te (menü de oradan okur; bu dosya ana pakete girmesin)
export function SoruModuluUst() {
  const { activeStudent, activeTab, allLogs, weeklyAnalytics, monthlyAnalytics } = useSoruModuluBaglam();
  const ad = SORU_ALT_SAYFALAR.find((x) => x.id === activeTab)?.title || 'Soru takibim';
  const rapor = (tur: 'hafta' | 'ay') => {
    const opts = { logs: allLogs, getTargets: (a: string, b: string) => dataService.getQuestionTargetsForStudent(activeStudent.id, a, b) };
    if (tur === 'hafta' && weeklyAnalytics) downloadWeeklyPDF(weeklyAnalytics, activeStudent, opts);
    if (tur === 'ay' && monthlyAnalytics) downloadMonthlyPDF(monthlyAnalytics, activeStudent, opts);
  };
  return (
    <PageHeader
      icon={BarChart3}
      tone="brand"
      ust="Soru takibim"
      title={ad}
      description={activeTab === 'entry' ? 'Bugün çözdüğün soruları ders ders gir' : 'Soru çözümün ve hedeflerin'}
      actions={
        (activeTab === 'weekly' && weeklyAnalytics) || (activeTab === 'monthly' && monthlyAnalytics) ? (
          <button
            type="button"
            id={activeTab === 'weekly' ? 'btn-student-looker-pdf-weekly' : 'btn-student-looker-pdf-monthly'}
            onClick={() => rapor(activeTab === 'weekly' ? 'hafta' : 'ay')}
            className="ui-btn ui-btn-sm ui-btn-primary"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{activeTab === 'weekly' ? 'Haftalık rapor (PDF)' : 'Aylık rapor (PDF)'}</span>
          </button>
        ) : undefined
      }
    />
  );
}
export default SoruModuluUst;
