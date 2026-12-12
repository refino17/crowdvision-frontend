// A discarded document uses normal browser teardown. A persisted document
// needs an explicit retirement/resume pair for renderer-owned resources.
export function watchCachedPage(target, retire, resume) {
  function hide(event) {
    if (event.persisted) retire();
  }
  function show(event) {
    if (event.persisted) resume();
  }
  target.addEventListener('pagehide', hide);
  target.addEventListener('pageshow', show);
  return () => {
    target.removeEventListener('pagehide', hide);
    target.removeEventListener('pageshow', show);
  };
}
