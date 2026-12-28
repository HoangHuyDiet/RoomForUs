import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { launchImageLibrary, type Asset } from 'react-native-image-picker';
import { ApiError, request } from '../api/client';
import { ActionButton, colors } from '../listings/ListingControls';

type Profile = { status: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED'; reviewer: boolean; rejectionReason?: string | null };
type ApplicantType = 'OWNER' | 'AUTHORIZED' | 'SUBLESSOR';
type IdentityMethod = 'REDACTED_ID' | 'IN_PERSON_ID' | 'IN_PERSON_VNEID';
type ResidenceSupport = 'UNKNOWN' | 'SUPPORTED' | 'UNSUPPORTED';
type DocumentKind = 'IDENTITY' | 'DEED' | 'AUTHORIZATION' | 'LEASE' | 'FIRE' | 'SECURITY';
type Documents = Partial<Record<DocumentKind, Asset[]>>;

const profilePath = '/me/owner-verification';
const statusLabels = {
  NOT_SUBMITTED: 'Chưa gửi yêu cầu', PENDING: 'Đang chờ admin duyệt',
  VERIFIED: 'Đã xác minh', REJECTED: 'Cần bổ sung hồ sơ',
};
const applicantOptions: [ApplicantType, string][] = [
  ['OWNER', 'Chủ sở hữu'], ['AUTHORIZED', 'Được chủ nhà ủy quyền'], ['SUBLESSOR', 'Thuê lại và được phép cho thuê tiếp'],
];
const identityOptions: [IdentityMethod, string][] = [
  ['REDACTED_ID', 'Tải ảnh CCCD đã che số và mã QR'],
  ['IN_PERSON_ID', 'Admin sẽ đối chiếu CCCD bản gốc trực tiếp'],
  ['IN_PERSON_VNEID', 'Admin sẽ đối chiếu VNeID mức 2 trực tiếp'],
];
const documentLabels: Record<DocumentKind, string> = {
  IDENTITY: 'CCCD đã che thông tin', DEED: 'Giấy chứng nhận sở hữu',
  AUTHORIZATION: 'Giấy ủy quyền cho thuê', LEASE: 'Hợp đồng thuê cho phép cho thuê lại',
  FIRE: 'Biên bản PCCC (không bắt buộc)', SECURITY: 'Giấy tờ an ninh, trật tự (không bắt buộc)',
};

function Choice<T extends string>({ label, value, selected, onPress }: { label: string; value: T; selected: T; onPress: (value: T) => void }) {
  const active = value === selected;
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected: active }} onPress={() => onPress(value)} style={[styles.choice, active && styles.choiceActive]}>
    <View style={[styles.radio, active && styles.radioActive]}>{active ? <View style={styles.radioDot} /> : null}</View>
    <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{label}</Text>
  </Pressable>;
}

export function OwnerVerificationScreen({ token, onBack, onExpired }: { token: string; onBack: () => void; onExpired: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [applicantType, setApplicantType] = useState<ApplicantType>('OWNER');
  const [identityMethod, setIdentityMethod] = useState<IdentityMethod>('REDACTED_ID');
  const [residenceSupport, setResidenceSupport] = useState<ResidenceSupport>('UNKNOWN');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [redactionConfirmed, setRedactionConfirmed] = useState(false);
  const [documents, setDocuments] = useState<Documents>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const mounted = useRef(false);

  const run = useCallback(async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true; setBusy(true); setError('');
    try { await action(); }
    catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'Vui lòng thử lại.');
    } finally { running.current = false; if (mounted.current) setBusy(false); }
  }, [onExpired]);

  const load = useCallback(() => run(async () => {
    const saved = await request<Profile>(profilePath, { headers: { Authorization: 'Bearer ' + token } });
    if (mounted.current) setProfile(saved);
  }), [run, token]);

  useEffect(() => { mounted.current = true; load(); return () => { mounted.current = false; }; }, [load]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (!running.current) onBack(); return true; });
    return () => sub.remove();
  }, [onBack]);

  const requiredKinds: DocumentKind[] = applicantType === 'OWNER'
    ? ['DEED'] : applicantType === 'AUTHORIZED' ? ['DEED', 'AUTHORIZATION'] : ['LEASE'];
  if (identityMethod === 'REDACTED_ID') requiredKinds.push('IDENTITY');

  async function chooseDocuments(kind: DocumentKind) {
    try {
      const max = kind === 'IDENTITY' ? 2 : 5;
      const existingCount = documents[kind]?.length ?? 0;
      const remaining = max - existingCount;
      if (remaining <= 0) { setError(`Loại tài liệu này đã đủ ${max} ảnh.`); return; }
      // Ảnh điện thoại thường lớn hơn giới hạn 4096 px / 8 MP của backend, nên thu nhỏ trước khi gửi.
      const result = await launchImageLibrary({ mediaType: 'photo', selectionLimit: remaining, assetRepresentationMode: 'compatible', restrictMimeTypes: ['image/jpeg', 'image/png'], maxWidth: 2048, maxHeight: 2048, quality: 0.8 });
      if (result.didCancel) return;
      if (result.errorCode || !result.assets?.length) throw new Error('Không đọc được ảnh. Vui lòng chọn lại.');
      const files = result.assets;
      for (const file of files) {
        if (!file.uri || (file.type !== 'image/jpeg' && file.type !== 'image/png')) throw new Error('Chỉ nhận ảnh JPEG hoặc PNG.');
        if (file.fileSize !== undefined && file.fileSize > 5 * 1024 * 1024) throw new Error('Mỗi ảnh tối đa 5 MB.');
      }
      setDocuments(current => ({ ...current, [kind]: [...(current[kind] || []), ...files].slice(0, max) }));
      setError('');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Không chọn được ảnh.'); }
  }

  function removeDocument(kind: DocumentKind, index: number) {
    setDocuments(current => ({ ...current, [kind]: current[kind]?.filter((_, i) => i !== index) }));
  }

  function submit() {
    if (!address.trim() || !note.trim()) { setError('Nhập địa chỉ căn nhà và mô tả ngắn về quyền cho thuê.'); return; }
    if (!redactionConfirmed) { setError('Xác nhận đã che số CCCD, mã QR và chỉ tải giấy tờ cần thiết.'); return; }
    const missing = requiredKinds.find(kind => !documents[kind]?.length);
    if (missing) { setError('Vui lòng tải lên: ' + documentLabels[missing] + '.'); return; }
    const allowed = new Set<DocumentKind>([...requiredKinds, 'FIRE', 'SECURITY']);
    const acceptedFiles = Object.entries(documents).filter(([kind]) => allowed.has(kind as DocumentKind)).flatMap(([, files]) => files || []);
    const count = acceptedFiles.length;
    if (count > 8) { setError('Tối đa 8 ảnh cho một hồ sơ.'); return; }
    const totalBytes = acceptedFiles.reduce((sum, file) => sum + (file.fileSize || 0), 0);
    if (totalBytes > 12 * 1024 * 1024) { setError('Tổng dung lượng ảnh tối đa 12 MB.'); return; }

    run(async () => {
      const body = new FormData();
      body.append('applicantType', applicantType);
      body.append('identityMethod', identityMethod);
      body.append('residenceSupport', residenceSupport);
      body.append('address', address.trim());
      body.append('note', note.trim());
      body.append('redactionConfirmed', 'true');
      for (const [kind, files] of Object.entries(documents) as [DocumentKind, Asset[]][]) {
        if (!allowed.has(kind)) continue;
        for (const [index, file] of files.entries()) {
          if (__DEV__) {
            console.warn('[Verification doc]', kind, index, {
              uri: file.uri,
              type: file.type,
              fileName: file.fileName,
              fileSize: file.fileSize,
            });
          }
          body.append(kind, { uri: file.uri!, type: file.type!, name: file.fileName || `${kind.toLowerCase()}-${index + 1}.jpg` } as unknown as Blob);
        }
      }
      const saved = await request<Profile>(profilePath, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body });
      if (mounted.current) { setProfile(saved); setDocuments({}); setNote(''); }
    });
  }

  function resetForm() {
    setApplicantType('OWNER'); setIdentityMethod('REDACTED_ID'); setResidenceSupport('UNKNOWN');
    setAddress(''); setNote(''); setDocuments({}); setRedactionConfirmed(false); setError('');
  }

  const canSubmit = profile?.status === 'NOT_SUBMITTED' || profile?.status === 'REJECTED';
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <ActionButton label="Quay lại tài khoản" onPress={onBack} disabled={busy} secondary />
    <Text accessibilityRole="header" style={styles.title}>Xác minh chủ nhà</Text>
    {busy ? <ActivityIndicator color={colors.green} /> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {error && !profile ? <ActionButton label="Tải lại hồ sơ" onPress={load} disabled={busy} secondary /> : null}
    {!profile && !error ? <Text style={styles.copy}>Đang tải hồ sơ…</Text> : null}
    {profile && !canSubmit ? <View style={styles.card}>
      <Text style={styles.status}>{profile.status === 'PENDING' ? '◷' : profile.status === 'VERIFIED' ? '✓' : '!'}</Text>
      <Text style={styles.heading}>{statusLabels[profile.status]}</Text>
      <Text style={styles.copy}>{profile.status === 'PENDING'
        ? 'Admin đang đối chiếu danh tính và giấy tờ chứng minh quyền cho thuê.'
        : profile.status === 'VERIFIED' ? 'Hồ sơ của bạn đã được xác minh.' : profile.rejectionReason || 'Bạn có thể bổ sung hồ sơ và gửi lại.'}</Text>
      <ActionButton label="Tải lại trạng thái" onPress={load} disabled={busy} secondary />
    </View> : null}
    {profile && canSubmit ? <View style={styles.form}>
      {profile.status === 'REJECTED' ? <View style={styles.rejection}><Text style={styles.rejectionTitle}>Hồ sơ cần bổ sung</Text><Text style={styles.copy}>{profile.rejectionReason || 'Vui lòng kiểm tra và gửi lại minh chứng.'}</Text></View> : null}
      <Text style={styles.section}>Bạn cho thuê với tư cách nào?</Text>
      {applicantOptions.map(([value, label]) => <Choice key={value} value={value} label={label} selected={applicantType} onPress={setApplicantType} />)}
      <Text style={styles.section}>Xác minh danh tính</Text>
      {identityOptions.map(([value, label]) => <Choice key={value} value={value} label={label} selected={identityMethod} onPress={setIdentityMethod} />)}
      <Text style={styles.section}>Địa chỉ nhà/phòng cho thuê</Text>
      <TextInput accessibilityLabel="Địa chỉ nhà/phòng cho thuê" value={address} onChangeText={setAddress} maxLength={250} placeholder="Số nhà, đường, phường/xã, tỉnh/thành" style={styles.input} editable={!busy} />
      <Text style={styles.section}>Minh chứng cần nộp</Text>
      <Text style={styles.copy}>Tải trang có tên chủ thể, địa chỉ và nội dung chứng minh quyền cho thuê. Tối đa 5 ảnh mỗi loại (CCCD tối đa 2 ảnh), 5 MB mỗi ảnh và 8 ảnh cho cả hồ sơ.</Text>
      {requiredKinds.map(kind => <DocumentPicker key={kind} kind={kind} files={documents[kind] || []} busy={busy} onChoose={chooseDocuments} onRemove={removeDocument} required />)}
      {(['FIRE', 'SECURITY'] as DocumentKind[]).map(kind => <DocumentPicker key={kind} kind={kind} files={documents[kind] || []} busy={busy} onChoose={chooseDocuments} onRemove={removeDocument} />)}
      <Text style={styles.section}>Thông tin bổ sung</Text>
      <Text style={styles.label}>Tình trạng hỗ trợ đăng ký tạm trú</Text>
      <View style={styles.inlineChoices}>
        {([['UNKNOWN', 'Chưa rõ'], ['SUPPORTED', 'Có'], ['UNSUPPORTED', 'Không']] as [ResidenceSupport, string][]).map(([value, label]) => <Pressable key={value} onPress={() => setResidenceSupport(value)} style={[styles.smallChoice, residenceSupport === value && styles.smallChoiceActive]}><Text style={[styles.smallChoiceText, residenceSupport === value && styles.smallChoiceTextActive]}>{label}</Text></Pressable>)}
      </View>
      <TextInput accessibilityLabel="Ghi chú về quyền cho thuê" value={note} onChangeText={setNote} maxLength={500} multiline placeholder="Mô tả ngắn quyền quản lý/cho thuê tại địa chỉ trên" style={[styles.input, styles.note]} editable={!busy} />
      <View style={styles.consent}><Switch value={redactionConfirmed} onValueChange={setRedactionConfirmed} trackColor={{ true: colors.green }} /><Text style={styles.consentText}>Tôi đã che số CCCD/mã QR, chỉ gửi giấy tờ cần thiết và đồng ý cho admin xem để xác minh.</Text></View>
      <Text style={styles.privacy}>Tài liệu được mã hóa khi lưu, chỉ admin được xem và sẽ bị xóa sau khi xử lý hồ sơ.</Text>
      <ActionButton label="Gửi hồ sơ xác minh" onPress={submit} disabled={busy} />
      {profile.status === 'REJECTED' ? <ActionButton label="Xóa nội dung đang nhập" onPress={resetForm} disabled={busy} secondary /> : null}
    </View> : null}
  </ScrollView>;
}

function DocumentPicker({ kind, files, busy, required, onChoose, onRemove }: { kind: DocumentKind; files: Asset[]; busy: boolean; required?: boolean; onChoose: (kind: DocumentKind) => void; onRemove: (kind: DocumentKind, index: number) => void }) {
  const max = kind === 'IDENTITY' ? 2 : 5;
  return <View style={styles.documentCard}>
    <View style={styles.docHead}><View style={styles.docText}><Text style={styles.docTitle}>{documentLabels[kind]}</Text><Text style={styles.docRequired}>{required ? 'Bắt buộc' : 'Không bắt buộc'} · {files.length}/{max} ảnh</Text></View><Pressable accessibilityRole="button" disabled={busy || files.length >= max} onPress={() => onChoose(kind)} style={[styles.pick, (busy || files.length >= max) && styles.pickDisabled]}><Text style={styles.pickText}>{files.length ? 'Thêm ảnh' : 'Chọn ảnh'}</Text></Pressable></View>
    {files.length ? <View style={styles.previews}>{files.map((file, index) => <View key={file.uri || String(index)} style={styles.previewWrap}><Image source={{ uri: file.uri }} style={styles.preview as import('react-native').ImageStyle} /><Pressable accessibilityRole="button" accessibilityLabel="Bỏ ảnh" onPress={() => onRemove(kind, index)} style={styles.remove}><Text style={styles.removeText}>×</Text></Pressable></View>)}</View> : null}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper }, content: { padding: 22, gap: 12, paddingBottom: 36 },
  title: { color: colors.ink, fontSize: 27, fontWeight: '800', marginTop: 4 }, section: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 10, marginBottom: 2 },
  heading: { color: colors.ink, fontSize: 19, fontWeight: '800' }, copy: { color: colors.muted, fontSize: 13, lineHeight: 19 }, status: { color: colors.green, fontSize: 23, fontWeight: '800' },
  card: { borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 10 }, form: { gap: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13, borderRadius: 13, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  choiceActive: { borderColor: colors.green, backgroundColor: colors.greenSoft }, radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: colors.green }, radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.green }, choiceText: { flex: 1, color: colors.ink, fontSize: 13, lineHeight: 18 }, choiceTextActive: { fontWeight: '700' },
  input: { minHeight: 48, borderColor: colors.line, borderWidth: 1, borderRadius: 12, backgroundColor: colors.white, paddingHorizontal: 13, paddingVertical: 12, color: colors.ink },
  note: { minHeight: 88, textAlignVertical: 'top' }, label: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 4 },
   documentCard: { borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, padding: 13, gap: 11 }, docHead: { flexDirection: 'row', alignItems: 'center', gap: 10 }, docText: { flex: 1 }, docTitle: { color: colors.ink, fontSize: 13, fontWeight: '700' }, docRequired: { color: colors.muted, fontSize: 11, marginTop: 3 },
  pick: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.greenSoft }, pickDisabled: { opacity: 0.45 }, pickText: { color: colors.green, fontSize: 12, fontWeight: '800' }, previews: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, previewWrap: { position: 'relative' }, preview: { width: 72, height: 72, borderRadius: 10, backgroundColor: colors.greenSoft }, remove: { position: 'absolute', top: -5, right: -5, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#B33D35' }, removeText: { color: colors.white, fontSize: 18, lineHeight: 20 },
  inlineChoices: { flexDirection: 'row', gap: 7 }, smallChoice: { borderWidth: 1, borderColor: colors.line, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.white }, smallChoiceActive: { borderColor: colors.green, backgroundColor: colors.greenSoft }, smallChoiceText: { color: colors.muted, fontSize: 12, fontWeight: '600' }, smallChoiceTextActive: { color: colors.green },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }, consentText: { flex: 1, color: colors.ink, fontSize: 12, lineHeight: 18 }, privacy: { color: colors.muted, fontSize: 11, lineHeight: 16, marginVertical: 2 },
  rejection: { borderRadius: 13, padding: 13, backgroundColor: '#FFF1EE', gap: 5 }, rejectionTitle: { color: '#A53E35', fontWeight: '800', fontSize: 14 }, error: { color: '#B33D35', fontSize: 13, lineHeight: 19 },
});
