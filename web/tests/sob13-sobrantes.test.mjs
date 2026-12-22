// SOB-13: los componentes huerfanos «ELIMINAR SEGURO» de la auditoria ya se
// borraron (bloque 4). Este test evita que vuelvan y comprueba que se quedan
// los graficos que usa el panel: IncomeExpenseChart, IncomeAnalysisChart y
// ExpenseDetailChart, y RankingTercerosChart, que importan los dos ultimos.
// OcrSessionPanel y useOcrSession van juntos: o estan los dos o ninguno.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const web = new URL('../', import.meta.url);
const existe = (rel) => existsSync(new URL(rel, web));

test('no vuelven los componentes huerfanos borrados', () => {
  const borrados = [
    'app/dashboard/fiscal/components/CasillasViewer.tsx',
    'components/charts/AccumulatedRevenueChart.tsx',
    'components/charts/ClientsByProvinceChart.tsx',
    'components/charts/InvoiceStateChart.tsx',
    'components/charts/MonthlyRevenueChart.tsx',
    'components/charts/TopClientsChart.tsx',
    'components/ClienteLedgerModal.tsx',
    'components/dashboard/DownloadButton.tsx',
    'components/dashboard/KeyIndicatorCard.tsx',
    'components/dashboard/MiniReportCard.tsx',
    'components/dashboard/OcrSessionPanel.tsx',
    'components/export/ExportButton.tsx',
    'components/reports/ReportChart.tsx',
    'lib/useOcrSession.ts',
  ];
  assert.deepEqual(borrados.filter(existe), []);
});

test('OcrSessionPanel y useOcrSession van juntos', () => {
  assert.equal(existe('components/dashboard/OcrSessionPanel.tsx'), existe('lib/useOcrSession.ts'));
});

test('se quedan los graficos del panel y RankingTercerosChart', () => {
  const quedan = [
    'components/charts/IncomeExpenseChart.tsx',
    'components/charts/IncomeAnalysisChart.tsx',
    'components/charts/ExpenseDetailChart.tsx',
    'components/charts/RankingTercerosChart.tsx',
  ];
  assert.deepEqual(quedan.filter((f) => !existe(f)), []);
});
