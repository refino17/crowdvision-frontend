import { useLayoutEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { applyDistrictReflection, makeDistrictReflection, reflectionCache } from './districtReflections';

export default function DistrictReflections({ intensity }) {
  const { gl, scene } = useThree();
  const cache = useMemo(() => reflectionCache(() => makeDistrictReflection(gl)), [gl]);
  useLayoutEffect(() => () => cache.dispose(), [cache]);
  useLayoutEffect(() => {
    if (!intensity) return;
    try {
      const reflection = cache.get();
      if (reflection) return applyDistrictReflection(scene, reflection, intensity);
    } catch (error) {
      // The environment comparison remains usable if this renderer cannot generate a PMREM.
      console.warn('District reflections unavailable', error);
    }
  }, [cache, scene, intensity]);
  return null;
}
