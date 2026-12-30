#version 300 es
precision highp float;

uniform sampler2D city;
uniform sampler2D water;
uniform sampler2D letters;
uniform vec3 tint;
uniform vec2 cover;
uniform float opacity;
uniform float trace;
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
  vec3 steam = mix(vec3(.56, .67, .75), tint, .32);
  scene = scene * (.91 + tint * .17) + tint * .034;
  scene = mix(scene, steam, fog * (.36 + .22 * cloud));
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
    // Characters are brushed onto the full pane by clearing the fog, so the
    // mask is sampled in screen space and bends with the same drops as the city.
    vec2 maskUv = vec2(uv.x, 1. - uv.y) + slope * texel * density * .83 * drop;
    float body = clamp(textureLod(letters, maskUv, .75).r * opacity, 0., 1.);
    float caption = clamp(textureLod(letters, maskUv, 0.).g * opacity, 0., 1.);
    vec3 wiped = textureLod(city, sampleUv, .2).rgb;
    wiped = clamp((wiped - .5) * 1.18 + .44, 0., 1.) * vec3(.86, .94, 1.05);
    // Previous line lingers as a weaker cleared trace before the mist returns.
    float ghost = clamp(textureLod(letters, maskUv, 1.).b * trace, 0., 1.) * .32;
    scene = mix(scene, wiped, clamp(body + ghost, 0., 1.));
    // A soft ridge of displaced condensation frames each wiped character.
    float spread = textureLod(letters, maskUv, 1.7).r;
    float rim = clamp(spread - textureLod(letters, maskUv, .75).r, 0., 1.) * opacity;
    scene += vec3(.90, .97, 1.) * rim * .42 * (1. - .4 * drop);
    scene = mix(scene, vec3(.95, .98, 1.), caption * .88);
  }
  color = vec4(scene, 1.);
}
