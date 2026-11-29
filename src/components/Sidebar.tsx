"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { 
  LayoutDashboard, 
  Package, 
  FileText, 
  Receipt as ReceiptIcon,
  Users, 
  Settings, 
  LogOut, 
  ChevronLeft, 
  ChevronRight,
  X,
  Wallet,
  CreditCard,
  Percent,
  Globe2,
  BarChart3,
  TrendingUp,
  ShieldAlert,
  Boxes
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/context/LanguageContext";

interface SidebarProps {
  isOpen: boolean;       // For mobile drawer toggle
  isCollapsed: boolean;  // For tablet toggle
  onClose: () => void;   // Mobile close
  onCollapseToggle: () => void; // Tablet toggle
}

export function Sidebar({ isOpen, isCollapsed, onClose, onCollapseToggle }: SidebarProps) {
  const pathname = usePathname();
  const { logout, permissions, profile, countries, switchCountry } = useAuth();
  const [switching, setSwitching] = React.useState<string | null>(null);
  const { t, isRtl } = useLanguage();

  const isSalesperson = profile?.role === "salesperson";
  const isSuperAdmin = profile?.role === "super_admin";
  const isAccountant = profile?.role === "accountant";
  const isStoreAdmin = profile?.role === "store_admin";
  const holdsStock = isSalesperson && profile?.stock_mode === "custody";

  const navigationSections = [
    {
      title: t("navMain"),
      items: [
        { name: t("dashboard"), href: "/dashboard", icon: LayoutDashboard, visible: !isStoreAdmin && (permissions ? permissions.canViewDashboard : true) },
        { name: "Reports", href: "/reports", icon: BarChart3, visible: !!profile && !isStoreAdmin },
        { name: "Performance", href: "/performance", icon: TrendingUp, visible: isSuperAdmin },
      ]
    },
    {
      title: "Store",
      items: [
        { name: "Store", href: "/store", icon: Boxes, visible: isStoreAdmin || isSuperAdmin || isAccountant },
        { name: "My stock", href: "/my-stock", icon: Boxes, visible: holdsStock },
      ]
    },
    {
      title: "Dashboards",
      items: [
        { name: "Sales dashboard", href: "/sales-dashboard", icon: TrendingUp, visible: isSuperAdmin || isAccountant },
        { name: "Collection dashboard", href: "/collection-dashboard", icon: Wallet, visible: isSuperAdmin || isAccountant },
        { name: "Credit control", href: "/credit-control", icon: ShieldAlert, visible: isSuperAdmin || isAccountant },
      ]
    },
    {
      title: t("navSales"),
      items: [
        { name: t("customers"), href: "/customers", icon: Users, visible: permissions ? permissions.canViewCustomers : true },
        { name: t("quotes"), href: "/quotes", icon: FileText, visible: permissions ? permissions.canViewQuotations : true },
        { name: t("invoices"), href: "/invoices", icon: FileText, visible: permissions ? permissions.canViewInvoices : true },
        { name: t("receipts"), href: "/receipts", icon: ReceiptIcon, visible: permissions ? permissions.canViewReceipts : true },
      ]
    },
    {
      title: t("navFinancialControl"),
      items: [
        { name: t("collectionLedger"), href: "/collection-ledger", icon: Wallet, visible: permissions ? permissions.canViewCollectionLedger : true },
        { name: "Credit Notes", href: "/credit-notes", icon: CreditCard, visible: permissions ? permissions.canViewInvoices : true },
        { name: "Commission", href: "/commission", icon: Percent, visible: profile?.country === "UAE" && !isStoreAdmin },
        { name: t("expenses"), href: "/expenses", icon: CreditCard, visible: permissions ? permissions.canViewExpenses : true },
      ]
    },
    {
      title: t("navCatalogOperations"),
      items: [
        { name: t("products"), href: "/products", icon: Package, visible: !isStoreAdmin && (permissions ? permissions.canViewProducts : true) },
        { name: t("inventory"), href: "/inventory", icon: Package, visible: !isStoreAdmin && (permissions ? permissions.canViewInventory : true) },
        { name: "Stock & prices", href: "/stock-prices", icon: Package, visible: isSuperAdmin || isAccountant },
      ]
    },
    {
      title: t("navAdministration"),
      visible: !isSalesperson && (isSuperAdmin || isAccountant),
      items: [
        // The accountant sees the users list too (number series); only the admin manages logins.
        { name: t("salespersonsUsers"), href: "/users", icon: Users, visible: isSuperAdmin || isAccountant },
        { name: t("categories"), href: "/settings/categories", icon: Package, visible: isSuperAdmin || isAccountant },
        { name: t("settings"), href: "/settings", icon: Settings, visible: isSuperAdmin || isAccountant },
      ]
    }
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#06101E] text-white select-none">
      {/* Header */}
      <div className={`flex items-center justify-between px-4 py-4 border-b border-white/10 h-20 ${isCollapsed ? "justify-center" : ""}`}>
        {isCollapsed ? (
          <button
            onClick={onCollapseToggle}
            className="flex items-center justify-center w-12 h-12 rounded-xl bg-white/5 hover:bg-white/10 transition duration-150 focus:outline-none cursor-pointer"
            title="Expand Sidebar"
          >
            <img src="/inverted.svg" alt="MAAT Logo" className="w-10 h-10 object-contain scale-110" />
          </button>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="p-1 bg-white/5 rounded-xl">
                <img src="/inverted.svg" alt="MAAT Logo" className="w-12 h-12 object-contain scale-110" />
              </div>
              <div className="flex flex-col">
                <span className="font-extrabold text-base tracking-wider text-white leading-none">
                  {t("maatGroup")}
                </span>
                <span className="text-xs uppercase font-bold tracking-widest text-[#5294A5] mt-1.5 leading-none">
                  {t("vetMedicine")}
                </span>
              </div>
            </div>
            
            {/* Tablet Collapse Toggle Button */}
            <button
              onClick={onCollapseToggle}
              className="hidden md:flex items-center justify-center p-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition focus:outline-none cursor-pointer"
            >
              {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </>
        )}
        
        {/* Mobile Close Button */}
        {isOpen && (
          <button
            onClick={onClose}
            className="md:hidden flex items-center justify-center p-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition focus:outline-none cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Country switcher (users covering several countries) */}
      {countries.length > 1 && profile && (
        <div className={`px-3.5 pt-4 ${isCollapsed ? "flex justify-center" : ""}`}>
          {isCollapsed ? (
            <button
              type="button"
              title={`Working in ${profile.country} - switch country`}
              disabled={switching !== null}
              onClick={async () => {
                const next = countries.find((c) => c !== profile.country);
                if (!next) return;
                setSwitching(next);
                const r = await switchCountry(next);
                if (!r.success) setSwitching(null);
              }}
              className="flex h-11 w-11 flex-col items-center justify-center rounded-xl bg-white/5 text-xs font-extrabold text-teal-200 hover:bg-white/10 cursor-pointer"
            >
              <Globe2 className="h-4 w-4" />
              {profile.country}
            </button>
          ) : (
            <div>
              <div className="px-1 pb-1.5 text-xs font-extrabold uppercase tracking-widest text-[#5294A5]">Country</div>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1" role="group" aria-label="Country">
                {countries.map((c) => {
                  const active = c === profile.country;
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={active}
                      disabled={active || switching !== null}
                      onClick={async () => {
                        setSwitching(c);
                        const r = await switchCountry(c);
                        if (!r.success) setSwitching(null);
                      }}
                      className={`rounded-lg px-3 py-2 text-xs font-extrabold transition ${
                        active
                          ? "bg-gradient-to-r from-[#174D58] to-[#256874] text-white"
                          : "text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                      } ${switching === c ? "animate-pulse" : ""}`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Navigation items grouped by sections */}
      <nav className="flex-1 min-h-0 px-3.5 py-4 space-y-6 overflow-y-auto overscroll-contain">
        {navigationSections.map((section) => {
          if (section.visible === false) return null;
          const activeItems = section.items.filter((item) => item.visible !== false);
          if (activeItems.length === 0) return null;

          return (
            <div key={section.title} className="space-y-1.5">
              {!isCollapsed && (
                <div className="px-3 py-1.5 text-xs font-extrabold uppercase tracking-widest text-[#5294A5]">
                  {section.title}
                </div>
              )}
              {activeItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/dashboard" &&
                    pathname.startsWith(item.href) &&
                    !(item.href === "/quotes" && pathname.startsWith("/quotes/new")) &&
                    !(item.href === "/invoices" && pathname.startsWith("/invoices/new")) &&
                    !(item.href === "/receipts" && pathname.startsWith("/receipts/new")));
                const Icon = item.icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={isCollapsed ? item.name : undefined}
                    className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl font-bold text-sm min-h-[46px] transition-all duration-200 group ${
                      isActive
                        ? "bg-gradient-to-r from-[#174D58] to-[#256874] text-white border border-teal-500/25 shadow-lg shadow-teal-950/40"
                        : "text-slate-200 hover:bg-white/5 hover:text-white"
                    } ${isCollapsed ? "justify-center" : ""}`}
                  >
                    <Icon className={`w-5 h-5 stroke-[2] shrink-0 ${isActive ? "text-white" : "text-slate-200 group-hover:text-white"}`} />
                    {!isCollapsed && <span className="truncate">{item.name}</span>}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Footer logout */}
      <div className="p-3.5 border-t border-white/10">
        <button
          onClick={() => logout()}
          className={`flex w-full items-center gap-3.5 px-4 py-3 rounded-2xl font-bold text-sm min-h-[46px] text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors duration-200 cursor-pointer ${
            isCollapsed ? "justify-center" : ""
          }`}
          title={isCollapsed ? t("logout") : undefined}
        >
          <LogOut className="w-5 h-5 stroke-[2] shrink-0 text-rose-400" />
          {!isCollapsed && <span>{t("logout")}</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Drawer (Under 768px) */}
      <div className="md:hidden">
        <AnimatePresence>
          {isOpen && (
            <>
              {/* Overlay */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.5 }}
                exit={{ opacity: 0 }}
                onClick={onClose}
                className="fixed inset-0 z-50 bg-black"
              />
              {/* Drawer Container */}
              <motion.div
                initial={{ x: isRtl ? "100%" : "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: isRtl ? "100%" : "-100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className={`fixed inset-y-0 ${isRtl ? "right-0" : "left-0"} z-50 w-72 max-w-xs shadow-2xl h-full`}
              >
                {sidebarContent}
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>

      {/* Tablet / Desktop Sidebar (Over 768px) */}
      <div
        className={`hidden md:block sticky top-0 self-start h-dvh shrink-0 transition-all duration-300 ${
          isRtl ? "border-l" : "border-r"
        } border-slate-900/80 bg-[#06101E] ${
          isCollapsed ? "w-20" : "w-64"
        }`}
      >
        {sidebarContent}
      </div>
    </>
  );
}
