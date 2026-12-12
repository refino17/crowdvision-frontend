export function landingMode(search) {
  const params = new URLSearchParams(search);
  const layout = params.get('hero');
  const comparison = params.get('landing');
  return { enabled: comparison !== '0',
    layout: layout === 'wide' || layout === 'floating' ? layout : 'split' };
}

export function mayStartHero({ visible, hidden, reduced, compact, saveData, connection }) {
  return visible && !hidden && !reduced && !compact && !saveData &&
    !['slow-2g', '2g', '3g'].includes(connection);
}
