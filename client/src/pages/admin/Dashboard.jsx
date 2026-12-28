import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Heart,
  Home as HomeIcon,
  MapPin,
  QrCode,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { CheckInRow, useLive } from "../usher/Home";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 600 };
const card = "rounded-3xl bg-white p-5 shadow-sm border border-[#0B4D3A]/5";

function StatCard({ label, value, subtext, icon: Icon, tone = "default" }) {
  const toneClasses = {
    default: "text-[#0B4D3A] bg-[#0B4D3A]/5",
    gold: "text-[#6B4E00] bg-[#FFF4D6]",
    amber: "text-[#8A501F] bg-[#FDF0E2]",
  };

  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm border border-[#0B4D3A]/5 flex items-start justify-between">
      <div>
        <p className="text-xs font-medium text-[#12332A]/60 uppercase tracking-wider">{label}</p>
        <p className="mt-1 text-3xl font-semibold text-[#0B4D3A]" style={serif}>{value ?? "…"}</p>
        {subtext && <p className="mt-0.5 text-xs text-[#12332A]/70">{subtext}</p>}
      </div>
      {Icon && (
        <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${toneClasses[tone]}`}>
          <Icon size={20} />
        </div>
      )}
    </div>
  );
}

function daysCountdown(iso) {
  if (!iso) return null;
  const target = new Date(iso);
  if (isNaN(target.getTime())) return null;
  const now = new Date();
  const diffDays = Math.ceil((target - now) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "Today is the reception!";
  if (diffDays === 1) return "Tomorrow is the reception!";
  if (diffDays > 1) return `${diffDays} days to go`;
  return "Reception completed";
}

export default function Dashboard() {
  const stats = useLive("/api/stats", 15000);
  const activity = useLive("/api/activity", 15000);
  const settings = useLive("/api/settings", 60000);
  const families = useLive("/api/families", 30000);

  const s = stats.data;
  const set = settings.data;
  const fList = families.data ?? [];

  const reloadAll = () => {
    stats.reload();
    activity.reload();
    settings.reload();
    families.reload();
  };

  const pct = s?.total ? Math.round((s.checkedIn / s.total) * 100) : 0;

  const receptionDateStr = useMemo(() => {
    if (!set?.eventDate) return null;
    const d = new Date(set.eventDate);
    const tz = set.timezone || undefined;
    return d.toLocaleDateString(undefined, {
      timeZone: tz,
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }, [set]);

  const countdown = useMemo(() => daysCountdown(set?.eventDate), [set]);

  return (
    <div className="space-y-6">
      {/* Hero Reception Header */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0B4D3A] to-[#12332A] p-6 text-[#FBF8F1] shadow-lg relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 opacity-10 pointer-events-none">
          <Heart size={200} />
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4 relative z-10">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-[#C9A961]">
              <Heart size={14} /> Berchelle Reception
            </span>
            <h1 className="mt-2 text-3xl sm:text-4xl" style={serif}>
              {set?.brideName && set?.groomName ? `${set.brideName} & ${set.groomName}` : "Bernard & Michelle"}
            </h1>
            <p className="mt-0.5 text-sm text-[#C9A961]">
              Wedding Reception – Celebrating Bernard &amp; Michelle
            </p>
            {receptionDateStr ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs sm:text-sm text-[#FBF8F1]/80">
                <span className="flex items-center gap-1.5"><Calendar size={15} className="text-[#C9A961]" /> {receptionDateStr}</span>
                {set.venue && <span className="flex items-center gap-1.5"><MapPin size={15} className="text-[#C9A961]" /> {set.venue}</span>}
              </div>
            ) : (
              <p className="mt-2 text-sm text-[#FBF8F1]/70">
                <Link to="/admin/settings" className="underline text-[#C9A961]">Configure reception details in Settings</Link>
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {countdown && (
              <span className="rounded-full bg-[#C9A961]/20 border border-[#C9A961]/40 px-3.5 py-1.5 text-xs font-semibold text-[#FBF8F1]">
                {countdown}
              </span>
            )}
            <button
              onClick={reloadAll}
              aria-label="Refresh dashboard"
              title="Refresh dashboard"
              className="grid h-10 w-10 place-items-center rounded-full bg-white/10 hover:bg-white/20 text-[#FBF8F1] transition-colors"
            >
              <RefreshCw size={17} />
            </button>
          </div>
        </div>
      </div>

      {/* Quick Action Navigation Buttons */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link
          to="/admin/guests"
          className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 shadow-sm hover:shadow transition-all border border-[#0B4D3A]/5 active:scale-95"
        >
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#0B4D3A]/10 text-[#0B4D3A]">
            <UserPlus size={22} />
          </div>
          <span className="text-sm font-semibold text-[#12332A]">Add Family</span>
        </Link>

        <Link
          to="/admin/qr"
          className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 shadow-sm hover:shadow transition-all border border-[#0B4D3A]/5 active:scale-95"
        >
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#C9A961]/20 text-[#6B4E00]">
            <QrCode size={22} />
          </div>
          <span className="text-sm font-semibold text-[#12332A]">Family QR</span>
        </Link>

        <Link
          to="/admin/attendance"
          className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 shadow-sm hover:shadow transition-all border border-[#0B4D3A]/5 active:scale-95"
        >
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#0B4D3A]/10 text-[#0B4D3A]">
            <UserCheck size={22} />
          </div>
          <span className="text-sm font-semibold text-[#12332A]">Attendance</span>
        </Link>

        <Link
          to="/usher/scan"
          className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 shadow-sm hover:shadow transition-all border border-[#0B4D3A]/5 active:scale-95"
        >
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#0B4D3A]/10 text-[#0B4D3A]">
            <QrCode size={22} />
          </div>
          <span className="text-sm font-semibold text-[#12332A]">Scan QR</span>
        </Link>
      </div>

      {/* Main Attendance Progress Section */}
      <section className={card} aria-label="Attendance tracker">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#12332A]/60">Total Reception Attendance</p>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="text-5xl text-[#0B4D3A]" style={serif}>{s?.checkedIn ?? 0}</span>
              <span className="text-2xl text-[#12332A]/50">of {s?.total ?? 0} present</span>
              <span className="rounded-full bg-[#0B4D3A]/10 px-2.5 py-0.5 text-xs font-semibold text-[#0B4D3A]">
                {pct}% checked in
              </span>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <span className="text-sm text-[#12332A]/70">Absent / Not yet arrived:</span>
            <p className="text-2xl font-semibold text-[#6B4E00]" style={serif}>{s?.yetToArrive ?? 0} members</p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-4 h-3.5 w-full overflow-hidden rounded-full bg-[#0B4D3A]/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#0B4D3A] to-[#C9A961] transition-all duration-500 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
      </section>

      {/* Stats Quick Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Families" value={s?.totalFamilies ?? fList.length} subtext="Registered households" icon={HomeIcon} />
        <StatCard label="Registered" value={s?.total} subtext="Total family members" icon={Users} />
        <StatCard label="Present" value={s?.checkedIn} subtext={`${pct}% checked in`} icon={CheckCircle2} />
        <StatCard label="Absent" value={s?.yetToArrive} subtext="Yet to arrive" icon={Clock} tone="gold" />
      </div>

      {/* Grid: Family Attendance Overview & Live Check-In Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card} aria-label="Family attendance summary">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-2xl text-[#0B4D3A]" style={serif}>Family Attendance</h2>
              <p className="text-xs text-[#12332A]/70">Registered, present, and absent members per family.</p>
            </div>
            <Link to="/admin/attendance" className="text-sm font-medium text-[#0B4D3A] underline">
              View All
            </Link>
          </div>

          {fList.length ? (
            <ul className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {fList.slice(0, 8).map((f) => {
                const ratio = f.registeredCount ? Math.round((f.presentCount / f.registeredCount) * 100) : 0;
                return (
                  <li key={f.id} className="rounded-2xl bg-[#FBF8F1] p-3 space-y-1.5">
                    <div className="flex justify-between items-center text-sm">
                      <span className="font-semibold text-[#0B4D3A] truncate">{f.familyName}</span>
                      <span className="text-xs font-medium text-[#12332A]/75 shrink-0 ml-2">
                        {f.presentCount}/{f.registeredCount} present
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B4D3A]/10">
                      <div className="h-full rounded-full bg-[#0B4D3A]" style={{ width: `${ratio}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-10 text-center text-sm text-[#12332A]/60">
              No families registered yet. <Link to="/admin/guests" className="underline text-[#0B4D3A]">Register your first family</Link>.
            </p>
          )}
        </section>

        {/* Live Check-In Activity Feed */}
        <section className={card} aria-label="Recent check-in activity">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-2xl text-[#0B4D3A]" style={serif}>Recent Arrivals</h2>
            <Link to="/admin/attendance" className="text-sm font-medium text-[#0B4D3A] underline">
              View All ({s?.checkedIn ?? 0})
            </Link>
          </div>

          {activity.data?.length ? (
            <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {activity.data.slice(0, 6).map((r) => (
                <CheckInRow key={r.id || r.checked_in_at + (r.guests?.full_name || "")} row={r} />
              ))}
            </ul>
          ) : (
            <div className="py-10 text-center text-[#12332A]/60">
              <Clock className="mx-auto mb-2 text-[#C9A961]" size={32} />
              <p className="font-medium">No check-ins yet</p>
              <p className="mt-1 text-xs">When ushers scan family QR codes at the reception entrance, arrivals will stream here in real-time.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
