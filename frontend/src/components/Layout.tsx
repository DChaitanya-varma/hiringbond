import React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bell, ChevronRight, Coins, Compass, LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { MawaAiWidget } from "./MawaAiWidget";
import { OutboxDrawer } from "./OutboxDrawer";

export function Layout({
  children,
  breadcrumbs,
}: {
  children: React.ReactNode;
  breadcrumbs?: { label: string; to?: string }[];
}) {
  const { user, logout, setOutboxOpen } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const navLinkClass = (path: string) =>
    `text-sm font-medium transition ${
      location.pathname === path ? "text-[#0F766E] font-semibold" : "text-[#525B6C] hover:text-[#12161F]"
    }`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-[#E4E0D8] bg-[#F6F4EF]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-8">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B0F17] text-white">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              </div>
              <div>
                <span className="font-grotesk text-lg font-bold tracking-tight text-[#12161F]">Jobbers</span>
                <span className="ml-1.5 hidden rounded border border-[#E4E0D8] bg-white px-1.5 py-0.5 font-mono-code text-[10px] text-[#525B6C] sm:inline-block">
                  ESCROW DIRECTORY
                </span>
              </div>
            </Link>

            <nav className="hidden items-center gap-5 md:flex">
              <Link to="/" className={navLinkClass("/")}>
                Home
              </Link>
              {(!user || user.role !== "recruiter") && (
                <>
                  <Link to="/jobs" className={navLinkClass("/jobs")}>
                    Find Jobs
                  </Link>
                  <Link to="/companies" className={navLinkClass("/companies")}>
                    Companies
                  </Link>
                </>
              )}
              {user && (user.role === "recruiter" || user.role === "admin") && (
                <Link to="/candidates" className={navLinkClass("/candidates")}>
                  Candidate Directory
                </Link>
              )}
              <Link to="/plans" className={navLinkClass("/plans")}>
                Plans &amp; Badges
              </Link>
              <Link to="/content" className={navLinkClass("/content")}>
                Career Hub
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {user ? (
              <>
                <Link
                  to="/plans"
                  className="hidden items-center gap-1.5 rounded-full border border-[#E4E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#12161F] hover:border-[#0F766E] sm:inline-flex"
                  title="AI & Workflow Credits"
                >
                  <Coins className="h-3.5 w-3.5 text-[#C27803]" />
                  <span className="tabular-nums">{user.credits_balance} Credits</span>
                </Link>

                <button
                  onClick={() => setOutboxOpen(true)}
                  className="relative inline-flex items-center gap-1.5 rounded-full border border-[#E4E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#12161F] hover:border-[#0F766E]"
                >
                  <Bell className="h-3.5 w-3.5 text-[#0F766E]" />
                  <span className="hidden sm:inline">Outbox</span>
                  {user.unread_notifications > 0 && (
                    <span className="rounded-full bg-[#0F766E] px-1.5 py-0.2 text-[10px] text-white tabular-nums">
                      {user.unread_notifications}
                    </span>
                  )}
                </button>

                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B0F17] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1E293B]"
                >
                  <Compass className="h-3.5 w-3.5 text-emerald-400" />
                  {user.role === "recruiter"
                    ? "Hiring Dashboard"
                    : user.role === "admin"
                    ? "Admin Console"
                    : "My Dashboard"}
                </Link>

                <button
                  onClick={() => {
                    logout();
                    navigate("/");
                  }}
                  className="rounded-xl border border-[#E4E0D8] bg-white p-2 text-[#525B6C] hover:text-red-600"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/auth"
                  className="rounded-xl border border-[#E4E0D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#12161F] hover:border-[#12161F]"
                >
                  Sign In
                </Link>
                <Link
                  to="/auth?mode=register"
                  className="rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0D5F59]"
                >
                  Join Directory
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Navigation Workflow Breadcrumb Trail */}
        {breadcrumbs && breadcrumbs.length > 0 && (
          <div className="border-t border-[#E4E0D8] bg-white/80">
            <div className="mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-4 py-2 text-xs text-[#525B6C] sm:px-6">
              {breadcrumbs.map((b, idx) => (
                <React.Fragment key={`${b.label}-${idx}`}>
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-50" />}
                  {b.to ? (
                    <Link to={b.to} className="whitespace-nowrap font-medium hover:text-[#0F766E]">
                      {b.label}
                    </Link>
                  ) : (
                    <span className="whitespace-nowrap font-semibold text-[#12161F]">{b.label}</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-16 border-t border-[#E4E0D8] bg-[#0B0F17] text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-4 sm:px-6">
          <div className="sm:col-span-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <span className="font-grotesk text-lg font-bold text-white">Jobbers Trusted Hiring Directory</span>
            </div>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-slate-400">
              Built to eliminate candidate ghosting, unverified profiles, and silent hiring pipelines through
              refundable commitment deposits, SLA response buffers, and role-isolated dual directories.
            </p>
          </div>
          <div>
            <h4 className="font-grotesk text-xs font-semibold uppercase tracking-wider text-white">Navigation Workflow</h4>
            <ul className="mt-3 space-y-2 text-xs text-slate-400">
              <li><Link to="/" className="hover:text-white">Homepage Search</Link></li>
              {(!user || user.role !== "recruiter") && <li><Link to="/jobs" className="hover:text-white">Jobs Directory</Link></li>}
              {(!user || user.role !== "recruiter") && <li><Link to="/companies" className="hover:text-white">Companies Directory</Link></li>}
              {user?.role === "recruiter" && <li><Link to="/candidates" className="hover:text-white">Candidate Directory</Link></li>}
              <li><Link to="/dashboard" className="hover:text-white">Role Dashboard</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-grotesk text-xs font-semibold uppercase tracking-wider text-white">Trust &amp; Resources</h4>
            <ul className="mt-3 space-y-2 text-xs text-slate-400">
              <li><Link to="/plans" className="hover:text-white">Membership Plans &amp; Badges</Link></li>
              <li><Link to="/content" className="hover:text-white">Career Articles &amp; Templates</Link></li>
              <li><Link to="/locations/Bengaluru" className="hover:text-white">Bengaluru Tech Roles</Link></li>
              <li><Link to="/locations/Mumbai" className="hover:text-white">Mumbai FinTech Roles</Link></li>
            </ul>
          </div>
        </div>
      </footer>

      <OutboxDrawer />
      <MawaAiWidget />
    </div>
  );
}
