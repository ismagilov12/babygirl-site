const BabyGirlOffer = (() => {
  const families = new Set(['tee', 'icons', 'self-love', 'soft-rebel', 'hoodie', 'zip', 'mask', 'suit']);
  const money = value => Math.round((value + Number.EPSILON) * 100) / 100;

  function priceCart(lines, promoPct = 0, bundlePct = 40) {
    let eligible = 0, subtotal = 0, bundleDiscount = 0;
    const priced = [];
    lines.forEach((line, index) => {
      const qty = Number(line.qty), price = Number(line.unit_price);
      const previous = eligible;
      if (families.has(line.family)) eligible += qty;
      const add = (count, rate) => {
        if (!count) return;
        const unit = money(price * (1 - rate / 100) * (1 - promoPct / 100));
        priced.push({ ...line, index, qty: count, unit_price: unit, discounted: rate > 0 });
        subtotal += money(price * (1 - promoPct / 100)) * count;
        bundleDiscount += (money(price * (1 - promoPct / 100)) - unit) * count;
      };
      if (previous < 2 && eligible >= 2) {
        add(1 - previous, 0);
        add(1, bundlePct);
        add(qty - (2 - previous), 0);
      } else add(qty, 0);
    });
    return { lines: priced, eligible, subtotal: money(subtotal), bundleDiscount: money(bundleDiscount), total: money(subtotal - bundleDiscount) };
  }
  return { priceCart };
})();
if (typeof module !== 'undefined') module.exports = BabyGirlOffer;
