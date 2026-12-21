// Derived values (R5) that read state and props, with a parent that changes
// the props: computeds must pick up the new closure.
import { useState } from 'react';
import { track } from 'test-utils';

type Item = { id: number; name: string; price: number };

function Summary({ items, taxRate }: { items: Item[]; taxRate: number }) {
  track('Summary');
  const [qty, setQty] = useState(1);
  const [coupon, setCoupon] = useState(false);
  const subtotal = items.reduce((sum, i) => sum + i.price, 0) * qty;
  const discount = coupon ? subtotal * 0.1 : 0;
  const total = (subtotal - discount) * (1 + taxRate);
  const expensive = total > 50;
  return (
    <section className={expensive ? 'summary expensive' : 'summary'} data-qty={qty}>
      <button data-testid="more" onClick={() => setQty(qty + 1)}>+1</button>
      <button data-testid="coupon" aria-pressed={coupon} onClick={() => setCoupon(!coupon)}>coupon</button>
      <p>Subtotal: {subtotal.toFixed(2)}</p>
      <p>Discount: {discount.toFixed(2)}</p>
      <p style={{ fontWeight: expensive ? 700 : 400 }}>Total: {total.toFixed(2)}</p>
    </section>
  );
}

export function App() {
  track('App');
  const [items, setItems] = useState<Item[]>([{ id: 1, name: 'Tea', price: 4.5 }]);
  const [taxRate, setTaxRate] = useState(0.2);
  return (
    <div>
      <button data-testid="add" onClick={() => setItems([...items, { id: items.length + 1, name: 'Cake', price: 7.25 }])}>add item</button>
      <button data-testid="tax" onClick={() => setTaxRate(taxRate === 0.2 ? 0.05 : 0.2)}>tax</button>
      <Summary items={items} taxRate={taxRate} />
    </div>
  );
}
