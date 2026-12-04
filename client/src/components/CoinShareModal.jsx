import React, { useEffect, useState } from 'react';
import { useGame } from '../context/GameContext';
import { Coins, Search, X, RefreshCw, Send, CheckCircle2, ArrowLeftRight, Ban, ShieldCheck } from 'lucide-react';

export const CoinShareModal = ({ isOpen, onClose }) => {
  const {
    user,
    loanPlayers,
    loanStatusMessage,
    fetchLoanPlayers,
    requestLoanCoins,
    toggleLoanBlock
  } = useGame();

  const [search, setSearch] = useState('');
  const [selectedAmount, setSelectedAmount] = useState('1000');

  useEffect(() => {
    if (isOpen) {
      fetchLoanPlayers();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const filtered = loanPlayers.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return p.name?.toLowerCase().includes(q);
  });

  const handleRequest = (targetUid) => {
    const num = Math.floor(Number(selectedAmount));
    if (Number.isNaN(num) || num <= 0) return;
    requestLoanCoins(targetUid, num);
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="bg-slate-900 border border-amber-500/40 rounded-3xl p-5 sm:p-6 max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-base sm:text-lg font-bold text-amber-400 font-cinzel">
                Request Coin Loan
              </h3>
              <p className="text-[11px] text-slate-400">
                Request coins from another online player. If they accept, coins transfer instantly!
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={fetchLoanPlayers}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
              title="Refresh Players"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Your Balance + Amount Selector */}
        <div className="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-3 mb-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Your Current Balance:</span>
            <span className="font-bold text-amber-400">🪙 {user.chips.toLocaleString()}</span>
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1.5">
              Amount to Request (🪙):
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {[500, 1000, 2500, 5000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setSelectedAmount(String(amt))}
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition ${
                    Number(selectedAmount) === amt
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  🪙 {amt.toLocaleString()}
                </button>
              ))}
              <input
                type="number"
                min="1"
                value={selectedAmount}
                onChange={(e) => setSelectedAmount(e.target.value)}
                placeholder="Custom"
                className="w-24 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>
        </div>

        {/* Sent Confirmation */}
        {loanStatusMessage && (
          <div className="mb-3 bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 text-xs px-3 py-2 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{loanStatusMessage}</span>
          </div>
        )}

        {/* Search Players */}
        <div className="relative mb-3">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search player by name..."
            className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>

        {/* Players List */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-500">
              No other players available right now.
            </div>
          ) : (
            filtered.map((p) => {
              const reqAmount = Math.floor(Number(selectedAmount));
              const canSend = p.isOnline && !p.hasBlockedMe && reqAmount > 0 && p.chips >= reqAmount;
              return (
                <div
                  key={p.uid}
                  className={`bg-slate-800/60 border border-slate-700/70 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    !p.isOnline ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-slate-900 border border-slate-600 flex items-center justify-center text-xl shrink-0 overflow-hidden">
                      {p.customPhoto ? (
                        <img
                          src={p.customPhoto}
                          alt={p.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        p.avatar
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-xs sm:text-sm text-white truncate">
                          {p.name}
                        </span>
                        {p.inSameRoom && (
                          <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 rounded-full font-bold">
                            At Your Table
                          </span>
                        )}
                        <span
                          className={`text-[9px] px-1.5 rounded-full font-bold ${
                            p.isOnline
                              ? 'bg-emerald-950 text-emerald-400'
                              : 'bg-slate-800 text-slate-500'
                          }`}
                        >
                          {p.isOnline ? 'Online' : 'Offline'}
                        </span>
                        {p.isBlockedByMe && (
                          <span className="text-[9px] bg-rose-950/90 text-rose-300 border border-rose-700/60 px-1.5 rounded-full font-bold">
                            Blocked
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-amber-400 flex items-center gap-1">
                        <Coins className="w-3 h-3" />
                        <span>{p.chips.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => toggleLoanBlock(p.uid, !p.isBlockedByMe)}
                      title={
                        p.isBlockedByMe
                          ? 'Unblock loan requests from this player'
                          : 'Block this player from sending you loan requests'
                      }
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1 transition active:scale-95 ${
                        p.isBlockedByMe
                          ? 'bg-rose-600/25 hover:bg-emerald-600/25 text-rose-300 hover:text-emerald-300 border-rose-500/50 hover:border-emerald-500/50'
                          : 'bg-slate-900/90 hover:bg-rose-950/70 text-slate-300 hover:text-rose-300 border-slate-700 hover:border-rose-600/50'
                      }`}
                    >
                      {p.isBlockedByMe ? (
                        <>
                          <ShieldCheck className="w-3 h-3" /> Unblock
                        </>
                      ) : (
                        <>
                          <Ban className="w-3 h-3" /> Block
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => handleRequest(p.uid)}
                      disabled={!canSend}
                      title={
                        p.hasBlockedMe
                          ? 'This player blocked requests from you'
                          : !p.isOnline
                          ? 'Player is offline'
                          : p.chips < reqAmount
                          ? 'Player has fewer coins than requested'
                          : 'Send coin loan request'
                      }
                      className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-40 transition active:scale-95"
                    >
                      <Send className="w-3 h-3" />
                      <span>{p.hasBlockedMe ? 'Blocked You' : 'Request'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
