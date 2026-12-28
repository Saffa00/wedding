import { useMemo, useState } from "react";
import { CheckCircle2, Clock, Search } from "lucide-react";
import { api } from "../../lib/api";
import { useLive } from "../usher/Home";
import Sheet from "../../components/Sheet";
import Chip from "../../components/Chip";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 600 };
const field = "w-full min-h-[52px] rounded-2xl border border-[#0B4D3A]/20 bg-white px-4 text-base focus:outline-none focus:ring-2 focus:ring-[#C9A961]";
const btn = "w-full min-h-[52px] rounded-2xl font-medium active:scale-[0.98] transition-transform motion-reduce:transition-none";

const when = (iso) => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
};

export default function Attendance() {
  const families = useLive("/api/families", 20000);
  const attendance = useLive("/api/attendance", 20000);
  const [tab, setTab] = useState("families"); // families | arrived | absent
  const [q, setQ] = useState("");
  const [undo, setUndo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const needle = q.trim().toLowerCase();
  const famList = families.data ?? [];

  const filteredFamilies = useMemo(() => {
    if (!needle) return famList;
    return famList.filter(
      (f) =>
        f.familyName.toLowerCase().includes(needle) ||
        f.members.some((m) => m.fullName.toLowerCase().includes(needle))
    );
  }, [famList, needle]);

  const arrived = useMemo(
    () =>
      (attendance.data ?? []).filter(
        (c) =>
          !needle ||
          (c.name ?? "").toLowerCase().includes(needle) ||
          (c.familyName ?? "").toLowerCase().includes(needle)
      ),
    [attendance.data, needle]
  );

  const absentMembers = useMemo(() => {
    const rows = [];
    for (const f of famList) {
      for (const m of f.members) {
        if (m.attendanceStatus !== "present") {
          if (!needle || m.fullName.toLowerCase().includes(needle) || f.familyName.toLowerCase().includes(needle)) {
            rows.push({ id: m.id, fullName: m.fullName, familyName: f.familyName });
          }
        }
      }
    }
    return rows;
  }, [famList, needle]);

  const reloadAll = () => {
    families.reload();
    attendance.reload();
  };

  const confirmUndo = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/check-ins/${undo.id}`, { method: "DELETE" });
      setUndo(null);
      reloadAll();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const arrivedTotal = attendance.data?.length;
  const absentTotal = famList.reduce((n, f) => n + f.absentCount, 0);
  const failed = families.error || attendance.error;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-4xl text-[#0B4D3A]" style={serif}>Reception Attendance</h1>
        <p className="text-sm text-[#12332A]/70">View attendance by family or by individual member.</p>
      </div>

      <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Attendance views">
        {[
          ["families", `Families (${famList.length})`],
          ["arrived", `Present (${arrivedTotal ?? "…"})`],
          ["absent", `Absent (${families.data ? absentTotal : "…"})`],
        ].map(([v, l]) => (
          <button
            key={v}
            role="tab"
            aria-selected={tab === v}
            onClick={() => setTab(v)}
            className={`min-h-[48px] rounded-2xl text-xs sm:text-sm font-medium px-2 ${
              tab === v ? "bg-[#0B4D3A] text-[#FBF8F1]" : "bg-white shadow-sm"
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#12332A]/50" />
        <input
          type="search"
          inputMode="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search family or member name"
          aria-label="Search family or member"
          className={`${field} pl-12`}
        />
      </div>

      {failed && (
        <p role="alert" className="rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">
          {failed} <button onClick={reloadAll} className="underline">Retry</button>
        </p>
      )}

      {tab === "families" && (
        <>
          {families.data && !filteredFamilies.length && (
            <p className="py-8 text-center text-[#12332A]/60">
              {famList.length ? "No families or members match." : "No families registered yet."}
            </p>
          )}
          <ul className="grid gap-3 lg:grid-cols-2">
            {filteredFamilies.map((f) => (
              <li key={f.id} className="rounded-2xl bg-white p-4 shadow-sm border border-[#0B4D3A]/5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-xl text-[#0B4D3A]" style={serif}>{f.familyName}</h2>
                    <p className="text-xs text-[#12332A]/70">
                      Registered: {f.registeredCount} · Present: {f.presentCount} · Absent: {f.absentCount}
                    </p>
                  </div>
                  <Chip tone={f.presentCount === f.registeredCount && f.registeredCount > 0 ? "good" : "warn"}>
                    {f.presentCount}/{f.registeredCount}
                  </Chip>
                </div>

                <ul className="space-y-1.5 border-t border-[#0B4D3A]/10 pt-2.5">
                  {f.members.map((m) => {
                    const present = m.attendanceStatus === "present";
                    return (
                      <li key={m.id} className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2 min-w-0">
                          {present ? (
                            <CheckCircle2 size={16} className="text-[#0B4D3A] shrink-0" />
                          ) : (
                            <Clock size={16} className="text-[#C9A961] shrink-0" />
                          )}
                          <span className={`truncate ${present ? "font-medium text-[#12332A]" : "text-[#12332A]/70"}`}>
                            {m.fullName}
                          </span>
                        </span>
                        <span className="text-xs text-[#12332A]/55 shrink-0 ml-2">
                          {present ? when(m.checkedInAt) : "Absent"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === "arrived" && (
        <>
          {attendance.data && !arrived.length && (
            <p className="py-8 text-center text-[#12332A]/60">
              {attendance.data.length ? "No arrived members match." : "Nobody has checked in yet."}
            </p>
          )}
          <ul className="grid gap-2 lg:grid-cols-2">
            {arrived.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{c.name}</p>
                  <p className="text-xs text-[#0B4D3A] font-medium">{c.familyName}</p>
                  <p className="text-xs text-[#12332A]/60">{when(c.checkedInAt)}{c.usher ? ` · by ${c.usher}` : ""}</p>
                </div>
                <button onClick={() => { setError(""); setUndo(c); }} className="min-h-[44px] shrink-0 px-2 text-sm text-[#8A1F1F]">
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === "absent" && (
        <>
          {families.data && !absentMembers.length && (
            <p className="py-8 text-center text-[#12332A]/60">
              {absentTotal ? "No absent members match." : "All registered family members have arrived."}
            </p>
          )}
          <ul className="grid gap-2 lg:grid-cols-2">
            {absentMembers.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.fullName}</p>
                  <p className="text-xs text-[#12332A]/60">{m.familyName}</p>
                </div>
                <Chip>Absent</Chip>
              </li>
            ))}
          </ul>
        </>
      )}

      {undo && (
        <Sheet title="Undo check-in" onClose={() => setUndo(null)}>
          <p className="text-[#12332A]/80">
            Undo the check-in for <strong>{undo.name}</strong> ({undo.familyName})? They will show as absent and can be checked in again.
          </p>
          {error && <p role="alert" className="mt-3 rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">{error}</p>}
          <div className="mt-5 space-y-3">
            <button onClick={confirmUndo} disabled={busy} className={`${btn} bg-[#8A1F1F] text-white disabled:opacity-60`}>
              {busy ? "Undoing..." : "Undo check-in"}
            </button>
            <button onClick={() => setUndo(null)} className={`${btn} text-[#0B4D3A]`}>
              Keep check-in
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
