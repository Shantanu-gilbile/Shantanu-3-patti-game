import React, { useRef, useState } from 'react';
import { useGame } from '../context/GameContext';
import { resizeQrImageToDataUrl } from '../utils/imageUpload';
import {
  QrCode,
  X,
  Upload,
  Trash2,
  Coins,
  CheckCircle2,
  AlertCircle,
  Send,
  Gift
} from 'lucide-react';

const RUPEE_PACKS = [1, 5, 10, 20, 50, 100];

export const TopUpModal = ({ isOpen, onClose }) => {
  const {
    user,
    topupConfig,
    topupStatusMessage,
    updateTopupQr,
    submitTopupPayment,
    claimDailyTopup
  } = useGame();

  const [rupeesInput, setRupeesInput] = useState('10');
  const [note, setNote] = useState('');
  const [uploadStatus, setUploadStatus] = useState(null); // { type: 'success' | 'error', text: string }
  const qrInputRef = useRef(null);

  if (!isOpen || !user) return null;

  const rate = topupConfig?.coinsPerRupee || 1000;
  const parsedRupees = Math.max(0, Math.floor(Number(rupeesInput) || 0));
  const coinsEquivalent = parsedRupees * rate;
  const qrImage = topupConfig?.qrImage || null;

  const handleQrFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await resizeQrImageToDataUrl(file);
      updateTopupQr(dataUrl);
      setUploadStatus({ type: 'success', text: 'QR code uploaded! Players can scan it now.' });
      setTimeout(() => setUploadStatus(null), 4000);
    } catch (err) {
      setUploadStatus({ type: 'error', text: err.message });
    }
  };

  const handleRemoveQr = () => {
    updateTopupQr(null);
    setUploadStatus({ type: 'success', text: 'QR code removed.' });
    setTimeout(() => setUploadStatus(null), 3000);
  };

  const handleNotifySubmit = (e) => {
    e.preventDefault();
    if (parsedRupees <= 0) return;
    submitTopupPayment(parsedRupees, note);
    setNote('');
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in">
      <div className="bg-slate-900 border border-amber-500/40 rounded-3xl p-4 sm:p-6 max-w-md w-full max-h-[90dvh] overflow-y-auto shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h3 className="text-base sm:text-lg font-bold text-amber-400 font-cinzel">
                Top-Up Coins
              </h3>
              <p className="text-[11px] text-slate-400">
                ₹1 = {rate.toLocaleString()} Coins
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
            aria-label="Close Top-Up"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pay Shantanu Banner */}
        <div className="bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-amber-500/15 border border-amber-400/40 rounded-2xl p-3 text-center">
          <div className="text-sm sm:text-base font-bold text-amber-300">
            For top up pay Shantanu
          </div>
          <div className="text-xs text-slate-200 mt-1 flex items-center justify-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            <span>
              Rate: <strong className="text-amber-400">₹1 = {rate.toLocaleString()} Coins</strong>
            </span>
          </div>
        </div>

        {/* QR Code Section */}
        <div className="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4 flex flex-col items-center">
          {qrImage ? (
            <div className="bg-white p-2.5 rounded-2xl shadow-lg max-w-[240px] w-full flex items-center justify-center">
              <img
                src={qrImage}
                alt="For top up pay Shantanu QR"
                className="max-h-56 w-auto object-contain rounded-lg"
              />
            </div>
          ) : (
            <div className="w-full py-8 px-4 border-2 border-dashed border-slate-700 rounded-2xl text-center space-y-2">
              <QrCode className="w-10 h-10 text-slate-500 mx-auto" />
              <p className="text-xs font-medium text-slate-300">
                QR code has not been uploaded yet.
              </p>
              <p className="text-[11px] text-slate-500">
                {user.isAdmin
                  ? 'Upload your UPI / payment QR image below so players can scan and pay you.'
                  : 'For top up pay Shantanu — QR will appear here once uploaded.'}
              </p>
            </div>
          )}

          <p className="text-[11px] text-amber-300/90 font-semibold mt-2.5 text-center">
            For top up pay Shantanu • ₹1 = {rate.toLocaleString()} Coins
          </p>

          {/* Admin QR Upload / Replace / Remove Controls */}
          {user.isAdmin && (
            <div className="w-full mt-3 pt-3 border-t border-slate-700/60 flex flex-wrap items-center justify-center gap-2">
              <input
                ref={qrInputRef}
                type="file"
                accept="image/*"
                onChange={handleQrFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => qrInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition active:scale-95"
              >
                <Upload className="w-3.5 h-3.5" />
                {qrImage ? 'Change QR Image' : 'Upload My QR'}
              </button>
              {qrImage && (
                <button
                  type="button"
                  onClick={handleRemoveQr}
                  className="flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900/70 text-rose-300 border border-rose-700/50 text-xs font-semibold transition active:scale-95"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove QR
                </button>
              )}
            </div>
          )}

          {uploadStatus && (
            <div
              className={`mt-2.5 w-full flex items-center justify-center gap-1.5 text-xs px-3 py-2 rounded-xl border ${
                uploadStatus.type === 'success'
                  ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                  : 'bg-rose-950/70 border-rose-500/50 text-rose-300'
              }`}
            >
              {uploadStatus.type === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{uploadStatus.text}</span>
            </div>
          )}
        </div>

        {/* Amount Calculator + Notify Shantanu */}
        <form onSubmit={handleNotifySubmit} className="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Select / Enter Amount (₹):</span>
            <span className="font-bold text-amber-400">
              = 🪙 {coinsEquivalent.toLocaleString()} Coins
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {RUPEE_PACKS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setRupeesInput(String(amt))}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                  parsedRupees === amt
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                ₹{amt}
              </button>
            ))}
            <input
              type="number"
              min="1"
              max="100000"
              value={rupeesInput}
              onChange={(e) => setRupeesInput(e.target.value)}
              placeholder="₹"
              className="w-20 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={60}
            placeholder="Optional UPI ref / last 4 digits..."
            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />

          {user.topupBlocked ? (
            <div className="bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs px-3 py-2.5 rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>Top-up requests from your account have been blocked by Shantanu.</span>
            </div>
          ) : (
            <button
              type="submit"
              disabled={parsedRupees <= 0}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-500 hover:from-emerald-400 hover:to-green-400 text-slate-950 font-bold text-xs shadow-lg flex items-center justify-center gap-1.5 disabled:opacity-40 transition active:scale-95"
            >
              <Send className="w-3.5 h-3.5" />
              I Paid ₹{parsedRupees} — Notify Shantanu (+🪙 {coinsEquivalent.toLocaleString()})
            </button>
          )}

          {topupStatusMessage && (
            <div className="bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 text-xs px-3 py-2 rounded-xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{topupStatusMessage}</span>
            </div>
          )}
        </form>

        {/* Low-Balance Free Daily Top-Up fallback */}
        {user.chips < 2000 && (
          <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400">Balance under 2,000?</span>
            <button
              type="button"
              onClick={claimDailyTopup}
              className="flex items-center gap-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 px-3 py-1.5 rounded-xl border border-amber-500/40 font-semibold transition active:scale-95"
            >
              <Gift className="w-3.5 h-3.5" /> Claim Free Top-Up
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
