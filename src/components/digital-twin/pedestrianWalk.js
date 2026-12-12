// Lowest skinned shoe vertex, sampled at 64 equal phases of the supplied walk.
// Each sample uses the lower value of the two LODs in unscaled model units.
const soleHeights = [
  -0.0139, -0.0139, -0.0139, -0.0164, -0.0185, -0.0205, -0.0220, -0.0233,
  -0.0236, -0.0194, -0.0136, -0.0044, -0.0022, -0.0013, -0.0005, -0.0005,
  -0.0005, -0.0005, -0.0006, -0.0007, -0.0009, -0.0010, -0.0011, -0.0011,
  -0.0014, -0.0012, -0.0011, -0.0013, -0.0032, -0.0044, -0.0070, -0.0087,
  -0.0118, -0.0140, -0.0167, -0.0188, -0.0209, -0.0224, -0.0237, -0.0239,
  -0.0196, -0.0138, -0.0044, -0.0022, -0.0013, -0.0006, -0.0003, -0.0003,
  -0.0005, -0.0006, -0.0007, -0.0010, -0.0011, -0.0011, -0.0010, -0.0013,
  -0.0012, -0.0009, -0.0012, -0.0031, -0.0043, -0.0069, -0.0087, -0.0117,
];

export function walkGroundOffset(time, duration, profile = soleHeights) {
  const sample = (time % duration) / duration * profile.length;
  const index = Math.floor(sample);
  const start = profile[index];
  const end = profile[(index + 1) % profile.length];
  // The clearance covers the interpolation error between the sampled poses.
  return 0.0011 - (start + (end - start) * (sample - index));
}
