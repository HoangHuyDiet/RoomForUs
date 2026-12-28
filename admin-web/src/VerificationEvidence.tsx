import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, FileImage } from 'lucide-react'
import { type Api, type Detail, type Evidence, time, useData } from './data'

const labels: Record<string, string> = {
  OWNER: 'Chính chủ',
  AUTHORIZED: 'Được ủy quyền',
  SUBLESSOR: 'Thuê lại để cho thuê',
  REDACTED_ID: 'Ảnh CCCD đã che số và mã QR',
  IN_PERSON_ID: 'Đối chiếu CCCD trực tiếp',
  IN_PERSON_VNEID: 'Đối chiếu VNeID mức 2 trực tiếp',
  SUPPORTED: 'Có hỗ trợ',
  UNSUPPORTED: 'Không hỗ trợ',
  UNKNOWN: 'Chưa rõ',
  IDENTITY: 'CCCD đã che thông tin',
  DEED: 'Giấy chứng nhận sở hữu',
  AUTHORIZATION: 'Giấy ủy quyền cho thuê',
  LEASE: 'Hợp đồng cho phép cho thuê lại',
  FIRE: 'Biên bản PCCC',
  SECURITY: 'Giấy tờ an ninh, trật tự',
}

function PrivateImage({ api, path }: { api: Api; path: string }) {
  const [revision, retry] = useState(0)
  const { data, error } = useData<Blob>(api, path, revision)
  const [src, setSrc] = useState('')
  const [zoom, setZoom] = useState(false)
  useEffect(() => {
    if (!data) return
    const url = URL.createObjectURL(data)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [data])
  if (error)
    return (
      <div role="alert" className="error">
        {error} <button onClick={() => retry((n) => n + 1)}>Thử lại</button>
      </div>
    )
  if (!src) return <p role="status">Đang tải tài liệu…</p>
  return (
    <div className="private-image">
      <button
        aria-label={zoom ? 'Thu nhỏ ảnh' : 'Phóng to ảnh'}
        aria-pressed={zoom}
        onClick={() => setZoom(!zoom)}
      >
        <img src={src} alt="Trang giấy tờ xác minh" draggable={false} />
      </button>
    </div>
  )
}

function DocumentRow({ api, applicant, doc }: { api: Api; applicant: string; doc: Evidence }) {
  const [open, toggle] = useState(false)
  return (
    <>
      <button className="related" aria-expanded={open} onClick={() => toggle(!open)}>
        <FileImage />
        <span>
          {labels[doc.kind]} · Trang {doc.page_number}
        </span>
        {open ? <ChevronUp /> : <ChevronDown />}
      </button>
      {open && <PrivateImage api={api} path={`verifications/${applicant}/documents/${doc.id}`} />}
    </>
  )
}

type Checks = { identityChecked: boolean; rightsChecked: boolean }
export function VerificationEvidence({
  r,
  api,
  self,
  identityChecked,
  rightsChecked,
  update,
}: Checks & {
  r: Detail
  api: Api
  self: boolean
  update: (next: Checks) => void
}) {
  const pending = r.status === 'PENDING'
  const instruction =
    r.applicant_type === 'AUTHORIZED'
      ? 'Kiểm tra phạm vi, thời hạn ủy quyền và thông tin chủ sở hữu trên giấy chứng nhận.'
      : r.applicant_type === 'SUBLESSOR'
      ? 'Kiểm tra địa chỉ, thời hạn và điều khoản cho phép cho thuê lại trong hợp đồng.'
      : 'Đối chiếu tên người cho thuê và địa chỉ với giấy chứng nhận sở hữu.'
  return (
    <div className="verification">
      {r.submission_id && (
        <dl className="facts">
          <div>
            <dt>Ngày gửi</dt>
            <dd>{time(r.submitted_at!)}</dd>
          </div>
          <div>
            <dt>Người gửi</dt>
            <dd>{labels[r.applicant_type!]}</dd>
          </div>
          <div>
            <dt>Địa chỉ</dt>
            <dd>{r.property_address}</dd>
          </div>
          <div>
            <dt>Danh tính</dt>
            <dd>{labels[r.identity_method!]}</dd>
          </div>
          <div>
            <dt>Đăng ký tạm trú</dt>
            <dd>{labels[r.residence_support!]}</dd>
          </div>
        </dl>
      )}
      <h3>Ghi chú của người gửi</h3>
      <p className="note">{r.note || 'Không có ghi chú'}</p>
      {!r.submission_id ? (
        <p className="hint">
          {pending
            ? 'Hồ sơ cũ thiếu tài liệu. Hãy từ chối và yêu cầu người gửi bổ sung hồ sơ trên app.'
            : 'Hồ sơ được xử lý trước khi có chức năng nộp tài liệu.'}
        </p>
      ) : !pending ? (
        <p className="hint">Ảnh đã được xóa sau khi xử lý hồ sơ</p>
      ) : (
        !self && (
          <>
            <h3>Tài liệu riêng tư</h3>
            <p>Chỉ mở khi cần kiểm tra. Nhấn vào ảnh để phóng to. Không sao chép giấy tờ ra ngoài.</p>
            {r.documents?.map((doc) => (
              <DocumentRow key={doc.id} api={api} applicant={r.id} doc={doc} />
            ))}
            <h3>Kiểm tra trước khi duyệt</h3>
            <p>{instruction}</p>
            <label>
              <input
                type="checkbox"
                checked={identityChecked}
                onChange={(e) => update({ identityChecked: e.target.checked, rightsChecked })}
              />
              {r.identity_method === 'REDACTED_ID'
                ? 'Đã đối chiếu họ tên và ảnh trên CCCD đã che số và mã QR'
                : r.identity_method === 'IN_PERSON_ID'
                ? 'Đã đối chiếu trực tiếp CCCD gốc với người gửi'
                : 'Đã đối chiếu trực tiếp VNeID mức 2 với người gửi'}
            </label>
            <label>
              <input
                type="checkbox"
                checked={rightsChecked}
                onChange={(e) => update({ identityChecked, rightsChecked: e.target.checked })}
              />
              Đã kiểm tra quyền cho thuê tại địa chỉ này
            </label>
            <p className="hint">
              Nếu thông tin không khớp hoặc ảnh còn lộ số CCCD, mã QR, hãy từ chối và nêu rõ phần cần sửa.
            </p>
          </>
        )
      )}
    </div>
  )
}
