import React from 'react';
import { Linking, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import PaymentSandboxScreen from '../src/payments/PaymentSandboxScreen';

const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;

function response(data: unknown, message = '', status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ message, data }),
  };
}

function visibleText(tree: ReactTestRenderer.ReactTestRenderer) {
  return tree.root
    .findAllByType(Text)
    .map(node => String(node.props.children))
    .join(' ');
}

function input(tree: ReactTestRenderer.ReactTestRenderer, label: string) {
  return tree.root
    .findAllByType(TextInput)
    .find(node => node.props.accessibilityLabel === label);
}

function button(tree: ReactTestRenderer.ReactTestRenderer, label: string) {
  return tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];
}

const qrInfo = {
  contractId: 'contract-1',
  ownerId: 'owner-1',
  ownerName: 'Chủ phòng An',
  ownerPhone: '0901234567',
  ownerPaymentQrUrl: 'http://127.0.0.1:8080/api/v1/payment-qrs/qr-1',
  monthlyRent: 3000000,
};

describe('QR Payment & 2-Way Confirmation: PaymentSandboxScreen', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('shows owner QR for deposit, reports paid (PENDING_CONFIRMATION), and resends exact payload idempotently', async () => {
    const pendingTx = {
      id: 'tx-1',
      payerId: 'tenant-1',
      payerName: 'Người thuê Bình',
      recipientId: 'owner-1',
      recipientName: 'Chủ phòng An',
      recipientPhone: '0901234567',
      contractId: 'contract-1',
      invoiceId: null,
      listingId: 'listing-1',
      listingTitle: 'Studio QR',
      type: 'DEPOSIT' as const,
      amount: 3000000,
      description: 'Đặt cọc tháng 12',
      status: 'PENDING_CONFIRMATION' as const,
      provider: 'BANK_QR',
      idempotencyKey: 'pay-key-1',
      providerRef: 'QR20261229001',
      paymentQrUrl: qrInfo.ownerPaymentQrUrl,
      createdAt: '2026-12-29T10:00:00Z',
    };

    fetchMock
      .mockResolvedValueOnce(response([])) // paymentApi.forContract
      .mockResolvedValueOnce(response([])) // invoiceApi.forContract
      .mockResolvedValueOnce(response(qrInfo)) // paymentApi.contractQrInfo
      .mockResolvedValueOnce(response(pendingTx, 'Đã báo thanh toán', 201))
      .mockResolvedValueOnce(response(pendingTx, 'Đã báo thanh toán', 200));

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <PaymentSandboxScreen
          token="tenant-token"
          contractId="contract-1"
          title="Studio QR"
          defaultAmount={3000000}
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      expect(visibleText(tree)).toContain('Mã QR nhận tiền · Chủ phòng An');
      await act(() => {
        input(tree, 'Nội dung thanh toán')!.props.onChangeText('Đặt cọc tháng 12');
      });
      await act(async () => button(tree, 'Tôi đã thanh toán')!.props.onPress());
      expect(visibleText(tree)).toContain('Đang chờ chủ phòng xác nhận');
      expect(visibleText(tree)).toContain('QR20261229001');

      await act(async () =>
        button(tree, 'Gửi lại yêu cầu (kiểm tra chống trùng)')!.props.onPress(),
      );
      const retryBody = JSON.parse(fetchMock.mock.calls[4][1].body);
      expect(retryBody).toEqual({
        contractId: 'contract-1',
        type: 'DEPOSIT',
        amount: 3000000,
        description: 'Đặt cọc tháng 12',
        idempotencyKey: 'pay-key-1',
      });
      expect(visibleText(tree)).toContain('Giao dịch của hợp đồng (1)');
    } finally {
      await act(() => tree.unmount());
    }
  });

  it('resends full payload of a selected PENDING_CONFIRMATION INVOICE transaction from history', async () => {
    const pendingInvoiceTx = {
      id: 'tx-inv-2765',
      payerId: 'tenant-1',
      recipientId: 'owner-1',
      contractId: 'contract-1',
      invoiceId: 'inv-2765',
      listingId: 'listing-1',
      listingTitle: 'Studio QR',
      type: 'INVOICE' as const,
      amount: 2765000,
      description: 'Thanh toán hóa đơn kỳ 2026-12',
      status: 'PENDING_CONFIRMATION' as const,
      provider: 'BANK_QR',
      idempotencyKey: 'inv-key-2765',
      providerRef: 'QR20261229009',
      paymentQrUrl: qrInfo.ownerPaymentQrUrl,
      createdAt: '2026-12-29T10:00:00Z',
    };

    fetchMock
      .mockResolvedValueOnce(response([pendingInvoiceTx])) // paymentApi.forContract
      .mockResolvedValueOnce(response([])) // invoiceApi.forContract
      .mockResolvedValueOnce(response(qrInfo)) // paymentApi.contractQrInfo
      .mockResolvedValueOnce(response(pendingInvoiceTx, 'OK', 200)); // retry POST /payments

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <PaymentSandboxScreen
          token="tenant-token"
          contractId="contract-1"
          title="Studio QR"
          defaultAmount={3000000}
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      await act(() =>
        button(tree, 'Mở giao dịch QR20261229009')!.props.onPress(),
      );
      expect(visibleText(tree)).toContain('2.765.000 đ');
      expect(button(tree, 'Kiểm tra lại trạng thái')).toBeDefined();

      await act(async () =>
        button(tree, 'Gửi lại yêu cầu (kiểm tra chống trùng)')!.props.onPress(),
      );

      const retryCall = fetchMock.mock.calls[3];
      expect(retryCall[0]).toContain('/payments');
      expect(JSON.parse(retryCall[1].body)).toEqual({
        contractId: 'contract-1',
        type: 'INVOICE',
        invoiceId: 'inv-2765',
        amount: 2765000,
        description: 'Thanh toán hóa đơn kỳ 2026-12',
        idempotencyKey: 'inv-key-2765',
      });
    } finally {
      await act(() => tree.unmount());
    }
  });

  it('allows owner to mark NOT_RECEIVED with note and later confirm SUCCEEDED, syncing invoice', async () => {
    const pendingTx = {
      id: 'tx-inv-12',
      payerId: 'tenant-1',
      payerName: 'Người thuê Bình',
      recipientId: 'owner-1',
      recipientName: 'Chủ phòng An',
      recipientPhone: '0901234567',
      contractId: 'contract-1',
      invoiceId: 'inv-12',
      listingId: 'listing-1',
      type: 'INVOICE' as const,
      amount: 2765000,
      description: 'Hóa đơn 2026-12',
      status: 'PENDING_CONFIRMATION' as const,
      provider: 'BANK_QR',
      idempotencyKey: 'inv-12-key',
      providerRef: 'QR20261229012',
      paymentQrUrl: qrInfo.ownerPaymentQrUrl,
      createdAt: '2026-12-29T10:00:00Z',
    };
    const rejectedTx = {
      ...pendingTx,
      status: 'NOT_RECEIVED' as const,
      failureReason: 'Chưa thấy tiền vào tài khoản Vietcombank',
    };
    const confirmedTx = {
      ...pendingTx,
      status: 'SUCCEEDED' as const,
      failureReason: null,
      confirmedAt: '2026-12-29T10:15:00Z',
    };

    fetchMock
      .mockResolvedValueOnce(response([pendingTx])) // paymentApi.forContract
      .mockResolvedValueOnce(response([])) // invoiceApi.forContract
      .mockResolvedValueOnce(response(qrInfo)) // paymentApi.contractQrInfo
      .mockResolvedValueOnce(response(rejectedTx, 'Đã ghi nhận', 200)) // reject
      .mockResolvedValueOnce(response([])) // refreshed invoices
      .mockResolvedValueOnce(response(confirmedTx, 'Hoàn tất', 200)) // confirm
      .mockResolvedValueOnce(response([])); // refreshed invoices

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <PaymentSandboxScreen
          token="owner-token"
          contractId="contract-1"
          title="Studio QR"
          ownerMode
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      expect(visibleText(tree)).toContain('Xác nhận thanh toán & đặt cọc');
      expect(visibleText(tree)).toContain('Đang chờ chủ phòng xác nhận');

      await act(() => {
        input(tree, 'Ghi chú chưa nhận được tiền')!.props.onChangeText(
          'Chưa thấy tiền vào tài khoản Vietcombank',
        );
      });
      await act(async () =>
        button(tree, 'Chưa nhận được tiền')!.props.onPress(),
      );
      expect(fetchMock.mock.calls[3][0]).toContain('/payments/tx-inv-12/reject');
      expect(visibleText(tree)).toContain(
        'Chưa thấy tiền vào tài khoản Vietcombank',
      );

      // Owner later receives money and clicks Hoàn tất
      await act(async () => button(tree, 'Hoàn tất')!.props.onPress());
      expect(fetchMock.mock.calls[5][0]).toContain('/payments/tx-inv-12/confirm');
      expect(visibleText(tree)).toContain('Đã xác nhận');
      expect(visibleText(tree)).toContain(
        'Giao dịch đã được chủ phòng xác nhận hoàn tất.',
      );
    } finally {
      await act(() => tree.unmount());
    }
  });

  it('shows red NOT_RECEIVED warning, owner phone call button, and resubmit flow for tenant', async () => {
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const notReceivedTx = {
      id: 'tx-nr-1',
      payerId: 'tenant-1',
      recipientId: 'owner-1',
      recipientName: 'Chủ phòng An',
      recipientPhone: '0901234567',
      contractId: 'contract-1',
      invoiceId: 'inv-12',
      listingId: 'listing-1',
      type: 'INVOICE' as const,
      amount: 2765000,
      description: 'Hóa đơn 2026-12',
      status: 'NOT_RECEIVED' as const,
      provider: 'BANK_QR',
      idempotencyKey: 'old-key',
      providerRef: 'QR20261229055',
      paymentQrUrl: qrInfo.ownerPaymentQrUrl,
      failureReason: 'Vui lòng gửi lại ảnh biên lai chuyển khoản.',
      createdAt: '2026-12-29T10:00:00Z',
    };
    const unpaidInvoice = {
      id: 'inv-12',
      contractId: 'contract-1',
      billingMonth: '2026-12',
      roomRent: 2500000,
      electricStart: 100,
      electricEnd: 150,
      electricUsage: 50,
      electricUnitPrice: 3500,
      electricAmount: 175000,
      waterStart: 20,
      waterEnd: 26,
      waterUsage: 6,
      waterUnitPrice: 15000,
      waterAmount: 90000,
      totalAmount: 2765000,
      status: 'NOT_RECEIVED' as const,
      paymentQrUrl: qrInfo.ownerPaymentQrUrl,
      ownerPhone: '0901234567',
      createdAt: '2026-12-29T09:00:00Z',
    };

    fetchMock
      .mockResolvedValueOnce(response([notReceivedTx])) // paymentApi.forContract
      .mockResolvedValueOnce(response([unpaidInvoice])) // invoiceApi.forContract
      .mockResolvedValueOnce(response(qrInfo)); // paymentApi.contractQrInfo

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <PaymentSandboxScreen
          token="tenant-token"
          contractId="contract-1"
          title="Studio QR"
          initialTransaction={notReceivedTx}
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      expect(visibleText(tree)).toContain('Chủ phòng chưa nhận được tiền');
      expect(visibleText(tree)).toContain(
        'Vui lòng gửi lại ảnh biên lai chuyển khoản.',
      );

      await act(() =>
        button(tree, 'Gọi chủ phòng (0901234567)')!.props.onPress(),
      );
      expect(openUrlSpy).toHaveBeenCalledWith('tel:0901234567');

      await act(() =>
        button(tree, 'Gửi lại xác nhận đã thanh toán')!.props.onPress(),
      );
      expect(visibleText(tree)).toContain('Chuyển khoản qua mã QR chủ phòng');
      expect(visibleText(tree)).toContain('Kỳ 2026-12 · 2.765.000 đ (Chưa nhận được tiền)');
      expect(button(tree, 'Tôi đã thanh toán')).toBeDefined();
    } finally {
      await act(() => tree.unmount());
      openUrlSpy.mockRestore();
    }
  });
});
