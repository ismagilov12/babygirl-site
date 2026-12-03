const ShowgirlOffer = (() => {
  // December 2026 in the store's Kyiv time zone.
  function active(now = Date.now()) {
    return now >= Date.UTC(2026, 10, 30, 22) && now < Date.UTC(2026, 11, 31, 22);
  }

  function isSet(uid, setIds) {
    return Object.prototype.hasOwnProperty.call(setIds, String(uid).split('|')[0]);
  }

  function priceLines(lines, setIds) {
    let seen = 0;
    return lines.flatMap(line => {
      if (!isSet(line.uid, setIds)) return [line];
      const start = seen;
      seen += Number(line.qty);
      if (start >= 2 || seen < 2) return [line];
      const result = [];
      if (start === 0) result.push({ ...line, qty: 1 });
      result.push({ ...line, qty: 1, unit_price: Number(line.unit_price) / 2 });
      if (seen > 2) result.push({ ...line, qty: seen - 2 });
      return result;
    });
  }
  return { active, isSet, priceLines };
})();
if (typeof module !== 'undefined') module.exports = ShowgirlOffer;
