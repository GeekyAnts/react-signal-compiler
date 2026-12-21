import { useEffect, useState } from 'react';
import { rendered } from './track';

export const driver: { step?: (i: number) => void } = {};

const ITEMS = [
  { name: 'Pour-over kettle', price: 39 },
  { name: 'Burr grinder', price: 129 },
  { name: 'Paper filters (100)', price: 6.5 },
];

export function App() {
  rendered('Cart');
  const [qty, setQty] = useState(1);
  const [coupon, setCoupon] = useState(false);
  const [express, setExpress] = useState(false);
  useEffect(() => {
    driver.step = () => setQty((q) => (q % 9) + 1);
  }, []);
  const subtotal = ITEMS.reduce((sum, item) => sum + item.price, 0) * qty;
  const discount = coupon ? subtotal * 0.15 : 0;
  const shipping = express ? 18 : subtotal > 150 ? 0 : 7;
  const total = subtotal - discount + shipping;
  const free = shipping === 0;
  return (
    <div className="demo-cart">
      <ul>
        {ITEMS.map((item) => (
          <li key={item.name}>
            <span>{item.name}</span>
            <span>${item.price.toFixed(2)}</span>
          </li>
        ))}
      </ul>
      <div className="row">
        <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
        <output>{qty}</output>
        <button onClick={() => setQty(qty + 1)}>+</button>
        <label>
          <input type="checkbox" checked={coupon} onChange={() => setCoupon(!coupon)} /> 15% coupon
        </label>
        <label>
          <input type="checkbox" checked={express} onChange={() => setExpress(!express)} /> Express
        </label>
      </div>
      <dl>
        <dt>Subtotal</dt>
        <dd>${subtotal.toFixed(2)}</dd>
        <dt>Discount</dt>
        <dd className={discount > 0 ? 'neg' : ''}>−${discount.toFixed(2)}</dd>
        <dt>Shipping</dt>
        <dd className={free ? 'pos' : ''}>{free ? 'Free' : `$${shipping.toFixed(2)}`}</dd>
        <dt>Total</dt>
        <dd className="total">${total.toFixed(2)}</dd>
      </dl>
    </div>
  );
}
