import React from 'react';
import { useGame } from '../context/GameContext';
import { ArrowLeftRight, Check, X, Ban } from 'lucide-react';

export const IncomingLoanModal = () => {
  const { user, incomingLoanRequests, respondLoanRequest } = useGame();

  if (!user || !incomingLoanRequests || incomingLoanRequests.length === 0) {
    return null;
  }

  const req = incomingLoanRequests[0];
  const canAfford = (user.chips || 0) >= req.amount;
  const remainingAfter = Math.max(0, (user.chips || 0) - req.amount);

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="bg-slate-900 border border-amber-500/50 rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl text-center">
        <div className="w-12 h-12 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mx-auto mb-3 text-amber-400">
          <ArrowLeftRight className="w-6 h-6" />
        </div>

        <h4 className="text-base font-bold text-amber-400 font-cinzel mb-1">
          Coin Loan Request
        </h4>

        <div className="flex items-center justify-center gap-2 my-3 bg-slate-800/70 p-2.5 rounded-2xl border border-slate-700/70">
          {req.fromPhotoURL ? (
            <img
              src={req.fromPhotoURL}
              alt={req.fromName}
              className="w-9 h-9 rounded-full object-cover border border-amber-400/50 shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="text-2xl">{req.fromAvatar || '🃏'}</span>
          )}
          <div className="text-left">
            <div className="text-sm font-bold text-white">{req.fromName}</div>
            <div className="text-xs text-slate-300">
              requests <span className="font-extrabold text-amber-400">🪙 {req.amount.toLocaleString()}</span> coins
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-400 mb-4 space-y-0.5">
          <div>
            Your Balance: <span className="text-amber-300 font-bold">🪙 {(user.chips || 0).toLocaleString()}</span>
          </div>
          {canAfford ? (
            <div>
              Balance after sending: <span className="text-slate-200 font-semibold">🪙 {remainingAfter.toLocaleString()}</span>
            </div>
          ) : (
            <div className="text-rose-400 font-semibold">
              You don&apos;t have enough coins to accept this request.
            </div>
          )}
        </div>

        <div className="flex gap-2.5">
          <button
            onClick={() => respondLoanRequest(req.id, false)}
            className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition active:scale-95"
          >
            <X className="w-3.5 h-3.5" /> Decline
          </button>
          <button
            onClick={() => respondLoanRequest(req.id, true)}
            disabled={!canAfford}
            className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 text-white text-xs font-bold flex items-center justify-center gap-1 shadow-lg disabled:opacity-40 transition active:scale-95"
          >
            <Check className="w-3.5 h-3.5" /> Accept & Send
          </button>
        </div>

        <button
          onClick={() => respondLoanRequest(req.id, false, true)}
          className="mt-2.5 w-full py-2 px-3 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-800/50 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition active:scale-95"
        >
          <Ban className="w-3.5 h-3.5" /> Decline &amp; Block {req.fromName}
        </button>

        {incomingLoanRequests.length > 1 && (
          <p className="mt-3 text-[10px] text-slate-500">
            +{incomingLoanRequests.length - 1} more pending request(s)
          </p>
        )}
      </div>
    </div>
  );
};
