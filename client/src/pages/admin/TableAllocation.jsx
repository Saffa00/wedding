import { useMemo, useState } from "react";
import { CheckSquare, LayoutGrid, Plus, Search, Square, Trash2, Users } from "lucide-react";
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
          Delete <strong>Table {table.number}</strong>? Any guests assigned here will become unassigned. Their QR codes remain active.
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

  const [q, setQ] = useState("");
  const [familyQ, setFamilyQ] = useState("");
  const [filter, setFilter] = useState("all"); // all | allocated | unassigned
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkTableId, setBulkTableId] = useState("");
  const [tableModal, setTableModal] = useState(null); // null | "new" | table
  const [overridePrompt, setOverridePrompt] = useState(null); // { payload, message }
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const fList = families.data ?? [];
  const tList = tables.data ?? [];

  const allGuests = useMemo(() => {
    const rows = [];
    for (const f of fList) {
      for (const m of f.members) {
        rows.push({
          ...m,
          familyId: f.id,
          familyName: f.familyName,
          qrToken: f.qrToken || "",
        });
      }
    }
    return rows;
  }, [fList]);

  const stats = useMemo(() => {
    const totalGuests = allGuests.length;
    const allocatedGuests = allGuests.filter((g) => g.tableId).length;
    const unassignedGuests = totalGuests - allocatedGuests;
    const totalTables = tList.length;
    const fullTables = tList.filter((t) => t.seated >= t.capacity).length;
    const totalCapacity = tList.reduce((n, t) => n + t.capacity, 0);
    const totalSeated = tList.reduce((n, t) => n + t.seated, 0);
    const availableSeats = Math.max(0, totalCapacity - totalSeated);
    return { totalGuests, allocatedGuests, unassignedGuests, totalTables, fullTables, availableSeats };
  }, [allGuests, tList]);

  const filteredFamilies = useMemo(() => {
    const needle = familyQ.trim().toLowerCase();
    if (!needle) return fList;
    return fList.filter(
      (f) =>
        f.familyName.toLowerCase().includes(needle) ||
        (f.tableNumber || "").toLowerCase().includes(needle) ||
        f.members.some((m) => m.fullName.toLowerCase().includes(needle))
    );
  }, [fList, familyQ]);

  const filteredGuests = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return allGuests.filter((g) => {
      if (filter === "allocated" && !g.tableId) return false;
      if (filter === "unassigned" && g.tableId) return false;
      if (!needle) return true;
      return (
        g.fullName.toLowerCase().includes(needle) ||
        g.familyName.toLowerCase().includes(needle) ||
        g.qrToken.toLowerCase().includes(needle) ||
        (g.tableNumber || "").toLowerCase().includes(needle)
      );
    });
  }, [allGuests, filter, q]);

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
      setSelectedIds([]);
      setBulkTableId("");
      setMsg(res.tableNumber ? `Assigned to Table ${res.tableNumber}. Existing QR codes remain active.` : "Table assignment removed.");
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

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const failed = families.error || tables.error;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-4xl text-[#0B4D3A]" style={serif}>Table Allocation</h1>
          <p className="text-sm text-[#12332A]/70">
            Assign tables to existing guests and families. Existing QR codes update automatically.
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

      {/* Table Management Overview */}
      <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#0B4D3A]/5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl text-[#0B4D3A] flex items-center gap-2" style={serif}>
            <LayoutGrid size={20} className="text-[#C9A961]" /> Tables ({tList.length})
          </h2>
          <button onClick={() => setTableModal("new")} className="text-xs font-semibold text-[#0B4D3A] underline">
            + New Table
          </button>
        </div>

        {tList.length ? (
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {tList.map((t) => {
              const full = t.seated >= t.capacity;
              const ratio = Math.min(100, Math.round((t.seated / t.capacity) * 100));
              return (
                <li key={t.id}>
                  <button
                    onClick={() => setTableModal(t)}
                    className="w-full rounded-2xl bg-[#FBF8F1] p-3.5 text-left border border-[#0B4D3A]/10 hover:border-[#C9A961] transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0B4D3A]">
                        Table {t.number}{t.label ? ` · ${t.label}` : ""}
                      </span>
                      <Chip tone={full ? "bad" : "good"}>
                        {t.seated}/{t.capacity}{full ? " Full" : ""}
                      </Chip>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0B4D3A]/10">
                      <div className={`h-full rounded-full ${full ? "bg-[#8A1F1F]" : "bg-[#0B4D3A]"}`} style={{ width: `${ratio}%` }} />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-[#12332A]/60 py-4 text-center">
            No tables created yet. Tap <strong>Add Table</strong> to set up reception tables.
          </p>
        )}
      </section>

      {/* Bulk Assignment Bar */}
      {selectedIds.length > 0 && (
        <div className="sticky top-2 z-20 rounded-2xl bg-[#0B4D3A] p-3.5 text-[#FBF8F1] shadow-lg flex flex-wrap items-center gap-2.5">
          <span className="text-sm font-semibold">{selectedIds.length} selected</span>
          <select
            value={bulkTableId}
            onChange={(e) => setBulkTableId(e.target.value)}
            aria-label="Choose table for selected guests"
            className="flex-1 min-w-[160px] min-h-[42px] rounded-xl bg-white px-3 text-sm text-[#12332A]"
          >
            <option value="">Remove table assignment</option>
            {tList.map((t) => (
              <option key={t.id} value={t.id}>
                Table {t.number}{t.label ? ` (${t.label})` : ""} — {t.seated}/{t.capacity}
              </option>
            ))}
          </select>
          <button
            onClick={() => runAssign({ memberIds: selectedIds, tableId: bulkTableId || null })}
            disabled={busy}
            className="min-h-[42px] rounded-xl bg-[#C9A961] px-4 text-sm font-semibold text-[#12332A] disabled:opacity-50"
          >
            Apply
          </button>
          <button
            onClick={() => setSelectedIds([])}
            className="min-h-[42px] px-2 text-xs text-white/80 underline"
          >
            Clear
          </button>
        </div>
      )}

      {/* Search & Filter Guests */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl text-[#0B4D3A] flex items-center gap-2" style={serif}>
            <Users size={20} className="text-[#C9A961]" /> Guests ({filteredGuests.length})
          </h2>
          <div className="flex gap-1.5">
            {[
              ["all", "All"],
              ["allocated", "Allocated"],
              ["unassigned", "Unassigned"],
            ].map(([v, l]) => (
              <button
                key={v}
                onClick={() => setFilter(v)}
                className={`min-h-[38px] rounded-full px-3.5 text-xs font-medium ${
                  filter === v ? "bg-[#0B4D3A] text-[#FBF8F1]" : "bg-white shadow-sm"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#12332A]/50" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by guest name, family name, QR ID, or table..."
            className={`${field} pl-11`}
          />
        </div>

        {/* Search & assign entire family to a table with capacity */}
        {fList.length > 0 && (
          <div className="rounded-3xl bg-white p-4 shadow-sm border border-[#0B4D3A]/5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-[#0B4D3A]" style={serif}>
                Assign Family to Table ({filteredFamilies.length})
              </h3>
            </div>
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#12332A]/50" />
              <input
                type="search"
                value={familyQ}
                onChange={(e) => setFamilyQ(e.target.value)}
                placeholder="Search family name to assign table..."
                className={`${field} pl-10`}
              />
            </div>
            <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {filteredFamilies.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FBF8F1] p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#0B4D3A] truncate">{f.familyName}</p>
                    <p className="text-xs text-[#12332A]/65">
                      {f.registeredCount} {f.registeredCount === 1 ? "member" : "members"}
                      {f.tableNumber ? ` · Table ${f.tableNumber}` : " · No table"}
                    </p>
                  </div>
                  <select
                    value={f.tableId || ""}
                    disabled={busy || !tList.length}
                    onChange={(e) => runAssign({ familyId: f.id, tableId: e.target.value || null })}
                    aria-label={`Assign ${f.familyName} to table`}
                    className="min-h-[42px] rounded-xl border border-[#0B4D3A]/20 bg-white px-3 text-xs font-medium text-[#0B4D3A]"
                  >
                    <option value="">{tList.length ? "No table" : "Create a table first"}</option>
                    {tList.map((t) => (
                      <option key={t.id} value={t.id}>
                        Table {t.number}{t.label ? ` (${t.label})` : ""} — {t.seated}/{t.capacity} seats
                      </option>
                    ))}
                  </select>
                </li>
              ))}
              {!filteredFamilies.length && (
                <li className="py-4 text-center text-xs text-[#12332A]/60">No families match "{familyQ}".</li>
              )}
            </ul>
          </div>
        )}

        {/* Guest list */}
        <ul className="grid gap-2 lg:grid-cols-2">
          {filteredGuests.map((g) => {
            const checked = selectedIds.includes(g.id);
            return (
              <li key={g.id} className="rounded-2xl bg-white p-3.5 shadow-sm border border-[#0B4D3A]/5 flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleSelect(g.id)}
                  aria-label={`Select ${g.fullName}`}
                  className="text-[#0B4D3A] shrink-0"
                >
                  {checked ? <CheckSquare size={20} /> : <Square size={20} className="text-[#12332A]/35" />}
                </button>

                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[#12332A] truncate">{g.fullName}</p>
                  <p className="text-xs text-[#12332A]/60 truncate">
                    {g.familyName} · QR: {g.qrToken.slice(0, 8)}…
                  </p>
                </div>

                <select
                  value={g.tableId || ""}
                  disabled={busy}
                  onChange={(e) => runAssign({ memberIds: [g.id], tableId: e.target.value || null })}
                  aria-label={`Table for ${g.fullName}`}
                  className="min-h-[40px] max-w-[150px] rounded-xl border border-[#0B4D3A]/20 bg-[#FBF8F1] px-2.5 text-xs font-medium text-[#0B4D3A]"
                >
                  <option value="">Unassigned</option>
                  {tList.map((t) => (
                    <option key={t.id} value={t.id}>
                      Table {t.number} ({t.seated}/{t.capacity})
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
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
