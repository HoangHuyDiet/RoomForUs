import React from 'react';
import { TenantRentals } from '../src/feedback/TenantRentals';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import ContractInvoicesScreen from '../src/listings/ContractInvoicesScreen';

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

describe('Card 29 & 32: ContractInvoicesScreen', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('shows the latest invoice for each rental without mixing contracts or fetching per card', async () => {
    const invoice = {
      contractId: 'a', roomRent: 3600000, electricUsage: 80, waterUsage: 6, electricAmount: 280000,
      waterAmount: 90000, totalAmount: 3970000, status: 'UNPAID', billingMonth: '2026-12',
    };
    fetchMock.mockImplementation(async (url: string) => response(
      url.endsWith('/me/invoices') ? [
        invoice, { ...invoice, billingMonth:'2026-11', totalAmount: 3200000 },
        { ...invoice, contractId:'b', totalAmount: 2000000 },
      ] : [{ id:'a', title:'Studio', active:true, reviewed:false, startsOn:'2026-12-01' }],
    ));
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<TenantRentals token="test" onBack={jest.fn()} onExpired={jest.fn()} header={<Text>Quản lý</Text>} />);
    });
    const text = visibleText(tree);
    expect(text).toContain('3.970.000 đ');
    expect(text).toContain('Chưa thanh toán');
    expect(text).not.toMatch(/3\.200\.000 đ|2\.000\.000 đ/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    act(() => tree.unmount());
  });

  it('allows owner to enter utility readings, validates closing >= opening, and creates an invoice', async () => {
    const created = {
      id: 'inv-1',
      contractId: 'contract-1',
      listingId: 'listing-1',
      listingTitle: 'Studio ban công',
      tenantId: 'tenant-1',
      tenantName: 'Minh Anh',
      billingMonth: '2026-12',
      roomRent: 3000000,
      electricStart: 100,
      electricEnd: 150,
      electricUsage: 50,
      electricUnitPrice: 3500,
      electricAmount: 175000,
      waterStart: 10,
      waterEnd: 15,
      waterUsage: 5,
      waterUnitPrice: 15000,
      waterAmount: 75000,
      totalAmount: 3250000,
      dueDate: '2027-01-05',
      note: 'Đóng đúng hạn',
      status: 'UNPAID',
      createdAt: '2026-12-25T10:00:00Z',
    };

    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(
        response({
          contractId: 'contract-1',
          ownerId: 'owner-1',
          ownerName: 'Chủ phòng An',
          ownerPhone: '0901234567',
          ownerPaymentQrUrl: 'http://127.0.0.1:8080/api/v1/payment-qrs/qr-1',
          monthlyRent: 3000000,
        }),
      )
      .mockResolvedValueOnce(response(created, 'Tạo hóa đơn thành công.', 201))
      .mockResolvedValueOnce(
        response(null, 'Hợp đồng này đã có hóa đơn cho kỳ thanh toán đã chọn.', 409),
      );

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ContractInvoicesScreen
          token="owner-token"
          contractId="contract-1"
          title="Studio ban công · Minh Anh"
          defaultRoomRent={3000000}
          contractStartsOn="2026-12-15"
          owner
          active
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      expect(visibleText(tree)).toContain('Chưa có hóa đơn nào cho hợp đồng này.');

      // Rejects billingMonth before contract start month client-side without calling backend
      await act(() => {
        input(tree, 'Kỳ hóa đơn')!.props.onChangeText('2026-11');
        input(tree, 'Chỉ số điện đầu kỳ')!.props.onChangeText('100');
        input(tree, 'Chỉ số điện cuối kỳ')!.props.onChangeText('150');
        input(tree, 'Chỉ số nước đầu kỳ')!.props.onChangeText('10');
        input(tree, 'Chỉ số nước cuối kỳ')!.props.onChangeText('15');
      });
      await act(async () => button(tree, 'Tạo hóa đơn')!.props.onPress());
      expect(visibleText(tree)).toContain(
        'Kỳ hóa đơn không được trước tháng bắt đầu của hợp đồng.',
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // Rejects closing < opening client-side without calling backend
      await act(() => {
        input(tree, 'Kỳ hóa đơn')!.props.onChangeText('2026-12');
        input(tree, 'Chỉ số điện đầu kỳ')!.props.onChangeText('200');
        input(tree, 'Chỉ số điện cuối kỳ')!.props.onChangeText('150');
        input(tree, 'Chỉ số nước đầu kỳ')!.props.onChangeText('10');
        input(tree, 'Chỉ số nước cuối kỳ')!.props.onChangeText('15');
      });
      await act(async () => button(tree, 'Tạo hóa đơn')!.props.onPress());
      expect(visibleText(tree)).toContain(
        'Chỉ số cuối kỳ phải lớn hơn hoặc bằng chỉ số đầu kỳ.',
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // Valid readings show live preview and submit POST
      await act(() => {
        input(tree, 'Chỉ số điện đầu kỳ')!.props.onChangeText('100');
        input(tree, 'Chỉ số điện cuối kỳ')!.props.onChangeText('150');
        input(tree, 'Đơn giá điện')!.props.onChangeText('3500');
        input(tree, 'Chỉ số nước đầu kỳ')!.props.onChangeText('10');
        input(tree, 'Chỉ số nước cuối kỳ')!.props.onChangeText('15');
        input(tree, 'Đơn giá nước')!.props.onChangeText('15000');
        input(tree, 'Hạn thanh toán')!.props.onChangeText('2027-01-05');
        input(tree, 'Ghi chú hóa đơn')!.props.onChangeText('Đóng đúng hạn');
      });
      expect(visibleText(tree)).toContain('Tạm tính tổng: 3.250.000 đ');

      await act(async () => button(tree, 'Tạo hóa đơn')!.props.onPress());
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.stringMatching(/\/api\/v1\/rental-contracts\/contract-1\/invoices$/),
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer owner-token',
          }),
          body: JSON.stringify({
            billingMonth: '2026-12',
            roomRent: 3000000,
            electricStart: 100,
            electricEnd: 150,
            electricUnitPrice: 3500,
            waterStart: 10,
            waterEnd: 15,
            waterUnitPrice: 15000,
            dueDate: '2027-01-05',
            note: 'Đóng đúng hạn',
          }),
        }),
      );
      expect(visibleText(tree)).toContain('Kỳ 2026-12');
      expect(visibleText(tree)).toContain('Tổng cộng: 3.250.000 đ');
      expect(visibleText(tree)).toContain('Chưa thanh toán');

      // Duplicate month shows backend 409 error
      await act(() => {
        input(tree, 'Chỉ số điện cuối kỳ')!.props.onChangeText('160');
        input(tree, 'Chỉ số nước cuối kỳ')!.props.onChangeText('18');
      });
      await act(async () => button(tree, 'Tạo hóa đơn')!.props.onPress());
      expect(visibleText(tree)).toContain(
        'Hợp đồng này đã có hóa đơn cho kỳ thanh toán đã chọn.',
      );
    } finally {
      await act(() => tree.unmount());
    }
  });

  it('shows read-only invoices for tenant and calls onExpired on 401', async () => {
    const onExpired = jest.fn();
    fetchMock.mockResolvedValueOnce(
      response([
        {
          id: 'inv-2',
          contractId: 'contract-2',
          billingMonth: '2026-12',
          roomRent: 2800000,
          electricStart: 50,
          electricEnd: 90,
          electricUsage: 40,
          electricUnitPrice: 3500,
          electricAmount: 140000,
          waterStart: 5,
          waterEnd: 9,
          waterUsage: 4,
          waterUnitPrice: 15000,
          waterAmount: 60000,
          totalAmount: 3000000,
          status: 'PAID',
          createdAt: '2026-12-25T10:00:00Z',
        },
      ]),
    );

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ContractInvoicesScreen
          token="tenant-token"
          contractId="contract-2"
          title="Phòng gần trường"
          owner={false}
          active
          onBack={jest.fn()}
          onExpired={onExpired}
        />,
      );
    });

    try {
      expect(input(tree, 'Kỳ hóa đơn')).toBeUndefined();
      expect(visibleText(tree)).toContain('Kỳ 2026-12');
      expect(visibleText(tree)).toContain('Đã xác nhận');
      expect(visibleText(tree)).toContain('Tổng cộng: 3.000.000 đ');

      fetchMock.mockResolvedValueOnce(response(null, 'Hết phiên', 401));
      await act(async () => button(tree, 'Làm mới')!.props.onPress());
      expect(onExpired).toHaveBeenCalledTimes(1);
    } finally {
      await act(() => tree.unmount());
    }
  });

  it('blocks invoice creation when owner has not uploaded QR, and supports owner confirm/reject actions', async () => {
    const pendingInvoice = {
      id: 'inv-pending',
      contractId: 'contract-1',
      billingMonth: '2026-12',
      roomRent: 3000000,
      electricStart: 100,
      electricEnd: 150,
      electricUsage: 50,
      electricUnitPrice: 3500,
      electricAmount: 175000,
      waterStart: 10,
      waterEnd: 15,
      waterUsage: 5,
      waterUnitPrice: 15000,
      waterAmount: 75000,
      totalAmount: 3250000,
      status: 'PENDING_CONFIRMATION',
      createdAt: '2026-12-29T10:00:00Z',
    };
    const rejectedInvoice = {
      ...pendingInvoice,
      status: 'NOT_RECEIVED',
      paymentFeedback: 'Chưa thấy giao dịch trên sao kê',
    };
    const confirmedInvoice = {
      ...pendingInvoice,
      status: 'PAID',
      paymentFeedback: null,
      paidAt: '2026-12-29T11:00:00Z',
    };

    fetchMock
      .mockResolvedValueOnce(response([pendingInvoice]))
      .mockResolvedValueOnce(
        response({
          contractId: 'contract-1',
          ownerId: 'owner-1',
          ownerName: 'Chủ phòng An',
          ownerPhone: '0901234567',
          ownerPaymentQrUrl: null,
          monthlyRent: 3000000,
        }),
      )
      .mockResolvedValueOnce(response(rejectedInvoice, 'OK', 200))
      .mockResolvedValueOnce(response(confirmedInvoice, 'OK', 200));

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ContractInvoicesScreen
          token="owner-token"
          contractId="contract-1"
          title="Studio ban công · Minh Anh"
          defaultRoomRent={3000000}
          owner
          active
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      expect(visibleText(tree)).toContain('Bạn chưa tải lên mã QR nhận tiền.');
      await act(async () => button(tree, 'Tạo hóa đơn')!.props.onPress());
      expect(visibleText(tree)).toContain(
        'Vui lòng tải lên mã QR nhận tiền trong mục Tài khoản trước khi tạo hóa đơn.',
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // Owner marks NOT_RECEIVED with feedback
      await act(() => {
        input(tree, 'Ghi chú chưa nhận tiền kỳ 2026-12')!.props.onChangeText(
          'Chưa thấy giao dịch trên sao kê',
        );
      });
      await act(async () =>
        button(tree, 'Chưa nhận được tiền kỳ 2026-12')!.props.onPress(),
      );
      expect(fetchMock.mock.calls[2][0]).toContain(
        '/invoices/inv-pending/reject-payment',
      );
      expect(visibleText(tree)).toContain('Chưa thấy giao dịch trên sao kê');

      // Owner later confirms PAID
      await act(async () =>
        button(tree, 'Hoàn tất kỳ 2026-12')!.props.onPress(),
      );
      expect(fetchMock.mock.calls[3][0]).toContain(
        '/invoices/inv-pending/confirm-payment',
      );
      expect(visibleText(tree)).toContain('Đã xác nhận');
    } finally {
      await act(() => tree.unmount());
    }
  });
});
