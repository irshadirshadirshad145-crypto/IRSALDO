import { DatasetDefinition, Frequency, RawDataRow } from '../types/analytics';

function generateMonthlyDates(startYear: number, startMonth: number, count: number): string[] {
  const dates: string[] = [];
  let year = startYear;
  let month = startMonth;
  for (let i = 0; i < count; i++) {
    dates.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return dates;
}

function generateWeeklyDates(startDateStr: string, count: number): string[] {
  const dates: string[] = [];
  const base = new Date(`${startDateStr}T00:00:00Z`);
  for (let i = 0; i < count; i++) {
    const d = new Date(base.getTime() + i * 7 * 24 * 60 * 60 * 1000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

// Deterministic pseudo-random noise so datasets are reproducible across reloads
function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function buildRetailRevenueDataset(): DatasetDefinition {
  const dates = generateMonthlyDates(2021, 1, 60);
  const seasonalProfile = [
    -14.5, -18.2, -5.0, 2.4, 6.8, 10.2, 4.5, 7.6, 12.8, 18.4, 34.0, 52.5,
  ];
  const rows: RawDataRow[] = [];

  dates.forEach((date, i) => {
    const base = 112 + i * 2.15 + 0.014 * i * i;
    const season = seasonalProfile[i % 12] * (1 + i * 0.008);
    const noise = seededNoise(i + 17) * 5.8;
    let val: number | null = Number((base + season + noise).toFixed(1));
    let note: string | undefined;

    // Deliberate real-world data quality issues for cleaning exercises
    if (i === 14 || i === 38) {
      val = null;
      note = 'POS export gap';
    } else if (i === 21) {
      val = Number(((base + season) * 1.92).toFixed(1));
      note = 'Unreconciled wholesale batch spike';
    } else if (i === 43) {
      val = 28.4;
      note = 'Partial reporting outage';
    }

    rows.push({
      id: `ret-${i}`,
      date,
      value: val,
      note,
    });

    // Insert a duplicate timestamp row for deduplication testing
    if (i === 29) {
      rows.push({
        id: `ret-${i}-dup`,
        date,
        value: Number(((val ?? base) + 6.4).toFixed(1)),
        note: 'Duplicate ledger feed',
      });
    }
  });

  return {
    id: 'retail-revenue',
    name: 'Retail E-Commerce Revenue',
    domain: 'Commercial Finance',
    description:
      'Monthly gross merchandise revenue across 5 years showing compound growth, strong Q4 holiday peaks, two missing months, one duplicate entry, and two anomalous spikes.',
    unit: 'USD Thousands',
    unitPrefix: '$',
    unitSuffix: 'k',
    frequency: 'monthly',
    defaultSeasonalPeriod: 12,
    recommendedModel: 'holt_winters',
    rows,
  };
}

function buildEnergyDemandDataset(): DatasetDefinition {
  const dates = generateMonthlyDates(2021, 1, 60);
  // Dual-peak winter heating + summer cooling seasonality
  const seasonalProfile = [
    68, 52, 12, -32, -46, 22, 84, 92, 26, -34, -18, 58,
  ];
  const rows: RawDataRow[] = [];

  dates.forEach((date, i) => {
    const base = 420 + i * 1.65;
    const season = seasonalProfile[i % 12];
    const noise = seededNoise(i + 91) * 11.4;
    let val: number | null = Number((base + season + noise).toFixed(1));
    let note: string | undefined;

    if (i === 9 || i === 31) {
      val = null;
      note = 'Substation telemetry gap';
    } else if (i === 26) {
      val = 842.0;
      note = 'Meter calibration spike';
    } else if (i === 49) {
      val = 148.5;
      note = 'Feed dropout';
    }

    rows.push({
      id: `eng-${i}`,
      date,
      value: val,
      note,
    });
  });

  return {
    id: 'grid-energy',
    name: 'Regional Grid Energy Load',
    domain: 'Utilities & Energy',
    description:
      'Monthly regional electricity load (GWh) featuring dual winter/summer thermal peaks, steady electrification growth, and telemetry drop-outs.',
    unit: 'Gigawatt-hours',
    unitSuffix: ' GWh',
    frequency: 'monthly',
    defaultSeasonalPeriod: 12,
    recommendedModel: 'seasonal_decomp',
    rows,
  };
}

function buildSaasSubscribersDataset(): DatasetDefinition {
  const dates = generateWeeklyDates('2024-01-01', 96);
  const rows: RawDataRow[] = [];

  dates.forEach((date, i) => {
    // Accelerating quadratic growth curve + subtle 4-week billing cycle
    const t = i / 95;
    const base = 1240 + 2100 * t + 1850 * t * t;
    const cycle = Math.sin((i * 2 * Math.PI) / 4) * 58;
    const noise = seededNoise(i + 204) * 44;
    let val: number | null = Math.round(base + cycle + noise);
    let note: string | undefined;

    if (i === 18 || i === 52 || i === 71) {
      val = null;
      note = 'ETL sync skipped';
    } else if (i === 35) {
      val = Math.round(base * 1.48);
      note = 'Bot signup burst before purge';
    } else if (i === 64) {
      val = Math.round(base * 0.42);
      note = 'Staging account filter error';
    }

    rows.push({
      id: `saas-${i}`,
      date,
      value: val,
      note,
    });

    if (i === 44) {
      rows.push({
        id: `saas-${i}-dup`,
        date,
        value: Math.round(base + cycle + 30),
        note: 'Retried weekly snapshot',
      });
    }
  });

  return {
    id: 'saas-active-accounts',
    name: 'Active Cloud Subscriptions',
    domain: 'SaaS Operations',
    description:
      'Weekly active paying accounts across 96 weeks exhibiting nonlinear accelerating adoption with periodic monthly billing waves and ingestion anomalies.',
    unit: 'Active Accounts',
    unitSuffix: '',
    frequency: 'weekly',
    defaultSeasonalPeriod: 4,
    recommendedModel: 'polynomial',
    rows,
  };
}

function buildClimateIndexDataset(): DatasetDefinition {
  const dates = generateMonthlyDates(2021, 1, 60);
  const rows: RawDataRow[] = [];

  dates.forEach((date, i) => {
    // Atmospheric CO2 concentration (ppm) pattern: steady secular climb + crisp 12-month biosphere cycle
    const base = 414.2 + i * 0.21;
    const biosphereCycle = 3.4 * Math.sin(((i - 1) * 2 * Math.PI) / 12) + 0.75 * Math.cos(((i - 1) * 4 * Math.PI) / 12);
    const noise = seededNoise(i + 311) * 0.32;
    let val: number | null = Number((base + biosphereCycle + noise).toFixed(2));
    let note: string | undefined;

    if (i === 23) {
      val = null;
      note = 'Observatory maintenance window';
    } else if (i === 40) {
      val = 447.8;
      note = 'Local volcanic vent interference';
    }

    rows.push({
      id: `co2-${i}`,
      date,
      value: val,
      note,
    });
  });

  return {
    id: 'atmospheric-co2',
    name: 'Atmospheric CO₂ Concentration',
    domain: 'Environmental Science',
    description:
      'Monthly atmospheric carbon dioxide measurements (ppm) combining a consistent secular climb with a clean 12-month Northern Hemisphere biosphere oscillation.',
    unit: 'Parts Per Million',
    unitSuffix: ' ppm',
    frequency: 'monthly',
    defaultSeasonalPeriod: 12,
    recommendedModel: 'holt_winters',
    rows,
  };
}

export const BUILTIN_DATASETS: DatasetDefinition[] = [
  buildRetailRevenueDataset(),
  buildEnergyDemandDataset(),
  buildSaasSubscribersDataset(),
  buildClimateIndexDataset(),
];

export function advanceDateLabel(lastDate: string, step: number, frequency: Frequency): string {
  // Handle YYYY-MM
  const ymMatch = /^(\d{4})-(\d{2})$/.exec(lastDate.trim());
  if (ymMatch) {
    const year = Number(ymMatch[1]);
    const month = Number(ymMatch[2]);
    const totalMonths = year * 12 + (month - 1) + step * (frequency === 'quarterly' ? 3 : 1);
    const nextYear = Math.floor(totalMonths / 12);
    const nextMonth = (totalMonths % 12) + 1;
    return `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
  }

  // Handle YYYY-MM-DD
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(lastDate.trim());
  if (ymdMatch) {
    const base = new Date(`${lastDate.trim()}T00:00:00Z`);
    if (!Number.isNaN(base.getTime())) {
      if (frequency === 'weekly') {
        const d = new Date(base.getTime() + step * 7 * 24 * 60 * 60 * 1000);
        return d.toISOString().slice(0, 10);
      }
      if (frequency === 'daily') {
        const d = new Date(base.getTime() + step * 24 * 60 * 60 * 1000);
        return d.toISOString().slice(0, 10);
      }
      if (frequency === 'monthly') {
        const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + step, base.getUTCDate()));
        return d.toISOString().slice(0, 10);
      }
      if (frequency === 'quarterly') {
        const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + step * 3, base.getUTCDate()));
        return d.toISOString().slice(0, 10);
      }
      const d = new Date(Date.UTC(base.getUTCFullYear() + step, base.getUTCMonth(), base.getUTCDate()));
      return d.toISOString().slice(0, 10);
    }
  }

  // Handle YYYY-Q#
  const qMatch = /^(\d{4})-Q([1-4])$/i.exec(lastDate.trim());
  if (qMatch) {
    const year = Number(qMatch[1]);
    const q = Number(qMatch[2]);
    const totalQ = year * 4 + (q - 1) + step;
    return `${Math.floor(totalQ / 4)}-Q${(totalQ % 4) + 1}`;
  }

  // Handle plain year YYYY
  const yMatch = /^(\d{4})$/.exec(lastDate.trim());
  if (yMatch) {
    return String(Number(yMatch[1]) + step);
  }

  return `T+${step}`;
}

export function formatMetricValue(
  value: number | null | undefined,
  dataset: Pick<DatasetDefinition, 'unitPrefix' | 'unitSuffix'>,
  decimals = 1
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const formatted = value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${dataset.unitPrefix ?? ''}${formatted}${dataset.unitSuffix ?? ''}`;
}
