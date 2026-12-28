import { request } from '../api/client';

export type PaymentType = 'DEPOSIT' | 'INVOICE';
export type PaymentStatus = 'PENDING_CONFIRMATION' | 'SUCCEEDED' | 'NOT_RECEIVED';

export type ContractPaymentQrInfo = {
  contractId: string;
  listingId: string;
  listingTitle: string;
  monthlyRent: number;
  ownerId: string;
  ownerName?: string | null;
  ownerPhone?: string | null;
  ownerPaymentQrUrl?: string | null;
};

export type PaymentTransaction = {
  id: string;
  payerId: string;
  payerName?: string | null;
  recipientId: string;
  recipientName?: string | null;
  recipientPhone?: string | null;
  contractId: string;
  invoiceId?: string | null;
  listingId: string;
  listingTitle?: string | null;
  type: PaymentType;
  amount: number;
  description: string;
  status: PaymentStatus;
  provider: string;
  paymentQrUrl?: string | null;
  idempotencyKey: string;
  providerRef: string;
  failureReason?: string | null;
  completedAt?: string | null;
  createdAt: string;
};

export type CreatePaymentInput = {
  contractId: string;
  type: PaymentType;
  invoiceId?: string;
  amount?: number;
  description?: string;
  idempotencyKey: string;
};

export const paymentApi = {
  contractQrInfo: (token: string, contractId: string) =>
    request<ContractPaymentQrResponse>(
      '/payments/contracts/' + contractId + '/qr-info',
      { headers: { Authorization: 'Bearer ' + token } },
    ),
  create: (token: string, input: CreatePaymentInput) =>
    request<PaymentTransaction>('/payments', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    }),
  confirm: (token: string, transactionId: string) =>
    request<PaymentTransaction>('/payments/' + transactionId + '/confirm', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
    }),
  reject: (token: string, transactionId: string, note?: string) =>
    request<PaymentTransaction>('/payments/' + transactionId + '/reject', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ note: note || undefined }),
    }),
  mine: (token: string) =>
    request<PaymentTransaction[]>('/me/payments', {
      headers: { Authorization: 'Bearer ' + token },
    }),
  forContract: (token: string, contractId: string) =>
    request<PaymentTransaction[]>('/payments/contracts/' + contractId, {
      headers: { Authorization: 'Bearer ' + token },
    }),
  detail: (token: string, transactionId: string) =>
    request<PaymentTransaction>('/payments/' + transactionId, {
      headers: { Authorization: 'Bearer ' + token },
    }),
};

type ContractPaymentQrResponse = ContractPaymentQrInfo;
