import { ASSETS } from '../assets.ts';
import { db } from '../services/db.ts';
import { icon } from '../services/icons.ts';
import { escapeHtml, showToast } from '../services/utils.ts';
import type { UserRole } from '../types.ts';

type AuthMode = 'login' | 'signup' | 'forgot';

export function renderAuthView(container: HTMLElement, onSuccess: () => void): void {
  let mode: AuthMode = 'login';
  let errorMsg = '';
  let infoMsg = '';

  const draw = () => {
    const isDark = db.getTheme() === 'dark';
    container.innerHTML = `
      <div class="auth-shell">
        <section class="auth-visual" aria-label="FITNESS PRO Club">
          <img src="${ASSETS.heroGymInterior}" alt="FITNESS PRO strength floor interior" referrerpolicy="no-referrer" />
          <div class="auth-visual-scrim"></div>
          <div class="auth-visual-top" style="display:flex;align-items:center;justify-content:space-between;">
            <div class="brand">
              <span class="brand-mark">${icon('dumbbell', 16)}</span>
              <span class="brand-wordmark" style="color:#fff;">FITNESS <span>PRO</span></span>
            </div>
            <span style="font-size:12px;color:rgba(243,245,247,0.72);">${escapeHtml(db.state.settings.city)}</span>
          </div>
          <div class="auth-visual-bottom">
            <h1 class="auth-hero-title">Train Harder. Run the Club Smarter.</h1>
            <p class="auth-hero-sub">
              One commercial-grade platform uniting member dashboards, QR check-ins, trainer programming, nutrition tracking, billing, and club analytics.
            </p>
            <div class="auth-metrics-row">
              <div>
                <p class="auth-metric-val">${db.state.members.length}+</p>
                <p class="auth-metric-lbl">Active Profiles</p>
              </div>
              <div>
                <p class="auth-metric-val">${db.state.workouts.length}</p>
                <p class="auth-metric-lbl">Training Blocks</p>
              </div>
              <div>
                <p class="auth-metric-val">24/7</p>
                <p class="auth-metric-lbl">QR Gate Access</p>
              </div>
            </div>
          </div>
        </section>

        <section class="auth-panel">
          <div style="display:flex;justify-content:flex-end;margin-bottom:18px;">
            <button type="button" class="icon-btn" id="auth-theme-btn" aria-label="Toggle theme" title="Switch light or dark theme">
              ${icon(isDark ? 'sun' : 'moon', 17)}
            </button>
          </div>
          <div class="auth-panel-inner">
            ${
              mode !== 'forgot'
                ? `
              <div class="auth-tabs" role="tablist">
                <button type="button" class="auth-tab ${mode === 'login' ? 'is-active' : ''}" data-auth-mode="login">Sign In</button>
                <button type="button" class="auth-tab ${mode === 'signup' ? 'is-active' : ''}" data-auth-mode="signup">Create Account</button>
              </div>
            `
                : `
              <button type="button" class="btn btn-ghost btn-sm" data-auth-mode="login" style="margin-bottom:16px;padding-left:0;">
                ← Back to Sign In
              </button>
            `
            }

            ${
              mode === 'login'
                ? `
              <h2 class="auth-heading">Welcome back</h2>
              <p class="auth-desc">Sign in with your email or phone number to access your dashboard.</p>
              ${errorMsg ? `<div class="form-error" style="margin-bottom:14px;">${escapeHtml(errorMsg)}</div>` : ''}
              ${infoMsg ? `<div class="form-success" style="margin-bottom:14px;">${escapeHtml(infoMsg)}</div>` : ''}
              <form id="login-form" style="display:flex;flex-direction:column;gap:14px;">
                <div class="field">
                  <label for="login-id">Email or Phone Number</label>
                  <input id="login-id" name="identifier" type="text" class="input" placeholder="admin@fitnesspro.com or +1-555-0100" required autocomplete="username" />
                </div>
                <div class="field">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <label for="login-pw">Password</label>
                    <button type="button" data-auth-mode="forgot" style="font-size:12px;color:var(--accent);font-weight:600;">Forgot password?</button>
                  </div>
                  <input id="login-pw" name="password" type="password" class="input" placeholder="Enter your password" required autocomplete="current-password" />
                </div>
                <button type="submit" class="btn btn-primary btn-lg btn-block" style="margin-top:4px;">
                  ${icon('logIn', 16)} Sign In
                </button>
              </form>

              <div class="demo-access">
                <p class="demo-access-title">Quick role preview (password: password123)</p>
                <div class="demo-grid">
                  <button type="button" class="demo-btn" data-demo-role="admin">Admin</button>
                  <button type="button" class="demo-btn" data-demo-role="trainer">Trainer</button>
                  <button type="button" class="demo-btn" data-demo-role="member">Member</button>
                </div>
              </div>
            `
                : mode === 'signup'
                  ? `
              <h2 class="auth-heading">Join FITNESS PRO</h2>
              <p class="auth-desc">Create your account. New members automatically receive a 14-day starter trial.</p>
              ${errorMsg ? `<div class="form-error" style="margin-bottom:14px;">${escapeHtml(errorMsg)}</div>` : ''}
              <form id="signup-form" class="form-grid">
                <div class="field full">
                  <label for="su-name">Full Name</label>
                  <input id="su-name" name="name" type="text" class="input" placeholder="Taylor Morgan" required />
                </div>
                <div class="field">
                  <label for="su-email">Email</label>
                  <input id="su-email" name="email" type="email" class="input" placeholder="you@example.com" required />
                </div>
                <div class="field">
                  <label for="su-phone">Phone</label>
                  <input id="su-phone" name="phone" type="tel" class="input" placeholder="+1-555-0188" required />
                </div>
                <div class="field">
                  <label for="su-role">Account Role</label>
                  <select id="su-role" name="role" class="select">
                    <option value="member">Member</option>
                    <option value="trainer">Trainer</option>
                  </select>
                </div>
                <div class="field">
                  <label for="su-pw">Password</label>
                  <input id="su-pw" name="password" type="password" class="input" placeholder="Min. 6 chars" minlength="6" required />
                </div>
                <div class="field">
                  <label for="su-height">Height (cm)</label>
                  <input id="su-height" name="heightCm" type="number" class="input tabular" value="175" min="120" max="230" />
                </div>
                <div class="field">
                  <label for="su-weight">Weight (kg)</label>
                  <input id="su-weight" name="weightKg" type="number" class="input tabular" value="72" min="35" max="250" step="0.5" />
                </div>
                <div class="field full">
                  <label for="su-ref">Referral Code (optional)</label>
                  <input id="su-ref" name="referralCode" type="text" class="input mono" placeholder="ALEXPRO25" />
                </div>
                <div class="full">
                  <button type="submit" class="btn btn-primary btn-lg btn-block">Create Account</button>
                </div>
              </form>
            `
                  : `
              <h2 class="auth-heading">Reset password</h2>
              <p class="auth-desc">Verify your registered email or phone number to set a new password.</p>
              ${errorMsg ? `<div class="form-error" style="margin-bottom:14px;">${escapeHtml(errorMsg)}</div>` : ''}
              <form id="forgot-form" style="display:flex;flex-direction:column;gap:14px;">
                <div class="field">
                  <label for="fg-id">Email or Phone Number</label>
                  <input id="fg-id" name="identifier" type="text" class="input" placeholder="alex@fitnesspro.com" required />
                </div>
                <div class="field">
                  <label for="fg-pw">New Password</label>
                  <input id="fg-pw" name="password" type="password" class="input" placeholder="At least 6 characters" minlength="6" required />
                </div>
                <button type="submit" class="btn btn-primary btn-lg btn-block">Update Password</button>
              </form>
            `
            }
          </div>
        </section>
      </div>
    `;

    container.querySelector('#auth-theme-btn')?.addEventListener('click', () => {
      db.setTheme(db.getTheme() === 'dark' ? 'light' : 'dark');
      draw();
    });

    container.querySelectorAll('[data-auth-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = (btn as HTMLElement).dataset.authMode as AuthMode;
        errorMsg = '';
        infoMsg = '';
        draw();
      });
    });

    container.querySelectorAll('[data-demo-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const role = (btn as HTMLElement).dataset.demoRole as UserRole;
        const user = db.loginDemo(role);
        if (user) {
          showToast(`Signed in as ${user.name} (${role})`);
          onSuccess();
        }
      });
    });

    container.querySelector('#login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget as HTMLFormElement);
      const res = await db.login(String(fd.get('identifier') || ''), String(fd.get('password') || ''));
      if (!res.ok) {
        errorMsg = res.error || 'Sign in failed.';
        draw();
        return;
      }
      showToast(`Welcome back, ${res.user?.name || ''}`);
      onSuccess();
    });

    container.querySelector('#signup-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget as HTMLFormElement);
      const res = await db.register({
        name: String(fd.get('name') || ''),
        email: String(fd.get('email') || ''),
        phone: String(fd.get('phone') || ''),
        password: String(fd.get('password') || ''),
        role: (String(fd.get('role') || 'member') as UserRole),
        heightCm: Number(fd.get('heightCm') || 175),
        weightKg: Number(fd.get('weightKg') || 72),
        referralCode: String(fd.get('referralCode') || ''),
      });
      if (!res.ok) {
        errorMsg = res.error || 'Could not create account.';
        draw();
        return;
      }
      showToast('Account created successfully.');
      onSuccess();
    });

    container.querySelector('#forgot-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget as HTMLFormElement);
      const res = await db.resetPassword(String(fd.get('identifier') || ''), String(fd.get('password') || ''));
      if (!res.ok) {
        errorMsg = res.error || 'Could not reset password.';
        draw();
        return;
      }
      mode = 'login';
      errorMsg = '';
      infoMsg = 'Password updated. Sign in with your new password.';
      draw();
    });
  };

  draw();
}
