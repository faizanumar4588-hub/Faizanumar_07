import QRCode from 'qrcode';
import {
  renderMembershipDonutChart,
  renderRevenueExpenseChart,
  renderTrainerPerformanceChart,
} from '../services/charts.ts';
import { db } from '../services/db.ts';
import { icon } from '../services/icons.ts';
import {
  closeModal,
  confirmDialog,
  daysBetween,
  downloadCSV,
  escapeHtml,
  formatCurrency,
  formatDate,
  initials,
  openModal,
  printHtmlDocument,
  showToast,
  titleCase,
  todayISO,
} from '../services/utils.ts';
import type { MembershipPlan, NavSection, PaymentMethod, PlanCycle } from '../types.ts';

function statusClass(status: string): string {
  switch (status) {
    case 'active':
    case 'paid':
    case 'confirmed':
    case 'completed':
      return 'status-good';
    case 'expiring':
    case 'pending':
    case 'paused':
      return 'status-warn';
    case 'expired':
    case 'overdue':
    case 'cancelled':
      return 'status-danger';
    default:
      return 'status-muted';
  }
}

export function renderAdminDashboard(container: HTMLElement, navigate: (s: NavSection) => void): void {
  const sym = db.state.settings.currencySymbol;
  const today = todayISO();
  const totalMembers = db.state.members.length;
  const statuses = db.state.members.map((m) => db.getEffectiveMembershipStatus(m.id));
  const activeCount = statuses.filter((s) => s === 'active').length;
  const expiringCount = statuses.filter((s) => s === 'expiring').length;
  const expiredCount = statuses.filter((s) => s === 'expired').length;
  const pausedCount = statuses.filter((s) => s === 'paused' || s === 'cancelled').length;
  const todaysAttendance = db.state.attendance.filter((a) => a.date === today);
  const totalRevenue = db.state.payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.total, 0);
  const pendingAmount = db.state.payments
    .filter((p) => p.status === 'pending' || p.status === 'overdue')
    .reduce((s, p) => s + p.total, 0);
  const totalExpenses = db.state.expenses.reduce((s, e) => s + e.amount, 0);

  const expiringMembers = db.state.members
    .map((m) => ({
      member: m,
      user: db.getUser(m.userId),
      sub: db.getActiveSubscription(m.id),
      status: db.getEffectiveMembershipStatus(m.id),
    }))
    .filter((x) => x.status === 'expiring' || x.status === 'expired');

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Admin Overview</h1>
        <p class="page-subtitle">Real-time snapshot of memberships, attendance, revenue, and coaching operations.</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-secondary" id="admin-remind-btn">${icon('bell', 15)} Send Renewal Reminders</button>
        <button type="button" class="btn btn-secondary" id="admin-export-btn">${icon('excel', 15)} Export Report</button>
        <button type="button" class="btn btn-primary" id="admin-add-member-btn">${icon('userPlus', 15)} Add Member</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Total Members ${icon('users', 15)}</span>
        <span class="kpi-value">${totalMembers}</span>
        <span class="kpi-meta">${activeCount} active · ${expiringCount} expiring</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Today's Attendance ${icon('qr', 15)}</span>
        <span class="kpi-value">${todaysAttendance.length}</span>
        <span class="kpi-meta">${todaysAttendance.filter((a) => !a.checkOutTime).length} currently on floor</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Total Revenue ${icon('wallet', 15)}</span>
        <span class="kpi-value">${formatCurrency(totalRevenue, sym)}</span>
        <span class="kpi-meta">Net ${formatCurrency(totalRevenue - totalExpenses, sym)} after expenses</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Pending Payments ${icon('alertTriangle', 15)}</span>
        <span class="kpi-value">${formatCurrency(pendingAmount, sym)}</span>
        <span class="kpi-meta">${expiredCount} expired · ${db.state.trainers.length} trainers</span>
      </div>
    </div>

    <div class="grid-main-side">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Monthly Revenue vs Expenses</h2>
            <p class="card-subtitle">Rolling 6-month financial performance</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="payments">View billing ${icon('arrowRight', 14)}</button>
        </div>
        <div class="chart-box"><canvas id="chart-admin-revenue"></canvas></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Membership Status</h2>
            <p class="card-subtitle">Distribution across ${totalMembers} member accounts</p>
          </div>
        </div>
        <div class="chart-box"><canvas id="chart-admin-membership"></canvas></div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card card-flush">
        <div class="card-header">
          <div>
            <h2 class="card-title">Renewals Requiring Attention</h2>
            <p class="card-subtitle">Expiring within 7 days or already expired</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="members">Manage all</button>
        </div>
        ${
          expiringMembers.length
            ? `<div class="table-wrap"><table class="table">
                <thead><tr><th>Member</th><th>Plan</th><th>End Date</th><th class="right">Status</th></tr></thead>
                <tbody>
                  ${expiringMembers
                    .map(
                      (x) => `
                    <tr>
                      <td>
                        <div class="person-name">${escapeHtml(x.user?.name || 'Member')}</div>
                        <div class="person-sub mono">${escapeHtml(x.member.memberCode)}</div>
                      </td>
                      <td>${escapeHtml(db.getPlan(x.sub?.planId)?.name || '—')}</td>
                      <td class="mono">${formatDate(x.sub?.endDate)}</td>
                      <td class="right"><span class="status-label ${statusClass(x.status)}">${titleCase(x.status)}</span></td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table></div>`
            : `<div class="empty-state"><h3>All memberships current</h3><p>No expiring or expired member subscriptions found.</p></div>`
        }
      </div>

      <div class="card card-flush">
        <div class="card-header">
          <div>
            <h2 class="card-title">Recent Check-Ins</h2>
            <p class="card-subtitle">Live QR &amp; front-desk entries</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="attendance">Open QR desk</button>
        </div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Member</th><th>Date</th><th>Method</th><th class="right">State</th></tr></thead>
          <tbody>
            ${db.state.attendance
              .slice(0, 6)
              .map((a) => {
                const mu = db.getMemberUser(a.memberId);
                return `
                  <tr>
                    <td>
                      <div class="person-name">${escapeHtml(mu?.user.name || 'Member')}</div>
                      <div class="person-sub mono">${escapeHtml(mu?.member.memberCode || '')}</div>
                    </td>
                    <td class="mono">${formatDate(a.date)}</td>
                    <td>${a.method.toUpperCase()}</td>
                    <td class="right"><span class="status-label ${a.checkOutTime ? 'status-muted' : 'status-good'}">${a.checkOutTime ? 'Checked Out' : 'On Floor'}</span></td>
                  </tr>`;
              })
              .join('')}
          </tbody>
        </table></div>
      </div>
    </div>
  `;

  // Charts
  const revLabels = ['Month -5', 'Month -4', 'Month -3', 'Month -2', 'Last Mo', 'This Mo'];
  const monthRevenue = [1598, 2074, 2322, 2689, 2940, Math.round(db.state.payments.filter((p) => p.status === 'paid').slice(0, 8).reduce((s, p) => s + p.total, 0))];
  const monthExpense = [1100, 1450, 1320, 1890, 1740, Math.round(totalExpenses / 6)];
  renderRevenueExpenseChart('chart-admin-revenue', revLabels, monthRevenue, monthExpense);
  renderMembershipDonutChart(
    'chart-admin-membership',
    ['Active', 'Expiring', 'Expired', 'Paused / Cancelled'],
    [activeCount, expiringCount, expiredCount, pausedCount]
  );

  container.querySelectorAll('[data-nav]').forEach((el) =>
    el.addEventListener('click', () => navigate((el as HTMLElement).dataset.nav as NavSection))
  );

  container.querySelector('#admin-remind-btn')?.addEventListener('click', () => {
    const sent = db.sendRenewalReminders();
    showToast(sent > 0 ? `Sent ${sent} renewal reminder notification(s).` : 'No expiring members to remind.');
  });

  container.querySelector('#admin-add-member-btn')?.addEventListener('click', () => {
    openAddMemberModal(() => renderAdminDashboard(container, navigate));
  });

  container.querySelector('#admin-export-btn')?.addEventListener('click', () => {
    downloadCSV(
      `fitness-pro-summary-${today}.csv`,
      ['Metric', 'Value'],
      [
        ['Total Members', totalMembers],
        ['Active Memberships', activeCount],
        ['Expiring Memberships', expiringCount],
        ['Expired Memberships', expiredCount],
        ['Today Attendance', todaysAttendance.length],
        ['Total Revenue', totalRevenue.toFixed(2)],
        ['Pending Payments', pendingAmount.toFixed(2)],
        ['Total Expenses', totalExpenses.toFixed(2)],
        ['Total Trainers', db.state.trainers.length],
      ]
    );
    showToast('Executive summary CSV downloaded.');
  });
}

function openAddMemberModal(onDone: () => void): void {
  openModal({
    title: 'Add New Member',
    subtitle: 'Creates a member profile, QR access code, active subscription, and invoice.',
    size: 'md',
    bodyHtml: `
      <form id="add-member-form" class="form-grid">
        <div class="field full">
          <label>Full Name</label>
          <input name="name" class="input" placeholder="Jordan Lee" required />
        </div>
        <div class="field">
          <label>Email</label>
          <input name="email" type="email" class="input" placeholder="jordan@example.com" required />
        </div>
        <div class="field">
          <label>Phone</label>
          <input name="phone" class="input" placeholder="+1-555-0244" required />
        </div>
        <div class="field">
          <label>Gender</label>
          <select name="gender" class="select">
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div class="field">
          <label>Fitness Goal</label>
          <select name="goal" class="select">
            <option value="muscle-building">Muscle Building</option>
            <option value="fat-loss">Fat Loss</option>
            <option value="strength">Strength</option>
            <option value="endurance">Endurance</option>
            <option value="general-fitness">General Fitness</option>
          </select>
        </div>
        <div class="field">
          <label>Height (cm)</label>
          <input name="heightCm" type="number" class="input tabular" value="175" min="120" max="230" required />
        </div>
        <div class="field">
          <label>Weight (kg)</label>
          <input name="weightKg" type="number" class="input tabular" value="72" min="35" max="250" step="0.5" required />
        </div>
        <div class="field">
          <label>Membership Plan</label>
          <select name="planId" class="select" required>
            ${db.state.plans.filter((p) => p.isActive).map((p) => `<option value="${p.id}">${escapeHtml(p.name)} — ${formatCurrency(p.price, db.state.settings.currencySymbol)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Assign Trainer</label>
          <select name="trainerId" class="select">
            <option value="">Unassigned</option>
            ${db.state.trainers.map((t) => `<option value="${t.id}">${escapeHtml(db.getUser(t.userId)?.name || 'Trainer')}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Payment Method</label>
          <select name="paymentMethod" class="select">
            <option value="card">Card</option>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="online">Online Gateway</option>
          </select>
        </div>
        <div class="field">
          <label>Promo Coupon (optional)</label>
          <input name="couponCode" class="input mono" placeholder="FITPRO10" />
        </div>
        <div class="full modal-actions">
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="submit" class="btn btn-primary">Create Member</button>
        </div>
      </form>
    `,
    onMount: (el) => {
      el.querySelector('#add-member-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget as HTMLFormElement);
        const res = await db.createMember({
          name: String(fd.get('name') || ''),
          email: String(fd.get('email') || ''),
          phone: String(fd.get('phone') || ''),
          gender: String(fd.get('gender') || 'male') as 'male' | 'female' | 'other',
          goal: String(fd.get('goal') || 'general-fitness') as 'muscle-building',
          fitnessLevel: 'beginner',
          heightCm: Number(fd.get('heightCm') || 175),
          weightKg: Number(fd.get('weightKg') || 72),
          planId: String(fd.get('planId') || ''),
          trainerId: String(fd.get('trainerId') || '') || undefined,
          paymentMethod: String(fd.get('paymentMethod') || 'card') as PaymentMethod,
          couponCode: String(fd.get('couponCode') || ''),
        });
        if (!res.ok) {
          showToast(res.error || 'Failed to add member.', 'error');
          return;
        }
        closeModal();
        showToast('Member created with active subscription & invoice.');
        onDone();
      });
    },
  });
}

export function renderAdminMembers(container: HTMLElement): void {
  let query = '';
  let statusFilter = 'all';

  const draw = () => {
    const rows = db.state.members
      .map((m) => ({
        member: m,
        user: db.getUser(m.userId),
        sub: db.getActiveSubscription(m.id),
        status: db.getEffectiveMembershipStatus(m.id),
      }))
      .filter((x) => {
        if (statusFilter !== 'all' && x.status !== statusFilter) return false;
        if (!query) return true;
        const q = query.toLowerCase();
        return (
          (x.user?.name || '').toLowerCase().includes(q) ||
          (x.user?.email || '').toLowerCase().includes(q) ||
          x.member.memberCode.toLowerCase().includes(q)
        );
      });

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Members</h1>
          <p class="page-subtitle">Search, enroll, assign trainers, pause, renew, or manage QR passes.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary" id="mbr-export-btn">${icon('download', 15)} Export CSV</button>
          <button type="button" class="btn btn-primary" id="mbr-add-btn">${icon('userPlus', 15)} Add Member</button>
        </div>
      </div>

      <div class="toolbar">
        <div class="search-wrap">
          ${icon('search', 16)}
          <input id="mbr-search" class="input" type="search" placeholder="Search name, email, or code..." value="${escapeHtml(query)}" />
        </div>
        <div class="segment-bar">
          ${['all', 'active', 'expiring', 'expired', 'paused']
            .map((st) => `<button type="button" class="segment-btn ${statusFilter === st ? 'is-active' : ''}" data-status-filter="${st}">${titleCase(st)}</button>`)
            .join('')}
        </div>
      </div>

      <div class="card card-flush">
        ${
          rows.length
            ? `<div class="table-wrap"><table class="table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Plan &amp; Expiry</th>
                    <th>Trainer</th>
                    <th>Status</th>
                    <th class="right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows
                    .map(({ member, user, sub, status }) => {
                      const plan = db.getPlan(sub?.planId);
                      const trainerUser = db.getTrainerUser(member.assignedTrainerId)?.user;
                      const days = sub ? daysBetween(todayISO(), sub.endDate) : -1;
                      return `
                        <tr>
                          <td>
                            <div class="person-cell">
                              <span class="avatar">${user?.avatarUrl ? `<img src="${escapeHtml(user.avatarUrl)}" alt="${escapeHtml(user.name)}" />` : initials(user?.name || 'M')}</span>
                              <div>
                                <div class="person-name">${escapeHtml(user?.name || 'Member')}</div>
                                <div class="person-sub">${escapeHtml(user?.email || '')} · <span class="mono">${escapeHtml(member.memberCode)}</span></div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div>${escapeHtml(plan?.name || 'No Plan')}</div>
                            <div class="person-sub mono">${sub ? `${formatDate(sub.endDate)} (${days >= 0 ? `${days}d left` : `${Math.abs(days)}d ago`})` : '—'}</div>
                          </td>
                          <td>${escapeHtml(trainerUser?.name || 'Unassigned')}</td>
                          <td><span class="status-label ${statusClass(status)}">${titleCase(status)}</span></td>
                          <td class="right" style="white-space:nowrap;">
                            <button type="button" class="btn btn-ghost btn-sm" data-qr-member="${member.id}" title="View QR">${icon('qr', 14)}</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-renew-member="${member.id}">Manage Plan</button>
                            <button type="button" class="btn btn-ghost btn-sm" data-edit-member="${member.id}" title="Edit">${icon('edit', 14)}</button>
                            <button type="button" class="btn btn-ghost btn-sm danger-text" data-del-member="${member.id}" title="Delete">${icon('trash', 14)}</button>
                          </td>
                        </tr>`;
                    })
                    .join('')}
                </tbody>
              </table></div>`
            : `<div class="empty-state"><h3>No matching members</h3><p>Try adjusting your search query or status filter.</p></div>`
        }
      </div>
    `;

    const searchInput = container.querySelector('#mbr-search') as HTMLInputElement | null;
    searchInput?.addEventListener('input', () => {
      query = searchInput.value;
      const pos = searchInput.selectionStart || query.length;
      draw();
      const refocused = container.querySelector('#mbr-search') as HTMLInputElement | null;
      if (refocused) {
        refocused.focus();
        refocused.setSelectionRange(pos, pos);
      }
    });

    container.querySelectorAll('[data-status-filter]').forEach((b) =>
      b.addEventListener('click', () => {
        statusFilter = (b as HTMLElement).dataset.statusFilter || 'all';
        draw();
      })
    );

    container.querySelector('#mbr-add-btn')?.addEventListener('click', () => openAddMemberModal(draw));

    container.querySelector('#mbr-export-btn')?.addEventListener('click', () => {
      downloadCSV(
        `fitness-pro-members-${todayISO()}.csv`,
        ['Code', 'Name', 'Email', 'Phone', 'Goal', 'Plan', 'End Date', 'Status'],
        rows.map(({ member, user, sub, status }) => [
          member.memberCode,
          user?.name || '',
          user?.email || '',
          user?.phone || '',
          member.goal,
          db.getPlan(sub?.planId)?.name || '',
          sub?.endDate || '',
          status,
        ])
      );
      showToast('Members exported to CSV.');
    });

    container.querySelectorAll('[data-qr-member]').forEach((b) =>
      b.addEventListener('click', () => {
        const m = db.getMember((b as HTMLElement).dataset.qrMember);
        const u = m ? db.getUser(m.userId) : undefined;
        if (!m || !u) return;
        openModal({
          title: `${u.name} — Access QR`,
          subtitle: `Member code: ${m.memberCode}`,
          size: 'sm',
          bodyHtml: `
            <div style="display:flex;flex-direction:column;align-items:center;gap:14px;">
              <div class="qr-frame"><canvas id="modal-qr-canvas"></canvas></div>
              <p class="muted" style="margin:0;font-size:12.5px;text-align:center;">Scan at the club entrance or use the Attendance QR desk.</p>
              <button type="button" class="btn btn-primary btn-block" id="quick-checkin-from-modal">Check In / Out Now</button>
            </div>
          `,
          onMount: (el) => {
            const c = el.querySelector('#modal-qr-canvas') as HTMLCanvasElement;
            QRCode.toCanvas(c, m.memberCode, { width: 200, margin: 1 });
            el.querySelector('#quick-checkin-from-modal')?.addEventListener('click', () => {
              const r = db.checkInByCode(m.memberCode, 'Admin QR');
              showToast(r.message, r.ok ? 'success' : 'error');
              closeModal();
            });
          },
        });
      })
    );

    container.querySelectorAll('[data-renew-member]').forEach((b) =>
      b.addEventListener('click', () => {
        const mId = (b as HTMLElement).dataset.renewMember!;
        const m = db.getMember(mId);
        const u = m ? db.getUser(m.userId) : undefined;
        const sub = db.getActiveSubscription(mId);
        if (!m || !u) return;
        openModal({
          title: `Manage Membership — ${u.name}`,
          subtitle: sub ? `Current status: ${titleCase(sub.status)} · Ends ${formatDate(sub.endDate)}` : 'No active subscription',
          size: 'md',
          bodyHtml: `
            <form id="sub-renew-form" class="form-grid">
              <div class="field full">
                <label>Renew / Upgrade / Change Plan</label>
                <select name="planId" class="select" required>
                  ${db.state.plans.filter((p) => p.isActive).map((p) => `<option value="${p.id}" ${sub?.planId === p.id ? 'selected' : ''}>${escapeHtml(p.name)} (${p.durationDays}d) — ${formatCurrency(p.price, db.state.settings.currencySymbol)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>Payment Method</label>
                <select name="method" class="select">
                  <option value="card">Card</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="online">Online Gateway</option>
                </select>
              </div>
              <div class="field">
                <label>Coupon Code</label>
                <input name="coupon" class="input mono" placeholder="UPGRADE15" />
              </div>
              <div class="full modal-actions" style="justify-content:space-between;">
                <div style="display:flex;gap:8px;">
                  ${sub ? `<button type="button" class="btn btn-secondary btn-sm" id="sub-pause-btn">${sub.status === 'paused' ? 'Resume' : 'Pause'}</button>` : ''}
                  ${sub ? `<button type="button" class="btn btn-danger btn-sm" id="sub-cancel-btn">Cancel Plan</button>` : ''}
                </div>
                <button type="submit" class="btn btn-primary">Activate / Renew</button>
              </div>
            </form>
          `,
          onMount: (el) => {
            el.querySelector('#sub-renew-form')?.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget as HTMLFormElement);
              db.assignSubscription(mId, String(fd.get('planId')), String(fd.get('method')) as PaymentMethod, String(fd.get('coupon') || ''));
              closeModal();
              showToast('Membership updated & invoice generated.');
              draw();
            });
            el.querySelector('#sub-pause-btn')?.addEventListener('click', () => {
              if (!sub) return;
              db.updateSubscriptionStatus(sub.id, sub.status === 'paused' ? 'active' : 'paused');
              closeModal();
              showToast('Subscription status updated.');
              draw();
            });
            el.querySelector('#sub-cancel-btn')?.addEventListener('click', () => {
              if (!sub) return;
              db.updateSubscriptionStatus(sub.id, 'cancelled');
              closeModal();
              showToast('Subscription cancelled.');
              draw();
            });
          },
        });
      })
    );

    container.querySelectorAll('[data-edit-member]').forEach((b) =>
      b.addEventListener('click', () => {
        const mId = (b as HTMLElement).dataset.editMember!;
        const m = db.getMember(mId);
        const u = m ? db.getUser(m.userId) : undefined;
        if (!m || !u) return;
        openModal({
          title: `Edit ${u.name}`,
          size: 'md',
          bodyHtml: `
            <form id="edit-mbr-form" class="form-grid">
              <div class="field"><label>Name</label><input name="name" class="input" value="${escapeHtml(u.name)}" required /></div>
              <div class="field"><label>Phone</label><input name="phone" class="input" value="${escapeHtml(u.phone)}" required /></div>
              <div class="field">
                <label>Assigned Trainer</label>
                <select name="trainerId" class="select">
                  <option value="">Unassigned</option>
                  ${db.state.trainers.map((t) => `<option value="${t.id}" ${m.assignedTrainerId === t.id ? 'selected' : ''}>${escapeHtml(db.getUser(t.userId)?.name || 'Trainer')}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>Assigned Workout</label>
                <select name="workoutId" class="select">
                  ${db.state.workouts.map((w) => `<option value="${w.id}" ${m.assignedWorkoutId === w.id ? 'selected' : ''}>${escapeHtml(w.title)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>Assigned Diet Plan</label>
                <select name="dietId" class="select">
                  ${db.state.dietPlans.map((d) => `<option value="${d.id}" ${m.assignedDietId === d.id ? 'selected' : ''}>${escapeHtml(d.title)}</option>`).join('')}
                </select>
              </div>
              <div class="field"><label>Goal</label>
                <select name="goal" class="select">
                  ${['muscle-building', 'fat-loss', 'strength', 'endurance', 'general-fitness'].map((g) => `<option value="${g}" ${m.goal === g ? 'selected' : ''}>${titleCase(g)}</option>`).join('')}
                </select>
              </div>
              <div class="field full"><label>Coaching Notes</label><textarea name="notes" class="textarea">${escapeHtml(m.notes || '')}</textarea></div>
              <div class="full modal-actions">
                <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
                <button type="submit" class="btn btn-primary">Save Changes</button>
              </div>
            </form>
          `,
          onMount: (el) => {
            el.querySelector('#edit-mbr-form')?.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget as HTMLFormElement);
              db.updateMember(
                mId,
                {
                  assignedTrainerId: String(fd.get('trainerId') || '') || undefined,
                  assignedWorkoutId: String(fd.get('workoutId') || ''),
                  assignedDietId: String(fd.get('dietId') || ''),
                  goal: String(fd.get('goal')) as 'strength',
                  notes: String(fd.get('notes') || ''),
                },
                { name: String(fd.get('name')), phone: String(fd.get('phone')) }
              );
              closeModal();
              showToast('Member profile updated.');
              draw();
            });
          },
        });
      })
    );

    container.querySelectorAll('[data-del-member]').forEach((b) =>
      b.addEventListener('click', async () => {
        const mId = (b as HTMLElement).dataset.delMember!;
        const ok = await confirmDialog({
          title: 'Remove Member Account',
          message: 'This removes the member profile, subscriptions, and attendance history. This action cannot be undone.',
          confirmLabel: 'Delete Member',
          danger: true,
        });
        if (ok) {
          db.deleteMember(mId);
          showToast('Member removed.');
          draw();
        }
      })
    );
  };

  draw();
}

export function renderPlansView(container: HTMLElement): void {
  const user = db.getCurrentUser()!;
  const isAdmin = user.role === 'admin';
  const member = db.getCurrentMember();
  const sym = db.state.settings.currencySymbol;

  const draw = () => {
    const activeSub = member ? db.getActiveSubscription(member.id) : undefined;
    const activePlan = activeSub ? db.getPlan(activeSub.planId) : undefined;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Membership Plans &amp; Packages</h1>
          <p class="page-subtitle">${isAdmin ? 'Create, price, and manage monthly, quarterly, half-yearly, annual, and custom packages.' : 'Compare plans, apply promotional codes, and renew or upgrade your access.'}</p>
        </div>
        ${
          isAdmin
            ? `<div class="page-actions">
                <button type="button" class="btn btn-secondary" id="add-coupon-btn">${icon('tag', 15)} Add Coupon</button>
                <button type="button" class="btn btn-primary" id="add-plan-btn">${icon('plus', 15)} New Plan</button>
              </div>`
            : ''
        }
      </div>

      ${
        member && activeSub
          ? `<div class="card" style="margin-bottom:20px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
              <div>
                <div class="meta-line"><span>Your Current Subscription</span><span aria-hidden="true">·</span><span class="status-label ${statusClass(db.getEffectiveMembershipStatus(member.id))}">${titleCase(db.getEffectiveMembershipStatus(member.id))}</span></div>
                <div style="font-size:18px;font-weight:700;margin-top:4px;">${escapeHtml(activePlan?.name || 'Starter Trial')}</div>
                <div class="secondary mono" style="font-size:12.5px;">Valid through ${formatDate(activeSub.endDate)} (${Math.max(0, daysBetween(todayISO(), activeSub.endDate))} days remaining)</div>
              </div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn btn-secondary btn-sm" id="mbr-pause-self">${activeSub.status === 'paused' ? 'Resume Membership' : 'Pause Membership'}</button>
              </div>
            </div>`
          : ''
      }

      <div class="grid-3">
        ${db.state.plans
          .map(
            (plan) => `
          <div class="plan-card ${plan.isPopular ? 'is-popular' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="muted" style="font-size:12px;font-weight:600;">${titleCase(plan.cycle)} · ${plan.durationDays} days</span>
              ${plan.isPopular ? `<span class="accent-text" style="font-size:11.5px;font-weight:700;">Recommended</span>` : ''}
            </div>
            <h2 style="margin:0;font-size:20px;font-weight:700;">${escapeHtml(plan.name)}</h2>
            <div class="plan-price">${formatCurrency(plan.price, sym)}</div>
            <p class="secondary" style="margin:0;font-size:13px;">${escapeHtml(plan.description)}</p>
            <ul class="plan-features">
              ${plan.features.map((f) => `<li><span class="accent-text">${icon('check', 14)}</span><span>${escapeHtml(f)}</span></li>`).join('')}
            </ul>
            ${
              isAdmin
                ? `<div style="display:flex;gap:8px;">
                    <button type="button" class="btn btn-secondary btn-sm" style="flex:1;" data-edit-plan="${plan.id}">${icon('edit', 14)} Edit</button>
                    <button type="button" class="btn btn-ghost btn-sm danger-text" data-del-plan="${plan.id}">${icon('trash', 14)}</button>
                  </div>`
                : `<button type="button" class="btn ${plan.isPopular ? 'btn-primary' : 'btn-secondary'} btn-block" data-select-plan="${plan.id}">
                    ${activeSub?.planId === plan.id ? 'Renew Plan' : 'Choose Plan'}
                  </button>`
            }
          </div>`
          )
          .join('')}
      </div>

      <div class="card card-flush" style="margin-top:8px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">Promotional Coupons &amp; Discounts</h2>
            <p class="card-subtitle">Apply valid codes during checkout or renewal</p>
          </div>
        </div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Code</th><th>Discount</th><th>Description</th><th>Expires</th><th>Used</th><th class="right">Status</th></tr></thead>
          <tbody>
            ${db.state.coupons
              .map(
                (c) => `
              <tr>
                <td class="mono" style="font-weight:600;">${escapeHtml(c.code)}</td>
                <td class="mono accent-text">${c.discountPct}% off</td>
                <td>${escapeHtml(c.description)}</td>
                <td class="mono">${formatDate(c.expiresAt)}</td>
                <td class="mono">${c.usageCount}</td>
                <td class="right" style="white-space:nowrap;">
                  <span class="status-label ${c.isActive ? 'status-good' : 'status-muted'}">${c.isActive ? 'Active' : 'Inactive'}</span>
                  ${
                    isAdmin
                      ? `<button type="button" class="btn btn-ghost btn-sm" data-toggle-cpn="${c.id}" style="margin-left:8px;">Toggle</button>
                         <button type="button" class="btn btn-ghost btn-sm danger-text" data-del-cpn="${c.id}">${icon('trash', 13)}</button>`
                      : ''
                  }
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
      </div>
    `;

    container.querySelector('#mbr-pause-self')?.addEventListener('click', () => {
      if (!activeSub) return;
      db.updateSubscriptionStatus(activeSub.id, activeSub.status === 'paused' ? 'active' : 'paused');
      showToast('Membership status updated.');
      draw();
    });

    container.querySelectorAll('[data-select-plan]').forEach((btn) =>
      btn.addEventListener('click', () => {
        if (!member) return;
        const plan = db.getPlan((btn as HTMLElement).dataset.selectPlan);
        if (!plan) return;
        openModal({
          title: `Checkout — ${plan.name}`,
          subtitle: `${formatCurrency(plan.price, sym)} + ${db.state.settings.taxRatePct}% tax · ${plan.durationDays} days`,
          size: 'sm',
          bodyHtml: `
            <form id="checkout-form" style="display:flex;flex-direction:column;gap:14px;">
              <div class="field">
                <label>Payment Method</label>
                <select name="method" class="select">
                  <option value="online">Online Gateway (Card / Wallet)</option>
                  <option value="upi">UPI Instant Pay</option>
                  <option value="card">Debit / Credit Card</option>
                  <option value="cash">Pay Cash at Front Desk</option>
                </select>
              </div>
              <div class="field">
                <label>Promo Code (optional)</label>
                <input name="coupon" class="input mono" placeholder="Try FITPRO10 or UPGRADE15" />
              </div>
              <div id="checkout-summary" style="font-size:13px;color:var(--text-secondary);">
                Total due today: <strong class="mono" style="color:var(--text);">${formatCurrency(plan.price * (1 + db.state.settings.taxRatePct / 100), sym)}</strong>
              </div>
              <div class="modal-actions">
                <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
                <button type="submit" class="btn btn-primary">Complete Payment</button>
              </div>
            </form>
          `,
          onMount: (el) => {
            el.querySelector('#checkout-form')?.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget as HTMLFormElement);
              const method = String(fd.get('method')) as PaymentMethod;
              const coupon = String(fd.get('coupon') || '');
              const res = db.assignSubscription(member.id, plan.id, method, coupon, method !== 'cash');
              closeModal();
              if (res) {
                showToast(
                  method === 'cash'
                    ? `Invoice ${res.payment.invoiceNo} created. Settle cash at front desk.`
                    : `Payment successful! ${plan.name} active.`
                );
              }
              draw();
            });
          },
        });
      })
    );

    const openPlanEditor = (existing?: MembershipPlan) => {
      openModal({
        title: existing ? `Edit ${existing.name}` : 'Create Membership Plan',
        size: 'md',
        bodyHtml: `
          <form id="plan-form" class="form-grid">
            <div class="field full"><label>Plan Name</label><input name="name" class="input" value="${escapeHtml(existing?.name || '')}" required /></div>
            <div class="field">
              <label>Billing Cycle</label>
              <select name="cycle" class="select">
                ${['monthly', 'quarterly', 'half-yearly', 'annual', 'custom'].map((cy) => `<option value="${cy}" ${existing?.cycle === cy ? 'selected' : ''}>${titleCase(cy)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Duration (days)</label><input name="durationDays" type="number" class="input tabular" value="${existing?.durationDays || 30}" min="1" required /></div>
            <div class="field"><label>Price (${sym})</label><input name="price" type="number" step="0.01" class="input tabular" value="${existing?.price || 69}" min="1" required /></div>
            <div class="field"><label>Status</label>
              <select name="isActive" class="select">
                <option value="true" ${existing?.isActive !== false ? 'selected' : ''}>Active</option>
                <option value="false" ${existing?.isActive === false ? 'selected' : ''}>Hidden</option>
              </select>
            </div>
            <div class="field full"><label>Description</label><textarea name="description" class="textarea" required>${escapeHtml(existing?.description || '')}</textarea></div>
            <div class="field full"><label>Included Features (one per line)</label><textarea name="features" class="textarea" required>${escapeHtml((existing?.features || ['Full floor access', 'QR check-in']).join('\n'))}</textarea></div>
            <div class="full modal-actions">
              <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
              <button type="submit" class="btn btn-primary">Save Plan</button>
            </div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#plan-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.savePlan({
              id: existing?.id,
              name: String(fd.get('name')),
              cycle: String(fd.get('cycle')) as PlanCycle,
              durationDays: Number(fd.get('durationDays')),
              price: Number(fd.get('price')),
              description: String(fd.get('description')),
              features: String(fd.get('features')).split('\n').map((s) => s.trim()).filter(Boolean),
              isActive: String(fd.get('isActive')) === 'true',
              isPopular: existing?.isPopular,
            });
            closeModal();
            showToast(existing ? 'Plan updated.' : 'New plan created.');
            draw();
          });
        },
      });
    };

    container.querySelector('#add-plan-btn')?.addEventListener('click', () => openPlanEditor());
    container.querySelectorAll('[data-edit-plan]').forEach((b) =>
      b.addEventListener('click', () => openPlanEditor(db.getPlan((b as HTMLElement).dataset.editPlan)))
    );
    container.querySelectorAll('[data-del-plan]').forEach((b) =>
      b.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: 'Delete Plan', message: 'Remove this package from future enrollments?', danger: true, confirmLabel: 'Delete' });
        if (ok) {
          db.deletePlan((b as HTMLElement).dataset.delPlan!);
          showToast('Plan removed.');
          draw();
        }
      })
    );

    container.querySelector('#add-coupon-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Create Promotional Coupon',
        size: 'sm',
        bodyHtml: `
          <form id="cpn-form" style="display:flex;flex-direction:column;gap:14px;">
            <div class="field"><label>Coupon Code</label><input name="code" class="input mono" placeholder="SPRING25" required /></div>
            <div class="field"><label>Discount (%)</label><input name="discountPct" type="number" class="input tabular" min="1" max="90" value="15" required /></div>
            <div class="field"><label>Description</label><input name="description" class="input" placeholder="Limited seasonal discount" required /></div>
            <div class="field"><label>Expires On</label><input name="expiresAt" type="date" class="input" value="${todayISO()}" required /></div>
            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
              <button type="submit" class="btn btn-primary">Save Coupon</button>
            </div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#cpn-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.saveCoupon({
              code: String(fd.get('code')),
              discountPct: Number(fd.get('discountPct')),
              description: String(fd.get('description')),
              expiresAt: String(fd.get('expiresAt')),
              isActive: true,
            });
            closeModal();
            showToast('Coupon created.');
            draw();
          });
        },
      });
    });

    container.querySelectorAll('[data-toggle-cpn]').forEach((b) =>
      b.addEventListener('click', () => {
        db.toggleCoupon((b as HTMLElement).dataset.toggleCpn!);
        draw();
      })
    );
    container.querySelectorAll('[data-del-cpn]').forEach((b) =>
      b.addEventListener('click', () => {
        db.deleteCoupon((b as HTMLElement).dataset.delCpn!);
        showToast('Coupon deleted.');
        draw();
      })
    );
  };

  draw();
}

export function renderPaymentsView(container: HTMLElement): void {
  const user = db.getCurrentUser()!;
  const isAdmin = user.role === 'admin';
  const member = db.getCurrentMember();
  const sym = db.state.settings.currencySymbol;
  let tab: 'invoices' | 'expenses' = 'invoices';
  let statusFilter = 'all';

  const draw = () => {
    const allPayments = isAdmin
      ? db.state.payments
      : db.state.payments.filter((p) => p.memberId === member?.id);
    const filteredPayments = allPayments.filter((p) => statusFilter === 'all' || p.status === statusFilter);
    const totalPaid = allPayments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.total, 0);
    const totalPending = allPayments.filter((p) => p.status === 'pending' || p.status === 'overdue').reduce((s, p) => s + p.total, 0);
    const totalExpenses = db.state.expenses.reduce((s, e) => s + e.amount, 0);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">${isAdmin ? 'Billing, Payments &amp; Expenses' : 'Invoices &amp; Payments'}</h1>
          <p class="page-subtitle">${isAdmin ? 'Record Cash/UPI/Online payments, send reminders, manage expenses, and export reports.' : 'Review payment history, settle pending balances, and print official receipts.'}</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary" id="pay-export-csv">${icon('excel', 15)} Export CSV</button>
          <button type="button" class="btn btn-secondary" id="pay-print-report">${icon('printer', 15)} Print Report</button>
          ${isAdmin ? `<button type="button" class="btn btn-primary" id="pay-record-btn">${icon('plus', 15)} Record Payment</button>` : ''}
        </div>
      </div>

      <div class="kpi-grid ${isAdmin ? '' : 'kpi-grid-3'}">
        <div class="kpi-card">
          <span class="kpi-label">${isAdmin ? 'Collected Revenue' : 'Total Paid'}</span>
          <span class="kpi-value">${formatCurrency(totalPaid, sym)}</span>
          <span class="kpi-meta">${allPayments.filter((p) => p.status === 'paid').length} settled invoices</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Pending / Overdue</span>
          <span class="kpi-value">${formatCurrency(totalPending, sym)}</span>
          <span class="kpi-meta">${allPayments.filter((p) => p.status !== 'paid').length} open invoice(s)</span>
        </div>
        ${
          isAdmin
            ? `<div class="kpi-card">
                <span class="kpi-label">Operating Expenses</span>
                <span class="kpi-value">${formatCurrency(totalExpenses, sym)}</span>
                <span class="kpi-meta">${db.state.expenses.length} recorded entries</span>
              </div>
              <div class="kpi-card">
                <span class="kpi-label">Net Club Profit</span>
                <span class="kpi-value accent-text">${formatCurrency(totalPaid - totalExpenses, sym)}</span>
                <span class="kpi-meta">Revenue minus expenses</span>
              </div>`
            : `<div class="kpi-card">
                <span class="kpi-label">Reward Credits</span>
                <span class="kpi-value accent-text">${member?.rewardPoints || 0}</span>
                <span class="kpi-meta">Earned via check-ins &amp; referrals</span>
              </div>`
        }
      </div>

      ${
        isAdmin
          ? `<div class="toolbar">
              <div class="segment-bar">
                <button type="button" class="segment-btn ${tab === 'invoices' ? 'is-active' : ''}" data-pay-tab="invoices">Invoices &amp; Payments</button>
                <button type="button" class="segment-btn ${tab === 'expenses' ? 'is-active' : ''}" data-pay-tab="expenses">Expense Ledger</button>
              </div>
              ${
                tab === 'invoices'
                  ? `<div class="segment-bar">
                      ${['all', 'paid', 'pending', 'overdue']
                        .map((s) => `<button type="button" class="segment-btn ${statusFilter === s ? 'is-active' : ''}" data-pay-filter="${s}">${titleCase(s)}</button>`)
                        .join('')}
                    </div>`
                  : `<button type="button" class="btn btn-primary btn-sm" id="add-expense-btn">${icon('plus', 14)} Add Expense</button>`
              }
            </div>`
          : ''
      }

      ${
        tab === 'invoices'
          ? `<div class="card card-flush">
              <div class="table-wrap"><table class="table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    ${isAdmin ? '<th>Member</th>' : ''}
                    <th>Description</th>
                    <th>Method</th>
                    <th>Date</th>
                    <th class="right">Total</th>
                    <th>Status</th>
                    <th class="right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredPayments
                    .map((p) => {
                      const mu = db.getMemberUser(p.memberId)?.user;
                      return `
                        <tr>
                          <td class="mono" style="font-weight:600;">${escapeHtml(p.invoiceNo)}</td>
                          ${isAdmin ? `<td>${escapeHtml(mu?.name || 'Member')}</td>` : ''}
                          <td>${escapeHtml(p.description)}</td>
                          <td>${p.method.toUpperCase()}</td>
                          <td class="mono">${formatDate(p.paidAt || p.dueDate)}</td>
                          <td class="right mono" style="font-weight:600;">${formatCurrency(p.total, sym)}</td>
                          <td><span class="status-label ${statusClass(p.status)}">${titleCase(p.status)}</span></td>
                          <td class="right" style="white-space:nowrap;">
                            ${
                              p.status !== 'paid'
                                ? `<button type="button" class="btn btn-primary btn-sm" data-settle-pay="${p.id}">${isAdmin ? 'Mark Paid' : 'Pay Now'}</button>`
                                : ''
                            }
                            <button type="button" class="btn btn-ghost btn-sm" data-print-inv="${p.id}" title="Print Invoice">${icon('printer', 14)}</button>
                          </td>
                        </tr>`;
                    })
                    .join('')}
                </tbody>
              </table></div>
            </div>`
          : `<div class="card card-flush">
              <div class="table-wrap"><table class="table">
                <thead><tr><th>Title</th><th>Category</th><th>Vendor</th><th>Date</th><th class="right">Amount</th><th class="right">Action</th></tr></thead>
                <tbody>
                  ${db.state.expenses
                    .map(
                      (ex) => `
                    <tr>
                      <td style="font-weight:600;">${escapeHtml(ex.title)}</td>
                      <td>${titleCase(ex.category)}</td>
                      <td>${escapeHtml(ex.vendor)}</td>
                      <td class="mono">${formatDate(ex.date)}</td>
                      <td class="right mono">${formatCurrency(ex.amount, sym)}</td>
                      <td class="right"><button type="button" class="btn btn-ghost btn-sm danger-text" data-del-exp="${ex.id}">${icon('trash', 14)}</button></td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table></div>
            </div>`
      }
    `;

    container.querySelectorAll('[data-pay-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        tab = (b as HTMLElement).dataset.payTab as 'invoices' | 'expenses';
        draw();
      })
    );
    container.querySelectorAll('[data-pay-filter]').forEach((b) =>
      b.addEventListener('click', () => {
        statusFilter = (b as HTMLElement).dataset.payFilter || 'all';
        draw();
      })
    );

    container.querySelectorAll('[data-settle-pay]').forEach((b) =>
      b.addEventListener('click', () => {
        const pid = (b as HTMLElement).dataset.settlePay!;
        openModal({
          title: 'Settle Invoice Payment',
          size: 'sm',
          bodyHtml: `
            <form id="settle-form" style="display:flex;flex-direction:column;gap:14px;">
              <div class="field">
                <label>Payment Method</label>
                <select name="method" class="select">
                  <option value="upi">UPI Instant</option>
                  <option value="card">Debit / Credit Card</option>
                  <option value="online">Online Gateway</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
              <div class="modal-actions">
                <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
                <button type="submit" class="btn btn-primary">Confirm Payment</button>
              </div>
            </form>
          `,
          onMount: (el) => {
            el.querySelector('#settle-form')?.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget as HTMLFormElement);
              db.markPaymentPaid(pid, String(fd.get('method')) as PaymentMethod);
              closeModal();
              showToast('Invoice settled & receipt updated.');
              draw();
            });
          },
        });
      })
    );

    container.querySelectorAll('[data-print-inv]').forEach((b) =>
      b.addEventListener('click', () => {
        const p = db.state.payments.find((x) => x.id === (b as HTMLElement).dataset.printInv);
        if (!p) return;
        const mu = db.getMemberUser(p.memberId);
        const s = db.state.settings;
        printHtmlDocument(
          p.invoiceNo,
          `
          <div class="header">
            <div><h1>${escapeHtml(s.gymName)}</h1><div class="muted">${escapeHtml(s.address)}, ${escapeHtml(s.city)}<br/>${escapeHtml(s.phone)} · ${escapeHtml(s.email)}</div></div>
            <div class="right"><h2>INVOICE</h2><div class="muted">${escapeHtml(p.invoiceNo)}<br/>Status: ${titleCase(p.status)}</div></div>
          </div>
          <p><strong>Billed To:</strong> ${escapeHtml(mu?.user.name || 'Member')} (${escapeHtml(mu?.member.memberCode || '')})<br/>
          <strong>Method:</strong> ${p.method.toUpperCase()} ${p.transactionRef ? `· Ref: ${escapeHtml(p.transactionRef)}` : ''}</p>
          <table>
            <thead><tr><th>Description</th><th class="right">Amount</th></tr></thead>
            <tbody>
              <tr><td>${escapeHtml(p.description)}</td><td class="right">${formatCurrency(p.amount, sym)}</td></tr>
              ${p.discount ? `<tr><td>Discount</td><td class="right">-${formatCurrency(p.discount, sym)}</td></tr>` : ''}
              <tr><td>Tax (${s.taxRatePct}%)</td><td class="right">${formatCurrency(p.tax, sym)}</td></tr>
              <tr class="total-row"><td>Total</td><td class="right">${formatCurrency(p.total, sym)}</td></tr>
            </tbody>
          </table>
          <p class="muted" style="margin-top:32px;">Thank you for training with ${escapeHtml(s.gymName)}.</p>
          `
        );
      })
    );

    container.querySelector('#pay-record-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Record Payment',
        size: 'md',
        bodyHtml: `
          <form id="rec-pay-form" class="form-grid">
            <div class="field full">
              <label>Member</label>
              <select name="memberId" class="select" required>
                ${db.state.members.map((m) => `<option value="${m.id}">${escapeHtml(db.getUser(m.userId)?.name || 'Member')} (${m.memberCode})</option>`).join('')}
              </select>
            </div>
            <div class="field full"><label>Description</label><input name="description" class="input" placeholder="Personal Training Pack (4 sessions)" required /></div>
            <div class="field"><label>Amount (${sym})</label><input name="amount" type="number" step="0.01" class="input tabular" value="100" required /></div>
            <div class="field"><label>Method</label><select name="method" class="select"><option value="upi">UPI</option><option value="cash">Cash</option><option value="card">Card</option><option value="online">Online Gateway</option></select></div>
            <div class="field"><label>Status</label><select name="status" class="select"><option value="paid">Paid</option><option value="pending">Pending</option><option value="overdue">Overdue</option></select></div>
            <div class="field"><label>Due Date</label><input name="dueDate" type="date" class="input" value="${todayISO()}" /></div>
            <div class="full modal-actions">
              <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
              <button type="submit" class="btn btn-primary">Save Invoice</button>
            </div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#rec-pay-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.recordPayment({
              memberId: String(fd.get('memberId')),
              description: String(fd.get('description')),
              amount: Number(fd.get('amount')),
              method: String(fd.get('method')) as PaymentMethod,
              status: String(fd.get('status')) as 'paid' | 'pending' | 'overdue',
              dueDate: String(fd.get('dueDate')),
            });
            closeModal();
            showToast('Invoice recorded.');
            draw();
          });
        },
      });
    });

    container.querySelector('#add-expense-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Add Operating Expense',
        size: 'sm',
        bodyHtml: `
          <form id="exp-form" style="display:flex;flex-direction:column;gap:14px;">
            <div class="field"><label>Title</label><input name="title" class="input" placeholder="Dumbbell rack repair" required /></div>
            <div class="field"><label>Category</label>
              <select name="category" class="select">
                ${['equipment', 'rent', 'utilities', 'salaries', 'marketing', 'maintenance', 'other'].map((c) => `<option value="${c}">${titleCase(c)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Vendor</label><input name="vendor" class="input" placeholder="IronWorks Supply" required /></div>
            <div class="field"><label>Amount (${sym})</label><input name="amount" type="number" step="0.01" class="input tabular" required /></div>
            <div class="field"><label>Date</label><input name="date" type="date" class="input" value="${todayISO()}" required /></div>
            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
              <button type="submit" class="btn btn-primary">Save Expense</button>
            </div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#exp-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.saveExpense({
              title: String(fd.get('title')),
              category: String(fd.get('category')) as 'equipment',
              vendor: String(fd.get('vendor')),
              amount: Number(fd.get('amount')),
              date: String(fd.get('date')),
            });
            closeModal();
            showToast('Expense added.');
            draw();
          });
        },
      });
    });

    container.querySelectorAll('[data-del-exp]').forEach((b) =>
      b.addEventListener('click', () => {
        db.deleteExpense((b as HTMLElement).dataset.delExp!);
        showToast('Expense deleted.');
        draw();
      })
    );

    container.querySelector('#pay-export-csv')?.addEventListener('click', () => {
      downloadCSV(
        `fitness-pro-payments-${todayISO()}.csv`,
        ['Invoice', 'Member', 'Description', 'Method', 'Status', 'Total', 'Date'],
        allPayments.map((p) => [
          p.invoiceNo,
          db.getMemberUser(p.memberId)?.user.name || '',
          p.description,
          p.method,
          p.status,
          p.total.toFixed(2),
          p.paidAt || p.dueDate,
        ])
      );
      showToast('Payment ledger exported to CSV.');
    });

    container.querySelector('#pay-print-report')?.addEventListener('click', () => {
      printHtmlDocument(
        'FITNESS PRO Revenue Report',
        `<div class="header"><div><h1>${escapeHtml(db.state.settings.gymName)} — Revenue Report</h1><div class="muted">Generated ${formatDate(todayISO())}</div></div><div class="right"><strong>Total Collected:</strong> ${formatCurrency(totalPaid, sym)}<br/><strong>Expenses:</strong> ${formatCurrency(totalExpenses, sym)}</div></div>
         <table><thead><tr><th>Invoice</th><th>Description</th><th>Method</th><th>Status</th><th class="right">Total</th></tr></thead>
         <tbody>${allPayments.map((p) => `<tr><td>${escapeHtml(p.invoiceNo)}</td><td>${escapeHtml(p.description)}</td><td>${p.method.toUpperCase()}</td><td>${titleCase(p.status)}</td><td class="right">${formatCurrency(p.total, sym)}</td></tr>`).join('')}</tbody></table>`
      );
    });
  };

  draw();
}

export function renderTrainersView(container: HTMLElement): void {
  const user = db.getCurrentUser()!;
  const isAdmin = user.role === 'admin';
  const isMember = user.role === 'member';
  const member = db.getCurrentMember();
  const sym = db.state.settings.currencySymbol;

  const draw = () => {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Trainers &amp; Coaching Team</h1>
          <p class="page-subtitle">Profiles, schedules, availability, client assignments, and personal training bookings.</p>
        </div>
        ${isAdmin ? `<div class="page-actions"><button type="button" class="btn btn-primary" id="add-trainer-btn">${icon('userPlus', 15)} Add Trainer</button></div>` : ''}
      </div>

      <div class="grid-3">
        ${db.state.trainers
          .map((t) => {
            const tu = db.getUser(t.userId);
            const assignedCount = db.state.members.filter((m) => m.assignedTrainerId === t.id).length;
            return `
              <div class="media-card">
                <div class="media-card-img" style="aspect-ratio:1/1;max-height:240px;">
                  ${
                    t.avatarUrl
                      ? `<img src="${escapeHtml(t.avatarUrl)}" alt="${escapeHtml(tu?.name || 'Trainer')}" referrerpolicy="no-referrer" style="object-position:top center;" />`
                      : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-family:var(--font-display);font-size:52px;color:var(--accent);background:var(--surface-inset);">${initials(tu?.name || 'T')}</div>`
                  }
                </div>
                <div class="media-card-body">
                  <div class="meta-line">
                    <span>${escapeHtml(t.specialty)}</span>
                    <span aria-hidden="true">·</span>
                    <span class="${t.isAvailable ? 'good-text' : 'warn-text'}">${t.isAvailable ? 'Available' : 'Fully Booked'}</span>
                  </div>
                  <h2 style="margin:0;font-size:18px;font-weight:700;">${escapeHtml(tu?.name || 'Trainer')}</h2>
                  <p class="secondary" style="margin:0;font-size:13px;">${escapeHtml(t.bio)}</p>
                  <div class="meta-line mono" style="margin-top:4px;">
                    <span>${t.experienceYears} yrs</span>
                    <span>·</span>
                    <span>${t.rating.toFixed(1)} ★</span>
                    <span>·</span>
                    <span>${formatCurrency(t.hourlyRate, sym)}/hr</span>
                  </div>
                  <div class="muted" style="font-size:12px;">${escapeHtml(t.availability)} · ${assignedCount} active client(s)</div>
                  <div class="media-card-footer">
                    <span class="mono muted" style="font-size:12px;">${t.sessionsCompleted} sessions</span>
                    ${
                      isAdmin
                        ? `<button type="button" class="btn btn-secondary btn-sm" data-toggle-trn="${t.id}">${t.isAvailable ? 'Mark Busy' : 'Set Available'}</button>`
                        : isMember
                          ? `<button type="button" class="btn btn-primary btn-sm" data-book-trn="${t.id}">Book Session</button>`
                          : `<span class="muted" style="font-size:12px;">${formatCurrency(t.revenueGenerated, sym)}</span>`
                    }
                  </div>
                </div>
              </div>`;
          })
          .join('')}
      </div>

      ${
        isAdmin
          ? `<div class="card">
              <div class="card-header">
                <div>
                  <h2 class="card-title">Trainer Performance Report</h2>
                  <p class="card-subtitle">Total completed personal training sessions by coach</p>
                </div>
              </div>
              <div class="chart-box chart-box-sm"><canvas id="chart-trainer-perf"></canvas></div>
            </div>`
          : ''
      }
    `;

    if (isAdmin) {
      renderTrainerPerformanceChart(
        'chart-trainer-perf',
        db.state.trainers.map((t) => db.getUser(t.userId)?.name || 'Coach'),
        db.state.trainers.map((t) => t.sessionsCompleted)
      );
    }

    container.querySelectorAll('[data-toggle-trn]').forEach((b) =>
      b.addEventListener('click', () => {
        const t = db.getTrainer((b as HTMLElement).dataset.toggleTrn);
        if (t) {
          db.updateTrainer(t.id, { isAvailable: !t.isAvailable });
          draw();
        }
      })
    );

    container.querySelectorAll('[data-book-trn]').forEach((b) =>
      b.addEventListener('click', () => {
        if (!member) return;
        const trn = db.getTrainer((b as HTMLElement).dataset.bookTrn);
        const tu = trn ? db.getUser(trn.userId) : undefined;
        if (!trn) return;
        openModal({
          title: `Book Session — ${tu?.name || 'Trainer'}`,
          subtitle: `${formatCurrency(trn.hourlyRate, sym)} / hr · ${trn.availability}`,
          size: 'sm',
          bodyHtml: `
            <form id="book-pt-form" style="display:flex;flex-direction:column;gap:14px;">
              <div class="field"><label>Date</label><input name="date" type="date" class="input" value="${todayISO()}" required /></div>
              <div class="field"><label>Time Slot</label>
                <select name="timeSlot" class="select">
                  <option>07:00 – 08:00</option>
                  <option>09:00 – 10:00</option>
                  <option>11:30 – 12:30</option>
                  <option>15:00 – 16:00</option>
                  <option>18:00 – 19:00</option>
                </select>
              </div>
              <div class="field"><label>Session Focus</label><input name="topic" class="input" placeholder="Form check & squat progression" required /></div>
              <div class="field"><label>Notes</label><textarea name="notes" class="textarea" placeholder="Any injuries or goals to highlight..."></textarea></div>
              <div class="modal-actions">
                <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
                <button type="submit" class="btn btn-primary">Request Booking</button>
              </div>
            </form>
          `,
          onMount: (el) => {
            el.querySelector('#book-pt-form')?.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget as HTMLFormElement);
              db.createBooking({
                memberId: member.id,
                trainerId: trn.id,
                date: String(fd.get('date')),
                timeSlot: String(fd.get('timeSlot')),
                topic: String(fd.get('topic')),
                notes: String(fd.get('notes') || ''),
              });
              closeModal();
              showToast('Personal training session requested.');
            });
          },
        });
      })
    );

    container.querySelector('#add-trainer-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Add New Trainer',
        size: 'md',
        bodyHtml: `
          <form id="add-trn-form" class="form-grid">
            <div class="field"><label>Full Name</label><input name="name" class="input" required /></div>
            <div class="field"><label>Email</label><input name="email" type="email" class="input" required /></div>
            <div class="field"><label>Phone</label><input name="phone" class="input" required /></div>
            <div class="field"><label>Specialty</label><input name="specialty" class="input" placeholder="Olympic Lifting" required /></div>
            <div class="field"><label>Experience (yrs)</label><input name="experienceYears" type="number" class="input tabular" value="4" min="1" /></div>
            <div class="field"><label>Hourly Rate (${sym})</label><input name="hourlyRate" type="number" class="input tabular" value="80" min="20" /></div>
            <div class="field full"><label>Availability</label><input name="availability" class="input" value="Mon–Fri · 07:00 – 15:00" /></div>
            <div class="field full"><label>Certifications (comma separated)</label><input name="certs" class="input" value="NSCA-CPT, CPR/AED" /></div>
            <div class="field full"><label>Bio</label><textarea name="bio" class="textarea" required></textarea></div>
            <div class="full modal-actions">
              <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
              <button type="submit" class="btn btn-primary">Add Trainer</button>
            </div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#add-trn-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            const res = await db.createTrainer({
              name: String(fd.get('name')),
              email: String(fd.get('email')),
              phone: String(fd.get('phone')),
              specialty: String(fd.get('specialty')),
              experienceYears: Number(fd.get('experienceYears')),
              hourlyRate: Number(fd.get('hourlyRate')),
              availability: String(fd.get('availability')),
              certifications: String(fd.get('certs')).split(',').map((s) => s.trim()).filter(Boolean),
              bio: String(fd.get('bio')),
            });
            if (!res.ok) {
              showToast(res.error || 'Could not add trainer.', 'error');
              return;
            }
            closeModal();
            showToast('Trainer added to team.');
            draw();
          });
        },
      });
    });
  };

  draw();
}
