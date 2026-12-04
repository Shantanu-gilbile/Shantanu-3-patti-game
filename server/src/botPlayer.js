import crypto from 'node:crypto';
import { evaluateHand } from '../../shared/handEvaluator.js';
import { getValidBetRange } from '../../shared/bettingRules.js';

export const BOT_ROSTER = [
  { name: 'Bot Arjun', avatar: '🤖' },
  { name: 'Bot Priya', avatar: '🦊' },
  { name: 'Bot Vikram', avatar: '🐺' },
  { name: 'Bot Tara', avatar: '🦅' },
  { name: 'Bot Kabir', avatar: '🥷' }
];

export function createBotProfile(existingPlayers = []) {
  const usedNames = new Set(existingPlayers.map((p) => p.name));
  const candidate = BOT_ROSTER.find((b) => !usedNames.has(b.name)) || {
    name: `Bot #${existingPlayers.length + 1}`,
    avatar: '🤖'
  };

  return {
    id: `bot_${crypto.randomUUID().slice(0, 8)}`,
    name: candidate.name,
    avatar: candidate.avatar,
    isBot: true,
    isReady: true
  };
}

/**
 * Computes a realistic Teen Patti action for a bot on its turn.
 * Returns { action: 'bet' | 'pack' | 'show', amount?: number }
 */
export function decideBotMove(bot, roomState) {
  const { currentStake, pot, config, activeCount } = roomState;
  const { minBet, maxBet, canAffordMin } = getValidBetRange(
    bot.isBlind,
    currentStake,
    config.potLimit,
    pot,
    bot.chips
  );

  if (!canAffordMin) {
    return { action: 'pack' };
  }

  // If blind, mostly chaal with an occasional blind raise
  if (bot.isBlind) {
    if (maxBet > minBet && Math.random() < 0.2) {
      return { action: 'bet', amount: maxBet };
    }
    return { action: 'bet', amount: minBet };
  }

  let evalResult = { type: 1, score: [1, 7] };
  try {
    if (bot.cards && bot.cards.length === 3) {
      evalResult = evaluateHand(bot.cards);
    }
  } catch (e) {
    // fallback weak high card
  }

  const handType = evalResult.type; // 6=Trail, 5=PureSeq, 4=Seq, 3=Color, 2=Pair, 1=HighCard
  const primaryRank = evalResult.score?.[1] || 7;
  const boot = config.bootAmount || 100;

  // Consider calling Show when 2 players remain
  if (activeCount === 2 && pot >= boot * 6) {
    const showCost = currentStake * 2;
    if (bot.chips >= showCost) {
      if (handType >= 4 || (handType === 2 && primaryRank >= 11)) {
        if (Math.random() < 0.45) return { action: 'show' };
      } else if (pot >= boot * 12 && Math.random() < 0.5) {
        return { action: 'show' };
      }
    }
  }

  // Strong hands: Trail, Pure Sequence, Sequence
  if (handType >= 4) {
    if (maxBet > minBet && Math.random() < 0.5) {
      return { action: 'bet', amount: maxBet };
    }
    return { action: 'bet', amount: minBet };
  }

  // Color or strong Pair (9s+)
  if (handType === 3 || (handType === 2 && primaryRank >= 9)) {
    if (maxBet > minBet && Math.random() < 0.25) {
      return { action: 'bet', amount: maxBet };
    }
    return { action: 'bet', amount: minBet };
  }

  // Low Pair or High Card Ace/King
  if (handType === 2 || primaryRank >= 13) {
    if (minBet > boot * 10 && Math.random() < 0.55) {
      return { action: 'pack' };
    }
    return { action: 'bet', amount: minBet };
  }

  // Weak High Card: play cheap early bets or occasional bluff, otherwise pack on raises
  if (minBet <= boot * 2) {
    return Math.random() < 0.75 ? { action: 'bet', amount: minBet } : { action: 'pack' };
  }
  if (minBet > boot * 4) {
    return Math.random() < 0.15 ? { action: 'bet', amount: minBet } : { action: 'pack' };
  }
  return Math.random() < 0.3 ? { action: 'bet', amount: minBet } : { action: 'pack' };
}

export function decideBotSideShowAccept(bot) {
  try {
    if (bot.cards && bot.cards.length === 3) {
      const ev = evaluateHand(bot.cards);
      if (ev.type >= 2) return Math.random() < 0.75;
    }
  } catch (e) {
    // ignore
  }
  return Math.random() < 0.45;
}
