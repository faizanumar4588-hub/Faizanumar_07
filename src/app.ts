import { destroyAllCharts } from './services/charts.ts';
import { db } from './services/db.ts';
import { icon } from './services/icons.ts';
import { escapeHtml, initials, showToast, titleCase } from './services/utils.ts';
import type { NavSection, UserRole } from './types.ts';
import {
  renderAdminDashboard,
  renderAdminMembers,
  renderPaymentsView,
  renderPlansView,
  renderTrainersView,
} from './views/adminViews.ts';
import { renderAuthView } from './views/authView.ts';
import {
  renderDietView,
  renderMemberDashboard,
  renderProgressView,
  renderWorkoutsView,
} from './views/memberViews.ts';
import {
  renderAttendanceView,
  renderCommunityView,
  renderNotificationsView,
  renderProfileView,
} from './views/sharedViews.ts';
import { renderBookingsView, renderTrainerDashboard } from './views/trainerViews.ts';
import { renderXRStudioView, unmountXRStudio } from './views/xrStudioView.ts';

interface NavEntry {
  id: NavSection;
  label: string;
  iconName: string;
  group: string;
}

function getNavItems(role: UserRole): NavEntry[] {
  if (role === 'admin') {
    return [
      { id: 'dashboard', label: 'Overview', iconName: 'dashboard', group: 'Management' },
      { id: 'members', label: 'Members', iconName: 'users', group: 'Management' },
      { id: 'plans', label: 'Plans & Coupons', iconName: 'tag', group: 'Management' },
      { id: 'attendance', label: 'Attendance & QR', iconName: 'qr', group: 'Operations' },
      { id: 'payments', label: 'Billing & Expenses', iconName: 'wallet', group: 'Operations' },
      { id: 'trainers', label: 'Trainers', iconName: 'award', group: 'Operations' },
      { id: 'bookings', label: 'PT Bookings', iconName: 'calendar', group: 'Operations' },
      { id: 'workouts', label: 'Workouts', iconName: 'dumbbell', group: 'Fitness' },
      { id: 'diet', label: 'Diet Plans', iconName: 'utensils', group: 'Fitness' },
      { id: 'studio3d', label: '3D Studio (XR)', iconName: 'box', group: 'Club' },
      { id: 'community', label: 'Club Hub & Hours', iconName: 'mapPin', group: 'Club' },
      { id: 'notifications', label: 'Notifications', iconName: 'bell', group: 'Club' },
      { id: 'profile', label: 'Settings', iconName: 'settings', group: 'Club' },
    ];
  }
  if (role === 'trainer') {
    return [
      { id: 'dashboard', label: 'Coach Workspace', iconName: 'dashboard', group: 'Coaching' },
      { id: 'bookings', label: 'Sessions & Bookings', iconName: 'calendar', group: 'Coaching' },
      { id: 'workouts', label: 'Workouts & Library', iconName: 'dumbbell', group: 'Coaching' },
      { id: 'diet', label: 'Diet Templates', iconName: 'utensils', group: 'Coaching' },
      { id: 'attendance', label: 'Attendance Desk', iconName: 'qr', group: 'Club' },
      { id: 'trainers', label: 'Coaching Team', iconName: 'award', group: 'Club' },
      { id: 'studio3d', label: '3D Studio (XR)', iconName: 'box', group: 'Club' },
      { id: 'community', label: 'Club Hub & Hours', iconName: 'mapPin', group: 'Club' },
      { id: 'notifications', label: 'Notifications', iconName: 'bell', group: 'Account' },
      { id: 'profile', label: 'Profile', iconName: 'user', group: 'Account' },
    ];
  }
  return [
    { id: 'dashboard', label: 'Dashboard', iconName: 'dashboard', group: 'Training' },
    { id: 'workouts', label: 'Workouts', iconName: 'dumbbell', group: 'Training' },
    { id: 'diet', label: 'Diet & Nutrition', iconName: 'utensils', group: 'Training' },
    { id: 'progress', label: 'Progress', iconName: 'trendingUp', group: 'Training' },
    { id: 'attendance', label: 'Check-In QR', iconName: 'qr', group: 'Club' },
    { id: 'trainers', label: 'Trainers', iconName: 'award', group: 'Club' },
    { id: 'bookings', label: 'My Bookings', iconName: 'calendar', group: 'Club' },
    { id: 'plans', label: 'Membership', iconName: 'tag', group: 'Account' },
    { id: 'payments', label: 'Payments', iconName: 'creditCard', group: 'Account' },
    { id: 'studio3d', label: '3D Studio (XR)', iconName: 'box', group: 'Club' },
    { id: 'community', label: 'Club Hub & Support', iconName: 'mapPin', group: 'Club' },
    { id: 'notifications', label: 'Notifications', iconName: 'bell', group: 'Account' },
    { id: 'profile', label: 'Profile', iconName: 'user', group: 'Account' },
  ];
}

export class FitnessProApp {
  private root: HTMLElement;
  private section: NavSection = 'dashboard';
  private drawerOpen = false;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  async start(): Promise<void> {
    await db.init();
    db.setTheme(db.getTheme());
    this.render();
  }

  navigate = (section: NavSection): void => {
    if (this.section === 'studio3d' && section !== 'studio3d') {
      unmountXRStudio();
    }
    this.section = section;
    this.drawerOpen = false;
    destroyAllCharts();
    this.renderActiveView();
    this.syncNavHighlight();
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  private render(): void {
    const user = db.getCurrentUser();
    if (!user) {
      unmountXRStudio();
      destroyAllCharts();
      renderAuthView(this.root, () => {
        this.section = 'dashboard';
        this.render();
      });
      return;
    }

    const navItems = getNavItems(user.role);
    const groups = Array.from(new Set(navItems.map((n) => n.group)));
    const unread = db.getNotificationsForUser(user.id).filter((n) => !n.isRead).length;
    const isDark = db.getTheme() === 'dark';

    this.root.innerHTML = `
      <div class="app-shell">
        <div class="sidebar-backdrop ${this.drawerOpen ? 'is-open' : ''}" id="sidebar-backdrop"></div>
        <aside class="sidebar ${this.drawerOpen ? 'is-open' : ''}" id="app-sidebar" aria-label="Primary Navigation">
          <div class="sidebar-brand">
            <a href="#dashboard" class="brand" data-nav-link="dashboard">
              <span class="brand-mark">${icon('dumbbell', 16)}</span>
              <span class="brand-wordmark">FITNESS <span>PRO</span></span>
            </a>
          </div>
          <nav class="sidebar-nav">
            ${groups
              .map(
                (group) => `
              <div class="nav-group-label">${escapeHtml(group)}</div>
              ${navItems
                .filter((i) => i.group === group)
                .map(
                  (item) => `
                <button type="button" class="nav-item ${this.section === item.id ? 'is-active' : ''}" data-nav-link="${item.id}">
                  ${icon(item.iconName, 17)}
                  <span>${escapeHtml(item.label)}</span>
                  ${item.id === 'notifications' && unread > 0 ? `<span class="nav-item-count">${unread}</span>` : ''}
                </button>`
                )
                .join('')}
            `
              )
              .join('')}
          </nav>
          <div class="sidebar-footer">
            <button type="button" class="user-chip" data-nav-link="profile">
              <span class="avatar">${user.avatarUrl ? `<img src="${escapeHtml(user.avatarUrl)}" alt="${escapeHtml(user.name)}" />` : initials(user.name)}</span>
              <div class="user-chip-meta">
                <div class="user-chip-name">${escapeHtml(user.name)}</div>
                <div class="user-chip-role">${titleCase(user.role)}</div>
              </div>
            </button>
            <button type="button" class="btn btn-ghost btn-sm" id="logout-btn" style="justify-content:flex-start;padding-left:12px;">
              ${icon('logOut', 15)} Sign Out
            </button>
          </div>
        </aside>

        <div class="main-area">
          <header class="topbar">
            <div class="topbar-left">
              <button type="button" class="icon-btn topbar-menu-btn" id="menu-toggle-btn" aria-label="Open menu">
                ${icon('menu', 19)}
              </button>
              <span class="topbar-crumb">${escapeHtml(db.state.settings.gymName)} · ${titleCase(user.role)}</span>
              <span class="topbar-crumb">/</span>
              <h2 class="topbar-title" id="topbar-section-title">${escapeHtml(navItems.find((i) => i.id === this.section)?.label || 'Dashboard')}</h2>
            </div>
            <div class="topbar-right">
              <button type="button" class="icon-btn" id="theme-toggle-btn" aria-label="Switch theme" title="Toggle light or dark mode">
                ${icon(isDark ? 'sun' : 'moon', 18)}
              </button>
              <button type="button" class="icon-btn" data-nav-link="notifications" aria-label="Notifications" title="Notifications">
                ${icon('bell', 18)}
                ${unread > 0 ? `<span class="notif-count" id="topbar-unread-count">${unread}</span>` : ''}
              </button>
              <button type="button" class="btn btn-primary btn-sm" data-nav-link="${user.role === 'member' ? 'attendance' : 'bookings'}">
                ${user.role === 'member' ? `${icon('qr', 14)} Check-In QR` : `${icon('calendar', 14)} Schedule`}
              </button>
            </div>
          </header>
          <main class="content" id="view-container"></main>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-nav-link]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this.navigate((el as HTMLElement).dataset.navLink as NavSection);
      })
    );

    this.root.querySelector('#menu-toggle-btn')?.addEventListener('click', () => {
      this.drawerOpen = !this.drawerOpen;
      this.root.querySelector('#app-sidebar')?.classList.toggle('is-open', this.drawerOpen);
      this.root.querySelector('#sidebar-backdrop')?.classList.toggle('is-open', this.drawerOpen);
    });

    this.root.querySelector('#sidebar-backdrop')?.addEventListener('click', () => {
      this.drawerOpen = false;
      this.root.querySelector('#app-sidebar')?.classList.remove('is-open');
      this.root.querySelector('#sidebar-backdrop')?.classList.remove('is-open');
    });

    this.root.querySelector('#theme-toggle-btn')?.addEventListener('click', () => {
      const next = db.getTheme() === 'dark' ? 'light' : 'dark';
      db.setTheme(next);
      this.render();
    });

    this.root.querySelector('#logout-btn')?.addEventListener('click', () => {
      db.logout();
      showToast('Signed out safely.');
      this.render();
    });

    this.renderActiveView();
  }

  private syncNavHighlight(): void {
    const user = db.getCurrentUser();
    if (!user) return;
    const navItems = getNavItems(user.role);
    const active = navItems.find((i) => i.id === this.section);
    const titleEl = this.root.querySelector('#topbar-section-title');
    if (titleEl && active) titleEl.textContent = active.label;

    this.root.querySelectorAll('.nav-item').forEach((el) => {
      const id = (el as HTMLElement).dataset.navLink;
      el.classList.toggle('is-active', id === this.section);
    });
    this.root.querySelector('#app-sidebar')?.classList.remove('is-open');
    this.root.querySelector('#sidebar-backdrop')?.classList.remove('is-open');

    const unread = db.getNotificationsForUser(user.id).filter((n) => !n.isRead).length;
    const badge = this.root.querySelector('#topbar-unread-count');
    if (badge) {
      if (unread > 0) badge.textContent = String(unread);
      else badge.remove();
    }
  }

  private renderActiveView(): void {
    const container = this.root.querySelector('#view-container') as HTMLElement | null;
    const user = db.getCurrentUser();
    if (!container || !user) return;

    switch (this.section) {
      case 'dashboard':
        if (user.role === 'admin') renderAdminDashboard(container, this.navigate);
        else if (user.role === 'trainer') renderTrainerDashboard(container, this.navigate);
        else renderMemberDashboard(container, this.navigate);
        break;
      case 'members':
        if (user.role === 'admin') renderAdminMembers(container);
        else renderMemberDashboard(container, this.navigate);
        break;
      case 'plans':
        renderPlansView(container);
        break;
      case 'workouts':
        renderWorkoutsView(container);
        break;
      case 'diet':
        renderDietView(container);
        break;
      case 'attendance':
        renderAttendanceView(container);
        break;
      case 'payments':
        renderPaymentsView(container);
        break;
      case 'trainers':
        renderTrainersView(container);
        break;
      case 'progress':
        renderProgressView(container);
        break;
      case 'bookings':
        renderBookingsView(container);
        break;
      case 'notifications':
        renderNotificationsView(container, this.navigate);
        break;
      case 'community':
        renderCommunityView(container);
        break;
      case 'studio3d':
        renderXRStudioView(container);
        break;
      case 'profile':
        renderProfileView(container);
        break;
      default:
        renderMemberDashboard(container, this.navigate);
    }
  }
}
