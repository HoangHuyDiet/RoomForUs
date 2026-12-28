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
  return tree.root.findAllByType(Text).map(node => String(node.props.children)).join(' ');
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

describe('Card 30 & 31: PaymentSandboxScreen (VNPay Sandbox, Invoices & Idempotency)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('creates PENDING VNPay deposit, opens external URL, resends exact payload and transitions', async () => {
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const pendingTx = {
      simulationEnabled: true,
      id: 'tx-1',
      payerId: 'tenant-1',
      recipientId: 'owner-1',
      contractId: 'contract-1',
      invoiceId: null,
      listingId: 'listing-1',
      listingTitle: 'Studio VNPay',
      type: 'DEPOSIT' as const,
      amount: 3000000,
      description: 'Đặt cọc tháng 12',
      status: 'PENDING' as const,
      provider: 'VNPAY_SANDBOX',
      idempotencyKey: 'pay-key-1',
      providerRef: 'RFU20261225001',
      paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_TxnRef=RFU20261225001&vnp_SecureHash=abc',
      createdAt: '2026-12-25T10:00:00Z',
    };
    const succeededTx = {
      ...pendingTx,
      status: 'SUCCEEDED' as const,
      vnpResponseCode: '00',
      vnpTransactionNo: 'VNP999888',
    };

    fetchMock
      .mockResolvedValueOnce(response([])) // paymentApi.forContract
      .mockResolvedValueOnce(response([])) // invoiceApi.forContract
      .mockResolvedValueOnce(response(pendingTx, 'Đã khởi tạo', 201))
      .mockResolvedValueOnce(response(pendingTx, 'Đã khởi tạo', 200))
      .mockResolvedValueOnce(response(succeededTx, 'Đã cập nhật', 200))
      .mockResolvedValueOnce(response(succeededTx, 'Đã cập nhật', 200));

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <PaymentSandboxScreen
          token="tenant-token"
          contractId="contract-1"
          title="Studio VNPay"
          defaultAmount={3000000}
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      await act(() => {
        input(tree, 'Nội dung thanh toán')!.props.onChangeText('Đặt cọc tháng 12');
      });
      await act(async () => button(tree, 'Tạo giao dịch VNPay Sandbox')!.props.onPress());
      expect(visibleText(tree)).toContain('Đang chờ thanh toán');
      expect(visibleText(tree)).toContain('RFU20261225001');

      await act(() => button(tree, 'Mở trang VNPay Sandbox')!.props.onPress());
      expect(openUrlSpy).toHaveBeenCalledWith(pendingTx.paymentUrl);

      // Resend request sends full matching payload of pendingTx
      await act(async () =>
        button(tree, 'Gửi lại yêu cầu (kiểm tra chống trùng)')!.props.onPress(),
      );
      const secondBody = JSON.parse(fetchMock.mock.calls[3][1].body);
      expect(secondBody).toEqual({
        contractId: 'contract-1',
        type: 'DEPOSIT',
        amount: 3000000,
        description: 'Đặt cọc tháng 12',
        idempotencyKey: 'pay-key-1',
      });
      expect(visibleText(tree)).toContain('Giao dịch của hợp đồng (1)');

      await act(async () => button(tree, 'Xác nhận VNPay thành công')!.props.onPress());
      expect(visibleText(tree)).toContain('Thành công');
      expect(visibleText(tree)).toContain('VNP999888');

      await act(async () =>
        button(tree, 'Gửi lại phản hồi trùng (kiểm tra idempotent)')!.props.onPress(),
      );
      expect(visibleText(tree)).toContain('Giao dịch của hợp đồng (1)');
    } finally {
      await act(() => tree.unmount());
      openUrlSpy.mockRestore();
    }
  });

  it('resends full payload of a selected PENDING INVOICE transaction from history instead of form defaults', async () => {
    const pendingInvoiceTx = {
      id: 'tx-inv-2765',
      payerId: 'tenant-1',
      recipientId: 'owner-1',
      contractId: 'contract-1',
      invoiceId: 'inv-2765',
      listingId: 'listing-1',
      listingTitle: 'Studio VNPay',
      type: 'INVOICE' as const,
      amount: 2765000,
      description: 'Thanh toán hóa đơn kỳ 2026-12',
      status: 'PENDING' as const,
      provider: 'VNPAY_SANDBOX',
      idempotencyKey: 'inv-key-2765',
      providerRef: 'RFU20261226009',
      paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_TxnRef=RFU20261226009',
      createdAt: '2026-12-26T10:00:00Z',
    };

    fetchMock
      .mockResolvedValueOnce(response([pendingInvoiceTx])) // paymentApi.forContract
      .mockResolvedValueOnce(response([])) // invoiceApi.forContract
      .mockResolvedValueOnce(response(pendingInvoiceTx, 'Đã khởi tạo', 200)); // retry POST /payments

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <PaymentSandboxScreen
          token="tenant-token"
          contractId="contract-1"
          title="Studio VNPay"
          defaultAmount={3000000}
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      // Form starts as DEPOSIT 3.000.000 without invoiceId; user selects the PENDING INVOICE from history
      await act(() =>
        button(tree, 'Mở giao dịch RFU20261226009')!.props.onPress(),
      );
      expect(visibleText(tree)).toContain('2.765.000 đ');
      expect(button(tree, 'Kiểm tra lại trạng thái')).toBeDefined();
      expect(button(tree, 'Xác nhận VNPay thành công')).toBeUndefined();
      expect(button(tree, 'Xác nhận VNPay thất bại')).toBeUndefined();

      await act(async () =>
        button(tree, 'Gửi lại yêu cầu (kiểm tra chống trùng)')!.props.onPress(),
      );

      const retryCall = fetchMock.mock.calls[2];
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

  it('requires selecting an UNPAID invoice for INVOICE payment, sends exact invoiceId and totalAmount, and refreshes paid status', async () => {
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
      status: 'UNPAID' as const,
      createdAt: '2026-12-26T09:00:00Z',
    };
    const pendingTx = {
      simulationEnabled: true,
      id: 'tx-inv-12',
      payerId: 'tenant-1',
      recipientId: 'owner-1',
      contractId: 'contract-1',
      invoiceId: 'inv-12',
      listingId: 'listing-1',
      type: 'INVOICE' as const,
      amount: 2765000,
      description: 'Thanh toan hoa don ky 2026-12',
      status: 'PENDING' as const,
      provider: 'VNPAY_SANDBOX',
      idempotencyKey: 'inv-12-key',
      providerRef: 'RFU20261226012',
      paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_TxnRef=RFU20261226012',
      createdAt: '2026-12-26T10:00:00Z',
    };
    const succeededTx = {
      ...pendingTx,
      status: 'SUCCEEDED' as const,
      vnpResponseCode: '00',
      vnpTransactionNo: 'VNP_INV_12',
    };
    const paidInvoice = {
      ...unpaidInvoice,
      status: 'PAID' as const,
      paidAt: '2026-12-26T10:05:00Z',
    };

    fetchMock
      .mockResolvedValueOnce(response([])) // paymentApi.forContract
      .mockResolvedValueOnce(response([unpaidInvoice])) // invoiceApi.forContract
      .mockResolvedValueOnce(response(pendingTx, 'Đã khởi tạo', 201)) // create
      .mockResolvedValueOnce(response(succeededTx, 'Đã cập nhật', 200)) // callback
      .mockResolvedValueOnce(response([paidInvoice])); // refreshed invoices after PAID

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <PaymentSandboxScreen
          token="tenant-token"
          contractId="contract-1"
          title="Studio VNPay"
          defaultAmount={2500000}
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      await act(() => button(tree, 'Thanh toán hóa đơn')!.props.onPress());
      expect(visibleText(tree)).toContain('Kỳ 2026-12 · 2.765.000 đ');

      await act(async () =>
        button(tree, 'Tạo giao dịch VNPay Sandbox')!.props.onPress(),
      );
      const createBody = JSON.parse(fetchMock.mock.calls[2][1].body);
      expect(createBody.contractId).toBe('contract-1');
      expect(createBody.type).toBe('INVOICE');
      expect(createBody.invoiceId).toBe('inv-12');
      expect(createBody.amount).toBe(2765000);

      await act(async () =>
        button(tree, 'Xác nhận VNPay thành công')!.props.onPress(),
      );
      expect(visibleText(tree)).toContain('Thành công');
      expect(fetchMock).toHaveBeenCalledTimes(5);
    } finally {
      await act(() => tree.unmount());
    }
  });

  it('displays FAILED state and failure reason when VNPay returns error code 24', async () => {
    const pendingTx = {
      simulationEnabled: true,
      id: 'tx-2',
      payerId: 'tenant-1',
      recipientId: 'owner-1',
      contractId: 'contract-1',
      invoiceId: 'inv-2',
      listingId: 'listing-1',
      type: 'INVOICE' as const,
      amount: 3500000,
      description: 'Hóa đơn tháng 12',
      status: 'PENDING' as const,
      provider: 'VNPAY_SANDBOX',
      idempotencyKey: 'pay-key-2',
      providerRef: 'RFU20261225002',
      paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_TxnRef=RFU20261225002',
      createdAt: '2026-12-25T10:00:00Z',
    };
    const failedTx = {
      ...pendingTx,
      status: 'FAILED' as const,
      vnpResponseCode: '24',
      failureReason: 'Người dùng đã hủy giao dịch trên cổng VNPay (mã 24).',
    };

    fetchMock
      .mockResolvedValueOnce(response([pendingTx])) // paymentApi.forContract
      .mockResolvedValueOnce(response([])) // invoiceApi.forContract
      .mockResolvedValueOnce(response(failedTx));

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <PaymentSandboxScreen
          token="tenant-token"
          contractId="contract-1"
          title="Studio VNPay"
          initialTransaction={pendingTx}
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      await act(async () => button(tree, 'Xác nhận VNPay thất bại')!.props.onPress());
      expect(visibleText(tree)).toContain('Thất bại');
      expect(visibleText(tree)).toContain('Người dùng đã hủy giao dịch trên cổng VNPay (mã 24).');
    } finally {
      await act(() => tree.unmount());
    }
  });
});
