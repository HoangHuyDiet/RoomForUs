import { EmptyPanel } from '../ui/Controls';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError } from '../api/client';
import { authApi } from '../auth/api';
import { launchImageLibrary } from 'react-native-image-picker';
import { listingApi, listingImageSource } from './api';
import { OwnerDashboard } from './OwnerDashboard';
import { RoomMap } from './RoomMap';
import { located } from './location';
import type { Listing, ListingInput, ListingStatus } from './api';
import ReceivedViewingRequestsScreen from './ReceivedViewingRequestsScreen';
import { RentalContractsScreen } from './RentalContractsScreen';

type Props = {
  header?: React.ReactNode;
  token: string;
  onBack: () => void;
  onExpired: () => void;
  onPublicListingsChanged?: () => void;
};
type Form = Omit<
  ListingInput,
  'monthlyRent' | 'areaM2' | 'maxOccupants' | 'photos' | 'roommateWanted' | 'availableSpots'
> & {
  monthlyRent: string;
  areaM2: string;
  maxOccupants: string;
  roommateWanted: boolean;
  availableSpots: string;
  photos: string[];
};
const fields = [
  { key: 'title', label: 'Tiêu đề tin', max: 200 },
  { key: 'provinceCity', label: 'Tỉnh / Thành phố', max: 120 },
  { key: 'wardCommune', label: 'Phường / Xã', max: 120 },
  { key: 'streetAddress', label: 'Số nhà và tên đường', max: 255 },
  { key: 'monthlyRent', label: 'Giá thuê mỗi tháng (VND)', numeric: true },
  { key: 'areaM2', label: 'Diện tích (m²)', numeric: true },
  { key: 'maxOccupants', label: 'Số người ở tối đa', numeric: true },
  { key: 'description', label: 'Mô tả phòng', multiline: true },
] as const;
const empty: Form = {
  title: '',
  description: '',
  provinceCity: '',
  wardCommune: '',
  streetAddress: '',
  monthlyRent: '',
  areaM2: '',
  maxOccupants: '',
  roommateWanted: false,
  availableSpots: '',
  furnished: false,
  petsAllowed: false,
  photos: [],
};
const labels: Record<ListingStatus, string> = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đang công khai',
  CLOSED: 'Đã đóng',
};

function Action({
  label,
  onPress,
  disabled,
  plain = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  plain?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        plain && styles.outline,
        disabled && styles.disabled,
      ]}
    >
      <Text style={plain ? styles.link : styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

function listingInput(form: Form): ListingInput {
  const { title, description, provinceCity, wardCommune, streetAddress } = form;
  if (
    [title, description, provinceCity, wardCommune, streetAddress].some(
      value => !value.trim(),
    )
  ) {
    throw new Error('Nhập tiêu đề, địa chỉ đầy đủ và mô tả phòng.');
  }
  const rent = form.monthlyRent.trim();
  const area = form.areaM2.trim().replace(',', '.');
  const occupants = form.maxOccupants.trim();
  if (!/^\d{1,14}$/.test(rent) || Number(rent) <= 0) {
    throw new Error('Nhập giá thuê nguyên dương, tối đa 14 chữ số.');
  }
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(area) || Number(area) <= 0) {
    throw new Error('Nhập diện tích lớn hơn 0, tối đa 2 chữ số thập phân.');
  }
  if (
    !/^\d+$/.test(occupants) ||
    Number(occupants) < 1 ||
    Number(occupants) > 2147483647
  ) {
    throw new Error('Số người tối đa phải là số nguyên dương hợp lệ.');
  }
  const spots = Number(form.availableSpots);
  if (form.roommateWanted && (!/^\d+$/.test(form.availableSpots) || spots < 1 || spots > Number(occupants))) {
    throw new Error('Số chỗ còn nhận phải từ 1 đến số người ở tối đa.');
  }
  return {
    title: title.trim(),
    description: description.trim(),
    provinceCity: provinceCity.trim(),
    wardCommune: wardCommune.trim(),
    streetAddress: streetAddress.trim(),
    ...(located(form) ? { latitude: form.latitude, longitude: form.longitude } :
      form.clearLocation ? { clearLocation: true } : {}),
    monthlyRent: Number(rent),
    areaM2: Number(area),
    maxOccupants: Number(occupants),
    roommateWanted: form.roommateWanted,
    availableSpots: form.roommateWanted ? spots : null,
    furnished: form.furnished,
    petsAllowed: form.petsAllowed,
    photos: form.photos.map((imageUrl, sortOrder) => ({ imageUrl, sortOrder })),
  };
}

function ListingImage({ url, label }: { url: string; label: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <Text style={styles.muted}>Không tải được ảnh phòng.</Text>
  ) : (
    <Image
      source={{ uri: listingImageSource(url) }}
      style={styles.image}
      accessibilityLabel={label}
      onError={() => setFailed(true)}
    />
  );
}

export default function OwnerListingsScreen({
  header,
  token,
  onBack,
  onExpired,
  onPublicListingsChanged,
}: Props) {
  const [items, setItems] = useState<Listing[]>([]);
  const [showDashboard, setShowDashboard] = useState(false);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [contractListing, setContractListing] = useState<Listing | null>(null);
  const [editor, setEditor] = useState<{
    id?: string;
    copying?: boolean;
    form: Form;
  } | null>(null);
  const [requestsListing, setRequestsListing] = useState<Listing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const pending = useRef(false);

  const showError = useCallback(
    async (failure: unknown, report = setError) => {
      if (failure instanceof ApiError && failure.status === 401) {
        try {
          await authApi.me(token);
          report('Máy chủ chưa cho phép thao tác này. Vui lòng thử lại sau.');
        } catch (profileError) {
          if (profileError instanceof ApiError && profileError.status === 401) {
            onExpired();
          } else {
            report('Chưa kiểm tra được phiên đăng nhập. Vui lòng thử lại.');
          }
        }
      } else {
        report(
          failure instanceof Error ? failure.message : 'Vui lòng thử lại.',
        );
      }
    },
    [onExpired, token],
  );

  const load = useCallback(
    async (page: number) => {
      setError('');
      try {
        const view = await listingApi.mine(token, page);
        setItems(previous =>
          page === 0 ? view.items : [...previous, ...view.items],
        );
        setNextPage(view.page + 1 < view.totalPages ? view.page + 1 : null);
      } catch (failure) {
        await showError(failure);
      }
    },
    [showError, token],
  );

  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      setError('');
      try {
        await action();
      } catch (failure) {
        await showError(failure);
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [showError],
  );

  useEffect(() => {
    run(() => load(0));
  }, [load, run]);

  const [picking, setPicking] = useState(false);

  function back() {
    if (pending.current) return;
    if (showDashboard) {
      setShowDashboard(false);
      return;
    }
    if (editor) {
      setEditor(null);
      setError('');
    } else if (contractListing) {
      setContractListing(null);
    } else {
      onBack();
    }
  }

  useEffect(() => {
    if (requestsListing) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        back();
        return true;
      },
    );
    return () => subscription.remove();
  });

  if (contractListing) {
    return <RentalContractsScreen key={contractListing.id} listing={contractListing}
      token={token} onBack={() => setContractListing(null)} onExpired={onExpired} />;
  }

  function open(listing?: Listing, copying = false) {
    setError('');
    setUploadError('');
    if (!listing) {
      setEditor({ form: empty });
      return;
    }
    setEditor({
      id: copying ? undefined : listing.id,
      copying,
      form: {
        ...listing,
        monthlyRent: String(listing.monthlyRent),
        areaM2: String(listing.areaM2),
        maxOccupants: String(listing.maxOccupants),
        roommateWanted: listing.roommateWanted ?? false,
        availableSpots: listing.availableSpots?.toString() ?? '',
        photos: [...listing.photos]
          .sort((first, second) => first.sortOrder - second.sortOrder)
          .map(photo => photo.imageUrl),
      },
    });
  }

  function updateField<K extends keyof Form>(key: K, value: Form[K]) {
    setEditor(
      current =>
        current && {
          ...current,
          form: { ...current.form, [key]: value },
        },
    );
  }

  function save() {
    if (!editor) return;
    run(async () => {
      const input = listingInput(editor.form);
      if (editor.id) {
        const updated = await listingApi.update(token, editor.id, input);
        if (updated.status === 'PUBLISHED') onPublicListingsChanged?.();
      } else {
        const created = await listingApi.create(token, input);
        setItems(current => [
          created,
          ...current.filter(item => item.id !== created.id),
        ]);
      }
      setEditor(null);
      await load(0);
    });
  }

  function chooseImages() {
    run(async () => {
      setUploadError('');
      try {
        const result = await launchImageLibrary({
          mediaType: 'photo',
          selectionLimit: 8,
          assetRepresentationMode: 'compatible',
          restrictMimeTypes: ['image/jpeg', 'image/png'],
        });
        if (result.didCancel) return;
        if (result.errorCode || !result.assets?.length) {
          throw new Error('Không đọc được ảnh. Vui lòng chọn lại.');
        }

        const files = result.assets.map(asset => {
          if (
            !asset.uri ||
            (asset.type !== 'image/jpeg' && asset.type !== 'image/png')
          ) {
            throw new Error('Vui lòng chọn ảnh JPEG hoặc PNG.');
          }
          if (
            asset.fileSize !== undefined &&
            asset.fileSize > 5 * 1024 * 1024
          ) {
            throw new Error('Mỗi ảnh phải nhỏ hơn hoặc bằng 5 MB.');
          }
          return {
            uri: asset.uri,
            type: asset.type,
            name:
              asset.fileName ||
              (asset.type === 'image/png' ? 'phong.png' : 'phong.jpg'),
          };
        });
        setUploading(true);
        for (const file of files) {
          const { imageUrl } = await listingApi.uploadImage(token, file);
          if (!imageUrl) throw new Error('Máy chủ chưa trả về địa chỉ ảnh.');
          setEditor(
            current =>
              current && {
                ...current,
                form: {
                  ...current.form,
                  photos: [...current.form.photos, imageUrl],
                },
              },
          );
        }
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 503) {
          setUploadError('Kho ảnh chưa sẵn sàng. Vui lòng thử tải lại ảnh.');
        } else {
          await showError(failure, setUploadError);
        }
      } finally {
        setUploading(false);
      }
    });
  }

  function changeStatus(listing: Listing, status: 'PUBLISHED' | 'CLOSED') {
    const change = () =>
      run(async () => {
        const updated = await listingApi.status(token, listing.id, status);
        onPublicListingsChanged?.();
        setItems(previous =>
          previous.map(item => (item.id === updated.id ? updated : item)),
        );
      });
    if (status === 'CLOSED') {
      Alert.alert(
        'Đóng tin này?',
        'Sau khi đóng, tin sẽ không còn hiển thị công khai.',
        [
          { text: 'Quay lại', style: 'cancel' },
          { text: 'Đóng tin', style: 'destructive', onPress: change },
        ],
      );
    } else {
      change();
    }
  }

  if (requestsListing) {
    return (
      <ReceivedViewingRequestsScreen
        token={token}
        listing={requestsListing}
        onBack={() => setRequestsListing(null)}
        onExpired={onExpired}
      />
    );
  }

  if (showDashboard) {
    return <OwnerDashboard key={token} token={token} onBack={() => setShowDashboard(false)} />;
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {header && !editor ? header : <>
        <Pressable
          accessibilityRole="button"
          onPress={back}
          style={styles.back}
        >
          <Text style={styles.link}>‹ Quay lại</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          {editor
            ? editor.id
              ? 'Chỉnh sửa tin'
              : editor.copying
              ? 'Sao chép tin'
              : 'Đăng tin mới'
            : 'Tin của tôi'}
        </Text></>}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        {busy ? <ActivityIndicator color="#106C54" /> : null}
        {editor ? (
          <>
            <View style={styles.field}>
              <Text style={styles.label}>Ảnh phòng</Text>
              <Action
                label={
                  uploading ? 'Đang tải ảnh lên…' : 'Chọn ảnh từ bộ sưu tập'
                }
                plain
                disabled={busy}
                onPress={chooseImages}
              />
              {uploadError ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {uploadError}
                </Text>
              ) : null}
              <Text style={styles.muted}>Ảnh đầu tiên là ảnh đại diện.</Text>
              <ScrollView horizontal contentContainerStyle={styles.photos}>
              {editor.form.photos.map((url, index) => (
                <View key={url + ':' + index} style={styles.photoCard}>
                  <ListingImage url={url} label={'Ảnh phòng ' + (index + 1)} />
                  <Action
                    label={'Bỏ ảnh ' + (index + 1)}
                    plain
                    disabled={busy}
                    onPress={() =>
                      updateField(
                        'photos',
                        editor.form.photos.filter(
                          (_, position) => position !== index,
                        ),
                      )
                    }
                  />
                </View>
              ))}
              </ScrollView>
            </View>
            {fields.map(field => (
              <View key={field.key} style={styles.field}>
                <Text style={styles.label}>{field.label}</Text>
                <TextInput
                  accessibilityLabel={field.label}
                  editable={!busy}
                  keyboardType={'numeric' in field ? 'decimal-pad' : 'default'}
                  multiline={'multiline' in field}
                  maxLength={'max' in field ? field.max : undefined}
                  value={editor.form[field.key]}
                  onChangeText={value => updateField(field.key, value)}
                  style={[
                    styles.input,
                    'multiline' in field && styles.multiline,
                  ]}
                />
              </View>
            ))}
            {Platform.OS === 'android' && (
              <View style={styles.field}>
                <Text style={styles.label}>Vị trí công khai trên bản đồ (tùy chọn)</Text>
                {located(editor.form) && <Text>{editor.form.latitude}, {editor.form.longitude}</Text>}
                <Action label={located(editor.form) ? 'Đổi vị trí' : 'Chọn vị trí trên bản đồ'}
                  plain disabled={busy} onPress={() => setPicking(true)} />
                {located(editor.form) && <Action label="Gỡ ghim" plain disabled={busy} onPress={() =>
                  setEditor({ ...editor, form: { ...editor.form, latitude: null, longitude: null, clearLocation: true } })
                } />}
                {picking && <RoomMap mode="pick" area={editor.form.provinceCity}
                  initial={located(editor.form) ? editor.form : undefined}
                  onClose={() => setPicking(false)}
                  onChoose={point => {
                    setEditor({ ...editor, form: { ...editor.form, ...point, clearLocation: false } });
                    setPicking(false);
                  }} />}
              </View>
            )}
            <View style={styles.toggle}>
              <Text style={styles.label}>Tìm người ở ghép</Text>
              <Switch
                accessibilityLabel="Tìm người ở ghép"
                disabled={busy}
                value={editor.form.roommateWanted}
                onValueChange={value => updateField('roommateWanted', value)}
              />
            </View>
            {editor.form.roommateWanted ? (
              <View style={styles.field}>
                <Text style={styles.label}>Số chỗ còn nhận</Text>
                <TextInput
                  accessibilityLabel="Số chỗ còn nhận"
                  editable={!busy}
                  keyboardType="number-pad"
                  value={editor.form.availableSpots}
                  onChangeText={value => updateField('availableSpots', value)}
                  style={styles.input}
                />
              </View>
            ) : null}
            <View style={styles.toggle}>
              <Text style={styles.label}>Có nội thất</Text>
              <Switch
                accessibilityLabel="Có nội thất"
                disabled={busy}
                value={editor.form.furnished}
                onValueChange={value => updateField('furnished', value)}
              />
            </View>
            <View style={styles.toggle}>
              <Text style={styles.label}>Cho phép thú cưng</Text>
              <Switch
                accessibilityLabel="Cho phép thú cưng"
                disabled={busy}
                value={editor.form.petsAllowed}
                onValueChange={value => updateField('petsAllowed', value)}
              />
            </View>
            <Action
              label={editor.id ? 'Lưu thay đổi' : 'Lưu bản nháp'}
              onPress={save}
              disabled={busy}
            />
          </>
        ) : (
          <>
            <Action
              label="＋ Đăng tin mới"
              onPress={() => open()}
              disabled={busy}
            />
            {!busy && !error && items.length === 0 ? (
              <EmptyPanel icon="house" message="Bạn chưa có tin phòng nào." hint="Tạo bản nháp, thêm ảnh và kiểm tra thông tin trước khi đăng công khai." />
            ) : null}
            <Action label="Tổng quan cho thuê" plain disabled={busy} onPress={() => setShowDashboard(true)} />
            {items.map(listing => (
              <View key={listing.id} style={styles.card}>
                <Text style={styles.badge}>{labels[listing.status]}</Text>
                {listing.photos[0] ? (
                  <ListingImage
                    key={listing.photos[0].imageUrl}
                    url={listing.photos[0].imageUrl}
                    label="Ảnh phòng"
                  />
                ) : null}
                <Text style={styles.name}>{listing.title}</Text>
                <Text style={styles.link}>
                  {listing.monthlyRent.toLocaleString('vi-VN')} đ / tháng
                </Text>
                <Text style={styles.muted}>
                  {listing.wardCommune}, {listing.provinceCity}
                </Text>
                <Action label="Hợp đồng và người thuê" plain disabled={busy} onPress={() => setContractListing(listing)} />
                <View style={styles.actions}>
                  <Action
                    label="Sao chép tin"
                    plain
                    disabled={busy}
                    onPress={() => open(listing, true)}
                  />
                  {listing.status !== 'CLOSED' ? (
                    <>
                      <Action
                        label="Sửa tin"
                        plain
                        disabled={busy}
                        onPress={() => open(listing)}
                      />
                      <Action
                        label={
                          listing.status === 'DRAFT'
                            ? 'Đăng công khai'
                            : 'Đóng tin'
                        }
                        disabled={busy}
                        onPress={() =>
                          changeStatus(
                            listing,
                            listing.status === 'DRAFT' ? 'PUBLISHED' : 'CLOSED',
                          )
                        }
                      />
                    </>
                  ) : null}
                  {listing.status !== 'DRAFT' ? (
                    <Action
                      label="Yêu cầu nhận được"
                      plain
                      disabled={busy}
                      onPress={() => setRequestsListing(listing)}
                    />
                  ) : null}
                </View>
              </View>
            ))}
            {nextPage !== null ? (
              <Action
                label="Xem thêm"
                plain
                disabled={busy}
                onPress={() => run(() => load(nextPage))}
              />
            ) : null}
            <Action
              label="Làm mới"
              plain
              disabled={busy}
              onPress={() => run(() => load(0))}
            />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F5' },
  content: { padding: 18, gap: 14 },
  photos:{gap:10},
  photoCard:{width:146,gap:5},
  back: { alignSelf: 'flex-start', paddingVertical: 8 },
  title: { fontSize: 30, fontWeight: '800', color: '#15372F' },
  button: {
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#106C54',
    alignItems: 'center',
  },
  outline: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE8E1',
  },
  buttonText: { color: '#FFFFFF', fontWeight: '700' },
  link: { color: '#106C54', fontWeight: '700' },
  muted: { color: '#536D63' },
  disabled: { opacity: 0.6 },
  card: {
    padding: 16,
    gap: 9,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE8E1',
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#E2F3E9',
    color: '#15372F',
    padding: 6,
    borderRadius: 6,
  },
  image: {
    width: '100%',
    height: 132,
    borderRadius: 10,
    backgroundColor: '#E2F3E9',
  },
  name: { fontSize: 18, fontWeight: '700', color: '#15372F' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 6 },
  field: { gap: 7 },
  label: { color: '#15372F', fontWeight: '700' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#DFE8E1',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    color: '#15372F',
    paddingHorizontal: 14,
    fontSize: 16,
  },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  error: { color: '#A92827', fontWeight: '600' },
});
