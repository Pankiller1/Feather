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
    scene += vec3(.92, .80, .64) * beam * smoothstep(0., .12, t) * (1. - smoothstep(.52, 1., t)) * .52;
  }
  bool lineStyle = style > .5;
  vec3 steam = lineStyle ? mix(vec3(.33, .45, .54), tint, .53) : mix(vec3(.56, .67, .75), tint, .32);
  scene = scene * (.91 + tint * .17) + tint * .034;
  scene = mix(scene, steam, fog * (lineStyle ? (.21 + .18 * cloud) : (.36 + .22 * cloud)));
  scene += (noise - .5) * (.01 + .049 * fog);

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
    scene = mix(scene, bead, drop * (.56 + .41 * smoothstep(.12, .45, wet.r)));
  }

  scene *= 1. - .95 * edge;
  scene *= .66 + .34 * smoothstep(.06, .34, length(center * vec2(.75, 1.5)));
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
      }
    } else {
      // Reveal the whole word at once. Only its padded area changes brightness.
      vec2 m = uv + slope * texel * density * .42 * drop;
      bool newest = all(lessThan(abs(m - bounds.xy), bounds.zw * .5));
      float fresh = newest ? 1. - smoothstep(.65, 3.5, age) : 0.;
      float reveal = newest ? mix(.25, 1., smoothstep(0., 1., age)) : 1.;
      vec2 ink = textureLod(letters, m, 0.).rg;
      vec3 edgeInk = textureLod(letters, m, 1.6).rgb;
      vec2 haze = textureLod(letters, m, 3.3).rg;
      // Clear a narrow dark rim through the mist. The strokes catch light
      // from the city but keep their contrast even over passing headlights.
      float rim = min(1., dot(haze + .48 * edgeInk.rg, vec2(1.65, 2.1)));
      scene = mix(scene, clear * .30, rim * .79 * opacity);
      vec3 light = mix(vec3(.94, .97, 1.), clear, .14) + tint * .07;
      scene = mix(scene, light, edgeInk.b * trace * .15);
      scene += light * haze.r * (.10 + .28 * fresh) * opacity;
      vec3 gleam = mix(light, vec3(1.08, 1.04, .94), fresh * .84);
      scene = mix(scene, gleam, ink.r * opacity * reveal * (1. - .04 * drop));
      scene = mix(scene, vec3(.96, .98, 1.), ink.g * opacity * .96);
    }
  }
  color = vec4(scene, 1.);
}
