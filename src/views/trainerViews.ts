import { db } from '../services/db.ts';
import { icon } from '../services/icons.ts';
import {
  calcBMI,
  closeModal,
  escapeHtml,
  formatCurrency,
  formatDate,
  initials,
  openModal,
  showToast,
  titleCase,
  todayISO,
} from '../services/utils.ts';
import type { NavSection } from '../types.ts';

export function renderTrainerDashboard(container: HTMLElement, navigate: (s: NavSection) => void): void {
  const user = db.getCurrentUser()!;
  const trainer = db.getCurrentTrainer();
  if (!trainer) {
    container.innerHTML = `<div class="empty-state"><h3>Trainer profile unavailable</h3></div>`;
    return;
  }

  const clients = db.state.members.filter((m) => m.assignedTrainerId === trainer.id);
  const bookings = db.state.bookings.filter((b) => b.trainerId === trainer.id);
  const pending = bookings.filter((b) => b.status === 'pending');
  const confirmed = bookings.filter((b) => b.status === 'confirmed');
  const sym = db.state.settings.currencySymbol;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Coach Workspace — ${escapeHtml(user.name)}</h1>
        <p class="page-subtitle">${escapeHtml(trainer.specialty)} · ${escapeHtml(trainer.availability)}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-secondary" id="trn-avail-toggle">
          ${trainer.isAvailable ? 'Mark Unavailable' : 'Set Available'}
        </button>
        <button type="button" class="btn btn-primary" data-nav="workouts">${icon('dumbbell', 15)} Manage Programs</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Assigned Clients ${icon('users', 15)}</span>
        <span class="kpi-value">${clients.length}</span>
        <span class="kpi-meta">Active coaching roster</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Pending Requests ${icon('clock', 15)}</span>
        <span class="kpi-value">${pending.length}</span>
        <span class="kpi-meta">${confirmed.length} confirmed upcoming</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Completed Sessions ${icon('checkCircle', 15)}</span>
        <span class="kpi-value">${trainer.sessionsCompleted}</span>
        <span class="kpi-meta">Rating ${trainer.rating.toFixed(1)} ★</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Coaching Revenue ${icon('wallet', 15)}</span>
        <span class="kpi-value">${formatCurrency(trainer.revenueGenerated, sym)}</span>
        <span class="kpi-meta">${formatCurrency(trainer.hourlyRate, sym)} / hr rate</span>
      </div>
    </div>

    <div class="grid-main-side">
      <div class="card card-flush">
        <div class="card-header">
          <div>
            <h2 class="card-title">My Assigned Clients</h2>
            <p class="card-subtitle">Assign workout plans, diet plans, and monitor progress</p>
          </div>
        </div>
        ${
          clients.length
            ? `<div class="table-wrap"><table class="table">
                <thead><tr><th>Member</th><th>Goal &amp; BMI</th><th>Program</th><th class="right">Action</th></tr></thead>
                <tbody>
                  ${clients
                    .map((c) => {
                      const cu = db.getUser(c.userId);
                      const wk = db.state.workouts.find((w) => w.id === c.assignedWorkoutId);
                      return `
                        <tr>
                          <td>
                            <div class="person-cell">
                              <span class="avatar">${initials(cu?.name || 'M')}</span>
                              <div>
                                <div class="person-name">${escapeHtml(cu?.name || 'Member')}</div>
                                <div class="person-sub">${escapeHtml(cu?.email || '')}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div>${titleCase(c.goal)}</div>
                            <div class="person-sub mono">${c.currentWeightKg} kg · BMI ${calcBMI(c.currentWeightKg, c.heightCm)}</div>
                          </td>
                          <td>${escapeHtml(wk?.title || 'Unassigned')}</td>
                          <td class="right"><button type="button" class="btn btn-secondary btn-sm" data-assign-client="${c.id}">Assign Plan</button></td>
                        </tr>`;
                    })
                    .join('')}
                </tbody>
              </table></div>`
            : `<div class="empty-state"><h3>No assigned clients yet</h3><p>Administrators can assign members to your roster from the Members view.</p></div>`
        }
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Upcoming Schedule</h2>
            <p class="card-subtitle">Approve or complete sessions</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="bookings">All bookings</button>
        </div>
        <div class="list-rows">
          ${bookings.slice(0, 5).length
            ? bookings
                .slice(0, 5)
                .map((b) => {
                  const mu = db.getMemberUser(b.memberId)?.user;
                  return `
                    <div class="list-row" style="flex-direction:column;align-items:stretch;gap:8px;">
                      <div style="display:flex;justify-content:space-between;gap:10px;">
                        <div>
                          <div style="font-weight:600;">${escapeHtml(b.topic)}</div>
                          <div class="muted" style="font-size:12px;">${escapeHtml(mu?.name || 'Member')} · <span class="mono">${formatDate(b.date)} · ${escapeHtml(b.timeSlot)}</span></div>
                        </div>
                        <span class="status-label ${b.status === 'confirmed' || b.status === 'completed' ? 'status-good' : b.status === 'pending' ? 'status-warn' : 'status-danger'}">${titleCase(b.status)}</span>
                      </div>
                      <div style="display:flex;gap:8px;">
                        ${b.status === 'pending' ? `<button type="button" class="btn btn-primary btn-sm" data-bk-set="${b.id}:confirmed">Confirm</button>` : ''}
                        ${b.status === 'confirmed' ? `<button type="button" class="btn btn-secondary btn-sm" data-bk-set="${b.id}:completed">Mark Completed</button>` : ''}
                        ${b.status !== 'completed' && b.status !== 'cancelled' ? `<button type="button" class="btn btn-ghost btn-sm danger-text" data-bk-set="${b.id}:cancelled">Cancel</button>` : ''}
                      </div>
                    </div>`;
                })
                .join('')
            : `<p class="muted" style="margin:0;">No sessions scheduled.</p>`}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-nav]').forEach((el) =>
    el.addEventListener('click', () => navigate((el as HTMLElement).dataset.nav as NavSection))
  );

  container.querySelector('#trn-avail-toggle')?.addEventListener('click', () => {
    db.updateTrainer(trainer.id, { isAvailable: !trainer.isAvailable });
    showToast(`Availability set to ${!trainer.isAvailable ? 'Available' : 'Unavailable'}.`);
    renderTrainerDashboard(container, navigate);
  });

  container.querySelectorAll('[data-bk-set]').forEach((b) =>
    b.addEventListener('click', () => {
      const [id, status] = (b as HTMLElement).dataset.bkSet!.split(':');
      db.updateBookingStatus(id, status as 'confirmed');
      showToast(`Session marked ${status}.`);
      renderTrainerDashboard(container, navigate);
    })
  );

  container.querySelectorAll('[data-assign-client]').forEach((b) =>
    b.addEventListener('click', () => {
      const cid = (b as HTMLElement).dataset.assignClient!;
      const m = db.getMember(cid);
      const u = m ? db.getUser(m.userId) : undefined;
      if (!m || !u) return;
      openModal({
        title: `Assign Coaching Plan — ${u.name}`,
        size: 'md',
        bodyHtml: `
          <form id="assign-plan-form" style="display:flex;flex-direction:column;gap:14px;">
            <div class="field">
              <label>Workout Program</label>
              <select name="workoutId" class="select">
                ${db.state.workouts.map((w) => `<option value="${w.id}" ${m.assignedWorkoutId === w.id ? 'selected' : ''}>${escapeHtml(w.title)} (${titleCase(w.level)})</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Diet Plan</label>
              <select name="dietId" class="select">
                ${db.state.dietPlans.map((d) => `<option value="${d.id}" ${m.assignedDietId === d.id ? 'selected' : ''}>${escapeHtml(d.title)} (${d.calories} kcal)</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Daily Calorie Target</label><input name="cal" type="number" class="input tabular" value="${m.dailyCalorieTarget}" /></div>
            <div class="field"><label>Coach Notes</label><textarea name="notes" class="textarea">${escapeHtml(m.notes || '')}</textarea></div>
            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
              <button type="submit" class="btn btn-primary">Save &amp; Notify Client</button>
            </div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#assign-plan-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.updateMember(cid, {
              assignedWorkoutId: String(fd.get('workoutId')),
              assignedDietId: String(fd.get('dietId')),
              dailyCalorieTarget: Number(fd.get('cal')),
              notes: String(fd.get('notes') || ''),
            });
            db.pushNotification(m.userId, 'workout_reminder', 'Coach Updated Your Plan', `${user.name} updated your workout and nutrition plan.`, 'workouts');
            closeModal();
            showToast('Client plan assigned & notified.');
            renderTrainerDashboard(container, navigate);
          });
        },
      });
    })
  );
}

export function renderBookingsView(container: HTMLElement): void {
  const user = db.getCurrentUser()!;
  const member = db.getCurrentMember();
  const trainer = db.getCurrentTrainer();

  const draw = () => {
    const list =
      user.role === 'admin'
        ? db.state.bookings
        : user.role === 'trainer'
          ? db.state.bookings.filter((b) => b.trainerId === trainer?.id)
          : db.state.bookings.filter((b) => b.memberId === member?.id);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Personal Training Bookings</h1>
          <p class="page-subtitle">Schedule, confirm, complete, or manage 1-on-1 training sessions.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" id="new-booking-btn">${icon('plus', 15)} Book Session</button>
        </div>
      </div>

      <div class="card card-flush">
        ${
          list.length
            ? `<div class="table-wrap"><table class="table">
                <thead><tr><th>Topic</th><th>Member</th><th>Trainer</th><th>Date &amp; Slot</th><th>Status</th><th class="right">Actions</th></tr></thead>
                <tbody>
                  ${list
                    .map((b) => {
                      const mu = db.getMemberUser(b.memberId)?.user;
                      const tu = db.getTrainerUser(b.trainerId)?.user;
                      return `
                        <tr>
                          <td>
                            <div style="font-weight:600;">${escapeHtml(b.topic)}</div>
                            ${b.notes ? `<div class="person-sub">${escapeHtml(b.notes)}</div>` : ''}
                          </td>
                          <td>${escapeHtml(mu?.name || 'Member')}</td>
                          <td>${escapeHtml(tu?.name || 'Coach')}</td>
                          <td class="mono">${formatDate(b.date)} · ${escapeHtml(b.timeSlot)}</td>
                          <td><span class="status-label ${b.status === 'confirmed' || b.status === 'completed' ? 'status-good' : b.status === 'pending' ? 'status-warn' : 'status-danger'}">${titleCase(b.status)}</span></td>
                          <td class="right" style="white-space:nowrap;">
                            ${user.role !== 'member' && b.status === 'pending' ? `<button type="button" class="btn btn-primary btn-sm" data-bk-act="${b.id}:confirmed">Confirm</button>` : ''}
                            ${user.role !== 'member' && b.status === 'confirmed' ? `<button type="button" class="btn btn-secondary btn-sm" data-bk-act="${b.id}:completed">Complete</button>` : ''}
                            ${b.status !== 'completed' && b.status !== 'cancelled' ? `<button type="button" class="btn btn-ghost btn-sm danger-text" data-bk-act="${b.id}:cancelled">Cancel</button>` : ''}
                          </td>
                        </tr>`;
                    })
                    .join('')}
                </tbody>
              </table></div>`
            : `<div class="empty-state"><h3>No bookings yet</h3><p>Click Book Session to schedule a personal training appointment.</p></div>`
        }
      </div>
    `;

    container.querySelectorAll('[data-bk-act]').forEach((b) =>
      b.addEventListener('click', () => {
        const [id, st] = (b as HTMLElement).dataset.bkAct!.split(':');
        db.updateBookingStatus(id, st as 'confirmed');
        showToast(`Booking ${st}.`);
        draw();
      })
    );

    container.querySelector('#new-booking-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Schedule Personal Training',
        size: 'sm',
        bodyHtml: `
          <form id="bk-create-form" style="display:flex;flex-direction:column;gap:14px;">
            ${
              user.role !== 'member'
                ? `<div class="field"><label>Member</label><select name="memberId" class="select">${db.state.members.map((m) => `<option value="${m.id}">${escapeHtml(db.getUser(m.userId)?.name || 'Member')}</option>`).join('')}</select></div>`
                : ''
            }
            <div class="field"><label>Trainer</label><select name="trainerId" class="select">${db.state.trainers.map((t) => `<option value="${t.id}">${escapeHtml(db.getUser(t.userId)?.name || 'Coach')} — ${escapeHtml(t.specialty)}</option>`).join('')}</select></div>
            <div class="field"><label>Date</label><input name="date" type="date" class="input" value="${todayISO()}" required /></div>
            <div class="field"><label>Time Slot</label><select name="timeSlot" class="select"><option>07:00 – 08:00</option><option>09:00 – 10:00</option><option>11:30 – 12:30</option><option>15:00 – 16:00</option><option>18:00 – 19:00</option></select></div>
            <div class="field"><label>Focus Topic</label><input name="topic" class="input" placeholder="Mobility & barbell technique" required /></div>
            <div class="modal-actions"><button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">Book Session</button></div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#bk-create-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            const mId = member?.id || String(fd.get('memberId'));
            db.createBooking({
              memberId: mId,
              trainerId: String(fd.get('trainerId')),
              date: String(fd.get('date')),
              timeSlot: String(fd.get('timeSlot')),
              topic: String(fd.get('topic')),
            });
            closeModal();
            showToast('Training session booked.');
            draw();
          });
        },
      });
    });
  };

  draw();
}
