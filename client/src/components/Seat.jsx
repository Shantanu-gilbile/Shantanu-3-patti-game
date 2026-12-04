import React from 'react';
import { Card } from './Card';
import { getSeatLayout } from '../utils/seatLayout';
import { Sparkles } from 'lucide-react';

export const Seat = ({
  player,
  isCurrentTurn,
  turnTimeRemaining,
  isDealer,
  positionIndex,
  totalSeats = 6,
  isSelf,
  reaction,
  cardsHidden = false,
  roundState = 'WAITING',
  onToggleHideCards,
  dealtCardCount = 3,
  actionCallout = null
}) => {
  if (!player) return null;

  // Circular timer calculation
  const totalTime = 30;
  const progress = isCurrentTurn ? (turnTimeRemaining / totalTime) * 100 : 0;
  const strokeDashoffset = 100 - progress;

  // Symmetric seat placement based on active player count (4 corners for 4 players, equal spacing for 5-6)
  const { posClass: positionClasses } = getSeatLayout(positionIndex, totalSeats);

  const isSelfCardsMasked = isSelf && cardsHidden && roundState === 'PLAYING' && player.hasSeenCards;
  const canClickToToggle = isSelf && player.hasSeenCards && roundState === 'PLAYING' && onToggleHideCards;
  // At Showdown, reveal EVERY dealt player's cards (including packed players) so everyone sees who held what
  const isShowdownRevealed = roundState === 'SHOWDOWN' && player.cards?.some((c) => c !== '?');
  const isSelfCardsVisible = isSelf && player.hasSeenCards && !isSelfCardsMasked && player.cards?.some((c) => c !== '?');
  const shouldSpreadCards = isShowdownRevealed || isSelfCardsVisible;

  const fanClasses = shouldSpreadCards
    ? ['rotate-0', 'rotate-0', 'rotate-0']
    : [
        '-rotate-6 translate-y-1',
        'rotate-0 -translate-y-0.5',
        'rotate-6 translate-y-1'
      ];

  const calloutColors = {
    emerald: 'bg-emerald-600/95 text-white border-emerald-300',
    amber: 'bg-amber-500/95 text-slate-950 border-yellow-200',
    rose: 'bg-rose-700/95 text-white border-rose-300',
    cyan: 'bg-cyan-600/95 text-white border-cyan-300',
    purple: 'bg-purple-600/95 text-white border-purple-300'
  };

  return (
    <div className={`absolute ${positionClasses} flex flex-col items-center z-20 transition-all duration-300`}>
      {/* Floating Reaction Bubble */}
      {reaction && (
        <div className="absolute -top-11 animate-bounce bg-black/85 px-2.5 py-1 rounded-full text-2xl border border-amber-400 z-50 shadow-xl">
          {reaction.emoji}
        </div>
      )}

      {/* Floating Action Callout Pill */}
      {actionCallout && !reaction && (
        <div className={`absolute -top-8 z-40 whitespace-nowrap text-[10px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-full border shadow-lg animate-callout ${calloutColors[actionCallout.tone] || calloutColors.amber}`}>
          {actionCallout.label}
        </div>
      )}

      {/* Cards Display (Spread clearly when seen or at Showdown, fanned when blind/masked) */}
      <div
        onClick={canClickToToggle ? onToggleHideCards : undefined}
        title={canClickToToggle ? (isSelfCardsMasked ? 'Click to show cards' : 'Click to hide cards') : undefined}
        className={`flex mb-1 sm:mb-1.5 min-h-[54px] sm:min-h-[82px] items-end transition-all duration-300 ${
          shouldSpreadCards ? 'gap-1 sm:gap-1.5 z-30' : '-space-x-3 sm:-space-x-3.5'
        } ${canClickToToggle ? 'cursor-pointer' : ''}`}
      >
        {player.cards && player.cards.length > 0 ? (
          player.cards.slice(0, dealtCardCount).map((card, idx) => (
            <Card
              key={idx}
              card={isSelfCardsMasked ? '?' : card}
              faceDown={card === '?' || isSelfCardsMasked}
              size={shouldSpreadCards || isSelf ? 'md' : 'sm'}
              className={`animate-card-land ${fanClasses[idx % 3]} ${
                player.isWinner ? 'ring-2 ring-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.6)]' : ''
              }`}
            />
          ))
        ) : (
          player.cardCount > 0 && Array.from({ length: Math.min(player.cardCount, dealtCardCount) }).map((_, idx) => (
            <Card key={idx} faceDown={true} size={isSelf ? 'md' : 'sm'} className={`animate-card-land ${fanClasses[idx % 3]}`} />
          ))
        )}
      </div>

      {/* Hand description if available (hidden while player masks cards) */}
      {player.handEvaluation && !isSelfCardsMasked && (
        <span className="text-[10px] font-bold text-amber-300 bg-black/80 px-2 py-0.5 rounded-full border border-amber-500/40 mb-1 shadow">
          {player.handEvaluation.typeName}
        </span>
      )}

      {/* Avatar Container with Timer Ring */}
      <div className="relative flex items-center justify-center">
        {isCurrentTurn && (
          <svg viewBox="0 0 64 64" className="absolute -inset-1 w-12 h-12 sm:w-16 sm:h-16 -rotate-90 pointer-events-none">
            <circle
              cx="32"
              cy="32"
              r="28"
              className="stroke-amber-400/30"
              strokeWidth="4"
              fill="transparent"
            />
            <circle
              cx="32"
              cy="32"
              r="28"
              className="stroke-amber-400 transition-all duration-1000 ease-linear"
              strokeWidth="4"
              strokeDasharray="176"
              strokeDashoffset={`${(strokeDashoffset * 1.76)}`}
              fill="transparent"
              strokeLinecap="round"
            />
          </svg>
        )}

        {/* Player Avatar */}
        <div
          className={`w-10 h-10 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-xl sm:text-3xl bg-slate-900 border-2 shadow-xl relative transition-all ${
            player.isWinner
              ? 'border-amber-400 ring-4 ring-amber-400/50 scale-105 shadow-[0_0_25px_rgba(251,191,36,0.55)]'
              : isCurrentTurn
              ? 'border-amber-400 scale-105 shadow-[0_0_22px_rgba(251,191,36,0.45)]'
              : player.isPacked
              ? 'border-slate-700 opacity-50 grayscale'
              : 'border-slate-600'
          }`}
        >
          {player.customPhoto ? (
            <img
              src={player.customPhoto}
              alt={player.name}
              className="w-full h-full object-cover rounded-full"
              referrerPolicy="no-referrer"
            />
          ) : (
            player.avatar
          )}

          {/* Active Turn Seconds Badge */}
          {isCurrentTurn && turnTimeRemaining > 0 && (
            <div
              className={`absolute -top-1.5 -left-1.5 text-[10px] leading-none font-black rounded-full px-1.5 py-1 border border-slate-950 shadow ${
                turnTimeRemaining <= 7
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'bg-amber-400 text-slate-950'
              }`}
            >
              {turnTimeRemaining}s
            </div>
          )}

          {/* Dealer Chip Indicator */}
          {isDealer && (
            <div className="absolute -top-1 -right-1 bg-amber-400 text-slate-950 text-[10px] leading-none font-black rounded-full w-5 h-5 flex items-center justify-center border border-white shadow">
              D
            </div>
          )}

          {/* Winner Ribbon with Exact Amount Won */}
          {player.isWinner && (
            <div className="absolute -bottom-2.5 whitespace-nowrap bg-gradient-to-r from-amber-500 to-yellow-400 text-black text-[10px] leading-none font-extrabold uppercase px-2 py-1 rounded-full shadow-lg flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5" />
              {player.wonAmount > 0 ? `+🪙${player.wonAmount.toLocaleString()}` : 'Won'}
            </div>
          )}
        </div>
      </div>

      {/* Player Info Box */}
      <div className="bg-slate-950/85 backdrop-blur-md px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md border border-slate-700/70 shadow-lg text-center mt-1 min-w-[74px] sm:min-w-[94px]">
        <div className="flex items-center justify-center gap-1">
          <span className="text-[10px] sm:text-xs font-semibold text-slate-200 truncate max-w-[60px] sm:max-w-[74px]">
            {player.name} {isSelf && '(You)'}
          </span>
          {player.isBot && (
            <span className="text-[8px] bg-cyan-950 text-cyan-300 border border-cyan-500/40 px-1 rounded font-bold uppercase">
              BOT
            </span>
          )}
          {!player.isConnected && (
            <span className="text-[10px] text-rose-400 font-bold" title="Disconnected">⚡</span>
          )}
        </div>

        <div className="flex items-center justify-center gap-1 text-amber-400 font-bold text-xs">
          <span>🪙</span>
          <span>{player.chips.toLocaleString()}</span>
        </div>

        {/* Status badges */}
        <div className="mt-0.5 flex items-center justify-center gap-1">
          {player.isSpectating ? (
            <span className="text-[9px] bg-slate-800 text-amber-300 px-1.5 rounded font-bold uppercase">
              Next Round
            </span>
          ) : player.isPacked ? (
            <span className="text-[9px] bg-rose-950/80 text-rose-400 px-1.5 rounded font-bold uppercase">
              Packed
            </span>
          ) : player.isBlind ? (
            <span className="text-[9px] bg-blue-950/80 text-blue-300 px-1.5 rounded font-bold uppercase">
              Blind
            </span>
          ) : (
            <span className="text-[9px] bg-emerald-950/80 text-emerald-300 px-1.5 rounded font-bold uppercase">
              Seen
            </span>
          )}

          {player.currentBet > 0 && (
            <span className="text-[9px] text-slate-400">
              +{player.currentBet}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
