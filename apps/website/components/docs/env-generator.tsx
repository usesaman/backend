'use client';

import { useEffect, useState } from 'react';

const START = {
  url: 'https://saman.example.com',
  version: 'latest',
  encryption: true,
  backupKey: true,
  closedRegistration: false,
  smtp: false,
  smtpHost: 'smtp.example.com',
  smtpPort: '587',
  smtpUser: '',
  smtpPass: '',
  smtpFrom: 'saman <noreply@example.com>',
  smtpTls: 'starttls',
};
type Form = typeof START;

const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const hex = (n: number) => Array.from(bytes(n), (b) => b.toString(16).padStart(2, '0')).join('');
const base64 = (n: number) => btoa(String.fromCharCode(...bytes(n)));
const newSecrets = () => ({ db: hex(24), jwt: base64(48), enc: base64(32), backup: base64(32) });

function problem(url: string) {
  if (!/^https?:\/\/[^/\s]+$/.test(url)) return 'Give the full address with https:// and no path, e.g. https://saman.example.com';
  if (url.startsWith('http://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url))
    return 'Plain http only works for a trial: sign-in cookies and passkeys need https.';
  return '';
}

function envFile(form: Form, secrets: ReturnType<typeof newSecrets>) {
  const url = form.url.trim().replace(/\/+$/, '');
  const v = form.version.trim() || 'latest';
  const lines = [
    '# saman: generated on the docs site. Keep this file private (chmod 600 .env).',
    '',
    `SAMAN_BACKEND_IMAGE=ghcr.io/usesaman/backend:${v}`,
    `SAMAN_FRONTEND_IMAGE=ghcr.io/usesaman/frontend:${v}`,
    '',
    'POSTGRES_USER=saman',
    'POSTGRES_DB=saman',
    `POSTGRES_PASSWORD=${secrets.db}`,
    '',
    `SAMAN_JWT_SECRET=${secrets.jwt}`,
    `SAMAN_FRONTEND_URL=${url}`,
  ];
  if (url.startsWith('http://') && !problem(url)) lines.push('', '# Trial without a reverse proxy: reachable from other machines.', 'SAMAN_PUBLISH_ADDR=0.0.0.0');
  if (form.closedRegistration) lines.push('', '# Only invited people get an account.', 'SAMAN_REGISTRATION_ENABLED=false');
  if (form.encryption) lines.push('', '# Two-factor sign-in, Slack, encrypted files. Do not lose or change it.', `SAMAN_ENCRYPTION_KEY=${secrets.enc}`);
  if (form.backupKey) lines.push('', '# Encrypts backups. Keep a copy apart from the backups, or they cannot be restored.', `SAMAN_BACKUP_KEY=${secrets.backup}`);
  if (form.smtp)
    lines.push(
      '',
      `SAMAN_SMTP_HOST=${form.smtpHost.trim()}`,
      `SAMAN_SMTP_PORT=${form.smtpPort.trim()}`,
      `SAMAN_SMTP_USER=${form.smtpUser.trim()}`,
      // Single quotes: Compose reads `$` and `#` in them literally.
      `SAMAN_SMTP_PASS=${form.smtpPass.includes("'") ? form.smtpPass : `'${form.smtpPass}'`}`,
      `SAMAN_SMTP_FROM=${form.smtpFrom.trim()}`,
      `SAMAN_SMTP_TLS=${form.smtpTls}`,
    );
  return lines.join('\n') + '\n';
}

/** Writes a complete `.env` for the compose file, with fresh secrets made in the browser: nothing typed here leaves the page. */
export function EnvGenerator() {
  const [form, setForm] = useState(START);
  const [secrets, setSecrets] = useState<ReturnType<typeof newSecrets>>();
  const [copied, setCopied] = useState('');

  useEffect(() => {
    setSecrets(newSecrets());
    // The newest release, so the tags are pinned from the start. Offline or rate limited, `latest` works too.
    fetch('https://api.github.com/repos/usesaman/saman/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((release) => {
        const tag = String(release?.tag_name ?? '').replace(/^v/, '');
        if (/^\d+\.\d+\.\d+$/.test(tag)) setForm((f) => (f.version === 'latest' ? { ...f, version: tag } : f));
      })
      .catch(() => {});
  }, []);

  const env = secrets ? envFile(form, secrets) : '';
  const warn = problem(form.url.trim().replace(/\/+$/, ''));
  const text = (key: keyof Form, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="envgen-field">
      <span>{label}</span>
      <input value={String(form[key])} onChange={(e) => setForm({ ...form, [key]: e.target.value })} spellCheck={false} autoComplete="off" {...more} />
    </label>
  );
  const check = (key: 'encryption' | 'backupKey' | 'closedRegistration' | 'smtp', name: string, what: string) => (
    <label className="envgen-check">
      <input type="checkbox" checked={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.checked })} />
      <span>
        <b>{name}</b>: {what}
      </span>
    </label>
  );
  async function copy(what: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(what);
    setTimeout(() => setCopied(''), 1800);
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([env], { type: 'text/plain' }));
    a.download = '.env';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="envgen">
      <div className="envgen-form">
        <div>
          {text('url', 'Address people open in the browser', { type: 'url' })}
          {warn && <small className="envgen-warn">{warn}</small>}
        </div>
        {text('version', 'Version')}
        {check('encryption', 'Encryption key', 'two-factor sign-in, Slack and encrypted files')}
        {check('backupKey', 'Backup key', 'encrypted backups')}
        {check('closedRegistration', 'Invite only', 'no self-registration (create your own account first)')}
        {check('smtp', 'E-mail', 'password reset, invitations, notifications')}
        {form.smtp && (
          <div className="envgen-smtp">
            {text('smtpHost', 'SMTP host')}
            {text('smtpPort', 'Port', { inputMode: 'numeric' })}
            <label className="envgen-field">
              <span>TLS</span>
              <select value={form.smtpTls} onChange={(e) => setForm({ ...form, smtpTls: e.target.value })}>
                <option value="starttls">starttls (587)</option>
                <option value="tls">tls (465)</option>
                <option value="none">none</option>
              </select>
            </label>
            {text('smtpUser', 'User')}
            {text('smtpPass', 'Password', { type: 'password', autoComplete: 'new-password' })}
            {text('smtpFrom', 'Sender')}
          </div>
        )}
      </div>
      <div className="envgen-bar">
        <span>.env</span>
        <button type="button" onClick={() => setSecrets(newSecrets())}>New secrets</button>
        <button type="button" onClick={download}>Download</button>
        <button type="button" onClick={() => copy('file', env)}>{copied === 'file' ? 'Copied' : 'Copy'}</button>
        {/* The same, as one command to paste into the server's terminal. */}
        <button type="button" className="primary" onClick={() => copy('command', `cat > .env <<'EOF'\n${env}EOF\nchmod 600 .env\n`)}>
          {copied === 'command' ? 'Copied' : 'Copy as command'}
        </button>
      </div>
      <pre>
        <code>{env}</code>
      </pre>
      <p className="envgen-note">
        The secrets are made in your browser; nothing you type here is sent anywhere. <b>Copy as command</b> gives one command that writes the file and makes it private: paste it
        into the terminal on your server, in the <code>saman</code> folder.
      </p>
    </div>
  );
}
