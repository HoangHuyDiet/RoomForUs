import { VerificationEvidence } from './VerificationEvidence'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Search,
  X,
  Inbox,
  LoaderCircle,
  CircleAlert,
} from 'lucide-react'
import {
  type Section,
  type Resource,
  type Row,
  type Target,
  type Inspect,
  type Api,
  type Detail,
  type Page,
  labels,
  statuses,
  nav,
  num,
  imageUrl,
  time,
  useData,
} from './data'

export function Waiting({ error, retry }: { error?: string; retry: () => void }) {
  return (
    <div className="empty" role="status">
      {error ? (
        <>
          <CircleAlert />
          {error}
          <button className="btn" onClick={retry}>
            Thử lại
          </button>
        </>
      ) : (
        <>
          <LoaderCircle className="spin" />
          Đang tải…
        </>
      )}
    </div>
  )
}
function Badge({ value }: { value: string }) {
  const tone = ['PUBLISHED', 'ACTIVE', 'VERIFIED', 'RESOLVED'].includes(value)
    ? 'jade'
    : ['LOCKED', 'REJECTED'].includes(value)
    ? 'coral'
    : value === 'PENDING'
    ? 'amber'
    : 'gray'
  return (
    <span className={'badge ' + tone}>
      <i />
      {labels[value] ?? value}
    </span>
  )
}
function MissingPhoto({ caption = false }: { caption?: boolean }) {
  return (
    <span className="fallback" role="img" aria-label="Chưa có ảnh phòng" title="Chưa có ảnh phòng">
      <img src={new URL('./brand.svg', import.meta.url).href} alt="" />
      {caption && 'Chưa có ảnh phòng'}
    </span>
  )
}
function Photo({ url }: { url?: string }) {
  const [failed, set] = useState(false)
  const src = imageUrl(url)
  if (!src || failed) return <MissingPhoto />
  return (
    <img
      src={src}
      onError={() => set(true)}
      referrerPolicy="no-referrer"
      alt="Ảnh phòng"
      loading="lazy"
    />
  )
}
const fields = {
  listings: ['Tin đăng', 'Chủ tin', 'Giá / tháng', 'Trạng thái'],
  users: ['Tài khoản', 'Vai trò', 'Tin đăng', 'Trạng thái'],
  reports: ['Tin bị báo cáo', 'Lý do', 'Người gửi', 'Thời gian', 'Trạng thái'],
  verifications: ['Chủ nhà', 'Nội dung yêu cầu', 'Cập nhật', 'Trạng thái'],
  audit: ['Quản trị viên', 'Thao tác', 'Đối tượng', 'Lý do', 'Thời gian'],
}
const hints = {
  listings: 'Tiêu đề, chủ tin hoặc khu vực',
  reports: 'Tên tin, khu vực, người gửi hoặc mô tả',
  verifications: 'Tên chủ nhà',
  users: 'Họ tên hoặc email',
  audit: 'Tên, mã quản trị viên hoặc đối tượng',
}

export function Grid({ tab, rows, inspect }: { tab: Section; rows: Row[]; inspect: Inspect }) {
  if (!rows.length)
    return (
      <div className="empty">
        <Inbox />
        Không có dữ liệu phù hợp
      </div>
    )
  return (
    <div className="scroll">
      <table className={tab} aria-label={nav[tab][0]}>
        <thead>
          <tr>
            {fields[tab].map((title) => (
              <th scope="col" key={title}>
                {title}
              </th>
            ))}
            <th aria-label="Chi tiết" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const open = () =>
              inspect(tab === 'audit' ? { tab: r.resource, id: r.resource_id } : { tab, id: r.id })
            return (
              <tr key={r.id} onClick={open}>
                {tab === 'listings' && (
                  <>
                    <td>
                      <div className="lead">
                        <Photo key={r.cover} url={r.cover} />
                        <div>
                          <b>{r.title}</b>
                          <small>{r.address}</small>
                        </div>
                      </div>
                    </td>
                    <td data-label="Chủ tin">{r.owner}</td>
                    <td className="figure" data-label="Giá / tháng">
                      {num(r.monthly_rent)} ₫
                    </td>
                  </>
                )}
                {tab === 'reports' && (
                  <>
                    <td>
                      <b>{r.title}</b>
                      <small>{r.address}</small>
                    </td>
                    <td data-label="Lý do">{labels[r.reason]}</td>
                    <td data-label="Người gửi">{r.reporter}</td>
                    <td className="timestamp">{time(r.created_at)}</td>
                  </>
                )}
                {tab === 'users' && (
                  <>
                    <td>
                      <b>{r.name}</b>
                      <small>{r.email}</small>
                    </td>
                    <td data-label="Vai trò">{labels[r.role]}</td>
                    <td className="figure" data-label="Tin đăng">
                      {num(r.listings)}
                    </td>
                  </>
                )}
                {tab === 'verifications' && (
                  <>
                    <td>
                      <b>{r.name}</b>
                    </td>
                    <td>{r.note || '—'}</td>
                    <td className="timestamp">{time(r.created_at)}</td>
                  </>
                )}
                {tab === 'audit' ? (
                  <>
                    <td>
                      <b>{r.actor}</b>
                      <small className="actorId" title={r.actor_id}>
                        {r.actor_id}
                      </small>
                    </td>
                    <td data-label="Thao tác">{labels[r.action]}</td>
                    <td>
                      <b>{r.subject}</b>
                      <small>
                        {labels[r.previous_status]} → {labels[r.next_status]}
                      </small>
                    </td>
                    <td data-label="Lý do">{r.reason}</td>
                    <td className="timestamp">{time(r.created_at)}</td>
                  </>
                ) : (
                  <td>
                    <Badge value={r.status} />
                  </td>
                )}
                <td>
                  <button
                    aria-label={'Xem ' + (r.title || r.name || r.subject)}
                    className="icon"
                    onClick={(e) => {
                      e.stopPropagation()
                      open()
                    }}
                  >
                    <ChevronRight />
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

type Common = { api: Api; revision: number; reload: () => void; inspect: Inspect }
export function Records({
  api,
  tab,
  query,
  initial,
  revision,
  inspect,
  reload,
}: Common & { tab: Section; query: string; initial: string }) {
  const [page, change] = useState(0),
    [q, search] = useState(query),
    [term, apply] = useState(query),
    [status, filter] = useState(initial)
  const [from, start] = useState(''),
    [to, end] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => {
      if (q !== term) {
        change(0)
        apply(q)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [q, term])
  const params = new URLSearchParams({ q: term, status, page: String(page) })
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  const { data, error } = useData<Page>(api, tab + '?' + params, revision)
  return (
    <section className="panel results">
      <div className="filters">
        <label className="search">
          <Search size={18} />
          <input
            type="search"
            aria-label={hints[tab]}
            title={hints[tab]}
            placeholder={
              tab === 'audit'
                ? 'Quản trị viên, mã, đối tượng'
                : tab === 'reports'
                ? 'Tin, khu vực, người gửi, mô tả'
                : hints[tab]
            }
            value={q}
            maxLength={200}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label={tab === 'audit' ? 'Thao tác' : 'Trạng thái'}
          value={status}
          onChange={(e) => {
            change(0)
            filter(e.target.value)
          }}
        >
          <option value="">{tab === 'audit' ? 'Tất cả thao tác' : 'Tất cả trạng thái'}</option>
          {statuses[tab].map((v) => (
            <option key={v} value={v}>
              {labels[v]}
            </option>
          ))}
        </select>
        {tab === 'audit' && (
          <>
            <label className="date">
              Từ{' '}
              <input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(e) => {
                  change(0)
                  start(e.target.value)
                }}
              />
            </label>
            <label className="date">
              Đến{' '}
              <input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => {
                  change(0)
                  end(e.target.value)
                }}
              />
            </label>
          </>
        )}
        {(q || status || from || to) && (
          <button
            className="text"
            onClick={() => {
              change(0)
              search('')
              apply('')
              filter('')
              start('')
              end('')
            }}
          >
            Xóa lọc
          </button>
        )}
      </div>
      {from && to && from > to ? (
        <p className="error">Ngày bắt đầu phải trước hoặc trùng ngày kết thúc.</p>
      ) : !data ? (
        <Waiting error={error} retry={reload} />
      ) : (
        <>
          <Grid tab={tab} rows={data.items} inspect={inspect} />
          <div className="paging">
            <span>
              Trang {page + 1} · {data.items.length} mục
            </span>
            <button
              className="icon"
              disabled={!page}
              onClick={() => change(page - 1)}
              aria-label="Trang trước"
            >
              <ArrowLeft />
            </button>
            <button
              className="icon"
              disabled={!data.more}
              onClick={() => change(page + 1)}
              aria-label="Trang sau"
            >
              <ArrowRight />
            </button>
          </div>
        </>
      )}
    </section>
  )
}
type Action = [string, string, boolean]
function actions(tab: Resource, r: Detail): Action[] {
  if (tab === 'reports' && r.status === 'PENDING')
    return [
      ['DISMISSED', 'Bác báo cáo', true],
      ['RESOLVED', 'Xác nhận hợp lệ', false],
    ]
  if (tab === 'verifications' && r.status === 'PENDING')
    return [
      ['REJECTED', 'Từ chối', true],
      ['VERIFIED', 'Duyệt xác minh', false],
    ]
  if (tab === 'listings' && r.status === 'PUBLISHED') return [['CLOSED', 'Gỡ tin', true]]
  if (tab === 'users' && r.role === 'USER')
    return r.status === 'ACTIVE' ? [['LOCKED', 'Khóa tài khoản', true]] : [['ACTIVE', 'Mở khóa', false]]
  return []
}

function Info({
  tab,
  r,
  inspect,
  children,
}: {
  tab: Resource
  r: Detail
  inspect: Inspect
  children?: React.ReactNode
}) {
  return (
    <>
      <div className="row">
        <Badge value={r.status} />
        <span className="muted">{time(r.created_at)}</span>
      </div>
      <h2>{r.name || r.title}</h2>
      {tab === 'reports' && (
        <>
          <p className="address">{r.address}</p>
          <h3>{labels[r.reason]}</h3>
          <p className="note">{r.description || 'Không có mô tả bổ sung'}</p>
          <p>Người gửi · {r.reporter}</p>
          {r.processed_by && (
            <p>
              Đã xử lý bởi {r.processed_by} · {time(r.processed_at)}
            </p>
          )}
          <button className="related" onClick={() => inspect({ tab: 'listings', id: r.listing_id })}>
            Xem tin và ảnh <Badge value={r.listing_status} />
            <ChevronRight />
          </button>
          {r.status === 'PENDING' && (
            <p className="hint">
              Xác nhận báo cáo chỉ cập nhật hàng chờ. Để gỡ tin, chọn “Xem tin và ảnh” rồi chọn “Gỡ tin”.
            </p>
          )}
        </>
      )}
      {tab === 'listings' && (
        <>
          <p className="address">{r.address}</p>
          <div className="photos">
            {r.photos.map((url, i) => (
              <Photo key={i + url} url={url} />
            ))}
            {!r.photos.length && <MissingPhoto caption />}
          </div>
          <dl className="facts">
            <div>
              <dt>Giá thuê mỗi tháng</dt>
              <dd>{num(r.monthly_rent)} ₫</dd>
            </div>
            <div>
              <dt>Diện tích</dt>
              <dd>{num(r.area_m2)} m²</dd>
            </div>
            <div>
              <dt>Số người tối đa</dt>
              <dd>{num(r.max_occupants)} người</dd>
            </div>
            <div>
              <dt>Nội thất</dt>
              <dd>{r.furnished ? 'Có' : 'Không có'}</dd>
            </div>
            <div>
              <dt>Thú cưng</dt>
              <dd>{r.pets_allowed ? 'Cho phép' : 'Không cho phép'}</dd>
            </div>
          </dl>
          <p>{r.description}</p>
          <button className="related" onClick={() => inspect({ tab: 'users', id: r.owner_id })}>
            Chủ tin · {r.owner}
            <ChevronRight />
          </button>
          <h3>Lịch sử trạng thái</h3>
          {r.history.length ? (
            r.history.map((event, i) => (
              <p className="change" key={i}>
                <Badge value={event.status} />
                <span>{time(event.changed_at)}</span>
              </p>
            ))
          ) : (
            <p>Chưa có thay đổi kể từ khi bật ghi lịch sử</p>
          )}
        </>
      )}
      {children}
      {tab === 'users' && (
        <>
          <p>
            {r.email} · {labels[r.role]}
          </p>
          <h3>Tin đăng gần đây ({num(r.listings)} tin)</h3>
          {r.rooms.map((item) => (
            <button
              key={item.id}
              className="related"
              onClick={() => inspect({ tab: 'listings', id: item.id })}
            >
              {item.title}
              <Badge value={item.status} />
              <ChevronRight />
            </button>
          ))}
          <h3>Báo cáo liên quan gần đây</h3>
          {r.reports.map((item) => (
            <button
              key={item.id}
              className="related"
              onClick={() => inspect({ tab: 'reports', id: item.id })}
            >
              {item.title} · {labels[item.reason]}
              <ChevronRight />
            </button>
          ))}
          {!r.reports.length && <p>Chưa có báo cáo</p>}
        </>
      )}
      <h3 className="history">Lịch sử xử lý</h3>
      {r.audit.map((log) => (
        <article key={log.id}>
          <b>
            {labels[log.action]} · {log.actor}
          </b>
          <small>{time(log.created_at)}</small>
          <p>{log.reason}</p>
        </article>
      ))}
      {!r.audit.length && <p>Chưa có thao tác quản trị</p>}
    </>
  )
}

export function Drawer({
  target,
  actorId,
  api,
  revision,
  inspect,
  reload,
  onBack,
  close,
  saved,
}: Common & {
  target: Target
  actorId: string
  onBack?: () => void
  close: () => void
  saved: (msg: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [act, select] = useState<Action>(),
    [reason, input] = useState(''),
    [saving, setSaving] = useState(false),
    [failure, fail] = useState('')
  const selfVerification = target.tab === 'verifications' && actorId === target.id
  const path = target.tab + '/' + target.id
  const { data: r, error } = useData<Detail>(api, path, revision)
  const [review, setReview] = useState({ submissionId: '', identityChecked: false, rightsChecked: false })
  const verification = target.tab === 'verifications'
  const checks =
    r?.submission_id && r.submission_id === review.submissionId
      ? review
      : { submissionId: r?.submission_id, identityChecked: false, rightsChecked: false }
  const canApprove = !!(
    r?.submission_id &&
    r.documents?.length &&
    checks.identityChecked &&
    checks.rightsChecked
  )
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  async function confirm() {
    if (!act || !reason.trim() || saving || (act[0] === 'VERIFIED' && !canApprove)) return
    setSaving(true)
    fail('')
    try {
      await api(path, {
        method: 'PATCH',
        body: JSON.stringify({ status: act[0], reason: reason.trim(), ...(verification ? checks : {}) }),
      })
      saved(act[1] + ' thành công')
    } catch (e) {
      fail((e as Error).message)
      setSaving(false)
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="detail-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!saving) close()
      }}
    >
      <div className="row drawer-head">
        {onBack && !act && (
          <button className="icon" aria-label="Quay lại" onClick={onBack}>
            <ArrowLeft />
          </button>
        )}
        <h2 id="detail-title">{act?.[1] || nav[target.tab][0]}</h2>
        <button className="icon" aria-label="Đóng" disabled={saving} onClick={close}>
          <X />
        </button>
      </div>
      {!r ? (
        <Waiting error={error} retry={reload} />
      ) : act ? (
        <form
          className="decision"
          onSubmit={(e) => {
            e.preventDefault()
            confirm()
          }}
        >
          <h2>{r.title || r.name}</h2>
          <p>
            {act[0] === 'CLOSED'
              ? 'Tin sẽ chuyển sang Đã đóng và biến mất khỏi tìm kiếm. Không thể đăng lại chính tin này.'
              : act[0] === 'LOCKED'
              ? 'Các phiên đang hoạt động sẽ mất quyền truy cập.'
              : 'Quyết định này được ghi vào nhật ký quản trị.'}
          </p>
          {verification && (
            <p className="hint">
              {act[0] === 'REJECTED'
                ? 'Người gửi sẽ thấy lý do từ chối. Hãy chỉ rõ tài liệu cần bổ sung.'
                : 'Bạn xác nhận đã kiểm tra danh tính và quyền cho thuê.'}{' '}
              Ảnh hồ sơ sẽ được xóa sau khi xử lý. Không nhập số giấy tờ cá nhân vào lý do.
            </p>
          )}
          <label>
            Lý do (bắt buộc)
            <textarea
              autoFocus
              value={reason}
              onChange={(e) => input(e.target.value)}
              required
              maxLength={500}
              placeholder="Nêu căn cứ cho quyết định này"
            />
          </label>
          <small className="limit" aria-hidden="true">
            {reason.length}/500
          </small>
          {failure && (
            <p className="error" role="alert">
              {failure}
            </p>
          )}
          <footer>
            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => {
                select(undefined)
                input('')
                fail('')
                reload()
              }}
            >
              Hủy
            </button>
            <button
              className={'btn ' + (act[2] ? 'danger' : 'primary')}
              disabled={saving || !reason.trim()}
            >
              {saving ? 'Đang lưu…' : 'Xác nhận'}
            </button>
          </footer>
        </form>
      ) : (
        <>
          <div className="details">
            <Info tab={target.tab} r={r} inspect={inspect}>
              {verification && (
                <VerificationEvidence
                  r={r}
                  api={api}
                  self={selfVerification}
                  identityChecked={checks.identityChecked}
                  rightsChecked={checks.rightsChecked}
                  update={(values) => setReview({ submissionId: r.submission_id!, ...values })}
                />
              )}
            </Info>
          </div>
          {selfVerification && r.status === 'PENDING' && (
            <p className="hint">Hồ sơ của bạn cần một quản trị viên khác xét duyệt.</p>
          )}
          {!selfVerification && actions(target.tab, r).length > 0 && (
            <footer>
              {actions(target.tab, r).map((a) => (
                <button
                  key={a[0]}
                  className={'btn ' + (a[2] ? 'danger' : 'primary')}
                  disabled={a[0] === 'VERIFIED' && !canApprove}
                  onClick={() => select(a)}
                >
                  {a[1]}
                </button>
              ))}
            </footer>
          )}
        </>
      )}
    </dialog>
  )
}
