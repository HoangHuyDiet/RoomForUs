import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

export const colors = {
  ink: '#173B32',
  green: '#13745A',
  greenDark: '#0D644D',
  greenSoft: '#E9F4ED',
  paper: '#F6F8F5',
  white: '#FFFFFF',
  muted: '#75867F',
  line: '#E0E8E2',
  subtle: '#F0F4F0',
  warning: '#9A6820',
};

export function ActionButton({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        secondary && styles.actionSecondary,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.actionText, secondary && styles.actionSecondaryText]}>{label}</Text>
    </Pressable>
  );
}

export function RoomImage({ uri, style }: { uri?: string; style: object }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  if (!uri || failed) {
    return (
      <View style={[style, styles.imageFallback]}>
        <Text style={styles.fallbackMark}>RF</Text>
        <Text style={styles.fallbackText}>Chưa có ảnh phòng</Text>
      </View>
    );
  }
  return <Image source={{ uri }} style={style} onError={() => setFailed(true)} resizeMode="cover" />;
}

const styles = StyleSheet.create({
  imageFallback: { backgroundColor: '#E7EEE8', alignItems: 'center', justifyContent: 'center' },
  fallbackMark: { color: colors.green, fontSize: 23, fontWeight: '800', letterSpacing: 2 },
  fallbackText: { color: '#526860', textAlign: 'center', fontSize: 12, marginTop: 4 },
  action: { minHeight: 48, minWidth: 128, paddingHorizontal: 16, borderRadius: 12, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.white, fontSize: 14, fontWeight: '700' },
  actionSecondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  actionSecondaryText: { color: colors.green },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.82 },
});
