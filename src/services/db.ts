import { createSeedDatabase } from '../data/seed.ts';
import type {
  Announcement,
  AppDatabase,
  AttendanceRecord,
  AuthSession,
  Booking,
  Coupon,
  DietPlan,
  Exercise,
  Expense,
  GymSettings,
  MealLog,
  Member,
  MembershipPlan,
  MembershipStatus,
  NotificationItem,
  NotificationType,
  Payment,
  PaymentMethod,
  ProgressRecord,
  Review,
  Subscription,
  SupportTicket,
  ThemeMode,
  Trainer,
  User,
  UserRole,
  WorkoutCompletion,
  WorkoutProgram,
} from '../types.ts';
import { addDaysISO, calcBMI, daysBetween, hashPassword, todayISO, uid } from './utils.ts';

const DB_KEY = 'fitness_pro_db_v1';
const SESSION_KEY = 'fitness_pro_session_v1';
const THEME_KEY = 'fitness_pro_theme_v1';

type ChangeListener = () => void;

class FitnessProDB {
  private data!: AppDatabase;
  private initialized = false;
  private listeners = new Set<ChangeListener>();

  async init(): Promise<void> {
    if (this.initialized) return;
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppDatabase;
        if (parsed && parsed.version === 1 && Array.isArray(parsed.users) && parsed.users.length > 0) {
          this.data = parsed;
          this.refreshSubscriptionStatuses();
          this.initialized = true;
          return;
        }
      }
    } catch {
      // Corrupted storage — re-seed cleanly
    }
    this.data = await createSeedDatabase();
    this.save();
    this.initialized = true;
  }

  subscribe(fn: ChangeListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }

  private save(): void {
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(this.data));
    } catch (err) {
      console.warn('Could not persist database to localStorage:', err);
    }
    this.emit();
  }

  get state(): AppDatabase {
    return this.data;
  }

  async resetDatabase(): Promise<void> {
    this.data = await createSeedDatabase();
    localStorage.removeItem(SESSION_KEY);
    this.save();
  }

  exportJSON(): string {
    return JSON.stringify(this.data, null, 2);
  }

  // ---- THEME ----
  getTheme(): ThemeMode {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  }

  setTheme(mode: ThemeMode): void {
    localStorage.setItem(THEME_KEY, mode);
    if (mode === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }
    this.emit();
  }

  // ---- AUTHENTICATION ----
  getSession(): AuthSession | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const session = JSON.parse(raw) as AuthSession;
      const user = this.data.users.find((u) => u.id === session.userId);
      if (!user) return null;
      return session;
    } catch {
      return null;
    }
  }

  getCurrentUser(): User | null {
    const session = this.getSession();
    if (!session) return null;
    return this.data.users.find((u) => u.id === session.userId) ?? null;
  }

  getCurrentMember(): Member | null {
    const user = this.getCurrentUser();
    if (!user) return null;
    return this.data.members.find((m) => m.userId === user.id) ?? null;
  }

  getCurrentTrainer(): Trainer | null {
    const user = this.getCurrentUser();
    if (!user) return null;
    return this.data.trainers.find((t) => t.userId === user.id) ?? null;
  }

  async login(identifier: string, password: string): Promise<{ ok: boolean; error?: string; user?: User }> {
    const id = identifier.trim().toLowerCase();
    const digits = identifier.replace(/\D/g, '');
    if (!id || !password) return { ok: false, error: 'Please enter your email or phone and password.' };
    const user = this.data.users.find(
      (u) =>
        u.email.toLowerCase() === id ||
        (digits.length >= 7 && u.phone.replace(/\D/g, '') === digits)
    );
    if (!user) return { ok: false, error: 'No account found with that email or phone number.' };
    const hash = await hashPassword(password);
    if (user.passwordHash !== hash) return { ok: false, error: 'Incorrect password. Please try again.' };
    user.lastLoginAt = new Date().toISOString();
    const session: AuthSession = { userId: user.id, role: user.role, loggedInAt: new Date().toISOString() };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    this.save();
    return { ok: true, user };
  }

  loginDemo(role: UserRole): User | null {
    const user = this.data.users.find((u) => u.role === role);
    if (!user) return null;
    user.lastLoginAt = new Date().toISOString();
    const session: AuthSession = { userId: user.id, role: user.role, loggedInAt: new Date().toISOString() };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    this.save();
    return user;
  }

  async register(input: {
    name: string;
    email: string;
    phone: string;
    password: string;
    role: UserRole;
    goal?: Member['goal'];
    heightCm?: number;
    weightKg?: number;
    referralCode?: string;
  }): Promise<{ ok: boolean; error?: string; user?: User }> {
    const email = input.email.trim().toLowerCase();
    if (!input.name.trim()) return { ok: false, error: 'Full name is required.' };
    if (!email || !email.includes('@')) return { ok: false, error: 'Valid email address is required.' };
    if (input.password.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };
    if (this.data.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'An account with this email already exists.' };
    }
    const passwordHash = await hashPassword(input.password);
    const userId = uid('usr');
    const user: User = {
      id: userId,
      name: input.name.trim(),
      email,
      phone: input.phone.trim() || '+1-555-0000',
      passwordHash,
      role: input.role,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
    this.data.users.push(user);

    if (input.role === 'member') {
      const codeNum = 1001 + this.data.members.length;
      const memberId = uid('mbr');
      const h = input.heightCm || 175;
      const w = input.weightKg || 74;
      const refOwner = input.referralCode
        ? this.data.members.find((m) => m.referralCode.toLowerCase() === input.referralCode!.trim().toLowerCase())
        : undefined;
      if (refOwner) {
        refOwner.rewardPoints += 250;
        this.pushNotification(refOwner.userId, 'offer', 'Referral Reward Earned', `${user.name} joined using your code! You earned +250 points.`, 'community');
      }
      const member: Member = {
        id: memberId,
        userId,
        memberCode: `FP-MBR-${codeNum}`,
        gender: 'other',
        dateOfBirth: '1995-01-01',
        heightCm: h,
        currentWeightKg: w,
        targetWeightKg: Math.max(45, w - 3),
        goal: input.goal || 'general-fitness',
        fitnessLevel: 'beginner',
        assignedTrainerId: this.data.trainers[0]?.id,
        assignedWorkoutId: this.data.workouts[0]?.id,
        assignedDietId: this.data.dietPlans[3]?.id,
        dailyCalorieTarget: 2100,
        dailyWaterTargetMl: 2500,
        waterIntakeTodayMl: 0,
        waterDate: todayISO(),
        referralCode: (input.name.replace(/\s+/g, '').slice(0, 5).toUpperCase() || 'FIT') + codeNum,
        rewardPoints: refOwner ? 150 : 50,
        referredBy: refOwner?.id,
        joinedAt: todayISO(),
      };
      this.data.members.push(member);
      const trialPlan = this.data.plans[0];
      if (trialPlan) {
        this.data.subscriptions.push({
          id: uid('sub'),
          memberId,
          planId: trialPlan.id,
          startDate: todayISO(),
          endDate: addDaysISO(todayISO(), 14),
          status: 'active',
          autoRenew: false,
          pricePaid: 0,
          createdAt: new Date().toISOString(),
        });
      }
      this.data.progressRecords.push({
        id: uid('pr'),
        memberId,
        date: todayISO(),
        weightKg: w,
        heightCm: h,
        bmi: calcBMI(w, h),
        notes: 'Initial profile baseline.',
      });
      this.pushNotification(userId, 'announcement', 'Welcome to FITNESS PRO', 'Your 14-day starter access is active. Open Check-In QR to scan in at the club.', 'attendance');
    } else if (input.role === 'trainer') {
      this.data.trainers.push({
        id: uid('trn'),
        userId,
        specialty: 'Strength & Conditioning',
        certifications: ['NASM-CPT'],
        experienceYears: 2,
        hourlyRate: 70,
        rating: 5.0,
        bio: 'Dedicated coach focused on sustainable technique and measurable progression.',
        availability: 'Mon–Fri · 08:00 – 16:00',
        availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        isAvailable: true,
        sessionsCompleted: 0,
        revenueGenerated: 0,
      });
    }

    const session: AuthSession = { userId, role: user.role, loggedInAt: new Date().toISOString() };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    this.save();
    return { ok: true, user };
  }

  async resetPassword(identifier: string, newPassword: string): Promise<{ ok: boolean; error?: string }> {
    const id = identifier.trim().toLowerCase();
    const digits = identifier.replace(/\D/g, '');
    const user = this.data.users.find(
      (u) =>
        u.email.toLowerCase() === id ||
        (digits.length >= 7 && u.phone.replace(/\D/g, '') === digits)
    );
    if (!user) return { ok: false, error: 'Account not found for that email or phone.' };
    if (newPassword.length < 6) return { ok: false, error: 'New password must be at least 6 characters.' };
    user.passwordHash = await hashPassword(newPassword);
    this.save();
    return { ok: true };
  }

  async updateUserProfile(userId: string, patch: Partial<Pick<User, 'name' | 'email' | 'phone' | 'emergencyContact' | 'address' | 'avatarUrl'>>): Promise<void> {
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) return;
    Object.assign(user, patch);
    if (user.role === 'trainer' && patch.avatarUrl !== undefined) {
      const trn = this.data.trainers.find((t) => t.userId === userId);
      if (trn) trn.avatarUrl = patch.avatarUrl;
    }
    this.save();
  }

  async changePassword(userId: string, currentPassword: string, nextPassword: string): Promise<{ ok: boolean; error?: string }> {
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) return { ok: false, error: 'User not found.' };
    const currHash = await hashPassword(currentPassword);
    if (user.passwordHash !== currHash) return { ok: false, error: 'Current password is incorrect.' };
    if (nextPassword.length < 6) return { ok: false, error: 'New password must be at least 6 characters.' };
    user.passwordHash = await hashPassword(nextPassword);
    this.save();
    return { ok: true };
  }

  logout(): void {
    localStorage.removeItem(SESSION_KEY);
    this.emit();
  }

  // ---- LOOKUP HELPERS ----
  getUser(id?: string): User | undefined {
    return id ? this.data.users.find((u) => u.id === id) : undefined;
  }

  getMember(id?: string): Member | undefined {
    return id ? this.data.members.find((m) => m.id === id) : undefined;
  }

  getMemberUser(memberId: string): { member: Member; user: User } | undefined {
    const member = this.getMember(memberId);
    if (!member) return undefined;
    const user = this.getUser(member.userId);
    if (!user) return undefined;
    return { member, user };
  }

  getTrainer(id?: string): Trainer | undefined {
    return id ? this.data.trainers.find((t) => t.id === id) : undefined;
  }

  getTrainerUser(trainerId?: string): { trainer: Trainer; user: User } | undefined {
    const trainer = this.getTrainer(trainerId);
    if (!trainer) return undefined;
    const user = this.getUser(trainer.userId);
    if (!user) return undefined;
    return { trainer, user };
  }

  getPlan(id?: string): MembershipPlan | undefined {
    return id ? this.data.plans.find((p) => p.id === id) : undefined;
  }

  getActiveSubscription(memberId: string): Subscription | undefined {
    const subs = this.data.subscriptions
      .filter((s) => s.memberId === memberId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return subs[0];
  }

  getEffectiveMembershipStatus(memberId: string): MembershipStatus {
    const sub = this.getActiveSubscription(memberId);
    if (!sub) return 'expired';
    if (sub.status === 'paused' || sub.status === 'cancelled') return sub.status;
    const daysLeft = daysBetween(todayISO(), sub.endDate);
    if (daysLeft < 0) return 'expired';
    if (daysLeft <= 7) return 'expiring';
    return 'active';
  }

  refreshSubscriptionStatuses(): void {
    const today = todayISO();
    for (const sub of this.data.subscriptions) {
      if (sub.status === 'paused' || sub.status === 'cancelled') continue;
      const daysLeft = daysBetween(today, sub.endDate);
      if (daysLeft < 0) sub.status = 'expired';
      else if (daysLeft <= 7) sub.status = 'expiring';
      else sub.status = 'active';
    }
  }

  // ---- MEMBERS & SUBSCRIPTIONS ----
  async createMember(input: {
    name: string;
    email: string;
    phone: string;
    gender: Member['gender'];
    goal: Member['goal'];
    fitnessLevel: Member['fitnessLevel'];
    heightCm: number;
    weightKg: number;
    planId: string;
    trainerId?: string;
    paymentMethod: PaymentMethod;
    couponCode?: string;
  }): Promise<{ ok: boolean; error?: string; member?: Member }> {
    const email = input.email.trim().toLowerCase();
    if (!input.name.trim() || !email.includes('@')) return { ok: false, error: 'Name and valid email are required.' };
    if (this.data.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'Email already exists.' };
    }
    const plan = this.getPlan(input.planId);
    if (!plan) return { ok: false, error: 'Selected plan not found.' };

    const userId = uid('usr');
    const memberId = uid('mbr');
    const codeNum = 1001 + this.data.members.length;
    this.data.users.push({
      id: userId,
      name: input.name.trim(),
      email,
      phone: input.phone.trim(),
      passwordHash: await hashPassword('password123'),
      role: 'member',
      createdAt: new Date().toISOString(),
    });
    const member: Member = {
      id: memberId,
      userId,
      memberCode: `FP-MBR-${codeNum}`,
      gender: input.gender,
      dateOfBirth: '1995-01-01',
      heightCm: input.heightCm || 172,
      currentWeightKg: input.weightKg || 72,
      targetWeightKg: Math.max(45, (input.weightKg || 72) - 4),
      goal: input.goal,
      fitnessLevel: input.fitnessLevel,
      assignedTrainerId: input.trainerId || undefined,
      assignedWorkoutId: this.data.workouts.find((w) => w.goal === input.goal)?.id || this.data.workouts[0]?.id,
      assignedDietId: this.data.dietPlans[0]?.id,
      dailyCalorieTarget: input.goal === 'fat-loss' ? 1850 : input.goal === 'muscle-building' ? 2550 : 2150,
      dailyWaterTargetMl: 2800,
      waterIntakeTodayMl: 0,
      waterDate: todayISO(),
      referralCode: (input.name.replace(/\s+/g, '').slice(0, 5).toUpperCase() || 'FIT') + codeNum,
      rewardPoints: 100,
      joinedAt: todayISO(),
    };
    this.data.members.push(member);
    this.assignSubscription(memberId, plan.id, input.paymentMethod, input.couponCode);
    this.data.progressRecords.push({
      id: uid('pr'),
      memberId,
      date: todayISO(),
      weightKg: member.currentWeightKg,
      heightCm: member.heightCm,
      bmi: calcBMI(member.currentWeightKg, member.heightCm),
      notes: 'Member onboarding baseline.',
    });
    this.save();
    return { ok: true, member };
  }

  updateMember(memberId: string, patch: Partial<Member>, userPatch?: Partial<User>): void {
    const member = this.getMember(memberId);
    if (!member) return;
    Object.assign(member, patch);
    if (userPatch) {
      const user = this.getUser(member.userId);
      if (user) Object.assign(user, userPatch);
    }
    this.save();
  }

  deleteMember(memberId: string): void {
    const member = this.getMember(memberId);
    if (!member) return;
    this.data.members = this.data.members.filter((m) => m.id !== memberId);
    this.data.subscriptions = this.data.subscriptions.filter((s) => s.memberId !== memberId);
    this.data.attendance = this.data.attendance.filter((a) => a.memberId !== memberId);
    this.data.bookings = this.data.bookings.filter((b) => b.memberId !== memberId);
    this.data.progressRecords = this.data.progressRecords.filter((p) => p.memberId !== memberId);
    this.data.users = this.data.users.filter((u) => u.id !== member.userId);
    this.save();
  }

  assignSubscription(
    memberId: string,
    planId: string,
    method: PaymentMethod,
    couponCode?: string,
    markPaid = true
  ): { subscription: Subscription; payment: Payment } | null {
    const plan = this.getPlan(planId);
    const member = this.getMember(memberId);
    if (!plan || !member) return null;

    let discount = 0;
    let appliedCode: string | undefined;
    if (couponCode) {
      const coupon = this.validateCoupon(couponCode);
      if (coupon) {
        discount = Math.round(((plan.price * coupon.discountPct) / 100) * 100) / 100;
        appliedCode = coupon.code;
        coupon.usageCount += 1;
      }
    }

    const subtotal = Math.max(0, plan.price - discount);
    const tax = Math.round(((subtotal * this.data.settings.taxRatePct) / 100) * 100) / 100;
    const total = Math.round((subtotal + tax) * 100) / 100;
    const start = todayISO();
    const end = addDaysISO(start, plan.durationDays);

    const sub: Subscription = {
      id: uid('sub'),
      memberId,
      planId,
      startDate: start,
      endDate: end,
      status: 'active',
      autoRenew: true,
      pricePaid: total,
      discountApplied: discount || undefined,
      couponCode: appliedCode,
      createdAt: new Date().toISOString(),
    };
    this.data.subscriptions.push(sub);

    const payment = this.recordPayment({
      memberId,
      subscriptionId: sub.id,
      amount: plan.price,
      discount,
      tax,
      total,
      method,
      status: markPaid ? 'paid' : 'pending',
      description: `${plan.name} (${plan.cycle})${appliedCode ? ` — ${appliedCode}` : ''}`,
      dueDate: start,
    });

    this.pushNotification(
      member.userId,
      'membership_expiry',
      'Membership Activated',
      `Your ${plan.name} plan is active through ${end}.`,
      'plans'
    );
    this.save();
    return { subscription: sub, payment };
  }

  updateSubscriptionStatus(subId: string, status: MembershipStatus): void {
    const sub = this.data.subscriptions.find((s) => s.id === subId);
    if (!sub) return;
    sub.status = status;
    if (status === 'paused') sub.pausedAt = new Date().toISOString();
    if (status === 'cancelled') sub.cancelledAt = new Date().toISOString();
    const member = this.getMember(sub.memberId);
    if (member) {
      this.pushNotification(member.userId, 'membership_expiry', `Membership ${status.charAt(0).toUpperCase() + status.slice(1)}`, `Your subscription status is now ${status}.`, 'plans');
    }
    this.save();
  }

  // ---- PLANS ----
  savePlan(plan: Omit<MembershipPlan, 'id'> & { id?: string }): MembershipPlan {
    if (plan.id) {
      const existing = this.getPlan(plan.id);
      if (existing) {
        Object.assign(existing, plan);
        this.save();
        return existing;
      }
    }
    const created: MembershipPlan = { ...plan, id: uid('pln') };
    this.data.plans.push(created);
    this.save();
    return created;
  }

  deletePlan(planId: string): void {
    this.data.plans = this.data.plans.filter((p) => p.id !== planId);
    this.save();
  }

  // ---- COUPONS ----
  validateCoupon(code: string): Coupon | undefined {
    const clean = code.trim().toUpperCase();
    const today = todayISO();
    return this.data.coupons.find(
      (c) => c.code.toUpperCase() === clean && c.isActive && c.expiresAt >= today
    );
  }

  saveCoupon(coupon: Omit<Coupon, 'id' | 'usageCount'> & { id?: string }): void {
    if (coupon.id) {
      const ex = this.data.coupons.find((c) => c.id === coupon.id);
      if (ex) {
        Object.assign(ex, { ...coupon, code: coupon.code.toUpperCase().trim() });
        this.save();
        return;
      }
    }
    this.data.coupons.push({
      ...coupon,
      id: uid('cpn'),
      code: coupon.code.toUpperCase().trim(),
      usageCount: 0,
    });
    this.save();
  }

  toggleCoupon(id: string): void {
    const c = this.data.coupons.find((x) => x.id === id);
    if (c) {
      c.isActive = !c.isActive;
      this.save();
    }
  }

  deleteCoupon(id: string): void {
    this.data.coupons = this.data.coupons.filter((c) => c.id !== id);
    this.save();
  }

  // ---- PAYMENTS & EXPENSES ----
  nextInvoiceNo(): string {
    const num = 1001 + this.data.payments.length;
    return `INV-2026-${num}`;
  }

  recordPayment(input: {
    memberId: string;
    subscriptionId?: string;
    amount: number;
    discount?: number;
    tax?: number;
    total?: number;
    method: PaymentMethod;
    status: Payment['status'];
    description: string;
    dueDate?: string;
  }): Payment {
    const discount = input.discount ?? 0;
    const subtotal = Math.max(0, input.amount - discount);
    const tax = input.tax ?? Math.round(((subtotal * this.data.settings.taxRatePct) / 100) * 100) / 100;
    const total = input.total ?? Math.round((subtotal + tax) * 100) / 100;
    const payment: Payment = {
      id: uid('pay'),
      invoiceNo: this.nextInvoiceNo(),
      memberId: input.memberId,
      subscriptionId: input.subscriptionId,
      amount: input.amount,
      discount,
      tax,
      total,
      method: input.method,
      status: input.status,
      description: input.description,
      paidAt: input.status === 'paid' ? new Date().toISOString() : undefined,
      dueDate: input.dueDate || todayISO(),
      transactionRef: input.status === 'paid' ? `${input.method.toUpperCase()}-${Math.floor(100000 + Math.random() * 899999)}` : undefined,
      createdAt: new Date().toISOString(),
    };
    this.data.payments.unshift(payment);
    this.save();
    return payment;
  }

  markPaymentPaid(paymentId: string, method: PaymentMethod): void {
    const p = this.data.payments.find((x) => x.id === paymentId);
    if (!p) return;
    p.status = 'paid';
    p.method = method;
    p.paidAt = new Date().toISOString();
    p.transactionRef = `${method.toUpperCase()}-${Math.floor(100000 + Math.random() * 899999)}`;
    const member = this.getMember(p.memberId);
    if (member) {
      this.pushNotification(member.userId, 'payment_due', 'Payment Received', `Invoice ${p.invoiceNo} (${this.data.settings.currencySymbol}${p.total.toFixed(2)}) has been settled.`, 'payments');
    }
    this.save();
  }

  saveExpense(expense: Omit<Expense, 'id'> & { id?: string }): void {
    if (expense.id) {
      const ex = this.data.expenses.find((e) => e.id === expense.id);
      if (ex) {
        Object.assign(ex, expense);
        this.save();
        return;
      }
    }
    this.data.expenses.unshift({ ...expense, id: uid('exp') });
    this.save();
  }

  deleteExpense(id: string): void {
    this.data.expenses = this.data.expenses.filter((e) => e.id !== id);
    this.save();
  }

  // ---- ATTENDANCE ----
  checkInMember(memberId: string, method: 'qr' | 'manual', actor?: string): { ok: boolean; record?: AttendanceRecord; error?: string } {
    const member = this.getMember(memberId);
    if (!member) return { ok: false, error: 'Member not found.' };
    const today = todayISO();
    const openRecord = this.data.attendance.find(
      (a) => a.memberId === memberId && a.date === today && !a.checkOutTime
    );
    if (openRecord) {
      return { ok: false, error: 'Already checked in today. Please check out first.' };
    }
    const rec: AttendanceRecord = {
      id: uid('att'),
      memberId,
      date: today,
      checkInTime: new Date().toISOString(),
      method,
      checkedInBy: actor || (method === 'qr' ? 'QR Gate' : 'Front Desk'),
    };
    this.data.attendance.unshift(rec);
    member.rewardPoints += 10;
    this.save();
    return { ok: true, record: rec };
  }

  checkInByCode(code: string, actor?: string): { ok: boolean; message: string; member?: Member } {
    const clean = code.trim().toUpperCase();
    const member = this.data.members.find((m) => m.memberCode.toUpperCase() === clean);
    if (!member) return { ok: false, message: `No member matches QR code "${code}".` };
    const user = this.getUser(member.userId);
    const today = todayISO();
    const open = this.data.attendance.find((a) => a.memberId === member.id && a.date === today && !a.checkOutTime);
    if (open) {
      this.checkOutRecord(open.id);
      return { ok: true, message: `${user?.name || 'Member'} checked out cleanly.`, member };
    }
    const status = this.getEffectiveMembershipStatus(member.id);
    if (status === 'expired' || status === 'cancelled') {
      return { ok: false, message: `${user?.name || 'Member'}'s membership is ${status}. Please renew at front desk.` };
    }
    const res = this.checkInMember(member.id, 'qr', actor || 'QR Scanner');
    if (!res.ok) return { ok: false, message: res.error || 'Check-in failed.' };
    return { ok: true, message: `${user?.name || 'Member'} checked in (+10 reward pts).`, member };
  }

  checkOutRecord(recordId: string): void {
    const rec = this.data.attendance.find((a) => a.id === recordId);
    if (!rec || rec.checkOutTime) return;
    const now = new Date();
    rec.checkOutTime = now.toISOString();
    rec.durationMinutes = Math.max(1, Math.round((now.getTime() - new Date(rec.checkInTime).getTime()) / 60000));
    this.save();
  }

  // ---- TRAINERS & BOOKINGS ----
  async createTrainer(input: {
    name: string;
    email: string;
    phone: string;
    specialty: string;
    certifications: string[];
    experienceYears: number;
    hourlyRate: number;
    availability: string;
    bio: string;
  }): Promise<{ ok: boolean; error?: string }> {
    const email = input.email.trim().toLowerCase();
    if (!input.name.trim() || !email.includes('@')) return { ok: false, error: 'Name and valid email are required.' };
    if (this.data.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'A user with that email already exists.' };
    }
    const userId = uid('usr');
    this.data.users.push({
      id: userId,
      name: input.name.trim(),
      email,
      phone: input.phone.trim(),
      passwordHash: await hashPassword('password123'),
      role: 'trainer',
      createdAt: new Date().toISOString(),
    });
    this.data.trainers.push({
      id: uid('trn'),
      userId,
      specialty: input.specialty.trim() || 'General Training',
      certifications: input.certifications.length ? input.certifications : ['Certified Personal Trainer'],
      experienceYears: input.experienceYears || 2,
      hourlyRate: input.hourlyRate || 75,
      rating: 5.0,
      bio: input.bio.trim(),
      availability: input.availability.trim() || 'Mon–Fri · 08:00 – 16:00',
      availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      isAvailable: true,
      sessionsCompleted: 0,
      revenueGenerated: 0,
    });
    this.save();
    return { ok: true };
  }

  updateTrainer(trainerId: string, patch: Partial<Trainer>): void {
    const trn = this.getTrainer(trainerId);
    if (!trn) return;
    Object.assign(trn, patch);
    this.save();
  }

  createBooking(input: { memberId: string; trainerId: string; date: string; timeSlot: string; topic: string; notes?: string }): Booking {
    const booking: Booking = {
      id: uid('bk'),
      ...input,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.data.bookings.unshift(booking);
    const trn = this.getTrainer(input.trainerId);
    const memberUser = this.getMemberUser(input.memberId)?.user;
    if (trn) {
      this.pushNotification(trn.userId, 'session_booking', 'New Training Booking', `${memberUser?.name || 'Member'} requested ${input.date} (${input.timeSlot}).`, 'bookings');
    }
    this.save();
    return booking;
  }

  updateBookingStatus(bookingId: string, status: Booking['status']): void {
    const bk = this.data.bookings.find((b) => b.id === bookingId);
    if (!bk) return;
    const prev = bk.status;
    bk.status = status;
    if (status === 'completed' && prev !== 'completed') {
      const trn = this.getTrainer(bk.trainerId);
      if (trn) {
        trn.sessionsCompleted += 1;
        trn.revenueGenerated += trn.hourlyRate;
      }
    }
    const member = this.getMember(bk.memberId);
    if (member) {
      this.pushNotification(member.userId, 'session_booking', `Session ${status.charAt(0).toUpperCase() + status.slice(1)}`, `${bk.topic} on ${bk.date} (${bk.timeSlot}) is now ${status}.`, 'bookings');
    }
    this.save();
  }

  // ---- WORKOUTS & EXERCISES ----
  saveExercise(ex: Omit<Exercise, 'id'> & { id?: string }): void {
    if (ex.id) {
      const existing = this.data.exercises.find((e) => e.id === ex.id);
      if (existing) {
        Object.assign(existing, ex);
        this.save();
        return;
      }
    }
    this.data.exercises.unshift({ ...ex, id: uid('ex') });
    this.save();
  }

  saveWorkoutProgram(program: Omit<WorkoutProgram, 'id'> & { id?: string }): void {
    if (program.id) {
      const existing = this.data.workouts.find((w) => w.id === program.id);
      if (existing) {
        Object.assign(existing, program);
        this.save();
        return;
      }
    }
    this.data.workouts.unshift({ ...program, id: uid('wk') });
    this.save();
  }

  logWorkoutCompletion(entry: Omit<WorkoutCompletion, 'id' | 'completedAt'>): void {
    this.data.workoutCompletions.unshift({
      ...entry,
      id: uid('wc'),
      completedAt: new Date().toISOString(),
    });
    const member = this.getMember(entry.memberId);
    if (member) member.rewardPoints += 25;
    this.save();
  }

  // ---- DIET, MEALS & WATER ----
  saveDietPlan(plan: Omit<DietPlan, 'id'> & { id?: string }): void {
    if (plan.id) {
      const ex = this.data.dietPlans.find((d) => d.id === plan.id);
      if (ex) {
        Object.assign(ex, plan);
        this.save();
        return;
      }
    }
    this.data.dietPlans.unshift({ ...plan, id: uid('diet') });
    this.save();
  }

  addMealLog(entry: Omit<MealLog, 'id' | 'createdAt'>): void {
    this.data.mealLogs.push({
      ...entry,
      id: uid('ml'),
      createdAt: new Date().toISOString(),
    });
    this.save();
  }

  deleteMealLog(id: string): void {
    this.data.mealLogs = this.data.mealLogs.filter((m) => m.id !== id);
    this.save();
  }

  addWaterIntake(memberId: string, deltaMl: number): void {
    const member = this.getMember(memberId);
    if (!member) return;
    const today = todayISO();
    if (member.waterDate !== today) {
      member.waterDate = today;
      member.waterIntakeTodayMl = 0;
    }
    member.waterIntakeTodayMl = Math.max(0, member.waterIntakeTodayMl + deltaMl);
    this.save();
  }

  // ---- PROGRESS ----
  addProgressRecord(input: Omit<ProgressRecord, 'id' | 'bmi'>): ProgressRecord {
    const bmi = calcBMI(input.weightKg, input.heightCm);
    const rec: ProgressRecord = {
      ...input,
      id: uid('pr'),
      bmi,
    };
    this.data.progressRecords.push(rec);
    const member = this.getMember(input.memberId);
    if (member) {
      member.currentWeightKg = input.weightKg;
      member.heightCm = input.heightCm;
    }
    this.save();
    return rec;
  }

  deleteProgressRecord(id: string): void {
    this.data.progressRecords = this.data.progressRecords.filter((p) => p.id !== id);
    this.save();
  }

  // ---- NOTIFICATIONS ----
  getNotificationsForUser(userId: string): NotificationItem[] {
    return this.data.notifications
      .filter((n) => n.userId === userId || n.userId === 'all')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  pushNotification(
    userId: string,
    type: NotificationType,
    title: string,
    message: string,
    actionSection?: NotificationItem['actionSection']
  ): void {
    this.data.notifications.unshift({
      id: uid('ntf'),
      userId,
      type,
      title,
      message,
      isRead: false,
      createdAt: new Date().toISOString(),
      actionSection,
    });
  }

  markNotificationRead(id: string): void {
    const n = this.data.notifications.find((x) => x.id === id);
    if (n) {
      n.isRead = true;
      this.save();
    }
  }

  markAllNotificationsRead(userId: string): void {
    for (const n of this.data.notifications) {
      if (n.userId === userId || n.userId === 'all') n.isRead = true;
    }
    this.save();
  }

  sendRenewalReminders(): number {
    let count = 0;
    for (const member of this.data.members) {
      const status = this.getEffectiveMembershipStatus(member.id);
      if (status === 'expiring' || status === 'expired') {
        this.pushNotification(
          member.userId,
          'membership_expiry',
          status === 'expiring' ? 'Membership Renewal Reminder' : 'Membership Expired — Reactivate',
          status === 'expiring'
            ? 'Your plan is expiring within 7 days. Renew today to maintain uninterrupted club access.'
            : 'Your membership has expired. Renew online or visit the front desk to reactivate.',
          'plans'
        );
        count++;
      }
    }
    this.save();
    return count;
  }

  // ---- ANNOUNCEMENTS, REVIEWS, SUPPORT, SETTINGS ----
  addAnnouncement(a: Omit<Announcement, 'id' | 'date'>): void {
    this.data.announcements.unshift({
      ...a,
      id: uid('ann'),
      date: todayISO(),
    });
    this.pushNotification('all', a.category === 'offer' ? 'offer' : 'announcement', a.title, a.body, 'community');
    this.save();
  }

  deleteAnnouncement(id: string): void {
    this.data.announcements = this.data.announcements.filter((a) => a.id !== id);
    this.save();
  }

  addReview(r: Omit<Review, 'id' | 'createdAt'>): void {
    this.data.reviews.unshift({
      ...r,
      id: uid('rev'),
      createdAt: new Date().toISOString(),
    });
    this.save();
  }

  addSupportTicket(t: Omit<SupportTicket, 'id' | 'status' | 'createdAt'>): void {
    this.data.supportTickets.unshift({
      ...t,
      id: uid('sup'),
      status: 'open',
      createdAt: new Date().toISOString(),
    });
    this.save();
  }

  toggleTicketStatus(id: string): void {
    const t = this.data.supportTickets.find((x) => x.id === id);
    if (t) {
      t.status = t.status === 'open' ? 'resolved' : 'open';
      this.save();
    }
  }

  updateSettings(patch: Partial<GymSettings>): void {
    Object.assign(this.data.settings, patch);
    this.save();
  }
}

export const db = new FitnessProDB();
