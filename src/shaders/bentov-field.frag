precision highp float;

uniform float u_time;
uniform float u_sub;
uniform float u_bass;
uniform float u_mid;
uniform float u_high;
uniform float u_presence;
uniform float u_energy;
uniform vec3 u_color_a;
uniform vec3 u_color_b;
uniform vec3 u_color_c;
uniform vec2 u_resolution;

// --- simplex noise ---
vec3 mod289_3(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289_2(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289_3(((x * 34.0) + 10.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                      -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289_2(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0))
                            + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy),
                           dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x_ = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x_) - 0.5;
  vec3 ox = floor(x_ + 0.5);
  vec3 a0 = x_ - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

// --- domain-warped FBM (the secret sauce for organic nebula forms) ---
float fbm(vec2 p) {
  float f = 0.0;
  float amp = 0.5;
  float freq = 1.0;
  for (int i = 0; i < 5; i++) {
    f += amp * snoise(p * freq);
    freq *= 2.0;
    amp *= 0.5;
  }
  return f;
}

float warpedFbm(vec2 p, float time) {
  // First warp
  vec2 q = vec2(
    fbm(p + vec2(0.0, 0.0) + time * 0.04),
    fbm(p + vec2(5.2, 1.3) + time * 0.03)
  );
  // Second warp (warp the warp)
  vec2 r = vec2(
    fbm(p + 4.0 * q + vec2(1.7, 9.2) + time * 0.02),
    fbm(p + 4.0 * q + vec2(8.3, 2.8) + time * 0.05)
  );
  return fbm(p + 4.0 * r);
}

// --- Toroidal energy field ---
float toroidalField(vec2 uv, float time, float bass, float sub) {
  float R = 0.38 + sub * 0.1;
  float flow = time * (0.2 + bass * 0.5);
  float r = length(uv);
  float theta = atan(uv.y, uv.x);

  // Soft torus ring
  float ringDist = abs(r - R);
  float ring = exp(-ringDist * ringDist * 30.0);  // gaussian falloff, not hard edge

  // Flowing energy on ring — gentle
  float flowLine = sin(theta * 5.0 + flow + r * 6.0) * 0.5 + 0.5;
  flowLine = pow(flowLine, 2.0);  // sharpen peaks
  flowLine *= ring;

  // Central column — subtle vertical energy
  float column = exp(-uv.x * uv.x * 80.0) * smoothstep(R + 0.1, 0.0, abs(uv.y));
  float columnFlow = sin(uv.y * 6.0 - flow * 1.5) * 0.5 + 0.5;
  column *= columnFlow * 0.4;

  return flowLine * 0.6 + column;
}

// --- Standing wave nodes (concentric rings) ---
float standingWaves(vec2 uv, float time, float mid, float high) {
  float r = length(uv);
  // Gentle radial waves
  float wave = sin(r * 14.0 - time * 0.3) * mid * 0.5;
  wave += sin(r * 28.0 + time * 0.2) * high * 0.25;
  // Sharp bright nodes at specific radii
  float nodes = pow(abs(sin(r * 8.0)), 12.0) * mid;
  return max(wave * 0.3, 0.0) + nodes * 0.5;
}

// --- Starfield / sparkle particles ---
float sparkle(vec2 uv, float time, float presence) {
  float n = snoise(uv * 60.0 + time * 0.3);
  float threshold = 1.0 - presence * 0.25;
  return smoothstep(threshold, 1.0, n) * presence;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - u_resolution * 0.5) / min(u_resolution.x, u_resolution.y);

  // Gentle pendulum sway
  uv.x += sin(u_time * 0.3) * (0.01 + u_energy * 0.03);
  uv.y += cos(u_time * 0.2) * (0.008 + u_energy * 0.02);

  // === LAYER 1: Cosmic nebula (domain-warped noise) ===
  // This is the background — organic, flowing, fills the whole screen
  float neb = warpedFbm(uv * 1.5, u_time);
  // Map to 0..1 range and shape contrast
  neb = neb * 0.5 + 0.5;
  neb = pow(neb, 1.5);  // push darks darker, keep brights
  // Audio reactivity: energy opens up the nebula
  neb *= 0.3 + u_energy * 0.5 + u_bass * 0.2;

  // === LAYER 2: Toroidal field ===
  float torus = toroidalField(uv, u_time, u_bass, u_sub);

  // === LAYER 3: Standing waves ===
  float waves = standingWaves(uv, u_time, u_mid, u_high);

  // === LAYER 4: Sparkle dust ===
  float sparks = sparkle(uv, u_time, u_presence);

  // === COLOR COMPOSITION ===
  vec3 col = vec3(0.0);

  // Nebula: blend between color_b (deep) and color_a (warm) based on warp
  vec3 nebColor = mix(u_color_b * 0.6, u_color_a * 0.8, neb);
  col += nebColor * neb;

  // Torus: warm color on ring
  col += u_color_a * torus * (0.8 + u_sub * 0.4);

  // Waves: add as bright highlights
  col += u_color_c * waves * 0.6;
  col += u_color_b * waves * 0.3;

  // Sparkles: bright points
  col += u_color_c * sparks * 1.5;

  // === SUBTLE CENTER GLOW (not a starburst) ===
  float r = length(uv);
  float glow = exp(-r * r * 3.0) * (0.08 + u_energy * 0.12);
  col += u_color_c * glow;

  // === VIGNETTE — strong, cinematic ===
  float vig = 1.0 - dot(uv * 0.7, uv * 0.7);
  vig = smoothstep(0.0, 0.8, vig);
  col *= vig;

  // === CONTRAST ENHANCEMENT ===
  // S-curve for punchier contrast (key for projectors)
  col = col / (col + 0.5) * 1.5;

  // Gamma for projector (lift shadows slightly)
  col = pow(max(col, 0.0), vec3(0.95));

  gl_FragColor = vec4(col, 1.0);
}
