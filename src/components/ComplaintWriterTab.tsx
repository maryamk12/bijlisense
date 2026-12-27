import { AlertTriangle, Check, Copy, Download, FileText, Loader2 } from 'lucide-react';
import { useState } from 'react';
import type { AppLanguage, DecodedBill } from '../../api/_lib/types';
import { draftComplaintLetter } from '../lib/api';
import { formatNumber, formatPKR, getBillMissingFields } from '../lib/calculations';

export interface ComplaintState {
  problemDescription: string;
  senderName: string;
  senderPhone: string;
  senderAddress: string;
  subject: string;
  letter: string;
  missingFields: string[];
  draftLanguage: AppLanguage;
}

interface ComplaintWriterTabProps {
  bill: DecodedBill;
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  state: ComplaintState;
  onStateChange: (next: ComplaintState) => void;
}

const COMMON_ISSUES = [
  'The reading printed on my bill is higher than my actual meter reading.',
  'I appear to have been charged on an estimated reading instead of an actual meter reading.',
  'There are unexpected arrears on this bill even though previous bills were paid.',
  'My electricity meter display looks faulty or appears to be recording unusually fast.',
  'I would like written clarification of the adjustment charges listed on this bill.',
];

export function ComplaintWriterTab({
  bill,
  language,
  onLanguageChange,
  state,
  onStateChange,
}: ComplaintWriterTabProps) {
  const [isDrafting, setIsDrafting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedState, setCopiedState] = useState(false);

  const missingFromBill = getBillMissingFields(bill);

  async function handleGenerate() {
    if (state.problemDescription.trim().length < 10) {
      setErrorMessage('Please describe your issue in at least one short sentence before generating the letter.');
      return;
    }

    setErrorMessage(null);
    setIsDrafting(true);
    try {
      const response = await draftComplaintLetter({
        bill,
        problemDescription: state.problemDescription.trim(),
        senderName: state.senderName.trim() || bill.consumerName || '',
        senderPhone: state.senderPhone.trim(),
        senderAddress: state.senderAddress.trim(),
        language,
      });

      onStateChange({
        ...state,
        subject: response.subject,
        letter: response.letter,
        missingFields: response.missingFields,
        draftLanguage: language,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not draft the complaint letter. Please try again.'
      );
    } finally {
      setIsDrafting(false);
    }
  }

  async function handleCopy() {
    if (!state.letter) return;
    const fullText = state.subject ? `Subject: ${state.subject}\n\n${state.letter}` : state.letter;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedState(true);
      setTimeout(() => setCopiedState(false), 2200);
    } catch {
      setErrorMessage('Could not copy automatically. Please select the text inside the letter box and copy manually.');
    }
  }

  function handleDownload() {
    if (!state.letter) return;
    const fullText = state.subject ? `Subject: ${state.subject}\n\n${state.letter}` : state.letter;
    const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bijlisense-complaint-${bill.billingMonth?.replace(/\s+/g, '-').toLowerCase() || 'draft'}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function useQuickIssue(text: string) {
    const current = state.problemDescription.trim();
    const next = current ? (current.includes(text) ? current : `${current} ${text}`) : text;
    onStateChange({ ...state, problemDescription: next });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-ink">
          Complaint Writer
        </h1>
        <p className="max-w-2xl text-sm sm:text-[15px] text-ink-secondary leading-relaxed">
          Draft a polite, formal billing complaint using only the facts from your bill and your
          description. Missing details become clearly marked placeholders.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3.5 text-sm text-danger"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed">{errorMessage}</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Form */}
        <section className="lg:col-span-5 rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-5">
          {/* Bill snapshot */}
          <div className="rounded-lg bg-surface-muted px-4 py-3.5 space-y-2">
            <p className="text-xs font-semibold text-ink">Bill facts included</p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
              <span>{bill.company || 'Company not set'}</span>
              <span aria-hidden="true">·</span>
              <span>{bill.billingMonth || 'Month not set'}</span>
              {bill.referenceNumber && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Ref {bill.referenceNumber}</span>
                </>
              )}
              {bill.units !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatNumber(bill.units)} units</span>
                </>
              )}
              {bill.amountPayableWithinDueDate !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatPKR(bill.amountPayableWithinDueDate)}
                  </span>
                </>
              )}
            </div>
            {missingFromBill.length > 0 && (
              <p className="text-[11px] text-warn leading-relaxed">
                Missing fields will be left as bracketed placeholders ({missingFromBill.slice(0, 4).join(', ')}
                {missingFromBill.length > 4 ? `, +${missingFromBill.length - 4} more` : ''}).
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="complaint-problem" className="text-xs font-medium text-ink-secondary">
                Describe the problem
              </label>
              <div
                role="group"
                aria-label="Letter language"
                className="inline-flex items-center rounded-lg border border-line bg-surface-muted p-0.5"
              >
                <button
                  type="button"
                  onClick={() => onLanguageChange('en')}
                  className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    language === 'en' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => onLanguageChange('ur')}
                  className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    language === 'ur' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
                  }`}
                >
                  اردو
                </button>
              </div>
            </div>
            <textarea
              id="complaint-problem"
              rows={5}
              value={state.problemDescription}
              onChange={(e) =>
                onStateChange({ ...state, problemDescription: e.target.value })
              }
              placeholder="Explain what looks wrong with the bill, what your meter currently shows, or when you last paid."
              className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-ink-muted leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {COMMON_ISSUES.map((issue, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => useQuickIssue(issue)}
                  className="min-h-[34px] rounded-md border border-line bg-surface px-2.5 py-1 text-left text-[11px] font-medium text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
                >
                  + {issue.split(' ').slice(0, 5).join(' ')}…
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-1 border-t border-line pt-4">
            <div className="space-y-1">
              <label htmlFor="sender-name" className="text-xs font-medium text-ink-secondary">
                Your name (optional)
              </label>
              <input
                id="sender-name"
                type="text"
                value={state.senderName}
                placeholder={bill.consumerName || 'Will use [Consumer Name] if blank'}
                onChange={(e) => onStateChange({ ...state, senderName: e.target.value })}
                className="w-full min-h-[42px] rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="sender-phone" className="text-xs font-medium text-ink-secondary">
                Phone number (optional)
              </label>
              <input
                id="sender-phone"
                type="tel"
                value={state.senderPhone}
                placeholder="e.g. 03XX-XXXXXXX"
                onChange={(e) => onStateChange({ ...state, senderPhone: e.target.value })}
                className="w-full min-h-[42px] rounded-lg border border-line bg-surface px-3 py-1.5 font-mono text-sm tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="sender-address" className="text-xs font-medium text-ink-secondary">
                Service address (optional)
              </label>
              <input
                id="sender-address"
                type="text"
                value={state.senderAddress}
                placeholder="House, street, city"
                onChange={(e) => onStateChange({ ...state, senderAddress: e.target.value })}
                className="w-full min-h-[42px] rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isDrafting}
            className="w-full inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-hover transition-colors disabled:opacity-60 cursor-pointer"
          >
            {isDrafting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Drafting letter...
              </>
            ) : (
              'Draft complaint letter'
            )}
          </button>
        </section>

        {/* Right: Letter preview & edit */}
        <section className="lg:col-span-7 rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Formal letter draft</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                You can edit the text directly before copying or downloading
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownload}
                disabled={!state.letter}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-1.5 text-sm font-medium text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
                Save .txt
              </button>
              <button
                type="button"
                onClick={handleCopy}
                disabled={!state.letter}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-sm font-medium text-white hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {copiedState ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Copy letter
                  </>
                )}
              </button>
            </div>
          </div>

          {isDrafting ? (
            <div className="space-y-3 py-4" aria-label="Generating complaint letter">
              <div className="h-6 w-2/3 animate-pulse rounded bg-surface-muted" />
              <div className="h-4 w-full animate-pulse rounded bg-surface-muted" />
              <div className="h-4 w-11/12 animate-pulse rounded bg-surface-muted" />
              <div className="h-4 w-4/5 animate-pulse rounded bg-surface-muted" />
              <div className="h-32 w-full animate-pulse rounded bg-surface-muted" />
            </div>
          ) : !state.letter ? (
            <div className="py-14 text-center space-y-2.5">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-surface-muted text-ink-muted">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-ink">No complaint draft yet</p>
              <p className="mx-auto max-w-sm text-xs text-ink-muted leading-relaxed">
                Describe the issue on the left and click &ldquo;Draft complaint letter&rdquo; to
                generate a polite, ready-to-submit letter addressed to your electricity company.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {state.missingFields.length > 0 && (
                <div className="rounded-lg border border-warn-line bg-warn-soft px-3.5 py-2.5 text-xs text-warn leading-relaxed">
                  <strong>Fill in before submitting:</strong> {state.missingFields.join(', ')}.
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="draft-subject" className="text-xs font-medium text-ink-muted">
                  Subject
                </label>
                <input
                  id="draft-subject"
                  type="text"
                  dir={state.draftLanguage === 'ur' ? 'rtl' : 'ltr'}
                  value={state.subject}
                  onChange={(e) => onStateChange({ ...state, subject: e.target.value })}
                  className={`w-full min-h-[42px] rounded-lg border border-line bg-canvas px-3 py-2 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand ${
                    state.draftLanguage === 'ur' ? 'font-urdu text-right' : ''
                  }`}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="draft-letter" className="text-xs font-medium text-ink-muted">
                  Letter body
                </label>
                <textarea
                  id="draft-letter"
                  rows={16}
                  dir={state.draftLanguage === 'ur' ? 'rtl' : 'ltr'}
                  value={state.letter}
                  onChange={(e) => onStateChange({ ...state, letter: e.target.value })}
                  className={`w-full rounded-lg border border-line bg-canvas px-4 py-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand ${
                    state.draftLanguage === 'ur'
                      ? 'font-urdu text-right text-[15px]'
                      : 'leading-relaxed'
                  }`}
                />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
