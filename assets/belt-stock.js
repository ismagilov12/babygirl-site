// The storefront and checkout share the same variant IDs, including discounted add-ons.
function beltUnavailable(uid, color) {
  const [product, variant] = String(uid || '').split('|');
  return (product === 'belt' || product === 'belt-addon') &&
    ['leo-black', 'leo-red'].includes(variant || color);
}
if (typeof module !== 'undefined') module.exports = beltUnavailable;
