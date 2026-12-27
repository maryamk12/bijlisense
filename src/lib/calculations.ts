import type { DecodedBill } from '../../api/_lib/types';

export function createEmptyBill(): DecodedBill {
  return {
    company: null,
    billingMonth: null,
    consumerName: null,
    referenceNumber: null,
    readingDate: null,
    issueDate: null,
    previousReading: null,
    presentReading: null,
    units: null,
    amountPayableWithinDueDate: null,
    amountPayableAfterDueDate: null,
    dueDate: null,
    charges: [],
    notes: [],
  };
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeToIsoDate(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return '';
  const d = new Date(parsed);
  const year = d.getFullYear();
  if (year < 2000 || year > 2100) return '';
  return `${year}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function calculateDaysBetween(startIso: string, endIso: string): number | null {
  if (!startIso || !endIso) return null;
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diffMs = end.getTime() - start.getTime();
  return Math.round(diffMs / 86_400_000);
}

export interface MeterCalculationResult {
  isValid: boolean;
  error: string | null;
  unitsSinceBill: number;
  daysElapsed: number;
  dailyAverage: number;
  projectedUnits30Days: number;
  unitLimit: number;
  exceedsLimit: boolean;
  percentOfLimit: number;
  differenceFromLimit: number;
}

export function calculateMeterProjection(params: {
  billPresentReading: number | null;
  billReadingDate: string;
  currentMeterReading: number | null;
  currentReadingDate: string;
  unitLimit: number | null;
}): MeterCalculationResult {
  const limit = params.unitLimit !== null && params.unitLimit > 0 ? params.unitLimit : 200;

  const empty = (error: string | null): MeterCalculationResult => ({
    isValid: false,
    error,
    unitsSinceBill: 0,
    daysElapsed: 0,
    dailyAverage: 0,
    projectedUnits30Days: 0,
    unitLimit: limit,
    exceedsLimit: false,
    percentOfLimit: 0,
    differenceFromLimit: 0,
  });

  if (params.billPresentReading === null) {
    return empty('Enter the present reading from your last bill (or decode a bill first).');
  }
  if (params.currentMeterReading === null) {
    return empty('Upload a meter photo or enter your current meter reading.');
  }
  if (!params.billReadingDate || !params.currentReadingDate) {
    return empty('Enter both your last bill reading date and today’s meter reading date.');
  }

  const daysElapsed = calculateDaysBetween(params.billReadingDate, params.currentReadingDate);
  if (daysElapsed === null) {
    return empty('Please enter valid dates for both readings.');
  }
  if (daysElapsed <= 0) {
    return empty('Current meter date must be after the last bill’s reading date.');
  }

  const unitsSinceBill = Number((params.currentMeterReading - params.billPresentReading).toFixed(2));
  if (unitsSinceBill < 0) {
    return empty(
      'Current meter reading is lower than the bill’s present reading. Please double-check both values.'
    );
  }

  const dailyAverage = unitsSinceBill / daysElapsed;
  const projectedUnits30Days = dailyAverage * 30;
  const percentOfLimit = (projectedUnits30Days / limit) * 100;

  return {
    isValid: true,
    error: null,
    unitsSinceBill,
    daysElapsed,
    dailyAverage,
    projectedUnits30Days,
    unitLimit: limit,
    exceedsLimit: projectedUnits30Days > limit,
    percentOfLimit,
    differenceFromLimit: projectedUnits30Days - limit,
  };
}

export function formatNumber(value: number | null | undefined, maxDecimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-PK', {
    maximumFractionDigits: maxDecimals,
    minimumFractionDigits: maxDecimals > 0 && value % 1 !== 0 ? 1 : 0,
  }).format(value);
}

export function formatPKR(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `Rs. ${new Intl.NumberFormat('en-PK', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(value)}`;
}

export function parseOptionalNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned === '') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function getBillMissingFields(bill: DecodedBill): string[] {
  const missing: string[] = [];
  if (!bill.company) missing.push('Electricity company');
  if (!bill.billingMonth) missing.push('Billing month');
  if (!bill.referenceNumber) missing.push('Reference number');
  if (bill.previousReading === null) missing.push('Previous reading');
  if (bill.presentReading === null) missing.push('Present reading');
  if (bill.units === null) missing.push('Total units');
  if (bill.amountPayableWithinDueDate === null) missing.push('Amount within due date');
  if (!bill.dueDate) missing.push('Due date');
  return missing;
}
