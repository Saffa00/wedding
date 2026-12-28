import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, MessageCircle, RefreshCw, Search, ShieldOff } from "lucide-react";
import { api } from "../../lib/api";
import { renderFamilyEntryPass } from "../../lib/entryPass";
import { useLive } from "../usher/Home";
import Sheet from "../../components/Sheet";
import Chip from "../../components/Chip";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 600 };
const field = "w-full min-h-[52px] rounded-2xl border border-[#0B4D3A]/20 bg-white px-4 text-base focus:outline-none focus:ring-2 focus:ring-[#C9A961]";
const btn = "flex w-full min-h-[52px] items-center justify-center gap-2 rounded-2xl font-medium active:scale-[0.98] transition-transform motion-reduce:transition-none";

function FamilyQrSheet({ family, onClose, onChanged }) {
  const [qrData, setQrData] = useState(null);
  const [passUrl, setPassUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setPassUrl("");
    api(`/api/families/${family.id}/qr`)
      .then(async (res) => {
        if (!active) return;
        setQrData(res);
        const pass = await renderFamilyEntryPass({
          familyName: res.familyName || family.familyName,
          qrDataUrl: res.qr,
        });
        if (active) setPassUrl(pass);
      })
      .catch((e) => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [family.id, family.familyName]);

  const safeSlug = family.familyName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "family";
  const fileName = `berchelle-entry-pass-${safeSlug}.png`;
  const shareImageUrl = passUrl || qrData?.qr || "";

  const shareQrImage = async () => {
    if (!shareImageUrl) return;
    setInfo("");
    setError("");
    try {
      const res = await fetch(shareImageUrl);
      const blob = await res.blob();
      const file = new File([blob], fileName, { type: "image/png" });
      if (typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({
          title: `${family.familyName} · Berchelle Family Entry Pass`,
          text: `${family.familyName} — Berchelle Reception Family Entry Pass (31 December 2026, 6:00 PM at Sussex Village, Ocean View). Please present this QR code at the reception entrance.`,
          files: [file],
        });
        return;
      }
      setInfo("Your browser does not support direct image sharing. Tap Download QR Pass, then send the image in WhatsApp.");
    } catch (e) {
      if (e?.name !== "AbortError") {
        setInfo("Tap Download QR Pass, then send the saved entry pass image directly in WhatsApp.");
      }
    }
  };

  const regenerate = async () => {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const res = await api(`/api/families/${family.id}/qr/regenerate`, { method: "POST" });
      setQrData(res);
      const pass = await renderFamilyEntryPass({
        familyName: res.familyName || family.familyName,
        qrDataUrl: res.qr,
      });
      setPassUrl(pass);
      setInfo("New family entry pass generated.");
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/families/${family.id}/qr/revoke`, { method: "POST" });
      setQrData((prev) => (prev ? { ...prev, qrStatus: "revoked" } : prev));
      setConfirmRevoke(false);
      onChanged();
    } catch (e) {
      setError(e.message);
      setConfirmRevoke(false);
    } finally {
      setBusy(false);
    }
  };

  if (confirmRevoke) {
    return (
      <Sheet title="Revoke family QR code" onClose={onClose}>
        <p className="text-[#12332A]/80">
          Revoke the QR code for <strong>{family.familyName}</strong>? Ushers will not be able to scan this QR code at the entrance until you generate a new one.
        </p>
        <div className="mt-5 space-y-3">
          <button onClick={revoke} disabled={busy} className={`${btn} bg-[#8A1F1F] text-white disabled:opacity-60`}>
            {busy ? "Revoking..." : "Revoke QR code"}
          </button>
          <button onClick={() => setConfirmRevoke(false)} className={`${btn} text-[#0B4D3A]`}>
            Keep QR active
          </button>
        </div>
      </Sheet>
    );
  }

  const status = qrData?.qrStatus || family.qrStatus;

  return (
    <Sheet title={family.familyName} onClose={onClose}>
      <p className="text-sm text-[#12332A]/70">
        {family.registeredCount} registered {family.registeredCount === 1 ? "member" : "members"} · 1 unique family QR code
      </p>

      <div className="mt-3 flex items-center gap-2">
        {status === "revoked" ? <Chip tone="bad">QR Revoked</Chip> : <Chip tone="good">QR Active</Chip>}
        <Chip>{family.presentCount}/{family.registeredCount} present</Chip>
      </div>

      {loading && <p className="py-10 text-center text-sm text-[#12332A]/60">Loading family QR code...</p>}
      {error && <p role="alert" className="mt-3 rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">{error}</p>}
      {info && <p role="status" className="mt-3 rounded-xl bg-[#FFF4D6] px-4 py-3 text-xs text-[#6B4E00]">{info}</p>}

      {!loading && shareImageUrl && (
        <div className="mt-4 space-y-3">
          <div className="overflow-hidden rounded-2xl border-2 border-[#C9A961]/50 bg-[#0B4D3A] shadow-md">
            <img
              src={shareImageUrl}
              alt={`Family Entry Pass for ${family.familyName}`}
              className="w-full h-auto block"
            />
          </div>

          <a href={shareImageUrl} download={fileName} className={`${btn} bg-[#0B4D3A] text-[#FBF8F1] shadow-md`}>
            <Download size={20} /> Download QR Pass
          </a>

          <button onClick={shareQrImage} className={`${btn} bg-[#25D366] text-white shadow-md`}>
            <MessageCircle size={20} /> Share via WhatsApp
          </button>

          <button onClick={regenerate} disabled={busy} className={`${btn} border-2 border-[#C9A961] text-[#0B4D3A] bg-white disabled:opacity-50`}>
            <RefreshCw size={18} /> {busy ? "Updating..." : "Regenerate QR Code"}
          </button>

          {status === "active" && (
            <button onClick={() => setConfirmRevoke(true)} className={`${btn} text-[#8A1F1F]`}>
              <ShieldOff size={18} /> Revoke QR Code
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

export default function FamilyQRCodes() {
  const families = useLive("/api/families", 60000);
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [openId, setOpenId] = useState(() => params.get("family"));

  const all = families.data ?? [];
  const counts = useMemo(() => ({
    active: all.filter((f) => f.qrStatus === "active").length,
    revoked: all.filter((f) => f.qrStatus === "revoked").length,
  }), [all]);

  const list = all.filter((f) => {
    if (filter !== "all" && f.qrStatus !== filter) return false;
    if (!q.trim()) return true;
    const needle = q.trim().toLowerCase();
    return f.familyName.toLowerCase().includes(needle) || f.members.some((m) => m.fullName.toLowerCase().includes(needle));
  });

  const current = openId ? all.find((f) => f.id === openId) : null;

  const closeSheet = () => {
    setOpenId(null);
    if (params.get("family")) {
      params.delete("family");
      setParams(params, { replace: true });
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-4xl text-[#0B4D3A]" style={serif}>Family QR Codes</h1>
        <p className="text-sm text-[#12332A]/70">
          One unique QR code image per family. Download or share directly to WhatsApp.
        </p>
      </div>

      <div className="relative">
        <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#12332A]/50" />
        <input
          type="search"
          inputMode="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by family or member name"
          aria-label="Search families"
          className={`${field} pl-12`}
        />
      </div>

      <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Filter by QR status">
        {[
          ["all", `All (${all.length})`],
          ["active", `Active (${counts.active})`],
          ["revoked", `Revoked (${counts.revoked})`],
        ].map(([v, l]) => (
          <button
            key={v}
            onClick={() => setFilter(v)}
            aria-pressed={filter === v}
            className={`min-h-[44px] shrink-0 rounded-full px-4 text-sm font-medium ${filter === v ? "bg-[#0B4D3A] text-[#FBF8F1]" : "bg-white shadow-sm"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {families.error && (
        <p role="alert" className="rounded-xl bg-[#FBEAEA] px-4 py-3 text-sm text-[#8A1F1F]">
          {families.error} <button onClick={families.reload} className="underline">Retry</button>
        </p>
      )}
      {families.data && !all.length && (
        <p className="rounded-3xl bg-white p-6 text-center text-[#12332A]/70 shadow-sm">
          Register families first in the Families tab, then download or share their QR codes here.
        </p>
      )}
      {all.length > 0 && !list.length && <p className="py-8 text-center text-[#12332A]/60">No families match.</p>}

      <ul className="grid gap-2 lg:grid-cols-2">
        {list.map((f) => (
          <li key={f.id}>
            <button
              onClick={() => setOpenId(f.id)}
              className="flex w-full items-center justify-between rounded-2xl bg-white px-4 py-3 text-left shadow-sm"
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold text-[#0B4D3A]">{f.familyName}</span>
                <span className="block text-sm text-[#12332A]/70">
                  {f.registeredCount} {f.registeredCount === 1 ? "member" : "members"} · {f.presentCount} present
                </span>
              </span>
              <span className="ml-3 shrink-0">
                {f.qrStatus === "revoked" ? <Chip tone="bad">Revoked</Chip> : <Chip tone="good">Active QR</Chip>}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {current && <FamilyQrSheet key={current.id} family={current} onClose={closeSheet} onChanged={families.reload} />}
    </div>
  );
}
