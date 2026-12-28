import { useLayoutEffect, useRef, useState } from 'react'
import { Flag, BadgeCheck, ArrowRight, ChevronRight, CalendarDays } from 'lucide-react'
import {
  type Day,
  type Overview,
  type Api,
  type Jump,
  type Inspect,
  type Page,
  num,
  useData,
} from './data'
import { Grid, Waiting } from './Records'

function Activity({ days }: { days: Day[] }) {
  const [period, set] = useState(7)
  const data = days.slice(-period)
  const highest = Math.max(4, ...data.flatMap((d) => [d.accounts, d.listings]))
  const step = Math.ceil(highest / 4)
  // Keep dates and values at readable sizes as the panel changes width.
  const plot = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(600)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(plot.current!)
    return () => observer.disconnect()
  }, [])
  const height = width < 460 ? 180 : 216
  const left = Math.max(28, num(step * 4).length * 8 + 12)
  const right = width - 20
  const base = height - 28
  const gap = Math.max(1, right - left) / Math.max(data.length - 1, 1)
  const x = (i: number) => left + i * gap
  const y = (n: number) => base - ((base - 12) * n) / (step * 4)
  const tick = (i: number) => {
    const last = data.length - 1
    if (i === 0 || i === last) return true
    const stride = Math.max(1, Math.ceil(48 / gap))
    return i % stride === 0 && (last - i) * gap >= 40
  }
  const [hover, focus] = useState<number>()
  const active = hover !== undefined ? data[hover] : undefined
  return (
    <section className="panel activity">
      <div className="row">
        <h2>Tin đăng và tài khoản mới</h2>
        <label className="period">
          <CalendarDays size={15} />
          <select
            aria-label="Khoảng thời gian"
            value={period}
            onChange={(e) => {
              set(Number(e.target.value))
              focus(undefined)
            }}
          >
            <option value={7}>7 ngày qua</option>
            <option value={14}>14 ngày qua</option>
          </select>
        </label>
      </div>
      <div className="legend">
        <span>Tin mới</span>
        <span>Tài khoản mới</span>
      </div>
      <svg
        className="chart"
        ref={plot}
        width="100%"
        height={height}
        role="group"
        aria-label="Số tin và tài khoản tạo mới theo ngày"
        onMouseLeave={() => focus(undefined)}
      >
        <defs>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="var(--green)" stopOpacity=".14" />
            <stop offset="1" stopColor="var(--green)" stopOpacity=".01" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((n) => (
          <g key={n}>
            <line
              x1={left}
              x2={right}
              y1={y(n * step)}
              y2={y(n * step)}
              stroke="var(--line)"
              strokeDasharray={n ? '3 4' : undefined}
            />
            <text x={left - 12} textAnchor="end" y={y(n * step) + 4}>
              {num(n * step)}
            </text>
          </g>
        ))}
        {(['listings', 'accounts'] as const).map((key, k) => {
          const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d[key])}`).join(' ')
          const color = k ? 'var(--comparison)' : 'var(--green)'
          return (
            <g key={key}>
              {!k && line && <path d={`${line} V${base} H${left} Z`} fill="url(#area)" />}
              <path
                d={line}
                stroke={color}
                strokeWidth={k ? 1.8 : 2.5}
                strokeDasharray={k ? '5 4' : undefined}
                fill="none"
                strokeLinejoin="round"
              />
              {data.map((d, i) => (
                <circle
                  key={d.day}
                  cx={x(i)}
                  cy={y(d[key])}
                  r={i === hover ? 5 : k ? 2.5 : 3.5}
                  fill="white"
                  stroke={color}
                  strokeWidth="2"
                />
              ))}
            </g>
          )
        })}
        {data.map((d, i) => (
          <g key={d.day}>
            {tick(i) && (
              <text x={x(i)} y={height - 4} textAnchor="middle">
                {d.day.slice(8)}/{d.day.slice(5, 7)}
              </text>
            )}
            <rect
              x={x(i) - gap / 2}
              width={gap}
              height={base + 8}
              fill="transparent"
              onMouseEnter={() => focus(i)}
              onPointerDown={() => focus(i)}
              tabIndex={0}
              onFocus={() => focus(i)}
              onBlur={() => focus(undefined)}
              aria-label={`${d.day}, ${num(d.listings)} tin mới, ${num(d.accounts)} tài khoản mới`}
            />
          </g>
        ))}
        {active && (
          <g pointerEvents="none">
            <line x1={x(hover!)} x2={x(hover!)} y1="8" y2={base} stroke="var(--green)" opacity=".35" />
            <g transform={`translate(${Math.max(0, Math.min(width - 184, x(hover!) + 12))} 8)`}>
              <rect width="184" height="80" rx="8" fill="var(--ink)" />
              <text x="12" y="20" className="light">
                {active.day.split('-').reverse().join('/')}
              </text>
              <text x="12" y="44" className="light">
                {num(active.listings)} tin mới
              </text>
              <text x="12" y="64" className="light">
                {num(active.accounts)} tài khoản mới
              </text>
            </g>
          </g>
        )}
      </svg>
    </section>
  )
}

export function Dashboard({
  data,
  api,
  revision,
  jump,
  inspect,
  reload,
}: {
  data: Overview
  api: Api
  revision: number
  jump: Jump
  inspect: Inspect
  reload: () => void
}) {
  const queue = useData<Page>(api, 'reports?status=PENDING', revision)
  const cards = [
    ['Tổng tài khoản', data.accounts],
    ['Tin công khai', data.published],
    ['Yêu cầu xem phòng', data.requests],
    ['Hợp đồng', data.contracts],
  ] as const
  return (
    <>
      <dl className="panel metrics">
        {cards.map(([label, n]) => (
          <div className="metric" key={label}>
            <dt>{label}</dt>
            <dd>{num(n)}</dd>
          </div>
        ))}
      </dl>
      <div className="summary">
        <Activity days={data.days} />
        <section className="panel pending">
          <div className="row">
            <h2>Cần xử lý</h2>
            <span className="total">{num(data.reports + data.verifications)} đang chờ</span>
          </div>
          <button onClick={() => jump('reports', '', 'PENDING')}>
            <Flag />
            <span>Báo cáo tin</span>
            <strong>{num(data.reports)}</strong>
            <ChevronRight />
          </button>
          <button onClick={() => jump('verifications', '', 'PENDING')}>
            <BadgeCheck />
            <span>Xác minh chủ nhà</span>
            <strong>{num(data.verifications)}</strong>
            <ChevronRight />
          </button>
          <div className="explain">
            <div>
              <b>Tin đăng mới</b>
              <p>Chủ phòng đăng tin trực tiếp. Tin mới không cần duyệt trước khi hiển thị.</p>
            </div>
          </div>
        </section>
      </div>
      <section className="panel results">
        <div className="row heading">
          <h2>Báo cáo chờ xử lý</h2>
          <button className="text" onClick={() => jump('reports', '', 'PENDING')}>
            Xem tất cả <ArrowRight size={16} />
          </button>
        </div>
        {queue.data ? (
          <Grid tab="reports" rows={queue.data.items.slice(0, 5)} inspect={inspect} />
        ) : (
          <Waiting error={queue.error} retry={reload} />
        )}
      </section>
    </>
  )
}
