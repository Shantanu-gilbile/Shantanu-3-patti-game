import React from 'react';
import { Trophy } from 'lucide-react';

const RANKINGS = [
  {
    type: 6,
    rank: '1',
    name: 'Trail / Set',
    desc: 'Three of a kind',
    cards: [
      { r: 'A', s: '♠', red: false },
      { r: 'A', s: '♥', red: true },
      { r: 'A', s: '♦', red: true }
    ]
  },
  {
    type: 5,
    rank: '2',
    name: 'Pure Sequence',
    desc: 'Same-suit run (A-2-3 is #2)',
    cards: [
      { r: 'A', s: '♠', red: false },
      { r: 'K', s: '♠', red: false },
      { r: 'Q', s: '♠', red: false }
    ]
  },
  {
    type: 4,
    rank: '3',
    name: 'Sequence',
    desc: 'Any-suit run',
    cards: [
      { r: 'A', s: '♠', red: false },
      { r: '2', s: '♥', red: true },
      { r: '3', s: '♦', red: true }
    ]
  },
  {
    type: 3,
    rank: '4',
    name: 'Color (Flush)',
    desc: 'All 3 same suit',
    cards: [
      { r: 'K', s: '♥', red: true },
      { r: 'J', s: '♥', red: true },
      { r: '9', s: '♥', red: true }
    ]
  },
  {
    type: 2,
    rank: '5',
    name: 'Pair',
    desc: 'Two matching ranks',
    cards: [
      { r: 'Q', s: '♠', red: false },
      { r: 'Q', s: '♦', red: true },
      { r: '7', s: '♣', red: false }
    ]
  },
  {
    type: 1,
    rank: '6',
    name: 'High Card',
    desc: 'Highest card wins',
    cards: [
      { r: 'A', s: '♣', red: false },
      { r: 'J', s: '♦', red: true },
      { r: '8', s: '♠', red: false }
    ]
  }
];

const MiniCard = ({ r, s, red }) => (
  <div
    className={`w-6 h-8 rounded-[4px] bg-white border border-slate-300 shadow-sm flex flex-col items-center justify-center leading-none select-none ${
      red ? 'text-rose-600' : 'text-slate-900'
    }`}
  >
    <span className="text-[9px] font-black">{r}</span>
    <span className="text-[9px]">{s}</span>
  </div>
);

export const HandRankingsPanel = ({ activeHandType = null, compact = false }) => {
  return (
    <div
      className={`bg-slate-950/85 backdrop-blur-md border border-amber-500/25 rounded-2xl shadow-2xl ${
        compact ? 'p-3' : 'p-3.5'
      }`}
    >
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
        <div className="flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5 text-amber-400" />
          <h3 className="text-xs font-bold font-cinzel tracking-wider text-amber-400 uppercase">
            3 Patti Rules
          </h3>
        </div>
        <span className="text-[9px] text-slate-400 uppercase tracking-wider">High → Low</span>
      </div>

      <div className="space-y-1.5">
        {RANKINGS.map((item) => {
          const isMatch = activeHandType === item.type;
          return (
            <div
              key={item.type}
              className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl border transition ${
                isMatch
                  ? 'bg-amber-500/15 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.2)]'
                  : 'bg-slate-900/75 border-slate-800/80'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`w-4 h-4 rounded-full text-[9px] font-black flex items-center justify-center shrink-0 ${
                      item.rank === '1'
                        ? 'bg-amber-400 text-slate-950'
                        : isMatch
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {item.rank}
                  </span>
                  <span
                    className={`text-[11px] font-bold truncate ${
                      isMatch ? 'text-amber-300' : 'text-slate-100'
                    }`}
                  >
                    {item.name}
                  </span>
                </div>
                <p className="text-[9px] text-slate-400 pl-5 truncate">{item.desc}</p>
              </div>

              <div className="flex items-center -space-x-1 shrink-0">
                {item.cards.map((c, idx) => (
                  <MiniCard key={idx} r={c.r} s={c.s} red={c.red} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
