import { memo, useState } from 'react';
import { PLAYERS, type Player } from './players';

let round = 0;

const Row = memo(function Row({ player, selected, onSelect }: {
  player: Player;
  selected: boolean;
  onSelect: (id: number) => void;
}) {
  return (
    <li className={selected ? 'row selected' : 'row'} onClick={() => onSelect(player.id)}>
      <span>{player.name}</span>
      <b>{player.score}</b>
    </li>
  );
});

export default function Scoreboard() {
  const [players, setPlayers] = useState(PLAYERS);
  const [selected, setSelected] = useState(1);
  const score = () => {
    round++;
    setPlayers(players.map((p) => (p.id % 20 === round % 20 ? { ...p, score: p.score + 10 } : p)));
  };
  return (
    <div className="scoreboard">
      <div className="actions">
        <button onClick={score}>Score</button>
        <button onClick={() => setSelected((selected % PLAYERS.length) + 1)}>Select next</button>
      </div>
      <ul>
        {players.map((p) => (
          <Row key={p.id} player={p} selected={p.id === selected} onSelect={setSelected} />
        ))}
      </ul>
    </div>
  );
}
