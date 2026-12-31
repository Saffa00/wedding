import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Camera,
  Flashlight,
  FlashlightOff,
  RefreshCw,
  Search,
  ShieldAlert,
  SwitchCamera,
  WifiOff,
  X,
} from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { createQrFrameDecoder } from "../../lib/qrDecoder";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 600 };
const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function classifyCameraError(err) {
  const name = err?.name || "";
  const msg = `${name} ${err?.message || err || ""}`;
  if (name === "HttpsRequiredError") return "https";
  if (name === "MediaDevicesUnsupportedError") return "unsupported";
  if (/NotAllowedError|PermissionDeniedError|Permission|denied|not allowed/i.test(msg)) return "denied";
  if (/NotFoundError|DevicesNotFoundError|no camera|device not found/i.test(msg)) return "none";
  if (/NotReadableError|TrackStartError|in use|could not start video source/i.test(msg)) return "busy";
  if (/OverconstrainedError|ConstraintNotSatisfied/i.test(msg)) return "overconstrained";
  if (/SecurityError/i.test(msg)) return "https";
  return "other";
}

const CAMERA_HELP = {
  https: [
    "HTTPS Required for Camera",
    "Smartphone browsers only allow real-time camera access over a secure HTTPS connection. Open Berchelle using its https:// link and try again.",
  ],
  unsupported: [
    "Live Camera Not Supported Here",
    "This browser view does not allow live camera access. Open Berchelle directly in Safari (iPhone) or Chrome (Android) over HTTPS.",
  ],
  denied: [
    "Camera Permission Needed",
    "Allow camera access when prompted. On iPhone: tap 'aA' or the Page Settings icon in Safari → Website Settings → Camera → Allow. On Android Chrome: tap the lock/settings icon in the address bar → Permissions → Camera → Allow.",
  ],
  none: [
    "No Rear Camera Found",
    "Could not find an active camera on this device. Make sure you are opening Berchelle on a smartphone with a working rear camera, or look up the guest by name below.",
  ],
  busy: [
    "Camera Is Currently Busy",
    "Another app or browser tab is using the camera right now. Close other camera apps or tabs and tap Try Camera Again.",
  ],
  overconstrained: [
    "Rear Camera Unavailable",
    "The rear-facing camera could not be initialized with the requested settings. Tap Try Camera Again or search for the guest by name.",
  ],
  other: [
    "Could Not Start Camera",
    "Please make sure camera access is allowed for this site over HTTPS, then tap Try Camera Again.",
  ],
};

function isPermissionError(err) {
  return /NotAllowed|PermissionDenied|SecurityError|denied/i.test(`${err?.name || ""} ${err?.message || ""}`);
}

function isRearCameraLabel(label = "") {
  return /back|rear|environment|world|trás|trasera|arrière|rück/i.test(label);
}

async function acquireRearCameraStream(deviceId) {
  const host = typeof window !== "undefined" ? window.location.hostname : "";
  const isLocalhost = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  if (typeof window !== "undefined" && !window.isSecureContext && !isLocalhost) {
    const err = new Error("Camera access requires an HTTPS connection.");
    err.name = "HttpsRequiredError";
    throw err;
  }

  if (!navigator?.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
    const err = new Error("navigator.mediaDevices.getUserMedia is not available in this browser.");
    err.name = "MediaDevicesUnsupportedError";
    throw err;
  }

  const attempts = deviceId
    ? [
        { audio: false, video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        { audio: false, video: { deviceId: { exact: deviceId } } },
      ]
    : [
        { audio: false, video: { facingMode: { exact: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        { audio: false, video: { facingMode: { exact: "environment" } } },
        { audio: false, video: { facingMode: "environment" } },
      ];

  let lastErr;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
      if (isPermissionError(err)) throw err;
    }
  }
  throw lastErr;
}

function waitForVideoFrame(video) {
  return new Promise((resolve) => {
    if (video.readyState >= 2 && video.videoWidth > 0) {
      video.play().catch(() => {});
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("loadedmetadata", finish);
      video.removeEventListener("loadeddata", finish);
      video.removeEventListener("canplay", finish);
      video.play().catch(() => {});
      resolve();
    };
    video.addEventListener("loadedmetadata", finish);
    video.addEventListener("loadeddata", finish);
    video.addEventListener("canplay", finish);
    setTimeout(finish, 3000);
  });
}

function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return on;
}

/* ---------- manual family & individual lookup sheet ---------- */
function LookupSheet({ onClose, onPick, onQuickCheckIn }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState("");
  const [checkingId, setCheckingId] = useState(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setRows([]);
      setMsg("");
      return;
    }
    const t = setTimeout(async () => {
      try {
        setRows(await api(`/api/families/search?q=${encodeURIComponent(q.trim())}`));
        setMsg("");
      } catch (e) {
        setRows([]);
        setMsg(e.message);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/60" onClick={onClose}>
      <div
        className="max-h-[85vh] flex flex-col rounded-t-3xl bg-[#FBF8F1] p-5 shadow-2xl"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)" }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Find family or member"
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-2xl text-[#0B4D3A]" style={serif}>Find a family</h2>
            <p className="text-xs text-[#12332A]/60">Search by family name or member name</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="h-11 w-11 grid place-items-center text-[#12332A]/70">
            <X size={22} />
          </button>
        </div>
        <input
          autoFocus
          type="search"
          inputMode="search"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Type family or member name..."
          className="w-full min-h-[52px] rounded-2xl border border-[#0B4D3A]/20 bg-white px-4 text-base text-[#12332A] outline-none focus:ring-2 focus:ring-[#C9A961]"
        />
        {msg && <p className="mt-2 text-xs text-[#8A1F1F]">{msg}</p>}
        <div className="mt-3 flex-1 overflow-y-auto space-y-2.5">
          {rows.length === 0 && q.trim().length >= 2 && !msg && (
            <p className="text-center text-sm text-[#12332A]/50 py-6">No guests or families found</p>
          )}
          {rows.map((f) => {
            const needle = q.trim().toLowerCase();
            const matchingMembers = f.members.filter((m) => m.fullName.toLowerCase().includes(needle));
            return (
              <div key={f.id} className="rounded-2xl bg-white border border-[#0B4D3A]/10 p-3 shadow-sm space-y-2">
                <button
                  type="button"
                  onClick={() => onPick(f)}
                  className="w-full text-left flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B4D3A] truncate">{f.familyName}</p>
                    <p className="text-xs text-[#12332A]/60">
                      {f.tableNumber ? `Table ${f.tableNumber} · ` : ""}
                      {f.presentCount}/{f.registeredCount} present
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[#0B4D3A] underline shrink-0">Open Family</span>
                </button>

                {matchingMembers.length > 0 && (
                  <ul className="space-y-1.5 border-t border-[#0B4D3A]/10 pt-2">
                    {matchingMembers.map((m) => {
                      const isPresent = m.attendanceStatus === "present";
                      return (
                        <li key={m.id} className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate font-medium text-[#12332A]">
                            {m.fullName}
                            {m.tableNumber ? <span className="text-xs text-[#12332A]/55"> · Table {m.tableNumber}</span> : ""}
                          </span>
                          {isPresent ? (
                            <span className="text-xs font-semibold text-[#0B4D3A] shrink-0">✓ Present</span>
                          ) : (
                            <button
                              type="button"
                              disabled={checkingId === m.id}
                              onClick={async () => {
                                setCheckingId(m.id);
                                setMsg("");
                                try {
                                  await onQuickCheckIn(f, m);
                                } catch (e) {
                                  setMsg(e.message || "Could not check in.");
                                } finally {
                                  setCheckingId(null);
                                }
                              }}
                              className="min-h-[36px] rounded-xl bg-[#0B4D3A] px-3 text-xs font-semibold text-[#FBF8F1] shrink-0 disabled:opacity-50"
                            >
                              {checkingId === m.id ? "Saving..." : "Check In"}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function Scan() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [params] = useSearchParams();
  const online = useOnline();

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const decoderRef = useRef(null);
  const scanTimerRef = useRef(null);
  const rafRef = useRef(null);
  const successTimerRef = useRef(null);
  const mountedRef = useRef(true);
  const sessionRef = useRef(0);
  const lockedRef = useRef(false);
  const currentDeviceIdRef = useRef(null);

  const [camState, setCamState] = useState("starting"); // starting | ready | error
  const [camError, setCamError] = useState("other");
  const [camErrorMsg, setCamErrorMsg] = useState("");
  const [isFrontFacing, setIsFrontFacing] = useState(false);
  const [torchTrack, setTorchTrack] = useState(null);
  const [torchOn, setTorchOn] = useState(false);
  const [cameras, setCameras] = useState([]);
  const [currentDeviceId, setCurrentDeviceId] = useState(null);

  const [phase, setPhase] = useState("scan"); // scan | checking | review | confirming | success | problem
  const [family, setFamily] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [checkInResult, setCheckInResult] = useState(null);
  const [problem, setProblem] = useState("");
  const [lookupOpen, setLookupOpen] = useState(() => params.get("lookup") === "1");

  const clearScanLoop = useCallback(() => {
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    sessionRef.current += 1;
    clearScanLoop();
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          if (track.kind === "video") {
            track.applyConstraints?.({ advanced: [{ torch: false }] }).catch(() => {});
          }
          track.stop();
        } catch {
          // ignore track cleanup error
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        // ignore video cleanup error
      }
    }
    setTorchTrack(null);
    setTorchOn(false);
  }, [clearScanLoop]);

  const handleExit = useCallback(() => {
    stopCamera();
    navigate(profile?.role === "admin" ? "/admin" : "/usher");
  }, [navigate, profile?.role, stopCamera]);

  /* ---- Verify detected family QR token with backend ---- */
  const onDecode = useCallback(async (rawToken) => {
    if (lockedRef.current || !mountedRef.current) return;
    const token = String(rawToken || "").trim();
    if (!token) return;

    lockedRef.current = true;
    clearScanLoop();
    navigator.vibrate?.(35);
    setPhase("checking");

    try {
      const r = await api("/api/scan/verify", { method: "POST", body: { token } });
      if (!mountedRef.current) return;
      setFamily({ ...r.family, token });
      setSelectedIds([]);
      setCheckInResult(null);
      setPhase("review");
    } catch (e) {
      if (!mountedRef.current) return;
      const code = e.body?.result;
      setProblem(
        code === "revoked"
          ? "This family QR code was revoked. Do not admit."
          : code === "invalid"
          ? "This QR code is not recognized as a valid Berchelle Reception family pass."
          : e.message || "Could not verify this QR code."
      );
      setPhase("problem");
    }
  }, [clearScanLoop]);

  /* ---- Continuous real-time QR frame loop ---- */
  const startScanLoop = useCallback(() => {
    clearScanLoop();
    if (!mountedRef.current || lockedRef.current) return;

    const schedule = () => {
      if (!mountedRef.current || lockedRef.current) return;
      scanTimerRef.current = setTimeout(() => {
        rafRef.current = requestAnimationFrame(async () => {
          if (!mountedRef.current || lockedRef.current) return;
          const video = videoRef.current;
          if (!video || !streamRef.current) {
            schedule();
            return;
          }
          try {
            if (!decoderRef.current) {
              decoderRef.current = await createQrFrameDecoder();
            }
            const decoded = await decoderRef.current.decodeFrame(video);
            if (decoded && !lockedRef.current && mountedRef.current) {
              onDecode(decoded);
              return;
            }
          } catch {
            // Continue scanning next frame
          }
          schedule();
        });
      }, 90);
    };

    schedule();
  }, [clearScanLoop, onDecode]);

  /* ---- Start live rear smartphone camera ---- */
  const startCamera = useCallback(async (requestedDeviceId = null) => {
    stopCamera();
    const mySession = sessionRef.current;
    lockedRef.current = false;
    setCamState("starting");
    setCamError("other");
    setCamErrorMsg("");

    try {
      // Preload QR decoder in parallel with camera permission/init
      const decoderPromise = decoderRef.current
        ? Promise.resolve(decoderRef.current)
        : createQrFrameDecoder().then((d) => {
            decoderRef.current = d;
            return d;
          });

      let stream = await acquireRearCameraStream(requestedDeviceId);

      // Abort cleanly if scanner unmounted or a newer startCamera call happened
      if (!mountedRef.current || mySession !== sessionRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      // Inspect devices after permission is granted so labels are populated
      let videoDevices = [];
      try {
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        videoDevices = allDevices.filter((d) => d.kind === "videoinput");
      } catch {
        videoDevices = [];
      }

      // Check whether the browser returned a front camera when a rear camera exists
      const initialTrack = stream.getVideoTracks()[0];
      const initialSettings = initialTrack?.getSettings?.() || {};
      if (!requestedDeviceId && initialSettings.facingMode === "user") {
        const rearDevice = videoDevices.find(
          (d) => isRearCameraLabel(d.label) && d.deviceId !== initialSettings.deviceId
        );
        if (rearDevice) {
          stream.getTracks().forEach((t) => t.stop());
          stream = await acquireRearCameraStream(rearDevice.deviceId);
          if (!mountedRef.current || mySession !== sessionRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
        }
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      // Required attributes for iOS Safari inline live streaming
      video.playsInline = true;
      video.muted = true;
      video.autoplay = true;
      video.setAttribute("playsinline", "true");
      video.setAttribute("webkit-playsinline", "true");
      video.srcObject = stream;

      await waitForVideoFrame(video);
      await decoderPromise;

      if (!mountedRef.current || mySession !== sessionRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const activeTrack = stream.getVideoTracks()[0];
      const settings = activeTrack?.getSettings?.() || {};
      const caps = activeTrack?.getCapabilities?.() || {};

      // Enable continuous autofocus if supported by the phone rear camera
      if (Array.isArray(caps.focusMode) && caps.focusMode.includes("continuous")) {
        activeTrack.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
      }

      setTorchTrack(caps.torch ? activeTrack : null);
      setIsFrontFacing(settings.facingMode === "user");
      const activeId = settings.deviceId || requestedDeviceId || null;
      currentDeviceIdRef.current = activeId;
      setCurrentDeviceId(activeId);

      // Put rear cameras first in switch list
      const sortedDevices = [...videoDevices].sort((a, b) => {
        const aRear = isRearCameraLabel(a.label) ? 0 : 1;
        const bRear = isRearCameraLabel(b.label) ? 0 : 1;
        return aRear - bRear;
      });
      setCameras(sortedDevices);
      setCamState("ready");
    } catch (err) {
      if (!mountedRef.current || mySession !== sessionRef.current) return;
      setCamError(classifyCameraError(err));
      setCamErrorMsg(err?.message || String(err || ""));
      setCamState("error");
    }
  }, [stopCamera]);

  // Automatically request camera permission and start rear camera when scanner opens;
  // defer by 0ms so React StrictMode dev double-mount cancels cleanly without double getUserMedia.
  useEffect(() => {
    mountedRef.current = true;
    const initTimer = setTimeout(() => {
      if (mountedRef.current) startCamera(null);
    }, 0);

    const onPageHide = () => stopCamera();
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible" || !mountedRef.current) return;
      const stream = streamRef.current;
      const hasLiveTrack = stream?.getVideoTracks().some((t) => t.readyState === "live");
      if (!hasLiveTrack && camState !== "error") {
        startCamera(currentDeviceIdRef.current);
      } else if (videoRef.current?.paused) {
        videoRef.current.play().catch(() => {});
      }
    };

    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      mountedRef.current = false;
      clearTimeout(initTimer);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stopCamera();
    };
  }, [startCamera, stopCamera]); // eslint-disable-line react-hooks/exhaustive-deps

  // Manage real-time QR scan loop based on camera & UI phase
  useEffect(() => {
    if (camState === "ready" && phase === "scan" && !lookupOpen) {
      lockedRef.current = false;
      startScanLoop();
    } else {
      clearScanLoop();
    }
    return () => clearScanLoop();
  }, [camState, phase, lookupOpen, startScanLoop, clearScanLoop]);

  const toggleTorch = async () => {
    if (!torchTrack) return;
    const next = !torchOn;
    try {
      await torchTrack.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      // Torch constraint not supported dynamically
    }
  };

  const switchCamera = () => {
    if (cameras.length < 2) return;
    const idx = cameras.findIndex((c) => c.deviceId === currentDeviceId);
    const nextCam = cameras[(idx + 1) % cameras.length];
    if (nextCam?.deviceId) startCamera(nextCam.deviceId);
  };

  const scanNext = useCallback(() => {
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
    setFamily(null);
    setSelectedIds([]);
    setCheckInResult(null);
    setProblem("");
    lockedRef.current = false;
    setPhase("scan");
  }, []);

  const openLookup = () => {
    lockedRef.current = true;
    clearScanLoop();
    setLookupOpen(true);
  };

  const closeLookup = () => {
    setLookupOpen(false);
    if (phase === "scan") {
      lockedRef.current = false;
    }
  };

  const pick = (fam) => {
    setLookupOpen(false);
    lockedRef.current = true;
    setFamily(fam);
    setSelectedIds([]);
    setCheckInResult(null);
    setPhase("review");
  };

  const quickCheckInMember = async (fam, member) => {
    const res = await api("/api/scan/check-in-manual", {
      method: "POST",
      body: { familyId: fam.id, memberIds: [member.id] },
    });
    navigator.vibrate?.([40, 60, 40]);
    setLookupOpen(false);
    setFamily({ ...fam, familyName: member.fullName });
    setSelectedIds([member.id]);
    setCheckInResult(res);
    setPhase("success");
    successTimerRef.current = setTimeout(scanNext, 3000);
  };

  const toggleMember = (memberId) => {
    setSelectedIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const confirmLockRef = useRef(false);

  const confirm = async () => {
    if (!selectedIds.length || confirmLockRef.current) return;
    confirmLockRef.current = true;
    setPhase("confirming");
    const byToken = !!family?.token;
    try {
      const res = await api(byToken ? "/api/scan/check-in" : "/api/scan/check-in-manual", {
        method: "POST",
        body: byToken
          ? { token: family.token, memberIds: selectedIds }
          : { familyId: family.id, memberIds: selectedIds },
      });
      navigator.vibrate?.([40, 60, 40]);
      setCheckInResult(res);
      setPhase("success");
      successTimerRef.current = setTimeout(scanNext, 3000);
    } catch (e) {
      setProblem(
        e.body?.result === "revoked"
          ? "This family QR code was revoked. Do not admit."
          : e.message || "Check-in failed."
      );
      setPhase("problem");
    } finally {
      confirmLockRef.current = false;
    }
  };

  const btn = "w-full min-h-[54px] rounded-2xl font-medium text-base active:scale-[0.98] transition-transform motion-reduce:transition-none flex items-center justify-center gap-2";
  const round = "h-11 w-11 grid place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm active:scale-95 shadow-md";

  return (
    <div className="fixed inset-0 bg-black text-white overflow-hidden select-none">
      {/* Live hardware camera feed */}
      <video
        ref={videoRef}
        className={`absolute inset-0 h-full w-full object-cover ${isFrontFacing ? "scale-x-[-1]" : ""}`}
        playsInline
        muted
        autoPlay
        style={{ visibility: camState === "error" ? "hidden" : "visible" }}
      />

      {/* Camera initializing overlay */}
      {camState === "starting" && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/85 px-6 text-center">
          <div className="h-12 w-12 rounded-full border-4 border-[#C9A961] border-t-transparent animate-spin mb-4" />
          <p className="text-lg font-medium text-[#FBF8F1]">Starting rear camera…</p>
          <p className="mt-1 text-sm text-[#FBF8F1]/70">Allow camera permission when prompted</p>
        </div>
      )}

      {/* Live QR viewfinder overlay — centered cleanly between top bar and bottom button */}
      {camState === "ready" && phase === "scan" && (
        <div
          className="pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center justify-center px-6"
          style={{
            top: "calc(env(safe-area-inset-top, 0px) + 4.5rem)",
            bottom: "calc(env(safe-area-inset-bottom, 0px) + 5rem)",
          }}
        >
          {/* Framing box */}
          <div className="relative h-[64vmin] w-[64vmin] max-h-72 max-w-72 overflow-hidden">
            {[
              "top-0 left-0 border-t-4 border-l-4 rounded-tl-3xl",
              "top-0 right-0 border-t-4 border-r-4 rounded-tr-3xl",
              "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-3xl",
              "bottom-0 right-0 border-b-4 border-r-4 rounded-br-3xl",
            ].map((c) => (
              <span key={c} className={`absolute h-12 w-12 border-[#C9A961] ${c} drop-shadow`} />
            ))}
            <div
              className="absolute inset-x-4 h-0.5 bg-gradient-to-r from-transparent via-[#C9A961] to-transparent opacity-80"
              style={{ animation: "scanline 2.2s ease-in-out infinite" }}
            />
          </div>

          <p className="mt-5 px-6 text-center text-sm font-medium text-[#FBF8F1] drop-shadow-md">
            Point the rear camera at the guest’s QR code
          </p>
        </div>
      )}

      {/* Top controls */}
      <div
        className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.75rem)" }}
      >
        <button onClick={handleExit} aria-label="Close scanner" className={round}>
          <X size={22} />
        </button>

        {camState === "ready" && phase === "scan" && (
          <div className="rounded-full bg-black/50 px-3.5 py-1.5 text-xs font-medium tracking-wide text-[#FBF8F1] backdrop-blur-sm truncate">
            Berchelle Reception · Live Scanner
          </div>
        )}

        <div className="flex gap-2 shrink-0">
          {torchTrack && camState === "ready" && (
            <button onClick={toggleTorch} aria-label={torchOn ? "Turn flashlight off" : "Turn flashlight on"} className={round}>
              {torchOn ? <FlashlightOff size={20} /> : <Flashlight size={20} />}
            </button>
          )}
          {cameras.length > 1 && camState === "ready" && (
            <button onClick={switchCamera} aria-label="Switch camera" className={round}>
              <SwitchCamera size={20} />
            </button>
          )}
          {(!torchTrack || camState !== "ready") && (cameras.length <= 1 || camState !== "ready") && (
            <div className="w-11" />
          )}
        </div>
      </div>

      {/* Offline alert */}
      {!online && (
        <div role="status" className="absolute inset-x-4 top-20 z-20 flex items-center gap-2 rounded-2xl bg-[#8A1F1F] px-4 py-3 text-sm shadow-lg">
          <WifiOff size={18} /> You are offline. Check-ins require an active connection.
        </div>
      )}

      {/* Bottom manual lookup fallback */}
      {phase === "scan" && camState !== "error" && (
        <div
          className="absolute inset-x-0 bottom-0 z-20 flex justify-center px-5"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)" }}
        >
          <button
            onClick={openLookup}
            className="min-h-[48px] px-6 rounded-full bg-[#FBF8F1]/95 text-[#0B4D3A] text-sm font-semibold flex items-center gap-2 shadow-lg backdrop-blur active:scale-95 transition-transform"
          >
            <Search size={18} />
            Find Family
          </button>
        </div>
      )}

      {/* Camera error / permission / unsupported device screen */}
      {camState === "error" && (
        <div className="absolute inset-0 z-30 bg-[#FBF8F1] text-[#12332A] overflow-y-auto">
          <div className="min-h-full flex flex-col items-center justify-center px-6 py-10 text-center space-y-4">
            <div className="mx-auto h-16 w-16 rounded-full bg-[#FFF4D6] grid place-items-center text-[#C9A961]">
              {camError === "https" || camError === "unsupported" ? <ShieldAlert size={32} /> : <Camera size={32} />}
            </div>
            <h1 className="text-3xl text-[#0B4D3A]" style={serif}>{CAMERA_HELP[camError][0]}</h1>
            <p className="text-sm text-[#12332A]/75 max-w-xs leading-relaxed">{CAMERA_HELP[camError][1]}</p>
            {camErrorMsg && (
              <p className="text-xs text-[#12332A]/50 font-mono bg-black/5 rounded-xl px-3 py-2 max-w-xs break-words">
                {camErrorMsg}
              </p>
            )}
            <div className="w-full max-w-xs space-y-2.5 pt-2">
              <button onClick={() => startCamera(null)} className={`${btn} bg-[#0B4D3A] text-[#FBF8F1] shadow-md`}>
                <RefreshCw size={18} /> Try Camera Again
              </button>
              <button onClick={openLookup} className={`${btn} bg-white text-[#0B4D3A] border-2 border-[#C9A961]`}>
                <Search size={18} /> Find Guest by Name
              </button>
              <button onClick={handleExit} className="min-h-[44px] w-full text-sm text-[#0B4D3A]/70 underline">
                Back to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Token verification spinner */}
      {phase === "checking" && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-black/70 backdrop-blur-sm" role="status">
          <div className="flex flex-col items-center gap-3">
            <div className="h-12 w-12 rounded-full border-4 border-[#C9A961] border-t-transparent animate-spin" />
            <p className="text-sm font-medium text-[#FBF8F1]">Verifying invitation…</p>
          </div>
        </div>
      )}

      {/* Family attendance bottom sheet */}
      {(phase === "review" || phase === "confirming") && family && (() => {
        const total = family.members.length;
        const alreadyPresent = family.members.filter((m) => m.attendanceStatus === "present").length;
        const presentNow = alreadyPresent + selectedIds.length;
        const absentNow = Math.max(0, total - presentNow);
        const allCheckedIn = alreadyPresent === total && total > 0;

        return (
          <div className="absolute inset-0 z-30 flex flex-col justify-end bg-black/65">
            <div
              className="max-h-[88vh] flex flex-col rounded-t-3xl bg-[#FBF8F1] p-5 text-[#12332A] shadow-2xl"
              style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)" }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-[#C9A961]">
                    Berchelle Reception · Family Pass
                  </p>
                  <h1 className="text-3xl text-[#0B4D3A]" style={serif}>{family.familyName}</h1>
                  <p className="text-xs text-[#12332A]/70 mt-0.5">
                    Total Registered Members: <strong>{total}</strong>
                    {family.tableNumber ? ` · Table ${family.tableNumber}` : ""}
                  </p>
                </div>
                <button onClick={scanNext} aria-label="Close" className="h-10 w-10 grid place-items-center text-[#12332A]/60">
                  <X size={20} />
                </button>
              </div>

              {/* Live attendance counters */}
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-white p-2.5 border border-[#0B4D3A]/10">
                  <span className="block text-xl font-bold text-[#0B4D3A]" style={serif}>{total}</span>
                  <span className="text-[11px] text-[#12332A]/65">Registered</span>
                </div>
                <div className="rounded-2xl bg-[#0B4D3A]/10 p-2.5">
                  <span className="block text-xl font-bold text-[#0B4D3A]" style={serif}>{presentNow}</span>
                  <span className="text-[11px] text-[#0B4D3A] font-medium">Present</span>
                </div>
                <div className="rounded-2xl bg-[#FFF4D6] p-2.5">
                  <span className="block text-xl font-bold text-[#6B4E00]" style={serif}>{absentNow}</span>
                  <span className="text-[11px] text-[#6B4E00] font-medium">Absent</span>
                </div>
              </div>

              {/* Member checkboxes */}
              <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
                {family.members.map((m, idx) => {
                  const wasPresent = m.attendanceStatus === "present";
                  const checked = wasPresent || selectedIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors ${
                        wasPresent
                          ? "bg-[#0B4D3A]/5 border-[#0B4D3A]/15 opacity-80"
                          : checked
                          ? "bg-white border-[#0B4D3A] shadow-sm cursor-pointer"
                          : "bg-white border-[#0B4D3A]/10 cursor-pointer"
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={wasPresent || phase === "confirming"}
                          onChange={() => toggleMember(m.id)}
                          className="h-5 w-5 accent-[#0B4D3A] shrink-0"
                        />
                        <span className="min-w-0">
                          <span className="block font-medium text-[#12332A] truncate">
                            {idx + 1}. {m.fullName}
                          </span>
                          <span className="block text-[11px] text-[#0B4D3A]/80">
                            {m.tableNumber ? `TABLE ${String(m.tableNumber).padStart(2, "0")}` : "No table assigned"}
                            {wasPresent && m.checkedInAt ? ` · ✓ Checked in at ${timeOf(m.checkedInAt)}` : " · Verified – Not Yet Checked In"}
                          </span>
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>

              {allCheckedIn && (
                <p role="status" className="mt-3 rounded-xl bg-[#FFF4D6] px-4 py-2.5 text-xs text-[#6B4E00] font-medium text-center">
                  All {total} members of {family.familyName} have already checked in.
                </p>
              )}

              <div className="mt-4 space-y-2">
                {!allCheckedIn && (
                  <button
                    onClick={confirm}
                    disabled={phase === "confirming" || selectedIds.length === 0}
                    className={`${btn} bg-[#0B4D3A] text-[#FBF8F1] disabled:opacity-50 shadow-lg`}
                  >
                    {phase === "confirming"
                      ? "Confirming…"
                      : selectedIds.length
                      ? `Confirm Attendance (${selectedIds.length} arriving)`
                      : "Select Arriving Members"}
                  </button>
                )}
                <button
                  onClick={scanNext}
                  className={`${btn} ${
                    !allCheckedIn
                      ? "text-[#0B4D3A] bg-white border border-[#0B4D3A]/20"
                      : "bg-[#0B4D3A] text-[#FBF8F1]"
                  }`}
                >
                  {!allCheckedIn ? "Cancel" : "Scan Next Family"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Verification problem alert */}
      {phase === "problem" && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-[#FBF8F1] px-8 text-[#12332A]">
          <div className="max-w-sm w-full text-center space-y-5">
            <div className="mx-auto h-16 w-16 rounded-full bg-[#FBEAEA] grid place-items-center text-[#8A1F1F]">
              <AlertTriangle size={32} />
            </div>
            <h1 className="text-2xl text-[#0B4D3A]" style={serif}>Could not verify</h1>
            <p className="text-sm text-[#12332A]/75 leading-relaxed">{problem}</p>
            <div className="space-y-2 w-full">
              <button onClick={scanNext} className={`${btn} bg-[#0B4D3A] text-[#FBF8F1]`}>
                Scan Again
              </button>
              <button onClick={openLookup} className={`${btn} border border-[#0B4D3A]/20 text-[#0B4D3A] bg-white`}>
                <Search size={18} /> Find Guest by Name
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Check-in success screen */}
      {phase === "success" && family && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-[#0B4D3A] px-8 text-center text-[#FBF8F1]" role="status">
          <div className="space-y-4 w-full max-w-sm">
            <svg viewBox="0 0 100 100" className="mx-auto h-32 w-32" style={{ animation: "pop .35s ease-out both" }} aria-hidden="true">
              <circle cx="50" cy="50" r="44" fill="none" stroke="#C9A961" strokeWidth="5" />
              <path
                d="M30 52 l15 15 26 -30"
                fill="none"
                stroke="#C9A961"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="70"
                strokeDashoffset="70"
                style={{ animation: "draw .45s .25s ease-out forwards" }}
              />
            </svg>
            <h1 className="text-4xl" style={serif}>Welcome, {family.familyName}</h1>
            <p className="text-base opacity-90">
              {checkInResult?.newly_checked_in ?? selectedIds.length} checked in ·{" "}
              {checkInResult ? `${checkInResult.total_present}/${checkInResult.total_members} present` : "Berchelle Reception"}
            </p>
            <p className="text-xs uppercase tracking-widest text-[#C9A961]">
              Celebrating Bernard &amp; Michelle
            </p>
            <button onClick={scanNext} className={`${btn} mt-6 bg-[#C9A961] text-[#12332A]`}>
              Scan Next Family
            </button>
          </div>
        </div>
      )}

      {lookupOpen && <LookupSheet onClose={closeLookup} onPick={pick} onQuickCheckIn={quickCheckInMember} />}

      <style>{`
        @keyframes draw { to { stroke-dashoffset: 0 } }
        @keyframes pop { 0% { transform: scale(.6); opacity: 0 } 100% { transform: scale(1); opacity: 1 } }
        @keyframes scanline {
          0%, 100% { top: 12%; opacity: 0.35; }
          50% { top: 86%; opacity: 0.95; }
        }
        @media (prefers-reduced-motion: reduce) { * { animation: none !important } }
      `}</style>
    </div>
  );
}
