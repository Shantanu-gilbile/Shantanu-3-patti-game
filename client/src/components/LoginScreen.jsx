import React, { useState } from 'react';
import { signInWithGoogle, isFirebaseConfigured } from '../utils/firebase';
import { ShieldCheck, Sparkles, AlertTriangle } from 'lucide-react';

export const LoginScreen = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err.message || 'Google sign-in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-felt-board to-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900/90 backdrop-blur-xl border border-amber-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl text-center">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-800 to-emerald-950 border-2 border-amber-400/60 flex items-center justify-center text-3xl mx-auto mb-4 shadow-lg">
          ♠️
        </div>

        <h1 className="text-2xl sm:text-3xl font-black font-cinzel text-amber-400 tracking-wide">
          Teen Patti
        </h1>
        <p className="text-xs text-slate-400 mt-1 mb-6">
          Real-Time Multiplayer 3 Patti • Virtual Chips Only
        </p>

        {!isFirebaseConfigured ? (
          <div className="bg-amber-950/50 border border-amber-500/40 rounded-2xl p-4 text-left text-xs text-amber-200 space-y-2">
            <div className="flex items-center gap-2 font-bold text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Firebase Configuration Needed</span>
            </div>
            <p className="text-slate-300">
              Add your Firebase Web App keys to <code className="bg-black/50 px-1.5 py-0.5 rounded">client/.env</code> (or Render environment variables) and restart/rebuild:
            </p>
            <pre className="bg-black/60 p-2.5 rounded-xl text-[10px] text-amber-300 overflow-x-auto">
{`VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...`}
            </pre>
          </div>
        ) : (
          <>
            <div className="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4 mb-6 text-xs text-slate-300 space-y-2">
              <div className="flex items-center justify-center gap-1.5 text-emerald-300 font-bold">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>10,000 Free Starting Coins</span>
              </div>
              <p className="text-slate-400">
                Sign in with your Google account to save your personal chip balance and play with friends.
              </p>
            </div>

            {error && (
              <div className="mb-4 bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs px-3 py-2 rounded-xl">
                {error}
              </div>
            )}

            <button
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-sm shadow-xl flex items-center justify-center gap-3 transition active:scale-95 disabled:opacity-60"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
            </button>
          </>
        )}

        <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>For entertainment only — No real money involved</span>
        </div>
      </div>
    </div>
  );
};
