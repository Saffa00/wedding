import { Navigate, Outlet, useLocation } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { roleHome, useAuth } from "../context/AuthContext";

export function Splash({ error, onRetry }) {
  return (
    <div className="fixed inset-0 grid place-items-center bg-[#FBF8F1] px-6 text-center text-[#12332A]">
      <div className="max-w-xs w-full space-y-4">
        {!error ? (
          <>
            <div
              className="mx-auto h-11 w-11 rounded-full border-4 border-[#C9A961] border-t-transparent animate-spin motion-reduce:animate-none"
              role="status"
              aria-label="Connecting"
            />
            <p className="text-base font-medium text-[#0B4D3A]">
              Connecting to Berchelle Reception server...
            </p>
            <p className="text-xs text-[#12332A]/60">
              This may take a few seconds if the server is waking up.
            </p>
          </>
        ) : (
          <>
            <p className="text-lg font-semibold text-[#0B4D3A]">Server unavailable</p>
            <p className="text-sm text-[#12332A]/75">{error}</p>
            {onRetry && (
              <button
                onClick={onRetry}
                className="w-full min-h-[48px] rounded-2xl bg-[#0B4D3A] text-[#FBF8F1] font-medium flex items-center justify-center gap-2 shadow-md active:scale-95 transition-transform"
              >
                <RefreshCw size={18} /> Retry Connection
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// <Route element={<ProtectedRoute roles={["admin"]} />}> ...children... </Route>
export default function ProtectedRoute({ roles }) {
  const { profile, loading, backendError, retryConnection } = useAuth();
  const location = useLocation();

  if (loading) return <Splash />;
  if (!profile && backendError) return <Splash error={backendError} onRetry={retryConnection} />;
  if (!profile) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(profile.role)) return <Navigate to={roleHome(profile.role)} replace />;
  return <Outlet />;
}
