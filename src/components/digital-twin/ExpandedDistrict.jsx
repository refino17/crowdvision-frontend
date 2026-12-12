import { DISTRICT_DETAIL } from './districtLayout';
import { districtGeometry, districtMaterial } from './districtGeometry';

export default function ExpandedDistrict({ quality }) {
  const { facade } = DISTRICT_DETAIL[quality];
  return (
    <group name="Expanded district" dispose={null}>
      {districtGeometry().map((quadrant, sector) => (
        <group key={sector} name={`District sector ${sector + 1}`}>
          {quadrant.slice(0, 3 + facade).map((geometry, index) => (
            <mesh key={index} geometry={geometry} material={districtMaterial} />
          ))}
        </group>
      ))}
    </group>
  );
}
