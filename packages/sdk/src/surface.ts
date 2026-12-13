// GLSL ES 3.00. Neutral, linear-filtered value maps with repeat wrap and shared
// edge texels. Supply the first map separately so the renderer can own its UVs.
export const surfaceGLSL = /* glsl */ `
uniform sampler2D surfaceB, surfaceC;
#ifdef SURFACE_FOUR
uniform sampler2D surfaceD;
#endif
uniform vec3 surfaceStops[5], surfaceSeed, surfacePigment;
uniform vec3 surfaceWear; // growth, smoke and moisture permissions
uniform vec2 surfaceFinish; // specular response, water uptake
uniform vec4 surfaceEdge; // height, inverse falloff, slope bias, strength
#ifdef SURFACE_DECAL
uniform sampler2D surfaceSheet;
uniform vec4 surfaceCell;
#endif
#ifdef SURFACE_HERO
uniform sampler2D surfaceHero;
#endif

vec3 surfaceRamp(float value) {
  float f = clamp(value, 0., 1.) * 4.;
  int i = min(3, int(f));
  return mix(surfaceStops[i], surfaceStops[i+1], f - float(i));
}

float surfaceValue(sampler2D first, vec2 uv) {
  vec2 cell = floor(uv);
  // Opposite parities cannot choose the same neighbour. Four tiles allow
  // a second independent choice within each parity, not a 2x2 stamp.
  #ifdef SURFACE_FOUR
    float pair = step(.5, fract(52.982 * fract(dot(cell, vec2(.06711, .005837)))));
    float pick = mod(mod(cell.x + cell.y, 2.) + 2. * pair + surfaceSeed.x, 4.);
  #else
    float pick = mod(cell.x - cell.y + surfaceSeed.x, 3.);
  #endif
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  if (pick < .5) return textureGrad(first, uv, dx, dy).r;
  if (pick < 1.5) return textureGrad(surfaceB, uv, dx, dy).r;
  #ifdef SURFACE_FOUR
    if (pick > 2.5) return textureGrad(surfaceD, uv, dx, dy).r;
  #endif
  return textureGrad(surfaceC, uv, dx, dy).r;
}

// Project the second paint in world space. Weight by the unperturbed normal
// to keep the blend continuous around corners and independent of UV seams.
vec3 surfaceProject(sampler2D paint, vec3 p, vec3 n) {
  vec3 w = n*n;
  return texture(paint,p.zy).rgb*w.x + texture(paint,p.xz).rgb*w.y + texture(paint,p.xy).rgb*w.z;
}

vec3 surfaceDye(float value) {
  vec3 tint = vec3(1.+surfaceSeed.z, 1., 1.-surfaceSeed.z);
  return surfaceRamp(value + surfaceSeed.y) * surfacePigment * tint;
}

// Secondary UVs address an isolated story mark or a complete landmark.
// Outside the island retain the original colour, even at coarse mip levels.
vec3 surfaceStory(vec3 colour, vec2 uv2) {
  if (any(lessThan(uv2, vec2(0.))) || any(greaterThan(uv2, vec2(1.)))) return colour;
  #ifdef SURFACE_DECAL
    vec4 mark = texture(surfaceSheet, surfaceCell.xy + uv2 * surfaceCell.zw);
    colour = mix(colour, mark.rgb, mark.a);
  #endif
  #ifdef SURFACE_HERO
    vec4 hero = texture(surfaceHero, uv2);
    colour = mix(colour, hero.rgb, hero.a);
  #endif
  return colour;
}

// Return linear albedo and a light-independent wet specular multiplier.
vec4 surfaceLayers(vec3 base, vec3 other, float mask, float height, float up,
                   vec4 grime, vec2 uv2, float moisture) {
  vec3 wear = grime.yzw * surfaceWear;
  float wet = clamp(moisture * surfaceFinish.y + wear.z, 0., 1.);
  float band = (surfaceEdge.x - height) * surfaceEdge.y + surfaceEdge.z * (1.-abs(up));
  float weight = smoothstep(.15, .85, band + mask - .5 + .42 * wet);
  float amount = clamp(weight * surfaceEdge.w + wear.x, 0., 1.);
  vec3 colour = mix(base, other, amount) * (1. - .62 * grime.x) * (1. - .75 * wear.y);
  colour *= 1. - .15 * wet;
  colour = surfaceStory(colour, uv2);
  float glint = surfaceFinish.x * (.44 + 1.32 * wet) * (1. - .78 * amount) * (1. - .65 * grime.x);
  return vec4(colour, glint);
}
`;
