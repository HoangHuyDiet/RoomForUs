import { useEffect, useState } from 'react'
import { LayoutDashboard, Building2, Flag, BadgeCheck, Users, History } from 'lucide-react'

export const nav = {
  overview: ['Tổng quan', LayoutDashboard],
  listings: ['Tin đăng', Building2],
  reports: ['Báo cáo', Flag],
  verifications: ['Xác minh', BadgeCheck],
  users: ['Tài khoản', Users],
  audit: ['Nhật ký', History],
} as const
export type Tab = keyof typeof nav
export type Resource = Exclude<Tab, 'overview' | 'audit'>
export type Section = Exclude<Tab, 'overview'>
export type Target = { tab: Resource; id: string }
export type Session = { id: string; name: string; accessToken: string }
export type Day = { day: string; listings: number; accounts: number }
export type Overview = {
  days: Day[]
  published: number
  accounts: number
  requests: number
  contracts: number
  reports: number
  verifications: number
}
export type Row = {
  id: string
  created_at: string
  status: string
  title: string
  owner: string
  owner_id: string
  address: string
  cover?: string
  monthly_rent: number
  description: string
  reason: string
  name: string
  email: string
  role: string
  listings: number
  note: string
  listing_id: string
  listing_status: string
  processed_by: string
  processed_at: string
  reporter: string
  subject: string
  action: string
  actor: string
  actor_id: string
  resource: Resource
  resource_id: string
  previous_status: string
  next_status: string
}
export type Evidence = { id: string; kind: string; page_number: number }
export type Detail = Row & {
  submission_id?: string
  applicant_type?: string
  identity_method?: string
  residence_support?: string
  property_address?: string
  submitted_at?: string
  identity_checked?: boolean
  rights_checked?: boolean
  documents?: Evidence[]
  photos: string[]
  area_m2: number
  max_occupants: number
  available_spots: number | null
  furnished: boolean
  pets_allowed: boolean
  audit: Row[]
  reports: Row[]
  rooms: Row[]
  history: { changed_at: string; status: string }[]
}
export type Page = { items: Row[]; more: boolean }
export type Jump = (tab: Tab, query?: string, status?: string) => void
export type Inspect = (target: Target) => void
export const labels: Record<string, string> = {
  PUBLISHED: 'Công khai',
  DRAFT: 'Bản nháp',
  CLOSED: 'Đã đóng',
  PENDING: 'Chờ xử lý',
  RESOLVED: 'Đã xử lý',
  DISMISSED: 'Đã bác',
  VERIFIED: 'Đã xác minh',
  REJECTED: 'Từ chối',
  ACTIVE: 'Hoạt động',
  LOCKED: 'Đã khóa',
  ADMIN: 'Quản trị viên',
  USER: 'Người dùng',
  WRONG_INFO: 'Sai thông tin',
  SCAM: 'Nghi lừa đảo',
  UNAVAILABLE: 'Đã cho thuê',
  DUPLICATE: 'Tin trùng lặp',
  OTHER: 'Khác',
  REMOVE_LISTING: 'Gỡ tin',
  RESOLVE_REPORT: 'Xác nhận báo cáo',
  DISMISS_REPORT: 'Bác báo cáo',
  VERIFY_OWNER: 'Duyệt xác minh',
  REJECT_OWNER: 'Từ chối xác minh',
  LOCK_USER: 'Khóa tài khoản',
  UNLOCK_USER: 'Mở khóa',
}
export const statuses = {
  listings: ['PUBLISHED', 'DRAFT', 'CLOSED'],
  reports: ['PENDING', 'RESOLVED', 'DISMISSED'],
  verifications: ['PENDING', 'VERIFIED', 'REJECTED'],
  users: ['ACTIVE', 'LOCKED'],
  audit: [
    'REMOVE_LISTING',
    'RESOLVE_REPORT',
    'DISMISS_REPORT',
    'VERIFY_OWNER',
    'REJECT_OWNER',
    'LOCK_USER',
    'UNLOCK_USER',
  ],
}
export const num = (n: number) => n.toLocaleString('vi-VN')
export const time = (v: string) =>
  v
    ? new Date(v).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '—'
export const initials = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
export function imageUrl(url?: string) {
  if (!url) return
  try {
    const parsed = new URL(url, location.origin)
    if (/^\/api\/v1\/listing-images\/[\da-f-]{36}$/i.test(parsed.pathname)) return parsed.pathname
    if (parsed.protocol === 'https:') return parsed.href
  } catch {
    return
  }
}
export type Api = <T>(path: string, opts?: RequestInit) => Promise<T>
export function makeApi(token: string, expired: () => void): Api {
  return async function request<T>(path: string, opts: RequestInit = {}) {
    const abort = new AbortController()
    const timeout = setTimeout(() => abort.abort(), 15000)
    const cancel = () => abort.abort()
    opts.signal?.addEventListener('abort', cancel)
    try {
      const response = await fetch('/api/v1/admin/' + path, {
        ...opts,
        signal: abort.signal,
        cache: 'no-store',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'Accept-Language': 'vi',
          ...(token && { Authorization: 'Bearer ' + token }),
        },
      })
      if (token && response.status === 401 && !abort.signal.aborted) expired()
      if (response.status === 401)
        throw Error(token ? 'Phiên đã hết hạn.' : 'Email, mật khẩu hoặc quyền quản trị không hợp lệ.')
      if (response.ok && response.headers.get('content-type')?.split(';')[0] === 'image/jpeg') {
        return (await response.blob()) as T
      }
      const body = await response.json()
      if (!response.ok) throw Error(body.message || 'Yêu cầu không thành công.')
      return body.data as T
    } catch (error) {
      if (abort.signal.aborted) throw Error('Hết thời gian chờ. Hãy tải lại để kiểm tra trạng thái.')
      if (error instanceof TypeError || error instanceof SyntaxError)
        throw Error('Không kết nối được máy chủ. Hãy thử lại.')
      throw error
    } finally {
      clearTimeout(timeout)
      opts.signal?.removeEventListener('abort', cancel)
    }
  }
}
export function useData<T>(api: Api, path: string, revision: number): { data?: T; error?: string } {
  const [state, set] = useState<{ key: string; data?: T; error?: string }>({ key: '' })
  const key = path + '#' + revision
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    api<T>(path, { signal })
      .then((data) => {
        if (!signal.aborted) set({ key, data })
      })
      .catch((error) => {
        if (!signal.aborted) set({ key, error: error.message })
      })
    return () => controller.abort()
  }, [api, path, key])
  return state.key === key ? state : {}
}
