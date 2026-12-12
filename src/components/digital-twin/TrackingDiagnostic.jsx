import { useEffect, useEffectEvent, useState } from 'react';

function download(href, name) {
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
}

export default function TrackingDiagnostic({ diagnostic, simulation, explicitClear, setExplicitClear, containment, setContainment }) {
  const [result, setResult] = useState(null);

  function capture(images) {
    if (!diagnostic.request({ images, finish: setResult })) {
      setResult({ snapshot: { timestamp: new Date().toISOString(), time: simulation.time, renderer: 'unavailable' } });
    }
  }

  const captureShortcut = useEffectEvent(() => capture(true));
  useEffect(() => {
    function keydown(event) {
      if (event.altKey && event.shiftKey && event.code === 'KeyD' && !event.repeat) {
        event.preventDefault();
        captureShortcut();
      }
    }
    window.addEventListener('keydown', keydown);
    return () => {
      window.removeEventListener('keydown', keydown);
      diagnostic.cancel();
    };
  }, [diagnostic]);

  const filename = result && `tracking-${result.snapshot.timestamp.replaceAll(':', '-')}`;
  function saveJson() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(result.snapshot, null, 2)], { type: 'application/json' }));
    download(url, `${filename}.json`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <details className="dt-tracking-diagnostic">
      <summary>Tracking diagnostics</summary>
      <div>
        <label><input type="checkbox" checked={explicitClear} onChange={event => setExplicitClear(event.target.checked)} /> Explicit WebGL clear</label>
      </div>
      <div>
        <label><input type="checkbox" checked={containment} onChange={event => setContainment(event.target.checked)} /> Overlay containment</label>
      </div>
      <button type="button" onClick={() => capture(false)}>Capture overlay state</button>
      <button type="button" onClick={() => capture(true)}>Capture frame images</button>
      {result && <>
        <button type="button" onClick={saveJson}>Save JSON</button>
        {result.canvasImage && <button type="button" onClick={() => download(result.canvasImage, `${filename}-canvas.png`)}>Save WebGL PNG</button>}
        {result.overlayImage && <button type="button" onClick={() => download(result.overlayImage, `${filename}-overlay.png`)}>Save overlay PNG</button>}
        <pre>{JSON.stringify(result.snapshot, null, 2)}</pre>
      </>}
    </details>
  );
}
