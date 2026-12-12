export const LABEL_WIDTH = 32;
export const LABEL_HEIGHT = 16;

export function placeTrackingLabel(rect, viewport, occupied, blockers = [], allowSideSlots = false) {
  const width = Math.floor(viewport.width), height = Math.floor(viewport.height);
  if (width < LABEL_WIDTH || height < LABEL_HEIGHT) return null;
  const left = Math.min(Math.max(0, rect.left), width - LABEL_WIDTH);
  const right = Math.min(Math.max(0, rect.right - LABEL_WIDTH), width - LABEL_WIDTH);
  const slots = [
    [left, rect.top - LABEL_HEIGHT], [right, rect.top - LABEL_HEIGHT],
    [left, rect.bottom], [right, rect.bottom], [left, rect.top],
  ];
  if (allowSideSlots) {
    const y = Math.min(Math.max(0, rect.top), height - LABEL_HEIGHT);
    slots.push([rect.left - LABEL_WIDTH, y], [rect.right, y]);
  }
  for (const [x, y] of slots) {
    if (x < 0 || x + LABEL_WIDTH > width || y < 0 || y + LABEL_HEIGHT > height) continue;
    if (occupied.some(label => Math.abs(label.x - x) < LABEL_WIDTH &&
      Math.abs(label.y - y) < LABEL_HEIGHT)) continue;
    if (blockers.some(box => x < box.right && x + LABEL_WIDTH > box.left &&
      y < box.bottom && y + LABEL_HEIGHT > box.top)) continue;
    const label = { x, y };
    occupied.push(label);
    return label;
  }
  return null;
}

export function snapTrackingRectangle(rect, viewport) {
  const left = Math.max(0, Math.floor(rect.left));
  const top = Math.max(0, Math.floor(rect.top));
  const right = Math.min(Math.floor(viewport.width), Math.ceil(rect.right));
  const bottom = Math.min(Math.floor(viewport.height), Math.ceil(rect.bottom));
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

const markerPaint = new WeakMap();

function paintState(marker) {
  if (!markerPaint.has(marker)) markerPaint.set(marker, {});
  return markerPaint.get(marker);
}

function writePixel(style, state, property, value) {
  if (state[property] === value) return;
  style[property] = `${value}px`;
  state[property] = value;
}

export function updateTrackingBox(marker, rect) {
  const paint = paintState(marker);
  const visible = Boolean(rect);
  if (paint.visible !== visible) {
    marker.style.display = visible ? 'block' : 'none';
    paint.visible = visible;
  }
  if (!rect) return;
  const box = marker.firstElementChild.style;
  writePixel(box, paint, 'left', rect.left);
  writePixel(box, paint, 'top', rect.top);
  writePixel(box, paint, 'width', rect.right - rect.left);
  writePixel(box, paint, 'height', rect.bottom - rect.top);
}

export function updateTrackingTag(marker, position) {
  const paint = paintState(marker);
  const tag = marker.lastElementChild.style;
  const visible = Boolean(position);
  if (paint.tagVisible !== visible) {
    tag.visibility = visible ? 'visible' : 'hidden';
    paint.tagVisible = visible;
  }
  if (position) {
    if (paint.tagLeft !== position.x) tag.left = `${position.x}px`;
    if (paint.tagTop !== position.y) tag.top = `${position.y}px`;
    paint.tagLeft = position.x;
    paint.tagTop = position.y;
  }
}

// Each ID has one current owner. An older ref's cleanup must never remove
// a newer node registered during an overlay or canvas remount.
export function registerTrackingMarker(registry, id, element) {
  const previous = registry.get(id);
  if (previous && previous !== element) {
    previous.style.display = 'none';
    markerPaint.delete(previous);
  }
  markerPaint.delete(element);
  updateTrackingBox(element, null);
  registry.set(id, element);

  return () => {
    element.style.display = 'none';
    markerPaint.delete(element);
    if (registry.get(id) === element) registry.delete(id);
  };
}
