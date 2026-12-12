import { useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { Color, Vector3 } from 'three';
import { DAYLIGHT } from './lighting';

const triangle = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);

const vertexShader = /* glsl */ `
  uniform mat4 inverseProjection;
  uniform mat4 cameraToWorld;
  varying vec3 worldRay;

  void main() {
    vec4 viewRay = inverseProjection * vec4(position.xy, 1.0, 1.0);
    worldRay = mat3(cameraToWorld) * viewRay.xyz;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 horizon;
  uniform vec3 zenith;
  uniform vec3 nadir;
  uniform vec3 sunDirection;
  uniform float haze;
  varying vec3 worldRay;

  void main() {
    vec3 ray = normalize(worldRay);
    vec3 sky = mix(horizon, zenith, smoothstep(0.0, 0.78, ray.y));
    sky = mix(sky, nadir, smoothstep(0.0, 0.42, -ray.y));
    if (haze > 0.0) {
      float facingSun = max(dot(ray, sunDirection), 0.0);
      sky += vec3(0.23, 0.18, 0.11) * pow(facingSun, 24.0);
    }
    gl_FragColor = vec4(sky, 1.0);
    #include <colorspace_fragment>
  }
`;

export default function DaylightSky({ enhanced }) {
  const camera = useThree(state => state.camera);
  const uniforms = useMemo(() => ({
    inverseProjection: { value: camera.projectionMatrixInverse },
    cameraToWorld: { value: camera.matrixWorld },
    horizon: { value: new Color(DAYLIGHT.horizon) },
    zenith: { value: new Color(DAYLIGHT.zenith) },
    nadir: { value: new Color(DAYLIGHT.nadir) },
    sunDirection: { value: new Vector3(...DAYLIGHT.sunPosition).normalize() },
    haze: { value: enhanced ? 1 : 0 },
  }), [camera, enhanced]);

  // At the far depth, the triangle fills only pixels left open by opaque scenery.
  return (
    <mesh name="Daylight sky" frustumCulled={false} renderOrder={1000}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[triangle, 3]} />
      </bufferGeometry>
      <shaderMaterial vertexShader={vertexShader} fragmentShader={fragmentShader}
        uniforms={uniforms} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
