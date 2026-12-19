import { FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { QRCodeSVG } from 'qrcode.react';
import CampusLogo from '../../../assets/logo.png';
import QrScan from '../../../assets/animations/qr-scan.svg?react';
import ConnectedCheck from '../../../assets/animations/connected-check.svg?react';

type ApiResult<T> = { success: boolean; data: T; error?: { message: string } };
type Instance = { id: string; label: string; phone?: string | null; status: string };
type User = {
  id: string;
  username: string;
  name: string;
  active: boolean;
  createdAt: string;
  instanceCount: number;
};
type Template = { id: string; name: string; content: string; updatedAt: string };
type WorkspaceApiKey = {
  id: string;
  name: string;
  prefix: string;
  instanceId: string | null;
  instance: { label: string } | null;
  createdAt: string;
  revokedAt: string | null;
  canReveal: boolean;
};
type MessageLog = {
  message_id: string;
  to: string;
  status: string;
  errorCode: string | null;
  created_at: string;
  updated_at: string;
  instance_label: string;
};
type AutoReplyRule = {
  id: string;
  keyword: string;
  matchMode: 'exact' | 'contains' | 'begins_with' | 'ends_with';
  responseType: 'text' | 'poll' | 'submission';
  response: string;
  enabled: boolean;
  priority: number;
  instanceId: string | null;
  pollId: string | null;
  poll: Pick<PollTemplate, 'id' | 'name' | 'question'> | null;
  submissionId: string | null;
  submission: Pick<SubmissionForm, 'id' | 'name'> | null;
};
type PollTemplate = {
  id: string;
  name: string;
  question: string;
  allowMultipleAnswers: boolean;
  options: Array<{ id: string; text: string; position: number }>;
};
type SubmissionForm = {
  id: string;
  name: string;
  completionMessage: string;
  questions: Array<{ id: string; question: string; position: number }>;
};
type SubmissionRecord = {
  id: string;
  formName: string;
  senderPhone: string;
  status: string;
  createdAt: string;
  completedAt: string | null;
  instance: { label: string } | null;
  answers: Array<{ id: string; question: string; answer: string; position: number }>;
};
const autoReplyMatchModes = [
  { value: 'contains', label: 'Mengandung pesan' },
  { value: 'exact', label: 'Pesan sama persis' },
  { value: 'begins_with', label: 'Pesan diawali teks' },
  { value: 'ends_with', label: 'Pesan diakhiri teks' },
] as const;
const autoReplyResponseTypes = [
  { value: 'text', label: 'Pesan biasa' },
  { value: 'poll', label: 'Polling' },
  { value: 'submission', label: 'Submission / tanya bertahap' },
] as const;
type FaqQuestion = {
  id: string;
  parentId: string | null;
  question: string;
  answer: string | null;
  keyword: string | null;
  position: number;
  enabled: boolean;
};
const request = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  const payload = (await response.json()) as ApiResult<T>;
  if (!response.ok) throw new Error(payload.error?.message ?? 'Permintaan gagal.');
  return payload.data;
};

export function Button(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`button bg-brand-500 hover:bg-brand-600 ${props.className ?? ''}`}
    />
  );
}
function PaperPlaneIcon(props: React.HTMLAttributes<HTMLSpanElement>) {
  const { className = '', ...attributes } = props;
  return (
    <span {...attributes} className={`paper-plane-icon ${className}`}>
      <span className="paper-plane-fold" aria-hidden="true" />
    </span>
  );
}
export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`input text-ink-900 ${props.className ?? ''}`} />;
}
type SearchableOption = { value: string; label: string };
export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Pilih pilihan',
  searchPlaceholder = 'Cari pilihan...',
  emptyMessage = 'Tidak ada hasil yang cocok.',
  disabled = false,
  required = false,
  name,
}: {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
}) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [dropUp, setDropUp] = useState(false);
  const selected = options.find((option) => option.value === value);
  const filtered = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [open]);

  function choose(option: SearchableOption) {
    onChange(option.value);
    setQuery('');
    setOpen(false);
    triggerRef.current?.focus();
  }

  function openMenu() {
    const bounds = triggerRef.current?.getBoundingClientRect();
    setDropUp(Boolean(bounds && window.innerHeight - bounds.bottom < 280));
    setQuery('');
    setActiveIndex(0);
    setOpen(true);
  }

  return (
    <div
      className={`searchable-select${open ? ' is-open' : ''}${dropUp && open ? ' opens-up' : ''}`}
      ref={rootRef}
    >
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={triggerRef}
        type="button"
        className="input searchable-select-trigger"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        aria-activedescendant={
          open && filtered[activeIndex] ? `${id}-option-${activeIndex}` : undefined
        }
        aria-haspopup="listbox"
        aria-required={required || undefined}
        aria-invalid={required && !value ? true : undefined}
        disabled={disabled}
        onClick={() => {
          if (open) setOpen(false);
          else openMenu();
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openMenu();
          }
        }}
      >
        <span className={selected ? '' : 'searchable-select-placeholder'}>
          {selected?.label ?? placeholder}
        </span>
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="m5 7.5 5 5 5-5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && (
        <div className="searchable-select-menu">
          <div className="searchable-select-search">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.7" cy="8.7" r="5.7" stroke="currentColor" strokeWidth="1.6" />
              <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setOpen(false);
                  triggerRef.current?.focus();
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setActiveIndex((index) => Math.min(index + 1, filtered.length - 1));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActiveIndex((index) => Math.max(index - 1, 0));
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  const option = filtered[activeIndex];
                  if (option) choose(option);
                }
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
          </div>
          <div id={`${id}-options`} className="searchable-select-options" role="listbox">
            {filtered.length ? (
              filtered.map((option, index) => (
                <button
                  key={option.value}
                  id={`${id}-option-${index}`}
                  type="button"
                  className={`searchable-select-option${index === activeIndex ? ' is-active' : ''}${option.value === value ? ' is-selected' : ''}`}
                  role="option"
                  aria-selected={option.value === value}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(option)}
                >
                  <span>{option.label}</span>
                  {option.value === value && (
                    <span className="searchable-select-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </button>
              ))
            ) : (
              <p className="searchable-select-empty">{emptyMessage}</p>
            )}
          </div>
          <div className="searchable-select-hint">Ketik untuk mencari</div>
        </div>
      )}
    </div>
  );
}
export function Card({ children, className = '', ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <section {...props} className={`card bg-white shadow-soft ${className}`}>
      {children}
    </section>
  );
}
function ToastNotice({
  message,
  type = 'error',
  onDismiss,
}: {
  message: string;
  type?: 'error' | 'success';
  onDismiss?: () => void;
}) {
  const [visible, setVisible] = useState(true);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setVisible(false);
      onDismissRef.current?.();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <div className={`toast-notice toast-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <span className="toast-indicator" aria-hidden="true">{type === 'error' ? '!' : '✓'}</span>
      <span className="toast-message">{message}</span>
      <button
        type="button"
        className="toast-dismiss"
        onClick={() => {
          setVisible(false);
          onDismissRef.current?.();
        }}
        aria-label="Tutup notifikasi"
      >
        ×
      </button>
    </div>
  );
}
function Dialog({
  title,
  subtitle,
  onClose,
  children,
  className = '',
  icon,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  icon?: React.ReactNode;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
      if (event.key === 'Tab') {
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
        const focusable = dialog?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.classList.add('dialog-open');
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('dialog-open');
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`dialog-card ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
      >
        <button className="dialog-close" type="button" onClick={onClose} aria-label="Tutup dialog">
          ×
        </button>
        <div className="dialog-heading">
          <span className="dialog-mark">{icon ?? <PaperPlaneIcon aria-hidden="true" />}</span>
          <div>
            <h2 id="dialog-title">{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>
        {children}
      </section>
    </div>
  );
}
function ConfirmDialog({
  title,
  detail,
  confirmLabel = 'Hapus',
  onClose,
  onConfirm,
}: {
  title: string;
  detail: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="dialog-detail">{detail}</p>
      <div className="dialog-actions">
        <Button className="secondary" type="button" onClick={onClose}>
          Batal
        </Button>
        <Button className="danger-solid" type="button" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
export function StatusBadge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    queued: 'Antrean',
    sending: 'Mengirim',
    sent: 'Terkirim',
    failed: 'Gagal',
  };
  return (
    <span className={`badge badge-${status.toLowerCase()}`}>
      {labels[status] ?? status.replace(/_/g, ' ')}
    </span>
  );
}
export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty">
      <span className="empty-mark">＋</span>
      <b>{title}</b>
      <span>{detail}</span>
    </div>
  );
}
export function QrPanel({
  status,
  qrValue,
  onRetry,
  onClose,
  instanceLabel,
}: {
  status: string;
  qrValue?: string;
  onRetry?: () => void;
  onClose: () => void;
  instanceLabel: string;
}) {
  const mockQr = qrValue?.startsWith('mock-qr-') ?? false;
  return (
    <Dialog
      title="Hubungkan WhatsApp"
      subtitle={`Hubungkan device “${instanceLabel}” ke akun WhatsApp Anda.`}
      onClose={onClose}
      className="connect-dialog"
      icon={<QrScan className="connect-dialog-icon" aria-hidden="true" focusable="false" />}
    >
      <div className="connect-modal-body">
        <div className="connect-device-strip">
          <span className="connect-device-symbol">
            <NavigationGlyph icon="device" />
          </span>
          <div>
            <small>DEVICE TERPILIH</small>
            <strong>{instanceLabel}</strong>
          </div>
          <StatusBadge status={status || 'CREATED'} />
        </div>
        {status === 'QR_PENDING' && qrValue ? (
          <>
            <div className="connect-qr-frame">
              <QRCodeSVG
                value={qrValue}
                size={208}
                level="M"
                marginSize={4}
                title="Kode QR untuk menghubungkan WhatsApp"
              />
            </div>
            <div className="connect-scan-caption">
              <QrScan role="img" aria-label="Animasi pemindaian QR" />
              <span>Pindai dengan WhatsApp</span>
            </div>
            <p className={mockQr ? 'connect-simulation-note' : 'connect-instruction'}>
              {mockQr
                ? 'QR simulasi dari driver mock; tidak bisa dipindai dengan WhatsApp.'
                : 'Buka WhatsApp di ponsel, pilih Perangkat tertaut, lalu Tautkan perangkat.'}
            </p>
          </>
        ) : status === 'QR_PENDING' ? (
          <>
            <div className="connect-waiting-state">
              <QrScan role="img" aria-label="Menunggu kode QR" />
              <strong>Menyiapkan kode QR</strong>
              <p>Jendela ini akan diperbarui otomatis saat kode siap dipindai.</p>
            </div>
          </>
        ) : status === 'READY' ? (
          <div className="connect-ready-state">
            <ConnectedCheck role="img" aria-label="WhatsApp siap" />
            <strong>WhatsApp berhasil terhubung</strong>
            <p>Device ini sekarang siap digunakan untuk mengirim pesan.</p>
          </div>
        ) : status === 'ERROR' || status === 'DISCONNECTED' ? (
          <div className="connect-error-state">
            <span aria-hidden="true">!</span>
            <strong>{status === 'ERROR' ? 'Koneksi belum berhasil' : 'Device terputus'}</strong>
            <p>Coba hubungkan kembali untuk mendapatkan kode QR baru.</p>
          </div>
        ) : (
          <div className="connect-waiting-state">
            <span className="connect-spinner" aria-hidden="true" />
            <strong>Menyiapkan sesi WhatsApp</strong>
            <p>Tunggu sebentar, kode QR akan muncul di sini secara otomatis.</p>
          </div>
        )}
        <div className="dialog-actions connect-dialog-actions">
          {status !== 'READY' &&
            (status === 'ERROR' ||
              status === 'DISCONNECTED' ||
              (status === 'QR_PENDING' && !qrValue)) &&
            onRetry && (
              <Button className="secondary" onClick={onRetry}>
                Coba lagi
              </Button>
            )}
          <Button onClick={onClose}>{status === 'READY' ? 'Selesai' : 'Tutup'}</Button>
        </div>
      </div>
    </Dialog>
  );
}
export function InstanceCard({
  instance,
  onConnect,
  onDisconnect,
  onToken,
  onEdit,
  onDelete,
  connecting = false,
}: {
  instance: Instance;
  onConnect: (instance: Instance) => void;
  onDisconnect: (instance: Instance) => void;
  onToken: (instance: Instance) => void;
  onEdit: (instance: Instance) => void;
  onDelete: (instance: Instance) => void;
  connecting?: boolean;
}) {
  const phoneLabel = instance.phone
    ? instance.phone.startsWith('+')
      ? instance.phone
      : `+${instance.phone}`
    : 'Nomor akan tampil setelah terhubung';
  return (
    <Card className="instance-card">
      <div className="card-row">
        <div>
          <small>Nomor WhatsApp</small>
          <h3>{instance.label}</h3>
        </div>
        <StatusBadge status={instance.status} />
      </div>
      <p className="muted">{phoneLabel}</p>
      <div className="instance-actions">
        {['CREATED', 'DISCONNECTED', 'ERROR'].includes(instance.status) ? (
          <Button onClick={() => onConnect(instance)} disabled={connecting}>
          {connecting
            ? 'Menghubungkan...'
            : instance.status === 'CREATED'
              ? 'Hubungkan'
              : 'Hubungkan ulang'}
          </Button>
        ) : (
          <Button className="secondary compact" onClick={() => onDisconnect(instance)} disabled={connecting}>
            Putuskan
          </Button>
        )}
        <Button className="secondary compact" onClick={() => onToken(instance)}>Token</Button>
        <Button className="secondary compact" onClick={() => onEdit(instance)}>Edit</Button>
        <Button className="danger-button compact" onClick={() => onDelete(instance)}>Hapus</Button>
      </div>
    </Card>
  );
}
export function ApiKeyModal({ value, onClose }: { value: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  async function copyToken() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return (
    <Dialog
      title="Simpan API key Anda"
      subtitle="Token ini dapat disalin kembali kapan saja dari menu Token pada kartu device."
      onClose={onClose}
    >
      <Input readOnly value={value} aria-label="API key baru" />
      <div className="dialog-actions">
        <Button onClick={() => void copyToken()}>{copied ? 'Token tersalin' : 'Salin token'}</Button>
        <Button className="secondary" onClick={onClose}>
          Selesai
        </Button>
      </div>
    </Dialog>
  );
}
function ApiCodeBlock({ code, language }: { code: string; language: 'bash' | 'json' }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    window.setTimeout(() => setCopyState('idle'), 1800);
  }
  return (
    <div className="api-code-block">
      <div className="api-code-toolbar">
        <span>{language.toUpperCase()}</span>
        <button type="button" onClick={() => void copy()}>
          {copyState === 'copied' ? 'Tersalin' : copyState === 'failed' ? 'Gagal menyalin' : 'Salin kode'}
        </button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}
function ApiDocumentation() {
  const baseUrl = `${window.location.origin}/api/v1`;
  const token = 'iris-API_KEY_DEVICE_ANDA-wiga';
  const directCurl = `curl -X POST "${baseUrl}/messages/send" \\
  -H "X-API-Key: ${token}" \\
  -H "Content-Type: application/json" \\
  -d '{"phone":"081234567890","message":"Halo, pesanan Anda sudah kami terima."}'`;
  const templateCurl = `curl -X POST "${baseUrl}/messages/send" \\
  -H "X-API-Key: ${token}" \\
  -H "Content-Type: application/json" \\
  -d '{"phone":"081234567890","template_id":"ID_TEMPLATE_DARI_DAFTAR","parameters":{"name":"Nia","description":"pesanan #INV-001 telah dikirim"}}'`;
  const templateBody = `{
  "phone": "081234567890",
  "template_id": "ID_TEMPLATE_DARI_DAFTAR",
  "parameters": {
    "name": "Nia",
    "description": "pesanan #INV-001 telah dikirim"
  }
}`;
  return (
    <Card className="api-docs-card">
      <div className="api-docs-heading">
        <span className="device-stat-icon device-stat-icon-blue" aria-hidden="true">
          <NavigationGlyph icon="template" />
        </span>
        <div>
          <p className="eyebrow">PANDUAN INTEGRASI</p>
          <h2>Dokumentasi API</h2>
          <p className="muted">Kirim pesan dari aplikasi Anda menggunakan API key khusus device.</p>
        </div>
      </div>
      <div className="api-docs-notice">
        Satu token aktif tersedia untuk setiap device. Token dapat disalin kapan saja dari menu
        Token pada kartu device. Generate ulang akan langsung mencabut token sebelumnya. Simpan
        dengan aman di server aplikasi Anda; jangan letakkan di browser atau aplikasi publik.
      </div>
      <div className="api-docs-meta">
        <div><small>BASE URL</small><code>{baseUrl}</code></div>
        <div><small>AUTENTIKASI</small><code>Header: X-API-Key</code></div>
        <div><small>FORMAT</small><code>application/json</code></div>
      </div>

      <section className="api-docs-section">
        <h3>1. Prasyarat dan keamanan</h3>
        <ul>
          <li>Pastikan device pengirim berstatus <b>READY</b> dan API key belum dicabut.</li>
          <li>Setiap key hanya bisa mengirim melalui device yang terikat padanya.</li>
          <li>Nomor Indonesia seperti <code>081234567890</code> atau <code>+6281234567890</code> dinormalisasi otomatis ke format internasional.</li>
          <li>Driver mock hanya untuk simulasi dan tidak membuat sesi WhatsApp READY; gunakan <code>WA_DRIVER=real</code> untuk mengirim ke WhatsApp sungguhan.</li>
          <li>Batas default adalah 60 request API per menit dan 500 pesan per device per hari; administrator server dapat mengubahnya. Antrean memberi jeda 1–3 detik antar-pesan pada device yang sama.</li>
          <li>Jangan pernah mengirim API key ke frontend, source control, atau log aplikasi.</li>
        </ul>
      </section>

      <section className="api-docs-section">
        <h3>2. Daftar template</h3>
        <p>Ambil ID dan isi template yang tersedia di workspace key ini. Template menggunakan placeholder seperti <code>{'{{name}}'}</code> dan <code>{'{{description}}'}</code>.</p>
        <ApiCodeBlock language="bash" code={`curl -X GET "${baseUrl}/templates" \\
  -H "X-API-Key: ${token}"`} />
        <ApiCodeBlock language="json" code={`{
  "success": true,
  "data": [
    {
      "id": "clx_template_id",
      "name": "Contoh: Informasi pesanan",
      "content": "Halo {{name}}, {{description}}. Terima kasih telah menghubungi kami.",
      "updatedAt": "2026-12-17T08:00:00.000Z"
    }
  ]
}`} />
      </section>

      <section className="api-docs-section">
        <h3>3. Kirim pesan langsung</h3>
        <p>Pilih salah satu: <code>message</code> untuk teks langsung, atau <code>template_id</code> bersama <code>parameters</code>. Keduanya tidak boleh dikirim bersamaan.</p>
        <ApiCodeBlock language="bash" code={directCurl} />
        <ApiCodeBlock language="json" code={`{
  "phone": "081234567890",
  "message": "Halo, pesanan Anda sudah kami terima."
}`} />
      </section>

      <section className="api-docs-section">
        <h3>4. Kirim menggunakan template</h3>
        <p>Nama parameter harus sama persis dengan placeholder di isi template. Semua placeholder wajib diberi nilai berupa string.</p>
        <ApiCodeBlock language="bash" code={templateCurl} />
        <ApiCodeBlock language="json" code={templateBody} />
        <div className="api-docs-result"><b>Hasil render:</b> “Halo Nia, pesanan #INV-001 telah dikirim. Terima kasih telah menghubungi kami.”</div>
      </section>

      <section className="api-docs-section">
        <h3>5. Respons pengiriman</h3>
        <p>Respons sukses berarti pesan sudah masuk antrean, belum tentu sudah terkirim ke WhatsApp.</p>
        <ApiCodeBlock language="json" code={`{
  "success": true,
  "data": {
    "message_id": "msg_abc123def456",
    "instance_id": "clx_device_id",
    "to": "6281234567890",
    "status": "queued",
    "created_at": "2026-12-17T08:00:00.000Z"
  }
}`} />
        <p>Status pesan: <code>queued</code> → <code>sending</code> → <code>sent</code> atau <code>failed</code>.</p>
      </section>

      <section className="api-docs-section">
        <h3>6. Periksa status pesan</h3>
        <ApiCodeBlock language="bash" code={`curl -X GET "${baseUrl}/messages/ID_PESAN" \\
  -H "X-API-Key: ${token}"`} />
        <ApiCodeBlock language="json" code={`{
  "success": true,
  "data": {
    "message_id": "msg_abc123def456",
    "status": "sent",
    "updated_at": "2026-12-17T08:00:03.000Z"
  }
}`} />
      </section>

      <section className="api-docs-section">
        <h3>7. Endpoint tambahan</h3>
        <div className="api-endpoint-list">
          <div><span>GET</span><code>/instances</code><small>Melihat device yang terikat pada key.</small></div>
          <div><span>GET</span><code>/templates</code><small>Melihat template pesan workspace.</small></div>
          <div><span>POST</span><code>/messages/send</code><small>Mengirim teks atau pesan berbasis template.</small></div>
          <div><span>GET</span><code>/messages/:message_id</code><small>Memeriksa status pesan milik device key.</small></div>
        </div>
      </section>

      <section className="api-docs-section">
        <h3>8. Error yang umum</h3>
        <div className="api-error-list">
          <p><code>401 MISSING_API_KEY / INVALID_API_KEY</code><span>Periksa header dan nilai key.</span></p>
          <p><code>403 API_KEY_REVOKED / INSTANCE_KEY_MISMATCH</code><span>Key dicabut atau mencoba memakai device lain.</span></p>
          <p><code>400 INVALID_BODY / INVALID_PHONE / TEMPLATE_PARAMETERS_MISSING</code><span>Periksa format request dan parameter template.</span></p>
          <p><code>404 TEMPLATE_NOT_FOUND / NUMBER_NOT_REGISTERED / MESSAGE_NOT_FOUND</code><span>Template tidak tersedia, nomor belum terdaftar di WhatsApp, atau ID pesan tidak ditemukan.</span></p>
          <p><code>429 RATE_LIMITED</code><span>Batas pengiriman harian tercapai.</span></p>
          <p><code>503 SESSION_NOT_READY</code><span>Hubungkan device dan pastikan statusnya READY.</span></p>
        </div>
      </section>
    </Card>
  );
}
function ApiIntegrationPage() {
  return (
    <Shell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE / INTEGRASI</p>
          <h1>Integrasi API</h1>
          <p className="muted">Panduan lengkap mengirim pesan dari aplikasi Anda melalui API.</p>
        </div>
        <Link className="button secondary" to="/dashboard">Kembali ke device</Link>
      </div>
      <ApiDocumentation />
    </Shell>
  );
}

export function UserTable({
  users,
  onToggle,
  onCreateInstance,
}: {
  users: User[];
  onToggle: (user: User) => void;
  onCreateInstance: (user: User) => void;
}) {
  return (
    <div className="user-list">
      {users.map((user) => (
        <div className="user-row" key={user.id}>
          <div>
            <b>{user.name}</b>
            <small>
              @{user.username} · {user.instanceCount}/2 nomor
            </small>
          </div>
          <span>{user.active ? 'Aktif' : 'Nonaktif'}</span>
          <Button
            className="secondary compact"
            onClick={() => onCreateInstance(user)}
            disabled={!user.active || user.instanceCount >= 2}
            title={
              !user.active
                ? 'Pengguna nonaktif'
                : user.instanceCount >= 2
                  ? 'Batas dua nomor tercapai'
                  : 'Daftarkan instance untuk pengguna ini'
            }
          >
            Tambah nomor
          </Button>
          <Button className="secondary compact" onClick={() => onToggle(user)}>
            {user.active ? 'Nonaktifkan' : 'Aktifkan'}
          </Button>
        </div>
      ))}
    </div>
  );
}

function Login() {
  const [error, setError] = useState('');
  const navigate = useNavigate();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      await request<{ role: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: form.get('username'), password: form.get('password') }),
      });
      navigate('/dashboard');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Tidak dapat masuk.');
    }
  }
  return (
    <main className="login-page">
      <div className="login-orb login-orb-one" aria-hidden="true" />
      <div className="login-orb login-orb-two" aria-hidden="true" />
      <section className="login-layout">
        <div className="login-story">
          <div className="login-brand">
            <span className="login-brand-mark">
              <img src={CampusLogo} alt="Logo Institut Teknologi dan Bisnis Widya Gama Lumajang" />
            </span>
            <span>
              <strong>IRIS WIGA</strong>
              <small>INTEGRATED RELAY & INSTANT SERVICES</small>
            </span>
          </div>
          <div className="login-story-copy">
            <p className="login-kicker">
              <span /> PLATFORM KOMUNIKASI TERPADU
            </p>
            <h1>
              Percakapan bisnis,
              <br />
              <span>dalam satu kendali.</span>
            </h1>
            <p className="login-story-description">
              Kelola device WhatsApp, otomasi balasan, dan pengiriman pesan dari ruang kerja yang
              dirancang untuk tim Anda.
            </p>
            <div className="login-highlights" aria-label="Fitur IRIS WIGA">
              <div>
                <span>01</span>
                <p>
                  <strong>Terpusat</strong>
                  <small>Semua device dalam satu workspace</small>
                </p>
              </div>
              <div>
                <span>02</span>
                <p>
                  <strong>Terukur</strong>
                  <small>Pantau aktivitas dan log pengiriman</small>
                </p>
              </div>
              <div>
                <span>03</span>
                <p>
                  <strong>Terkontrol</strong>
                  <small>API key khusus untuk tiap device</small>
                </p>
              </div>
            </div>
          </div>
          <p className="login-story-footer">SIMPLE WORKFLOWS. BETTER CONVERSATIONS.</p>
        </div>
        <Card className="login-card">
          <div className="login-card-heading">
            <span className="login-card-mark">
              <img src={CampusLogo} alt="Logo Institut Teknologi dan Bisnis Widya Gama Lumajang" />
            </span>
            <p className="eyebrow">SECURE ACCESS</p>
            <h2>Selamat datang</h2>
            <p className="muted">Masuk ke workspace IRIS WIGA Anda.</p>
          </div>
          <form onSubmit={submit}>
            <label>
              Nama pengguna
              <Input
                name="username"
                autoComplete="username"
                placeholder="Masukkan nama pengguna"
                required
              />
            </label>
            <label>
              Kata sandi
              <Input
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="Masukkan kata sandi"
                required
              />
            </label>
            {error && <ToastNotice key={error} message={error} />}
            <Button type="submit">Masuk ke workspace</Button>
          </form>
          <div className="login-card-footer">
            <span />
            Sesi Anda dilindungi dengan autentikasi aman
          </div>
        </Card>
      </section>
    </main>
  );
}
type NavigationIcon = 'device' | 'send' | 'template' | 'automation' | 'poll' | 'submission' | 'faq' | 'users' | 'logout' | 'settings';
function NavigationGlyph({ icon }: { icon: NavigationIcon }) {
  const paths: Record<NavigationIcon, React.ReactNode> = {
    device: (
      <>
        <rect x="6" y="2.75" width="12" height="18.5" rx="2.5" />
        <path d="M10 18h4" />
      </>
    ),
    send: (
      <>
        <path d="m21 3-7.2 18-3.4-7.4L3 10.2 21 3Z" />
        <path d="M10.4 13.6 15 9" />
      </>
    ),
    template: (
      <>
        <path d="M7 3.5h7l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20V5a1.5 1.5 0 0 1 1-1.5Z" />
        <path d="M14 3.5V8h4M9 12h6M9 16h6" />
      </>
    ),
    automation: (
      <>
        <path d="m13 2-9 12h7l-1 8 10-13h-7l.5-7Z" />
      </>
    ),
    poll: (
      <>
        <path d="M5 20V12M12 20V4M19 20v-9" />
        <path d="M3 20.5h18" />
      </>
    ),
    submission: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="m8 10 1.5 1.5L12 9m2 2h3m-9 5 1.5 1.5L12 15m2 2h3" />
      </>
    ),
    faq: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.6 9a2.5 2.5 0 1 1 4.3 1.8c-1.2 1.1-1.9 1.4-1.9 3" />
        <path d="M12 17.5h.01" />
      </>
    ),
    users: (
      <>
        <path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20" />
        <circle cx="9.5" cy="7.5" r="3.5" />
        <path d="M17 11a3.5 3.5 0 1 0-1-6.8M21 20v-1.5a4 4 0 0 0-3-3.9" />
      </>
    ),
    logout: (
      <>
        <path d="M10 17l5-5-5-5M15 12H3" />
        <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m19.4 15 .1.1a1.7 1.7 0 1 1-2.4 2.4L17 17.4a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 1 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 1 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 1 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V4a1.7 1.7 0 1 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 1 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" />
      </>
    ),
  };
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[icon]}
    </svg>
  );
}

function Shell({ children, admin = false }: { children: React.ReactNode; admin?: boolean }) {
  const [isAdmin, setIsAdmin] = useState(admin);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!admin)
      void request<{ role: string }>('/auth/me')
        .then((me) => setIsAdmin(me.role === 'admin'))
        .catch(() => {});
    else setIsAdmin(true);
  }, [admin]);
  async function logout() {
    await request('/auth/logout', { method: 'POST' });
    navigate('/login');
  }
  const showAdmin = admin || isAdmin;
  const links: { to: string; label: string; icon: NavigationIcon }[] = [
    { to: '/dashboard', label: 'Device', icon: 'device' },
    { to: '/send', label: 'Kirim pesan', icon: 'send' },
    { to: '/automation', label: 'Auto-reply', icon: 'automation' },
    { to: '/templates', label: 'Template', icon: 'template' },
    { to: '/polls', label: 'Polling', icon: 'poll' },
    { to: '/submissions', label: 'Submission', icon: 'submission' },
    { to: '/faqs', label: 'Alur percakapan', icon: 'faq' },
    { to: '/settings', label: 'Pengaturan', icon: 'settings' },
  ];
  const mobileLinks = [
    { to: '/dashboard', label: 'Beranda', icon: 'device' as const },
    { to: '/send', label: 'Kirim pesan', icon: 'send' as const },
    { to: '/automation', label: 'Auto reply', icon: 'automation' as const },
    { to: '/templates', label: 'Template', icon: 'template' as const },
    { to: '/settings', label: 'Pengaturan', icon: 'settings' as const },
  ];
  const settingsPaths = ['/settings', '/polls', '/submissions', '/faqs', '/admin'];
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link to="/dashboard" className="wordmark">
          <span className="wordmark-icon">
            <img src={CampusLogo} alt="" aria-hidden="true" />
          </span>
          <span className="wordmark-name">
            <strong>IRIS WIGA</strong>
            <small>Integrated Relay &amp; Instant Services</small>
          </span>
        </Link>
        <button className="logout" onClick={() => void logout()}>
          Keluar
        </button>
      </header>
      <div className="layout">
        <aside className="sidebar">
          <span className="eyebrow">WORKSPACE</span>
          {links.map(({ to, label, icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/dashboard'}
              aria-label={label}
              title={label}
            >
              <NavigationGlyph icon={icon} />
              <span>{label}</span>
            </NavLink>
          ))}
          {showAdmin && (
            <>
              <span className="eyebrow admin-menu-label">ADMIN</span>
              <NavLink
                to="/admin"
                aria-label="Pengguna"
                title="Pengguna"
              >
                <NavigationGlyph icon="users" />
                <span>Pengguna</span>
              </NavLink>
            </>
          )}
          <button className="sidebar-logout" onClick={() => void logout()} aria-label="Keluar" title="Keluar">
            <NavigationGlyph icon="logout" />
            <span>Keluar</span>
          </button>
        </aside>
        <main className="content">{children}</main>
      </div>
      <nav className="bottom-nav">
        {mobileLinks.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/dashboard'}
            className={({ isActive }) =>
              isActive || (to === '/settings' && settingsPaths.includes(location.pathname)) ? 'active' : ''
            }
          >
            <NavigationGlyph icon={icon} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
function Dashboard({ admin = false }: { admin?: boolean }) {
  const [instances, setInstances] = useState<Instance[]>([]);
  const [keys, setKeys] = useState<WorkspaceApiKey[]>([]);
  const [newKey, setNewKey] = useState('');
  const [error, setError] = useState('');
  const [instanceDialog, setInstanceDialog] = useState(false);
  const [revokeId, setRevokeId] = useState('');
  const [rotateInstance, setRotateInstance] = useState<Instance | null>(null);
  const [connectDialogId, setConnectDialogId] = useState('');
  const [qr, setQr] = useState<{ instanceId: string; value: string } | null>(null);
  const [connectingId, setConnectingId] = useState('');
  const [editInstance, setEditInstance] = useState<Instance | null>(null);
  const [instanceLabel, setInstanceLabel] = useState('');
  const [deleteInstance, setDeleteInstance] = useState<Instance | null>(null);
  const [tokenInstanceId, setTokenInstanceId] = useState('');
  const [rotatedToken, setRotatedToken] = useState<{ instanceId: string; value: string } | null>(null);
  const [tokenCopied, setTokenCopied] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const [i, k] = await Promise.all([
        request<Instance[]>('/instances'),
        request<WorkspaceApiKey[]>('/keys'),
      ]);
      setInstances(i);
      setKeys(k);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat data.');
    }
  }, []);
  useEffect(() => {
    void refresh();
    const socket = io({ withCredentials: true });
    socket.on(
      'instance:status',
      (event: { instanceId: string; status: string; phone?: string | null }) => {
        setInstances((current) =>
          current.map((instance) =>
            instance.id === event.instanceId
              ? {
                  ...instance,
                  status: event.status,
                  ...(event.phone ? { phone: event.phone } : {}),
                }
              : instance,
          ),
        );
        if (event.status !== 'QR_PENDING')
          setQr((current) => (current?.instanceId === event.instanceId ? null : current));
      },
    );
    socket.on('instance:qr', (event: { instanceId: string; qr: string }) => {
      setQr({ instanceId: event.instanceId, value: event.qr });
    });
    return () => {
      socket.disconnect();
    };
  }, [refresh]);
  async function addInstance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = new FormData(event.currentTarget).get('label');
    try {
      const created = await request<Instance & { apiKey: string }>('/instances', {
        method: 'POST',
        body: JSON.stringify({ label }),
      });
      setInstanceDialog(false);
      setNewKey(created.apiKey);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menambahkan nomor.');
    }
  }
  async function rotateToken() {
    if (!rotateInstance) return;
    const instance = rotateInstance;
    setRotateInstance(null);
    try {
      const result = await request<{ key: string }>('/keys', {
        method: 'POST',
        body: JSON.stringify({ instance_id: instance.id }),
      });
      setRotatedToken({ instanceId: instance.id, value: result.key });
      setTokenCopied(false);
      setTokenInstanceId(instance.id);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat ulang token.');
    }
  }
  async function copyDeviceToken(key: WorkspaceApiKey) {
    try {
      const token = rotatedToken?.instanceId === tokenInstanceId
        ? rotatedToken.value
        : (await request<{ token: string }>(`/keys/${key.id}/reveal`, { method: 'POST' })).token;
      setRotatedToken({ instanceId: tokenInstanceId, value: token });
      await navigator.clipboard.writeText(token);
      setTokenCopied(true);
      window.setTimeout(() => setTokenCopied(false), 1800);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menyalin token.');
    }
  }
  async function revoke(id: string) {
    try {
      await request(`/keys/${id}`, { method: 'DELETE' });
      setRevokeId('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal mencabut key.');
    }
  }
  async function disconnect(instance: Instance) {
    try {
      await request(`/instances/${instance.id}/disconnect`, { method: 'POST' });
      setConnectDialogId('');
      setQr((current) => (current?.instanceId === instance.id ? null : current));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memutuskan device.');
    }
  }
  async function saveInstance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editInstance) return;
    try {
      await request(`/instances/${editInstance.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ label: instanceLabel }),
      });
      setEditInstance(null);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal mengubah device.');
    }
  }
  async function removeInstance() {
    if (!deleteInstance) return;
    try {
      await request(`/instances/${deleteInstance.id}`, { method: 'DELETE' });
      setDeleteInstance(null);
      setTokenInstanceId('');
      setConnectDialogId('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menghapus device.');
    }
  }
  async function connect(instance: Instance) {
    setError('');
    setConnectDialogId(instance.id);
    setConnectingId(instance.id);
    setInstances((current) =>
      current.map((item) => (item.id === instance.id ? { ...item, status: 'INITIALIZING' } : item)),
    );
    try {
      await request(`/instances/${instance.id}/connect`, { method: 'POST' });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menghubungkan device.');
      setInstances((current) =>
        current.map((item) => (item.id === instance.id ? { ...item, status: 'ERROR' } : item)),
      );
    } finally {
      setConnectingId('');
    }
  }
  const connectInstance = instances.find((item) => item.id === connectDialogId);
  const connectStatus = connectInstance?.status ?? '';
  const connectQr = qr && qr.instanceId === connectInstance?.id ? qr.value : undefined;
  const readyCount = instances.filter((instance) => instance.status === 'READY').length;
  const activeKeyCount = new Set(
    keys.filter((key) => !key.revokedAt && key.instanceId).map((key) => key.instanceId),
  ).size;
  return (
    <Shell admin={admin}>
      <div className="page-heading device-heading">
        <div>
          <p className="eyebrow">
            WORKSPACE <span>/</span> DEVICE CENTER
          </p>
          <h1>Device WhatsApp</h1>
          <p className="muted">
            Kelola koneksi WhatsApp dan kredensial pengiriman dalam satu tempat.
          </p>
        </div>
      </div>
      <div className="device-stats" aria-label="Ringkasan workspace">
        <Card className="device-stat">
          <span className="device-stat-icon device-stat-icon-orange" aria-hidden="true">
            <NavigationGlyph icon="device" />
          </span>
          <div>
            <small>Device terdaftar</small>
            <strong>
              {instances.length}
              <span> / 2</span>
            </strong>
          </div>
          <span className="device-stat-note">Batas workspace</span>
        </Card>
        <Card className="device-stat">
          <span className="device-stat-icon device-stat-icon-green" aria-hidden="true">
            <span className="device-live-dot" />
          </span>
          <div>
            <small>Siap digunakan</small>
            <strong>
              {readyCount}
              <span> device</span>
            </strong>
          </div>
          <span className="device-stat-note">Status terhubung</span>
        </Card>
        <Card className="device-stat">
          <span className="device-stat-icon device-stat-icon-blue" aria-hidden="true">
            <NavigationGlyph icon="template" />
          </span>
          <div>
            <small>API key aktif</small>
            <strong>
              {activeKeyCount}
              <span> key</span>
            </strong>
          </div>
          <span className="device-stat-note">Terikat ke device</span>
        </Card>
      </div>
      {error && <ToastNotice key={error} message={error} />}
      <div className="dashboard-grid device-grid">
        <div>
          <div className="section-heading device-section-heading">
            <div>
              <h2>Daftar device</h2>
              <p className="muted">Pilih device untuk memulai atau memantau sesi.</p>
            </div>
            <div className="device-section-actions">
              <span className="device-count-pill">{instances.length} dari 2</span>
              <Button onClick={() => setInstanceDialog(true)} disabled={instances.length >= 2}>
                <span className="button-plus" aria-hidden="true" />
                Tambah device
              </Button>
            </div>
          </div>
          {instances.length ? (
            <div className="instance-list">
              {instances.map((instance) => (
                <InstanceCard
                  key={instance.id}
                  instance={instance}
                  onConnect={(item) => void connect(item)}
                  onDisconnect={(item) => void disconnect(item)}
                  onToken={(item) => setTokenInstanceId(item.id)}
                  onEdit={(item) => { setEditInstance(item); setInstanceLabel(item.label); }}
                  onDelete={(item) => setDeleteInstance(item)}
                  connecting={connectingId === instance.id}
                />
              ))}
            </div>
          ) : (
            <Card className="device-empty-card">
              <EmptyState
                title="Belum ada device"
                detail="Tambahkan device WhatsApp pertama Anda."
              />
            </Card>
          )}
        </div>
      </div>
      <Card id="keys" className="keys-card device-keys-card">
        <div className="section-heading device-keys-heading">
          <div>
            <p className="eyebrow">INTEGRASI</p>
            <h2>API key per device</h2>
            <p className="muted">Maksimal satu token aktif pada tiap device. Token dapat disalin kapan saja melalui aksi Token pada kartu device.</p>
          </div>
          <Link className="button secondary api-docs-link" to="/integration">Dokumentasi API</Link>
        </div>
        {keys.filter((key) => !key.revokedAt).length ? (
          keys.filter((key) => !key.revokedAt).map((key) => (
            <div className="key-row" key={key.id}>
              <div>
                <b>{key.name}</b>
                <small>
                  {key.prefix}{key.prefix.startsWith('iris-') ? '••••••••-wiga' : '????????'} · {key.instance?.label ?? 'Device'}
                </small>
              </div>
              <Button className="danger-button compact" onClick={() => setRevokeId(key.id)}>
                Cabut
              </Button>
            </div>
          ))
        ) : (
          <EmptyState title="Belum ada token aktif" detail="Buka aksi Token pada device untuk membuat token pertamanya." />
        )}
      </Card>
      {connectInstance && (
        <QrPanel
          instanceLabel={connectInstance.label}
          status={connectStatus}
          qrValue={connectQr}
          onRetry={() => void connect(connectInstance)}
          onClose={() => setConnectDialogId('')}
        />
      )}
      {instanceDialog && (
        <Dialog
          title="Tambah device WhatsApp"
          subtitle="Beri nama agar device mudah dikenali."
          onClose={() => setInstanceDialog(false)}
        >
          <form className="dialog-form" onSubmit={(event) => void addInstance(event)}>
            <label>
              Nama device
              <Input
                name="label"
                autoFocus
                maxLength={80}
                placeholder="Contoh: CS Utama"
                required
              />
            </label>
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setInstanceDialog(false)}>
                Batal
              </Button>
              <Button type="submit">Buat device</Button>
            </div>
          </form>
        </Dialog>
      )}
      {editInstance && (
        <Dialog title="Ubah nama device" subtitle="Nama ini tampil di workspace dan dokumentasi integrasi." onClose={() => setEditInstance(null)}>
          <form className="dialog-form" onSubmit={(event) => void saveInstance(event)}>
            <label>Nama device<Input value={instanceLabel} onChange={(event) => setInstanceLabel(event.target.value)} autoFocus maxLength={80} required /></label>
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setEditInstance(null)}>Batal</Button>
              <Button type="submit">Simpan perubahan</Button>
            </div>
          </form>
        </Dialog>
      )}
      {deleteInstance && (
        <ConfirmDialog title="Hapus device?" detail={`Device “${deleteInstance.label}”, sesi, dan API key yang terikat akan dihapus. Tindakan ini tidak dapat dibatalkan.`} onClose={() => setDeleteInstance(null)} onConfirm={() => void removeInstance()} />
      )}
      {tokenInstanceId && (() => {
        const tokenInstance = instances.find((item) => item.id === tokenInstanceId);
        if (!tokenInstance) return null;
        const deviceKeys = keys
          .filter((key) => key.instanceId === tokenInstance.id && !key.revokedAt)
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
        return (
          <Dialog title="Token API device" subtitle={`Token hanya dapat mengirim melalui ${tokenInstance.label}.`} onClose={() => { setTokenInstanceId(''); setRotatedToken(null); }}>
            <div className="device-token-list">
              {deviceKeys.length ? deviceKeys.map((key) => (
                <div className="key-row" key={key.id}>
                  <div><b>Token aktif</b><small>{key.prefix}•••••••• · {key.name}</small></div>
                </div>
              )) : <EmptyState title="Belum ada token aktif" detail="Generate token untuk mulai mengakses API device ini." />}
              {deviceKeys[0] && !deviceKeys[0].canReveal && rotatedToken?.instanceId !== tokenInstance.id && (
                <div className="api-docs-notice">
                  Token ini dibuat sebelum fitur salin kapan saja tersedia. Generate ulang satu kali
                  untuk menyimpan token secara terenkripsi dan mengaktifkan penyalinan berikutnya.
                </div>
              )}
              {deviceKeys[0]?.canReveal && rotatedToken?.instanceId !== tokenInstance.id && (
                <div className="dialog-actions">
                  <Button type="button" className="secondary" onClick={() => void copyDeviceToken(deviceKeys[0])}>
                    Salin token
                  </Button>
                </div>
              )}
              {rotatedToken?.instanceId === tokenInstance.id && (
                <div className="token-reveal">
                  <label htmlFor="generated-device-token">TOKEN API DEVICE</label>
                  <div className="token-copy-row">
                    <Input id="generated-device-token" readOnly value={rotatedToken.value} aria-label="Token API device" />
                    <Button className="compact" type="button" onClick={() => void copyDeviceToken(deviceKeys[0])}>
                      {tokenCopied ? 'Tersalin' : 'Salin token'}
                    </Button>
                  </div>
                  <small>Token tersimpan terenkripsi dan dapat disalin kembali kapan saja.</small>
                </div>
              )}
            </div>
            <div className="dialog-actions">
              <Button type="button" onClick={() => setRotateInstance(tokenInstance)}>Generate ulang token</Button>
              <Button className="secondary" type="button" onClick={() => { setTokenInstanceId(''); setRotatedToken(null); }}>Selesai</Button>
            </div>
          </Dialog>
        );
      })()}
      {rotateInstance && (
        <ConfirmDialog
          title="Generate ulang token?"
          detail={`Token aktif untuk “${rotateInstance.label}” akan langsung dicabut dan diganti. Token baru tersimpan terenkripsi sehingga dapat disalin kapan saja.`}
          confirmLabel="Generate ulang"
          onClose={() => setRotateInstance(null)}
          onConfirm={() => void rotateToken()}
        />
      )}
      {revokeId && (
        <ConfirmDialog
          title="Cabut API key?"
          detail="Integrasi yang menggunakan key ini tidak dapat mengirim pesan lagi."
          confirmLabel="Cabut key"
          onClose={() => setRevokeId('')}
          onConfirm={() => void revoke(revokeId)}
        />
      )}
      {newKey && <ApiKeyModal value={newKey} onClose={() => setNewKey('')} />}
    </Shell>
  );
}
function SendMessagePage({ admin = false }: { admin?: boolean }) {
  const [instances, setInstances] = useState<Instance[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [logs, setLogs] = useState<MessageLog[]>([]);
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [selectedInstanceId, setSelectedInstanceId] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [logFilter, setLogFilter] = useState('all');
  const [lastSentId, setLastSentId] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendComposerOpen, setSendComposerOpen] = useState(false);
  const [sendConfirmOpen, setSendConfirmOpen] = useState(false);
  const [sendModalError, setSendModalError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [logsError, setLogsError] = useState('');
  const refreshLogs = useCallback(async () => {
    try {
      setLogs(await request<MessageLog[]>('/messages/logs'));
      setLogsError('');
    } catch (cause) {
      setLogsError(cause instanceof Error ? cause.message : 'Log pesan gagal dimuat.');
    }
  }, []);
  useEffect(() => {
    let active = true;
    void Promise.all([request<Instance[]>('/instances'), request<Template[]>('/templates')])
      .then(([devices, savedTemplates]) => {
        if (!active) return;
        setInstances(devices);
        setTemplates(savedTemplates);
        setSelectedInstanceId(devices.find((item) => item.status === 'READY')?.id ?? '');
      })
      .catch(
        (cause) =>
          active && setError(cause instanceof Error ? cause.message : 'Gagal memuat workspace.'),
      )
      .finally(() => active && setIsLoading(false));
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    void refreshLogs();
    const interval = window.setInterval(() => void refreshLogs(), 4000);
    return () => window.clearInterval(interval);
  }, [refreshLogs]);
  async function sendMessage() {
    setSendModalError('');
    setIsSending(true);
    try {
      const sent = await request<{ message_id: string; status: string }>('/messages/send', {
        method: 'POST',
        body: JSON.stringify({
          phone,
          message,
          instance_id: selectedInstanceId || undefined,
        }),
      });
      setLastSentId(sent.message_id);
      setSendComposerOpen(false);
      setSendConfirmOpen(false);
      setPhone('');
      setMessage('');
      setSelectedTemplateId('');
      await refreshLogs();
    } catch (cause) {
      setSendModalError(cause instanceof Error ? cause.message : 'Pesan gagal dikirim.');
    } finally {
      setIsSending(false);
    }
  }
  const readyDevices = instances.filter((item) => item.status === 'READY');
  const selectedReadyDevice = readyDevices.find((item) => item.id === selectedInstanceId);
  const selectedLog = logs.find((log) => log.message_id === lastSentId);
  const today = new Date().toDateString();
  const sentToday = logs.filter(
    (log) => log.status === 'sent' && new Date(log.created_at).toDateString() === today,
  ).length;
  const processingCount = logs.filter((log) => ['queued', 'sending'].includes(log.status)).length;
  const failedCount = logs.filter((log) => log.status === 'failed').length;
  const visibleLogs = logs.filter((log) => logFilter === 'all' || log.status === logFilter);
  function closeSendComposer() {
    if (isSending) return;
    setSendComposerOpen(false);
    setSendConfirmOpen(false);
    setSendModalError('');
  }
  function chooseTemplate(id: string) {
    setSelectedTemplateId(id);
    if (id) {
      const template = templates.find((item) => item.id === id);
      if (template) setMessage(template.content);
    }
  }
  function statusLabel(status: string) {
    return (
      {
        queued: 'Dalam antrean',
        sending: 'Sedang dikirim',
        sent: 'Terkirim',
        failed: 'Gagal',
      }[status] ?? status
    );
  }
  function errorLabel(code: string | null) {
    return (
      {
        NUMBER_NOT_REGISTERED: 'Nomor tidak terdaftar di WhatsApp.',
        SEND_FAILED: 'WhatsApp gagal menerima pesan.',
      }[code ?? ''] ?? (code ? `Kode: ${code}` : '')
    );
  }
  return (
    <Shell admin={admin}>
      <div className="page-heading send-page-heading">
        <div>
          <p className="eyebrow">
            WORKSPACE <span>/</span> MESSAGING
          </p>
          <h1>Kirim pesan</h1>
          <p className="muted">
            Kelola pesan keluar dan pantau aktivitas pengiriman dari satu tempat.
          </p>
        </div>
        <Button
          className="send-new-message-button"
          onClick={() => {
            setSendConfirmOpen(false);
            setSendComposerOpen(true);
          }}
          disabled={isLoading}
        >
          <PaperPlaneIcon aria-hidden="true" />
          Tambah pesan baru
        </Button>
      </div>
      {error && (
        <ToastNotice key={error} message={error} />
      )}
      {selectedLog && (
        <div
          className={`send-live-status status-${selectedLog.status}`}
          role="status"
          aria-live="polite"
        >
          <PaperPlaneIcon role="img" aria-label="Status pengiriman pesan" />
          <div>
            <strong>{statusLabel(selectedLog.status)}</strong>
            <span>
              {selectedLog.status === 'queued' || selectedLog.status === 'sending'
                ? 'Pembaruan status muncul otomatis di log.'
                : `Tujuan ${selectedLog.to} · ${selectedLog.instance_label}`}
            </span>
          </div>
          <StatusBadge status={selectedLog.status} />
        </div>
      )}
      <div className="send-home-layout">
        <Card className="send-launch-card">
          <div className="send-launch-copy">
            <span className="send-launch-mark">
              <PaperPlaneIcon aria-hidden="true" />
            </span>
            <div>
              <span className="send-launch-kicker">KIRIM PESAN WHATSAPP</span>
              <h2>Mulai percakapan baru</h2>
              <p>
                Susun pesan, pilih device pengirim, lalu pantau prosesnya melalui log aktivitas.
              </p>
            </div>
          </div>
          <div className="send-launch-status">
            <span className={readyDevices.length ? 'send-online-dot' : 'send-offline-dot'} />
            <span>
              {readyDevices.length
                ? `${readyDevices.length} device siap digunakan`
                : 'Belum ada device yang siap'}
            </span>
          </div>
        </Card>
        <div className="send-metrics" aria-label="Ringkasan pengiriman">
          <Card className="send-metric">
            <span>Terkirim hari ini</span>
            <strong>{sentToday}</strong>
          </Card>
          <Card className="send-metric">
            <span>Dalam proses</span>
            <strong>{processingCount}</strong>
          </Card>
          <Card className="send-metric">
            <span>Gagal</span>
            <strong>{failedCount}</strong>
          </Card>
        </div>
      </div>
      <Card className="message-log-card">
        <div className="send-log-heading">
          <div>
            <span className="send-step">AKTIVITAS WORKSPACE</span>
            <h2>Log pengiriman</h2>
            <p className="muted">50 aktivitas terbaru. Isi pesan tidak dicatat.</p>
          </div>
          <Button className="secondary compact" type="button" onClick={() => void refreshLogs()}>
            Muat ulang
          </Button>
        </div>
        <div className="log-filters" role="group" aria-label="Filter log pengiriman">
          {[
            ['all', 'Semua'],
            ['queued', 'Antrean'],
            ['sending', 'Mengirim'],
            ['sent', 'Terkirim'],
            ['failed', 'Gagal'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={logFilter === value ? 'log-filter active' : 'log-filter'}
              aria-pressed={logFilter === value}
              onClick={() => setLogFilter(value)}
            >
              {label}
              {value === 'all' && <span>{logs.length}</span>}
            </button>
          ))}
        </div>
        {logsError ? (
          <ToastNotice key={logsError} message={logsError} />
        ) : visibleLogs.length === 0 ? (
          <EmptyState
            title="Belum ada log pengiriman"
            detail="Pesan yang dikirim workspace akan muncul di sini."
          />
        ) : (
          <div className="message-log-list" aria-live="polite">
            {visibleLogs.map((log) => (
              <article className="message-log-row" key={log.message_id}>
                <div className="message-log-icon" aria-hidden="true">
                  {log.status === 'sent' ? '✓' : log.status === 'failed' ? '!' : '↗'}
                </div>
                <div className="message-log-main">
                  <strong>{log.to}</strong>
                  <span>
                    {log.instance_label} ·{' '}
                    {new Date(log.created_at).toLocaleString('id-ID', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                  {log.errorCode && <small>{errorLabel(log.errorCode)}</small>}
                </div>
                <StatusBadge status={log.status} />
              </article>
            ))}
          </div>
        )}
        <p className="log-refresh-hint">
          Status antrean diperbarui otomatis setiap beberapa detik.
        </p>
      </Card>
      {sendComposerOpen && (
        <Dialog
          title={sendConfirmOpen ? 'Konfirmasi pengiriman' : 'Pesan baru'}
          subtitle={
            sendConfirmOpen
              ? 'Pastikan device, nomor tujuan, dan isi pesan sudah benar.'
              : 'Susun pesan WhatsApp Anda dengan mudah.'
          }
          className={sendConfirmOpen ? 'send-confirm-dialog' : 'send-compose-dialog'}
          onClose={closeSendComposer}
        >
          {sendConfirmOpen ? (
            <>
              <div className="send-confirm-details">
                <div className="send-confirm-device">
                  <span className="send-confirm-device-icon" aria-hidden="true">
                    <NavigationGlyph icon="device" />
                  </span>
                  <div>
                    <small>DEVICE PENGIRIM</small>
                    <strong>{selectedReadyDevice?.label ?? 'Device tidak tersedia'}</strong>
                  </div>
                  <span className="send-confirm-ready">Siap</span>
                </div>
                <div className="send-confirm-recipient">
                  <small>NOMOR TUJUAN</small>
                  <strong>{phone.trim()}</strong>
                </div>
                <div className="send-confirm-message">
                  <small>ISI PESAN</small>
                  <p>{message}</p>
                  <span>{message.length.toLocaleString('id-ID')} karakter</span>
                </div>
                <div className="send-confirm-note">
                  <span aria-hidden="true">i</span>
                  <p>
                    Pesan akan dimasukkan ke antrean dan statusnya dapat dipantau di log pengiriman.
                  </p>
                </div>
              </div>
              {sendModalError && (
                <ToastNotice key={sendModalError} message={sendModalError} />
              )}
              <div className="dialog-actions send-confirm-actions">
                <Button
                  className="secondary"
                  type="button"
                  onClick={() => {
                    setSendModalError('');
                    setSendConfirmOpen(false);
                  }}
                  disabled={isSending}
                >
                  Kembali
                </Button>
                <Button
                  type="button"
                  onClick={() => void sendMessage()}
                  disabled={isSending || !selectedReadyDevice}
                >
                  {isSending ? (
                    <>
                      <span className="send-spinner" aria-hidden="true" /> Mengirim...
                    </>
                  ) : (
                    <>
                      <PaperPlaneIcon aria-hidden="true" /> Kirim sekarang
                    </>
                  )}
                </Button>
              </div>
            </>
          ) : (
            <form
              className="stack-form send-form send-compose-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (!selectedReadyDevice) {
                  setSendModalError('Pilih device yang siap digunakan.');
                  return;
                }
                setSendModalError('');
                setSendConfirmOpen(true);
              }}
            >
              {isLoading ? (
                <p className="muted" role="status">
                  Memuat workspace...
                </p>
              ) : (
                <>
                  <label>
                    Device pengirim
                    <SearchableSelect
                      value={selectedInstanceId}
                      onChange={setSelectedInstanceId}
                      options={readyDevices.map((item) => ({ value: item.id, label: item.label }))}
                      placeholder="Pilih device siap"
                      searchPlaceholder="Cari device..."
                      disabled={!readyDevices.length}
                      required
                      name="instance_id"
                    />
                  </label>
                  <label>
                    Nomor tujuan
                    <Input
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="08xxxxxxxxxx atau 628xxxxxxxxxx"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      required
                    />
                    <small className="field-hint">
                      Nomor dinormalisasi otomatis ke format 62 sebelum dikirim.
                    </small>
                  </label>
                  <label>
                    Template pesan
                    <SearchableSelect
                      value={selectedTemplateId}
                      onChange={chooseTemplate}
                      options={[
                        { value: '', label: 'Tulis pesan baru' },
                        ...templates.map((template) => ({
                          value: template.id,
                          label: template.name,
                        })),
                      ]}
                      placeholder="Tulis pesan baru"
                      searchPlaceholder="Cari template..."
                    />
                  </label>
                  <label>
                    Isi pesan
                    <textarea
                      className="input textarea send-textarea"
                      rows={5}
                      maxLength={4096}
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      onKeyDown={(event) => {
                        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                          event.preventDefault();
                          event.currentTarget.form?.requestSubmit();
                        }
                      }}
                      placeholder="Tulis pesan yang ingin dikirim..."
                      required
                    />
                    <span className="message-counter">
                      {message.length.toLocaleString('id-ID')} / 4.096 karakter Â· Ctrl/⌘ + Enter
                    </span>
                  </label>
                  <div className="send-compose-preview">
                    <div>
                      <small>PRATINJAU PESAN</small>
                      <span>Untuk {phone.trim() || 'nomor tujuan'}</span>
                    </div>
                    <p>{message || 'Isi pesan Anda akan tampil di sini.'}</p>
                  </div>
                  {!readyDevices.length && (
                    <div className="notice send-device-notice">
                      Belum ada device siap. Hubungkan device terlebih dahulu dari menu Device.
                    </div>
                  )}
                  {sendModalError && (
                    <ToastNotice key={sendModalError} message={sendModalError} />
                  )}
                  <div className="dialog-actions send-compose-actions">
                    <Button className="secondary" type="button" onClick={closeSendComposer}>
                      Batal
                    </Button>
                    <Button
                      type="submit"
                      disabled={!readyDevices.length || !phone.trim() || !message.trim()}
                    >
                      <PaperPlaneIcon aria-hidden="true" /> Tinjau pengiriman
                    </Button>
                  </div>
                </>
              )}
            </form>
          )}
        </Dialog>
      )}
    </Shell>
  );
}

function TemplatesPage({ admin = false }: { admin?: boolean }) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState('');
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState('');
  const refresh = useCallback(async () => {
    try {
      setTemplates(await request<Template[]>('/templates'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat template.');
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  function openCreate() {
    setEditingId('');
    setName('');
    setContent('');
    setDialogOpen(true);
  }
  function edit(template: Template) {
    setEditingId(template.id);
    setName(template.name);
    setContent(template.content);
    setDialogOpen(true);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      await request(`/templates${editingId ? `/${editingId}` : ''}`, {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({ name, content }),
      });
      setDialogOpen(false);
      setName('');
      setContent('');
      setEditingId('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menyimpan template.');
    }
  }
  async function remove(id: string) {
    try {
      await request(`/templates/${id}`, { method: 'DELETE' });
      setDeleteId('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menghapus template.');
    }
  }
  const placeholderCount = templates.reduce(
    (total, template) => total + (template.content.match(/\{\{\s*[^}]+\s*\}\}/g)?.length ?? 0),
    0,
  );
  return (
    <Shell admin={admin}>
      <div className="page-heading template-heading">
        <div>
          <p className="eyebrow">WORKSPACE / MESSAGING</p>
          <h1>Template pesan</h1>
          <p className="muted">Pustaka pesan siap pakai untuk komunikasi yang konsisten.</p>
        </div>
        <Button onClick={openCreate}>Buat template</Button>
      </div>
      {error && <ToastNotice key={error} message={error} />}
      <section className="template-overview responder-card">
        <div className="template-overview-icon"><NavigationGlyph icon="template" /></div>
        <div className="template-overview-copy">
          <span className="template-overline">PUSTAKA PESAN</span>
          <h2>Pesan konsisten, lebih cepat dikirim</h2>
          <p>Simpan format pesan dan gunakan placeholder seperti {'{{name}}'} untuk personalisasi.</p>
        </div>
        <div className="template-overview-stats">
          <span><strong>{templates.length}</strong> template</span>
          <span><strong>{placeholderCount}</strong> placeholder</span>
        </div>
      </section>
      <Card className="users-card responder-card template-library-card">
        <div className="section-heading">
          <div><h2>Template tersimpan</h2><p className="muted">Kelola dan perbarui pesan yang digunakan workspace.</p></div>
          <span className="template-count">{templates.length} template</span>
        </div>
        {templates.length ? (
          templates.map((template) => (
            <div className="template-row template-library-item" key={template.id}>
              <div className="template-row-icon"><NavigationGlyph icon="template" /></div>
              <div className="template-library-copy">
                <div className="template-library-title">
                  <b>{template.name}</b>
                  {template.content.includes('{{') && <span className="template-variable-badge">Personalizable</span>}
                </div>
                <p>{template.content}</p>
                <small>{template.content.length} karakter{template.content.includes('{{') ? ' · Menggunakan placeholder' : ''}</small>
              </div>
              <div className="form-actions">
                <Button className="secondary compact" onClick={() => edit(template)}>
                  Ubah
                </Button>
                <Button className="danger-button compact" onClick={() => setDeleteId(template.id)}>
                  Hapus
                </Button>
              </div>
            </div>
          ))
        ) : (
          <EmptyState
            title="Belum ada template"
            detail="Mulai dengan membuat template pesan pertama Anda."
          />
        )}
      </Card>
      {dialogOpen && (
        <Dialog
          title={editingId ? 'Ubah template' : 'Buat template'}
          subtitle="Simpan teks agar dapat digunakan kembali saat mengirim pesan."
          onClose={() => setDialogOpen(false)}
        >
          <form className="dialog-form" onSubmit={(event) => void save(event)}>
            <label>
              Nama template
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoFocus
                maxLength={80}
                required
              />
            </label>
            <label>
              Isi pesan
              <textarea
                className="input textarea"
                rows={5}
                maxLength={4096}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                required
              />
              <small className="form-hint">Parameter untuk API dapat ditulis sebagai {'{{name}}'}, {'{{description}}'}, atau nama lain yang Anda tentukan.</small>
            </label>
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit">{editingId ? 'Simpan perubahan' : 'Simpan template'}</Button>
            </div>
          </form>
        </Dialog>
      )}
      {deleteId && (
        <ConfirmDialog
          title="Hapus template?"
          detail="Template yang dihapus tidak dapat dipulihkan."
          onClose={() => setDeleteId('')}
          onConfirm={() => void remove(deleteId)}
        />
      )}
    </Shell>
  );
}

function AutoReplyPage({ admin = false }: { admin?: boolean }) {
  const [mobilePanel, setMobilePanel] = useState<'summary' | 'rules'>('summary');
  const [enabled, setEnabled] = useState(false);
  const [fallbackEnabled, setFallbackEnabled] = useState(false);
  const [fallbackMessage, setFallbackMessage] = useState('');
  const [rules, setRules] = useState<AutoReplyRule[]>([]);
  const [polls, setPolls] = useState<PollTemplate[]>([]);
  const [submissionForms, setSubmissionForms] = useState<SubmissionForm[]>([]);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [keyword, setKeyword] = useState('');
  const [matchMode, setMatchMode] = useState<AutoReplyRule['matchMode']>('contains');
  const [responseType, setResponseType] = useState<AutoReplyRule['responseType']>('text');
  const [pollId, setPollId] = useState('');
  const [submissionId, setSubmissionId] = useState('');
  const [response, setResponse] = useState('');
  const [instanceId, setInstanceId] = useState('');
  const [priority, setPriority] = useState('0');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [deleteId, setDeleteId] = useState('');
  const refresh = useCallback(async () => {
    try {
      const [setting, ruleList, deviceList, pollList, submissionList] = await Promise.all([
        request<{ enabled: boolean; fallbackEnabled: boolean; fallbackMessage: string | null }>('/auto-reply/settings'),
        request<AutoReplyRule[]>('/auto-reply/rules'),
        request<Instance[]>('/instances'),
        request<PollTemplate[]>('/polls'),
        request<SubmissionForm[]>('/submission-forms'),
      ]);
      setEnabled(setting.enabled);
      setFallbackEnabled(setting.fallbackEnabled);
      setFallbackMessage(setting.fallbackMessage ?? '');
      setRules(ruleList);
      setInstances(deviceList);
      setPolls(pollList);
      setSubmissionForms(submissionList);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat auto-reply.');
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaved(false);
    try {
      await request('/auto-reply/settings', {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          fallbackEnabled,
          fallbackMessage: fallbackEnabled ? fallbackMessage.trim() || null : null,
        }),
      });
      setSaved(true);
      setSettingsOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pengaturan gagal disimpan.');
    }
  }
  function openRule(rule?: AutoReplyRule) {
    setEditingId(rule?.id ?? '');
    setKeyword(rule?.keyword ?? '');
    setMatchMode(rule?.matchMode ?? 'contains');
    setResponseType(rule?.responseType ?? 'text');
    setResponse(rule?.responseType === 'poll' ? '' : rule?.response ?? '');
    setPollId(rule?.pollId ?? '');
    setSubmissionId(rule?.submissionId ?? '');
    setInstanceId(rule?.instanceId ?? '');
    setPriority(String(rule?.priority ?? 0));
    setRuleOpen(true);
  }
  async function saveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      await request(`/auto-reply/rules${editingId ? `/${editingId}` : ''}`, {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          keyword,
          matchMode,
          responseType,
          response: responseType === 'text' ? response : '',
          pollId: responseType === 'poll' ? pollId : null,
          submissionId: responseType === 'submission' ? submissionId : null,
          instanceId: instanceId || null,
          priority: Number(priority),
        }),
      });
      setRuleOpen(false);
      setEditingId('');
      setKeyword('');
      setMatchMode('contains');
      setResponseType('text');
      setPollId('');
      setSubmissionId('');
      setResponse('');
      setInstanceId('');
      setPriority('0');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Aturan gagal disimpan.');
    }
  }
  async function toggle(rule: AutoReplyRule) {
    try {
      await request(`/auto-reply/rules/${rule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Aturan gagal diperbarui.');
    }
  }
  async function remove(id: string) {
    try {
      await request(`/auto-reply/rules/${id}`, { method: 'DELETE' });
      setDeleteId('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Aturan gagal dihapus.');
    }
  }
  const activeRuleCount = rules.filter((rule) => rule.enabled).length;
  return (
    <Shell admin={admin}>
      <div className="page-heading device-heading auto-reply-heading">
        <div>
          <p className="eyebrow">WORKSPACE / AUTOMATION</p>
          <h1>Auto-reply</h1>
          <p className="muted">Atur balasan otomatis untuk kata kunci dan alur percakapan Anda.</p>
        </div>
        <Button onClick={() => openRule()}>Tambah aturan</Button>
      </div>
      {error && <ToastNotice key={error} message={error} />}
      {saved && <ToastNotice key="auto-reply-saved" message="Pengaturan auto-reply tersimpan." type="success" onDismiss={() => setSaved(false)} />}
      <div className="auto-reply-mobile-tabs" role="tablist" aria-label="Menu auto-reply">
        <span className={`auto-reply-mobile-indicator ${mobilePanel === 'rules' ? 'is-right' : ''}`} aria-hidden="true" />
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === 'summary'}
          aria-controls="auto-reply-summary-panel"
          className={mobilePanel === 'summary' ? 'is-selected' : ''}
          onClick={() => setMobilePanel('summary')}
        >
          Ringkasan
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === 'rules'}
          aria-controls="auto-reply-rules-panel"
          className={mobilePanel === 'rules' ? 'is-selected' : ''}
          onClick={() => setMobilePanel('rules')}
        >
          Aturan <span>{rules.length}</span>
        </button>
      </div>
      <div
        id="auto-reply-summary-panel"
        role="tabpanel"
        className={`auto-reply-mobile-panel ${mobilePanel === 'summary' ? 'is-active' : ''}`}
      >
      <section className="auto-reply-overview responder-card">
        <div className="auto-reply-overview-icon"><NavigationGlyph icon="automation" /></div>
        <div className="auto-reply-overview-copy">
          <span className="auto-reply-overline">STATUS OTOMATISASI</span>
          <h2>{enabled ? 'Siap merespons pesan' : 'Auto-reply sedang dijeda'}</h2>
          <p>{enabled ? 'Aturan aktif akan membalas pesan masuk secara otomatis.' : 'Aktifkan auto-reply untuk mulai mengirim balasan otomatis.'}</p>
        </div>
        <div className="auto-reply-overview-actions">
          <span className={`auto-reply-status ${enabled ? 'is-enabled' : ''}`}><i aria-hidden="true" />{enabled ? 'Aktif' : 'Nonaktif'}</span>
          <Button className="secondary" onClick={() => setSettingsOpen(true)}>Pengaturan</Button>
        </div>
        {fallbackEnabled && <div className="auto-reply-fallback"><span>Balasan default</span><p>{fallbackMessage}</p></div>}
      </section>
      <div className="auto-reply-metrics">
        <div className="auto-reply-metric responder-card"><span>Total aturan</span><strong>{rules.length}</strong><small>balasan terkonfigurasi</small></div>
        <div className="auto-reply-metric responder-card"><span>Aturan aktif</span><strong>{activeRuleCount}</strong><small>siap merespons pesan</small></div>
        <div className="auto-reply-metric responder-card"><span>Balasan default</span><strong className="auto-reply-metric-state">{fallbackEnabled ? 'Aktif' : 'Nonaktif'}</strong><small>untuk pesan tanpa kecocokan</small></div>
      </div>
      </div>
      <div
        id="auto-reply-rules-panel"
        role="tabpanel"
        className={`auto-reply-mobile-panel ${mobilePanel === 'rules' ? 'is-active' : ''}`}
      >
      <Card className="users-card responder-card auto-reply-rules-card">
        <div className="section-heading">
          <div><h2>Aturan balasan</h2><p className="muted">Kata kunci, polling, dan formulir untuk pesan masuk.</p></div>
          <span className="auto-reply-count">{rules.length} aturan</span>
        </div>
        {rules.length ? (
          rules.map((rule) => (
            <div className="template-row auto-reply-rule-row" key={rule.id}>
              <div>
                <div className="auto-reply-rule-title">
                  <b>{rule.keyword === '*' ? 'Semua pesan' : rule.keyword}</b>
                  <span className={`auto-reply-rule-kind kind-${rule.responseType}`}>
                    {rule.responseType === 'poll' ? 'Polling' : rule.responseType === 'submission' ? 'Submission' : 'Teks'}
                  </span>
                </div>
                <p>
                  {rule.responseType === 'poll'
                    ? `Polling: ${rule.poll?.name ?? 'Polling terpilih'}`
                    : rule.responseType === 'submission'
                      ? `Submission: ${rule.submission?.name ?? 'Form terpilih'}`
                      : rule.response}
                </p>
                <small className="auto-reply-rule-meta">
                  {autoReplyMatchModes.find((mode) => mode.value === rule.matchMode)?.label ?? 'Mengandung pesan'} ·{' '}
                  {rule.instanceId
                    ? (instances.find((item) => item.id === rule.instanceId)?.label ?? 'Device')
                    : 'Semua device'}{' '}
                  · Prioritas {rule.priority} · {rule.enabled ? 'Aktif' : 'Nonaktif'}
                </small>
              </div>
              <div className="form-actions auto-reply-rule-actions">
                <span className={`auto-reply-rule-state ${rule.enabled ? 'is-enabled' : ''}`}>{rule.enabled ? 'Aktif' : 'Nonaktif'}</span>
                <Button className="secondary compact" onClick={() => openRule(rule)}>
                  Ubah
                </Button>
                <Button className="secondary compact" onClick={() => void toggle(rule)}>
                  {rule.enabled ? 'Nonaktifkan' : 'Aktifkan'}
                </Button>
                <Button className="danger-button compact" onClick={() => setDeleteId(rule.id)}>
                  Hapus
                </Button>
              </div>
            </div>
          ))
        ) : (
          <EmptyState title="Belum ada aturan" detail="Buat aturan kata kunci pertama Anda." />
        )}
      </Card>
      </div>
      {settingsOpen && (
        <Dialog
          title="Pengaturan auto-reply"
          subtitle="Atur auto-reply utama dan pilih apakah pesan tanpa kecocokan mendapat balasan default."
          onClose={() => setSettingsOpen(false)}
        >
          <form className="dialog-form" onSubmit={(event) => void saveSettings(event)}>
            <label className="check-label">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
              />{' '}
              Aktifkan auto-reply
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={fallbackEnabled}
                onChange={(event) => setFallbackEnabled(event.target.checked)}
              />{' '}
              Aktifkan balasan default
            </label>
            {fallbackEnabled && (
              <label>
                Pesan balasan default
                <textarea
                  className="input textarea"
                  rows={3}
                  maxLength={1000}
                  value={fallbackMessage}
                  onChange={(event) => setFallbackMessage(event.target.value)}
                  placeholder="Dikirim jika pesan tidak cocok aturan kata kunci atau alur responder."
                  required
                />
              </label>
            )}
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setSettingsOpen(false)}>
                Batal
              </Button>
              <Button type="submit">Simpan pengaturan</Button>
            </div>
          </form>
        </Dialog>
      )}
      {ruleOpen && (
        <Dialog
          title={editingId ? 'Ubah aturan' : 'Tambah aturan kata kunci'}
          subtitle="Pilih logika pencocokan pesan, prioritas, dan cakupan device."
          onClose={() => setRuleOpen(false)}
        >
          <form className="dialog-form" onSubmit={(event) => void saveRule(event)}>
            <label>
              Pesan atau kata kunci
              <Input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                autoFocus
                maxLength={100}
                placeholder="Contoh: harga atau halo admin"
                required
              />
            </label>
            <label>
              Cocokkan pesan berdasarkan
              <SearchableSelect
                value={matchMode}
                onChange={(value) => setMatchMode(value as AutoReplyRule['matchMode'])}
                options={autoReplyMatchModes.map((mode) => ({ ...mode }))}
                placeholder="Pilih logika pencocokan"
                searchPlaceholder="Cari jenis pencocokan..."
              />
            </label>
            <label>
              Jenis pesan balasan
              <SearchableSelect
                value={responseType}
                onChange={(value) => setResponseType(value as AutoReplyRule['responseType'])}
                options={autoReplyResponseTypes.map((type) => ({ ...type }))}
                placeholder="Pilih jenis pesan"
              />
            </label>
            {responseType === 'text' ? (
              <label>
                Balasan
              <textarea
                className="input textarea"
                rows={3}
                maxLength={2000}
                value={response}
                onChange={(event) => setResponse(event.target.value)}
                required
              />
              </label>
            ) : responseType === 'poll' ? (
              <label>
                Pilih polling
                <SearchableSelect
                  value={pollId}
                  onChange={setPollId}
                  options={polls.map((poll) => ({ value: poll.id, label: poll.name }))}
                  placeholder="Pilih polling yang akan dikirim"
                  searchPlaceholder="Cari polling..."
                  required
                />
                {pollId ? (
                  <small className="muted">
                    {polls.find((poll) => poll.id === pollId)?.question}
                    {' · '}{polls.find((poll) => poll.id === pollId)?.options.length ?? 0} pilihan
                  </small>
                ) : (
                  <small className="muted">
                    Belum memilih polling. <Link to="/polls">Kelola polling</Link>
                  </small>
                )}
              </label>
            ) : (
              <label>
                Pilih form submission
                <SearchableSelect
                  value={submissionId}
                  onChange={setSubmissionId}
                  options={submissionForms.map((form) => ({ value: form.id, label: form.name }))}
                  placeholder="Pilih pertanyaan bertahap"
                  searchPlaceholder="Cari form submission..."
                  required
                />
                {submissionId ? (
                  <small className="muted">
                    {submissionForms.find((form) => form.id === submissionId)?.questions.length ?? 0} pertanyaan akan dikirim satu per satu.
                  </small>
                ) : (
                  <small className="muted">
                    Buat pertanyaan dahulu di <Link to="/submissions">menu Submission</Link>.
                  </small>
                )}
              </label>
            )}
            <label>
              Device
              <SearchableSelect
                value={instanceId}
                onChange={setInstanceId}
                options={[
                  { value: '', label: 'Semua device' },
                  ...instances.map((instance) => ({ value: instance.id, label: instance.label })),
                ]}
                placeholder="Semua device"
                searchPlaceholder="Cari device..."
              />
            </label>
            <label>
              Prioritas
              <Input
                type="number"
                min={0}
                max={100}
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
              />
            </label>
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setRuleOpen(false)}>
                Batal
              </Button>
              <Button type="submit">Simpan aturan</Button>
            </div>
          </form>
        </Dialog>
      )}
      {deleteId && (
        <ConfirmDialog
          title="Hapus aturan auto-reply?"
          detail="Aturan ini tidak akan digunakan untuk membalas pesan lagi."
          onClose={() => setDeleteId('')}
          onConfirm={() => void remove(deleteId)}
        />
      )}
    </Shell>
  );
}

function PollsPage({ admin = false }: { admin?: boolean }) {
  const [polls, setPolls] = useState<PollTemplate[]>([]);
  const [name, setName] = useState('');
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState('');
  const [allowMultipleAnswers, setAllowMultipleAnswers] = useState(false);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [deleteId, setDeleteId] = useState('');
  const refresh = useCallback(async () => {
    try {
      setPolls(await request<PollTemplate[]>('/polls'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat daftar polling.');
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  function openPoll(poll?: PollTemplate) {
    setEditingId(poll?.id ?? '');
    setName(poll?.name ?? '');
    setQuestion(poll?.question ?? '');
    setOptionsText(poll?.options.map((option) => option.text).join('\n') ?? '');
    setAllowMultipleAnswers(poll?.allowMultipleAnswers ?? false);
    setError('');
    setDialogOpen(true);
  }
  async function savePoll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const options = optionsText.split('\n').map((option) => option.trim()).filter(Boolean);
    try {
      await request(`/polls${editingId ? `/${editingId}` : ''}`, {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({ name, question, options, allowMultipleAnswers }),
      });
      setDialogOpen(false);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Polling gagal disimpan.');
    }
  }
  async function removePoll() {
    try {
      await request(`/polls/${deleteId}`, { method: 'DELETE' });
      setDeleteId('');
      await refresh();
    } catch (cause) {
      setDeleteId('');
      setError(cause instanceof Error ? cause.message : 'Polling gagal dihapus.');
    }
  }
  return (
    <Shell admin={admin}>
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE / AUTO-REPLY</p>
          <h1>Polling</h1>
          <p className="muted">Buat dan kelola polling yang dapat dipilih sebagai balasan otomatis.</p>
        </div>
        <Button onClick={() => openPoll()}>Buat polling</Button>
      </div>
      {error && <ToastNotice key={error} message={error} />}
      <Card className="users-card responder-card">
        <div className="section-heading">
          <h2>Polling tersimpan</h2>
          <span>{polls.length} polling</span>
        </div>
        {polls.length ? polls.map((poll) => (
          <div className="template-row" key={poll.id}>
            <div>
              <b>{poll.name}</b>
              <p>{poll.question}</p>
              <small>{poll.options.map((option) => option.text).join(' · ')} · {poll.allowMultipleAnswers ? 'Boleh pilih beberapa' : 'Satu pilihan'}</small>
            </div>
            <div className="form-actions">
              <Button className="secondary compact" onClick={() => openPoll(poll)}>Ubah</Button>
              <Button className="danger-button compact" onClick={() => setDeleteId(poll.id)}>Hapus</Button>
            </div>
          </div>
        )) : (
          <EmptyState title="Belum ada polling" detail="Buat polling di sini, lalu pilih sebagai balasan pada aturan auto-reply." />
        )}
      </Card>
      {dialogOpen && (
        <Dialog title={editingId ? 'Ubah polling' : 'Buat polling'} subtitle="Polling ini dapat digunakan ulang pada aturan auto-reply." onClose={() => setDialogOpen(false)}>
          <form className="dialog-form" onSubmit={(event) => void savePoll(event)}>
            <label>Nama polling<Input value={name} onChange={(event) => setName(event.target.value)} autoFocus maxLength={80} required /></label>
            <label>Pertanyaan<textarea className="input textarea" rows={2} value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={256} required /></label>
            <label>Pilihan jawaban<textarea className="input textarea" rows={5} value={optionsText} onChange={(event) => setOptionsText(event.target.value)} placeholder={'Satu pilihan per baris\nContoh: Ya\nTidak'} required /></label>
            <small className="form-hint">Masukkan 2–12 pilihan unik, masing-masing pada baris tersendiri.</small>
            <label className="check-label"><input type="checkbox" checked={allowMultipleAnswers} onChange={(event) => setAllowMultipleAnswers(event.target.checked)} /> Boleh memilih lebih dari satu jawaban</label>
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setDialogOpen(false)}>Batal</Button>
              <Button type="submit">{editingId ? 'Simpan perubahan' : 'Simpan polling'}</Button>
            </div>
          </form>
        </Dialog>
      )}
      {deleteId && <ConfirmDialog title="Hapus polling?" detail="Polling yang sedang dipakai aturan auto-reply tidak dapat dihapus. Ubah aturan tersebut terlebih dahulu." onClose={() => setDeleteId('')} onConfirm={() => void removePoll()} />}
    </Shell>
  );
}

function SubmissionsPage({ admin = false }: { admin?: boolean }) {
  const [forms, setForms] = useState<SubmissionForm[]>([]);
  const [records, setRecords] = useState<SubmissionRecord[]>([]);
  const [name, setName] = useState('');
  const [questionsText, setQuestionsText] = useState('');
  const [completionMessage, setCompletionMessage] = useState('Terima kasih! Data Anda sudah kami terima.');
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [deleteId, setDeleteId] = useState('');
  const [expandedId, setExpandedId] = useState('');
  const [exporting, setExporting] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const [formList, recordList] = await Promise.all([
        request<SubmissionForm[]>('/submission-forms'),
        request<SubmissionRecord[]>('/submission-records'),
      ]);
      setForms(formList);
      setRecords(recordList);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat data submission.');
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  function openForm(form?: SubmissionForm) {
    setEditingId(form?.id ?? '');
    setName(form?.name ?? '');
    setQuestionsText(form?.questions.map((item) => item.question).join('\n') ?? '');
    setCompletionMessage(form?.completionMessage ?? 'Terima kasih! Data Anda sudah kami terima.');
    setError('');
    setDialogOpen(true);
  }
  async function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const questions = questionsText.split('\n').map((question) => question.trim()).filter(Boolean);
    try {
      await request(`/submission-forms${editingId ? `/${editingId}` : ''}`, {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({ name, questions, completionMessage }),
      });
      setDialogOpen(false);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Form submission gagal disimpan.');
    }
  }
  async function removeForm() {
    try {
      await request(`/submission-forms/${deleteId}`, { method: 'DELETE' });
      setDeleteId('');
      await refresh();
    } catch (cause) {
      setDeleteId('');
      setError(cause instanceof Error ? cause.message : 'Form submission gagal dihapus.');
    }
  }
  async function exportRecords() {
    setExporting(true);
    setError('');
    try {
      const response = await fetch('/api/submission-records/export', { credentials: 'include' });
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as ApiResult<unknown> | null;
        throw new Error(result?.error?.message ?? 'Gagal mengekspor data submission.');
      }
      const blobUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      const disposition = response.headers.get('Content-Disposition') ?? '';
      const filename = disposition.match(/filename="([^"]+)"/)?.[1] ?? 'submission-responder.csv';
      link.href = blobUrl;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal mengekspor data submission.');
    } finally {
      setExporting(false);
    }
  }
  return (
    <Shell admin={admin}>
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE / AUTO-REPLY</p>
          <h1>Submission</h1>
          <p className="muted">Kumpulkan jawaban responder melalui pertanyaan bertahap dari WhatsApp.</p>
        </div>
        <div className="form-actions">
          <Button className="secondary" onClick={() => void exportRecords()} disabled={exporting || records.length === 0}>
            {exporting ? 'Menyiapkan ekspor…' : 'Ekspor ke Excel'}
          </Button>
          <Button onClick={() => openForm()}>Buat form</Button>
        </div>
      </div>
      {error && <ToastNotice key={error} message={error} />}
      <small className="form-hint">Ekspor menghasilkan file CSV yang dapat langsung dibuka di Excel dan berisi semua rekaman submission pada workspace ini.</small>
      <p className="notice">Pilih jenis pesan “Submission” pada aturan auto-reply untuk memulai alur tanya-jawab. Sesi responder berakhir setelah 15 menit tanpa jawaban.</p>
      <Card className="users-card responder-card">
        <div className="section-heading"><h2>Form pertanyaan</h2><span>{forms.length} form</span></div>
        {forms.length ? forms.map((form) => (
          <div className="template-row" key={form.id}>
            <div>
              <b>{form.name}</b>
              <p>{form.questions.length} pertanyaan</p>
              <small>{form.questions.map((item, index) => `${index + 1}. ${item.question}`).join(' · ')}</small>
            </div>
            <div className="form-actions">
              <Button className="secondary compact" onClick={() => openForm(form)}>Ubah</Button>
              <Button className="danger-button compact" onClick={() => setDeleteId(form.id)}>Hapus</Button>
            </div>
          </div>
        )) : <EmptyState title="Belum ada form submission" detail="Buat pertanyaan untuk mulai mengumpulkan data responder." />}
      </Card>
      <Card className="users-card responder-card">
        <div className="section-heading"><h2>Jawaban responder</h2><span>{records.length} terbaru</span></div>
        {records.length ? records.map((record) => (
          <div className="template-row" key={record.id}>
            <div>
              <b>{record.formName} · {record.senderPhone}</b>
              <p>{record.status === 'completed' ? 'Selesai' : record.status === 'expired' ? 'Kedaluwarsa' : 'Sedang berjalan'}</p>
              <small>{new Date(record.createdAt).toLocaleString('id-ID')} · {record.instance?.label ?? 'Device dihapus'} · {record.answers.length} jawaban</small>
              {expandedId === record.id && (
                <div className="submission-answer-list">
                  {record.answers.length ? record.answers.map((answer) => (
                    <div key={answer.id}><b>{answer.question}</b><p>{answer.answer}</p></div>
                  )) : <small>Belum ada jawaban yang diterima.</small>}
                </div>
              )}
            </div>
            <div className="form-actions">
              <Button className="secondary compact" onClick={() => setExpandedId(expandedId === record.id ? '' : record.id)}>
                {expandedId === record.id ? 'Tutup jawaban' : 'Lihat jawaban'}
              </Button>
            </div>
          </div>
        )) : <EmptyState title="Belum ada jawaban" detail="Jawaban akan muncul setelah responder menyelesaikan atau memulai form submission." />}
      </Card>
      {dialogOpen && (
        <Dialog title={editingId ? 'Ubah form submission' : 'Buat form submission'} subtitle="Pertanyaan dikirim satu per satu; setiap balasan responder disimpan sebagai jawaban." onClose={() => setDialogOpen(false)}>
          <form className="dialog-form" onSubmit={(event) => void saveForm(event)}>
            <label>Nama form<Input value={name} onChange={(event) => setName(event.target.value)} autoFocus maxLength={80} required /></label>
            <label>Pertanyaan<textarea className="input textarea" rows={5} value={questionsText} onChange={(event) => setQuestionsText(event.target.value)} placeholder={'Satu pertanyaan per baris\nContoh: Siapa nama Anda?\nApa nomor pesanan Anda?'} required /></label>
            <small className="form-hint">Masukkan 1–20 pertanyaan. Jawaban maksimal 2000 karakter.</small>
            <label>Pesan setelah selesai<textarea className="input textarea" rows={2} maxLength={1000} value={completionMessage} onChange={(event) => setCompletionMessage(event.target.value)} /></label>
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setDialogOpen(false)}>Batal</Button>
              <Button type="submit">{editingId ? 'Simpan perubahan' : 'Simpan form'}</Button>
            </div>
          </form>
        </Dialog>
      )}
      {deleteId && <ConfirmDialog title="Hapus form submission?" detail="Form yang masih dipakai aturan auto-reply atau memiliki data jawaban tidak dapat dihapus." onClose={() => setDeleteId('')} onConfirm={() => void removeForm()} />}
    </Shell>
  );
}

function FaqPage({ admin = false }: { admin?: boolean }) {
  const [items, setItems] = useState<FaqQuestion[]>([]);
  const [question, setQuestion] = useState('');
  const [keyword, setKeyword] = useState('');
  const [answer, setAnswer] = useState('');
  const [parentId, setParentId] = useState('');
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [deleteItem, setDeleteItem] = useState<FaqQuestion | null>(null);
  const refresh = useCallback(async () => {
    try {
      setItems(await request<FaqQuestion[]>('/faqs'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat alur responder.');
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const roots = items.filter((item) => !item.parentId);
  const childrenOf = (parentId: string) => items
    .filter((item) => item.parentId === parentId)
    .sort((left, right) => left.position - right.position);
  function descendantsOf(id: string, collected = new Set<string>()): Set<string> {
    if (!id) return collected;
    for (const child of childrenOf(id)) {
      if (collected.has(child.id)) continue;
      collected.add(child.id);
      descendantsOf(child.id, collected);
    }
    return collected;
  }
  function renderTreeNode(item: FaqQuestion, depth = 0, ancestors = new Set<string>()): React.ReactNode {
    if (ancestors.has(item.id)) return null;
    const nextAncestors = new Set(ancestors).add(item.id);
    return (
      <div className="responder-tree-node" key={item.id} style={{ '--tree-depth': depth } as React.CSSProperties}>
        <div className="template-row">
          <div>
            <b>{item.question}</b>
            {item.keyword && <small>Kata kunci: {item.keyword}</small>}
            {item.answer && <p>{item.answer}</p>}
          </div>
          <div className="form-actions">
            <Button className="secondary compact" onClick={() => openFaq(undefined, item.id)}>Tambah sub</Button>
            <Button className="secondary compact" onClick={() => openFaq(item)}>Ubah</Button>
            <Button className="secondary compact" onClick={() => void toggle(item)}>{item.enabled ? 'Nonaktifkan' : 'Aktifkan'}</Button>
            <Button className="danger-button compact" onClick={() => setDeleteItem(item)}>Hapus</Button>
          </div>
        </div>
        {childrenOf(item.id).map((child) => renderTreeNode(child, depth + 1, nextAncestors))}
      </div>
    );
  }
  function openFaq(item?: FaqQuestion, defaultParent = '') {
    setEditingId(item?.id ?? '');
    setQuestion(item?.question ?? '');
    setKeyword(item?.keyword ?? '');
    setAnswer(item?.answer ?? '');
    setParentId(item?.parentId ?? defaultParent);
    setDialogOpen(true);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      await request(`/faqs${editingId ? `/${editingId}` : ''}`, {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          question,
          keyword: keyword || null,
          answer: answer || null,
          parentId: parentId || null,
        }),
      });
      setDialogOpen(false);
      setEditingId('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pertanyaan gagal disimpan.');
    }
  }
  async function toggle(item: FaqQuestion) {
    try {
      await request(`/faqs/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pertanyaan gagal diperbarui.');
    }
  }
  async function remove(item: FaqQuestion) {
    try {
      await request(`/faqs/${item.id}`, { method: 'DELETE' });
      setDeleteItem(null);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pertanyaan gagal dihapus.');
    }
  }
  return (
    <Shell admin={admin}>
      <div className="page-heading device-heading">
        <div>
          <p className="eyebrow">WORKSPACE / RESPONDER</p>
          <h1>Alur responder</h1>
          <p className="muted">Susun percakapan bertingkat hingga submenu dan jawaban akhir.</p>
        </div>
        <Button onClick={() => openFaq()}>Tambah alur</Button>
      </div>
      {error && <ToastNotice key={error} message={error} />}
      <Card className="users-card responder-card">
        <div className="section-heading">
          <h2>Struktur percakapan</h2>
          <span>{items.length} node</span>
        </div>
        {roots.length ? (
          roots.map((root) => renderTreeNode(root))
        ) : (
          <EmptyState
            title="Belum ada alur responder"
            detail="Buat pemicu utama, lalu susun pilihan dan submenu sampai jawaban akhir."
          />
        )}
      </Card>
      {dialogOpen && (
        <Dialog
          title={editingId ? 'Ubah node responder' : parentId ? 'Tambah submenu' : 'Tambah alur utama'}
          subtitle="Node tanpa jawaban akan menampilkan pilihan anak sebagai submenu."
          onClose={() => setDialogOpen(false)}
        >
          <form className="dialog-form" onSubmit={(event) => void save(event)}>
            <label>
              Pertanyaan
              <Input
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                autoFocus
                maxLength={300}
                required
              />
            </label>
            <label>
              Kata kunci pemicu (opsional)
              <Input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                maxLength={100}
                placeholder="Jika kosong, gunakan teks pertanyaan"
              />
            </label>
            <label>
              Jawaban (kosongkan untuk membuat submenu)
              <textarea
                className="input textarea"
                rows={3}
                maxLength={2000}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
              />
            </label>
            <label>
              Induk percakapan
              <SearchableSelect
                value={parentId}
                onChange={setParentId}
                options={[
                  { value: '', label: 'Alur utama' },
                  ...items
                    .filter((item) => item.id !== editingId && !descendantsOf(editingId).has(item.id))
                    .map((item) => ({ value: item.id, label: item.question })),
                ]}
                placeholder="Alur utama"
                searchPlaceholder="Cari induk..."
              />
            </label>
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit">Simpan alur</Button>
            </div>
          </form>
        </Dialog>
      )}
      {deleteItem && (
        <ConfirmDialog
          title={deleteItem.parentId ? 'Hapus node responder?' : 'Hapus alur utama?'}
          detail={
            childrenOf(deleteItem.id).length
              ? 'Node ini dan seluruh submenu di bawahnya akan dihapus permanen.'
              : 'Node ini tidak dapat dipulihkan setelah dihapus.'
          }
          onClose={() => setDeleteItem(null)}
          onConfirm={() => void remove(deleteItem)}
        />
      )}
    </Shell>
  );
}

function AdminDashboard() {
  const [users, setUsers] = useState<User[]>([]);
  const [newKey, setNewKey] = useState('');
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [deviceUser, setDeviceUser] = useState<User | null>(null);
  const [toggleUser, setToggleUser] = useState<User | null>(null);
  const refresh = useCallback(async () => {
    try {
      setUsers(await request<User[]>('/admin/users'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat pengguna.');
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await request('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: form.get('username'),
          name: form.get('name'),
          password: form.get('password'),
        }),
      });
      setCreateOpen(false);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat pengguna.');
    }
  }
  async function toggle(user: User) {
    try {
      await request(`/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !user.active }),
      });
      setToggleUser(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memperbarui pengguna.');
    }
  }
  async function createInstance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deviceUser) return;
    const label = new FormData(event.currentTarget).get('label');
    try {
      const created = await request<{ apiKey: string }>(`/admin/users/${deviceUser.id}/instances`, {
        method: 'POST',
        body: JSON.stringify({ label }),
      });
      setDeviceUser(null);
      setNewKey(created.apiKey);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menambahkan nomor.');
    }
  }
  return (
    <Shell admin>
      <div className="page-heading">
        <div>
          <p className="eyebrow">DASHBOARD ADMIN</p>
          <h1>Pengguna</h1>
          <p className="muted">Buat akun dan kelola akses workspace pengguna.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>Buat pengguna</Button>
      </div>
      {error && <ToastNotice key={error} message={error} />}
      <Card className="users-card">
        <div className="section-heading">
          <h2>Daftar pengguna</h2>
          <span>{users.length} akun</span>
        </div>
        {users.length ? (
          <UserTable
            users={users}
            onToggle={(user) => setToggleUser(user)}
            onCreateInstance={(user) => setDeviceUser(user)}
          />
        ) : (
          <EmptyState
            title="Belum ada pengguna"
            detail="Buat akun pertama untuk mulai mengelola workspace."
          />
        )}
      </Card>
      {createOpen && (
        <Dialog
          title="Buat pengguna"
          subtitle="Akun akan langsung memiliki workspace operasional sendiri."
          onClose={() => setCreateOpen(false)}
        >
          <form className="dialog-form" onSubmit={(event) => void createUser(event)}>
            <label>
              Nama lengkap
              <Input name="name" autoFocus maxLength={120} required />
            </label>
            <label>
              Nama pengguna
              <Input name="username" minLength={3} maxLength={80} required />
            </label>
            <label>
              Kata sandi awal
              <Input
                name="password"
                type="password"
                minLength={6}
                autoComplete="new-password"
                required
              />
            </label>
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setCreateOpen(false)}>
                Batal
              </Button>
              <Button type="submit">Buat pengguna</Button>
            </div>
          </form>
        </Dialog>
      )}
      {deviceUser && (
        <Dialog
          title="Daftarkan device"
          subtitle={`Device akan menjadi milik workspace ${deviceUser.name}.`}
          onClose={() => setDeviceUser(null)}
        >
          <form className="dialog-form" onSubmit={(event) => void createInstance(event)}>
            <label>
              Nama device
              <Input
                name="label"
                autoFocus
                maxLength={80}
                placeholder="Contoh: Nomor layanan"
                required
              />
            </label>
            <div className="dialog-actions">
              <Button className="secondary" type="button" onClick={() => setDeviceUser(null)}>
                Batal
              </Button>
              <Button type="submit">Daftarkan device</Button>
            </div>
          </form>
        </Dialog>
      )}
      {toggleUser && (
        <ConfirmDialog
          title={toggleUser.active ? 'Nonaktifkan pengguna?' : 'Aktifkan pengguna?'}
          detail={
            toggleUser.active
              ? `${toggleUser.name} tidak dapat masuk atau menggunakan workspace sampai diaktifkan kembali.`
              : `${toggleUser.name} akan dapat masuk dan menggunakan workspace kembali.`
          }
          confirmLabel={toggleUser.active ? 'Nonaktifkan' : 'Aktifkan'}
          onClose={() => setToggleUser(null)}
          onConfirm={() => void toggle(toggleUser)}
        />
      )}
      {newKey && <ApiKeyModal value={newKey} onClose={() => setNewKey('')} />}
    </Shell>
  );
}
function SettingsPage() {
  type ProfileSummary = {
    role: string;
    username: string;
    name: string;
    workspace_id: string;
  };
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void request<ProfileSummary>('/auth/me')
      .then(setProfile)
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Profil tidak dapat dimuat.'));
  }, []);
  const settingsLinks = [
    { to: '/polls', label: 'Polling', detail: 'Kelola polling dan pilihan jawaban.', icon: 'poll' as const },
    { to: '/submissions', label: 'Submission', detail: 'Lihat formulir dan data submission.', icon: 'submission' as const },
    { to: '/faqs', label: 'Alur percakapan', detail: 'Atur FAQ dan alur balasan bertingkat.', icon: 'faq' as const },
    ...(profile?.role === 'admin'
      ? [{ to: '/admin', label: 'Pengguna', detail: 'Kelola akun dan akses workspace.', icon: 'users' as const }]
      : []),
  ];
  return (
    <Shell>
      <main>
        <div className="page-heading">
          <div>
            <p className="eyebrow">WORKSPACE</p>
            <h1>Pengaturan</h1>
            <p className="muted">Profil akun dan pengaturan operasional workspace.</p>
          </div>
        </div>
        <section className="settings-page-grid">
          <Card className="settings-profile-card">
            <div className="settings-profile-heading">
              <span className="settings-profile-avatar"><NavigationGlyph icon="users" /></span>
              <div>
                <span className="eyebrow">PROFIL &amp; AKUN</span>
                <h2>{profile?.name || profile?.username || 'Memuat profil…'}</h2>
                {profile && <p className="muted">@{profile.username} · {profile.role === 'admin' ? 'Administrator' : 'Pengguna'}</p>}
              </div>
            </div>
            <div className="settings-profile-workspace">
              <span>Workspace</span>
              <strong>{profile?.workspace_id ?? '—'}</strong>
            </div>
            {error && <p className="error-text">{error}</p>}
          </Card>
          <div className="settings-shortcuts">
            {settingsLinks.map(({ to, label, detail, icon }) => (
              <Link key={to} to={to} className="settings-shortcut">
                <span className="settings-shortcut-icon"><NavigationGlyph icon={icon} /></span>
                <span className="settings-shortcut-copy"><strong>{label}</strong><small>{detail}</small></span>
                <span className="settings-shortcut-arrow" aria-hidden="true">›</span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </Shell>
  );
}
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/admin" element={<ProtectedRoute requiredRole="admin"><AdminDashboard /></ProtectedRoute>} />
      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
      <Route path="/integration" element={<ProtectedRoute><ApiIntegrationPage /></ProtectedRoute>} />
      <Route path="/send" element={<ProtectedRoute><SendMessagePage /></ProtectedRoute>} />
      <Route path="/templates" element={<ProtectedRoute><TemplatesPage /></ProtectedRoute>} />
      <Route path="/automation" element={<ProtectedRoute><AutoReplyPage /></ProtectedRoute>} />
      <Route path="/polls" element={<ProtectedRoute><PollsPage /></ProtectedRoute>} />
      <Route path="/submissions" element={<ProtectedRoute><SubmissionsPage /></ProtectedRoute>} />
      <Route path="/faqs" element={<ProtectedRoute><FaqPage /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

function ProtectedRoute({
  children,
  requiredRole,
}: {
  children: React.ReactNode;
  requiredRole?: 'admin';
}) {
  const location = useLocation();
  const [access, setAccess] = useState<'checking' | 'allowed' | 'denied' | 'forbidden'>('checking');

  useEffect(() => {
    let active = true;
    setAccess('checking');
    void request<{ role: string }>('/auth/me')
      .then(({ role }) => {
        if (active) setAccess(requiredRole && role !== requiredRole ? 'forbidden' : 'allowed');
      })
      .catch(() => {
        if (active) setAccess('denied');
      });
    return () => {
      active = false;
    };
  }, [location.pathname, requiredRole]);

  if (access === 'checking') {
    return <main className="route-loading" role="status">Memeriksa sesi masuk…</main>;
  }
  if (access === 'denied') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (access === 'forbidden') return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}
