import { request } from '../api/client';

export type PaymentType = 'DEPOSIT' | 'INVOICE';
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';

export type PaymentTransaction = {
  id: string;
  payerId: string;
  recipientId: string;
  contractId: string;
  invoiceId?: string | null;
  listingId: string;
  listingTitle?: string | null;
  type: PaymentType;
  amount: number;
  description: string;
  status: PaymentStatus;
  provider: string;
  idempotencyKey: string;
  providerRef: string;
  simulationEnabled?: boolean;
  paymentUrl: string;
  vnpTransactionNo?: string | null;
  vnpResponseCode?: string | null;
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
  create: (token: string, input: CreatePaymentInput) =>
    request<PaymentTransaction>('/payments', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    }),
  simulateVnpayCallback: (
    token: string,
    transactionId: string,
    responseCode: string,
    transactionNo?: string,
  ) =>
    request<PaymentTransaction>(
      '/payments/' + transactionId + '/vnpay/callback',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ responseCode, transactionNo }),
      },
    ),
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
