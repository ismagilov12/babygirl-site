function isLongTee(product) {
  return product.family === 'long' || product.attrs?.version === 'long' ||
    /^long-|\-long$/.test(product.uid);
}

module.exports = { isLongTee, longTeePrice: 2190 };
