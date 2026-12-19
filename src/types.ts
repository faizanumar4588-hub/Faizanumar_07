export type UserRole = 'admin' | 'trainer' | 'member';

export type MembershipStatus = 'active' | 'expiring' | 'expired' | 'paused' | 'cancelled';

export type PlanCycle = 'monthly' | 'quarterly' | 'half-yearly' | 'annual' | 'custom';

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'online';

export type PaymentStatus = 'paid' | 'pending' | 'overdue' | 'refunded';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export type GoalType = 'muscle-building' | 'fat-loss' | 'strength' | 'endurance' | 'general-fitness';

export type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled';

export type NotificationType =
  | 'membership_expiry'
  | 'payment_due'
  | 'workout_reminder'
  | 'session_booking'
  | 'announcement'
  | 'offer';

export type ThemeMode = 'dark' | 'light';

export type NavSection =
  | 'dashboard'
  | 'members'
  | 'plans'
  | 'workouts'
  | 'diet'
  | 'attendance'
  | 'payments'
  | 'trainers'
  | 'progress'
  | 'bookings'
  | 'notifications'
  | 'community'
  | 'studio3d'
  | 'profile';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  avatarUrl?: string;
  emergencyContact?: string;
  address?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface Member {
  id: string;
  userId: string;
  memberCode: string; // Used in QR payload e.g. FP-MBR-1001
  gender: 'male' | 'female' | 'other';
  dateOfBirth: string;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg: number;
  goal: GoalType;
  fitnessLevel: DifficultyLevel;
  assignedTrainerId?: string;
  assignedWorkoutId?: string;
  assignedDietId?: string;
  dailyCalorieTarget: number;
  dailyWaterTargetMl: number;
  waterIntakeTodayMl: number;
  waterDate: string;
  referralCode: string;
  rewardPoints: number;
  referredBy?: string;
  joinedAt: string;
  notes?: string;
}

export interface Trainer {
  id: string;
  userId: string;
  specialty: string;
  certifications: string[];
  experienceYears: number;
  hourlyRate: number;
  rating: number;
  bio: string;
  availability: string; // e.g. "Mon-Sat · 06:00 - 14:00"
  availableDays: string[];
  isAvailable: boolean;
  avatarUrl?: string;
  sessionsCompleted: number;
  revenueGenerated: number;
}

export interface MembershipPlan {
  id: string;
  name: string;
  cycle: PlanCycle;
  durationDays: number;
  price: number;
  description: string;
  features: string[];
  isActive: boolean;
  isPopular?: boolean;
}

export interface Subscription {
  id: string;
  memberId: string;
  planId: string;
  startDate: string;
  endDate: string;
  status: MembershipStatus;
  autoRenew: boolean;
  pricePaid: number;
  discountApplied?: number;
  couponCode?: string;
  pausedAt?: string;
  cancelledAt?: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  invoiceNo: string;
  memberId: string;
  subscriptionId?: string;
  amount: number;
  discount: number;
  tax: number;
  total: number;
  method: PaymentMethod;
  status: PaymentStatus;
  description: string;
  paidAt?: string;
  dueDate: string;
  transactionRef?: string;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  memberId: string;
  date: string; // YYYY-MM-DD
  checkInTime: string; // ISO
  checkOutTime?: string; // ISO
  method: 'qr' | 'manual';
  durationMinutes?: number;
  checkedInBy?: string;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  difficulty: DifficultyLevel;
  sets: number;
  reps: string;
  restSeconds: number;
  durationMinutes?: number;
  instructions: string;
  videoUrl?: string;
  imageKey: 'strength' | 'hiit' | 'hero';
}

export interface WorkoutProgramDay {
  day: string;
  focus: string;
  exerciseIds: string[];
}

export interface WorkoutProgram {
  id: string;
  title: string;
  level: DifficultyLevel;
  goal: GoalType;
  durationWeeks: number;
  daysPerWeek: number;
  estimatedMinutes: number;
  description: string;
  createdByTrainerId?: string;
  imageKey: 'strength' | 'hiit' | 'hero';
  schedule: WorkoutProgramDay[];
}

export interface WorkoutCompletion {
  id: string;
  memberId: string;
  programId: string;
  dayName: string;
  completedExerciseIds: string[];
  durationMinutes: number;
  caloriesBurned: number;
  completedAt: string;
  notes?: string;
}

export interface DietMealTemplate {
  mealType: 'Breakfast' | 'Lunch' | 'Snack' | 'Dinner';
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  time: string;
}

export interface DietPlan {
  id: string;
  title: string;
  goal: 'weight-loss' | 'weight-gain' | 'maintenance' | 'athletic';
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  description: string;
  meals: DietMealTemplate[];
  createdByTrainerId?: string;
}

export interface MealLog {
  id: string;
  memberId: string;
  date: string; // YYYY-MM-DD
  mealType: 'Breakfast' | 'Lunch' | 'Snack' | 'Dinner';
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  createdAt: string;
}

export interface ProgressRecord {
  id: string;
  memberId: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  heightCm: number;
  bmi: number;
  bodyFatPct?: number;
  chestCm?: number;
  waistCm?: number;
  armsCm?: number;
  thighsCm?: number;
  notes?: string;
  photoBefore?: string;
  photoAfter?: string;
}

export interface NotificationItem {
  id: string;
  userId: string; // 'all' for broadcast or specific userId
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  actionSection?: NavSection;
}

export interface Booking {
  id: string;
  memberId: string;
  trainerId: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // e.g. "09:00 - 10:00"
  topic: string;
  status: BookingStatus;
  notes?: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  title: string;
  category: 'equipment' | 'rent' | 'utilities' | 'salaries' | 'marketing' | 'maintenance' | 'other';
  amount: number;
  date: string; // YYYY-MM-DD
  vendor: string;
  notes?: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  category: 'news' | 'offer' | 'event' | 'maintenance';
  date: string;
  author: string;
  pinned?: boolean;
}

export interface Review {
  id: string;
  memberId: string;
  authorName: string;
  rating: number; // 1-5
  comment: string;
  createdAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  discountPct: number;
  description: string;
  expiresAt: string;
  usageCount: number;
  isActive: boolean;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  subject: string;
  message: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface GymSettings {
  gymName: string;
  tagline: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  emergencyPhone: string;
  openingHours: string;
  weekendHours: string;
  coordinates: { lat: number; lng: number };
  currencySymbol: string;
  taxRatePct: number;
}

export interface AppDatabase {
  version: number;
  users: User[];
  members: Member[];
  trainers: Trainer[];
  plans: MembershipPlan[];
  subscriptions: Subscription[];
  payments: Payment[];
  attendance: AttendanceRecord[];
  exercises: Exercise[];
  workouts: WorkoutProgram[];
  workoutCompletions: WorkoutCompletion[];
  dietPlans: DietPlan[];
  mealLogs: MealLog[];
  progressRecords: ProgressRecord[];
  notifications: NotificationItem[];
  bookings: Booking[];
  expenses: Expense[];
  announcements: Announcement[];
  reviews: Review[];
  coupons: Coupon[];
  supportTickets: SupportTicket[];
  settings: GymSettings;
}

export interface AuthSession {
  userId: string;
  role: UserRole;
  loggedInAt: string;
}
