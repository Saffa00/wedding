import { useMemo, useRef, useState } from "react";
import { FileSpreadsheet, Plus, QrCode, Search, Trash2, Upload, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Sheet from "../../components/Sheet";
import Chip from "../../components/Chip";
import { api } from "../../lib/api";
import { parseGuestFile, parseTextLinesToFamilies } from "../../lib/importGuests";
import { useLive } from "../usher/Home";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 600 };
const field = "w-full min-h-[52px] rounded-2xl border border-[#0B4D3A]/20 bg-white px-4 text-base focus:outline-none focus:ring-2 focus:ring-[#C9A961]";
const btn = "w-full min-h-[52px] rounded-2xl font-medium active:scale-[0.98] transition-transform motion-reduce:transition-none";

function FamilySheet({ family, onClose, onSaved }) {
  const [familyName, setFamilyName] = useState(family?.familyName ?? "");
  const [tableNumber, setTableNumber] = useState(family?.tableNumber ?? "");
  const [members, setMembers] = useState(
    family?.members?.length
      ? family.members.map((m) => ({
          id: m.id,
          fullName: m.fullName,
          attendanceStatus: m.attendanceStatus,
        }))
      : [{ id: null, fullName: "", attendanceStatus: "absent" }]
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const updateMember = (idx, value) => {
    setMembers((prev) => prev.map((m, i) => (i === idx ? { ...m, fullName: value } : m)));
  };

  const addMemberRow = () => {
    setMembers((prev) => [...prev, { id: null, fullName: "", attendanceStatus: "absent" }]);
  };

  const removeMemberRow = (idx) => {
    setMembers((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const validMembers = members.filter((m) => m.fullName.trim().length > 0);

  const save = async (e) => {
    e.preventDefault();
    if (!familyName.trim()) return setError("Enter a family or household name.");
    if (!validMembers.length) return setError("Add at least one family member.");
    setBusy(true);
    setError("");
    try {
      const saved = await api(family ? `/api/families/${family.id}` : "/api/families", {
        method: family ? "PATCH" : "POST",
        body: {
          familyName: familyName.trim(),
          tableNumber: tableNumber.trim() || null,
          members: validMembers.map((m) => ({ id: m.id, fullName: m.fullName.trim() })),
        },
      });
      onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const removeFamily = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/families/${family.id}`, { method: "DELETE" });
      onSaved(null);
    } catch (err) {
      setError(err.message);
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  if (confirmDelete) {
    return (
      <Sheet title="Delete family" onClose={onClose}>
        <p className="text-[#12332A]/80">
          Delete <strong>{family.familyName}</strong> and all {family.registeredCount} registered members? Their family QR code will stop working immediately. This cannot be undone.
        </p>
        <div className="mt-5 space-y-3">
          <button onClick={removeFamily} disabled={busy} className={`${btn} bg-[#8A1F1F] text-white disabled:opacity-60`}>
            {busy ? "Deleting..." : "Delete family"}
          </button>
          <button onClick={() => setConfirmDelete(false)} className={`${btn} text-[#0B4D3A]`}>
            Keep family
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={family ? "Edit family" : "Register family"} onClose={onClose}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="fam-name" className="mb-1.5 block text-sm font-medium">
              Family / Household name
            </label>
            <input
              id="fam-name"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              placeholder="e.g. KOSIA FAMILY"
              autoComplete="off"
              autoCapitalize="words"
              className={field}
            />
          </div>
          <div>
            <label htmlFor="fam-table" className="mb-1.5 block text-sm font-medium">
              Table number
            </label>
            <input
              id="fam-table"
              value={tableNumber}
              onChange={(e) => setTableNumber(e.target.value)}
              placeholder="e.g. 5 or VIP"
              autoComplete="off"
              className={field}
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">
              Family members ({validMembers.length})
            </span>
            <button
              type="button"
              onClick={addMemberRow}
              className="inline-flex items-center gap-1 rounded-xl bg-[#0B4D3A]/10 px-3 py-1.5 text-xs font-semibold text-[#0B4D3A]"
            >
              <Plus size={14} /> Add member
            </button>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {members.map((m, idx) => {
              const isPresent = m.attendanceStatus === "present";
              return (
                <div key={m.id || `row-${idx}`} className="flex items-center gap-2">
                  <span className="w-6 shrink-0 text-center text-xs font-semibold text-[#12332A]/50">
                    {idx + 1}.
                  </span>
                  <input
                    value={m.fullName}
                    onChange={(e) => updateMember(idx, e.target.value)}
                    placeholder={`Member ${idx + 1} full name`}
                    aria-label={`Member ${idx + 1} full name`}
                    autoComplete="off"
                    autoCapitalize="words"
                    className={field}
                  />
                  {members.length > 1 && !isPresent && (
                    <button
                      type="button"
                      onClick={() => removeMemberRow(idx)}
                      aria-label={`Remove member ${idx + 1}`}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#8A1F1F] hover:bg-[#FBEAEA]"
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">{error}</p>}

        <button
          type="submit"
          disabled={busy || !familyName.trim() || !validMembers.length}
          className={`${btn} bg-[#0B4D3A] text-[#FBF8F1] disabled:opacity-50`}
        >
          {busy ? "Saving..." : family ? "Save family changes" : "Save family & generate QR"}
        </button>

        {family && (
          <button type="button" onClick={() => setConfirmDelete(true)} className={`${btn} text-[#8A1F1F]`}>
            Delete family
          </button>
        )}
      </form>
    </Sheet>
  );
}

function ImportSheet({ onClose, onImported }) {
  const fileRef = useRef(null);
  const [mode, setMode] = useState("paste"); // paste | file
  const [importTitle, setImportTitle] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [parsed, setParsed] = useState([]);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handlePasteChange = (e) => {
    const val = e.target.value;
    setPasteText(val);
    setError("");
    if (!val.trim()) {
      setParsed([]);
      return;
    }
    setParsed(parseTextLinesToFamilies(val));
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParsing(true);
    setError("");
    setParsed([]);
    try {
      const families = await parseGuestFile(file);
      if (!families.length) {
        setError("No families or guest names were found in that file.");
      } else {
        setParsed(families);
      }
    } catch (err) {
      setError(err.message || "Could not read that file.");
    } finally {
      setParsing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const confirmImport = async () => {
    if (!parsed.length) return;
    setSaving(true);
    setError("");
    try {
      const titlePrefix = importTitle.trim();
      for (const fam of parsed) {
        const finalName =
          titlePrefix && fam.familyName === "Imported Guests"
            ? titlePrefix
            : titlePrefix
            ? `${titlePrefix} – ${fam.familyName}`
            : fam.familyName;
        await api("/api/families", {
          method: "POST",
          body: {
            familyName: finalName,
            tableNumber: fam.tableNumber || null,
            members: fam.members,
          },
        });
      }
      onImported();
    } catch (err) {
      setError(err.message || "Failed to import some families.");
    } finally {
      setSaving(false);
    }
  };

  const totalPeople = parsed.reduce((n, f) => n + f.members.length, 0);

  return (
    <Sheet title="Import Guests" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => { setMode("paste"); setError(""); }}
            className={`min-h-[44px] rounded-xl text-sm font-medium ${mode === "paste" ? "bg-[#0B4D3A] text-[#FBF8F1]" : "bg-white border border-[#0B4D3A]/20 text-[#0B4D3A]"}`}
          >
            Paste from Word
          </button>
          <button
            type="button"
            onClick={() => { setMode("file"); setError(""); }}
            className={`min-h-[44px] rounded-xl text-sm font-medium ${mode === "file" ? "bg-[#0B4D3A] text-[#FBF8F1]" : "bg-white border border-[#0B4D3A]/20 text-[#0B4D3A]"}`}
          >
            Upload File
          </button>
        </div>

        <div>
          <label htmlFor="import-title" className="mb-1 block text-xs font-medium text-[#12332A]/75">
            Title / Group Name (optional)
          </label>
          <input
            id="import-title"
            value={importTitle}
            onChange={(e) => setImportTitle(e.target.value)}
            placeholder="e.g. VIP Guests, Kosia Family, or Table 5"
            className={field}
          />
        </div>

        {mode === "paste" ? (
          <div className="space-y-2">
            <p className="text-xs text-[#12332A]/75">
              Copy your guest list from <strong>MS Word</strong> and paste it below (e.g. family heading followed by member names).
            </p>
            <textarea
              rows={6}
              value={pasteText}
              onChange={handlePasteChange}
              placeholder={"KOSIA FAMILY (Table 5)\n1. John Kosia\n2. Mary Kosia\n3. Peter Kosia"}
              className="w-full rounded-2xl border border-[#0B4D3A]/20 bg-white p-3.5 text-sm text-[#12332A] focus:outline-none focus:ring-2 focus:ring-[#C9A961]"
            />
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-[#12332A]/75">
              Upload a <strong>Word (.docx)</strong>, <strong>Excel (.xlsx, .xls, .csv)</strong>, or <strong>PDF (.pdf)</strong> file containing family, individual, or partner names and optional table numbers.
            </p>

            <label className={`${btn} border-2 border-dashed border-[#C9A961] bg-white text-[#0B4D3A] flex items-center justify-center gap-2 cursor-pointer`}>
              <Upload size={20} />
              {parsing ? "Reading file..." : fileName ? `Selected: ${fileName}` : "Choose Word, Excel, or PDF"}
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv,.docx,.pdf"
                className="hidden"
                onChange={handleFile}
              />
            </label>
          </div>
        )}

        {error && <p role="alert" className="rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">{error}</p>}

        {parsed.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0B4D3A]">
              Preview: {parsed.length} {parsed.length === 1 ? "family" : "families"} · {totalPeople} members
            </p>
            <ul className="max-h-56 overflow-y-auto space-y-2 pr-1">
              {parsed.map((f, i) => (
                <li key={`${f.familyName}-${i}`} className="rounded-2xl bg-white p-3 border border-[#0B4D3A]/10 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0B4D3A]">{f.familyName}</span>
                    {f.tableNumber && <span className="text-xs font-medium text-[#6B4E00]">Table {f.tableNumber}</span>}
                  </div>
                  <p className="text-xs text-[#12332A]/70 mt-1">{f.members.join(", ")}</p>
                </li>
              ))}
            </ul>
            <button
              onClick={confirmImport}
              disabled={saving}
              className={`${btn} bg-[#0B4D3A] text-[#FBF8F1] disabled:opacity-50`}
            >
              {saving ? "Importing..." : `Import ${parsed.length} ${parsed.length === 1 ? "Family" : "Families"}`}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

export default function Guests() {
  const navigate = useNavigate();
  const families = useLive("/api/families", 60000);
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState(null); // null | "new" | "import" | family

  const all = families.data ?? [];
  const totalMembers = useMemo(() => all.reduce((n, f) => n + f.registeredCount, 0), [all]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return all;
    return all.filter(
      (f) =>
        f.familyName.toLowerCase().includes(needle) ||
        (f.tableNumber || "").toLowerCase().includes(needle) ||
        f.members.some((m) => m.fullName.toLowerCase().includes(needle))
    );
  }, [all, q]);

  const saved = (savedFamily) => {
    const wasNew = sheet === "new";
    setSheet(null);
    families.reload();
    if (wasNew && savedFamily?.id) {
      navigate(`/admin/qr?family=${savedFamily.id}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-4xl text-[#0B4D3A]" style={serif}>Families &amp; Guests</h1>
          {families.data && (
            <p className="text-sm text-[#12332A]/70">
              {all.length} {all.length === 1 ? "family" : "families"} · {totalMembers} registered members
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setSheet("import")}
            className="flex min-h-[48px] items-center gap-1.5 rounded-2xl border-2 border-[#C9A961] bg-white px-3.5 text-sm font-medium text-[#0B4D3A]"
          >
            <FileSpreadsheet size={18} /> Upload
          </button>
          <button
            onClick={() => setSheet("new")}
            className="flex min-h-[48px] items-center gap-1.5 rounded-2xl bg-[#0B4D3A] px-4 text-sm font-medium text-[#FBF8F1]"
          >
            <Plus size={18} /> Add family
          </button>
        </div>
      </div>

      <div className="relative">
        <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#12332A]/50" />
        <input
          type="search"
          inputMode="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by family, individual, partner, or table"
          aria-label="Search families, individuals, partners, or tables"
          className={`${field} pl-12`}
        />
      </div>

      {families.error && (
        <p role="alert" className="rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">
          {families.error} <button onClick={families.reload} className="underline">Retry</button>
        </p>
      )}

      {families.data && !all.length && (
        <div className="rounded-3xl bg-white p-6 text-center shadow-sm space-y-2">
          <Users size={32} className="mx-auto text-[#C9A961]" />
          <p className="text-xl text-[#0B4D3A]" style={serif}>No families registered yet</p>
          <p className="text-sm text-[#12332A]/70">
            Register a family (e.g. KOSIA FAMILY) and add all its members to generate one unique QR code for the whole family.
          </p>
        </div>
      )}

      {all.length > 0 && !list.length && (
        <p className="py-8 text-center text-[#12332A]/60">No families or members match your search.</p>
      )}

      <ul className="grid gap-3 lg:grid-cols-2">
        {list.map((f) => (
          <li key={f.id} className="rounded-2xl bg-white p-4 shadow-sm border border-[#0B4D3A]/5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <button onClick={() => setSheet(f)} className="text-left min-w-0 flex-1">
                <p className="text-xl text-[#0B4D3A] truncate" style={serif}>{f.familyName}</p>
                <p className="text-xs text-[#12332A]/70">
                  Registered: {f.registeredCount} · Present: {f.presentCount} · Absent: {f.absentCount}
                </p>
              </button>
              <button
                onClick={() => navigate(`/admin/qr?family=${f.id}`)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B4D3A]/10 px-3 py-2 text-xs font-semibold text-[#0B4D3A] shrink-0"
              >
                <QrCode size={15} /> QR Code
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {f.qrStatus === "revoked" ? <Chip tone="bad">QR Revoked</Chip> : <Chip tone="good">QR Active</Chip>}
              {f.tableNumber && <Chip>Table {f.tableNumber}</Chip>}
              {f.presentCount > 0 && <Chip tone="warn">{f.presentCount}/{f.registeredCount} arrived</Chip>}
            </div>

            <p className="text-xs text-[#12332A]/65 line-clamp-2">
              {f.members.map((m) => m.fullName).join(", ")}
            </p>
          </li>
        ))}
      </ul>

      {sheet === "import" && (
        <ImportSheet
          onClose={() => setSheet(null)}
          onImported={() => {
            setSheet(null);
            families.reload();
          }}
        />
      )}

      {sheet && sheet !== "import" && (
        <FamilySheet
          family={sheet === "new" ? null : sheet}
          onClose={() => setSheet(null)}
          onSaved={saved}
        />
      )}
    </div>
  );
}
