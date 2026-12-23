// The spectators of props/people.js have come in what they wear in the forest in autumn. Same people here, in padded jackets,
// with their hats pulled down and mittens on. It is done to the shader of this one crowd, before it is compiled.

/** @param {{ people?: { mesh: any } }} props what createProps() has made @returns the same */
export function wrapUp(props) {
  const mesh = props.people?.mesh;
  for (const material of mesh ? [mesh.material, mesh.customDepthMaterial] : []) {
    material.vertexShader = material.vertexShader
      // caps and bucket hats stay at home: 2 cap, 4 nothing, 11 bucket hat -> 1 beanie
      .replaceAll('iGear.x', 'winterHat(iGear.x)')
      .replace('void main()', 'float winterHat(float h) { return h == 2.0 || h == 4.0 || h == 11.0 ? 1.0 : h; }\nvoid main()')
      // zone 0 jacket, 1 trousers, 2 skin; bones 2 and 3 are the arms, so skin there is hands
      .replace('vec3 p = position, n = normal;', `vec3 p = position, n = normal;
        bool mitten = zone == 2.0 && bone > 1.5;
        if (zone == 0.0) p += n * (bone < 0.5 ? 0.034 + 0.010 * sin(p.y * 58.0) : 0.017 + 0.006 * sin(p.y * 64.0)); else if (zone == 1.0) p += n * 0.014; else if (mitten) p += n * 0.009;`)
      // long hair does not keep anybody warm: a beanie over it
      .replace('float drop = 0.0;', 'if (gear == 1.0 && iGear.x == 3.0) { worn = true; p.xz *= 1.10; p.y += 0.006; }\n float drop = 0.0;')
      .replace('if (zone == 7.0)', 'if (mitten) vColour = mix(hat, vec3(0.05), 0.55);\n if (zone == 7.0)');
  }
  return props;
}
