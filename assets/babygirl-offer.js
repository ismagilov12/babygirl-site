const BabyGirlOffer = (() => {
  const money = value => Math.round((value + Number.EPSILON) * 100) / 100;

  function priceCart(lines, promoPct = 0) {
    const priced = lines.map((line, index) => ({
      ...line, index, qty: Number(line.qty),
      unit_price: money(Number(line.unit_price) * (1 - promoPct / 100))
    }));
    const total = money(priced.reduce((sum, line) => sum + line.unit_price * line.qty, 0));
    return { lines: priced, subtotal: total, total };
  }
  return { priceCart };
})();
if (typeof module !== 'undefined') module.exports = BabyGirlOffer;
