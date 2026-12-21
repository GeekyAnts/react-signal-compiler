export type Player = { id: number; name: string; score: number };

const FIRST = ['Ada', 'Grace', 'Alan', 'Linus', 'Margaret', 'Dennis', 'Barbara', 'Ken', 'Radia', 'Edsger'];
const LAST = ['Lovelace', 'Hopper', 'Turing', 'Torvalds', 'Hamilton', 'Ritchie', 'Liskov', 'Thompson', 'Perlman', 'Dijkstra'];

/** 300 players with deterministic names and scores. */
export const PLAYERS: Player[] = Array.from({ length: 300 }, (_, i) => ({
  id: i + 1,
  name: `${FIRST[i % 10]} ${LAST[Math.floor(i / 10) % 10]}`,
  score: (i * 7919) % 1000,
}));
