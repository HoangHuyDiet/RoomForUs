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

describe('Card 30 & 31: PaymentSandboxScreen (VNPay Sandbox + Idempotency)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('creates PENDING VNPay transaction, opens external VNPay Sandbox URL, handles idempotent resend and transitions', async () => {
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const pendingTx = {
      id: 'tx-1',
      payerId: 'tenant-1',
      recipientId: 'owner-1',
      contractId: 'contract-1',
      listingId: 'listing-1',
      listingTitle: 'Studio VNPay',
      type: 'DEPOSIT',
      amount: 3000000,
      description: 'Đặt cọc tháng 12',
      status: 'PENDING',
      provider: 'VNPAY_SANDBOX',
      idempotencyKey: 'pay-key-1',
      providerRef: 'RFU20261225001',
      paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_TxnRef=RFU20261225001&vnp_SecureHash=abc',
      createdAt: '2026-12-25T10:00:00Z',
    };
    const succeededTx = {
      ...pendingTx,
      status: 'SUCCEEDED',
      vnpResponseCode: '00',
      vnpTransactionNo: 'VNP999888',
    };

    fetchMock
      .mockResolvedValueOnce(response([]))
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

      // Open real VNPay Sandbox URL externally
      await act(() => button(tree, 'Mở trang VNPay Sandbox')!.props.onPress());
      expect(openUrlSpy).toHaveBeenCalledWith(pendingTx.paymentUrl);

      // Resend request uses exact same idempotencyKey and keeps 1 transaction in history
      const firstBody = JSON.parse(fetchMock.mock.calls[1][1].body);
      await act(async () =>
        button(tree, 'Gửi lại yêu cầu (kiểm tra chống trùng)')!.props.onPress(),
      );
      const secondBody = JSON.parse(fetchMock.mock.calls[2][1].body);
      expect(secondBody.idempotencyKey).toBe(firstBody.idempotencyKey);
      expect(visibleText(tree)).toContain('Giao dịch của hợp đồng (1)');

      // Confirm SUCCEEDED and resend duplicate callback -> still 1 transaction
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

  it('displays FAILED state and failure reason when VNPay returns error code 24', async () => {
    const pendingTx = {
      id: 'tx-2',
      payerId: 'tenant-1',
      recipientId: 'owner-1',
      contractId: 'contract-1',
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
      .mockResolvedValueOnce(response([pendingTx]))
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
