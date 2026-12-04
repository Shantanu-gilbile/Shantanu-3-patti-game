import React from 'react';
import { BookOpen, X, Eye, Coins, ShieldX, Sparkles, Clock } from 'lucide-react';

export const HowToPlayModal = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="bg-slate-900 border border-amber-500/40 rounded-3xl p-5 sm:p-6 max-w-lg w-full max-h-[88vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-amber-400" />
            <h3 className="text-base sm:text-lg font-bold text-amber-400 font-cinzel">
              How to Play 3 Patti (Simple Guide)
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs sm:text-sm text-slate-300 leading-relaxed">
          <div className="bg-slate-800/70 p-3 rounded-2xl border border-slate-700/70">
            <h4 className="font-bold text-amber-300 mb-1 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" /> 1. Goal of the Game
            </h4>
            <p className="text-xs text-slate-300">
              Every player gets <b>3 face-down cards</b> and puts a small starting bet (<b>Boot</b>) into the center pot.
              Win the pot either by having the <b>best 3-card hand</b> at Showdown, or by getting everyone else to fold (<b>Pack</b>).
            </p>
          </div>

          <div className="bg-slate-800/70 p-3 rounded-2xl border border-slate-700/70">
            <h4 className="font-bold text-cyan-300 mb-1 flex items-center gap-1.5">
              <Eye className="w-4 h-4" /> 2. Blind vs. Seen
            </h4>
            <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
              <li><b>Blind:</b> Play without looking at your cards — your bet is <b>1×</b> the current stake (cheaper!).</li>
              <li><b>Seen:</b> Click <b>See Cards</b> to look at your 3 cards — after looking, your bet is <b>2×</b> the current stake.</li>
              <li>You can click <b>Hide Cards</b> anytime so people near your screen can&apos;t peek.</li>
            </ul>
          </div>

          <div className="bg-slate-800/70 p-3 rounded-2xl border border-slate-700/70">
            <h4 className="font-bold text-emerald-300 mb-1 flex items-center gap-1.5">
              <Coins className="w-4 h-4" /> 3. Your Actions on Your Turn
            </h4>
            <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
              <li><b>Chaal:</b> Pay the current bet to stay in the round.</li>
              <li><b>Raise:</b> Use the slider to increase the bet (up to 2×).</li>
              <li><b>Pack:</b> Give up your hand for this round if your cards are weak.</li>
              <li><b>Show:</b> Available when only <b>2 players</b> remain — reveals everyone&apos;s cards to decide the winner!</li>
              <li><b>Side Show:</b> As a Seen player, ask the previous Seen player to privately compare cards (the weaker hand packs).</li>
            </ul>
          </div>

          <div className="bg-slate-800/70 p-3 rounded-2xl border border-slate-700/70">
            <h4 className="font-bold text-rose-300 mb-1 flex items-center gap-1.5">
              <Clock className="w-4 h-4" /> 4. Good to Know
            </h4>
            <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
              <li>You have <b>30 seconds</b> per turn (if time runs out, you auto-Pack).</li>
              <li>If you join while a round is already running, you sit out and automatically join the next round!</li>
              <li><b>A-2-3</b> is the <b>2nd highest sequence</b> (right below A-K-Q and above K-Q-J).</li>
            </ul>
          </div>
        </div>

        <button
          onClick={onClose}
          className="mt-4 w-full bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-bold py-2.5 rounded-xl text-xs shadow-lg transition active:scale-95"
        >
          Got It, Let&apos;s Play!
        </button>
      </div>
    </div>
  );
};
