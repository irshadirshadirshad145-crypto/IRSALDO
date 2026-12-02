import React, { useRef, useState } from 'react';
import { Upload, X, FileSpreadsheet, AlertCircle } from 'lucide-react';
import { DatasetDefinition, Frequency } from '../types/analytics';
import {
  buildDatasetFromCsv,
  ParsedCsvPreview,
  parseCsvText,
} from '../lib/preprocessing';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (dataset: DatasetDefinition) => void;
}

const SAMPLE_CSV_SNIPPET = `Date,Revenue_USD_K
2023-01,142.5
2023-02,138.0
2023-03,154.2
2023-04,161.8
2023-05,
2023-06,178.4
2023-07,172.1
2023-08,185.0
2023-09,192.3
2023-10,204.5
2023-11,246.0
2023-12,289.4
2024-01,168.2
2024-02,164.7
2024-03,182.9
2024-04,191.5
2024-05,365.0
2024-06,208.3
2024-07,201.9
2024-08,214.6
2024-09,226.4
2024-10,238.9
2024-11,284.2
2024-12,331.8`;

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  onClose,
  onImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string>('Custom_Historical_Series.csv');
  const [rawText, setRawText] = useState<string>('');
  const [parsed, setParsed] = useState<ParsedCsvPreview | null>(null);
  const [dateCol, setDateCol] = useState<number>(0);
  const [valueCol, setValueCol] = useState<number>(1);
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleParseText = (text: string, name?: string) => {
    setRawText(text);
    if (name) setFileName(name);
    setError(null);
    if (!text.trim()) {
      setParsed(null);
      return;
    }
    try {
      const result = parseCsvText(text);
      setParsed(result);
      setDateCol(result.suggestedDateCol);
      setValueCol(result.suggestedValueCol);
    } catch (err) {
      setParsed(null);
      setError(err instanceof Error ? err.message : 'Unable to parse CSV content.');
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      handleParseText(content, file.name);
    };
    reader.onerror = () => {
      setError('Failed to read the selected file.');
    };
    reader.readAsText(file);
  };

  const handleLoadSample = () => {
    handleParseText(SAMPLE_CSV_SNIPPET, 'Sample_Monthly_Sales.csv');
    setFrequency('monthly');
  };

  const handleConfirm = () => {
    if (!parsed) return;
    if (dateCol === valueCol) {
      setError('Please select distinct columns for the time index and numeric target.');
      return;
    }
    const dataset = buildDatasetFromCsv(fileName, parsed, dateCol, valueCol, frequency);
    onImport(dataset);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="csv-import-title"
              className="text-base font-semibold text-slate-900"
            >
              Import Historical CSV Dataset
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload a CSV file or paste tabular time-series data to clean and forecast.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" />
              Choose CSV File
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Paste Example CSV
            </button>
            {parsed && (
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {fileName} · {parsed.rows.length} rows · {parsed.headers.length} columns
              </span>
            )}
          </div>

          <div>
            <label
              htmlFor="csv-paste-area"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Or paste CSV text directly (header row required)
            </label>
            <textarea
              id="csv-paste-area"
              rows={5}
              value={rawText}
              onChange={(e) => handleParseText(e.target.value)}
              placeholder="Date,Value&#10;2024-01,120.5&#10;2024-02,126.0"
              className="w-full px-3 py-2 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {parsed && (
            <div className="space-y-4 pt-2 border-t border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="date-col-select"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Time / Period Column
                  </label>
                  <select
                    id="date-col-select"
                    value={dateCol}
                    onChange={(e) => setDateCol(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
                  >
                    {parsed.headers.map((h, i) => (
                      <option key={`${h}-${i}`} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="value-col-select"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Numeric Target Column
                  </label>
                  <select
                    id="value-col-select"
                    value={valueCol}
                    onChange={(e) => setValueCol(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
                  >
                    {parsed.headers.map((h, i) => (
                      <option key={`${h}-${i}`} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="freq-select"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Observation Frequency
                  </label>
                  <select
                    id="freq-select"
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as Frequency)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="weekly">Weekly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="daily">Daily</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  Preview (first 5 rows)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        {parsed.headers.map((h, idx) => (
                          <th
                            key={`${h}-${idx}`}
                            className={`px-3.5 py-2 font-medium ${
                              idx === dateCol || idx === valueCol
                                ? 'text-blue-800 bg-blue-50/40'
                                : ''
                            }`}
                          >
                            {h}
                            {idx === dateCol && ' (Time)'}
                            {idx === valueCol && ' (Target)'}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {parsed.rows.slice(0, 5).map((row, rIdx) => (
                        <tr key={rIdx}>
                          {parsed.headers.map((_, cIdx) => (
                            <td key={cIdx} className="px-3.5 py-2 text-slate-700">
                              {row[cIdx] || '— (missing)'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!parsed}
            onClick={handleConfirm}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Load Dataset into Workbench
          </button>
        </div>
      </div>
    </div>
  );
};
