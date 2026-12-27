import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type { AppLanguage, BillCharge, DecodedBill } from '../../api/_lib/types';
import { decodeBillImage, explainBillCharges } from '../lib/api';
import {
  formatNumber,
  formatPKR,
  getBillMissingFields,
  parseOptionalNumber,
} from '../lib/calculations';
import type { PreparedImage } from '../lib/imageUtils';
import { ImageUploader } from './ImageUploader';

interface BillDecoderTabProps {
  bill: DecodedBill;
  billPreviewUrl: string | null;
  hasExtractedBill: boolean;
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  onBillChange: (next: DecodedBill) => void;
  onBillExtracted: (next: DecodedBill, previewUrl: string) => void;
  onClearBill: () => void;
  onGoToMeterCheck: () => void;
  onGoToComplaint: () => void;
}

function TextField({
  id,
  label,
  value,
  placeholder,
  isMissing,
  mono,
  type = 'text',
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  isMissing: boolean;
  mono?: boolean;
  type?: 'text' | 'date';
  onChange: (val: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-ink-secondary">
          {label}
        </label>
        {isMissing && (
          <span className="text-[11px] font-medium text-warn">Please enter</span>
        )}
      </div>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full min-h-[44px] rounded-lg border px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand transition-colors ${
          mono ? 'font-mono tabular-nums' : ''
        } ${
          isMissing
            ? 'border-warn-line bg-warn-soft/50'
            : 'border-line bg-surface hover:border-line-strong'
        }`}
      />
    </div>
  );
}

function NumberField({
  id,
  label,
  value,
  placeholder,
  isMissing,
  onChange,
}: {
  id: string;
  label: string;
  value: number | null;
  placeholder: string;
  isMissing: boolean;
  onChange: (val: number | null) => void;
}) {
  return (
    <TextField
      id={id}
      label={label}
      value={value === null ? '' : String(value)}
      placeholder={placeholder}
      isMissing={isMissing}
      mono
      onChange={(raw) => onChange(parseOptionalNumber(raw))}
    />
  );
}

export function BillDecoderTab({
  bill,
  billPreviewUrl,
  hasExtractedBill,
  language,
  onLanguageChange,
  onBillChange,
  onBillExtracted,
  onClearBill,
  onGoToMeterCheck,
  onGoToComplaint,
}: BillDecoderTabProps) {
  const [isDecoding, setIsDecoding] = useState(false);
  const [isRefreshingExplanations, setIsRefreshingExplanations] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);

  const missingFields = hasExtractedBill ? getBillMissingFields(bill) : [];

  // Deterministic math check in code
  const computedUnits =
    bill.previousReading !== null && bill.presentReading !== null
      ? Number((bill.presentReading - bill.previousReading).toFixed(2))
      : null;

  const unitsMismatch =
    computedUnits !== null &&
    bill.units !== null &&
    Math.abs(computedUnits - bill.units) > 1;

  const chargesSum =
    bill.charges.length > 0 && bill.charges.some((c) => c.amount !== null)
      ? bill.charges.reduce((acc, c) => acc + (c.amount ?? 0), 0)
      : null;

  async function handleImageReady(prepared: PreparedImage) {
    setErrorMessage(null);
    setStatusNotice(null);
    setPendingPreview(prepared.previewUrl);
    setIsDecoding(true);

    try {
      const result = await decodeBillImage(prepared.imageBase64, prepared.mimeType);
      if (!result.isValidBill || !result.bill) {
        setErrorMessage(
          result.rejectionReason ||
            'This photo does not appear to be an electricity bill. Please upload a clear bill image.'
        );
        setPendingPreview(null);
        return;
      }

      onBillExtracted(result.bill, prepared.previewUrl);
      setPendingPreview(null);
      const countMissing = getBillMissingFields(result.bill).length;
      if (countMissing > 0) {
        setStatusNotice(
          `Extracted your bill. ${countMissing} field${countMissing > 1 ? 's were' : ' was'} unclear or missing—please check highlighted boxes below.`
        );
      } else {
        setStatusNotice('Bill details extracted. Review any values below and correct if needed.');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not analyze the bill photo. Please try again.'
      );
      setPendingPreview(null);
    } finally {
      setIsDecoding(false);
    }
  }

  function updateField<K extends keyof DecodedBill>(key: K, value: DecodedBill[K]) {
    onBillChange({ ...bill, [key]: value });
  }

  function updateCharge(id: string, patch: Partial<BillCharge>) {
    onBillChange({
      ...bill,
      charges: bill.charges.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  }

  function addCharge() {
    const newCharge: BillCharge = {
      id: `charge-manual-${Date.now()}`,
      label: '',
      amount: null,
      category: 'Other',
      explanationEn: 'Add the charge label and click Update explanations for a plain-language summary.',
      explanationUr: 'چارج کا نام درج کریں اور آسان وضاحت کے لیے اپ ڈیٹ بٹن دبائیں۔',
      needsReview: true,
    };
    onBillChange({ ...bill, charges: [...bill.charges, newCharge] });
  }

  function removeCharge(id: string) {
    onBillChange({ ...bill, charges: bill.charges.filter((c) => c.id !== id) });
  }

  async function handleRefreshExplanations() {
    const namedCharges = bill.charges.filter((c) => c.label.trim().length > 0);
    if (namedCharges.length === 0) {
      setErrorMessage('Add at least one charge name before refreshing explanations.');
      return;
    }

    setErrorMessage(null);
    setStatusNotice(null);
    setIsRefreshingExplanations(true);
    try {
      const result = await explainBillCharges({
        company: bill.company,
        billingMonth: bill.billingMonth,
        charges: namedCharges.map((c) => ({
          id: c.id,
          label: c.label,
          amount: c.amount,
          category: c.category,
        })),
      });

      const byId = new Map(result.explanations.map((e) => [e.id, e]));
      onBillChange({
        ...bill,
        charges: bill.charges.map((c) => {
          const updated = byId.get(c.id);
          if (!updated) return c;
          return {
            ...c,
            explanationEn: updated.explanationEn,
            explanationUr: updated.explanationUr,
            needsReview: c.amount === null,
          };
        }),
      });
      setStatusNotice('Charge explanations updated in English and Urdu.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not update charge explanations right now.'
      );
    } finally {
      setIsRefreshingExplanations(false);
    }
  }

  const activePreview = pendingPreview || billPreviewUrl;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-ink">
          Bill Decoder
        </h1>
        <p className="max-w-2xl text-sm sm:text-[15px] text-ink-secondary leading-relaxed">
          Upload a clear photo of your Pakistani electricity bill. Unreadable values stay blank so
          you can verify and enter them yourself—never guessed.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3.5 text-sm text-danger"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-semibold">Could not decode bill</p>
            <p className="text-danger/90 leading-relaxed">{errorMessage}</p>
          </div>
        </div>
      )}

      {statusNotice && !errorMessage && (
        <div className="rounded-xl border border-line bg-brand-soft/70 px-4 py-3 text-sm text-brand">
          {statusNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Photo uploader */}
        <section className="lg:col-span-5 rounded-xl border border-line bg-surface p-4 sm:p-5">
          <ImageUploader
            idPrefix="bill-upload"
            title="Upload electricity bill"
            description="Supports LESCO, K-Electric, IESCO, MEPCO, FESCO, GEPCO, PESCO, HESCO, SEPCO, QESCO, and TESCO bills."
            tips={[
              'Lay the bill flat in bright daylight with no shadow over the numbers.',
              'Capture the top reference area, meter readings, total payable, and itemized charges.',
            ]}
            previewUrl={activePreview}
            isLoading={isDecoding}
            loadingLabel="Reading your bill and explaining each charge..."
            onImageReady={handleImageReady}
            onClear={() => {
              setErrorMessage(null);
              setStatusNotice(null);
              setPendingPreview(null);
              onClearBill();
            }}
            onError={(msg) => setErrorMessage(msg)}
          />
        </section>

        {/* Right: Extracted fields (editable) */}
        <section className="lg:col-span-7 rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Bill summary</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {hasExtractedBill
                  ? missingFields.length > 0
                    ? `${missingFields.length} field${missingFields.length > 1 ? 's' : ''} need review · Click any box to edit`
                    : 'All key fields extracted · Click any box to correct'
                  : 'Extracted values appear here after upload, or type them in manually'}
              </p>
            </div>
            {bill.amountPayableWithinDueDate !== null && (
              <div className="text-right">
                <p className="text-xs text-ink-muted">Payable within due date</p>
                <p className="font-mono text-xl font-semibold text-ink tabular-nums">
                  {formatPKR(bill.amountPayableWithinDueDate)}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              id="bill-company"
              label="Electricity company"
              value={bill.company ?? ''}
              placeholder="e.g. LESCO, K-Electric, IESCO"
              isMissing={hasExtractedBill && !bill.company}
              onChange={(v) => updateField('company', v || null)}
            />
            <TextField
              id="bill-month"
              label="Billing month"
              value={bill.billingMonth ?? ''}
              placeholder="e.g. July 2026"
              isMissing={hasExtractedBill && !bill.billingMonth}
              onChange={(v) => updateField('billingMonth', v || null)}
            />
            <TextField
              id="bill-ref"
              label="Reference / Consumer number"
              value={bill.referenceNumber ?? ''}
              placeholder="Enter from top of bill"
              mono
              isMissing={hasExtractedBill && !bill.referenceNumber}
              onChange={(v) => updateField('referenceNumber', v || null)}
            />
            <TextField
              id="bill-name"
              label="Consumer name (optional)"
              value={bill.consumerName ?? ''}
              placeholder="Name printed on bill"
              isMissing={false}
              onChange={(v) => updateField('consumerName', v || null)}
            />
            <NumberField
              id="bill-prev-reading"
              label="Previous reading"
              value={bill.previousReading}
              placeholder="e.g. 12450"
              isMissing={hasExtractedBill && bill.previousReading === null}
              onChange={(v) => updateField('previousReading', v)}
            />
            <NumberField
              id="bill-present-reading"
              label="Present reading"
              value={bill.presentReading}
              placeholder="e.g. 12640"
              isMissing={hasExtractedBill && bill.presentReading === null}
              onChange={(v) => updateField('presentReading', v)}
            />
            <NumberField
              id="bill-units"
              label="Units consumed"
              value={bill.units}
              placeholder="e.g. 190"
              isMissing={hasExtractedBill && bill.units === null}
              onChange={(v) => updateField('units', v)}
            />
            <TextField
              id="bill-reading-date"
              label="Reading date (optional)"
              value={bill.readingDate ?? ''}
              placeholder="YYYY-MM-DD"
              mono
              isMissing={false}
              onChange={(v) => updateField('readingDate', v || null)}
            />
            <NumberField
              id="bill-amount-due"
              label="Amount within due date (PKR)"
              value={bill.amountPayableWithinDueDate}
              placeholder="e.g. 5420"
              isMissing={hasExtractedBill && bill.amountPayableWithinDueDate === null}
              onChange={(v) => updateField('amountPayableWithinDueDate', v)}
            />
            <TextField
              id="bill-due-date"
              label="Due date"
              value={bill.dueDate ?? ''}
              placeholder="YYYY-MM-DD or printed date"
              mono
              isMissing={hasExtractedBill && !bill.dueDate}
              onChange={(v) => updateField('dueDate', v || null)}
            />
            <NumberField
              id="bill-amount-after"
              label="Amount after due date (optional)"
              value={bill.amountPayableAfterDueDate}
              placeholder="Printed late amount"
              isMissing={false}
              onChange={(v) => updateField('amountPayableAfterDueDate', v)}
            />
          </div>

          {unitsMismatch && computedUnits !== null && bill.units !== null && (
            <div className="flex items-start gap-2.5 rounded-lg border border-warn-line bg-warn-soft px-3.5 py-2.5 text-xs text-warn leading-relaxed">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Present minus previous reading equals{' '}
                <strong className="font-mono tabular-nums">{formatNumber(computedUnits, 1)}</strong>{' '}
                units, which differs from the entered{' '}
                <strong className="font-mono tabular-nums">{formatNumber(bill.units, 1)}</strong>{' '}
                units. Please double-check the bill readings.
              </span>
            </div>
          )}

          {bill.notes.length > 0 && (
            <div className="rounded-lg bg-surface-muted px-4 py-3 space-y-1">
              <p className="text-xs font-semibold text-ink">Reader notes</p>
              <ul className="space-y-1 text-xs text-ink-secondary">
                {bill.notes.map((note, idx) => (
                  <li key={idx}>• {note}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onGoToMeterCheck}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Check current meter
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onGoToComplaint}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Draft complaint letter
            </button>
          </div>
        </section>
      </div>

      {/* Itemized charges breakdown with English / Urdu toggle */}
      <section className="rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-ink">Charges explained</h2>
            <p className="text-xs text-ink-muted">
              Plain-language notes based strictly on what is printed on your bill
              {chargesSum !== null && (
                <>
                  {' '}
                  · Itemized sum:{' '}
                  <span className="font-mono tabular-nums text-ink-secondary">
                    {formatPKR(chargesSum)}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Functional English / Urdu segmented toggle */}
            <div
              role="group"
              aria-label="Explanation language"
              className="inline-flex items-center rounded-lg border border-line bg-surface-muted p-0.5"
            >
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                className={`min-h-[38px] rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === 'en'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('ur')}
                className={`min-h-[38px] rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === 'ur'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                اردو
              </button>
            </div>

            {bill.charges.length > 0 && (
              <button
                type="button"
                onClick={handleRefreshExplanations}
                disabled={isRefreshingExplanations}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              >
                {isRefreshingExplanations ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 text-ink-secondary" aria-hidden="true" />
                )}
                Update explanations
              </button>
            )}

            <button
              type="button"
              onClick={addCharge}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-ink-secondary" aria-hidden="true" />
              Add charge
            </button>
          </div>
        </div>

        {isDecoding ? (
          <div className="space-y-3 py-2" aria-label="Loading charges">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-14 animate-pulse rounded-lg bg-surface-muted" />
            ))}
          </div>
        ) : bill.charges.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm font-medium text-ink">No itemized charges yet</p>
            <p className="mx-auto max-w-md text-xs text-ink-muted leading-relaxed">
              Upload a bill photo above to extract each charge line with plain English and Urdu
              explanations, or click &ldquo;Add charge&rdquo; to enter a line item manually.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {bill.charges.map((charge) => {
              const explanation =
                language === 'ur' ? charge.explanationUr : charge.explanationEn;
              return (
                <div
                  key={charge.id}
                  className="grid grid-cols-1 gap-3 py-4 lg:grid-cols-12 lg:items-start lg:gap-4"
                >
                  <div className="lg:col-span-4 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label="Charge label"
                        value={charge.label}
                        placeholder="e.g. Fuel Price Adjustment"
                        onChange={(e) => updateCharge(charge.id, { label: e.target.value })}
                        className="w-full min-h-[40px] rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm font-medium text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                      />
                    </div>
                    <p className="px-0.5 text-xs text-ink-muted">
                      {charge.category || 'Bill line item'}
                      {charge.needsReview && (
                        <>
                          {' '}
                          <span aria-hidden="true">·</span>{' '}
                          <span className="text-warn font-medium">Check against bill</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="lg:col-span-2 flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label="Charge amount in PKR"
                      value={charge.amount === null ? '' : String(charge.amount)}
                      placeholder="Amount"
                      onChange={(e) =>
                        updateCharge(charge.id, { amount: parseOptionalNumber(e.target.value) })
                      }
                      className={`w-full min-h-[40px] rounded-lg border px-2.5 py-1.5 text-sm font-mono tabular-nums text-right focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 ${
                        charge.amount === null
                          ? 'border-warn-line bg-warn-soft/50 text-ink'
                          : 'border-line bg-surface text-ink'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => removeCharge(charge.id)}
                      aria-label={`Remove ${charge.label || 'charge'}`}
                      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-muted hover:text-danger hover:bg-danger-soft transition-colors shrink-0 lg:hidden cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="lg:col-span-5 flex items-start">
                    <p
                      dir={language === 'ur' ? 'rtl' : 'ltr'}
                      className={`w-full text-sm text-ink-secondary ${
                        language === 'ur'
                          ? 'font-urdu text-right text-[15px]'
                          : 'leading-relaxed'
                      }`}
                    >
                      {explanation}
                    </p>
                  </div>

                  <div className="hidden lg:flex lg:col-span-1 lg:justify-end">
                    <button
                      type="button"
                      onClick={() => removeCharge(charge.id)}
                      aria-label={`Remove ${charge.label || 'charge'}`}
                      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-muted hover:text-danger hover:bg-danger-soft transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
