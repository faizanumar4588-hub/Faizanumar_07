import { ASSETS, getImageForKey } from '../assets.ts';
import { renderLineProgressChart, renderMacroDonutChart } from '../services/charts.ts';
import { db } from '../services/db.ts';
import { icon } from '../services/icons.ts';
import {
  bmiCategory,
  calcBMI,
  calcTDEE,
  closeModal,
  daysBetween,
  escapeHtml,
  formatCurrency,
  formatDate,
  openModal,
  readFileAsResizedDataUrl,
  showToast,
  titleCase,
  todayISO,
} from '../services/utils.ts';
import type { GoalType, NavSection } from '../types.ts';

export function renderMemberDashboard(container: HTMLElement, navigate: (s: NavSection) => void): void {
  const user = db.getCurrentUser()!;
  const member = db.getCurrentMember();
  if (!member) {
    container.innerHTML = `<div class="empty-state"><h3>Member profile missing</h3></div>`;
    return;
  }

  const today = todayISO();
  const sub = db.getActiveSubscription(member.id);
  const plan = sub ? db.getPlan(sub.planId) : undefined;
  const status = db.getEffectiveMembershipStatus(member.id);
  const daysLeft = sub ? Math.max(0, daysBetween(today, sub.endDate)) : 0;
  const workout = db.state.workouts.find((w) => w.id === member.assignedWorkoutId) || db.state.workouts[0];
  const todayDay = workout?.schedule[0];
  const bmi = calcBMI(member.currentWeightKg, member.heightCm);
  const bmiInfo = bmiCategory(bmi);
  const mealsToday = db.state.mealLogs.filter((l) => l.memberId === member.id && l.date === today);
  const calsToday = mealsToday.reduce((s, m) => s + m.calories, 0);
  const proteinToday = mealsToday.reduce((s, m) => s + m.proteinG, 0);
  const waterMl = member.waterDate === today ? member.waterIntakeTodayMl : 0;
  const waterPct = Math.min(100, Math.round((waterMl / Math.max(1, member.dailyWaterTargetMl)) * 100));
  const calPct = Math.min(100, Math.round((calsToday / Math.max(1, member.dailyCalorieTarget)) * 100));
  const monthAtt = db.state.attendance.filter((a) => a.memberId === member.id && a.date.slice(0, 7) === today.slice(0, 7)).length;
  const upcomingBookings = db.state.bookings.filter((b) => b.memberId === member.id && b.status !== 'cancelled' && b.status !== 'completed');
  const openPayments = db.state.payments.filter((p) => p.memberId === member.id && p.status !== 'paid');
  const notifs = db.getNotificationsForUser(user.id).filter((n) => !n.isRead).slice(0, 4);

  container.innerHTML = `
    <div class="welcome-banner">
      <img src="${ASSETS.workoutStrength}" alt="Training session" referrerpolicy="no-referrer" />
      <div class="welcome-banner-scrim"></div>
      <div class="welcome-banner-content">
        <div class="meta-line" style="color:rgba(243,245,247,0.75);margin-bottom:6px;">
          <span>${escapeHtml(plan?.name || 'Active Membership')}</span>
          <span>·</span>
          <span style="color:#a3ff12;">${titleCase(status)} (${daysLeft}d remaining)</span>
        </div>
        <h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:36px;letter-spacing:0.01em;line-height:1;">Welcome back, ${escapeHtml(user.name.split(' ')[0])}</h1>
        <p style="margin:0;color:rgba(243,245,247,0.78);font-size:13.5px;">Goal: ${titleCase(member.goal)} · Target ${member.targetWeightKg} kg · ${member.rewardPoints} reward points</p>
      </div>
      <div class="welcome-banner-actions">
        <button type="button" class="btn btn-primary" data-nav="attendance">${icon('qr', 16)} Check-In QR</button>
        <button type="button" class="btn btn-secondary" data-nav="workouts">${icon('dumbbell', 16)} Start Workout</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Weight &amp; BMI ${icon('scale', 15)}</span>
        <span class="kpi-value">${member.currentWeightKg} <span style="font-size:14px;color:var(--text-muted);">kg</span></span>
        <span class="kpi-meta">BMI ${bmi} · <span class="${bmiInfo.tone === 'good' ? 'good-text' : 'warn-text'}">${bmiInfo.label}</span></span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Monthly Check-Ins ${icon('calendar', 15)}</span>
        <span class="kpi-value">${monthAtt}</span>
        <span class="kpi-meta">Visits this month</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Calories Today ${icon('flame', 15)}</span>
        <span class="kpi-value">${calsToday}</span>
        <span class="kpi-meta">${proteinToday}g protein · Target ${member.dailyCalorieTarget}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Payment Status ${icon('creditCard', 15)}</span>
        <span class="kpi-value" style="font-size:20px;">${openPayments.length ? `${openPayments.length} Due` : 'All Paid'}</span>
        <span class="kpi-meta">${sub ? `Renews ${formatDate(sub.endDate)}` : 'No plan'}</span>
      </div>
    </div>

    <div class="grid-main-side">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Today's Workout Plan</h2>
            <p class="card-subtitle">${escapeHtml(workout?.title || '')} · ${escapeHtml(todayDay?.focus || '')}</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-nav="workouts">Open Program</button>
        </div>
        <div class="list-rows">
          ${(todayDay?.exerciseIds || [])
            .map((id) => db.state.exercises.find((e) => e.id === id))
            .filter(Boolean)
            .map(
              (ex) => `
            <div class="list-row">
              <div>
                <div style="font-weight:600;">${escapeHtml(ex!.name)}</div>
                <div class="muted" style="font-size:12px;">${escapeHtml(ex!.muscleGroup)} · ${escapeHtml(ex!.equipment)}</div>
              </div>
              <div class="mono secondary" style="font-size:12.5px;">${ex!.sets} × ${escapeHtml(ex!.reps)}</div>
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="card" style="display:flex;flex-direction:column;gap:20px;">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <span style="font-weight:700;font-size:14px;">Daily Hydration</span>
            <span class="mono accent-text" style="font-size:13px;">${waterMl} / ${member.dailyWaterTargetMl} ml</span>
          </div>
          <div class="progress-track"><div class="progress-fill progress-fill-info" style="width:${waterPct}%"></div></div>
          <div style="display:flex;gap:8px;margin-top:12px;">
            <button type="button" class="btn btn-secondary btn-sm" style="flex:1;" data-water="250">+250 ml</button>
            <button type="button" class="btn btn-secondary btn-sm" style="flex:1;" data-water="500">+500 ml</button>
            <button type="button" class="btn btn-ghost btn-sm" data-water="-250">−250</button>
          </div>
        </div>
        <div style="padding-top:16px;border-top:1px solid var(--border);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <span style="font-weight:700;font-size:14px;">Daily Calorie Target</span>
            <span class="mono" style="font-size:13px;">${calPct}%</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${calPct}%"></div></div>
          <div style="display:flex;justify-content:space-between;margin-top:10px;">
            <span class="muted" style="font-size:12px;">${Math.max(0, member.dailyCalorieTarget - calsToday)} kcal remaining</span>
            <button type="button" style="font-size:12px;color:var(--accent);font-weight:600;" data-nav="diet">Log meal →</button>
          </div>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Upcoming Training Sessions</h2>
            <p class="card-subtitle">1-on-1 coaching bookings</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="trainers">Book trainer</button>
        </div>
        ${
          upcomingBookings.length
            ? `<div class="list-rows">
                ${upcomingBookings
                  .map((b) => {
                    const tu = db.getTrainerUser(b.trainerId)?.user;
                    return `
                      <div class="list-row">
                        <div>
                          <div style="font-weight:600;">${escapeHtml(b.topic)}</div>
                          <div class="muted" style="font-size:12px;">with ${escapeHtml(tu?.name || 'Coach')} · <span class="mono">${formatDate(b.date)} · ${escapeHtml(b.timeSlot)}</span></div>
                        </div>
                        <span class="status-label ${b.status === 'confirmed' ? 'status-good' : 'status-warn'}">${titleCase(b.status)}</span>
                      </div>`;
                  })
                  .join('')}
              </div>`
            : `<div class="empty-state" style="padding:20px;"><p>No upcoming personal training sessions booked.</p></div>`
        }
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Recent Notifications</h2>
            <p class="card-subtitle">Reminders, confirmations &amp; offers</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="notifications">View all</button>
        </div>
        ${
          notifs.length
            ? `<div class="list-rows">
                ${notifs
                  .map(
                    (n) => `
                  <div class="list-row">
                    <div>
                      <div style="font-weight:600;">${escapeHtml(n.title)}</div>
                      <div class="secondary" style="font-size:12.5px;">${escapeHtml(n.message)}</div>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state" style="padding:20px;"><p>You are all caught up.</p></div>`
        }
      </div>
    </div>
  `;

  container.querySelectorAll('[data-nav]').forEach((el) =>
    el.addEventListener('click', () => navigate((el as HTMLElement).dataset.nav as NavSection))
  );
  container.querySelectorAll('[data-water]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const delta = Number((btn as HTMLElement).dataset.water || 0);
      db.addWaterIntake(member.id, delta);
      showToast(delta > 0 ? `Added +${delta} ml water intake.` : 'Updated water intake.');
      renderMemberDashboard(container, navigate);
    })
  );
}

export function renderWorkoutsView(container: HTMLElement): void {
  const user = db.getCurrentUser()!;
  const member = db.getCurrentMember();
  const canCreate = user.role === 'admin' || user.role === 'trainer';
  let tab: 'programs' | 'library' | 'history' = 'programs';
  let levelFilter = 'all';
  let activeTimer: number | null = null;

  const stopTimer = () => {
    if (activeTimer) {
      window.clearInterval(activeTimer);
      activeTimer = null;
    }
  };

  const draw = () => {
    const programs = db.state.workouts.filter((w) => levelFilter === 'all' || w.level === levelFilter);
    const exercises = db.state.exercises.filter((e) => levelFilter === 'all' || e.difficulty === levelFilter);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Workouts &amp; Exercise Library</h1>
          <p class="page-subtitle">Structured beginner to advanced programs with interactive logging and rest timer.</p>
        </div>
        ${
          canCreate
            ? `<div class="page-actions">
                <button type="button" class="btn btn-secondary" id="add-ex-btn">${icon('plus', 15)} Add Exercise</button>
                <button type="button" class="btn btn-primary" id="add-wk-btn">${icon('plus', 15)} New Program</button>
              </div>`
            : ''
        }
      </div>

      <div class="toolbar">
        <div class="segment-bar">
          <button type="button" class="segment-btn ${tab === 'programs' ? 'is-active' : ''}" data-wk-tab="programs">Programs</button>
          <button type="button" class="segment-btn ${tab === 'library' ? 'is-active' : ''}" data-wk-tab="library">Exercise Library</button>
          <button type="button" class="segment-btn ${tab === 'history' ? 'is-active' : ''}" data-wk-tab="history">Completed Logs</button>
        </div>
        <div class="segment-bar">
          ${['all', 'beginner', 'intermediate', 'advanced']
            .map((lvl) => `<button type="button" class="segment-btn ${levelFilter === lvl ? 'is-active' : ''}" data-wk-lvl="${lvl}">${titleCase(lvl)}</button>`)
            .join('')}
        </div>
      </div>

      ${
        tab === 'programs'
          ? `<div class="grid-2">
              ${programs
                .map((p) => {
                  const isAssigned = member?.assignedWorkoutId === p.id;
                  return `
                    <div class="media-card">
                      <div class="media-card-img media-card-img-wide">
                        <img src="${getImageForKey(p.imageKey)}" alt="${escapeHtml(p.title)}" referrerpolicy="no-referrer" />
                      </div>
                      <div class="media-card-body">
                        <div class="meta-line">
                          <span>${titleCase(p.level)}</span><span>·</span>
                          <span>${titleCase(p.goal)}</span><span>·</span>
                          <span>${p.daysPerWeek} days/wk</span>
                          ${isAssigned ? `<span>·</span><span class="accent-text">Assigned to you</span>` : ''}
                        </div>
                        <h2 style="margin:0;font-size:19px;font-weight:700;">${escapeHtml(p.title)}</h2>
                        <p class="secondary" style="margin:0;font-size:13px;">${escapeHtml(p.description)}</p>
                        <div class="media-card-footer">
                          <span class="mono muted" style="font-size:12px;">${p.durationWeeks} weeks · ~${p.estimatedMinutes} min</span>
                          <button type="button" class="btn btn-primary btn-sm" data-open-program="${p.id}">${icon('play', 13)} Open &amp; Track</button>
                        </div>
                      </div>
                    </div>`;
                })
                .join('')}
            </div>`
          : tab === 'library'
            ? `<div class="grid-3">
                ${exercises
                  .map(
                    (ex) => `
                  <div class="media-card">
                    <div class="media-card-img">
                      <img src="${getImageForKey(ex.imageKey)}" alt="${escapeHtml(ex.name)}" referrerpolicy="no-referrer" />
                    </div>
                    <div class="media-card-body">
                      <div class="meta-line">
                        <span>${escapeHtml(ex.muscleGroup)}</span><span>·</span><span>${titleCase(ex.difficulty)}</span>
                      </div>
                      <h3 style="margin:0;font-size:16px;font-weight:700;">${escapeHtml(ex.name)}</h3>
                      <p class="secondary" style="margin:0;font-size:12.5px;">${escapeHtml(ex.instructions)}</p>
                      <div class="media-card-footer">
                        <span class="mono" style="font-size:12px;">${ex.sets} × ${escapeHtml(ex.reps)}</span>
                        <span class="mono muted" style="font-size:12px;">Rest ${ex.restSeconds}s</span>
                      </div>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>`
            : `<div class="card card-flush">
                ${
                  db.state.workoutCompletions.length
                    ? `<div class="table-wrap"><table class="table">
                        <thead><tr><th>Workout</th><th>Day</th><th>Duration</th><th>Est. Burn</th><th>Date</th><th>Notes</th></tr></thead>
                        <tbody>
                          ${db.state.workoutCompletions
                            .filter((c) => !member || c.memberId === member.id)
                            .map(
                              (c) => `
                            <tr>
                              <td style="font-weight:600;">${escapeHtml(db.state.workouts.find((w) => w.id === c.programId)?.title || 'Program')}</td>
                              <td>${escapeHtml(c.dayName)}</td>
                              <td class="mono">${c.durationMinutes} min</td>
                              <td class="mono">${c.caloriesBurned} kcal</td>
                              <td class="mono">${formatDate(c.completedAt)}</td>
                              <td class="secondary">${escapeHtml(c.notes || '—')}</td>
                            </tr>`
                            )
                            .join('')}
                        </tbody>
                      </table></div>`
                    : `<div class="empty-state"><h3>No workouts logged yet</h3><p>Open any training program and click Complete Session to record your progress.</p></div>`
                }
              </div>`
      }
    `;

    container.querySelectorAll('[data-wk-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        tab = (b as HTMLElement).dataset.wkTab as typeof tab;
        draw();
      })
    );
    container.querySelectorAll('[data-wk-lvl]').forEach((b) =>
      b.addEventListener('click', () => {
        levelFilter = (b as HTMLElement).dataset.wkLvl || 'all';
        draw();
      })
    );

    container.querySelectorAll('[data-open-program]').forEach((b) =>
      b.addEventListener('click', () => {
        const prog = db.state.workouts.find((w) => w.id === (b as HTMLElement).dataset.openProgram);
        if (!prog) return;
        let selectedDayIdx = 0;
        let secondsLeft = 60;

        const renderModalContent = (el: HTMLElement) => {
          const day = prog.schedule[selectedDayIdx];
          const dayExercises = (day?.exerciseIds || []).map((id) => db.state.exercises.find((e) => e.id === id)).filter(Boolean);
          const body = el.querySelector('.modal-body')!;
          body.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px;">
              <div class="segment-bar">
                ${prog.schedule.map((s, idx) => `<button type="button" class="segment-btn ${idx === selectedDayIdx ? 'is-active' : ''}" data-day-idx="${idx}">${escapeHtml(s.day)}</button>`).join('')}
              </div>
              <div style="display:flex;align-items:center;gap:10px;">
                <span class="timer-display" id="rest-timer-val" style="font-size:22px;">${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}</span>
                <button type="button" class="btn btn-secondary btn-sm" id="rest-start-btn">${activeTimer ? 'Stop' : 'Rest 60s'}</button>
              </div>
            </div>
            <p class="secondary" style="margin:0 0 12px;font-weight:600;">${escapeHtml(day?.focus || '')}</p>
            <div class="list-rows" style="margin-bottom:16px;">
              ${dayExercises
                .map(
                  (ex) => `
                <label class="list-row" style="cursor:pointer;">
                  <div style="display:flex;align-items:center;gap:12px;">
                    <input type="checkbox" class="ex-done-check" value="${ex!.id}" checked style="width:17px;height:17px;accent-color:var(--accent);" />
                    <div>
                      <div style="font-weight:600;">${escapeHtml(ex!.name)}</div>
                      <div class="muted" style="font-size:12px;">${escapeHtml(ex!.muscleGroup)} · Rest ${ex!.restSeconds}s</div>
                    </div>
                  </div>
                  <span class="mono secondary" style="font-size:12.5px;">${ex!.sets} × ${escapeHtml(ex!.reps)}</span>
                </label>`
                )
                .join('')}
            </div>
            <div class="field"><label>Session Notes</label><input id="wk-notes-input" class="input" placeholder="Felt strong today, increased squat load..." /></div>
            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" data-modal-close>Close</button>
              <button type="button" class="btn btn-primary" id="wk-complete-btn">${icon('check', 15)} Log Completed Session</button>
            </div>
          `;

          body.querySelectorAll('[data-day-idx]').forEach((dbtn) =>
            dbtn.addEventListener('click', () => {
              selectedDayIdx = Number((dbtn as HTMLElement).dataset.dayIdx);
              renderModalContent(el);
            })
          );

          body.querySelector('#rest-start-btn')?.addEventListener('click', () => {
            if (activeTimer) {
              stopTimer();
              renderModalContent(el);
              return;
            }
            secondsLeft = 60;
            activeTimer = window.setInterval(() => {
              secondsLeft -= 1;
              const tv = el.querySelector('#rest-timer-val');
              if (tv) tv.textContent = `${String(Math.floor(Math.max(0, secondsLeft) / 60)).padStart(2, '0')}:${String(Math.max(0, secondsLeft) % 60).padStart(2, '0')}`;
              if (secondsLeft <= 0) {
                stopTimer();
                showToast('Rest complete — ready for next set.');
                const btn = el.querySelector('#rest-start-btn');
                if (btn) btn.textContent = 'Rest 60s';
              }
            }, 1000);
            const btn = el.querySelector('#rest-start-btn');
            if (btn) btn.textContent = 'Stop';
          });

          body.querySelector('#wk-complete-btn')?.addEventListener('click', () => {
            stopTimer();
            const checked = Array.from(body.querySelectorAll('.ex-done-check:checked')).map((c) => (c as HTMLInputElement).value);
            const notes = (body.querySelector('#wk-notes-input') as HTMLInputElement)?.value || '';
            const targetMember = member || db.state.members[0];
            if (targetMember) {
              db.logWorkoutCompletion({
                memberId: targetMember.id,
                programId: prog.id,
                dayName: day?.focus || 'Session',
                completedExerciseIds: checked,
                durationMinutes: prog.estimatedMinutes,
                caloriesBurned: Math.round(prog.estimatedMinutes * 7.2),
                notes,
              });
            }
            closeModal();
            showToast('Workout logged! +25 reward points earned.');
            tab = 'history';
            draw();
          });
        };

        openModal({
          title: prog.title,
          subtitle: `${titleCase(prog.level)} · ${prog.durationWeeks} weeks · ${prog.daysPerWeek} days/week`,
          size: 'lg',
          bodyHtml: '',
          onMount: (el) => {
            renderModalContent(el);
            el.querySelector('[data-modal-close]')?.addEventListener('click', stopTimer);
          },
        });
      })
    );

    container.querySelector('#add-ex-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Add Exercise to Library',
        size: 'md',
        bodyHtml: `
          <form id="ex-form" class="form-grid">
            <div class="field full"><label>Exercise Name</label><input name="name" class="input" required /></div>
            <div class="field"><label>Muscle Group</label><input name="muscleGroup" class="input" placeholder="Shoulders" required /></div>
            <div class="field"><label>Equipment</label><input name="equipment" class="input" placeholder="Dumbbells" required /></div>
            <div class="field"><label>Difficulty</label><select name="difficulty" class="select"><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></div>
            <div class="field"><label>Sets</label><input name="sets" type="number" class="input tabular" value="3" required /></div>
            <div class="field"><label>Reps</label><input name="reps" class="input" value="10–12" required /></div>
            <div class="field"><label>Rest (seconds)</label><input name="restSeconds" type="number" class="input tabular" value="75" required /></div>
            <div class="field full"><label>Coaching Instructions</label><textarea name="instructions" class="textarea" required></textarea></div>
            <div class="full modal-actions"><button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">Save Exercise</button></div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#ex-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.saveExercise({
              name: String(fd.get('name')),
              muscleGroup: String(fd.get('muscleGroup')),
              equipment: String(fd.get('equipment')),
              difficulty: String(fd.get('difficulty')) as 'beginner',
              sets: Number(fd.get('sets')),
              reps: String(fd.get('reps')),
              restSeconds: Number(fd.get('restSeconds')),
              instructions: String(fd.get('instructions')),
              imageKey: 'strength',
            });
            closeModal();
            showToast('Exercise added to library.');
            tab = 'library';
            draw();
          });
        },
      });
    });

    container.querySelector('#add-wk-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Create Workout Program',
        size: 'md',
        bodyHtml: `
          <form id="wk-form" class="form-grid">
            <div class="field full"><label>Program Title</label><input name="title" class="input" required /></div>
            <div class="field"><label>Level</label><select name="level" class="select"><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></div>
            <div class="field"><label>Goal</label><select name="goal" class="select"><option value="muscle-building">Muscle Building</option><option value="fat-loss">Fat Loss</option><option value="strength">Strength</option><option value="endurance">Endurance</option></select></div>
            <div class="field"><label>Duration (weeks)</label><input name="durationWeeks" type="number" class="input tabular" value="6" min="1" /></div>
            <div class="field"><label>Est. Minutes / Session</label><input name="estimatedMinutes" type="number" class="input tabular" value="50" min="15" /></div>
            <div class="field full"><label>Description</label><textarea name="description" class="textarea" required></textarea></div>
            <div class="full modal-actions"><button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">Create Program</button></div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#wk-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.saveWorkoutProgram({
              title: String(fd.get('title')),
              level: String(fd.get('level')) as 'beginner',
              goal: String(fd.get('goal')) as GoalType,
              durationWeeks: Number(fd.get('durationWeeks')),
              daysPerWeek: 3,
              estimatedMinutes: Number(fd.get('estimatedMinutes')),
              description: String(fd.get('description')),
              imageKey: 'strength',
              schedule: [
                { day: 'Day 1', focus: 'Primary Compound Session', exerciseIds: db.state.exercises.slice(0, 4).map((x) => x.id) },
                { day: 'Day 2', focus: 'Conditioning & Accessories', exerciseIds: db.state.exercises.slice(4, 8).map((x) => x.id) },
              ],
            });
            closeModal();
            showToast('Workout program created.');
            draw();
          });
        },
      });
    });
  };

  draw();
}

export function renderDietView(container: HTMLElement): void {
  const member = db.getCurrentMember() || db.state.members[0];
  const today = todayISO();

  const draw = () => {
    const activePlan = db.state.dietPlans.find((d) => d.id === member.assignedDietId) || db.state.dietPlans[0];
    const logs = db.state.mealLogs.filter((l) => l.memberId === member.id && l.date === today);
    const totalCal = logs.reduce((s, l) => s + l.calories, 0);
    const totalP = logs.reduce((s, l) => s + l.proteinG, 0);
    const totalC = logs.reduce((s, l) => s + l.carbsG, 0);
    const totalF = logs.reduce((s, l) => s + l.fatG, 0);
    const waterMl = member.waterDate === today ? member.waterIntakeTodayMl : 0;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Diet &amp; Nutrition</h1>
          <p class="page-subtitle">Daily macro tracking, meal planner, water tracker, calorie calculator, and templates.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary" id="calc-cal-btn">${icon('target', 15)} Calorie Calculator</button>
          <button type="button" class="btn btn-primary" id="log-meal-btn">${icon('plus', 15)} Log Meal</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Calories Consumed</span>
          <span class="kpi-value">${totalCal}</span>
          <span class="kpi-meta">Target ${member.dailyCalorieTarget} kcal</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Protein</span>
          <span class="kpi-value accent-text">${totalP}g</span>
          <span class="kpi-meta">Goal ${activePlan.proteinG}g</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Carbs / Fat</span>
          <span class="kpi-value">${totalC}g / ${totalF}g</span>
          <span class="kpi-meta">Goal ${activePlan.carbsG}g / ${activePlan.fatG}g</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Water Today</span>
          <span class="kpi-value">${(waterMl / 1000).toFixed(2)}L</span>
          <span class="kpi-meta">Goal ${(member.dailyWaterTargetMl / 1000).toFixed(1)}L</span>
        </div>
      </div>

      <div class="grid-main-side">
        <div class="card card-flush">
          <div class="card-header">
            <div>
              <h2 class="card-title">Today's Meal Log</h2>
              <p class="card-subtitle">${formatDate(today)}</p>
            </div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-secondary btn-sm" data-water-add="250">+250ml Water</button>
              <button type="button" class="btn btn-secondary btn-sm" data-water-add="500">+500ml</button>
            </div>
          </div>
          ${
            logs.length
              ? `<div class="table-wrap"><table class="table">
                  <thead><tr><th>Meal</th><th>Food Item</th><th class="right">kcal</th><th class="right">P / C / F</th><th class="right">Remove</th></tr></thead>
                  <tbody>
                    ${logs
                      .map(
                        (l) => `
                      <tr>
                        <td style="font-weight:600;">${escapeHtml(l.mealType)}</td>
                        <td>${escapeHtml(l.name)}</td>
                        <td class="right mono">${l.calories}</td>
                        <td class="right mono muted">${l.proteinG} / ${l.carbsG} / ${l.fatG}</td>
                        <td class="right"><button type="button" class="btn btn-ghost btn-sm danger-text" data-del-meal="${l.id}">${icon('trash', 13)}</button></td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                </table></div>`
              : `<div class="empty-state"><h3>No meals logged yet today</h3><p>Add your first meal or quick-log directly from your diet plan templates below.</p></div>`
          }
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Macro Distribution</h2>
              <p class="card-subtitle">Grams logged today</p>
            </div>
          </div>
          <div class="chart-box chart-box-sm"><canvas id="chart-macros"></canvas></div>
        </div>
      </div>

      <h2 style="font-size:17px;font-weight:700;margin:24px 0 14px;">Meal Plan Templates</h2>
      <div class="grid-2">
        ${db.state.dietPlans
          .map(
            (dp) => `
          <div class="media-card">
            <div class="media-card-img" style="aspect-ratio:16/9;">
              <img src="${ASSETS.nutritionMeal}" alt="${escapeHtml(dp.title)}" referrerpolicy="no-referrer" />
            </div>
            <div class="media-card-body">
              <div class="meta-line">
                <span>${titleCase(dp.goal)}</span><span>·</span>
                <span class="mono">${dp.calories} kcal</span><span>·</span>
                <span class="mono">${dp.proteinG}g P / ${dp.carbsG}g C / ${dp.fatG}g F</span>
              </div>
              <h3 style="margin:0;font-size:17px;font-weight:700;">${escapeHtml(dp.title)}</h3>
              <p class="secondary" style="margin:0;font-size:12.5px;">${escapeHtml(dp.description)}</p>
              <div class="list-rows" style="margin-top:8px;">
                ${dp.meals
                  .map(
                    (m, idx) => `
                  <div class="list-row">
                    <div>
                      <div style="font-size:13px;font-weight:600;">${escapeHtml(m.mealType)} — ${escapeHtml(m.name)}</div>
                      <div class="muted mono" style="font-size:11.5px;">${m.time} · ${m.calories} kcal · ${m.proteinG}P ${m.carbsG}C ${m.fatG}F</div>
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm" data-quick-meal="${dp.id}:${idx}">+ Log</button>
                  </div>`
                  )
                  .join('')}
              </div>
            </div>
          </div>`
          )
          .join('')}
      </div>
    `;

    renderMacroDonutChart('chart-macros', totalP, totalC, totalF);

    container.querySelectorAll('[data-water-add]').forEach((b) =>
      b.addEventListener('click', () => {
        db.addWaterIntake(member.id, Number((b as HTMLElement).dataset.waterAdd));
        showToast('Hydration updated.');
        draw();
      })
    );

    container.querySelectorAll('[data-del-meal]').forEach((b) =>
      b.addEventListener('click', () => {
        db.deleteMealLog((b as HTMLElement).dataset.delMeal!);
        showToast('Meal removed.');
        draw();
      })
    );

    container.querySelectorAll('[data-quick-meal]').forEach((b) =>
      b.addEventListener('click', () => {
        const [dpId, idxStr] = (b as HTMLElement).dataset.quickMeal!.split(':');
        const dp = db.state.dietPlans.find((d) => d.id === dpId);
        const meal = dp?.meals[Number(idxStr)];
        if (!meal) return;
        db.addMealLog({
          memberId: member.id,
          date: today,
          mealType: meal.mealType,
          name: meal.name,
          calories: meal.calories,
          proteinG: meal.proteinG,
          carbsG: meal.carbsG,
          fatG: meal.fatG,
        });
        showToast(`Logged ${meal.name}.`);
        draw();
      })
    );

    container.querySelector('#log-meal-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Log Custom Meal',
        size: 'sm',
        bodyHtml: `
          <form id="meal-form" class="form-grid">
            <div class="field full"><label>Meal Type</label>
              <select name="mealType" class="select"><option>Breakfast</option><option>Lunch</option><option>Snack</option><option>Dinner</option></select>
            </div>
            <div class="field full"><label>Meal Name</label><input name="name" class="input" placeholder="Grilled salmon & rice" required /></div>
            <div class="field"><label>Calories</label><input name="calories" type="number" class="input tabular" value="480" required /></div>
            <div class="field"><label>Protein (g)</label><input name="proteinG" type="number" class="input tabular" value="38" required /></div>
            <div class="field"><label>Carbs (g)</label><input name="carbsG" type="number" class="input tabular" value="45" required /></div>
            <div class="field"><label>Fat (g)</label><input name="fatG" type="number" class="input tabular" value="14" required /></div>
            <div class="full modal-actions"><button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">Save Meal</button></div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#meal-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.addMealLog({
              memberId: member.id,
              date: today,
              mealType: String(fd.get('mealType')) as 'Lunch',
              name: String(fd.get('name')),
              calories: Number(fd.get('calories')),
              proteinG: Number(fd.get('proteinG')),
              carbsG: Number(fd.get('carbsG')),
              fatG: Number(fd.get('fatG')),
            });
            closeModal();
            showToast('Meal logged.');
            draw();
          });
        },
      });
    });

    container.querySelector('#calc-cal-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Calorie & Macro Calculator (TDEE)',
        subtitle: 'Mifflin-St Jeor formula. Save your personalized target directly to your profile.',
        size: 'md',
        bodyHtml: `
          <form id="tdee-form" class="form-grid">
            <div class="field"><label>Gender</label><select name="gender" class="select"><option value="male">Male</option><option value="female">Female</option></select></div>
            <div class="field"><label>Age</label><input name="age" type="number" class="input tabular" value="28" required /></div>
            <div class="field"><label>Height (cm)</label><input name="heightCm" type="number" class="input tabular" value="${member.heightCm}" required /></div>
            <div class="field"><label>Weight (kg)</label><input name="weightKg" type="number" step="0.5" class="input tabular" value="${member.currentWeightKg}" required /></div>
            <div class="field"><label>Activity Level</label>
              <select name="activity" class="select">
                <option value="1.2">Sedentary</option>
                <option value="1.375">Light (1–3 days/wk)</option>
                <option value="1.55" selected>Moderate (3–5 days/wk)</option>
                <option value="1.725">High (6–7 days/wk)</option>
              </select>
            </div>
            <div class="field"><label>Goal</label>
              <select name="goalAdj" class="select">
                <option value="-450">Fat Loss (−450 kcal)</option>
                <option value="0" selected>Maintenance</option>
                <option value="350">Muscle Gain (+350 kcal)</option>
              </select>
            </div>
            <div class="full" id="tdee-output" style="padding:14px;background:var(--surface-inset);border:1px solid var(--border);border-radius:var(--radius-sm);">
              Adjust inputs and click Calculate &amp; Save Target.
            </div>
            <div class="full modal-actions">
              <button type="button" class="btn btn-secondary" data-modal-close>Close</button>
              <button type="submit" class="btn btn-primary">Calculate &amp; Save Target</button>
            </div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#tdee-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            const r = calcTDEE({
              gender: String(fd.get('gender')) as 'male' | 'female',
              age: Number(fd.get('age')),
              heightCm: Number(fd.get('heightCm')),
              weightKg: Number(fd.get('weightKg')),
              activityFactor: Number(fd.get('activity')),
              goalAdjustment: Number(fd.get('goalAdj')),
            });
            db.updateMember(member.id, { dailyCalorieTarget: r.targetCalories });
            el.querySelector('#tdee-output')!.innerHTML = `
              <strong>Target saved: <span class="mono accent-text">${r.targetCalories} kcal/day</span></strong><br/>
              <span class="secondary mono" style="font-size:12.5px;">BMR ${r.bmr} · TDEE ${r.tdee} · Macros: ${r.proteinG}g Protein / ${r.carbsG}g Carbs / ${r.fatG}g Fat</span>
            `;
            showToast(`Daily calorie target updated to ${r.targetCalories} kcal.`);
            draw();
          });
        },
      });
    });
  };

  draw();
}

export function renderProgressView(container: HTMLElement): void {
  const member = db.getCurrentMember() || db.state.members[0];

  const draw = () => {
    const records = db.state.progressRecords
      .filter((p) => p.memberId === member.id)
      .sort((a, b) => a.date.localeCompare(b.date));
    const latest = records[records.length - 1];
    const first = records[0];
    const deltaWeight = latest && first ? Math.round((latest.weightKg - first.weightKg) * 10) / 10 : 0;
    const bmi = latest ? latest.bmi : calcBMI(member.currentWeightKg, member.heightCm);
    const bmiInfo = bmiCategory(bmi);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Fitness Progress Tracking</h1>
          <p class="page-subtitle">Weight, BMI, body measurements, before-and-after photos, and transformation charts.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" id="log-prog-btn">${icon('plus', 15)} Log Measurement</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Current Weight</span>
          <span class="kpi-value">${member.currentWeightKg} kg</span>
          <span class="kpi-meta">${deltaWeight <= 0 ? `${deltaWeight} kg` : `+${deltaWeight} kg`} since baseline</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Target Weight</span>
          <span class="kpi-value">${member.targetWeightKg} kg</span>
          <span class="kpi-meta">${Math.abs(member.currentWeightKg - member.targetWeightKg).toFixed(1)} kg from goal</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">BMI</span>
          <span class="kpi-value">${bmi}</span>
          <span class="kpi-meta ${bmiInfo.tone === 'good' ? 'good-text' : 'warn-text'}">${bmiInfo.label}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Body Fat %</span>
          <span class="kpi-value">${latest?.bodyFatPct ? `${latest.bodyFatPct}%` : '—'}</span>
          <span class="kpi-meta">Waist: ${latest?.waistCm ? `${latest.waistCm} cm` : '—'}</span>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><div><h2 class="card-title">Weight Trend</h2><p class="card-subtitle">Kilograms over time</p></div></div>
          <div class="chart-box"><canvas id="chart-prog-weight"></canvas></div>
        </div>
        <div class="card">
          <div class="card-header"><div><h2 class="card-title">BMI Trend</h2><p class="card-subtitle">Calculated from height &amp; weight</p></div></div>
          <div class="chart-box"><canvas id="chart-prog-bmi"></canvas></div>
        </div>
      </div>

      <div class="card card-flush">
        <div class="card-header"><div><h2 class="card-title">Measurement History &amp; Photos</h2><p class="card-subtitle">Detailed check-in ledger</p></div></div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Date</th><th class="right">Weight</th><th class="right">BMI</th><th class="right">Body Fat</th><th class="right">Chest / Waist / Arms</th><th>Notes</th><th class="right">Action</th></tr></thead>
          <tbody>
            ${[...records]
              .reverse()
              .map(
                (r) => `
              <tr>
                <td class="mono">${formatDate(r.date)}</td>
                <td class="right mono">${r.weightKg} kg</td>
                <td class="right mono">${r.bmi}</td>
                <td class="right mono">${r.bodyFatPct ? `${r.bodyFatPct}%` : '—'}</td>
                <td class="right mono muted">${r.chestCm || '—'} / ${r.waistCm || '—'} / ${r.armsCm || '—'} cm</td>
                <td class="secondary">${escapeHtml(r.notes || '—')}${r.photoBefore || r.photoAfter ? ' · Photos attached' : ''}</td>
                <td class="right"><button type="button" class="btn btn-ghost btn-sm danger-text" data-del-pr="${r.id}">${icon('trash', 13)}</button></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
      </div>
    `;

    renderLineProgressChart(
      'chart-prog-weight',
      records.map((r) => formatDate(r.date)),
      records.map((r) => r.weightKg),
      'Weight',
      'kg'
    );
    renderLineProgressChart(
      'chart-prog-bmi',
      records.map((r) => formatDate(r.date)),
      records.map((r) => r.bmi),
      'BMI',
      ''
    );

    container.querySelectorAll('[data-del-pr]').forEach((b) =>
      b.addEventListener('click', () => {
        db.deleteProgressRecord((b as HTMLElement).dataset.delPr!);
        showToast('Entry deleted.');
        draw();
      })
    );

    container.querySelector('#log-prog-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Log Body Measurement',
        size: 'md',
        bodyHtml: `
          <form id="prog-form" class="form-grid">
            <div class="field"><label>Date</label><input name="date" type="date" class="input" value="${todayISO()}" required /></div>
            <div class="field"><label>Weight (kg)</label><input name="weightKg" type="number" step="0.1" class="input tabular" value="${member.currentWeightKg}" required /></div>
            <div class="field"><label>Height (cm)</label><input name="heightCm" type="number" class="input tabular" value="${member.heightCm}" required /></div>
            <div class="field"><label>Body Fat (%)</label><input name="bodyFatPct" type="number" step="0.1" class="input tabular" placeholder="15.0" /></div>
            <div class="field"><label>Chest (cm)</label><input name="chestCm" type="number" step="0.5" class="input tabular" /></div>
            <div class="field"><label>Waist (cm)</label><input name="waistCm" type="number" step="0.5" class="input tabular" /></div>
            <div class="field"><label>Arms (cm)</label><input name="armsCm" type="number" step="0.5" class="input tabular" /></div>
            <div class="field"><label>Thighs (cm)</label><input name="thighsCm" type="number" step="0.5" class="input tabular" /></div>
            <div class="field"><label>Before Photo (optional)</label><input name="photoBefore" type="file" accept="image/*" class="input" style="padding:6px;" /></div>
            <div class="field"><label>After Photo (optional)</label><input name="photoAfter" type="file" accept="image/*" class="input" style="padding:6px;" /></div>
            <div class="field full"><label>Notes</label><textarea name="notes" class="textarea" placeholder="Weekly check-in observation..."></textarea></div>
            <div class="full modal-actions"><button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">Save Entry</button></div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#prog-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const form = e.currentTarget as HTMLFormElement;
            const fd = new FormData(form);
            const bf = fd.get('photoBefore') as File | null;
            const af = fd.get('photoAfter') as File | null;
            const photoBefore = bf && bf.size > 0 ? await readFileAsResizedDataUrl(bf, 360) : undefined;
            const photoAfter = af && af.size > 0 ? await readFileAsResizedDataUrl(af, 360) : undefined;
            db.addProgressRecord({
              memberId: member.id,
              date: String(fd.get('date')),
              weightKg: Number(fd.get('weightKg')),
              heightCm: Number(fd.get('heightCm')),
              bodyFatPct: fd.get('bodyFatPct') ? Number(fd.get('bodyFatPct')) : undefined,
              chestCm: fd.get('chestCm') ? Number(fd.get('chestCm')) : undefined,
              waistCm: fd.get('waistCm') ? Number(fd.get('waistCm')) : undefined,
              armsCm: fd.get('armsCm') ? Number(fd.get('armsCm')) : undefined,
              thighsCm: fd.get('thighsCm') ? Number(fd.get('thighsCm')) : undefined,
              notes: String(fd.get('notes') || ''),
              photoBefore,
              photoAfter,
            });
            closeModal();
            showToast('Progress measurement saved.');
            draw();
          });
        },
      });
    });
  };

  draw();
}

export function formatCurrencySafe(v: number): string {
  return formatCurrency(v, db.state.settings.currencySymbol);
}
