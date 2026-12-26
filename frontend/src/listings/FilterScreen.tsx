import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../ui/Controls';
import { ActionButton, colors } from './ListingControls';
import { formatPriceInput, parsePrice, type ListingFilters } from './types';

export function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        selected && styles.choiceSelected,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function PriceField({
  label,
  value,
  onChangeText,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
}) {
  return (
    <View style={styles.priceFieldWrap}>
      <Text style={styles.fieldCaption}>{label}</Text>
      <TextInput
        accessibilityLabel={label === 'Từ' ? 'Giá tối thiểu' : 'Giá tối đa'}
        keyboardType="number-pad"
        placeholder="Không giới hạn"
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={text => onChangeText(formatPriceInput(text))}
        style={styles.priceInput}
      />
    </View>
  );
}

export function FilterScreen({
  filters,
  onChange,
  loading,
  onBack,
  onApply,
  onReset,
  bottomInset,
}: {
  filters: ListingFilters;
  onChange: (filters: ListingFilters) => void;
  loading: boolean;
  onBack: () => void;
  onApply: () => void;
  onReset: () => void;
  bottomInset: number;
}) {
  const min = parsePrice(filters.minPrice);
  const max = parsePrice(filters.maxPrice);
  const invalidPrice = min !== undefined && max !== undefined && min > max;

  function update(patch: Partial<ListingFilters>) {
    onChange({ ...filters, ...patch });
  }

  return (
    <View style={styles.flex}>
      <View style={styles.sheetTitle}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Bộ lọc tìm phòng
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại danh sách"
          onPress={onBack}
          style={styles.backButton}
        >
          <Icon name="close" />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.filterContent} keyboardShouldPersistTaps="handled">
        <Text style={styles.formSection}>Từ khóa</Text>
        <View style={styles.locationInputWrap}>
          <TextInput
            accessibilityLabel="Từ khóa tìm phòng"
            placeholder="Tiêu đề hoặc địa chỉ"
            placeholderTextColor={colors.muted}
            value={filters.q}
            onChangeText={q => update({ q })}
            style={styles.locationInput}
          />
        </View>
        <Text style={styles.formSection}>Khu vực</Text>
        <Text style={styles.fieldCaption}>Tỉnh / Thành phố, quận / huyện, phường / xã</Text>
        <View style={styles.locationInputWrap}>
          <Icon name="pin" size={18} />
          <TextInput
            accessibilityLabel="Khu vực tìm phòng"
            placeholder="Ví dụ: TP. Thủ Đức"
            placeholderTextColor={colors.muted}
            value={filters.area}
            onChangeText={area => update({ area })}
            style={styles.locationInput}
          />
        </View>
        <Text style={styles.helperText}>Có thể nhập thành phố, quận, phường hoặc tên đường.</Text>

        <Text style={styles.formSection}>Ngân sách mỗi tháng</Text>
        <View style={styles.priceFields}>
          <PriceField
            label="Từ"
            value={filters.minPrice}
            onChangeText={minPrice => update({ minPrice })}
          />
          <PriceField
            label="Đến"
            value={filters.maxPrice}
            onChangeText={maxPrice => update({ maxPrice })}
          />
        </View>
        {invalidPrice ? (
          <Text accessibilityRole="alert" style={styles.listOperationError}>
            Giá tối thiểu không được lớn hơn giá tối đa.
          </Text>
        ) : (
          <Text style={styles.helperText}>Giá thuê tính theo đồng Việt Nam.</Text>
        )}

        <Text style={styles.formSection}>Hình thức thuê</Text>
        <View style={styles.optionsRow}>
          <Choice
            label="Tất cả"
            selected={!filters.roommateOnly}
            onPress={() => update({ roommateOnly: false })}
          />
          <Choice
            label="Chỉ tin ở ghép"
            selected={filters.roommateOnly}
            onPress={() => update({ roommateOnly: true })}
          />
        </View>
        {filters.roommateOnly && (
          <Text style={styles.helperText}>Chỉ hiện phòng còn đủ chỗ cho nhóm của bạn.</Text>
        )}
        <Text style={styles.formSection}>
          {filters.roommateOnly ? 'Số người cần ở ghép' : 'Số người ở'}
        </Text>
        <View style={styles.optionsRow}>
          <Choice
            label="Bất kỳ"
            selected={filters.occupants === null}
            onPress={() => update({ occupants: null })}
          />
          <Choice
            label="1 người"
            selected={filters.occupants === 1}
            onPress={() => update({ occupants: 1 })}
          />
          <Choice
            label="2 người"
            selected={filters.occupants === 2}
            onPress={() => update({ occupants: 2 })}
          />
          <Choice
            label="3 người"
            selected={filters.occupants === 3}
            onPress={() => update({ occupants: 3 })}
          />
          <Choice
            label="4+"
            selected={filters.occupants === 4}
            onPress={() => update({ occupants: 4 })}
          />
        </View>

        <Text style={styles.formSection}>Thú cưng</Text>
        <View style={styles.optionsRow}>
          <Choice
            label="Không yêu cầu"
            selected={filters.petsAllowed === null}
            onPress={() => update({ petsAllowed: null })}
          />
          <Choice
            label="Cho phép nuôi"
            selected={filters.petsAllowed === true}
            onPress={() => update({ petsAllowed: true })}
          />
          <Choice
            label="Không cho nuôi"
            selected={filters.petsAllowed === false}
            onPress={() => update({ petsAllowed: false })}
          />
        </View>

        <View style={styles.tipBox}>
          <Text style={styles.tipMark}>✓</Text>
          <Text style={styles.tipText}>Kết quả chỉ gồm phòng đã được đăng công khai.</Text>
        </View>
      </ScrollView>
      <View style={[styles.filterFooter, { paddingBottom: Math.max(bottomInset, 12) }]}>
        <ActionButton label="Đặt lại" secondary onPress={onReset} />
        <View style={styles.footerSpacer}>
          <ActionButton
            label={loading ? 'Đang tìm...' : 'Áp dụng bộ lọc'}
            onPress={onApply}
            disabled={loading || invalidPrice}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheetTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  flex: { flex: 1 },
  choice: {
    minHeight: 40,
    paddingHorizontal: 13,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  choiceSelected: { backgroundColor: colors.green, borderColor: colors.green },
  choiceText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  choiceTextSelected: { color: colors.white },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  listOperationError: {
    color: colors.warning,
    backgroundColor: '#FFF5E6',
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
    marginBottom: 10,
  },
  pressed: { opacity: 0.82 },
  filterContent: { paddingHorizontal: 16, paddingBottom: 16 },
  backButton: { width: 40, height: 42, alignItems: 'flex-start', justifyContent: 'center' },
  formSection: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: 18, marginBottom: 10 },
  fieldCaption: { color: colors.muted, fontSize: 11, marginBottom: 6 },
  locationInputWrap: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  locationInput: { flex: 1, color: colors.ink, fontSize: 14, paddingVertical: 8 },
  helperText: { color: colors.muted, fontSize: 11, marginTop: 7, lineHeight: 16 },
  priceFields: { flexDirection: 'row', gap: 10 },
  priceFieldWrap: { flex: 1 },
  priceInput: {
    height: 48,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 11,
    backgroundColor: colors.white,
    paddingHorizontal: 11,
    color: colors.ink,
    fontSize: 14,
  },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tipBox: {
    marginTop: 20,
    padding: 13,
    backgroundColor: colors.greenSoft,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  tipMark: { color: colors.green, fontSize: 15, fontWeight: '800' },
  tipText: { flex: 1, color: colors.greenDark, fontSize: 12, lineHeight: 18 },
  filterFooter: {
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  footerSpacer: { flex: 1 },
});
