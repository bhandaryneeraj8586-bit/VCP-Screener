import React, { useEffect, useRef, useState } from 'react';
import { Upload, X, Download, AlertCircle, CheckCircle2 } from 'lucide-react';
import { parseOHLCVImport, ParseResult, SAMPLE_CSV_TEMPLATE } from '../vcp/adjustments';
import { MAX_IMPORT_BYTES } from '../vcp/security';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmImport: (result: ParseResult, mode: 'replace' | 'merge') => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({ open, onClose, onConfirmImport }) => {
  const [rawText, setRawText] = useState('');
  const [defaultSymbol, setDefaultSymbol] = useState('CUSTOM');
  const [mode, setMode] = useState<'replace' | 'merge'>('merge');
  const [preview, setPreview] = useState<ParseResult | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      openerRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFileError(null);
    if (!file) return;
    if (!/\.(csv|json|txt)$/i.test(file.name)) {
      setFileError('Only .csv, .json, or .txt files are accepted.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setFileError(`File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max allowed is 5 MB.`);
      e.target.value = '';
      return;
    }
    const text = await file.text();
    setRawText(text);
    setPreview(parseOHLCVImport(text, defaultSymbol));
  };

  const handleValidate = () => {
    setFileError(null);
    setPreview(parseOHLCVImport(rawText, defaultSymbol));
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nepse-ohlcv-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const canApply = preview !== null && (preview.stocks.length > 0 || (preview.nepseBars?.length ?? 0) > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-surface border border-hairline rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-4">
          <div>
            <h2 id="import-modal-title" className="text-sm font-semibold text-ink">
              Import Licensed Daily OHLCV Data (AD Dates)
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Upload CSV or JSON with adjusted prices. Include symbol <span className="font-mono">NEPSE</span> to update the benchmark index.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-1.5 text-ink-muted hover:text-ink cursor-pointer rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {fileError && (
            <div role="alert" className="px-3.5 py-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-xs text-[#B91C1C] font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{fileError}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-subtle border border-hairline rounded-md text-ink hover:bg-hairline/50 cursor-pointer">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Choose CSV / JSON file
              <input type="file" accept=".csv,.json,.txt" onChange={handleFile} className="hidden" />
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 text-xs text-accent hover:underline cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download CSV template
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="imp-sym" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Default symbol (if CSV lacks symbol column)
              </label>
              <input
                id="imp-sym"
                type="text"
                value={defaultSymbol}
                onChange={(e) => setDefaultSymbol(e.target.value.toUpperCase())}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-subtle border border-hairline rounded-md text-ink"
              />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-ink-secondary mb-1">Import mode</span>
              <div className="flex items-center gap-1 bg-subtle border border-hairline rounded-md p-0.5">
                <button
                  type="button"
                  onClick={() => setMode('merge')}
                  className={`flex-1 py-1 text-xs font-medium rounded cursor-pointer ${
                    mode === 'merge' ? 'bg-surface text-ink border border-hairline' : 'text-ink-secondary'
                  }`}
                >
                  Merge / update
                </button>
                <button
                  type="button"
                  onClick={() => setMode('replace')}
                  className={`flex-1 py-1 text-xs font-medium rounded cursor-pointer ${
                    mode === 'replace' ? 'bg-surface text-ink border border-hairline' : 'text-ink-secondary'
                  }`}
                >
                  Replace universe
                </button>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="imp-text" className="block text-[11px] font-medium text-ink-secondary mb-1">
              Paste CSV or JSON rows
            </label>
            <textarea
              id="imp-text"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={SAMPLE_CSV_TEMPLATE}
              className="w-full p-2.5 text-xs font-mono bg-subtle border border-hairline rounded-md text-ink placeholder:text-ink-muted/60"
            />
          </div>

          {preview && (
            <div
              className={`p-3 rounded-md border text-xs space-y-1.5 ${
                canApply
                  ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#047857]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              }`}
            >
              <div className="flex items-center gap-1.5 font-medium">
                {canApply ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                <span>
                  Parsed {preview.rowCount} valid rows across {preview.stocks.length} stock symbol(s)
                  {preview.nepseBars ? ` + ${preview.nepseBars.length} NEPSE index rows` : ''}.
                </span>
              </div>
              {preview.errors.length > 0 && (
                <ul className="list-disc list-inside text-[#B91C1C] space-y-0.5">
                  {preview.errors.slice(0, 5).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
              {preview.warnings.length > 0 && (
                <ul className="list-disc list-inside text-[#B45309] space-y-0.5">
                  {preview.warnings.slice(0, 3).map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-hairline bg-subtle/50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium bg-surface border border-hairline rounded-md text-ink-secondary hover:text-ink cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleValidate}
            className="px-3.5 py-1.5 text-xs font-medium bg-surface border border-hairline rounded-md text-ink hover:bg-subtle cursor-pointer"
          >
            Validate
          </button>
          <button
            type="button"
            disabled={!canApply}
            onClick={() => {
              if (preview && canApply) {
                onConfirmImport(preview, mode);
                setRawText('');
                setPreview(null);
                onClose();
              }
            }}
            className="px-4 py-1.5 text-xs font-medium bg-accent hover:bg-accent-hover disabled:opacity-40 text-white rounded-md cursor-pointer disabled:cursor-not-allowed"
          >
            Import data
          </button>
        </div>
      </div>
    </div>
  );
};
