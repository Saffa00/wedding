import { useMemo, useState } from "react";
import { LayoutGrid, Plus, Search, Trash2, Users } from "lucide-react";
import { api } from "../../lib/api";
import { useLive } from "../usher/Home";
import Sheet from "../../components/Sheet";
import Chip from "../../components/Chip";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 600 };
const field = "w-full min-h-[48px] rounded-2xl border border-[#0B4D3A]/20 bg-white px-4 text-sm focus:outline-none focus:ring-2 focus:ring-[#C9A961]";
const btn = "w-full min-h-[48px] rounded-2xl font-medium active:scale-[0.98] transition-transform motion-reduce:transition-none flex items-center justify-center gap-2";

function TableModal({ table, onClose, onSaved }) {
  const [f, setF] = useState({
    number: table?.number ?? "",
    capacity: table?.capacity ?? 10,
    label: table?.label ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(table ? `/api/tables/${table.id}` : "/api/tables", {
        method: table ? "PATCH" : "POST",
        body: { number: Number(f.number), capacity: Number(f.capacity), label: f.label },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/tables/${table.id}`, { method: "DELETE" });
      onSaved();
    } catch (err) {
      setError(err.message);
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  if (confirmDelete) {
    return (
      <Sheet title="Delete table" onClose={onClose}>
        <p className="text-sm text-[#12332A]/80">
          Delete <strong>Table {table.number}</strong>? Any families assigned here will become unassigned. Their QR codes remain active.
        </p>
        {error && <p role="alert" className="mt-3 rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">{error}</p>}
        <div className="mt-5 space-y-2.5">
          <button onClick={remove} disabled={busy} className={`${btn} bg-[#8A1F1F] text-white disabled:opacity-60`}>
            {busy ? "Deleting..." : "Delete table"}
          </button>
          <button onClick={() => setConfirmDelete(false)} className={`${btn} text-[#0B4D3A]`}>
            Keep table
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={table ? `Edit Table ${table.number}` : "Create Table"} onClose={onClose}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="ta-num" className="mb-1 block text-xs font-medium">Table number</label>
            <input id="ta-num" type="number" inputMode="numeric" min="1" value={f.number} onChange={set("number")} className={field} />
          </div>
          <div>
            <label htmlFor="ta-cap" className="mb-1 block text-xs font-medium">Capacity (seats)</label>
            <input id="ta-cap" type="number" inputMode="numeric" min="1" value={f.capacity} onChange={set("capacity")} className={field} />
          </div>
        </div>
        <div>
          <label htmlFor="ta-label" className="mb-1 block text-xs font-medium">Label (optional)</label>
          <input id="ta-label" value={f.label} onChange={set("label")} placeholder="e.g. VIP, Family, Friends" className={field} />
        </div>
        {error && <p role="alert" className="rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">{error}</p>}
        <button type="submit" disabled={busy || !f.number || !f.capacity} className={`${btn} bg-[#0B4D3A] text-[#FBF8F1] disabled:opacity-50`}>
          {busy ? "Saving..." : table ? "Save changes" : "Create table"}
        </button>
        {table && (
          <button type="button" onClick={() => setConfirmDelete(true)} className={`${btn} text-[#8A1F1F]`}>
            <Trash2 size={16} /> Delete table
          </button>
        )}
      </form>
    </Sheet>
  );
}

export default function TableAllocation() {
  const families = useLive("/api/families", 30000);
  const tables = useLive("/api/tables", 30000);

  const [familyQ, setFamilyQ] = useState("");
  const [selectedFamilyId, setSelectedFamilyId] = useState("");
  const [selectedTableId, setSelectedTableId] = useState("");
  const [manageTableId, setManageTableId] = useState("");
  const [tableModal, setTableModal] = useState(null); // null | "new" | table
  const [deleteTableTarget, setDeleteTableTarget] = useState(null);
  const [overridePrompt, setOverridePrompt] = useState(null); // { payload, message }
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const fList = families.data ?? [];
  const tList = tables.data ?? [];

  const stats = useMemo(() => {
    let totalGuests = 0;
    let allocatedGuests = 0;
    for (const f of fList) {
      totalGuests += f.registeredCount;
      for (const m of f.members) {
        if (m.tableId) allocatedGuests += 1;
      }
    }
    const unassignedGuests = totalGuests - allocatedGuests;
    const totalTables = tList.length;
    const fullTables = tList.filter((t) => t.seated >= t.capacity).length;
    const totalCapacity = tList.reduce((n, t) => n + t.capacity, 0);
    const totalSeated = tList.reduce((n, t) => n + t.seated, 0);
    const availableSeats = Math.max(0, totalCapacity - totalSeated);
    return { totalGuests, allocatedGuests, unassignedGuests, totalTables, fullTables, availableSeats };
  }, [fList, tList]);

  const filteredFamilies = useMemo(() => {
    const needle = familyQ.trim().toLowerCase();
    if (!needle) return fList;
    return fList.filter(
      (f) =>
        f.familyName.toLowerCase().includes(needle) ||
        (f.qrToken || "").toLowerCase().includes(needle) ||
        (f.tableNumber || "").toLowerCase().includes(needle) ||
        f.members.some((m) => m.fullName.toLowerCase().includes(needle))
    );
  }, [fList, familyQ]);

  const activeFamily = useMemo(
    () => fList.find((f) => f.id === selectedFamilyId) || null,
    [fList, selectedFamilyId]
  );

  const managedTable = useMemo(
    () => tList.find((t) => t.id === manageTableId) || null,
    [tList, manageTableId]
  );

  const reloadAll = () => {
    families.reload();
    tables.reload();
  };

  const runAssign = async (payload) => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const res = await api("/api/table-allocations/assign", {
        method: "POST",
        body: payload,
      });
      setOverridePrompt(null);
      setMsg(res.tableNumber ? `Family assigned to Table ${res.tableNumber}. Existing QR code remains active.` : "Table assignment removed.");
      reloadAll();
    } catch (err) {
      if (err.status === 409 && err.body?.requiresOverride) {
        setOverridePrompt({ payload, message: err.message });
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const createMichelleTables = async () => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const existingNums = new Set(tList.map((t) => Number(t.number)));
      let created = 0;
      for (let num = 15; num <= 23; num++) {
        if (existingNums.has(num)) continue;
        await api("/api/tables", {
          method: "POST",
          body: { number: num, capacity: 10, label: "Michelle's Guest List" },
        });
        created += 1;
      }
      setMsg(
        created
          ? `Created ${created} table${created === 1 ? "" : "s"} (Tables 15–23 for Michelle's Guest List).`
          : "Tables 15–23 already exist."
      );
      reloadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const autoAllocateRange = async ({ startNum, endNum, label, matchRegex }) => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const existingByNum = new Map(tList.map((t) => [Number(t.number), t]));
      for (let num = startNum; num <= endNum; num++) {
        if (!existingByNum.has(num)) {
          const created = await api("/api/tables", {
            method: "POST",
            body: { number: num, capacity: 10, label },
          });
          existingByNum.set(num, created);
        }
      }

      const freshTables = await api("/api/tables");
      const targetTables = freshTables
        .filter((t) => Number(t.number) >= startNum && Number(t.number) <= endNum)
        .sort((a, b) => Number(a.number) - Number(b.number));

      const remaining = new Map(
        targetTables.map((t) => [t.id, Math.max(0, t.capacity - t.seated)])
      );

      const unassigned = fList.filter((f) => !f.tableId);
      const matched = matchRegex ? unassigned.filter((f) => matchRegex.test(f.familyName)) : [];
      const queue = matched.length ? matched : unassigned;

      if (!queue.length) {
        setMsg("All families already have table assignments.");
        reloadAll();
        return;
      }

      let assignedCount = 0;
      for (const fam of queue) {
        const needed = Math.max(1, fam.registeredCount);
        const fitTable = targetTables.find((t) => (remaining.get(t.id) ?? 0) >= needed);
        if (!fitTable) continue;
        await api("/api/table-allocations/assign", {
          method: "POST",
          body: { familyId: fam.id, tableId: fitTable.id },
        });
        remaining.set(fitTable.id, (remaining.get(fitTable.id) ?? 0) - needed);
        assignedCount += 1;
      }

      setMsg(
        assignedCount
          ? `Allocated ${assignedCount} famil${assignedCount === 1 ? "y" : "ies"} across Tables ${startNum}–${endNum} (10 seats per table).`
          : `Tables ${startNum}–${endNum} do not have enough open seats for the remaining families.`
      );
      reloadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteTableDirect = async () => {
    if (!deleteTableTarget) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await api(`/api/tables/${deleteTableTarget.id}`, { method: "DELETE" });
      setMsg(`Table ${deleteTableTarget.number} deleted. Existing QR codes remain active.`);
      setDeleteTableTarget(null);
      reloadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const failed = families.error || tables.error;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-4xl text-[#0B4D3A]" style={serif}>Table Allocation</h1>
          <p className="text-sm text-[#12332A]/70">
            Assign table numbers by family. Existing QR codes update automatically.
          </p>
        </div>
        <button
          onClick={() => setTableModal("new")}
          className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#0B4D3A] px-4 text-sm font-medium text-[#FBF8F1] shadow-sm"
        >
          <Plus size={18} /> Add Table
        </button>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          ["Registered", stats.totalGuests],
          ["Tables", stats.totalTables],
          ["Allocated", stats.allocatedGuests],
          ["Unassigned", stats.unassignedGuests],
          ["Full Tables", stats.fullTables],
          ["Open Seats", stats.availableSeats],
        ].map(([label, val]) => (
          <div key={label} className="rounded-2xl bg-white p-3.5 shadow-sm border border-[#0B4D3A]/5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#12332A]/60">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-[#0B4D3A]" style={serif}>{val}</p>
          </div>
        ))}
      </div>

      {failed && <p role="alert" className="rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">{failed}</p>}
      {error && <p role="alert" className="rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">{error}</p>}
      {msg && <p role="status" className="rounded-xl bg-[#0B4D3A]/10 px-4 py-3 text-sm text-[#0B4D3A] font-medium">{msg}</p>}

      {/* Table Management Overview (Dropdown) */}
      <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#0B4D3A]/5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-2xl text-[#0B4D3A] flex items-center gap-2" style={serif}>
            <LayoutGrid size={20} className="text-[#C9A961]" /> Tables ({tList.length})
          </h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={createMichelleTables}
              className="text-xs font-semibold text-[#6B4E00] underline disabled:opacity-50"
            >
              + Michelle's Tables (15–23)
            </button>
            <button onClick={() => setTableModal("new")} className="text-xs font-semibold text-[#0B4D3A] underline">
              + New Table
            </button>
          </div>
        </div>

        {tList.length ? (
          <div className="space-y-3">
            <select
              value={manageTableId}
              onChange={(e) => setManageTableId(e.target.value)}
              aria-label="Select a table to manage"
              className={field}
            >
              <option value="">-- Select a table to view, edit, or delete ({tList.length}) --</option>
              {tList.map((t) => {
                const full = t.seated >= t.capacity;
                return (
                  <option key={t.id} value={t.id}>
                    Table {t.number}{t.label ? ` · ${t.label}` : ""} — {t.seated}/{t.capacity} seats{full ? " (Full)" : ""}
                  </option>
                );
              })}
            </select>

            {managedTable && (() => {
              const full = managedTable.seated >= managedTable.capacity;
              const ratio = Math.min(100, Math.round((managedTable.seated / managedTable.capacity) * 100));
              return (
                <div className="rounded-2xl bg-[#FBF8F1] p-4 border border-[#0B4D3A]/10 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0B4D3A]">
                      Table {managedTable.number}{managedTable.label ? ` · ${managedTable.label}` : ""}
                    </span>
                    <Chip tone={full ? "bad" : "good"}>
                      {managedTable.seated}/{managedTable.capacity}{full ? " Full" : ""}
                    </Chip>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0B4D3A]/10">
                    <div className={`h-full rounded-full ${full ? "bg-[#8A1F1F]" : "bg-[#0B4D3A]"}`} style={{ width: `${ratio}%` }} />
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setTableModal(managedTable)}
                      className="flex-1 min-h-[42px] rounded-xl border border-[#0B4D3A]/20 bg-white text-xs font-semibold text-[#0B4D3A]"
                    >
                      Edit Table
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTableTarget(managedTable)}
                      className="min-h-[42px] px-4 rounded-xl bg-[#FBEAEA] text-xs font-semibold text-[#8A1F1F] flex items-center gap-1.5"
                    >
                      <Trash2 size={15} /> Delete
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        ) : (
          <p className="text-sm text-[#12332A]/60 py-4 text-center">
            No tables created yet. Tap <strong>Add Table</strong> to set up reception tables.
          </p>
        )}
      </section>

      {/* Family Table Allocation (Dropdown) */}
      <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#0B4D3A]/5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl text-[#0B4D3A] flex items-center gap-2" style={serif}>
            <Users size={20} className="text-[#C9A961]" /> Assign Family to Table
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => autoAllocateRange({ startNum: 15, endNum: 23, label: "Michelle's Guest List", matchRegex: /michelle/i })}
              className="text-xs font-semibold text-[#0B4D3A] underline disabled:opacity-50"
            >
              Auto-Allocate Tables 15–23 (10/table)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => autoAllocateRange({ startNum: 26, endNum: 27, label: "Bride's Guest List", matchRegex: /bride/i })}
              className="text-xs font-semibold text-[#6B4E00] underline disabled:opacity-50"
            >
              Auto-Allocate Bride Tables 26–27 (10/table)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => autoAllocateRange({ startNum: 28, endNum: 29, label: "Dad's Guest List", matchRegex: /dad/i })}
              className="text-xs font-semibold text-[#0B4D3A] underline disabled:opacity-50"
            >
              Auto-Allocate Dad's Tables 28–29 (10/table)
            </button>
            <span className="text-xs text-[#12332A]/60">{fList.length} families</span>
          </div>
        </div>

        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#12332A]/50" />
          <input
            type="search"
            value={familyQ}
            onChange={(e) => setFamilyQ(e.target.value)}
            placeholder="Filter families by name, member, or QR ID..."
            className={`${field} pl-11`}
          />
        </div>

        <div className="space-y-3">
          <div>
            <label htmlFor="select-family" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#12332A]/65">
              1. Choose Family
            </label>
            <select
              id="select-family"
              value={selectedFamilyId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedFamilyId(id);
                const fam = fList.find((x) => x.id === id);
                setSelectedTableId(fam?.tableId || "");
              }}
              className={field}
            >
              <option value="">-- Select a family ({filteredFamilies.length}) --</option>
              {filteredFamilies.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.familyName} ({f.registeredCount} {f.registeredCount === 1 ? "member" : "members"}) — {f.tableNumber ? `Table ${f.tableNumber}` : "Unassigned"}
                </option>
              ))}
            </select>
          </div>

          {activeFamily && (
            <div className="rounded-2xl bg-[#FBF8F1] p-3.5 border border-[#0B4D3A]/10 space-y-1">
              <p className="text-sm font-semibold text-[#0B4D3A]">{activeFamily.familyName}</p>
              <p className="text-xs text-[#12332A]/70">
                {activeFamily.registeredCount} {activeFamily.registeredCount === 1 ? "member" : "members"} ·{" "}
                {activeFamily.tableNumber ? `Currently Table ${activeFamily.tableNumber}` : "Not yet assigned"}
              </p>
              <p className="text-[11px] text-[#12332A]/55">
                {activeFamily.members.map((m) => m.fullName).join(", ")}
              </p>
            </div>
          )}

          <div>
            <label htmlFor="select-table" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#12332A]/65">
              2. Choose Table
            </label>
            <select
              id="select-table"
              value={selectedTableId}
              disabled={!selectedFamilyId || !tList.length}
              onChange={(e) => setSelectedTableId(e.target.value)}
              className={field}
            >
              <option value="">{tList.length ? "-- Unassigned (No Table) --" : "Create a table first"}</option>
              {tList.map((t) => (
                <option key={t.id} value={t.id}>
                  Table {t.number}{t.label ? ` (${t.label})` : ""} — {t.seated}/{t.capacity} seats
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={busy || !selectedFamilyId}
            onClick={() => runAssign({ familyId: selectedFamilyId, tableId: selectedTableId || null })}
            className={`${btn} bg-[#0B4D3A] text-[#FBF8F1] disabled:opacity-50 shadow-sm`}
          >
            {busy ? "Saving..." : selectedTableId ? "Assign Family to Table" : "Remove Table Assignment"}
          </button>
        </div>
      </section>

      {tableModal && (
        <TableModal
          table={tableModal === "new" ? null : tableModal}
          onClose={() => setTableModal(null)}
          onSaved={() => {
            setTableModal(null);
            reloadAll();
          }}
        />
      )}

      {deleteTableTarget && (
        <Sheet title={`Delete Table ${deleteTableTarget.number}`} onClose={() => setDeleteTableTarget(null)}>
          <p className="text-sm text-[#12332A]/80">
            Delete <strong>Table {deleteTableTarget.number}</strong>? Any families assigned to this table will become unassigned. Existing QR codes remain active.
          </p>
          <div className="mt-5 space-y-2.5">
            <button onClick={deleteTableDirect} disabled={busy} className={`${btn} bg-[#8A1F1F] text-white disabled:opacity-60`}>
              {busy ? "Deleting..." : "Delete Table"}
            </button>
            <button onClick={() => setDeleteTableTarget(null)} className={`${btn} border border-[#0B4D3A]/20 text-[#0B4D3A]`}>
              Cancel
            </button>
          </div>
        </Sheet>
      )}

      {overridePrompt && (
        <Sheet title="Table Capacity Reached" onClose={() => setOverridePrompt(null)}>
          <p className="text-sm text-[#12332A]/80">{overridePrompt.message}</p>
          <p className="mt-2 text-xs text-[#12332A]/60">
            As an administrator, you can override the table capacity limit or choose another table.
          </p>
          <div className="mt-5 space-y-2.5">
            <button
              onClick={() => runAssign({ ...overridePrompt.payload, overrideCapacity: true })}
              disabled={busy}
              className={`${btn} bg-[#0B4D3A] text-[#FBF8F1]`}
            >
              Override Capacity &amp; Assign
            </button>
            <button onClick={() => setOverridePrompt(null)} className={`${btn} border border-[#0B4D3A]/20 text-[#0B4D3A]`}>
              Cancel
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
