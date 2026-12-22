import { useState } from 'react';

export default function Thermostat() {
  const [temp, setTemp] = useState(21);
  const hot = temp > 26;
  const level = ((temp - 10) / 25) * 100;
  return (
    <div className={hot ? 'thermostat hot' : 'thermostat'}>
      <p className="reading">{temp}°C</p>
      <div className="gauge">
        <div className="level" style={{ width: `${level}%` }} />
      </div>
      <input
        type="range"
        min={10}
        max={35}
        defaultValue={21}
        aria-label="Temperature"
        onInput={(e) =>
          setTemp(Number(e.currentTarget.value))
        }
      />
      <p className="status">
        {hot ? 'Cooling on' : 'Comfortable'}
      </p>
    </div>
  );
}
