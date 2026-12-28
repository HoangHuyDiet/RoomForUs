import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  Menu,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import {
  type Jump,
  type Overview,
  type Session,
  type Tab,
  type Target,
  initials,
  makeApi,
  nav,
  useData,
} from './data'
import { Dashboard } from './Overview'
import { Drawer, Records, Waiting } from './Records'
import './style.css'

function Brand() {
  return (
    <div className="brand">
      <svg width="38" height="40" viewBox="0 0 40 40" fill="none" aria-hidden>
        <path
          d="M4 34V15L20 4L36 15V34H24V22H16V34Z"
          stroke="currentColor"
          strokeWidth="4.4"
          strokeLinejoin="round"
        />
        <path
          d="M10 19L20 12L30 19"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>RoomForUs</span>
    </div>
  )
}

function Login({ enter, notice }: { enter: (value: Session) => void; notice: string }) {
  const [show, toggle] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(notice)
  return (
    <main className="login">
      <div className="scene">
        <Brand />
        <div className="intro">
          <span>Không gian quản trị</span>
          <p>
            Kiểm duyệt tin đăng
            <br />
            và hồ sơ chủ nhà
          </p>
        </div>
      </div>
      <div className="signin">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const body = JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))
            setBusy(true)
            fail('')
            try {
              enter(await makeApi('', () => {})<Session>('login', { method: 'POST', body }))
            } catch (err) {
              fail((err as Error).message)
              setBusy(false)
            }
          }}
        >
          <div className="mobilebrand">
            <Brand />
          </div>
          <h1>Đăng nhập quản trị</h1>
          <p>Dùng tài khoản quản trị viên RoomForUs</p>
          <label htmlFor="email">Địa chỉ email</label>
          <div className="input">
            <Mail />
            <input
              autoComplete="username"
              required
              id="email"
              name="email"
              type="email"
              maxLength={254}
              placeholder="Email quản trị viên"
            />
          </div>
          <label htmlFor="password">Mật khẩu</label>
          <div className="input">
            <KeyRound />
            <input
              required
              autoComplete="current-password"
              id="password"
              type={show ? 'text' : 'password'}
              name="password"
              placeholder="Nhập mật khẩu"
            />
            <button
              type="button"
              className="icon"
              aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              onClick={() => toggle(!show)}
            >
              {show ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
            <ArrowRight />
          </button>
        </form>
      </div>
    </main>
  )
}

function Console({ session, exit }: { session: Session; exit: (msg?: string) => void }) {
  const [view, setView] = useState<{ tab: Tab; q: string; status: string }>({
    tab: 'overview',
    q: '',
    status: '',
  })
  const [revision, refresh] = useState(0),
    [history, stack] = useState<Target[]>([])
  const [menu, open] = useState(''),
    [query, setQuery] = useState(''),
    [toast, notify] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const api = useMemo(
    () => makeApi(session.accessToken, () => exit('Phiên đã hết hạn hoặc quyền truy cập đã thay đổi.')),
    [session, exit]
  )
  const { data, error } = useData<Overview>(api, 'overview', revision)
  const { tab, q, status } = view
  const total = data ? data.reports + data.verifications : 0
  const modal = history.at(-1)
  const jump: Jump = (next, term = '', filter = '') => {
    setView({ tab: next, q: term, status: filter })
    stack([])
    open('')
    setQuery('')
    window.scrollTo(0, 0)
  }
  function reload() {
    refresh((n) => n + 1)
  }
  const common = {
    api,
    revision,
    reload,
    inspect: (target: Target) => stack((list) => [...list, target]),
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') open('')
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        input.current?.focus()
        open('search')
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => notify(''), 3800)
      return () => clearTimeout(timer)
    }
  }, [toast])
  return (
    <div className="shell" onClick={() => open('')}>
      {menu === 'nav' && <div className="shade" />}
      <aside className={menu === 'nav' ? 'visible' : ''}>
        <Brand />
        <button className="icon mobile close" aria-label="Đóng menu">
          <X />
        </button>
        <div className="group">Vận hành</div>
        <nav aria-label="Quản trị RoomForUs">
          {(Object.keys(nav) as Tab[]).map((id) => {
            const [title, Icon] = nav[id]
            const count =
              id === 'reports' ? data?.reports : id === 'verifications' ? data?.verifications : 0
            return (
              <button
                key={id}
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => jump(id, '', id === 'reports' || id === 'verifications' ? 'PENDING' : '')}
              >
                <Icon />
                {title}
                {!!count && <b>{count}</b>}
              </button>
            )
          })}
        </nav>
        <button className="logout" onClick={() => exit()}>
          <LogOut />
          Đăng xuất
        </button>
      </aside>
      <div className="canvas">
        <header onClick={(e) => e.stopPropagation()}>
          <button
            className="icon mobile"
            aria-expanded={menu === 'nav'}
            aria-label="Mở menu"
            onClick={() => open('nav')}
          >
            <Menu />
          </button>
          <div className="global">
            <form
              className="search"
              onSubmit={(e) => {
                e.preventDefault()
                jump('listings', query)
              }}
            >
              <Search />
              <input
                title="Tìm tin đăng, tài khoản và hồ sơ"
                aria-label="Tìm kiếm toàn hệ thống"
                ref={input}
                placeholder="Tìm kiếm"
                maxLength={200}
                value={query}
                onFocus={() => open('search')}
                onClick={() => open('search')}
                onChange={(e) => {
                  setQuery(e.target.value)
                  open('search')
                }}
              />
              <kbd>Ctrl K</kbd>
            </form>
            {menu === 'search' && (
              <section className="popover">
                {(['listings', 'users', 'reports', 'verifications', 'audit'] as const).map((id) => {
                  const [title, Icon] = nav[id]
                  return (
                    <button key={id} onClick={() => jump(id, query)}>
                      <Icon />
                      Tìm trong {title}
                    </button>
                  )
                })}
              </section>
            )}
          </div>
          <div className="right">
            <button
              className="icon bell"
              aria-expanded={menu === 'bell'}
              aria-label="Thông báo"
              onClick={() => open(menu === 'bell' ? '' : 'bell')}
            >
              <Bell />
              {!!total && <i />}
            </button>
            <button
              className="profile"
              aria-expanded={menu === 'profile'}
              aria-label="Hồ sơ quản trị"
              onClick={() => open(menu === 'profile' ? '' : 'profile')}
            >
              <span className="avatar">{initials(session.name)}</span>
              <span>
                {session.name}
                <small>Quản trị viên</small>
              </span>
              <ChevronDown size={16} />
            </button>
            {menu === 'profile' && (
              <section className="popover">
                <strong>{session.name}</strong>
                <small>Quản trị viên RoomForUs</small>
                <button onClick={() => exit()}>
                  <LogOut />
                  Đăng xuất
                </button>
              </section>
            )}
            {menu === 'bell' && (
              <section className="popover">
                <strong>Thông báo</strong>
                {data ? (
                  <>
                    <button onClick={() => jump('reports', '', 'PENDING')}>
                      {data.reports} báo cáo chờ xử lý
                    </button>
                    <button onClick={() => jump('verifications', '', 'PENDING')}>
                      {data.verifications} hồ sơ chờ xác minh
                    </button>
                  </>
                ) : (
                  <Waiting error={error} retry={reload} />
                )}
                <button onClick={reload}>
                  <RefreshCw />
                  Cập nhật
                </button>
              </section>
            )}
          </div>
        </header>
        <main className="content">
          <div className="row pageTitle">
            <div>
              <h1>{nav[tab][0]}</h1>
              <p>
                {
                  {
                    overview: 'Hoạt động của RoomForUs và các yêu cầu cần xử lý',
                    listings: 'Tra cứu phòng và gỡ tin vi phạm',
                    reports: 'Đối chiếu phản ánh của người dùng với tin đăng',
                    verifications: 'Xét duyệt hồ sơ xác minh chủ nhà',
                    users: 'Tra cứu người dùng và quản lý quyền truy cập',
                    audit: 'Lịch sử quyết định quản trị theo giờ Việt Nam',
                  }[tab]
                }
              </p>
            </div>
            <button className="btn" onClick={reload}>
              <RefreshCw size={16} />
              Làm mới
            </button>
          </div>
          {tab === 'overview' ? (
            data ? (
              <Dashboard data={data} jump={jump} {...common} />
            ) : (
              <Waiting error={error} retry={reload} />
            )
          ) : (
            <Records key={JSON.stringify(view)} tab={tab} query={q} initial={status} {...common} />
          )}
        </main>
      </div>
      {modal && (
        <Drawer
          actorId={session.id}
          key={modal.tab + modal.id}
          target={modal}
          {...common}
          onBack={history.length > 1 ? () => stack((list) => list.slice(0, -1)) : undefined}
          close={() => stack([])}
          saved={(message) => {
            notify(message)
            stack((list) => list.slice(0, -1))
            reload()
          }}
        />
      )}
      {toast && !modal && (
        <div className="toast" role="status">
          <CheckCircle2 />
          {toast}
        </div>
      )}
    </div>
  )
}

function App() {
  const [session, set] = useState<Session>(),
    [msg, notice] = useState('')
  const active = useRef(session)
  active.current = session
  return session ? (
    <Console
      session={session}
      exit={(reason = '') => {
        if (session === active.current) {
          notice(reason)
          set(undefined)
        }
      }}
    />
  ) : (
    <Login enter={set} notice={msg} />
  )
}
createRoot(document.getElementById('root')!).render(<App />)
