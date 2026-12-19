import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartConfiguration,
} from 'chart.js';

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  DoughnutController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
  Legend
);

const registry = new Map<string, Chart>();

export function destroyAllCharts(): void {
  registry.forEach((chart) => {
    try {
      chart.destroy();
    } catch {
      // Ignore already destroyed canvas
    }
  });
  registry.clear();
}

function getPalette() {
  const isDark = document.documentElement.classList.contains('dark');
  return {
    text: isDark ? '#9BA3AE' : '#4E5763',
    heading: isDark ? '#F3F5F7' : '#111418',
    grid: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(17,20,24,0.07)',
    accent: isDark ? '#A3FF12' : '#5EA800',
    accentSoft: isDark ? 'rgba(163,255,18,0.18)' : 'rgba(94,168,0,0.15)',
    secondary: isDark ? '#38BDF8' : '#0284C7',
    muted: isDark ? '#39404A' : '#CBD2DA',
    warn: '#F59E0B',
    danger: '#EF4444',
    purple: '#A78BFA',
  };
}

export function mountChart<T extends 'bar' | 'line' | 'doughnut' = 'bar' | 'line' | 'doughnut'>(
  canvasId: string,
  config: ChartConfiguration<T>
): Chart | null {
  const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;
  if (!canvas) return null;
  const existing = registry.get(canvasId);
  if (existing) {
    existing.destroy();
    registry.delete(canvasId);
  }
  const chart = new Chart(canvas, config as ChartConfiguration);
  registry.set(canvasId, chart);
  return chart;
}

export function renderRevenueExpenseChart(
  canvasId: string,
  labels: string[],
  revenue: number[],
  expenses: number[]
): void {
  const p = getPalette();
  mountChart(canvasId, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Revenue',
          data: revenue,
          backgroundColor: p.accent,
          borderRadius: 6,
          barPercentage: 0.65,
          categoryPercentage: 0.65,
        },
        {
          label: 'Expenses',
          data: expenses,
          backgroundColor: p.muted,
          borderRadius: 6,
          barPercentage: 0.65,
          categoryPercentage: 0.65,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: { color: p.text, boxWidth: 10, boxHeight: 10, usePointStyle: true, font: { family: 'Plus Jakarta Sans', size: 12 } },
        },
        tooltip: {
          backgroundColor: '#121518',
          titleColor: '#fff',
          bodyColor: '#e5e7eb',
          padding: 10,
          cornerRadius: 8,
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: p.text, font: { size: 11 } }, border: { display: false } },
        y: {
          grid: { color: p.grid },
          ticks: {
            color: p.text,
            font: { family: 'JetBrains Mono', size: 11 },
            callback: (v) => `$${Number(v).toLocaleString()}`,
          },
          border: { display: false },
        },
      },
    },
  });
}

export function renderMembershipDonutChart(canvasId: string, labels: string[], values: number[]): void {
  const p = getPalette();
  mountChart(canvasId, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: [p.accent, p.warn, p.danger, p.secondary],
          borderWidth: 0,
          hoverOffset: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '70%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: p.text, boxWidth: 10, padding: 14, usePointStyle: true, font: { size: 12 } },
        },
        tooltip: { backgroundColor: '#121518', titleColor: '#fff', bodyColor: '#e5e7eb', cornerRadius: 8 },
      },
    },
  });
}

export function renderLineProgressChart(canvasId: string, labels: string[], values: number[], label: string, unit: string): void {
  const p = getPalette();
  mountChart(canvasId, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label,
          data: values,
          borderColor: p.accent,
          backgroundColor: p.accentSoft,
          borderWidth: 2.5,
          fill: true,
          tension: 0.35,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: p.accent,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#121518',
          callbacks: {
            label: (ctx) => `${ctx.parsed.y} ${unit}`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: p.text, font: { size: 11 } }, border: { display: false } },
        y: {
          grid: { color: p.grid },
          ticks: { color: p.text, font: { family: 'JetBrains Mono', size: 11 } },
          border: { display: false },
        },
      },
    },
  });
}

export function renderAttendanceBarChart(canvasId: string, labels: string[], counts: number[]): void {
  const p = getPalette();
  mountChart(canvasId, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Check-Ins',
          data: counts,
          backgroundColor: p.accent,
          borderRadius: 5,
          maxBarThickness: 28,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { color: p.text, font: { size: 10 } }, border: { display: false } },
        y: {
          beginAtZero: true,
          grid: { color: p.grid },
          ticks: { stepSize: 1, color: p.text, font: { family: 'JetBrains Mono', size: 11 } },
          border: { display: false },
        },
      },
    },
  });
}

export function renderMacroDonutChart(canvasId: string, protein: number, carbs: number, fat: number): void {
  const p = getPalette();
  mountChart(canvasId, {
    type: 'doughnut',
    data: {
      labels: ['Protein (g)', 'Carbs (g)', 'Fat (g)'],
      datasets: [
        {
          data: [Math.max(1, protein), Math.max(1, carbs), Math.max(1, fat)],
          backgroundColor: [p.accent, p.secondary, p.warn],
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: p.text, boxWidth: 9, usePointStyle: true, padding: 12, font: { size: 11 } },
        },
      },
    },
  });
}

export function renderTrainerPerformanceChart(canvasId: string, names: string[], sessions: number[]): void {
  const p = getPalette();
  mountChart(canvasId, {
    type: 'bar',
    data: {
      labels: names,
      datasets: [
        {
          label: 'Completed Sessions',
          data: sessions,
          backgroundColor: [p.accent, p.secondary, p.purple],
          borderRadius: 6,
          maxBarThickness: 48,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { color: p.text }, border: { display: false } },
        y: { beginAtZero: true, grid: { color: p.grid }, ticks: { color: p.text, font: { family: 'JetBrains Mono', size: 11 } }, border: { display: false } },
      },
    },
  });
}
