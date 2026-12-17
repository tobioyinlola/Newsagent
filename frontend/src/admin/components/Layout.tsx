import { AdminToolbar } from "./AdminToolbar";
import { BackButton } from "../../components/BackButton";
import { Fragment, type ReactNode, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { MARKETING_NAV } from "../lib/marketingNav";
import { api } from "../api/client";
import { signOut } from "../lib/auth";
import { CFSymbol, SecondaryLogo } from "./Logo";
import { ConfirmDialog } from "./ui";
import { Toaster } from "./Toaster";
import { useCan } from "../lib/can";
import { useQuery } from "@tanstack/react-query";
import { adminCall } from "../../lib/support";
import { getToken as adminToken } from "../lib/auth";
import { useMe } from "./RequireOperator";
import { SHOW_OUTREACH } from "../lib/features";
import { TourProvider } from "../../components/tour/TourProvider";
import { ONBOARDING_ON } from "../../lib/onboardingFlag";
import { adminTourBackend } from "../lib/tourBackend";
import { toursFor } from "../lib/adminTours";

const KEY = "newsagent.admin.sidebar";
const readCollapsed = () => {
  try { return localStorage.getItem(KEY) === "collapsed"; } catch { return false; }
};

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter" aria-hidden className="shrink-0">{children}</svg>
);
const I = {
  overview: <Icon><rect x="3" y="3" width="8" height="10" /><rect x="13" y="3" width="8" height="6" /><rect x="13" y="11" width="8" height="10" /><rect x="3" y="15" width="8" height="6" /></Icon>,
  customers: <Icon><circle cx="9" cy="8" r="3.5" /><path d="M2 20c0-4 3-6 7-6s7 2 7 6M17 5a3.5 3.5 0 010 7M19 14c2 .8 3 2.6 3 5" /></Icon>,
  revenue: <Icon><circle cx="12" cy="12" r="9" /><path d="M12 7v10M9 10h6M9 14h6" /></Icon>,
  ops: <Icon><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="9" cy="6" r="2" fill="currentColor" /><circle cx="15" cy="12" r="2" fill="currentColor" /><circle cx="8" cy="18" r="2" fill="currentColor" /></Icon>,
  review: <Icon><path d="M4 4h16v12H8l-4 4z" /><path d="M8 9h8M8 12h5" /></Icon>,
  jobs: <Icon><rect x="3" y="4" width="18" height="16" /><path d="M3 9h18M8 4v5" /></Icon>,
  costs: <Icon><path d="M4 20V10M10 20V4M16 20v-8M22 20H2" /></Icon>,
  support: <Icon><path d="M4 5h16v11H9l-5 4z" /></Icon>,
  clips: <Icon><rect x="3" y="5" width="18" height="14" /><path d="M10 9l5 3-5 3z" fill="currentColor" /></Icon>,
  packs: <Icon><path d="M3 8l9-5 9 5v8l-9 5-9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></Icon>,
  setup: <Icon><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" /></Icon>,
  audit: <Icon><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h7" /></Icon>,
  team: <Icon><circle cx="9" cy="8" r="3.5" /><path d="M2 20c0-4 3-6 7-6s7 2 7 6" /><path d="M19 8v6M16 11h6" /></Icon>,
  security: <Icon><rect x="5" y="11" width="14" height="10" /><path d="M8 11V7a4 4 0 018 0v4" /></Icon>,
  out: <Icon><path d="M9 4H4v16h5M16 8l4 4-4 4M20 12H9" /></Icon>,
};

// [path, label, icon, the permissions that open it (any one of them); none listed = everyone on the team]
type Item = [string, string, ReactNode, string[]];
const GROUPS: { title: string; items: Item[] }[] = [
  { title: "Business", items: [["/", "Overview", I.overview, ["overview.view"]], ["/customers", "Customers", I.customers, ["customers.view"]], ["/wallets", "Wallets", I.revenue, ["customers.view"]], ["/revenue", "Revenue", I.revenue, ["finance.view"]]] },
  { title: "Operations", items: [["/analytics", "Reports & analytics", I.costs, ["operations.view"]], ["/distribution", "Distribution", I.ops, ["operations.view"]], ["/support", "Support", I.support, ["support.manage"]], ...(SHOW_OUTREACH ? ([["/outreach", "Outreach", I.ops, ["operations.view"]], ["/prospect-outreach", "Prospect outreach", I.ops, ["marketing.view"]]] as Item[]) : []), ["/operations", "Operations", I.ops, ["operations.view"]], ["/review", "Review queue", I.review, ["review.manage"]], ["/jobs", "Jobs", I.jobs, ["operations.view"]], ["/costs", "Costs", I.costs, ["finance.view"]]] },
  { title: "Admin", items: [["/news-desk", "News Desk", I.clips, []], ["/marketing", "Marketing", I.packs, ["marketing.view"]], ["/case-studies", "Case studies", I.clips, ["casestudies.manage"]], ["/referral-codes", "Referral codes", I.packs, ["referrals.manage"]],["/presenter", "Presenter clips", I.clips, ["presenter.manage"]], ["/billing", "Credits", I.packs, ["finance.view"]], ["/setup", "Setup", I.setup, ["customers.manage", "finance.view"]], ["/team", "Team", I.team, ["team.manage"]], ["/audit", "Audit log", I.audit, ["audit.view"]]] },
  { title: "You", items: [["/security", "Security", I.security, []]] },
];

// The back office's own shell: a collapsible sidebar (a slide-over from the right on phones).
function LayoutInner() {
  const me = useMe();
  const can = useCan();
  const summary = useQuery({ queryKey: ["support-summary"], queryFn: () => adminCall(adminToken)<{ open: number }>("/v1/admin/support/summary"), enabled: can("support.manage"), refetchInterval: 60000, retry: false });
  const waiting = summary.data?.open ?? 0;
  const nav = useNavigate();
  const loc = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [open, setOpen] = useState(false);
  const [mkShut, setMkShut] = useState(false); // the Marketing dropdown, closed with its arrow
  const inMarketing = loc.pathname.startsWith("/marketing");
  useEffect(() => { if (!inMarketing) setMkShut(false); }, [inMarketing]);
  useEffect(() => {
    document.documentElement.classList.add("admin-backoffice-page");
    return () => document.documentElement.classList.remove("admin-backoffice-page");
  }, []);
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => { // a guided tour opens and closes the phone menu while it points at a menu item
    const h = (e: Event) => setOpen(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener("cf:menu", h);
    return () => window.removeEventListener("cf:menu", h);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const toggle = () => setCollapsed((c) => {
    try { localStorage.setItem(KEY, c ? "expanded" : "collapsed"); } catch { /* lasts until reload */ }
    return !c;
  });
  const rail = collapsed && !open;
  const [confirmOut, setConfirmOut] = useState(false);
  const signOutNow = async () => { await api.POST("/v1/auth/logout").catch(() => undefined); signOut(); nav("/login"); };

  return (
    <div className="min-h-screen bg-paper text-ink max-md:flow-root md:flex">
      {confirmOut && <ConfirmDialog title="Sign out?" confirmLabel="Sign out" cancelLabel="Stay signed in" onConfirm={() => { setConfirmOut(false); void signOutNow(); }} onCancel={() => setConfirmOut(false)}>You will need to sign in again to get back to the back office.</ConfirmDialog>}
      {open && <div className="fixed inset-0 z-20 bg-ink/60 md:hidden" aria-hidden onClick={() => setOpen(false)} />}
      <aside
        id="sidebar"
        className={`fixed inset-y-0 right-0 z-30 w-72 max-w-[85vw] overflow-y-auto bg-ink transition-transform duration-200 md:sticky md:top-0 md:z-auto md:h-screen md:max-w-none md:shrink-0 md:translate-x-0 md:visible ${collapsed ? "md:w-[72px]" : "md:w-64"} ${open ? "translate-x-0" : "invisible translate-x-full"}`}
      >
        <nav aria-label="Back office" className="flex h-full flex-col gap-1 p-3">
          <div className="mb-2 flex items-center justify-between md:hidden">
            <span className="font-mono text-lg font-bold text-white">Menu</span>
            <button type="button" className="rounded-sm border-2 border-brand-green px-3 py-1.5 text-sm font-bold text-brand-green" onClick={() => setOpen(false)}>Close</button>
          </div>
          <Link to="/" className={`mb-3 flex items-center gap-2 px-1 py-1 text-brand-green ${rail ? "justify-center" : ""}`} aria-label="Back office home">
            {rail ? <CFSymbol className="h-8 w-auto" /> : <span className="flex flex-col items-start gap-1.5"><SecondaryLogo className="h-9 w-auto" /><span className="rounded-sm bg-brand-purple px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white">Back office</span></span>}
          </Link>
            <button
              type="button"
              onClick={toggle}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-controls="sidebar"
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={`mb-3 hidden w-fit items-center justify-center rounded-lg p-2.5 text-white hover:bg-stripe md:flex ${collapsed ? "justify-center" : ""}`}
            >
              <Icon>{collapsed ? <path d="M9 5l7 7-7 7" /> : <path d="M15 5l-7 7 7 7" />}</Icon>
              <span className="sr-only">{collapsed ? "Expand sidebar" : "Collapse sidebar"}</span>
            </button>
          {GROUPS.map((g) => ({ ...g, items: g.items.filter(([, , , need]) => need.length === 0 || can(...need)) })).filter((g) => g.items.length > 0).map((g) => (
            <div key={g.title} className="space-y-1 pb-2">
              {!rail && <p className="px-3 pt-2 font-mono text-[11px] font-bold uppercase tracking-widest text-brand-green">{g.title}</p>}
              {rail && <div className="mx-2 border-t-2 border-stripe" aria-hidden />}
              {g.items.map(([to, label, icon]) => (
                <Fragment key={to}>
                <div className="relative">
                <NavLink
                  to={to}
                  data-tour={`nav-${to === "/" ? "overview" : to.slice(1)}`}
                  end={to === "/" || to === "/marketing"}
                  title={rail ? label : undefined}
                  className={({ isActive }) => `flex items-center gap-3 rounded-sm px-3 py-2.5 text-sm font-bold ${rail ? "justify-center" : ""} ${isActive ? "bg-brand-green text-ink shadow-sm" : "text-white/85 hover:bg-white/10 hover:text-white"}`}
                >
                  {icon}
                  <span className={rail ? "sr-only" : ""}>{label}</span>
                  {to === "/support" && waiting > 0 && <span className={`rounded-full bg-brand-red px-2 py-0.5 text-[11px] font-bold text-white ${rail ? "absolute" : "ml-auto"}`} role="img" aria-label={`${waiting} requests need a reply`}>{waiting}</span>}
                </NavLink>
                {to === "/marketing" && !rail && inMarketing && (
                  <button type="button" aria-expanded={!mkShut} aria-label={mkShut ? "Show Marketing sections" : "Hide Marketing sections"} onClick={() => setMkShut(!mkShut)} className={`absolute right-1 top-1/2 -translate-y-1/2 rounded-sm p-2 ${loc.pathname.replace(/\/$/, "") === "/marketing" ? "text-ink hover:bg-black/10" : "text-white hover:bg-white/15"}`}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={mkShut ? "" : "rotate-180"}><path d="M6 9l6 6 6-6" /></svg>
                  </button>
                )}
                </div>
                {to === "/marketing" && !rail && inMarketing && !mkShut && (
                  <ul aria-label="Marketing sections" className="ml-5 space-y-0.5 border-l-2 border-stripe pl-2">
                    {MARKETING_NAV.filter((m) => m.to).map((m) => (
                      <li key={m.to}><NavLink end to={m.to ? `/marketing/${m.to}` : "/marketing"} title={m.hint} className={({ isActive }) => `block rounded-sm px-3 py-1.5 text-sm font-semibold ${isActive ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}>{m.label}</NavLink></li>
                    ))}
                  </ul>
                )}
                </Fragment>
              ))}
            </div>
          ))}
          <div className="mt-auto space-y-2 border-t-2 border-stripe pt-3">
            {me.data && !rail && <div className="px-3 text-sm text-white"><p className="truncate" title={me.data.email}>{me.data.email}</p>{me.data.staff_role && <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-brand-green">{me.data.staff_role}</p>}</div>}
            <button type="button" onClick={() => setConfirmOut(true)} title={rail ? "Sign out" : undefined} className={`flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-sm font-bold text-brand-green hover:bg-stripe ${rail ? "justify-center" : ""}`}>
              {I.out}<span className={rail ? "sr-only" : ""}>Sign out</span>
            </button>

          </div>
        </nav>
      </aside>
      <main className="admin-layout min-w-0 flex-1">
        <AdminToolbar onMenu={() => setOpen(true)} menuOpen={open} destinations={GROUPS.flatMap(group => group.items).filter(([, , , needs]) => !needs.length || can(...needs)).map(([to, title]) => ({ to, title }))} />
        <div className="workspace-content admin-workspace-content space-y-5">
          <BackButton fallback="/" className={loc.pathname === "/" ? "max-md:hidden" : ""} />
          <div data-tour="page"><Outlet /></div>
          <Toaster />
        </div>
      </main>
    </div>
  );
}

// Guided tours for everyone in the back office, new and existing. The platform overview opens by itself once, for anyone who has not seen or skipped it.
export function Layout() {
  const can = useCan();
  const tours = useMemo(() => toursFor(can, SHOW_OUTREACH), [can]);
  return <TourProvider backend={adminTourBackend} tours={tours} autoStart={ONBOARDING_ON ? "admin-platform" : undefined}><LayoutInner /></TourProvider>;
}
