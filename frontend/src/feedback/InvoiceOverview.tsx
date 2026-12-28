import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../ui/colors';
import type { Invoice, InvoiceStatus } from '../listings/invoiceApi';

export function latestInvoices(invoices: Invoice[]) {
  const latest = new Map<string, Invoice>();
  for (const bill of invoices) {
    const previous = latest.get(bill.contractId);
    if (!previous || previous.billingMonth < bill.billingMonth) latest.set(bill.contractId, bill);
  }
  return latest;
}

function amount(value: number) {
  return value.toLocaleString('vi-VN') + ' đ';
}

const statusLabels: Record<InvoiceStatus, string> = {
  UNPAID: 'Chưa thanh toán',
  PENDING_CONFIRMATION: 'Chờ xác nhận',
  PAID: 'Đã xác nhận',
  NOT_RECEIVED: 'Chưa nhận được tiền',
};

export function InvoiceOverview({ bill }: { bill: Invoice }) {
  const [year, month] = bill.billingMonth.split('-');
  const paid = bill.status === 'PAID';
  const rejected = bill.status === 'NOT_RECEIVED';
  return (
    <View style={style.summary}>
      <View style={style.row}>
        <Text style={style.label}>
          Tháng {month}/{year}
        </Text>
        <Text style={[style.badge, paid && style.paid, rejected && style.rejected]}>
          {statusLabels[bill.status] ?? 'Chưa thanh toán'}
        </Text>
      </View>
      <Text style={style.total}>{amount(bill.totalAmount)}</Text>
      <View style={style.row}>
        <Text style={style.label}>Tiền phòng</Text>
        <Text style={style.value}>{amount(bill.roomRent)}</Text>
      </View>
      <View style={style.row}>
        <Text style={style.label}>Điện · {bill.electricUsage} kWh</Text>
        <Text style={style.value}>{amount(bill.electricAmount)}</Text>
      </View>
      <View style={style.row}>
        <Text style={style.label}>Nước · {bill.waterUsage} m³</Text>
        <Text style={style.value}>{amount(bill.waterAmount)}</Text>
      </View>
    </View>
  );
}

const style = StyleSheet.create({
  summary: { backgroundColor: colors.greenDark, padding: 16, gap: 9, borderRadius: 16 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  total: { fontSize: 26, fontWeight: '800', color: colors.white, marginBottom: 6 },
  label: { fontSize: 14, color: colors.white },
  value: { fontSize: 14, color: colors.white, fontWeight: '700' },
  badge: {
    fontSize: 12,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFF0D5',
    color: '#87460A',
    fontWeight: '700',
  },
  paid: { backgroundColor: colors.greenSoft, color: colors.greenDark },
  rejected: { backgroundColor: '#FDECEC', color: '#A92827' },
});
