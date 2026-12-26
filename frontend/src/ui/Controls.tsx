import { Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { colors } from './colors';

const icons = {
  search: require('./icons/search.png'),
  heart: require('./icons/heart.png'),
  saved: require('./icons/saved.png'),
  user: require('./icons/user.png'),
  date: require('./icons/date.png'),
  home: require('./icons/home.png'),
  down: require('./icons/down.png'),
  pin: require('./icons/pin.png'),
  map: require('./icons/map.png'),
  target: require('./icons/target.png'),
  filter: require('./icons/filter.png'),
  pay: require('./icons/pay.png'),
  back: require('./icons/back.png'),
  close: require('./icons/close.png'),
  compare: require('./icons/compare.png'),
  house: require('./icons/house.png'),
  shield: require('./icons/shield.png'),
  key: require('./icons/key.png'),
  doc: require('./icons/doc.png'),
  send: require('./icons/send.png'),
  next: require('./icons/next.png'),
  plus: require('./icons/plus.png'),
  check: require('./icons/check.png'),
};

export type IconName = keyof typeof icons;

export function Icon({
  name,
  size = 20,
  color = colors.green,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  return (
    <Image
      accessible={false}
      source={icons[name]}
      style={{ width: size, height: size, tintColor: color }}
    />
  );
}

export function EmptyPanel({ icon, message, hint }: { icon: IconName; message: string; hint: string }) {
  return (
    <View style={ui.empty}>
      <View style={ui.tile}>
        <Icon name={icon} size={25} />
      </View>
      <Text style={ui.emptyTitle}>{message}</Text>
      <Text style={ui.hint}>{hint}</Text>
    </View>
  );
}

export function Shortcut({
  label,
  icon,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  icon: IconName;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const warm = icon === 'pay' && !selected;
  const width = Math.max(82, (useWindowDimensions().width - 32) / 4);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[ui.quick, { width }]}
    >
      <View style={[ui.tile, warm && ui.warm, selected && ui.selected]}>
        <Icon name={icon} size={23} color={selected ? colors.white : warm ? '#A85A0C' : colors.green} />
      </View>
      <Text style={ui.caption}>{label}</Text>
    </Pressable>
  );
}

export function Segments({
  labels,
  second,
  onChange,
}: {
  labels: [string, string];
  second: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={ui.track}>
      {labels.map((label, index) => {
        const active = second === (index === 1);
        return (
          <Pressable
            key={label}
            accessibilityLabel={'Chuyển sang ' + label}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(index === 1)}
            style={[ui.segment, active && ui.active]}
          >
            <Text style={[ui.segmentLabel, active && ui.activeLabel]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Sheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={ui.shade}>
        <Pressable
          accessibilityLabel="Đóng"
          accessibilityRole="button"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={ui.sheet}>
          <View style={ui.grip} />
          {children}
        </View>
      </View>
    </Modal>
  );
}

const ui = StyleSheet.create({
  empty: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 22,
    gap: 10,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  emptyTitle: { fontSize: 17, lineHeight: 24, color: colors.ink, textAlign: 'center', fontWeight: '700' },
  hint: { fontSize: 14, lineHeight: 21, color: colors.muted, textAlign: 'center' },
  quick: { minWidth: 80, alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  tile: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.greenSoft,
  },
  selected: { backgroundColor: colors.green },
  warm: { backgroundColor: '#FFF0D5' },
  caption: { fontSize: 12, textAlign: 'center', fontWeight: '600', color: colors.ink },
  track: { flexDirection: 'row', backgroundColor: '#E5EDE7', padding: 4, borderRadius: 14 },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 42, borderRadius: 11 },
  active: { backgroundColor: colors.white },
  segmentLabel: { fontSize: 14, fontWeight: '600', color: colors.muted },
  activeLabel: { color: colors.green, fontWeight: '800' },
  shade: { flex: 1, backgroundColor: 'rgba(12,43,35,0.4)', justifyContent: 'flex-end' },
  sheet: {
    height: '89%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  grip: {
    width: 50,
    height: 5,
    borderRadius: 4,
    backgroundColor: colors.line,
    marginVertical: 10,
    alignSelf: 'center',
  },
});
