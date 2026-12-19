import QRCode from 'qrcode';
import { ASSETS } from '../assets.ts';
import { renderAttendanceBarChart } from '../services/charts.ts';
import { db } from '../services/db.ts';
import { icon } from '../services/icons.ts';
import {
  addDaysISO,
  closeModal,
  confirmDialog,
  downloadFile,
  escapeHtml,
  formatDate,
  formatRelative,
  formatTime,
  initials,
  openModal,
  readFileAsResizedDataUrl,
  showToast,
  titleCase,
  todayISO,
} from '../services/utils.ts';
import type { NavSection, NotificationType } from '../types.ts';

export function renderAttendanceView(container: HTMLElement): void {
  const user = db.getCurrentUser()!;
  const isStaff = user.role === 'admin' || user.role === 'trainer';
  const member = db.getCurrentMember();
  const today = todayISO();

  const draw = () => {
    const records = isStaff
      ? db.state.attendance
      : db.state.attendance.filter((a) => a.memberId === member?.id);
    const todayRecs = records.filter((a) => a.date === today);

    // Calendar for current month
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const attendedDates = new Set(
      records.filter((r) => r.date.startsWith(monthPrefix)).map((r) => r.date)
    );

    const chartLabels: string[] = [];
    const chartCounts: number[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = addDaysISO(today, -i);
      chartLabels.push(d.slice(5));
      chartCounts.push(db.state.attendance.filter((a) => a.date === d).length);
    }

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">${isStaff ? 'Attendance &amp; QR Check-In Desk' : 'My Check-In QR &amp; Attendance'}</h1>
          <p class="page-subtitle">Real QR code check-in/out, monthly calendar, attendance history, and trend analytics.</p>
        </div>
      </div>

      <div class="grid-main-side">
        <div class="card">
          ${
            isStaff
              ? `
            <div class="card-header">
              <div>
                <h2 class="card-title">QR / Code Check-In Terminal</h2>
                <p class="card-subtitle">Enter or scan a member code (e.g. FP-MBR-1001) to toggle Check-In / Check-Out</p>
              </div>
            </div>
            <form id="qr-desk-form" style="display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap;">
              <input id="qr-code-input" class="input mono" style="flex:1;min-width:200px;" placeholder="FP-MBR-1001" required />
              <button type="submit" class="btn btn-primary">${icon('qr', 15)} Process Check-In / Out</button>
            </form>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;">
              ${db.state.members
                .slice(0, 4)
                .map(
                  (m) =>
                    `<button type="button" class="btn btn-secondary btn-sm mono" data-quick-code="${m.memberCode}">${escapeHtml(db.getUser(m.userId)?.name?.split(' ')[0] || 'M')} · ${m.memberCode}</button>`
                )
                .join('')}
            </div>
            <div class="chart-box chart-box-sm"><canvas id="chart-att-bar"></canvas></div>
          `
              : `
            <div style="display:flex;align-items:center;gap:28px;flex-wrap:wrap;">
              <div class="qr-frame"><canvas id="member-qr-canvas"></canvas></div>
              <div style="flex:1;min-width:220px;">
                <div class="muted" style="font-size:12px;font-weight:600;">Personal Access Pass</div>
                <h2 style="margin:4px 0 6px;font-size:24px;" class="mono">${escapeHtml(member?.memberCode || 'FP-MBR-1001')}</h2>
                <p class="secondary" style="margin:0 0 16px;font-size:13.5px;">Present this QR code at the club entrance scanner for contactless check-in and check-out.</p>
                <button type="button" class="btn btn-primary" id="member-self-checkin">
                  ${todayRecs.some((r) => !r.checkOutTime) ? `${icon('logOut', 15)} Check Out Now` : `${icon('logIn', 15)} Check In Now`}
                </button>
              </div>
            </div>
          `
          }
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">${now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
              <p class="card-subtitle">${attendedDates.size} active day(s) recorded</p>
            </div>
          </div>
          <div class="calendar-grid">
            ${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<div class="cal-head">${d}</div>`).join('')}
            ${Array.from({ length: firstDay }).map(() => `<div class="cal-cell is-empty"></div>`).join('')}
            ${Array.from({ length: daysInMonth })
              .map((_, i) => {
                const day = i + 1;
                const dStr = `${monthPrefix}-${String(day).padStart(2, '0')}`;
                const attended = attendedDates.has(dStr);
                const isToday = dStr === today;
                return `<div class="cal-cell ${attended ? 'is-attended' : ''} ${isToday ? 'is-today' : ''}">${day}</div>`;
              })
              .join('')}
          </div>
        </div>
      </div>

      <div class="card card-flush">
        <div class="card-header">
          <div>
            <h2 class="card-title">Attendance History</h2>
            <p class="card-subtitle">${todayRecs.length} entry/entries today · ${records.length} total records</p>
          </div>
        </div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Member</th><th>Date</th><th>Check-In</th><th>Check-Out</th><th>Method</th><th class="right">Duration / Action</th></tr></thead>
          <tbody>
            ${records
              .slice(0, 20)
              .map((a) => {
                const mu = db.getMemberUser(a.memberId);
                return `
                  <tr>
                    <td>
                      <div class="person-name">${escapeHtml(mu?.user.name || 'Member')}</div>
                      <div class="person-sub mono">${escapeHtml(mu?.member.memberCode || '')}</div>
                    </td>
                    <td class="mono">${formatDate(a.date)}</td>
                    <td class="mono">${formatTime(a.checkInTime)}</td>
                    <td class="mono">${a.checkOutTime ? formatTime(a.checkOutTime) : '<span class="good-text">Active</span>'}</td>
                    <td>${a.method.toUpperCase()}</td>
                    <td class="right">
                      ${
                        a.checkOutTime
                          ? `<span class="mono muted">${a.durationMinutes || 60} min</span>`
                          : `<button type="button" class="btn btn-secondary btn-sm" data-checkout-id="${a.id}">Check Out</button>`
                      }
                    </td>
                  </tr>`;
              })
              .join('')}
          </tbody>
        </table></div>
      </div>
    `;

    if (isStaff) {
      renderAttendanceBarChart('chart-att-bar', chartLabels, chartCounts);
      container.querySelector('#qr-desk-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const code = (container.querySelector('#qr-code-input') as HTMLInputElement).value;
        const r = db.checkInByCode(code, user.name);
        showToast(r.message, r.ok ? 'success' : 'error');
        draw();
      });
      container.querySelectorAll('[data-quick-code]').forEach((b) =>
        b.addEventListener('click', () => {
          const code = (b as HTMLElement).dataset.quickCode!;
          const r = db.checkInByCode(code, user.name);
          showToast(r.message, r.ok ? 'success' : 'error');
          draw();
        })
      );
    } else if (member) {
      const canvas = container.querySelector('#member-qr-canvas') as HTMLCanvasElement | null;
      if (canvas) QRCode.toCanvas(canvas, member.memberCode, { width: 176, margin: 1 });
      container.querySelector('#member-self-checkin')?.addEventListener('click', () => {
        const r = db.checkInByCode(member.memberCode, 'Self QR');
        showToast(r.message, r.ok ? 'success' : 'error');
        draw();
      });
    }

    container.querySelectorAll('[data-checkout-id]').forEach((b) =>
      b.addEventListener('click', () => {
        db.checkOutRecord((b as HTMLElement).dataset.checkoutId!);
        showToast('Member checked out.');
        draw();
      })
    );
  };

  draw();
}

export function renderNotificationsView(container: HTMLElement, navigate: (s: NavSection) => void): void {
  const user = db.getCurrentUser()!;
  const isAdmin = user.role === 'admin';

  const draw = () => {
    const items = db.getNotificationsForUser(user.id);
    const unreadCount = items.filter((n) => !n.isRead).length;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Notifications</h1>
          <p class="page-subtitle">${unreadCount} unread alert(s) covering renewals, payments, workouts, sessions, and offers.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary" id="ntf-mark-all">Mark All Read</button>
          ${isAdmin ? `<button type="button" class="btn btn-primary" id="ntf-send-btn">${icon('send', 15)} Broadcast Alert</button>` : ''}
        </div>
      </div>

      <div class="card card-flush">
        ${
          items.length
            ? `<div style="padding:8px 20px;">
                <div class="list-rows">
                  ${items
                    .map(
                      (n) => `
                    <div class="list-row" style="align-items:flex-start;">
                      <div style="flex:1;">
                        <div class="meta-line" style="margin-bottom:4px;">
                          <span class="${n.isRead ? 'muted' : 'accent-text'}" style="font-weight:600;">${n.isRead ? 'Read' : 'New'}</span>
                          <span>·</span><span>${titleCase(n.type)}</span>
                          <span>·</span><span>${formatRelative(n.createdAt)}</span>
                        </div>
                        <div style="font-weight:700;font-size:14px;">${escapeHtml(n.title)}</div>
                        <div class="secondary" style="font-size:13px;margin-top:2px;">${escapeHtml(n.message)}</div>
                      </div>
                      <div style="display:flex;gap:6px;">
                        ${n.actionSection ? `<button type="button" class="btn btn-secondary btn-sm" data-ntf-go="${n.id}:${n.actionSection}">Open</button>` : ''}
                        ${!n.isRead ? `<button type="button" class="btn btn-ghost btn-sm" data-ntf-read="${n.id}">Mark read</button>` : ''}
                      </div>
                    </div>`
                    )
                    .join('')}
                </div>
              </div>`
            : `<div class="empty-state"><h3>No notifications</h3><p>You will see renewal reminders, payment notices, and session updates here.</p></div>`
        }
      </div>
    `;

    container.querySelector('#ntf-mark-all')?.addEventListener('click', () => {
      db.markAllNotificationsRead(user.id);
      showToast('All notifications marked read.');
      draw();
    });

    container.querySelectorAll('[data-ntf-read]').forEach((b) =>
      b.addEventListener('click', () => {
        db.markNotificationRead((b as HTMLElement).dataset.ntfRead!);
        draw();
      })
    );

    container.querySelectorAll('[data-ntf-go]').forEach((b) =>
      b.addEventListener('click', () => {
        const [id, sec] = (b as HTMLElement).dataset.ntfGo!.split(':');
        db.markNotificationRead(id);
        navigate(sec as NavSection);
      })
    );

    container.querySelector('#ntf-send-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Broadcast Notification',
        size: 'sm',
        bodyHtml: `
          <form id="ntf-bcast-form" style="display:flex;flex-direction:column;gap:14px;">
            <div class="field"><label>Audience</label><select name="userId" class="select"><option value="all">All Users</option>${db.state.users.map((u) => `<option value="${u.id}">${escapeHtml(u.name)} (${u.role})</option>`).join('')}</select></div>
            <div class="field"><label>Category</label><select name="type" class="select"><option value="announcement">Gym Announcement</option><option value="offer">Special Offer</option><option value="membership_expiry">Membership Expiry</option><option value="payment_due">Payment Due</option><option value="workout_reminder">Workout Reminder</option></select></div>
            <div class="field"><label>Title</label><input name="title" class="input" required /></div>
            <div class="field"><label>Message</label><textarea name="message" class="textarea" required></textarea></div>
            <div class="modal-actions"><button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">Send Notification</button></div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#ntf-bcast-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.pushNotification(
              String(fd.get('userId')),
              String(fd.get('type')) as NotificationType,
              String(fd.get('title')),
              String(fd.get('message'))
            );
            closeModal();
            showToast('Notification dispatched.');
            draw();
          });
        },
      });
    });
  };

  draw();
}

export function renderCommunityView(container: HTMLElement): void {
  const user = db.getCurrentUser()!;
  const member = db.getCurrentMember();
  const s = db.state.settings;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.address}, ${s.city}`)}`;

  const draw = () => {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Club Hub, Hours &amp; Support</h1>
          <p class="page-subtitle">Announcements, member reviews, referrals, location details, contact support, and club policies.</p>
        </div>
        ${user.role === 'admin' ? `<div class="page-actions"><button type="button" class="btn btn-primary" id="new-ann-btn">${icon('plus', 15)} Post Announcement</button></div>` : ''}
      </div>

      <div class="welcome-banner" style="min-height:150px;">
        <img src="${ASSETS.heroGymInterior}" alt="FITNESS PRO Studio" referrerpolicy="no-referrer" />
        <div class="welcome-banner-scrim"></div>
        <div class="welcome-banner-content">
          <h2 style="margin:0 0 4px;font-size:24px;font-weight:700;">${escapeHtml(s.gymName)} — ${escapeHtml(s.city)}</h2>
          <p style="margin:0;color:rgba(243,245,247,0.8);font-size:13.5px;">${escapeHtml(s.openingHours)} · ${escapeHtml(s.weekendHours)}</p>
        </div>
        <div class="welcome-banner-actions">
          <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">${icon('mapPin', 14)} Open in Google Maps</a>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><div><h2 class="card-title">Club Announcements &amp; News</h2></div></div>
          <div class="list-rows">
            ${db.state.announcements
              .map(
                (a) => `
              <div class="list-row" style="align-items:flex-start;">
                <div>
                  <div class="meta-line"><span>${titleCase(a.category)}</span><span>·</span><span>${formatDate(a.date)}</span><span>·</span><span>${escapeHtml(a.author)}</span></div>
                  <div style="font-weight:700;margin:4px 0 2px;">${escapeHtml(a.title)}</div>
                  <p class="secondary" style="margin:0;font-size:13px;">${escapeHtml(a.body)}</p>
                </div>
                ${user.role === 'admin' ? `<button type="button" class="btn btn-ghost btn-sm danger-text" data-del-ann="${a.id}">${icon('trash', 13)}</button>` : ''}
              </div>`
              )
              .join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div><h2 class="card-title">Location, Hours &amp; Emergency</h2></div></div>
          <div class="map-visual" style="margin-bottom:16px;">
            <div class="map-pin">
              <span class="accent-text">${icon('mapPin', 22)}</span>
              <strong>${escapeHtml(s.gymName)}</strong>
              <span class="secondary" style="font-size:12px;">${escapeHtml(s.address)}, ${escapeHtml(s.city)}</span>
              <span class="mono muted" style="font-size:11px;">${s.coordinates.lat.toFixed(4)}, ${s.coordinates.lng.toFixed(4)}</span>
            </div>
          </div>
          <div class="list-rows">
            <div class="list-row"><span class="muted">Phone</span><span class="mono">${escapeHtml(s.phone)}</span></div>
            <div class="list-row"><span class="muted">Email</span><span>${escapeHtml(s.email)}</span></div>
            <div class="list-row"><span class="muted">Emergency Contact</span><span class="warn-text mono">${escapeHtml(s.emergencyPhone)}</span></div>
          </div>
          <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="open-privacy-btn">Privacy Policy</button>
            <button type="button" class="btn btn-secondary btn-sm" id="open-terms-btn">Terms of Service</button>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div><h2 class="card-title">Member Feedback &amp; Reviews</h2></div>
            <button type="button" class="btn btn-secondary btn-sm" id="add-review-btn">Write Review</button>
          </div>
          <div class="list-rows">
            ${db.state.reviews
              .map(
                (r) => `
              <div class="list-row" style="align-items:flex-start;">
                <div>
                  <div class="meta-line"><strong style="color:var(--text);">${escapeHtml(r.authorName)}</strong><span>·</span><span class="accent-text">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span><span>·</span><span>${formatDate(r.createdAt)}</span></div>
                  <p class="secondary" style="margin:4px 0 0;font-size:13px;">${escapeHtml(r.comment)}</p>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div><h2 class="card-title">Referrals &amp; Support</h2></div></div>
          ${
            member
              ? `<div style="padding:14px;background:var(--surface-inset);border:1px solid var(--accent-border);border-radius:var(--radius-sm);margin-bottom:18px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                  <div>
                    <div class="muted" style="font-size:11.5px;font-weight:600;">Your Referral Code (${member.rewardPoints} pts earned)</div>
                    <div class="mono accent-text" style="font-size:18px;font-weight:700;">${escapeHtml(member.referralCode)}</div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" id="copy-ref-btn">${icon('copy', 13)} Copy Code</button>
                </div>`
              : ''
          }
          <form id="support-form" style="display:flex;flex-direction:column;gap:10px;">
            <div class="field"><label>Contact Support</label><input name="subject" class="input" placeholder="Billing question, locker request..." required /></div>
            <div class="field"><textarea name="message" class="textarea" placeholder="Describe how our team can help..." required></textarea></div>
            <button type="submit" class="btn btn-secondary">Submit Inquiry</button>
          </form>
        </div>
      </div>
    `;

    container.querySelector('#copy-ref-btn')?.addEventListener('click', async () => {
      if (!member) return;
      try {
        await navigator.clipboard.writeText(member.referralCode);
        showToast(`Copied referral code ${member.referralCode}.`);
      } catch {
        showToast(`Code: ${member.referralCode}`);
      }
    });

    container.querySelector('#support-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.currentTarget as HTMLFormElement;
      const fd = new FormData(form);
      db.addSupportTicket({ userId: user.id, userName: user.name, subject: String(fd.get('subject')), message: String(fd.get('message')) });
      form.reset();
      showToast('Support inquiry submitted. Our desk will follow up shortly.');
    });

    container.querySelector('#add-review-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Share Club Feedback',
        size: 'sm',
        bodyHtml: `
          <form id="rev-form" style="display:flex;flex-direction:column;gap:14px;">
            <div class="field"><label>Rating</label><select name="rating" class="select"><option value="5">5 Stars — Excellent</option><option value="4">4 Stars — Great</option><option value="3">3 Stars — Good</option><option value="2">2 Stars — Needs Work</option><option value="1">1 Star</option></select></div>
            <div class="field"><label>Your Review</label><textarea name="comment" class="textarea" placeholder="Share your experience with trainers, equipment, or programs..." required></textarea></div>
            <div class="modal-actions"><button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">Post Review</button></div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#rev-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.addReview({ memberId: member?.id || user.id, authorName: user.name, rating: Number(fd.get('rating')), comment: String(fd.get('comment')) });
            closeModal();
            showToast('Thank you for your review!');
            draw();
          });
        },
      });
    });

    container.querySelector('#new-ann-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Post Gym Announcement',
        size: 'sm',
        bodyHtml: `
          <form id="ann-form" style="display:flex;flex-direction:column;gap:14px;">
            <div class="field"><label>Title</label><input name="title" class="input" required /></div>
            <div class="field"><label>Category</label><select name="category" class="select"><option value="news">Club News</option><option value="offer">Special Offer</option><option value="event">Event</option><option value="maintenance">Maintenance</option></select></div>
            <div class="field"><label>Message</label><textarea name="body" class="textarea" required></textarea></div>
            <div class="modal-actions"><button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">Publish</button></div>
          </form>
        `,
        onMount: (el) => {
          el.querySelector('#ann-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget as HTMLFormElement);
            db.addAnnouncement({ title: String(fd.get('title')), category: String(fd.get('category')) as 'news', body: String(fd.get('body')), author: user.name });
            closeModal();
            showToast('Announcement published to all members.');
            draw();
          });
        },
      });
    });

    container.querySelectorAll('[data-del-ann]').forEach((b) =>
      b.addEventListener('click', () => {
        db.deleteAnnouncement((b as HTMLElement).dataset.delAnn!);
        draw();
      })
    );

    container.querySelector('#open-privacy-btn')?.addEventListener('click', () =>
      openModal({
        title: 'Privacy Policy',
        size: 'md',
        bodyHtml: `<p class="secondary">FITNESS PRO stores member profile, attendance, workout, nutrition, and billing data strictly to operate club memberships and personalized fitness coaching. We never sell member contact information or biometric records to third-party advertisers. Members may request export or deletion of their data anytime from Account Settings.</p>`,
      })
    );
    container.querySelector('#open-terms-btn')?.addEventListener('click', () =>
      openModal({
        title: 'Terms of Service',
        size: 'md',
        bodyHtml: `<p class="secondary">Club access requires an active membership and valid QR check-in pass. Personal training bookings should be cancelled at least 12 hours in advance. Members acknowledge safe equipment usage rules, club hours, and emergency desk procedures while training inside the facility.</p>`,
      })
    );
  };

  draw();
}

export function renderProfileView(container: HTMLElement): void {
  const user = db.getCurrentUser()!;
  const s = db.state.settings;

  const draw = () => {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Profile &amp; Settings</h1>
          <p class="page-subtitle">Manage personal details, profile photo, password, theme, and club preferences.</p>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div style="display:flex;align-items:center;gap:16px;margin-bottom:20px;">
            <span class="avatar avatar-lg">
              ${user.avatarUrl ? `<img src="${escapeHtml(user.avatarUrl)}" alt="${escapeHtml(user.name)}" />` : initials(user.name)}
            </span>
            <div>
              <h2 style="margin:0;font-size:18px;">${escapeHtml(user.name)}</h2>
              <div class="muted" style="font-size:12.5px;">${titleCase(user.role)} · ${escapeHtml(user.email)}</div>
              <label class="btn btn-secondary btn-sm" style="margin-top:8px;cursor:pointer;">
                ${icon('upload', 13)} Upload Photo
                <input type="file" accept="image/*" id="avatar-upload-input" class="sr-only" />
              </label>
            </div>
          </div>

          <form id="profile-form" class="form-grid">
            <div class="field full"><label>Full Name</label><input name="name" class="input" value="${escapeHtml(user.name)}" required /></div>
            <div class="field"><label>Email</label><input name="email" type="email" class="input" value="${escapeHtml(user.email)}" required /></div>
            <div class="field"><label>Phone</label><input name="phone" class="input" value="${escapeHtml(user.phone)}" required /></div>
            <div class="field full"><label>Emergency Contact</label><input name="emergencyContact" class="input" value="${escapeHtml(user.emergencyContact || '')}" placeholder="Name · Phone" /></div>
            <div class="field full"><label>Address</label><input name="address" class="input" value="${escapeHtml(user.address || '')}" /></div>
            <div class="full"><button type="submit" class="btn btn-primary">Save Profile</button></div>
          </form>
        </div>

        <div style="display:flex;flex-direction:column;gap:18px;">
          <div class="card">
            <h2 class="card-title" style="margin-bottom:14px;">Change Password</h2>
            <form id="pw-form" style="display:flex;flex-direction:column;gap:12px;">
              <div class="field"><label>Current Password</label><input name="current" type="password" class="input" required /></div>
              <div class="field"><label>New Password</label><input name="next" type="password" class="input" minlength="6" required /></div>
              <button type="submit" class="btn btn-secondary">Update Password</button>
            </form>
          </div>

          <div class="card">
            <h2 class="card-title" style="margin-bottom:12px;">Appearance &amp; Data</h2>
            <div class="list-rows">
              <div class="list-row">
                <div><div style="font-weight:600;">Interface Theme</div><div class="muted" style="font-size:12px;">Current: ${titleCase(db.getTheme())} mode</div></div>
                <button type="button" class="btn btn-secondary btn-sm" id="prof-theme-toggle">Switch to ${db.getTheme() === 'dark' ? 'Light' : 'Dark'}</button>
              </div>
              <div class="list-row">
                <div><div style="font-weight:600;">Export Data Backup</div><div class="muted" style="font-size:12px;">Download full JSON snapshot</div></div>
                <button type="button" class="btn btn-secondary btn-sm" id="prof-export-json">${icon('download', 13)} Export JSON</button>
              </div>
              ${
                user.role === 'admin'
                  ? `<div class="list-row">
                      <div><div style="font-weight:600;">Reset Sample Data</div><div class="muted" style="font-size:12px;">Restore initial demo records</div></div>
                      <button type="button" class="btn btn-danger btn-sm" id="prof-reset-db">Reset DB</button>
                    </div>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>

      ${
        user.role === 'admin'
          ? `<div class="card" style="margin-top:18px;">
              <h2 class="card-title" style="margin-bottom:14px;">Club Settings</h2>
              <form id="gym-settings-form" class="form-grid">
                <div class="field"><label>Club Name</label><input name="gymName" class="input" value="${escapeHtml(s.gymName)}" required /></div>
                <div class="field"><label>City</label><input name="city" class="input" value="${escapeHtml(s.city)}" required /></div>
                <div class="field full"><label>Address</label><input name="address" class="input" value="${escapeHtml(s.address)}" required /></div>
                <div class="field"><label>Phone</label><input name="phone" class="input" value="${escapeHtml(s.phone)}" required /></div>
                <div class="field"><label>Emergency Desk</label><input name="emergencyPhone" class="input" value="${escapeHtml(s.emergencyPhone)}" required /></div>
                <div class="field"><label>Weekday Hours</label><input name="openingHours" class="input" value="${escapeHtml(s.openingHours)}" required /></div>
                <div class="field"><label>Weekend Hours</label><input name="weekendHours" class="input" value="${escapeHtml(s.weekendHours)}" required /></div>
                <div class="full"><button type="submit" class="btn btn-primary">Save Club Settings</button></div>
              </form>
            </div>`
          : ''
      }
    `;

    container.querySelector('#avatar-upload-input')?.addEventListener('change', async (e) => {
      const input = e.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readFileAsResizedDataUrl(file, 260);
        await db.updateUserProfile(user.id, { avatarUrl: dataUrl });
        showToast('Profile photo updated.');
        draw();
      } catch {
        showToast('Could not process image file.', 'error');
      }
    });

    container.querySelector('#profile-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget as HTMLFormElement);
      await db.updateUserProfile(user.id, {
        name: String(fd.get('name')),
        email: String(fd.get('email')),
        phone: String(fd.get('phone')),
        emergencyContact: String(fd.get('emergencyContact')),
        address: String(fd.get('address')),
      });
      showToast('Profile details saved.');
      draw();
    });

    container.querySelector('#pw-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget as HTMLFormElement;
      const fd = new FormData(form);
      const res = await db.changePassword(user.id, String(fd.get('current')), String(fd.get('next')));
      if (!res.ok) {
        showToast(res.error || 'Could not update password.', 'error');
        return;
      }
      form.reset();
      showToast('Password updated securely.');
    });

    container.querySelector('#prof-theme-toggle')?.addEventListener('click', () => {
      db.setTheme(db.getTheme() === 'dark' ? 'light' : 'dark');
      draw();
    });

    container.querySelector('#prof-export-json')?.addEventListener('click', () => {
      downloadFile(`fitness-pro-backup-${todayISO()}.json`, db.exportJSON(), 'application/json');
      showToast('JSON backup downloaded.');
    });

    container.querySelector('#prof-reset-db')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Reset Database',
        message: 'This restores the initial sample gym data and signs you out. Continue?',
        confirmLabel: 'Reset Database',
        danger: true,
      });
      if (ok) {
        await db.resetDatabase();
        window.location.reload();
      }
    });

    container.querySelector('#gym-settings-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget as HTMLFormElement);
      db.updateSettings({
        gymName: String(fd.get('gymName')),
        city: String(fd.get('city')),
        address: String(fd.get('address')),
        phone: String(fd.get('phone')),
        emergencyPhone: String(fd.get('emergencyPhone')),
        openingHours: String(fd.get('openingHours')),
        weekendHours: String(fd.get('weekendHours')),
      });
      showToast('Club settings saved.');
      draw();
    });
  };

  draw();
}
