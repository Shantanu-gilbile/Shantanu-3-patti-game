import React, { useEffect, useRef, useState } from 'react';
import { useGame } from '../context/GameContext';
import { resizeQrImageToDataUrl } from '../utils/imageUpload';
import { Coins, Search, X, RefreshCw, Plus, CheckCircle2, Shield, QrCode, Upload, Trash2, Check, Ban, ShieldCheck, AlertTriangle, Database, Download } from 'lucide-react';

export const AdminCoinsModal = ({ isOpen, onClose }) => {
  const {
    socket,
    adminUsers,
    adminMessage,
    topupConfig,
    topupRequests,
    persistenceStatus,
    updateTopupQr,
    resolveTopupRequest,
    toggleTopupBlock
  } = useGame();
  const [search, setSearch] = useState('');
  const [customAmounts, setCustomAmounts] = useState({});
  const [qrError, setQrError] = useState(null);
  const qrFileRef = useRef(null);
  const backupFileRef = useRef(null);

  useEffect(() => {
    if (isOpen && socket) {
      socket.emit('admin:get_users');
      socket.emit('admin:get_topup_requests');
    }
  }, [isOpen, socket]);

  useEffect(() => {
    if (!socket) return;
    const handleBackupDownload = (snapshot) => {
      try {
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `3patti-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        setQrError('Failed to download backup file.');
      }
    };
    socket.on('admin:backup_data', handleBackupDownload);
    return () => {
      socket.off('admin:backup_data', handleBackupDownload);
    };
  }, [socket]);

  if (!isOpen) return null;

  const filtered = adminUsers.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q)
    );
  });

  const handleUpdateCoins = (targetUid, amount, mode = 'add') => {
    const num = Number(amount);
    if (!socket || Number.isNaN(num) || num < 0) return;
    socket.emit('admin:update_coins', { targetUid, amount: num, mode });
  };

  const handleQrUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setQrError(null);
    try {
      const dataUrl = await resizeQrImageToDataUrl(file);
      updateTopupQr(dataUrl);
    } catch (err) {
      setQrError(err.message);
    }
  };

  const handleBackupRestore = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !socket) return;
    setQrError(null);
    try {
      const text = await file.text();
      const snapshot = JSON.parse(text);
      socket.emit('admin:import_backup', { snapshot });
    } catch (err) {
      setQrError('Invalid backup JSON file.');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="bg-slate-900 border border-amber-500/40 rounded-3xl p-5 sm:p-6 max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-base sm:text-lg font-bold text-amber-400 font-cinzel">
                Admin Coin Manager
              </h3>
              <p className="text-[11px] text-slate-400">
                Add or adjust coins for any player account (updates live if seated)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              ref={backupFileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleBackupRestore}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => socket?.emit('admin:export_backup')}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
              title="Download Coins & QR Backup (JSON)"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => backupFileRef.current?.click()}
              className="px-2 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-semibold transition"
              title="Restore Coins & QR from Backup JSON"
            >
              Restore
            </button>
            <button
              onClick={() => socket?.emit('admin:get_users')}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
              title="Refresh Users"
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

        {/* Persistence Warning / Status */}
        {persistenceStatus && (
          persistenceStatus.firestore ? (
            <div className="mb-3 bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-[11px] px-3 py-2 rounded-xl flex items-center gap-2">
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>Firestore Persistent Database connected — coins & QR survive code pushes.</span>
            </div>
          ) : (
            <div className="mb-3 bg-rose-950/60 border border-rose-500/50 text-rose-200 text-[11px] px-3 py-2.5 rounded-xl space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Temporary Storage Active — Coins reset to 10k when pushing new code!</span>
              </div>
              <p className="text-rose-200/90 leading-relaxed">
                Add <code className="bg-black/40 px-1 rounded">FIREBASE_SERVICE_ACCOUNT</code> (or{' '}
                <code className="bg-black/40 px-1 rounded">FIREBASE_CLIENT_EMAIL</code> +{' '}
                <code className="bg-black/40 px-1 rounded">FIREBASE_PRIVATE_KEY</code>) from Firebase
                Project Settings → Service Accounts into Render Environment Variables so coins save
                permanently in Firestore. Use the Download/Restore buttons above before deploying if needed.
              </p>
              {persistenceStatus.initError && (
                <p className="text-[10px] text-amber-300 font-mono">
                  Init error: {persistenceStatus.initError}
                </p>
              )}
            </div>
          )
        )}

        {/* Confirmation Banner */}
        {adminMessage && (
          <div className="mb-3 bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 text-xs px-3 py-2 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{adminMessage}</span>
          </div>
        )}

        {/* Top-Up QR Upload Manager (₹1 = 1,000 Coins) */}
        <div className="mb-3 bg-slate-800/60 border border-amber-500/30 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
              {topupConfig?.qrImage ? (
                <img
                  src={topupConfig.qrImage}
                  alt="Top-up QR"
                  className="w-full h-full object-contain"
                />
              ) : (
                <QrCode className="w-6 h-6 text-slate-500" />
              )}
            </div>
            <div>
              <div className="text-xs font-bold text-amber-300">
                Top-Up Payment QR (₹1 = 1,000 Coins)
              </div>
              <div className="text-[11px] text-slate-400">
                Shown with &ldquo;For top up pay Shantanu&rdquo; to all players
              </div>
              {qrError && <div className="text-[11px] text-rose-400 mt-0.5">{qrError}</div>}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <input
              ref={qrFileRef}
              type="file"
              accept="image/*"
              onChange={handleQrUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => qrFileRef.current?.click()}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1 transition active:scale-95"
            >
              <Upload className="w-3.5 h-3.5" />
              {topupConfig?.qrImage ? 'Change QR' : 'Upload QR'}
            </button>
            {topupConfig?.qrImage && (
              <button
                type="button"
                onClick={() => updateTopupQr(null)}
                className="p-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/70 text-rose-300 border border-rose-700/50 transition"
                title="Remove QR"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Pending Top-Up Payment Claims */}
        {topupRequests?.length > 0 && (
          <div className="mb-3 bg-emerald-950/30 border border-emerald-500/40 rounded-2xl p-3 space-y-2">
            <div className="text-xs font-bold text-emerald-300 flex items-center justify-between">
              <span>Pending Top-Up Claims ({topupRequests.length})</span>
              <span className="text-[10px] text-slate-400 font-normal">₹1 = 1,000 Coins</span>
            </div>
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {topupRequests.map((req) => (
                <div
                  key={req.id}
                  className="bg-slate-900/80 border border-slate-700/70 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {req.name}{' '}
                      <span className="text-emerald-300 font-semibold">
                        paid ₹{req.rupees} → +🪙 {req.coins.toLocaleString()}
                      </span>
                    </div>
                    {req.note && (
                      <div className="text-[11px] text-slate-400 truncate">Ref: {req.note}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => resolveTopupRequest(req.id, true)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 transition active:scale-95"
                    >
                      <Check className="w-3 h-3" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveTopupRequest(req.id, false)}
                      className="px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-[11px] transition active:scale-95"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveTopupRequest(req.id, false, true)}
                      title="Dismiss and block this player from sending top-up requests"
                      className="px-2 py-1 rounded-lg bg-rose-600/25 hover:bg-rose-600/45 text-rose-300 border border-rose-500/40 text-[11px] font-bold flex items-center gap-1 transition active:scale-95"
                    >
                      <Ban className="w-3 h-3" /> Block
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Search Input */}
        <div className="relative mb-3">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by player name or Gmail..."
            className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>

        {/* Users List */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-500">
              No matching player accounts found.
            </div>
          ) : (
            filtered.map((u) => {
              const customVal = customAmounts[u.uid] ?? '';
              return (
                <div
                  key={u.uid}
                  className="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {u.customPhoto || u.photoURL ? (
                      <img
                        src={u.customPhoto || u.photoURL}
                        alt={u.name}
                        className="w-10 h-10 rounded-full border border-amber-400/60 object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-slate-900 border border-slate-600 flex items-center justify-center text-xl shrink-0">
                        {u.avatar}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs sm:text-sm text-white truncate">
                          {u.name}
                        </span>
                        {u.isAdmin && (
                          <span className="text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-1.5 rounded-full font-bold">
                            ADMIN
                          </span>
                        )}
                        {!u.isAdmin && u.isTopupBlocked && (
                          <span className="text-[9px] bg-rose-950/90 text-rose-300 border border-rose-700/60 px-1.5 rounded-full font-bold">
                            TOP-UP BLOCKED
                          </span>
                        )}
                        {u.isOnline && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400" title="Online" />
                        )}
                        {u.inRoomId && (
                          <span className="text-[9px] bg-slate-700 text-slate-300 px-1.5 rounded font-mono">
                            Room {u.inRoomId}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{u.email}</div>
                      <div className="text-xs font-bold text-amber-400 mt-0.5 flex items-center gap-1">
                        <Coins className="w-3.5 h-3.5" />
                        <span>{u.chips.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Add + Custom Amount Controls */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {[1000, 5000, 10000].map((amt) => (
                      <button
                        key={amt}
                        onClick={() => handleUpdateCoins(u.uid, amt, 'add')}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold transition active:scale-95"
                      >
                        +{amt / 1000}k
                      </button>
                    ))}

                    <div className="flex items-center gap-1 ml-1">
                      <input
                        type="number"
                        min="0"
                        placeholder="Amount"
                        value={customVal}
                        onChange={(e) =>
                          setCustomAmounts((prev) => ({ ...prev, [u.uid]: e.target.value }))
                        }
                        className="w-20 bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-amber-400"
                      />
                      <button
                        onClick={() => {
                          if (customVal !== '') {
                            handleUpdateCoins(u.uid, customVal, 'add');
                            setCustomAmounts((prev) => ({ ...prev, [u.uid]: '' }));
                          }
                        }}
                        disabled={customVal === ''}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-0.5 disabled:opacity-40 transition active:scale-95"
                        title="Add custom amount"
                      >
                        <Plus className="w-3 h-3" /> Add
                      </button>
                      <button
                        onClick={() => {
                          if (customVal !== '') {
                            handleUpdateCoins(u.uid, customVal, 'set');
                            setCustomAmounts((prev) => ({ ...prev, [u.uid]: '' }));
                          }
                        }}
                        disabled={customVal === ''}
                        className="px-2 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-[11px] font-semibold disabled:opacity-40 transition active:scale-95"
                        title="Set exact balance"
                      >
                        Set
                      </button>
                      {!u.isAdmin && (
                        <button
                          type="button"
                          onClick={() => toggleTopupBlock(u.uid, !u.isTopupBlocked)}
                          title={
                            u.isTopupBlocked
                              ? 'Unblock top-up requests from this player'
                              : 'Block this player from sending top-up requests'
                          }
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1 transition active:scale-95 ${
                            u.isTopupBlocked
                              ? 'bg-rose-600/25 hover:bg-emerald-600/25 text-rose-300 hover:text-emerald-300 border-rose-500/50 hover:border-emerald-500/50'
                              : 'bg-slate-900/90 hover:bg-rose-950/70 text-slate-300 hover:text-rose-300 border-slate-700 hover:border-rose-600/50'
                          }`}
                        >
                          {u.isTopupBlocked ? (
                            <>
                              <ShieldCheck className="w-3 h-3" /> Unblock
                            </>
                          ) : (
                            <>
                              <Ban className="w-3 h-3" /> Block
                            </>
                          )}
                        </button>
                      )}
                    </div>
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
