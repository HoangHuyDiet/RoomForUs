import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../ui/Controls';
import { ListingFeedback } from '../feedback/ListingFeedback';
import { ActionButton, colors, RoomImage } from './ListingControls';
import { money, availabilityLabel } from './listingDisplay';
import { SimilarListings } from './SimilarListings';
import type { Listing } from './types';

export function DetailScreen({
  onSimilar,
  feedbackToken,
  onExpired,
  onSignIn,
  listing,
  backToComparison = false,
  imageIndex,
  onImageIndex,
  onBack,
  topInset,
  bottomInset,
  loading,
  saved,
  saving,
  onToggleSave,
  onRequestViewing,
  message,
  showSaveAction,
  showViewingAction = false,
}: {
  listing: Listing;
  imageIndex: number;
  onImageIndex: (index: number) => void;
  onBack: () => void;
  topInset: number;
  bottomInset: number;
  loading: boolean;
  saved: boolean;
  saving: boolean;
  onToggleSave: () => void;
  onRequestViewing?: () => void;
  message: string;
  showSaveAction: boolean;
  showViewingAction?: boolean;
  backToComparison?: boolean;
  onSimilar?: (room: Listing) => void;
  feedbackToken: string | null;
  onExpired: () => void;
  onSignIn: () => void;
}) {
  const photos = listing.photoUrls || [];
  const currentPhoto = photos[imageIndex];
  const address = [listing.streetAddress, listing.wardCommune, listing.provinceCity]
    .flatMap(part => part.split(',').map(piece => piece.trim()))
    .filter(Boolean);

  function moveImage(delta: number) {
    if (photos.length > 1) onImageIndex((imageIndex + delta + photos.length) % photos.length);
  }

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.detailScroll}>
        <View style={[styles.detailHeader, { paddingTop: Math.max(topInset, 8) + 6 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={backToComparison ? 'Quay lại so sánh' : 'Quay lại danh sách phòng'}
            onPress={onBack}
            style={styles.detailBack}
          >
            <Icon name="back" />
            <Text style={styles.detailHeaderText}>Chi tiết phòng</Text>
          </Pressable>
          {loading && <ActivityIndicator color={colors.green} />}
        </View>

        <View style={styles.galleryWrap}>
          <RoomImage uri={currentPhoto} style={styles.galleryImage} />
          {photos.length > 1 && (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ảnh trước"
                onPress={() => moveImage(-1)}
                style={[styles.galleryArrow, styles.galleryArrowLeft]}
              >
                <Text style={styles.galleryArrowText}>‹</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ảnh tiếp theo"
                onPress={() => moveImage(1)}
                style={[styles.galleryArrow, styles.galleryArrowRight]}
              >
                <Text style={styles.galleryArrowText}>›</Text>
              </Pressable>
            </>
          )}
          <View style={styles.photoCount}>
            <Text style={styles.photoCountText}>
              {photos.length ? imageIndex + 1 : 0} / {photos.length}
            </Text>
          </View>
        </View>

        <View style={styles.detailContent}>
          {photos.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbnails}
            >
              {photos.map((uri, index) => (
                <Pressable
                  key={uri + index}
                  accessibilityRole="button"
                  accessibilityLabel={'Xem ảnh ' + (index + 1)}
                  accessibilityState={{ selected: index === imageIndex }}
                  onPress={() => onImageIndex(index)}
                  style={[styles.thumb, index === imageIndex && styles.currentThumb]}
                >
                  <RoomImage uri={uri} style={styles.cardPhoto} />
                </Pressable>
              ))}
            </ScrollView>
          )}
          <View style={styles.tagsRow}>
            <Text style={styles.tag}>{availabilityLabel(listing)}</Text>
            {listing.furnished && <Text style={styles.tag}>Đầy đủ nội thất</Text>}
            {listing.petsAllowed && <Text style={styles.tag}>Cho nuôi thú cưng</Text>}
          </View>
          <Text accessibilityRole="header" style={styles.detailTitle}>
            {listing.title}
          </Text>
          {listing.ownerVerified ? <Text style={styles.tag}>Chủ nhà đã xác minh</Text> : null}
          <Text style={styles.detailAddress}>{Array.from(new Set(address)).join(', ')}</Text>
          <View style={styles.detailPriceRow}>
            <Text style={styles.detailPrice}>{money(listing.monthlyRent)}</Text>
            <Text style={styles.perMonth}>/ tháng</Text>
          </View>

          <View style={styles.statsCard}>
            <Stat value={`${listing.areaM2} m²`} label="Diện tích" />
            <View style={styles.statDivider} />
            <Stat value={`${listing.maxOccupants} người`} label="Số người ở" />
            <View style={styles.statDivider} />
            <Stat value={listing.furnished ? 'Đầy đủ' : 'Cơ bản'} label="Nội thất" />
          </View>

          <DetailSection title="Một nơi để gọi là nhà">
            <Text style={styles.bodyText}>
              {listing.description || 'Chủ nhà chưa thêm mô tả cho phòng này.'}
            </Text>
          </DetailSection>
          <DetailSection title="Thông tin & tiện ích">
            <View style={styles.tagsRow}>
              <Text style={styles.tagSoft}>
                {listing.furnished ? 'Đầy đủ nội thất' : 'Nội thất cơ bản'}
              </Text>
              <Text style={styles.tagSoft}>
                {listing.petsAllowed ? 'Cho phép thú cưng' : 'Không nhận thú cưng'}
              </Text>
              <Text style={styles.tagSoft}>{listing.areaM2} m²</Text>
            </View>
          </DetailSection>
          {showSaveAction && !loading && (
            <ListingFeedback
              key={listing.id + ':' + feedbackToken}
              listing={listing.id}
              token={feedbackToken}
              onExpired={onExpired}
              onSignIn={onSignIn}
            />
          )}
          {onSimilar && !loading && (
            <SimilarListings key={listing.id} room={listing} onOpen={onSimilar} />
          )}
        </View>
      </ScrollView>
      {message ? (
        <Text accessibilityRole="alert" style={styles.detailNotice}>
          {message}
        </Text>
      ) : null}
      <View style={[styles.detailFooter, { paddingBottom: Math.max(bottomInset, 12) }]}>
        <View style={styles.detailFooterRow}>
          {!showViewingAction && (
            <ActionButton
              label={backToComparison ? '‹  Quay lại so sánh' : '‹  Quay lại danh sách'}
              secondary
              onPress={onBack}
            />
          )}
          {showSaveAction ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={saved ? 'Bỏ lưu phòng' : 'Lưu phòng'}
              accessibilityState={{ selected: saved, disabled: saving }}
              disabled={saving}
              onPress={onToggleSave}
              style={[
                styles.detailSaveButton,
                saved && styles.detailSaveButtonActive,
                saving && styles.disabled,
              ]}
            >
              {saving ? (
                <ActivityIndicator color={colors.green} />
              ) : (
                <Text style={[styles.detailSaveText, saved && styles.detailSaveTextActive]}>
                  {saved ? 'Đã lưu' : 'Lưu phòng'}
                </Text>
              )}
            </Pressable>
          ) : null}
          {showViewingAction && onRequestViewing && (
            <View style={styles.flex}>
              <ActionButton label="Yêu cầu xem phòng" onPress={onRequestViewing} />
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function DetailSection({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <View style={styles.detailSection}>
      <Text style={styles.detailSectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  thumbnails: { gap: 9, paddingBottom: 12 },
  thumb: {
    height: 50,
    width: 68,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  currentThumb: { borderColor: colors.green },
  flex: { flex: 1 },
  cardPhoto: { width: '100%', height: '100%' },
  perMonth: { color: colors.muted, fontSize: 11 },
  disabled: { opacity: 0.55 },
  detailHeader: {
    minHeight: 52,
    paddingHorizontal: 14,
    paddingBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailBack: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7 },
  detailHeaderText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  galleryWrap: {
    marginHorizontal: 12,
    aspectRatio: 1.85,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.subtle,
  },
  galleryImage: { width: '100%', height: '100%' },
  galleryArrow: {
    position: 'absolute',
    top: '43%',
    width: 38,
    height: 42,
    borderRadius: 13,
    backgroundColor: 'rgba(23,59,50,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryArrowLeft: { left: 9 },
  galleryArrowRight: { right: 9 },
  galleryArrowText: { color: colors.white, fontSize: 29, lineHeight: 32 },
  photoCount: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    backgroundColor: 'rgba(23,59,50,0.78)',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  photoCountText: { color: colors.white, fontSize: 11, fontWeight: '700' },
  detailScroll: { paddingBottom: 20 },
  detailContent: { paddingHorizontal: 16, paddingTop: 14 },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tag: {
    color: colors.green,
    backgroundColor: colors.greenSoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 10,
    fontWeight: '700',
    overflow: 'hidden',
  },
  detailTitle: { color: colors.ink, fontSize: 21, lineHeight: 27, fontWeight: '800', marginTop: 12 },
  detailAddress: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 6 },
  detailPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 10 },
  detailPrice: { color: colors.green, fontSize: 21, fontWeight: '800' },
  statsCard: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
  },
  stat: { flex: 1, alignItems: 'center', gap: 5 },
  statValue: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  statLabel: { color: colors.muted, fontSize: 10 },
  statDivider: { height: 31, width: 1, backgroundColor: colors.line },
  detailSection: { marginTop: 20 },
  detailSectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', marginBottom: 9 },
  bodyText: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  tagSoft: {
    color: colors.greenDark,
    backgroundColor: colors.greenSoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 10,
    overflow: 'hidden',
  },
  detailFooter: {
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: 12,
    paddingTop: 9,
    gap: 8,
  },
  detailFooterRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  detailSaveButton: {
    minWidth: 105,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  detailSaveButtonActive: { backgroundColor: colors.greenSoft, borderWidth: 1, borderColor: colors.line },
  detailSaveText: { color: colors.green, fontWeight: '700', fontSize: 13 },
  detailSaveTextActive: { color: colors.greenDark },
  detailNotice: {
    color: colors.warning,
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
  },
});
