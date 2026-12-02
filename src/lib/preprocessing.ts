import {
  DatasetDefinition,
  Frequency,
  PreprocessingConfig,
  PreprocessingResult,
  ProcessedPoint,
  RawDataRow,
  RowStatus,
} from '../types/analytics';

export const DEFAULT_PREPROCESSING_CONFIG: PreprocessingConfig = {
  duplicateStrategy: 'average',
  missingStrategy: 'linear',
  outlierMethod: 'iqr',
  outlierSensitivity: 1.5,
  outlierTreatment: 'interpolate',
  smoothingWindow: 1,
};

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const variance = values.reduce((acc, v) => acc + (v - m) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return quantile(sorted, 0.5);
}

function linearInterpolateAt(arr: Array<number | null>, index: number): number {
  let prevIdx = index - 1;
  while (prevIdx >= 0 && arr[prevIdx] === null) prevIdx--;
  let nextIdx = index + 1;
  while (nextIdx < arr.length && arr[nextIdx] === null) nextIdx++;

  const prevVal = prevIdx >= 0 ? arr[prevIdx] : null;
  const nextVal = nextIdx < arr.length ? arr[nextIdx] : null;

  if (prevVal !== null && nextVal !== null) {
    const ratio = (index - prevIdx) / (nextIdx - prevIdx);
    return prevVal + (nextVal - prevVal) * ratio;
  }
  if (prevVal !== null) return prevVal;
  if (nextVal !== null) return nextVal;
  return 0;
}

export function preprocessDataset(
  rows: RawDataRow[],
  config: PreprocessingConfig,
  seasonalPeriod = 12
): PreprocessingResult {
  const rawRowCount = rows.length;
  const rawValidValues = rows
    .map((r) => r.value)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const meanBefore = mean(rawValidValues);
  const stdBefore = stdDev(rawValidValues);

  // Step 1: Resolve duplicate timestamps
  const grouped = new Map<string, RawDataRow[]>();
  const dateOrder: string[] = [];
  for (const row of rows) {
    const key = row.date.trim();
    if (!grouped.has(key)) {
      grouped.set(key, []);
      dateOrder.push(key);
    }
    grouped.get(key)!.push(row);
  }

  let duplicatesResolved = 0;
  const deduped: Array<{
    date: string;
    rawValue: number | null;
    wasDuplicate: boolean;
    duplicateDetail: string;
  }> = [];

  for (const date of dateOrder) {
    const bucket = grouped.get(date)!;
    if (bucket.length === 1) {
      deduped.push({
        date,
        rawValue: bucket[0].value,
        wasDuplicate: false,
        duplicateDetail: '',
      });
    } else {
      duplicatesResolved += bucket.length - 1;
      const validNums = bucket
        .map((b) => b.value)
        .filter((v): v is number => v !== null && Number.isFinite(v));

      let resolved: number | null = null;
      if (validNums.length > 0) {
        if (config.duplicateStrategy === 'first') {
          resolved = validNums[0];
        } else if (config.duplicateStrategy === 'last') {
          resolved = validNums[validNums.length - 1];
        } else {
          resolved = Number(mean(validNums).toFixed(2));
        }
      }

      deduped.push({
        date,
        rawValue: resolved,
        wasDuplicate: true,
        duplicateDetail: `Merged ${bucket.length} entries (${config.duplicateStrategy})`,
      });
    }
  }

  // Step 2: Handle missing values
  const missingCount = deduped.filter((d) => d.rawValue === null).length;
  let missingImputed = 0;
  let missingDropped = 0;

  interface WorkingItem {
    date: string;
    rawValue: number | null;
    value: number;
    wasMissing: boolean;
    wasDuplicate: boolean;
    status: RowStatus;
    statusDetail: string;
    isOutlier: boolean;
  }

  const working: WorkingItem[] = [];
  const rawSeriesForInterp = deduped.map((d) => d.rawValue);

  for (let i = 0; i < deduped.length; i++) {
    const item = deduped[i];
    if (item.rawValue === null) {
      if (config.missingStrategy === 'drop') {
        missingDropped += 1;
        continue;
      }

      let imputed = 0;
      let detail = '';

      if (config.missingStrategy === 'linear') {
        imputed = linearInterpolateAt(rawSeriesForInterp, i);
        detail = 'Imputed via linear interpolation';
      } else if (config.missingStrategy === 'forward') {
        let prev = i - 1;
        while (prev >= 0 && rawSeriesForInterp[prev] === null) prev--;
        if (prev >= 0 && rawSeriesForInterp[prev] !== null) {
          imputed = rawSeriesForInterp[prev]!;
          detail = 'Imputed via forward fill (LOCF)';
        } else {
          imputed = linearInterpolateAt(rawSeriesForInterp, i);
          detail = 'Imputed via nearest value';
        }
      } else {
        // Seasonal same-phase mean
        const samePhase: number[] = [];
        for (let j = 0; j < rawSeriesForInterp.length; j++) {
          if (j % seasonalPeriod === i % seasonalPeriod && rawSeriesForInterp[j] !== null) {
            samePhase.push(rawSeriesForInterp[j]!);
          }
        }
        if (samePhase.length > 0) {
          imputed = mean(samePhase);
          detail = `Imputed via seasonal phase mean (period ${seasonalPeriod})`;
        } else {
          imputed = linearInterpolateAt(rawSeriesForInterp, i);
          detail = 'Imputed via linear fallback';
        }
      }

      missingImputed += 1;
      working.push({
        date: item.date,
        rawValue: null,
        value: Number(imputed.toFixed(2)),
        wasMissing: true,
        wasDuplicate: item.wasDuplicate,
        status: 'imputed',
        statusDetail: detail,
        isOutlier: false,
      });
    } else {
      working.push({
        date: item.date,
        rawValue: item.rawValue,
        value: item.rawValue,
        wasMissing: false,
        wasDuplicate: item.wasDuplicate,
        status: item.wasDuplicate ? 'duplicate_merged' : 'original',
        statusDetail: item.wasDuplicate ? item.duplicateDetail : 'Verified observation',
        isOutlier: false,
      });
    }
  }

  // Step 3: Outlier Detection using detrended residuals so upward-trending endpoints aren't falsely flagged
  let outliersDetected = 0;
  let outliersTreated = 0;
  let lowerFence: number | null = null;
  let upperFence: number | null = null;

  if (config.outlierMethod !== 'none' && working.length >= 6) {
    const n = working.length;
    // Compute local rolling median baseline (window 5) to detect true point anomalies in trending data
    const baselines: number[] = working.map((_, i) => {
      const windowVals: number[] = [];
      for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) {
        if (k !== i) windowVals.push(working[k].value);
      }
      return median(windowVals);
    });

    const deviations = working.map((w, i) => w.value - baselines[i]);
    const sortedDev = [...deviations].sort((a, b) => a - b);

    let lowThreshold = -Infinity;
    let highThreshold = Infinity;

    if (config.outlierMethod === 'iqr') {
      const q1 = quantile(sortedDev, 0.25);
      const q3 = quantile(sortedDev, 0.75);
      const iqr = Math.max(q3 - q1, 1e-6);
      lowThreshold = q1 - config.outlierSensitivity * iqr;
      highThreshold = q3 + config.outlierSensitivity * iqr;
      const medVal = median(working.map((w) => w.value));
      lowerFence = Number((medVal + lowThreshold).toFixed(2));
      upperFence = Number((medVal + highThreshold).toFixed(2));
    } else {
      // Modified Z-score via MAD (robust to extreme spikes)
      const medDev = median(deviations);
      const absDevs = deviations.map((d) => Math.abs(d - medDev));
      const mad = Math.max(median(absDevs), 1e-6);
      const scale = mad / 0.6745;
      lowThreshold = medDev - config.outlierSensitivity * scale;
      highThreshold = medDev + config.outlierSensitivity * scale;
      const medVal = median(working.map((w) => w.value));
      lowerFence = Number((medVal + lowThreshold).toFixed(2));
      upperFence = Number((medVal + highThreshold).toFixed(2));
    }

    const outlierIndices: number[] = [];
    for (let i = 0; i < n; i++) {
      if (working[i].wasMissing) continue;
      if (deviations[i] < lowThreshold || deviations[i] > highThreshold) {
        working[i].isOutlier = true;
        outlierIndices.push(i);
      }
    }

    outliersDetected = outlierIndices.length;

    if (outliersDetected > 0) {
      if (config.outlierTreatment === 'keep') {
        for (const idx of outlierIndices) {
          working[idx].status = 'outlier_flagged';
          working[idx].statusDetail = `Detected anomaly (${config.outlierMethod.toUpperCase()}), kept raw`;
        }
      } else if (config.outlierTreatment === 'winsorize') {
        for (const idx of outlierIndices) {
          const cap =
            deviations[idx] > highThreshold
              ? baselines[idx] + highThreshold
              : baselines[idx] + lowThreshold;
          const prev = working[idx].value;
          working[idx].value = Number(cap.toFixed(2));
          working[idx].status = 'outlier_capped';
          working[idx].statusDetail = `Winsorized from ${prev.toFixed(1)} to ${cap.toFixed(1)}`;
          outliersTreated += 1;
        }
      } else if (config.outlierTreatment === 'interpolate') {
        const masked: Array<number | null> = working.map((w) => (w.isOutlier ? null : w.value));
        for (const idx of outlierIndices) {
          const prev = working[idx].value;
          const interp = linearInterpolateAt(masked, idx);
          working[idx].value = Number(interp.toFixed(2));
          working[idx].status = 'outlier_interpolated';
          working[idx].statusDetail = `Replaced spike (${prev.toFixed(1)}) via interpolation`;
          outliersTreated += 1;
        }
      }
    }
  }

  // Step 4: Optional centered moving average smoothing
  if (config.smoothingWindow > 1 && working.length >= config.smoothingWindow) {
    const half = Math.floor(config.smoothingWindow / 2);
    const originalVals = working.map((w) => w.value);
    for (let i = 0; i < working.length; i++) {
      const start = Math.max(0, i - half);
      const end = Math.min(working.length - 1, i + half);
      let sum = 0;
      let count = 0;
      for (let j = start; j <= end; j++) {
        sum += originalVals[j];
        count += 1;
      }
      working[i].value = Number((sum / count).toFixed(2));
      if (working[i].status === 'original') {
        working[i].status = 'smoothed';
        working[i].statusDetail = `${config.smoothingWindow}-period centered moving average`;
      }
    }
  }

  const cleanedValues = working.map((w) => w.value);
  const points: ProcessedPoint[] = working.map((w, idx) => ({
    index: idx,
    date: w.date,
    rawValue: w.rawValue,
    cleanedValue: w.value,
    status: w.status,
    statusDetail: w.statusDetail,
    isOutlier: w.isOutlier,
    wasMissing: w.wasMissing,
    wasDuplicate: w.wasDuplicate,
  }));

  return {
    points,
    summary: {
      rawRowCount,
      cleanedRowCount: points.length,
      duplicatesResolved,
      missingCount,
      missingImputed,
      missingDropped,
      outliersDetected,
      outliersTreated,
      lowerFence,
      upperFence,
      meanBefore: Number(meanBefore.toFixed(2)),
      meanAfter: Number(mean(cleanedValues).toFixed(2)),
      stdBefore: Number(stdBefore.toFixed(2)),
      stdAfter: Number(stdDev(cleanedValues).toFixed(2)),
      minValue: cleanedValues.length ? Math.min(...cleanedValues) : 0,
      maxValue: cleanedValues.length ? Math.max(...cleanedValues) : 0,
    },
  };
}

export interface ParsedCsvPreview {
  headers: string[];
  rows: string[][];
  suggestedDateCol: number;
  suggestedValueCol: number;
}

export function parseCsvText(csvText: string): ParsedCsvPreview {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('CSV must contain a header row and at least one data row.');
  }

  const splitLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = splitLine(lines[0]);
  const rows = lines.slice(1).map(splitLine).filter((r) => r.length >= 2);

  if (headers.length < 2 || rows.length < 6) {
    throw new Error('CSV needs at least 2 columns (date/period and numeric value) and at least 6 rows.');
  }

  // Detect likely date column and numeric target column
  let suggestedDateCol = 0;
  let suggestedValueCol = 1;

  headers.forEach((h, idx) => {
    const lower = h.toLowerCase();
    if (/(date|time|month|year|week|period|quarter|day)/.test(lower)) {
      suggestedDateCol = idx;
    }
  });

  for (let col = 0; col < headers.length; col++) {
    if (col === suggestedDateCol) continue;
    const sample = rows.slice(0, Math.min(12, rows.length));
    const numericCount = sample.filter((r) => {
      const cleaned = (r[col] ?? '').replace(/[$,%\s]/g, '');
      return cleaned !== '' && !Number.isNaN(Number(cleaned));
    }).length;
    if (numericCount >= Math.ceil(sample.length * 0.6)) {
      suggestedValueCol = col;
      break;
    }
  }

  return { headers, rows, suggestedDateCol, suggestedValueCol };
}

export function buildDatasetFromCsv(
  fileName: string,
  parsed: ParsedCsvPreview,
  dateColIndex: number,
  valueColIndex: number,
  frequency: Frequency
): DatasetDefinition {
  const rows: RawDataRow[] = parsed.rows.map((cells, i) => {
    const dateVal = (cells[dateColIndex] ?? `Period ${i + 1}`).trim();
    const rawStr = (cells[valueColIndex] ?? '').replace(/[$,%\s]/g, '');
    const parsedNum =
      rawStr === '' || /^(na|n\/a|null|nan|-)$/i.test(rawStr) ? null : Number(rawStr);
    return {
      id: `csv-${i}`,
      date: dateVal || `Period ${i + 1}`,
      value: parsedNum !== null && Number.isFinite(parsedNum) ? parsedNum : null,
    };
  });

  const seasonalMap: Record<Frequency, number> = {
    monthly: 12,
    quarterly: 4,
    weekly: 4,
    daily: 7,
    yearly: 1,
  };

  const cleanName = fileName.replace(/\.csv$/i, '').replace(/[_-]+/g, ' ').trim();
  const valueHeader = parsed.headers[valueColIndex] ?? 'Value';

  return {
    id: `custom-${Date.now()}`,
    name: cleanName || 'Uploaded Dataset',
    domain: 'Custom CSV Import',
    description: `Imported ${rows.length} historical observations for "${valueHeader}" indexed by "${parsed.headers[dateColIndex] ?? 'Date'}".`,
    unit: valueHeader,
    unitPrefix: '',
    unitSuffix: '',
    frequency,
    defaultSeasonalPeriod: seasonalMap[frequency],
    recommendedModel: seasonalMap[frequency] > 1 && rows.length >= seasonalMap[frequency] * 2 ? 'holt_winters' : 'holt',
    rows,
    isCustom: true,
  };
}
