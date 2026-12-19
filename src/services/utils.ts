export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function uid(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(startISO: string, endISO: string): number {
  const s = new Date(startISO.slice(0, 10) + 'T00:00:00').getTime();
  const e = new Date(endISO.slice(0, 10) + 'T00:00:00').getTime();
  return Math.round((e - s) / 86400000);
}

export function formatCurrency(amount: number, symbol = '$'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${safe.toLocaleString('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTime(isoStr?: string): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelative(isoStr: string): string {
  const diffMs = Date.now() - new Date(isoStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(isoStr);
}

export function calcBMI(weightKg: number, heightCm: number): number {
  if (!weightKg || !heightCm) return 0;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export function bmiCategory(bmi: number): { label: string; tone: 'good' | 'warn' | 'bad' } {
  if (bmi < 18.5) return { label: 'Underweight', tone: 'warn' };
  if (bmi < 25) return { label: 'Healthy', tone: 'good' };
  if (bmi < 30) return { label: 'Overweight', tone: 'warn' };
  return { label: 'Obese', tone: 'bad' };
}

export function calcTDEE(params: {
  gender: 'male' | 'female' | 'other';
  weightKg: number;
  heightCm: number;
  age: number;
  activityFactor: number;
  goalAdjustment: number; // -400 cut, 0 maintain, +350 bulk
}): { bmr: number; tdee: number; targetCalories: number; proteinG: number; carbsG: number; fatG: number } {
  const base = 10 * params.weightKg + 6.25 * params.heightCm - 5 * params.age;
  const bmr = Math.round(params.gender === 'female' ? base - 161 : base + 5);
  const tdee = Math.round(bmr * params.activityFactor);
  const targetCalories = Math.max(1200, Math.round(tdee + params.goalAdjustment));
  const proteinG = Math.round(params.weightKg * 2.0);
  const fatG = Math.round((targetCalories * 0.25) / 9);
  const carbsG = Math.max(50, Math.round((targetCalories - proteinG * 4 - fatG * 9) / 4));
  return { bmr, tdee, targetCalories, proteinG, carbsG, fatG };
}

export function initials(name: string): string {
  return (name || 'FP')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function titleCase(str: string): string {
  return str
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number | undefined)[][]): void {
  const escapeCell = (v: string | number | undefined) => {
    const s = String(v ?? '');
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  downloadFile(filename, csv, 'text/csv;charset=utf-8;');
}

export async function hashPassword(password: string): Promise<string> {
  const salt = 'fp_salt_v1_';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(salt + password);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below for non-secure contexts
  }
  let hash = 5381;
  const s = salt + password;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) + hash) ^ s.charCodeAt(i);
  }
  return 'fb_' + Math.abs(hash >>> 0).toString(16).padStart(8, '0');
}

export async function readFileAsResizedDataUrl(file: File, maxDim = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(String(reader.result));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

// Toast Notification System
export function showToast(message: string, tone: 'success' | 'error' | 'info' = 'success'): void {
  let root = document.getElementById('fp-toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'fp-toast-root';
    root.className = 'toast-root';
    root.setAttribute('aria-live', 'polite');
    document.body.appendChild(root);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.innerHTML = `<span class="toast-label">${escapeHtml(message)}</span>`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));
  setTimeout(() => {
    el.classList.remove('is-visible');
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

// Reusable Modal Controller
let activeModalCleanup: (() => void) | null = null;

export function closeModal(): void {
  const existing = document.getElementById('fp-modal-overlay');
  if (existing) {
    existing.classList.remove('is-open');
    setTimeout(() => existing.remove(), 180);
  }
  if (activeModalCleanup) {
    activeModalCleanup();
    activeModalCleanup = null;
  }
}

export function openModal(options: {
  title: string;
  subtitle?: string;
  bodyHtml: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  onMount?: (container: HTMLElement) => void;
}): HTMLElement {
  closeModal();
  const overlay = document.createElement('div');
  overlay.id = 'fp-modal-overlay';
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal-dialog modal-${options.size || 'md'}" role="dialog" aria-modal="true" aria-label="${escapeHtml(options.title)}">
      <div class="modal-header">
        <div>
          <h2 class="modal-title">${escapeHtml(options.title)}</h2>
          ${options.subtitle ? `<p class="modal-subtitle">${escapeHtml(options.subtitle)}</p>` : ''}
        </div>
        <button type="button" class="icon-btn" data-modal-close aria-label="Close modal">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="modal-body">${options.bodyHtml}</div>
    </div>
  `;
  document.body.appendChild(overlay);
  const closeHandler = (e: Event) => {
    const target = e.target as HTMLElement;
    if (target === overlay || target.closest('[data-modal-close]')) {
      closeModal();
    }
  };
  const keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closeModal();
  };
  overlay.addEventListener('click', closeHandler);
  window.addEventListener('keydown', keyHandler);
  activeModalCleanup = () => {
    overlay.removeEventListener('click', closeHandler);
    window.removeEventListener('keydown', keyHandler);
  };
  requestAnimationFrame(() => overlay.classList.add('is-open'));
  if (options.onMount) {
    options.onMount(overlay);
  }
  return overlay;
}

export function confirmDialog(options: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: boolean) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(val);
    };
    const modal = openModal({
      title: options.title,
      size: 'sm',
      bodyHtml: `
        <p class="confirm-text">${escapeHtml(options.message)}</p>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" data-confirm-cancel>Cancel</button>
          <button type="button" class="btn ${options.danger ? 'btn-danger' : 'btn-primary'}" data-confirm-ok>${escapeHtml(options.confirmLabel || 'Confirm')}</button>
        </div>
      `,
      onMount: (el) => {
        el.querySelector('[data-confirm-cancel]')?.addEventListener('click', () => finish(false));
        el.querySelector('[data-confirm-ok]')?.addEventListener('click', () => finish(true));
        el.querySelector('[data-modal-close]')?.addEventListener('click', () => finish(false));
      },
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) finish(false);
    });
  });
}

export function printHtmlDocument(title: string, contentHtml: string): void {
  const win = document.createElement('iframe');
  win.style.position = 'fixed';
  win.style.right = '0';
  win.style.bottom = '0';
  win.style.width = '0';
  win.style.height = '0';
  win.style.border = '0';
  document.body.appendChild(win);
  const doc = win.contentWindow?.document;
  if (!doc) {
    win.remove();
    showToast('Printing is not available in this browser.', 'error');
    return;
  }
  doc.open();
  doc.write(`<!doctype html><html><head><title>${escapeHtml(title)}</title>
    <style>
      body { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; color: #111; padding: 32px; line-height: 1.5; }
      h1, h2, h3 { margin: 0 0 8px; }
      table { width: 100%; border-collapse: collapse; margin-top: 16px; }
      th, td { border-bottom: 1px solid #ddd; padding: 10px 8px; text-align: left; font-size: 13px; }
      th { background: #f4f5f6; font-weight: 600; }
      .right { text-align: right; }
      .muted { color: #666; font-size: 12px; }
      .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 16px; margin-bottom: 24px; }
      .total-row { font-weight: 700; font-size: 16px; }
    </style>
  </head><body>${contentHtml}</body></html>`);
  doc.close();
  setTimeout(() => {
    win.contentWindow?.focus();
    win.contentWindow?.print();
    setTimeout(() => win.remove(), 1200);
  }, 250);
}
