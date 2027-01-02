#version 300 es
precision highp float;

uniform sampler2D city;
uniform sampler2D water;
uniform sampler2D letters;
uniform vec3 tint;
uniform vec2 cover;
uniform float style;
uniform vec2 maskSize;
uniform vec3 pen;
uniform float opacity;
uniform float lyricScale;
uniform float trace;
uniform vec4 bounds;
uniform float age;
uniform float clock;
uniform float density;
in vec2 uv;
out vec4 color;

float grain(vec2 p) {
  vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}

float mist(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(grain(i), grain(i + vec2(1, 0)), f.x),
             mix(grain(i + vec2(0, 1)), grain(i + 1.), f.x), f.y);
}

// Light catches the moisture pushed to either side of the wiped stroke.
vec3 wipedGlass(vec3 scene, vec3 cityLight, vec2 m, float coverage, float strength, float damp) {
  vec2 delta = vec2(.55, 1.45) / vec2(textureSize(letters, 0));
  vec2 ridge = textureLod(letters, m + delta, .8).rg - textureLod(letters, m - delta, .8).rg;
  vec2 halo = textureLod(letters, m, 2.4).rg;
  float bevel = ridge.r + ridge.g;
  float beads = max(0., max(halo.r, halo.g) - coverage) * (.18 + .9 * smoothstep(.76, .89, damp));
  scene = mix(scene, cityLight * .55 + vec3(.23, .28, .32), coverage * strength * (.27 + .27 * damp));
  return scene + vec3(.73, .89, 1.) * (bevel * .28 + beads) * strength;
}

// The mask removes condensation. Both the open channel and the meniscus
// sample the same street as the fogged pane, including light passing behind it.
vec3 scatterGlass(vec3 pane, vec3 street, vec2 pixel, vec2 slope, float drop, float cloud) {
  vec2 stepUv = 1. / vec2(textureSize(letters, 0));
  float damp = mist(pixel * .39);
  vec2 m = uv + stepUv * density * (slope * drop * .36 + vec2(damp - .5, mist(pixel * .22) - .5) * .85);
  vec3 mask = textureLod(letters, m, 0.).rgb;
  vec3 soft = textureLod(letters, m, 1.55).rgb;
  float old = mix(mask.b, soft.b, 1. - trace) * trace * .95;
  pane = mix(pane, street, old);
  if (max(soft.r, soft.g) + max(mask.r, mask.g) < .002) return pane;

  bool newest = all(lessThan(abs(m - bounds.xy), bounds.zw * .5));
  float reveal = newest ? smoothstep(-.18, .94, age + (damp - .5) * .3) : 1.;
  float strength = opacity * (1. + (cloud + damp - 1.) * (1. - opacity));
  float wiped = max(mask.r * reveal, mask.g);
  float film = max(soft.r * reveal, soft.g);
  float fringe = max(0., film - wiped);
  float fresh = newest ? 1. - smoothstep(.8, 4., age) : 0.;

  // A discontinuous film of water gathers around the fingertip. A tiny
  // offset between the lit and shaded sides keeps the edge from glowing.
  vec2 d = stepUv * vec2(.48, 1.25) * density;
  vec2 gradient = textureLod(letters, m + d, .45).rg - textureLod(letters, m - d, .45).rg;
  float lip = dot(gradient, vec2(reveal, 1.));
  float beads = smoothstep(.55, .88, damp) * fringe;
  vec3 rimLight = vec3(.68, .87, 1.) + street * .4;
  // The lower edge holds a little more water and catches the sky in
  // broken highlights. Keep the dry centre clear of any outline.
  float lower = max(0., -lip);
  float glints = smoothstep(.47, .82, damp) * lower;
  vec3 result = mix(pane, street, wiped * (.92 + .06 * damp));
  result += rimLight * (max(lip, 0.) * .13 - lower * .08 + glints * .46 + beads * (.85 + fresh * .46));
  return mix(pane, result, strength);
}

void main() {
  vec2 texel = 1. / vec2(textureSize(water, 0));
  vec2 p = vec2(uv.x, 1. - uv.y);
  vec2 wet = texture(water, p).rg;
  // Derivatives of the bead height field give a smooth surface normal, even
  // where two beads meet. Screen and texture Y run in opposite directions.
  vec2 slope = vec2(
    texture(water, p - vec2(texel.x, 0)).r - texture(water, p + vec2(texel.x, 0)).r,
    texture(water, p + vec2(0, texel.y)).r - texture(water, p - vec2(0, texel.y)).r
  ) * density * 2.6;
  float drop = smoothstep(.015, .24, wet.r);
  vec2 center = uv - .5;
  float edge = dot(center, center);
  vec2 glass = gl_FragCoord.xy / density;
  float noise = grain(gl_FragCoord.xy);
  float cloud = mist(glass / 122.) * .62 + mist(glass / 42.) * .26 + mist(glass / 9.) * .12;
  float fog = clamp(.23 + cloud * .81 + edge * .64, 0., 1.) * (1. - wet.g * .9);
  vec2 sampleUv = .5 + center * cover;
  vec3 clear = textureLod(city, sampleUv, .5).rgb;
  vec3 blur = textureLod(city, sampleUv, 3.3 + fog * 1.8).rgb;
  vec3 scene = mix(clear, blur, .12 + fog * .78);
  // A passing pair of defocused headlights and their reflection on the wet road.
  float pass = fract(clock / 17.);
  if (pass < .64 && sampleUv.y > .54) {
    float t = pow(pass / .64, 2.);
    vec2 road = sampleUv - mix(vec2(.477, .64), vec2(.07, .90), t);
    road.x = abs(road.x) - (.004 + .037 * t);
    road.x *= 1.78;
    float radius = .007 + .034 * t;
    float beam = 1. - smoothstep(radius * .25, radius * (1.25 + fog), length(road));
    float reflected = exp(-length(road * vec2(1., .16)) / radius);
    beam += .47 * reflected * smoothstep(0., radius * 1.8, road.y);
    vec3 headlights = vec3(.92, .80, .64) * beam * smoothstep(0., .12, t) * (1. - smoothstep(.52, 1., t)) * .52;
    scene += headlights;
    if (style < .5) clear += headlights;
  }
  bool lineStyle = style > .5;
  vec3 steam = lineStyle ? mix(vec3(.33, .45, .54), tint, .53) : mix(vec3(.65, .79, .87), tint, .13);
  scene = scene * (.91 + tint * .17) + tint * .034;
  if (lineStyle) {
    scene = mix(scene, steam, fog * (.21 + .18 * cloud));
    scene += (noise - .5) * (.01 + .049 * fog);
  } else {
    // Backlit mist is densest across the reading area. Moving drops leave
    // narrower, less opaque trails; the fine grain stays fixed to the pane.
    float band = 1. - smoothstep(.08, .53, abs(center.y) + .23 * abs(center.x));
    float film = (.16 + band * .50 + (cloud - .5) * .44) * (1. - wet.g * .53);
    vec3 glow = textureLod(city, sampleUv, 5.4).rgb;
    scene = mix(scene, steam, film) + glow * (.18 + .16 * fog);
    float dew = mist(glass * .68);
    scene += ((noise - .5) * .14 + (dew - .5) * .12) * fog;
    scene += smoothstep(.78, .97, dew) * fog * (glow + .22);
  }

  if (drop > 0.) {
    // Beads behave like tiny convex lenses. The brightest reflected lights
    // cluster near the lower lip, with a narrow dark rim at grazing angles.
    vec2 lens = vec2(.5, .59) + center * .42 * cover - slope * vec2(.26, .38);
    vec3 reflection = textureLod(city, clamp(lens, .005, .995), 2.).rgb;
    float rim = smoothstep(.28, .95, length(slope));
    float glint = max(0., dot(slope, normalize(vec2(-.4, .92))));
    vec3 bead = mix(clear, reflection, .71) * (1.16 - rim * .65);
    bead += steam * (.06 + .21 * max(slope.y, 0.));
    bead += vec3(.90, .96, 1.) * pow(min(glint, 1.), 7.) * .46;
    if (lineStyle) {
      scene = mix(scene, bead, drop * (.56 + .41 * smoothstep(.12, .45, wet.r)));
    } else {
      // Diffuse sky reflection on small beads; let the mist show through.
      bead += (steam * .48 + blur) * smoothstep(.08, .72, slope.y);
      scene = mix(scene, bead, drop * (.26 + .39 * smoothstep(.12, .65, wet.r)));
    }
  }

  scene *= 1. - (lineStyle ? .95 : .72) * edge;
  if (lineStyle) scene *= .66 + .34 * smoothstep(.06, .34, length(center * vec2(.75, 1.5)));
  if (opacity > 0.) {
    if (lineStyle) {
      // Centered handwriting: the mask holds one line and scales up on entry
      // while the pen edge sweeps each character in from the fog.
      vec2 topLeft = round((vec2(.5, .475) - maskSize * .5) / texel) * texel;
      vec2 pane = (uv - topLeft + slope * texel * density * .83 * drop) / maskSize;
      vec3 light = mix(vec3(.97, .99, 1.), clear, .12) + tint * .08;
      if (trace > 0. && all(greaterThan(pane, vec2(0.))) && all(lessThan(pane, vec2(1.)))) {
        float remains = textureLod(letters, pane, 3. - trace * 2.).b;
        scene = mix(scene, light, remains * trace * .29);
      }
      vec2 m = (pane - .5) / lyricScale + .5;
      if (all(greaterThan(m, vec2(0.))) && all(lessThan(m, vec2(1.)))) {
        float reveal = smoothstep(0., 1., opacity + (cloud - .5) * opacity * (1. - opacity) * 2.);
        float defocus = max((1. - reveal) * 2., (1. - lyricScale) * 3.5);
        vec2 ink = textureLod(letters, m, defocus).rg;
        float sung = 1. - smoothstep(pen.x - .014, pen.x + .014, m.x + (noise - .5) * .005);
        if (abs(m.y - pen.y) > pen.z) sung = step(m.y, pen.y);
        float wetInk = ink.r * mix(.47, 1., sung);
        vec2 haze = textureLod(letters, m, 3.).rg;
        scene *= 1. - min(.54, (haze.r * 1.5 + haze.g * 2.1) * opacity);
        scene += haze.r * light * .19 * opacity;
        scene = mix(scene, light, max(wetInk, ink.g) * reveal * (1. - .06 * drop));
        scene = wipedGlass(scene, clear, m, max(ink.r, ink.g), reveal, mist(uv / texel * .14));
      }
    } else {
      // Compress bright lamps so a stroke crossing a light stays legible.
      vec3 street = clear * 1.18 / (1. + clear * 1.25);
      scene = scatterGlass(scene, street, glass, slope, drop, cloud);
    }
  }
  color = vec4(scene, 1.);
}
