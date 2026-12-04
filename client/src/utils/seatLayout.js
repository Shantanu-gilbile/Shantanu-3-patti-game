/**
 * Dynamic symmetric seat placement around the oval poker table.
 * Tuned for both portrait mobile (tall oval) and desktop widescreen (wide oval).
 * - 1 player: Bottom Center
 * - 2 players: Head-to-head (Bottom Center & Top Center)
 * - 3 players: Triangle (Bottom Center, Top Left, Top Right)
 * - 4 players: Exact 4 corners (Bottom-Left, Top-Left, Top-Right, Bottom-Right)
 * - 5 players: Equal spacing around the oval
 * - 6 players: Equal spacing across all 6 oval seats
 */

const LAYOUTS = {
  1: [
    { posClass: '-bottom-8 sm:-bottom-12 left-1/2 -translate-x-1/2', destX: '50%', destY: '88%', destRot: '0deg' }
  ],
  2: [
    { posClass: '-bottom-8 sm:-bottom-12 left-1/2 -translate-x-1/2', destX: '50%', destY: '88%', destRot: '0deg' },
    { posClass: '-top-8 sm:-top-12 left-1/2 -translate-x-1/2', destX: '50%', destY: '10%', destRot: '0deg' }
  ],
  3: [
    { posClass: '-bottom-8 sm:-bottom-12 left-1/2 -translate-x-1/2', destX: '50%', destY: '88%', destRot: '0deg' },
    { posClass: '-top-6 sm:-top-8 left-4 sm:left-20', destX: '20%', destY: '16%', destRot: '-12deg' },
    { posClass: '-top-6 sm:-top-8 right-4 sm:right-20', destX: '80%', destY: '16%', destRot: '12deg' }
  ],
  4: [
    // 4 exact corners clockwise starting from self at Bottom-Left
    { posClass: '-bottom-8 sm:-bottom-10 left-3 sm:left-16', destX: '20%', destY: '84%', destRot: '-10deg' },
    { posClass: '-top-8 sm:-top-10 left-3 sm:left-16', destX: '20%', destY: '14%', destRot: '-12deg' },
    { posClass: '-top-8 sm:-top-10 right-3 sm:right-16', destX: '80%', destY: '14%', destRot: '12deg' },
    { posClass: '-bottom-8 sm:-bottom-10 right-3 sm:right-16', destX: '80%', destY: '84%', destRot: '10deg' }
  ],
  5: [
    { posClass: '-bottom-8 sm:-bottom-12 left-1/2 -translate-x-1/2', destX: '50%', destY: '88%', destRot: '0deg' },
    { posClass: 'bottom-6 left-1 sm:bottom-4 sm:left-4', destX: '13%', destY: '68%', destRot: '-18deg' },
    { posClass: '-top-7 sm:-top-10 left-4 sm:left-24', destX: '24%', destY: '14%', destRot: '-10deg' },
    { posClass: '-top-7 sm:-top-10 right-4 sm:right-24', destX: '76%', destY: '14%', destRot: '10deg' },
    { posClass: 'bottom-6 right-1 sm:bottom-4 sm:right-4', destX: '87%', destY: '68%', destRot: '18deg' }
  ],
  6: [
    { posClass: '-bottom-8 sm:-bottom-12 left-1/2 -translate-x-1/2', destX: '50%', destY: '88%', destRot: '0deg' },
    { posClass: 'bottom-10 left-1 sm:bottom-4 sm:left-4', destX: '13%', destY: '68%', destRot: '-18deg' },
    { posClass: 'top-10 left-1 sm:top-4 sm:left-4', destX: '13%', destY: '28%', destRot: '-12deg' },
    { posClass: '-top-8 sm:-top-12 left-1/2 -translate-x-1/2', destX: '50%', destY: '10%', destRot: '0deg' },
    { posClass: 'top-10 right-1 sm:top-4 sm:right-4', destX: '87%', destY: '28%', destRot: '12deg' },
    { posClass: 'bottom-10 right-1 sm:bottom-4 sm:right-4', destX: '87%', destY: '68%', destRot: '18deg' }
  ]
};

export function getSeatLayout(visualIndex, totalSeats) {
  const count = Math.min(Math.max(totalSeats || 1, 1), 6);
  const layout = LAYOUTS[count] || LAYOUTS[6];
  return layout[visualIndex % layout.length];
}
