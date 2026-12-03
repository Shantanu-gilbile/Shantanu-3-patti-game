import React, { useState, useEffect, useRef } from 'react';
import { useGame } from '../context/GameContext';
import { Seat } from './Seat';
import { Card } from './Card';
import { ActionBar } from './ActionBar';
import { ChatBox } from './ChatBox';
import confetti from 'canvas-confetti';
import {
  Volume2,
  VolumeX,
  Share2,
  MessageSquare,
  LogOut,
  Play,
  CheckCircle,
  HelpCircle,
  Coins,
  RotateCcw
} from 'lucide-react';
import { sounds } from '../utils/audio';

const SEAT_DEST_COORDS = [
  { x: '50%', y: '86%', rot: '0deg' },    // 0: Bottom Center (Self)
  { x: '13%', y: '68%', rot: '-18deg' },  // 1: Bottom Left
  { x: '13%', y: '28%', rot: '-12deg' },  // 2: Top Left
  { x: '50%', y: '10%', rot: '0deg' },    // 3: Top Center
  { x: '87%', y: '28%', rot: '12deg' },   // 4: Top Right
  { x: '87%', y: '68%', rot: '18deg' }    // 5: Bottom Right
];

export const Table = ({ onLeaveRoom }) => {
  const {
    gameState,
    user,
    socket,
    chatMessages,
    reactions,
    errorMessage,
    muted,
    toggleSound
  } = useGame();

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showHandRanksModal, setShowHandRanksModal] = useState(false);
  const [showRestartModal, setShowRestartModal] = useState(false);
  const [localTurnTime, setLocalTurnTime] = useState(30);
  const [cardsHidden, setCardsHidden] = useState(false);
  const [isDealing, setIsDealing] = useState(false);
  const [isShuffling, setIsShuffling] = useState(false);
  const [flyingCards, setFlyingCards] = useState([]);
  const [flyingChips, setFlyingChips] = useState([]);
  const [dealtCounts, setDealtCounts] = useState({});
  const [actionCallouts, setActionCallouts] = useState({});
  const [nextRoundCountdown, setNextRoundCountdown] = useState(0);

  const prevRoundNumberRef = useRef(null);
  const prevActionKeyRef = useRef(null);
  const dealTimersRef = useRef([]);

  // Clear dealing animation timers helper
  const clearDealTimers = () => {
    dealTimersRef.current.forEach((t) => clearTimeout(t));
    dealTimersRef.current = [];
  };

  // Realistic shuffle + slower clockwise card distribution when a round starts
  useEffect(() => {
    if (!gameState) return;

    if (prevRoundNumberRef.current === null) {
      prevRoundNumberRef.current = gameState.roundNumber || 0;
      return;
    }

    if (gameState.roundState !== 'PLAYING') {
      clearDealTimers();
      setIsDealing(false);
      setIsShuffling(false);
      setFlyingCards([]);
      setDealtCounts({});
      prevRoundNumberRef.current = gameState.roundNumber || 0;
      return;
    }

    if (gameState.roundNumber > prevRoundNumberRef.current) {
      prevRoundNumberRef.current = gameState.roundNumber;
      clearDealTimers();

      const players = gameState.players || [];
      const maxP = gameState.config?.maxPlayers || 6;
      const selfP = players.find((p) => p.id === user.id);
      const selfSeat = selfP ? selfP.seatIndex : 0;

      // Build clockwise dealing order starting left of dealer
      const dealOrder = [];
      for (let offset = 1; offset <= players.length; offset++) {
        const idx = (gameState.dealerIndex + offset) % players.length;
        const p = players[idx];
        if (p && (p.cardCount > 0 || (p.cards && p.cards.length > 0))) {
          const relIdx = (p.seatIndex - selfSeat + maxP) % maxP;
          dealOrder.push({ id: p.id, relIdx });
        }
      }

      if (dealOrder.length === 0) return;

      setIsDealing(true);
      setIsShuffling(true);
      setDealtCounts({});
      setFlyingCards([]);
      sounds.playCardShuffle();

      const SHUFFLE_MS = 400;
      const STEP_MS = 210;
      const FLY_MS = 420;
      const totalCards = dealOrder.length * 3;

      const stopShuffleTimer = setTimeout(() => {
        setIsShuffling(false);
      }, SHUFFLE_MS);
      dealTimersRef.current.push(stopShuffleTimer);

      for (let step = 0; step < totalCards; step++) {
        const target = dealOrder[step % dealOrder.length];
        const coords = SEAT_DEST_COORDS[target.relIdx % 6];
        const flyId = `${gameState.roundNumber}-${step}`;
        const launchAt = SHUFFLE_MS + step * STEP_MS;

        const launchTimer = setTimeout(() => {
          sounds.playCardDeal();
          setFlyingCards((prev) => [
            ...prev,
            { id: flyId, destX: coords.x, destY: coords.y, destRot: coords.rot }
          ]);
        }, launchAt);

        const landTimer = setTimeout(() => {
          setFlyingCards((prev) => prev.filter((c) => c.id !== flyId));
          setDealtCounts((prev) => ({
            ...prev,
            [target.id]: (prev[target.id] || 0) + 1
          }));
        }, launchAt + FLY_MS);

        dealTimersRef.current.push(launchTimer, landTimer);
      }

      const finishTimer = setTimeout(() => {
        setIsDealing(false);
        setIsShuffling(false);
        setFlyingCards([]);
      }, SHUFFLE_MS + (totalCards - 1) * STEP_MS + FLY_MS + 140);

      dealTimersRef.current.push(finishTimer);
    }
  }, [gameState?.roundState, gameState?.roundNumber]);

  useEffect(() => {
    return () => clearDealTimers();
  }, []);

  // Spawn flying chips + floating seat callouts on player actions
  useEffect(() => {
    if (!gameState?.lastAction) return;
    const act = gameState.lastAction;
    const actionKey = `${gameState.roundNumber}-${gameState.pot}-${act.type}-${act.playerId || ''}-${act.message}`;
    if (prevActionKeyRef.current === actionKey) return;
    prevActionKeyRef.current = actionKey;

    const players = gameState.players || [];
    const maxP = gameState.config?.maxPlayers || 6;
    const selfP = players.find((p) => p.id === user.id);
    const selfSeat = selfP ? selfP.seatIndex : 0;

    const spawnChipFrom = (player) => {
      const relIdx = (player.seatIndex - selfSeat + maxP) % maxP;
      const coords = SEAT_DEST_COORDS[relIdx % 6];
      const chipId = `chip-${Date.now()}-${player.id}-${Math.random()}`;
      setFlyingChips((prev) => [...prev, { id: chipId, srcX: coords.x, srcY: coords.y }]);
      setTimeout(() => {
        setFlyingChips((prev) => prev.filter((c) => c.id !== chipId));
      }, 600);
    };

    if (act.type === 'BOOT') {
      players.filter((p) => !p.isPacked && p.isConnected).forEach(spawnChipFrom);
    } else if (act.playerId && ['CHAAL', 'RAISE', 'SHOW', 'SIDESHOW_REQUEST'].includes(act.type)) {
      const actor = players.find((p) => p.id === act.playerId);
      if (actor) spawnChipFrom(actor);
    }

    if (act.playerId && ['CHAAL', 'RAISE', 'PACK', 'SEE_CARDS', 'SHOW', 'SIDESHOW_REQUEST'].includes(act.type)) {
      const calloutMap = {
        CHAAL: { label: `Chaal 🪙${act.amount}`, tone: 'emerald' },
        RAISE: { label: `Raise 🪙${act.amount}!`, tone: 'amber' },
        PACK: { label: 'Packed', tone: 'rose' },
        SEE_CARDS: { label: 'Seen Cards', tone: 'cyan' },
        SHOW: { label: `Show! 🪙${act.amount}`, tone: 'purple' },
        SIDESHOW_REQUEST: { label: 'Side Show?', tone: 'amber' }
      };
      const callout = calloutMap[act.type];
      if (callout) {
        const pid = act.playerId;
        setActionCallouts((prev) => ({ ...prev, [pid]: callout }));
        setTimeout(() => {
          setActionCallouts((prev) => {
            if (prev[pid] !== callout) return prev;
            const copy = { ...prev };
            delete copy[pid];
            return copy;
          });
        }, 2300);
      }
    }
  }, [gameState?.lastAction, gameState?.pot, gameState?.roundNumber]);

  // Reset local card visibility when a new round starts or at showdown
  useEffect(() => {
    if (gameState?.roundState !== 'PLAYING') {
      setCardsHidden(false);
    }
  }, [gameState?.roundNumber, gameState?.roundState]);

  // Showdown next-round countdown timer
  useEffect(() => {
    if (gameState?.roundState !== 'SHOWDOWN') {
      setNextRoundCountdown(0);
      return;
    }
    const delay = gameState.config?.showdownDelaySeconds || 5;
    setNextRoundCountdown(delay);
    const interval = setInterval(() => {
      setNextRoundCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [gameState?.roundState, gameState?.roundNumber]);

  // Sync and smoothly count down turn timer + warning ticks in final 5 seconds
  useEffect(() => {
    if (!gameState || gameState.roundState !== 'PLAYING') {
      setLocalTurnTime(0);
      return;
    }
    setLocalTurnTime(gameState.turnTimeRemaining ?? 30);
    const interval = setInterval(() => {
      setLocalTurnTime((prev) => {
        const next = prev > 0 ? prev - 1 : 0;
        if (next > 0 && next <= 5 && gameState.currentTurnPlayerId === user.id) {
          sounds.playTick();
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [gameState?.roundState, gameState?.currentTurnPlayerId, gameState?.turnTimeRemaining, gameState?.roundNumber, gameState?.pot]);

  // Trigger confetti when self wins
  useEffect(() => {
    if (gameState?.roundState === 'SHOWDOWN') {
      const selfWon = gameState.players.some(p => p.id === user.id && p.isWinner);
      if (selfWon) {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 }
        });
      }
    }
  }, [gameState?.roundState]);

  if (!gameState) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-300">
        <div className="w-8 h-8 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mb-4" />
        <p>Connecting to game table...</p>
      </div>
    );
  }

  // Find self player
  const selfPlayer = gameState.players.find(p => p.id === user.id);
  const isHost = gameState.hostId === user.id;

  // Re-orient seats so self is always at seat 0 (bottom)
  const totalSeats = gameState.config.maxPlayers || 6;
  const selfSeatIndex = selfPlayer ? selfPlayer.seatIndex : 0;

  const orientedPlayers = gameState.players.map(p => {
    // Relative position offset from self
    const relativeIndex = (p.seatIndex - selfSeatIndex + totalSeats) % totalSeats;
    return {
      ...p,
      relativeIndex
    };
  });

  const handleAction = (event, data = {}) => {
    socket.emit(event, {
      roomId: gameState.roomId,
      playerId: user.id,
      ...data
    });
  };

  const handleShareLink = () => {
    const url = `${window.location.origin}?room=${gameState.roomId}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleSideShowResponse = (accepted) => {
    socket.emit('action:side_show_response', {
      roomId: gameState.roomId,
      playerId: user.id,
      accepted
    });
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-between overflow-hidden relative select-none">
      {/* Top Header Bar */}
      <header className="bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-4 py-2.5 flex items-center justify-between z-30 shadow-md">
        <div className="flex items-center gap-3">
          <button
            onClick={onLeaveRoom}
            className="flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300 bg-rose-950/40 hover:bg-rose-950/80 px-2.5 py-1.5 rounded-xl border border-rose-900/50 transition active:scale-95"
          >
            <LogOut className="w-3.5 h-3.5" /> Leave
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-white">{gameState.roomName}</span>
              <span className="text-[10px] bg-slate-800 text-amber-300 font-mono px-2 py-0.5 rounded-full border border-slate-700">
                Code: {gameState.roomId}
              </span>
            </div>
            <span className="text-[10px] text-slate-400">
              Boot: 🪙{gameState.config.bootAmount} • Pot Limit: 🪙{gameState.config.potLimit.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Header Right Controls */}
        <div className="flex items-center gap-2">
          {/* Host Restart Button */}
          {isHost && (
            <button
              onClick={() => setShowRestartModal(true)}
              className="flex items-center gap-1 text-xs bg-slate-800 hover:bg-slate-700 text-amber-400 px-2.5 py-2 rounded-xl border border-amber-500/30 transition active:scale-95"
              title="Restart Game"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Restart</span>
            </button>
          )}

          {/* Rules / Hand rankings guide button */}
          <button
            onClick={() => setShowHandRanksModal(true)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
            title="Hand Rankings"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {/* Share Room Button */}
          <button
            onClick={handleShareLink}
            className="flex items-center gap-1 text-xs bg-slate-800 hover:bg-slate-700 text-amber-300 px-2.5 py-2 rounded-xl border border-slate-700 transition active:scale-95"
            title="Copy Invite Link"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{copiedLink ? 'Copied!' : 'Share'}</span>
          </button>

          {/* Sound Toggle */}
          <button
            onClick={toggleSound}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Chat Toggle */}
          <button
            onClick={() => setIsChatOpen(!isChatOpen)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-amber-300 relative transition"
          >
            <MessageSquare className="w-4 h-4" />
            {chatMessages.length > 0 && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-400 rounded-full animate-ping" />
            )}
          </button>
        </div>
      </header>

      {/* Error Toast */}
      {errorMessage && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 bg-rose-900/90 text-rose-100 border border-rose-500 text-xs px-4 py-2 rounded-xl shadow-2xl z-50 animate-bounce">
          {errorMessage}
        </div>
      )}

      {/* Side Show Request Modal for Target Player */}
      {gameState.sideShowRequest && gameState.sideShowRequest.toPlayerId === user.id && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-amber-500/50 rounded-2xl p-5 max-w-sm w-full text-center shadow-2xl">
            <h4 className="text-base font-bold text-amber-400 mb-2">Side Show Requested!</h4>
            <p className="text-xs text-slate-300 mb-4">
              Another player has asked to compare cards with you. The one with the lower hand will be packed!
            </p>
            <div className="flex justify-center gap-3">
              <button
                onClick={() => handleSideShowResponse(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded-xl font-bold"
              >
                Decline
              </button>
              <button
                onClick={() => handleSideShowResponse(true)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs rounded-xl font-bold"
              >
                Accept Side Show
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Pot & Round HUD (Always visible on top, never covered by cards) */}
      <div className="bg-slate-900/75 backdrop-blur-md border-b border-amber-500/20 px-4 py-2 flex flex-wrap items-center justify-center gap-3 sm:gap-6 z-30 shadow-lg">
        <div className="flex items-center gap-2 bg-black/60 px-3.5 py-1 rounded-full border border-amber-500/40">
          <Coins className="w-4 h-4 text-amber-400 animate-pulse" />
          <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Pot Size:</span>
          <span className="text-sm sm:text-base font-black text-amber-400 font-cinzel">
            🪙 {gameState.pot.toLocaleString()}
          </span>
        </div>

        <div className="flex items-center gap-1.5 bg-black/40 px-3 py-1 rounded-full border border-white/10 text-xs">
          <span className="text-slate-400">Stake:</span>
          <span className="text-amber-300 font-bold">🪙 {gameState.currentStake.toLocaleString()}</span>
        </div>

        <span className="text-[11px] font-cinzel tracking-widest uppercase text-amber-300/90 bg-slate-800/80 px-3 py-1 rounded-full border border-slate-700">
          {gameState.roundState === 'WAITING'
            ? 'WAITING TO START'
            : gameState.roundState === 'SHOWDOWN'
            ? `ROUND ${gameState.roundNumber} • SHOWDOWN`
            : `ROUND ${gameState.roundNumber}`}
        </span>
      </div>

      {/* Middle Game Area (Oval Poker Table) */}
      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:px-8 sm:py-14 relative">
        <div className="w-full max-w-4xl aspect-[16/10] sm:aspect-[16/9] max-h-[60vh] rounded-[100px] sm:rounded-[180px] bg-gradient-to-b from-[#195b32] via-[#0f3d20] to-[#0a2c16] border-[10px] sm:border-[16px] border-[#2c180e] shadow-[inset_0_0_80px_rgba(0,0,0,0.8),0_20px_50px_rgba(0,0,0,0.9)] relative flex items-center justify-center">
          {/* Subtle table felt inner pattern & casino markings */}
          <div className="absolute inset-4 rounded-[80px] sm:rounded-[160px] border border-amber-400/20 pointer-events-none opacity-40" />
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none opacity-15">
            <span className="font-cinzel text-xs sm:text-base tracking-[0.35em] text-amber-200 uppercase -translate-y-12 sm:-translate-y-16">
              ♠ Teen Patti • 3 Cards ♣
            </span>
          </div>

          {/* Flying Casino Chips to Center Pot */}
          {flyingChips.map((fc) => (
            <div
              key={fc.id}
              style={{ '--src-x': fc.srcX, '--src-y': fc.srcY }}
              className="absolute z-40 pointer-events-none animate-fly-chip"
            >
              <div className="w-6 h-6 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-600 border-2 border-dashed border-white shadow-lg flex items-center justify-center text-[10px] font-black text-slate-950">
                ★
              </div>
            </div>
          ))}

          {/* Center Deck & Flying Card Distribution Overlay */}
          {isDealing && gameState.roundState === 'PLAYING' && (
            <>
              {/* Center Deck Stack */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none flex flex-col items-center">
                <div className={`relative ${isShuffling ? 'animate-deck-shuffle' : ''}`}>
                  <div className="absolute -top-1 -left-1 opacity-75">
                    <Card faceDown={true} size="sm" />
                  </div>
                  <div className="absolute -top-0.5 -left-0.5 opacity-90">
                    <Card faceDown={true} size="sm" />
                  </div>
                  <Card faceDown={true} size="sm" className="shadow-2xl" />
                </div>
                <span className="mt-2 text-[10px] font-cinzel tracking-widest uppercase text-amber-300 bg-black/80 px-3 py-0.5 rounded-full border border-amber-500/40 shadow">
                  {isShuffling ? 'Shuffling Deck...' : 'Dealing Cards...'}
                </span>
              </div>

              {/* Flying Cards Animating to Seats */}
              {flyingCards.map((fc) => (
                <div
                  key={fc.id}
                  style={{
                    '--dest-x': fc.destX,
                    '--dest-y': fc.destY,
                    '--dest-rot': fc.destRot
                  }}
                  className="absolute z-40 pointer-events-none animate-fly-card"
                >
                  <Card faceDown={true} size="sm" className="shadow-2xl" />
                </div>
              ))}
            </>
          )}

          {/* Center: Round Summary, Last Action & Host Controls */}
          <div className="flex flex-col items-center justify-center z-30 text-center max-w-xs sm:max-w-sm px-2">
            {/* Round Winnings Summary (shown after each round in SHOWDOWN and WAITING) */}
            {gameState.lastRoundSummary && gameState.roundState !== 'PLAYING' && (
              <div className="mb-2 bg-slate-950/90 backdrop-blur-md border border-amber-500/50 rounded-2xl px-4 py-2.5 shadow-2xl w-full animate-fade-in">
                <div className="flex items-center justify-between text-[10px] font-cinzel uppercase tracking-widest text-amber-400 mb-1">
                  <span>Round {gameState.lastRoundSummary.roundNumber} Result</span>
                  {gameState.roundState === 'SHOWDOWN' && nextRoundCountdown > 0 && (
                    <span className="text-slate-300 font-sans lowercase tracking-normal">
                      next in {nextRoundCountdown}s
                    </span>
                  )}
                </div>
                <div className="space-y-1">
                  {gameState.lastRoundSummary.winners.map((w) => (
                    <div key={w.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 truncate">
                        <span>{w.avatar}</span>
                        <span className="font-bold text-white truncate">{w.name}</span>
                        {w.handName && (
                          <span className="text-[10px] text-amber-300/90 bg-amber-500/10 px-1.5 py-0.5 rounded">
                            {w.handName}
                          </span>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-extrabold text-emerald-400">
                          +🪙 {w.wonAmount.toLocaleString()}
                        </span>
                        {w.netGain >= 0 && (
                          <span className="text-[10px] text-slate-400 ml-1">
                            (Net +{w.netGain.toLocaleString()})
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Felt Poker Chip Stack (visible during active play when not dealing) */}
            {gameState.roundState === 'PLAYING' && !isDealing && gameState.pot > 0 && (
              <div className="mb-2 pointer-events-none flex flex-col items-center justify-center gap-1 opacity-95">
                <div className="flex -space-x-1.5">
                  <div className="w-5 h-5 rounded-full bg-rose-600 border-2 border-dashed border-white shadow-md" />
                  <div className="w-5 h-5 rounded-full bg-blue-600 border-2 border-dashed border-white shadow-md" />
                  <div className="w-5 h-5 rounded-full bg-amber-400 border-2 border-dashed border-slate-900 shadow-md" />
                </div>
              </div>
            )}

            {/* Last Action Broadcast Toast */}
            {gameState.lastAction && !isDealing && (
              <div className="bg-slate-900/90 border border-slate-700/80 px-3 py-1 rounded-full text-[11px] text-slate-200 max-w-[280px] truncate shadow">
                {gameState.lastAction.message}
              </div>
            )}

            {/* Host / Ready Controls if Waiting */}
            {gameState.roundState === 'WAITING' && (
              <div className="mt-3 flex flex-col items-center gap-2">
                <button
                  onClick={() => handleAction('game:ready')}
                  className={`px-4 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                    selfPlayer?.isReady
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  {selfPlayer?.isReady ? 'Ready!' : 'Ready Up'}
                </button>

                {isHost && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      onClick={() => handleAction('game:start')}
                      className="px-5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 shadow-lg flex items-center gap-1.5 hover:from-amber-400 hover:to-yellow-400 transition active:scale-95"
                    >
                      <Play className="w-3.5 h-3.5" /> Start Round (Host)
                    </button>

                    <button
                      onClick={() => setShowRestartModal(true)}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 shadow-lg flex items-center gap-1.5 transition active:scale-95"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restart
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Host Restart shortcut during Showdown */}
            {gameState.roundState === 'SHOWDOWN' && isHost && (
              <div className="mt-3">
                <button
                  onClick={() => setShowRestartModal(true)}
                  className="px-4 py-1.5 rounded-xl text-xs font-bold bg-slate-800/90 hover:bg-slate-700 text-amber-300 border border-amber-500/40 shadow flex items-center gap-1.5 transition active:scale-95"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Restart Table
                </button>
              </div>
            )}
          </div>

          {/* Render Player Seats */}
          {orientedPlayers.map((player) => {
            const playerReaction = reactions.find(r => r.playerId === player.id);
            return (
              <Seat
                key={player.id}
                player={player}
                isCurrentTurn={gameState.currentTurnPlayerId === player.id}
                turnTimeRemaining={localTurnTime}
                isDealer={gameState.players[gameState.dealerIndex]?.id === player.id}
                positionIndex={player.relativeIndex}
                isSelf={player.id === user.id}
                reaction={playerReaction}
                cardsHidden={cardsHidden}
                roundState={gameState.roundState}
                onToggleHideCards={() => setCardsHidden((h) => !h)}
                dealtCardCount={isDealing ? (dealtCounts[player.id] ?? 0) : 3}
                actionCallout={actionCallouts[player.id] || null}
              />
            );
          })}
        </div>
      </main>

      {/* Bottom Floating Action Bar */}
      <footer className="p-3 sm:p-4 z-30">
        <ActionBar
          gameState={gameState}
          selfPlayer={selfPlayer}
          onAction={handleAction}
          disabled={gameState.roundState !== 'PLAYING'}
          cardsHidden={cardsHidden}
          onToggleHideCards={() => setCardsHidden((h) => !h)}
          isDealing={isDealing}
        />
      </footer>

      {/* Chat & Quick Reaction Slide-out Drawer */}
      <ChatBox
        chatMessages={chatMessages}
        onSendMessage={(msg) => socket.emit('chat:send', {
          roomId: gameState.roomId,
          sender: { id: user.id, name: user.name },
          message: msg
        })}
        onSendReaction={(emoji) => socket.emit('chat:reaction', {
          roomId: gameState.roomId,
          playerId: user.id,
          emoji
        })}
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
      />

      {/* Restart Options Modal */}
      {showRestartModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-slate-900 border border-amber-500/40 rounded-3xl p-6 max-w-sm w-full shadow-2xl text-center">
            <div className="w-12 h-12 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mx-auto mb-3 text-amber-400">
              <RotateCcw className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-amber-400 mb-1 font-cinzel">Restart Game</h3>
            <p className="text-xs text-slate-400 mb-5">
              Choose how you want to restart the table for all players.
            </p>

            <div className="space-y-2.5">
              <button
                onClick={() => {
                  handleAction('game:restart', { resetChips: false });
                  setShowRestartModal(false);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold transition active:scale-95"
              >
                Restart Round (Keep Current Chips)
              </button>

              <button
                onClick={() => {
                  handleAction('game:restart', { resetChips: true });
                  setShowRestartModal(false);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-bold shadow-lg transition active:scale-95"
              >
                Full Restart (Reset Chips to 10,000)
              </button>

              <button
                onClick={() => setShowRestartModal(false)}
                className="w-full py-2 px-4 rounded-xl text-slate-400 hover:text-white text-xs font-medium transition"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hand Rankings Rules Modal */}
      {showHandRanksModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl text-xs">
            <h3 className="text-base font-bold text-amber-400 mb-3 font-cinzel">Teen Patti Hand Rankings</h3>
            <div className="space-y-2.5 text-slate-300">
              <div className="bg-slate-800/80 p-2 rounded-xl border border-slate-700/60">
                <span className="font-bold text-amber-400 block">1. Trail / Trio / Set (Three of a kind)</span>
                Three cards of the same rank (e.g. A-A-A is highest, 2-2-2 is lowest).
              </div>
              <div className="bg-slate-800/80 p-2 rounded-xl border border-slate-700/60">
                <span className="font-bold text-amber-400 block">2. Pure Sequence (Straight Flush)</span>
                Three consecutive cards of the same suit. A-K-Q is highest, <b>A-2-3 is second highest</b>, then K-Q-J down to 4-3-2.
              </div>
              <div className="bg-slate-800/80 p-2 rounded-xl border border-slate-700/60">
                <span className="font-bold text-amber-400 block">3. Sequence (Normal Straight)</span>
                Three consecutive cards not of the same suit. Order is A-K-Q, <b>A-2-3</b>, K-Q-J ... 4-3-2.
              </div>
              <div className="bg-slate-800/80 p-2 rounded-xl border border-slate-700/60">
                <span className="font-bold text-amber-400 block">4. Color (Flush)</span>
                Three cards of the same suit that are not in sequence. High card breaks ties.
              </div>
              <div className="bg-slate-800/80 p-2 rounded-xl border border-slate-700/60">
                <span className="font-bold text-amber-400 block">5. Pair (Double)</span>
                Two cards of the same rank. Highest pair wins; third card acts as kicker.
              </div>
              <div className="bg-slate-800/80 p-2 rounded-xl border border-slate-700/60">
                <span className="font-bold text-amber-400 block">6. High Card</span>
                When no other combination is formed. Highest card wins.
              </div>
            </div>
            <button
              onClick={() => setShowHandRanksModal(false)}
              className="mt-4 w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs transition"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
