import { Profile, UserRole, UserCountry } from "@/types";

export interface ProfileContext {
  id: string;
  role: UserRole;
  country: UserCountry;
  is_active: boolean;
}

/**
 * Office staff of a country: its admin(s) and accountant(s).
 * There is no global role: every user, including admins, only reaches
 * records of their own `country`.
 */
export function isCountryStaff(p: Pick<ProfileContext, "role">): boolean {
  return p.role === "super_admin" || p.role === "accountant";
}

/** The admin of a country (stored as role "super_admin"). */
export function isCountryAdmin(p: Pick<ProfileContext, "role">): boolean {
  return p.role === "super_admin";
}

/** Everything except the inventory-only store admin. */
const act = (p: Pick<ProfileContext, "is_active" | "role">): boolean => p.is_active && p.role !== "store_admin";

export const ALL_COUNTRIES: UserCountry[] = ["UAE", "Oman"];

/**
 * Countries a user may work in: their active country plus any extra ones
 * (an accountant can cover both UAE and Oman). Always includes `country`.
 */
export function workCountries(p: { country: UserCountry; countries?: string[] | null } | null | undefined): UserCountry[] {
  if (!p) return [];
  const list = [p.country, ...((p.countries || []) as UserCountry[])];
  return ALL_COUNTRIES.filter((c) => list.includes(c));
}

/** An admin manages a user who works in the admin's country (a shared accountant counts for both). */
export function managesUser(
  admin: { country: UserCountry },
  target: { country: UserCountry; countries?: string[] | null } | null | undefined
): boolean {
  return !!target && workCountries(target).includes(admin.country);
}

/**
 * The countries list to store for a user: only accountants and store admins may cover several
 * countries, and the list always includes `home`. Returns [] for a single country.
 */
export function normalizeCountries(role: string, home: UserCountry, requested: unknown): UserCountry[] {
  if ((role !== "accountant" && role !== "store_admin") || !Array.isArray(requested)) return [];
  const list = ALL_COUNTRIES.filter((c) => c === home || requested.includes(c));
  return list.length > 1 ? list : [];
}

/** Display name of a role: "Admin (Oman)", "Accountant", "Salesperson". */
export function roleLabel(role: string, country?: string | null): string {
  if (role === "super_admin") return country ? `Admin (${country})` : "Admin";
  if (role === "accountant") return "Accountant";
  if (role === "store_admin") return country ? `Store admin (${country})` : "Store admin";
  return "Salesperson";
}

/**
 * Central Permission Helper Service
 * Used across UI components and API handlers to evaluate access rights.
 *
 * Office staff (admin and accountant) have full access to their country's
 * data. Only the admin manages users and logins (canManageUsers).
 */
export const Permissions = {
  // Navigation & Dashboard
  canViewDashboard: (p: ProfileContext): boolean => p.is_active,
  canManageUsers: (p: ProfileContext): boolean => act(p) && p.role === "super_admin",

  // Customers
  canViewCustomers: (p: ProfileContext): boolean => act(p),
  canCreateCustomer: (p: ProfileContext): boolean => act(p),
  canEditCustomer: (p: ProfileContext): boolean => act(p),
  canSoftDeleteCustomer: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),

  // Quotations
  canViewQuotations: (p: ProfileContext): boolean => act(p),
  canCreateQuotation: (p: ProfileContext): boolean => act(p),
  canEditQuotation: (p: ProfileContext): boolean => act(p),
  canSoftDeleteQuotation: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),

  // Invoices
  canViewInvoices: (p: ProfileContext): boolean => act(p),
  canCreateInvoice: (p: ProfileContext): boolean => act(p),
  canEditInvoice: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),
  canSoftDeleteInvoice: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),

  // Receipts
  canViewReceipts: (p: ProfileContext): boolean => act(p),
  canCreateReceipt: (p: ProfileContext): boolean => act(p),
  canEditReceipt: (p: ProfileContext): boolean => act(p),
  canSoftDeleteReceipt: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),

  // Products (Company Master Data)
  canViewProducts: (p: ProfileContext): boolean => p.is_active,
  canManageProducts: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),

  // Settings
  canViewSettings: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),
  canManageSettings: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),

  // Collection Ledger & Expenses
  canViewCollectionLedger: (p: ProfileContext): boolean => act(p),
  canViewAllLedgers: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),
  canViewExpenses: (p: ProfileContext): boolean => act(p),
  canCreateExpense: (p: ProfileContext): boolean => act(p),
  canApproveExpense: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),
  canSoftDeleteExpense: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),
  canViewHandovers: (p: ProfileContext): boolean => act(p),
  canCreateHandover: (p: ProfileContext): boolean => act(p),
  canApproveHandover: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),
  canSetOpeningBalance: (p: ProfileContext): boolean => act(p) && isCountryStaff(p),

  // Inventory & Stock Management
  canViewInventory: (p: ProfileContext): boolean => p.is_active,
  canManageInventory: (p: ProfileContext): boolean => p.is_active && isCountryStaff(p),
  /** Receive, issue and confirm returns: the store admin, plus the country admin/accountant. */
  canManageStore: (p: ProfileContext): boolean => p.is_active && (p.role === "store_admin" || isCountryStaff(p)),
  canViewStoreDashboard: (p: ProfileContext): boolean => p.is_active && (p.role === "store_admin" || isCountryStaff(p)),
  canViewInventoryMovements: (p: ProfileContext): boolean => p.is_active,
};
