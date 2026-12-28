import { request } from '../api/client';

export type InvoiceStatus =
  | 'UNPAID'
  | 'PENDING_CONFIRMATION'
  | 'PAID'
  | 'NOT_RECEIVED';

export type Invoice = {
  id: string;
  contractId: string;
  listingId?: string | null;
  listingTitle?: string | null;
  tenantId?: string | null;
  tenantName?: string | null;
  ownerName?: string | null;
  ownerPhone?: string | null;
  billingMonth: string;
  roomRent: number;
  electricStart: number;
  electricEnd: number;
  electricUsage: number;
  electricUnitPrice: number;
  electricAmount: number;
  waterStart: number;
  waterEnd: number;
  waterUsage: number;
  waterUnitPrice: number;
  waterAmount: number;
  totalAmount: number;
  dueDate?: string | null;
  note?: string | null;
  status: InvoiceStatus;
  paymentQrUrl?: string | null;
  paymentReportedAt?: string | null;
  paymentRejectedAt?: string | null;
  paymentFeedback?: string | null;
  paidAt?: string | null;
  createdAt: string;
};

export type CreateInvoiceInput = {
  billingMonth: string;
  roomRent?: number;
  electricStart: number;
  electricEnd: number;
  electricUnitPrice: number;
  waterStart: number;
  waterEnd: number;
  waterUnitPrice: number;
  dueDate?: string;
  note?: string;
};

export const invoiceApi = {
  forContract: (token: string, contractId: string) =>
    request<Invoice[]>('/rental-contracts/' + contractId + '/invoices', {
      headers: { Authorization: 'Bearer ' + token },
    }),
  create: (token: string, contractId: string, input: CreateInvoiceInput) =>
    request<Invoice>('/rental-contracts/' + contractId + '/invoices', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    }),
  mine: (token: string) =>
    request<Invoice[]>('/me/invoices', {
      headers: { Authorization: 'Bearer ' + token },
    }),
  detail: (token: string, invoiceId: string) =>
    request<Invoice>('/invoices/' + invoiceId, {
      headers: { Authorization: 'Bearer ' + token },
    }),
  confirmPayment: (token: string, invoiceId: string) =>
    request<Invoice>('/invoices/' + invoiceId + '/confirm-payment', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
    }),
  rejectPayment: (token: string, invoiceId: string, note?: string) =>
    request<Invoice>('/invoices/' + invoiceId + '/reject-payment', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ note: note || undefined }),
    }),
};
