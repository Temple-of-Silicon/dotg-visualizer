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

// --- inline noise (vite imports as raw string, no #include) ---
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

// --- Toroidal field (2D cross-section of torus) ---
float toroidalField(vec2 uv, float time, float bass, float sub) {
  // Torus parameters
  float R = 0.35 + sub * 0.08;  // major radius breathes with sub
  float flow = time * (0.3 + bass * 0.7);  // flow speed driven by bass

  // Convert to toroidal-ish coordinates
  float r = length(uv);
  float theta = atan(uv.y, uv.x);

  // Distance to torus cross-section ring
  float ringDist = abs(r - R);
  float ring = smoothstep(0.18, 0.0, ringDist);

  // Flow lines — energy circulating through the torus
  float angle = atan(uv.y, uv.x - R * sign(uv.x));
  float flowLine = sin(angle * 6.0 + flow + r * 10.0) * 0.5 + 0.5;
  flowLine *= ring;

  // Inner column — energy rising through center
  float column = smoothstep(0.08, 0.0, abs(uv.x)) *
                 smoothstep(R + 0.1, R * 0.3, abs(uv.y));
  float columnFlow = sin(uv.y * 12.0 - flow * 2.0) * 0.5 + 0.5;
  column *= columnFlow;

  return flowLine * 0.7 + column * 0.5;
}

// --- Standing waves ---
float standingWaves(vec2 uv, float time, float mid, float high) {
  float r = length(uv);
  // Base wave pattern
  float wave = sin(r * 20.0 - time * 0.5) * mid;
  // Harmonics driven by high frequencies
  wave += sin(r * 40.0 + time * 0.3) * high * 0.5;
  wave += sin(r * 60.0 - time * 0.7) * high * 0.25;
  // Standing wave nodes (fixed bright rings)
  float nodes = pow(abs(sin(r * 15.0)), 8.0) * mid * 2.0;
  return max(wave * 0.3, 0.0) + nodes;
}

// --- Pendulum oscillation ---
vec2 pendulumOffset(float time, float energy) {
  float swing = sin(time * 0.4) * (0.02 + energy * 0.06);
  float sway = cos(time * 0.27) * (0.01 + energy * 0.03);
  return vec2(swing, sway);
}

// --- Sparkle particles (pseudo-random from noise) ---
float sparkle(vec2 uv, float time, float presence) {
  float n = snoise(uv * 50.0 + time * 0.5);
  float threshold = 1.0 - presence * 0.3;
  return smoothstep(threshold, 1.0, n) * presence * 2.0;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - u_resolution * 0.5) / min(u_resolution.x, u_resolution.y);

  // Apply pendulum sway
  uv += pendulumOffset(u_time, u_energy);

  // Compose layers
  float torus = toroidalField(uv, u_time, u_bass, u_sub);
  float waves = standingWaves(uv, u_time, u_mid, u_high);
  float sparks = sparkle(uv, u_time, u_presence);

  // Color mixing
  vec3 col = vec3(0.0);
  col += u_color_a * torus;           // warm amber for torus flow
  col += u_color_b * waves * 0.8;     // deep purple for wave nodes
  col += u_color_c * sparks;          // pale gold sparkle
  col += u_color_a * waves * 0.3;     // amber tint on waves

  // Subtle vignette
  float vig = 1.0 - dot(uv * 0.8, uv * 0.8);
  col *= smoothstep(0.0, 0.5, vig);

  // Gentle glow at center
  float glow = 0.03 / (length(uv) + 0.1);
  col += u_color_c * glow * (0.3 + u_energy * 0.4);

  gl_FragColor = vec4(col, 1.0);
}
