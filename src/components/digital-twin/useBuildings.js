import { useEffect, useMemo, useRef, useState } from 'react';
import { loadModel } from './assetLoading';
import { getBuildingPlacements, prepareBuilding } from './buildingAsset';

export function useBuildings(count) {
  const completed = useRef(new Map());
  const [prepared, setPrepared] = useState(() => new Map());
  const placements = useMemo(() => getBuildingPlacements(count), [count]);

  useEffect(() => {
    let active = true;
    const missing = placements.filter(placement => !completed.current.has(placement.lot));
    for (const placement of missing) {
      loadModel(placement.asset).then(gltf => {
        if (!active) return;
        let building = null;
        try {
          building = prepareBuilding(gltf, placement);
        } catch {
          // Invalid geometry keeps the procedural lot visible.
        }
        if (building) {
          completed.current.set(placement.lot, building);
          setPrepared(previous => new Map(previous).set(placement.lot, building));
        }
      });
    }
    return () => { active = false; };
  }, [placements]);

  // Successful instances are preserved through comparison and quality changes.
  return useMemo(() => new Map(placements.flatMap(({ lot }) => {
    const building = prepared.get(lot);
    return building ? [[lot, building]] : [];
  })), [placements, prepared]);
}
