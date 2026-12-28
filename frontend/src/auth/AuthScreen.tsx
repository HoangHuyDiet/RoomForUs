import { Icon, type IconName, Segments } from '../ui/Controls';
import { colors } from '../ui/colors';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { TextInputProps } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { authApi, AuthApiError } from './api';
import { authSessionStorage } from './sessionStorage';
import type { User } from './api';
import OwnerListingsScreen from '../listings/OwnerListingsScreen';
import SentViewingRequestsScreen from '../listings/SentViewingRequestsScreen';
import { OwnerVerificationScreen } from './OwnerVerificationScreen';
import { TenantRentals } from '../feedback/TenantRentals';
import PaymentHistoryScreen from '../payments/PaymentHistoryScreen';

type Session = { token: string; user: User };

function AccountLink({ icon, label, busy, onPress }: {
  icon:IconName;label:string;busy:boolean;onPress:()=>void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    onPress={onPress} disabled={busy} style={[styles.menuItem, busy && styles.disabled]}>
    <Icon name={icon} size={18} />
    <Text style={styles.menuText}>{label}</Text>
    <Icon name="next" size={16} color={colors.muted} />
  </Pressable>;
}

function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={styles.input}
        {...props}
      />
    </View>
  );
}

function PrimaryAction({
  label,
  busy,
  onPress,
}: {
  label: string;
  busy: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={[styles.action, busy && styles.disabled]}
    >
      {busy ? (
        <ActivityIndicator color={colors.white} />
      ) : (
        <Text style={styles.actionText}>{label}</Text>
      )}
    </Pressable>
  );
}

export default function AuthScreen({
  sessionToken,
  onSessionTokenChange,
  externalNotice,
  onExplore,
  showOwnerEntry = true,
  initialShowSentRequests = false,
  onConsumedSentRequests,
}: {
  sessionToken?: string | null;
  onSessionTokenChange?: (token: string | null) => void;
  externalNotice?: string;
  onExplore?: () => void;
  showOwnerEntry?: boolean;
  initialShowSentRequests?: boolean;
  onConsumedSentRequests?: () => void;
}) {
  const [registering, setRegistering] = useState(false);
  const [forgotStep, setForgotStep] = useState<'request' | 'confirm' | null>(
    null,
  );
  const [resetCode, setResetCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [registerQr, setRegisterQr] = useState<{ uri: string; base64: string } | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [passwordChange, setPasswordChange] = useState<{ code: string; next: string; repeat: string; codeSent: boolean } | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [showListings, setShowListings] = useState(false);
  const [showSentRequests, setShowSentRequests] = useState(
    initialShowSentRequests,
  );
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [showVerification, setShowVerification] = useState(false);
  const [showRentals, setShowRentals] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const inFlight = useRef(false);

  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [restoreState, setRestoreState] = useState<'loading' | 'failed' | 'ready'>('loading');
  const mounted = useRef(false);
  const activeSession = useRef<Session | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    activeSession.current = session;
    return () => { activeSession.current = null; };
  }, [session]);

  useEffect(() => {
    if (initialShowSentRequests) {
      setShowListings(false);
      setShowSentRequests(true);
      onConsumedSentRequests?.();
    }
  }, [initialShowSentRequests, onConsumedSentRequests]);

  const clearSession = useCallback(() => {
    if (!mounted.current) return;
    authSessionStorage.clear().catch(() => undefined);
    setSession(null);
    setPasswordChange(null);
    setShowListings(false);
    setShowSentRequests(false);
    setPhoneDraft(null);
    setShowVerification(false);
    setShowRentals(false);
    setShowPayments(false);
    setRestoreState('ready');
    onSessionTokenChange?.(null);
  }, [onSessionTokenChange]);

  useEffect(() => {
    if (session) {
      if (sessionToken !== undefined && sessionToken !== session.token) {
        inFlight.current = false;
        setBusy(false);
        setSession(null);
        setPasswordChange(null);
        setShowListings(false);
        setShowSentRequests(false);
        setShowVerification(false);
        setShowRentals(false);
        setShowPayments(false);
      }
      return;
    }
    let active = true;
    async function restore(): Promise<Session | undefined> {
      setRestoreState('loading');
      const token = sessionToken ?? await authSessionStorage.getToken();
      if (!active || !token) return;
      try {
        return { token, user: await authApi.me(token) };
      } catch (failure) {
        if (!active) return;
        if (!(failure instanceof AuthApiError && failure.status === 401)) throw failure;
        const storedToken = await authSessionStorage.getToken();
        if (active && storedToken === token) clearSession();
      }
    }
    restore().then(
      restored => {
        if (!active) return;
        setRestoreState('ready');
        if (restored) {
          setSession(restored);
          if (!sessionToken) onSessionTokenChange?.(restored.token);
        }
      },
      () => { if (active) setRestoreState('failed'); },
    );
    return () => { active = false; };
  }, [sessionToken, session, restoreAttempt, clearSession, onSessionTokenChange]);

  function changeMode(next: boolean) {
    setRegistering(next);
    setForgotStep(null);
    setResetCode('');
    setPassword('');
    setConfirmation('');
    setShowPassword(false);
    setRegisterQr(null);
    setError('');
    setNotice('');
  }

  function openForgotPassword() {
    setRegistering(false);
    setForgotStep('request');
    setResetCode('');
    setPassword('');
    setConfirmation('');
    setShowPassword(false);
    setRegisterQr(null);
    setError('');
    setNotice('');
  }

  async function requestResetCode() {
    if (inFlight.current) {
      return;
    }
    setError('');
    setNotice('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Vui lòng nhập email hợp lệ để nhận mã khôi phục.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      await authApi.forgotPassword(trimmedEmail);
      if (!mounted.current) return;
      setForgotStep('confirm');
      setNotice(
        'Nếu email đã được đăng ký, mã khôi phục 6 chữ số đã được gửi tới hộp thư của bạn.',
      );
    } catch (failure) {
      if (!mounted.current) return;
      setError(
        failure instanceof Error ? failure.message : 'Vui lòng thử lại.',
      );
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function submitResetPassword() {
    if (inFlight.current) {
      return;
    }
    setError('');
    setNotice('');
    const trimmedEmail = email.trim();
    const trimmedCode = resetCode.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Vui lòng nhập email hợp lệ.');
      return;
    }
    if (!/^\d{6}$/.test(trimmedCode)) {
      setError('Mã khôi phục phải gồm đúng 6 chữ số.');
      return;
    }
    if (password.length < 8 || password !== confirmation) {
      setError(
        password.length < 8
          ? 'Mật khẩu mới cần ít nhất 8 ký tự.'
          : 'Hai mật khẩu chưa khớp.',
      );
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      await authApi.resetPassword({
        email: trimmedEmail,
        code: trimmedCode,
        newPassword: password,
      });
      if (!mounted.current) return;
      changeMode(false);
      setNotice(
        'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.',
      );
    } catch (failure) {
      if (!mounted.current) return;
      setError(
        failure instanceof Error ? failure.message : 'Vui lòng thử lại.',
      );
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function submit() {
    if (inFlight.current) {
      return;
    }
    setError('');
    setNotice('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password || (registering && !fullName.trim())) {
      setError('Vui lòng nhập đầy đủ thông tin.');
      return;
    }
    if (registering && (password.length < 8 || password !== confirmation)) {
      setError(
        password.length < 8
          ? 'Mật khẩu cần ít nhất 8 ký tự.'
          : 'Hai mật khẩu chưa khớp.',
      );
      return;
    }

    inFlight.current = true;
    setBusy(true);
    try {
      const credentials = { email: trimmedEmail, password };
      if (registering) {
        await authApi.register({
          ...credentials,
          fullName: fullName.trim(),
          paymentQrBase64: registerQr?.base64,
        });
        setRegisterQr(null);
        changeMode(false);
        setNotice('Tạo tài khoản thành công. Bạn có thể đăng nhập ngay.');
      } else {
        const { accessToken } = await authApi.login(credentials);
        if (!mounted.current) return;
        const user = await authApi.me(accessToken);
        if (!mounted.current) return;
        await authSessionStorage.saveToken(accessToken);
        if (!mounted.current) return;
        setSession({ token: accessToken, user });
        onSessionTokenChange?.(accessToken);
        setPassword('');
        setShowPassword(false);
      }
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Vui lòng thử lại.',
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function refreshProfile(phone?: string) {
    if (!session || inFlight.current) {
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const user = phone === undefined
        ? await authApi.me(session.token)
        : await authApi.updatePhone(session.token, phone);
      if (activeSession.current !== session) return;
      setSession({ ...session, user });
      setPhoneDraft(null);
      if (phone !== undefined) setNotice('Đã lưu số điện thoại.');
    } catch (failure) {
      if (activeSession.current !== session) return;
      if (failure instanceof AuthApiError && failure.status === 401) {
        clearSession();
      }
      setError(
        failure instanceof Error ? failure.message : 'Vui lòng thử lại.',
      );
    } finally {
      if (activeSession.current === session) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  function savePhone() {
    const phone = (phoneDraft ?? '').trim();
    if (!/^\+?[0-9]{9,15}$/.test(phone)) {
      setNotice('');
      setError('Nhập số điện thoại từ 9 đến 15 chữ số, có thể bắt đầu bằng dấu +.');
      return;
    }
    refreshProfile(phone);
  }

  async function requestPasswordChangeCode() {
    if (!session || !passwordChange || inFlight.current) return;
    setError('');
    setNotice('');
    inFlight.current = true;
    setBusy(true);
    try {
      await authApi.requestPasswordChangeCode(session.token);
      if (activeSession.current !== session) return;
      setPasswordChange({ ...passwordChange, codeSent: true });
      setNotice('Nếu email tài khoản nhận được thư, hãy nhập mã 6 chữ số để tiếp tục.');
    } catch (failure) {
      if (activeSession.current !== session) return;
      setError(failure instanceof Error ? failure.message : 'Không gửi được mã. Vui lòng thử lại.');
    } finally {
      if (activeSession.current === session) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  async function savePassword() {
    if (!session || !passwordChange || inFlight.current) return;
    setNotice('');
    setError('');
    if (!passwordChange.codeSent || !/^\d{6}$/.test(passwordChange.code.trim())) {
      setError('Nhập mã xác thực gồm đúng 6 chữ số.');
      return;
    }
    if (passwordChange.next.trim().length < 8
        || passwordChange.next !== passwordChange.repeat) {
      setError('Mật khẩu mới cần ít nhất 8 ký tự và hai ô mật khẩu phải khớp.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      await authApi.changePasswordWithCode(session.token, passwordChange.code.trim(), passwordChange.next);
      if (activeSession.current !== session) return;
      setPasswordChange(null);
      setNotice('Đã đổi mật khẩu.');
    } catch (failure) {
      if (activeSession.current !== session) return;
      if (failure instanceof AuthApiError && failure.status === 401) clearSession();
      setError(failure instanceof Error ? failure.message : 'Vui lòng thử lại.');
    } finally {
      if (activeSession.current === session) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  async function pickRegisterQr() {
    if (inFlight.current) return;
    setError('');
    try {
      const picked = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        includeBase64: true,
        maxWidth: 1200,
        maxHeight: 1200,
        quality: 0.9,
      });
      if (picked.didCancel) return;
      const asset = picked.assets?.[0];
      if (!asset?.uri || !asset.base64) {
        setError('Không đọc được ảnh mã QR. Vui lòng chọn ảnh PNG hoặc JPEG hợp lệ.');
        return;
      }
      setRegisterQr({ uri: asset.uri, base64: asset.base64 });
    } catch {
      setError('Không mở được thư viện ảnh.');
    }
  }

  async function uploadProfileQr() {
    if (!session || inFlight.current) return;
    setError('');
    setNotice('');
    try {
      const picked = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        maxWidth: 1200,
        maxHeight: 1200,
        quality: 0.9,
      });
      if (picked.didCancel) return;
      const asset = picked.assets?.[0];
      if (!asset?.uri) {
        setError('Không đọc được ảnh mã QR. Vui lòng chọn ảnh PNG hoặc JPEG hợp lệ.');
        return;
      }
      inFlight.current = true;
      setBusy(true);
      const updated = await authApi.uploadPaymentQr(session.token, {
        uri: asset.uri,
        type: asset.type || 'image/jpeg',
        name: asset.fileName || 'payment-qr.jpg',
      });
      if (!mounted.current) return;
      setSession({ token: session.token, user: updated });
      setNotice('Đã cập nhật mã QR nhận tiền.');
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof AuthApiError && failure.status === 401) {
        expireSession();
      } else {
        setError(failure instanceof Error ? failure.message : 'Không tải lên được mã QR.');
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function deleteProfileQr() {
    if (!session || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await authApi.removePaymentQr(session.token);
      if (!mounted.current) return;
      setSession({ token: session.token, user: updated });
      setNotice('Đã xóa mã QR nhận tiền.');
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof AuthApiError && failure.status === 401) {
        expireSession();
      } else {
        setError(failure instanceof Error ? failure.message : 'Không xóa được mã QR.');
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function signOut() {
    clearSession();
    setEmail('');
    setFullName('');
    changeMode(false);
  }

  const expireSession = useCallback(() => {
    if (!session || activeSession.current !== session) return;
    clearSession();
    setError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  }, [clearSession, session]);

  if (restoreState !== 'ready') {
    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.restoreContent}
      >
        <Text style={styles.eyebrow}>TÀI KHOẢN CỦA BẠN</Text>
        <Text accessibilityRole="header" style={styles.restoreTitle}>
          Tài khoản
        </Text>
        <Text style={styles.restoreSub}>
          Đăng nhập để quản lý tin đăng và yêu cầu xem phòng.
        </Text>
        {restoreState === 'loading' ? (
          <View style={styles.restoreBox}>
            <ActivityIndicator
              accessibilityLabel="Đang tải tài khoản"
              color={colors.green}
            />
          </View>
        ) : (
          <View style={styles.restoreBox}>
            <Text style={styles.restoreGlyph}>◯</Text>
            <Text style={styles.restoreHeading}>Chưa tải được tài khoản</Text>
            <Text accessibilityRole="alert" style={styles.restoreText}>
              Chưa tải được tài khoản. Kiểm tra kết nối rồi thử lại.
            </Text>
            <View style={styles.restoreActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đăng nhập"
                onPress={() => {
                  clearSession();
                  setError('');
                  setNotice('');
                }}
                style={styles.restorePrimary}
              >
                <Text style={styles.restorePrimaryText}>Đăng nhập</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Thử lại"
                onPress={() => setRestoreAttempt(n => n + 1)}
                style={styles.restoreSecondary}
              >
                <Text style={styles.link}>Thử lại</Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>
    );
  }

  if (session && showPayments) {
    return (
      <PaymentHistoryScreen
        key={session.token}
        token={session.token}
        currentUserId={session.user.id}
        onBack={() => setShowPayments(false)}
        onExpired={expireSession}
      />
    );
  }

  if (session && showRentals) {
    return <TenantRentals key={session.token} token={session.token}
      onBack={() => setShowRentals(false)} onExpired={expireSession} />;
  }

  if (session && showVerification) {
    return <OwnerVerificationScreen key={session.token} token={session.token}
      onBack={() => setShowVerification(false)} onExpired={expireSession} />;
  }

  if (session && showSentRequests) {
    return (
      <SentViewingRequestsScreen
        token={session.token}
        onBack={() => setShowSentRequests(false)}
        onExpired={expireSession}
      />
    );
  }

  if (session && showListings) {
    return (
      <OwnerListingsScreen
        token={session.token}
        onBack={() => setShowListings(false)}
        onExpired={expireSession}
      />
    );
  }

  if (session && passwordChange) {
    return (
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" accessibilityLabel="Quay lại tài khoản" onPress={() => setPasswordChange(null)} style={styles.backLink}>
            <Text style={styles.backText}>‹  Tài khoản</Text>
          </Pressable>
          <Text style={styles.eyebrow}>HỒ SƠ VÀ BẢO MẬT</Text>
          <Text accessibilityRole="header" style={styles.title}>Đổi mật khẩu</Text>
          <Text style={styles.description}>Xác minh email trước khi lưu mật khẩu mới.</Text>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}
          <View style={styles.passwordCard}>
            <View style={styles.passwordCardTop}>
              <View style={styles.passwordIcon}><Icon name="key" size={20} /></View>
              <View style={styles.passwordCardCopy}>
                <Text style={styles.passwordTitle}>Bảo vệ tài khoản</Text>
                <Text style={styles.passwordHint}>Mã xác thực chỉ dùng một lần và gửi đến email của bạn.</Text>
              </View>
            </View>
            <View style={styles.passwordStep}>
              <Text style={styles.stepNumber}>1</Text>
              <View style={styles.passwordCardCopy}>
                <Text style={styles.stepTitle}>Gửi mã xác thực</Text>
                <Text style={styles.passwordHint}>{session.user.email}</Text>
              </View>
            </View>
            <PrimaryAction label={passwordChange.codeSent ? 'Gửi lại mã' : 'Gửi mã xác thực'} busy={busy} onPress={requestPasswordChangeCode} />
            {passwordChange.codeSent ? (
              <>
                <View style={[styles.passwordStep, styles.secondStep]}>
                  <Text style={styles.stepNumber}>2</Text>
                  <Text style={styles.stepTitle}>Nhập mã và mật khẩu mới</Text>
                </View>
                <Field label="Mã xác thực" placeholder="Nhập mã 6 chữ số" value={passwordChange.code}
                  onChangeText={code => setPasswordChange({ ...passwordChange, code })}
                  keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" editable={!busy} />
                <Field label="Mật khẩu mới" placeholder="Ít nhất 8 ký tự" value={passwordChange.next}
                  onChangeText={next => setPasswordChange({ ...passwordChange, next })}
                  secureTextEntry autoCapitalize="none" autoComplete="new-password" editable={!busy} />
                <Field label="Nhập lại mật khẩu mới" placeholder="Xác nhận mật khẩu" value={passwordChange.repeat}
                  onChangeText={repeat => setPasswordChange({ ...passwordChange, repeat })}
                  secureTextEntry autoCapitalize="none" editable={!busy} />
                <PrimaryAction label="Lưu mật khẩu mới" busy={busy} onPress={savePassword} />
              </>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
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

        {session ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>
              Tài khoản
            </Text>
            <View style={styles.profile}>
              <View style={styles.avatar}><Text style={styles.link}>{session.user.fullName.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase()}</Text></View>
              <View style={styles.identity}>
              <Text style={styles.name}>{session.user.fullName}</Text>
              <Text style={styles.description}>{session.user.email}</Text>
              </View>
            </View>
            <Text style={styles.section}>Hồ sơ và bảo mật</Text>
            <Field
              label="Số điện thoại"
              placeholder="Nhập số điện thoại"
              keyboardType="phone-pad"
              autoComplete="tel"
              maxLength={16}
              value={phoneDraft ?? session.user.phone ?? ''}
              onChangeText={setPhoneDraft}
              editable={!busy}
            />
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}
            {notice ? <Text accessibilityRole="alert" style={styles.description}>{notice}</Text> : null}
            {phoneDraft !== null ? (
              <PrimaryAction label="Lưu số điện thoại" busy={busy} onPress={savePhone} />
            ) : null}
            <View style={styles.qrCard}>
              <Text style={styles.label}>Mã QR nhận tiền (dành cho chủ phòng)</Text>
              {session.user.paymentQrUrl ? (
                <>
                  <Image
                    accessibilityLabel="Mã QR nhận tiền của tài khoản"
                    source={{ uri: session.user.paymentQrUrl }}
                    style={styles.qrPreview}
                    resizeMode="contain"
                  />
                  <View style={styles.qrActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Đổi mã QR nhận tiền"
                      disabled={busy}
                      onPress={uploadProfileQr}
                      style={[styles.restorePrimary, busy && styles.disabled]}
                    >
                      <Text style={styles.restorePrimaryText}>Đổi mã QR</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Xóa mã QR nhận tiền"
                      disabled={busy}
                      onPress={deleteProfileQr}
                      style={[styles.restoreSecondary, busy && styles.disabled]}
                    >
                      <Text style={styles.link}>Xóa QR</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.qrHint}>
                    Tải ảnh mã QR ngân hàng để tự động đính kèm khi tạo hóa đơn và nhận đặt cọc.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tải mã QR nhận tiền"
                    disabled={busy}
                    onPress={uploadProfileQr}
                    style={[styles.restorePrimary, busy && styles.disabled]}
                  >
                    <Text style={styles.restorePrimaryText}>Tải mã QR nhận tiền</Text>
                  </Pressable>
                </>
              )}
            </View>
            <AccountLink icon="user" label="Làm mới hồ sơ" busy={busy} onPress={() => refreshProfile()} />
            <AccountLink icon="key" label="Đổi mật khẩu" busy={busy}
              onPress={() => setPasswordChange({ code: '', next: '', repeat: '', codeSent: false })} />
            <Text style={styles.section}>Hoạt động của tôi</Text>
            <AccountLink icon="date" label="Yêu cầu đã gửi" busy={busy} onPress={() => setShowSentRequests(true)} />
            <AccountLink icon="doc" label="Hợp đồng của tôi" busy={busy} onPress={() => setShowRentals(true)} />
            <AccountLink icon="pay" label="Lịch sử thanh toán" busy={busy} onPress={() => setShowPayments(true)} />
            <AccountLink icon="shield" label="Xác minh chủ nhà" busy={busy} onPress={() => setShowVerification(true)} />
            {showOwnerEntry ? (
              <AccountLink icon="home" label="Tin của tôi" busy={busy} onPress={() => setShowListings(true)} />
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đăng xuất"
              disabled={busy}
              onPress={signOut}
              style={[styles.secondary,styles.logout]}
            >
              <Text style={styles.logoutText}>Đăng xuất</Text>
            </Pressable>
          </>
        ) : forgotStep ? (
          <>
            <View style={styles.intro}>
              <View style={styles.avatar}><Icon name="key" size={26} /></View>
              <Text accessibilityRole="header" style={styles.title}>
                Quên mật khẩu
              </Text>
              <Text style={styles.description}>
                {forgotStep === 'request'
                  ? 'Nhập email đã đăng ký để nhận mã khôi phục 6 chữ số.'
                  : 'Nhập mã 6 chữ số vừa nhận qua email và đặt mật khẩu mới.'}
              </Text>
            </View>
            <Field
              label="Email"
              placeholder="Nhập email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              keyboardType="email-address"
              maxLength={254}
              editable={!busy}
            />
            {forgotStep === 'confirm' ? (
              <>
                <Field
                  label="Mã khôi phục"
                  placeholder="Nhập 6 chữ số"
                  value={resetCode}
                  onChangeText={setResetCode}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!busy}
                />
                <Field
                  label="Mật khẩu mới"
                  placeholder="Ít nhất 8 ký tự"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete="new-password"
                  editable={!busy}
                />
                <Field
                  label="Xác nhận mật khẩu mới"
                  placeholder="Nhập lại mật khẩu mới"
                  value={confirmation}
                  onChangeText={setConfirmation}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete="new-password"
                  editable={!busy}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.toggle}
                >
                  <Text style={styles.link}>
                    {showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  </Text>
                </Pressable>
              </>
            ) : null}
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}
            {notice ? (
              <Text accessibilityRole="alert" style={styles.notice}>
                {notice}
              </Text>
            ) : null}
            <PrimaryAction
              label={
                forgotStep === 'request'
                  ? 'Gửi mã khôi phục'
                  : 'Đặt lại mật khẩu'
              }
              busy={busy}
              onPress={
                forgotStep === 'request'
                  ? requestResetCode
                  : submitResetPassword
              }
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                forgotStep === 'request'
                  ? 'Đã có mã khôi phục'
                  : 'Gửi lại mã khôi phục'
              }
              disabled={busy}
              style={styles.secondary}
              onPress={() => {
                if (forgotStep === 'request') {
                  setError('');
                  setForgotStep('confirm');
                } else {
                  requestResetCode();
                }
              }}
            >
              <Text style={styles.link}>
                {forgotStep === 'request'
                  ? 'Đã có mã? Nhập mã ngay'
                  : 'Gửi lại mã khôi phục'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại đăng nhập"
              disabled={busy}
              style={styles.secondary}
              onPress={() => changeMode(false)}
            >
              <Text style={styles.link}>Quay lại đăng nhập</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.welcome}>
              <View style={styles.logo}><Icon name="house" size={34} color={colors.white} /></View>
              <Text accessibilityRole="header" style={styles.title}>RoomForUs</Text>
              <Text style={styles.description}>Một căn phòng, một khởi đầu mới.</Text>
            </View>
            <View style={styles.modes}>
              <Segments labels={['Đăng nhập','Đăng ký']} second={registering}
                onChange={value => { if (!busy && value !== registering) changeMode(value); }} />
            </View>
            {registering ? (
              <Field
                label="Họ và tên"
                placeholder="Nhập họ và tên"
                value={fullName}
                onChangeText={setFullName}
                autoComplete="name"
                maxLength={150}
                editable={!busy}
              />
            ) : null}
            <Field
              label="Email"
              placeholder="Nhập email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              keyboardType="email-address"
              maxLength={254}
              editable={!busy}
            />
            <Field
              label="Mật khẩu"
              placeholder={registering ? 'Ít nhất 8 ký tự' : 'Nhập mật khẩu'}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete={registering ? 'new-password' : 'current-password'}
              editable={!busy}
            />
            {registering ? (
              <>
                <Field
                  label="Nhập lại mật khẩu"
                  placeholder="Xác nhận mật khẩu"
                  value={confirmation}
                  onChangeText={setConfirmation}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete="new-password"
                  editable={!busy}
                />
                <View style={styles.qrCard}>
                  <Text style={styles.label}>Mã QR nhận tiền (tùy chọn cho chủ phòng)</Text>
                  {registerQr ? (
                    <>
                      <Image
                        accessibilityLabel="Xem trước mã QR đăng ký"
                        source={{ uri: registerQr.uri }}
                        style={styles.qrPreview}
                        resizeMode="contain"
                      />
                      <View style={styles.qrActions}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Chọn lại ảnh mã QR"
                          disabled={busy}
                          onPress={pickRegisterQr}
                          style={styles.restoreSecondary}
                        >
                          <Text style={styles.link}>Chọn lại</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Xóa ảnh mã QR đã chọn"
                          disabled={busy}
                          onPress={() => setRegisterQr(null)}
                          style={styles.restoreSecondary}
                        >
                          <Text style={styles.link}>Bỏ chọn</Text>
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <>
                      <Text style={styles.qrHint}>
                        Nếu bạn là người cho thuê phòng, có thể tải sẵn mã QR ngân hàng ngay từ lúc tạo tài khoản.
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Chọn ảnh mã QR"
                        disabled={busy}
                        onPress={pickRegisterQr}
                        style={styles.restoreSecondary}
                      >
                        <Text style={styles.link}>Chọn ảnh mã QR</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => setShowPassword(!showPassword)}
              style={styles.toggle}
            >
              <Text style={styles.link}>
                {showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              </Text>
            </Pressable>
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}
            {notice || externalNotice ? (
              <Text accessibilityRole="alert" style={styles.notice}>
                {notice || externalNotice}
              </Text>
            ) : null}
            <PrimaryAction
              label={registering ? 'Đăng ký' : 'Đăng nhập'}
              busy={busy}
              onPress={submit}
            />
            {!registering ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Quên mật khẩu"
                disabled={busy}
                style={styles.secondary}
                onPress={openForgotPassword}
              >
                <Text style={styles.link}>Quên mật khẩu?</Text>
              </Pressable>
            ) : null}
            {onExplore && <Pressable accessibilityRole="button" disabled={busy} style={styles.explore} onPress={onExplore}>
              <Text style={styles.link}>Tiếp tục tìm phòng</Text>
            </Pressable>}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 30,
    flexGrow: 1,
  },
  welcome:{alignItems:'center',paddingVertical:24},
  logo:{height:62,width:62,borderRadius:19,backgroundColor:colors.green,alignItems:'center',justifyContent:'center',marginBottom:14},
  modes:{marginBottom:22},
  identity:{flex:1},
  avatar:{height:54,width:54,borderRadius:27,backgroundColor:colors.greenSoft,justifyContent:'center',alignItems:'center'},
  section:{fontWeight:'700',fontSize:17,color:colors.ink,marginTop:16,marginBottom:12},
  backLink:{paddingVertical:8,marginBottom:18},
  backText:{fontSize:15,fontWeight:'700',color:colors.green},
  passwordCard:{backgroundColor:colors.greenSoft,borderRadius:18,borderWidth:1,borderColor:colors.line,padding:16,marginTop:8,marginBottom:18},
  passwordCardTop:{flexDirection:'row',alignItems:'center',gap:12,marginBottom:18},
  passwordIcon:{width:42,height:42,borderRadius:14,backgroundColor:colors.white,alignItems:'center',justifyContent:'center'},
  passwordCardCopy:{flex:1},
  passwordTitle:{fontSize:18,fontWeight:'800',color:colors.ink},
  passwordHint:{fontSize:13,color:colors.muted,lineHeight:19,marginTop:3},
  passwordStep:{flexDirection:'row',alignItems:'center',gap:10,marginBottom:12},
  secondStep:{marginTop:20},
  stepNumber:{width:25,height:25,borderRadius:13,overflow:'hidden',textAlign:'center',textAlignVertical:'center',backgroundColor:colors.green,color:colors.white,fontWeight:'800',fontSize:13},
  stepTitle:{fontSize:14,fontWeight:'700',color:colors.ink},
  passwordCancel:{minHeight:42,alignItems:'center',justifyContent:'center',marginTop:8},
  passwordCancelText:{fontSize:14,fontWeight:'700',color:colors.muted},
  menuItem:{backgroundColor:colors.white,borderWidth:1,borderColor:colors.line,borderRadius:12,flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:14,minHeight:52,marginBottom:8},
  menuText:{flex:1,color:colors.ink,fontWeight:'600',fontSize:15},
  logout:{backgroundColor:'#FCEAE7',borderRadius:12,marginTop:20},
  logoutText:{fontSize:15,color:colors.error,fontWeight:'700'},
  explore:{backgroundColor:colors.white,minHeight:48,justifyContent:'center',alignItems:'center',borderRadius:12,borderWidth:1,borderColor:colors.line},
  intro: {
    backgroundColor: colors.greenSoft,
    borderRadius: 20,
    padding: 20,
    marginBottom: 28,
  },
  title: { fontSize: 28, lineHeight: 38, fontWeight: '800', color: colors.ink },
  description: {
    color: colors.muted,
    fontSize: 15,
    marginTop: 8,
    lineHeight: 22,
  },
  field: { marginBottom: 16 },
  label: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 8,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    color: colors.ink,
    backgroundColor: colors.white,
    paddingHorizontal: 15,
    fontSize: 16,
  },
  toggle: {
    alignSelf: 'flex-end',
    paddingVertical: 12,
    marginTop: -6,
    marginBottom: 4,
  },
  link: { color: colors.green, fontWeight: '700', fontSize: 14 },
  action: {
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  disabled: { opacity: 0.7 },
  actionText: { color: colors.white, fontSize: 16, fontWeight: '700' },
  secondary: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    marginTop: 10,
  },
  error: { color: colors.error, marginBottom: 12, fontSize: 14 },
  notice: { color: colors.green, marginBottom: 12, fontSize: 14 },
  profile: {
    flexDirection:'row',alignItems:'center',gap:12,marginTop:18,
    padding: 20,
    marginVertical: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  name: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  eyebrow: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  restoreContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 24,
  },
  restoreTitle: {
    color: colors.ink,
    fontSize: 27,
    lineHeight: 34,
    fontWeight: '800',
    marginTop: 8,
  },
  restoreSub: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  restoreBox: {
    flex: 1,
    minHeight: 280,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 12,
  },
  restoreGlyph: { color: colors.green, fontSize: 46, lineHeight: 54 },
  restoreHeading: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  restoreText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  restoreActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  restorePrimary: {
    minHeight: 48,
    minWidth: 128,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restorePrimaryText: { color: colors.white, fontSize: 14, fontWeight: '700' },
  restoreSecondary: {
    minHeight: 48,
    minWidth: 108,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrCard: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    gap: 10,
  },
  qrHint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  qrPreview: {
    width: '100%',
    height: 180,
    borderRadius: 10,
    backgroundColor: colors.paper,
  },
  qrActions: {
    flexDirection: 'row',
    gap: 10,
  },
});
