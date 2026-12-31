import { useMemo } from "react";
import { Download } from "lucide-react";
import { useLive } from "../usher/Home";
import { downloadCsv, toCsv } from "../../lib/csv";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 600 };
const card = "rounded-3xl bg-white p-5 shadow-sm";
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const stamp = () => new Date().toISOString().slice(0, 10);
const hourLabel = (h) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });

function Bar({ value, total, tone = "#0B4D3A" }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-[#0B4D3A]/10" role="progressbar" aria-valuenow={pct(value, total)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full" style={{ width: `${pct(value, total)}%`, background: tone }} />
    </div>
  );
}

export default function Reports() {
  const families = useLive("/api/families", 30000);
  const attendance = useLive("/api/attendance", 30000);

  const fList = families.data ?? [];
  const totalMembers = useMemo(() => fList.reduce((n, f) => n + f.registeredCount, 0), [fList]);
  const arrived = useMemo(() => fList.reduce((n, f) => n + f.presentCount, 0), [fList]);

  const byHour = useMemo(() => {
    const counts = {};
    (attendance.data ?? []).forEach((c) => {
      const h = new Date(c.checkedInAt).getHours();
      counts[h] = (counts[h] ?? 0) + 1;
    });
    return Object.entries(counts).map(([h, n]) => ({ h: Number(h), n })).sort((a, b) => a.h - b.h);
  }, [attendance.data]);
  const peak = Math.max(1, ...byHour.map((x) => x.n));

  const exportFamilies = () => downloadCsv(`berchelle-reception-families-${stamp()}.csv`, toCsv(fList, [
    { label: "Family Name", value: (f) => f.familyName },
    { label: "Table Number", value: (f) => f.tableNumber || "" },
    { label: "Registered Members", value: (f) => f.registeredCount },
    { label: "Present", value: (f) => f.presentCount },
    { label: "Absent", value: (f) => f.absentCount },
    { label: "QR Status", value: (f) => f.qrStatus },
  ]));

  const exportMembers = () => {
    const rows = [];
    for (const f of fList) {
      for (const m of f.members) {
        rows.push({
          familyName: f.familyName,
          fullName: m.fullName,
          status: m.attendanceStatus === "present" ? "Present" : "Absent",
          checkedInAt: m.checkedInAt ?? "",
          checkedInBy: m.checkedInBy ?? "",
        });
      }
    }
    downloadCsv(`berchelle-reception-attendance-${stamp()}.csv`, toCsv(rows, [
      { label: "Family Name", value: (r) => r.familyName },
      { label: "Member Name", value: (r) => r.fullName },
      { label: "Attendance Status", value: (r) => r.status },
      { label: "Checked In At", value: (r) => r.checkedInAt },
      { label: "Checked In By", value: (r) => r.checkedInBy },
    ]));
  };

  const failed = families.error || attendance.error;
  const btn = "flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#C9A961] font-medium text-[#0B4D3A] disabled:opacity-50";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl text-[#0B4D3A]" style={serif}>Reception Reports</h1>
        <p className="text-sm text-[#12332A]/70">Berchelle Reception family &amp; individual attendance reports.</p>
      </div>

      {failed && <p role="alert" className="rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">{failed}</p>}
      {families.data && !fList.length && <p className={`${card} text-center text-[#12332A]/70`}>There are no registered families yet.</p>}

      {fList.length > 0 && (
        <>
          <section className={card} aria-label="Overall attendance">
            <p className="text-[#12332A]/70">Overall reception attendance</p>
            <p className="text-5xl text-[#0B4D3A]" style={serif}>
              {pct(arrived, totalMembers)}%
              <span className="text-2xl text-[#12332A]/50"> {arrived} of {totalMembers}</span>
            </p>
            <div className="mt-3"><Bar value={arrived} total={totalMembers} tone="#C9A961" /></div>
          </section>

          <section aria-label="Attendance by family">
            <h2 className="mb-2 text-2xl text-[#0B4D3A]" style={serif}>By family</h2>
            <ul className="grid gap-2 lg:grid-cols-2">
              {fList.map((f) => (
                <li key={f.id} className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span className="font-medium text-[#0B4D3A]">{f.familyName}</span>
                    <span className="text-[#12332A]/70">{f.presentCount} of {f.registeredCount} present</span>
                  </div>
                  <Bar value={f.presentCount} total={f.registeredCount} />
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Arrivals by hour">
            <h2 className="mb-2 text-2xl text-[#0B4D3A]" style={serif}>Arrivals by hour</h2>
            <div className={card}>
              {byHour.length ? (
                <ul className="space-y-2">
                  {byHour.map(({ h, n }) => (
                    <li key={h} className="flex items-center gap-3 text-sm">
                      <span className="w-14 shrink-0 text-[#12332A]/70">{hourLabel(h)}</span>
                      <div className="h-3 flex-1 overflow-hidden rounded-full bg-[#0B4D3A]/10"><div className="h-full rounded-full bg-[#0B4D3A]" style={{ width: `${(n / peak) * 100}%` }} /></div>
                      <span className="w-8 shrink-0 text-right font-medium">{n}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-[#12332A]/60">No arrivals yet.</p>}
            </div>
          </section>
        </>
      )}

      <section className={`${card} space-y-3`} aria-label="Exports">
        <h2 className="text-2xl text-[#0B4D3A]" style={serif}>Export</h2>
        <button onClick={exportFamilies} disabled={!fList.length} className={btn}><Download size={20} />Family summary (CSV)</button>
        <button onClick={exportMembers} disabled={!totalMembers} className={btn}><Download size={20} />Individual attendance (CSV)</button>
      </section>
    </div>
  );
}
