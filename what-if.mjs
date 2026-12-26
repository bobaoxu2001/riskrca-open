// These scenarios describe a path between two sets of aggregate inputs. They
// never modify the evidence, threshold or the symmetric decomposition.
export function interpolate(d, position) {
  if (!d.complete || !d.segments.length) throw new Error('A complete segment table is required.');
  if (!Number.isFinite(position) || position < 0 || position > 100)
    throw new RangeError('Choose a position between 0 and 100.');
  const mix = d.segments.some(s => Math.abs(s.baseline.weight - s.current.weight) > 1e-10);
  const key = mix ? 'weight' : 'rate';
  const values = d.segments.map(({baseline, current}) =>
    baseline[key] + (current[key] - baseline[key]) * position / 100);
  const rate = values.reduce((sum, value, i) => sum +
    value * d.segments[i].current[mix ? 'rate' : 'weight'] / 100, 0);
  return { mix, values, rate, difference: rate - d.current.rate };
}

// Count only the selected ads. Unknown outcomes can be all, none or partly
// rejected in either window. Missing pages have no defensible denominator.
export function selectedSample(d, baselineRejected, currentRejected) {
  if (d.complete) throw new Error('Only use this view with missing outcomes.');
  function classify(window, extra) {
    if (!Number.isInteger(extra) || extra < 0 || extra > window.unknown)
      throw new RangeError('Assigned rejections must fit the number of unknown outcomes.');
    return 100 * (window.rejected + extra) / (window.n + window.unknown);
  }
  const baseline = classify(d.baseline, baselineRejected);
  const current = classify(d.current, currentRejected);
  return { baseline, current, difference: current - baseline };
}
