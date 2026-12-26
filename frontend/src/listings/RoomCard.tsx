import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../ui/Controls';
import { RoomImage, colors } from './ListingControls';
import { money, availabilityLabel } from './listingDisplay';
import type { ListingSummary } from './types';

export function RoomCard({
  small = false,
  compact = false,
  listing,
  onPress,
  saved = false,
  saving = false,
  onToggleSave,
}: {
  listing: ListingSummary;
  onPress: () => void;
  small?: boolean;
  compact?: boolean;
  saved?: boolean;
  saving?: boolean;
  onToggleSave?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mở chi tiết ${listing.title}, giá ${money(listing.monthlyRent)}`}
      onPress={onPress}
      style={({ pressed }) => [styles.roomCard, compact && styles.compactCard, pressed && styles.pressed]}
    >
      <View style={[styles.cardPhotoWrap, compact && styles.compactPhoto, small && styles.smallPhoto]}>
        <RoomImage uri={listing.photoUrls[0]} style={styles.cardPhoto} />
        {!compact && !small && (
          <View style={styles.photoBadge}>
            <Text style={styles.photoBadgeText}>{availabilityLabel(listing)}</Text>
          </View>
        )}
      </View>
      <View style={[styles.cardBody, small && styles.smallBody]}>
        <View style={styles.priceRow}>
          <Text style={[styles.cardPrice, small && styles.smallPrice]}>{money(listing.monthlyRent)}</Text>
          <Text style={styles.perMonth}>/ tháng</Text>
        </View>
        <Text numberOfLines={1} style={styles.cardTitle}>
          {listing.title}
        </Text>
        {small ? (
          <Text style={styles.photoBadgeText}>{availabilityLabel(listing)}</Text>
        ) : (
          <>
            <Text numberOfLines={1} style={styles.addressLine}>
              {listing.wardCommune}
            </Text>
            <View style={styles.metaRow}>
              <Text style={styles.metaText}>{listing.areaM2} m²</Text>
              <Text style={styles.metaDot}>•</Text>
              <Text style={styles.metaText}>
                {compact ? availabilityLabel(listing) : 'Tối đa ' + listing.maxOccupants + ' người'}
              </Text>
              {'petsAllowed' in listing ? (
                <>
                  <Text style={styles.metaDot}>•</Text>
                  <Text style={styles.metaText}>
                    {listing.petsAllowed ? 'Cho nuôi thú cưng' : 'Không thú cưng'}
                  </Text>
                </>
              ) : null}
            </View>
          </>
        )}
      </View>
      {onToggleSave ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Bỏ lưu phòng' : 'Lưu phòng'}
          accessibilityState={{ selected: saved, disabled: saving }}
          disabled={saving}
          onPress={event => {
            event.stopPropagation();
            onToggleSave();
          }}
          style={styles.saveIconButton}
        >
          {saving ? (
            <ActivityIndicator size="small" color={colors.green} />
          ) : (
            <Icon name={saved ? 'saved' : 'heart'} />
          )}
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  smallPhoto: { aspectRatio: 1.45, height: 'auto', width: '100%' },
  smallBody: { paddingRight: 10, gap: 4 },
  smallPrice: { fontSize: 14 },
  compactCard: { flexDirection: 'row', alignItems: 'center', paddingLeft: 10 },
  compactPhoto: { height: 86, width: 88, borderRadius: 12, overflow: 'hidden' },
  roomCard: {
    backgroundColor: colors.white,
    borderRadius: 17,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 13,
  },
  cardPhotoWrap: { height: 174, backgroundColor: colors.subtle },
  cardPhoto: { width: '100%', height: '100%' },
  photoBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: colors.white,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  saveIconButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 38,
    height: 38,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  photoBadgeText: { color: colors.green, fontSize: 10, fontWeight: '700' },
  cardBody: {
    flexGrow: 1,
    flexShrink: 1,
    paddingHorizontal: 12,
    paddingRight: 38,
    paddingTop: 11,
    paddingBottom: 12,
  },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5, flexWrap: 'wrap' },
  cardPrice: { color: colors.green, fontSize: 16, fontWeight: '800' },
  perMonth: { color: colors.muted, fontSize: 11 },
  cardTitle: { color: colors.ink, fontSize: 14, fontWeight: '700', marginTop: 3 },
  addressLine: { color: colors.muted, fontSize: 11, marginTop: 6 },
  metaRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 },
  metaText: { color: colors.muted, fontSize: 10 },
  metaDot: { color: '#AAB8B0', fontSize: 10 },
  pressed: { opacity: 0.82 },
});
