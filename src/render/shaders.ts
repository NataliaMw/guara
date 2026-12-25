const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
`

const NOISE = `
uniform sampler2D u_noise;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(u_noise, (i + f + 0.5) / 256.0, 0.0).r;
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p) * 1.07;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    a *= 0.5;
  }
  return v;
}
vec3 hex(int c) {
  return vec3(float((c >> 16) & 255), float((c >> 8) & 255), float(c & 255)) / 255.0;
}
uniform vec4 u_cut;
bool cutAway(vec3 world) {
  return u_cut.w > 0.5 && dot(world.xz, u_cut.xy) < u_cut.z;
}
vec3 hazed(vec3 colour, vec3 world, vec3 eye) {
  float far = smoothstep(55.0, 190.0, length(world - eye));
  return mix(colour, hex(0xc9b593), far * 0.92);
}
`

const SHADOW = `
uniform sampler2DShadow u_shadow;
uniform mat4 u_light;
float sunlit(vec3 world, float bias) {
  vec4 q = u_light * vec4(world, 1.0);
  vec3 c = q.xyz / q.w * 0.5 + 0.5;
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0) return 1.0;
  vec2 step = 0.95 / vec2(textureSize(u_shadow, 0));
  float total = 0.0;
  total += texture(u_shadow, vec3(c.xy + vec2(-step.x, -step.y), c.z - bias));
  total += texture(u_shadow, vec3(c.xy + vec2(step.x, -step.y), c.z - bias));
  total += texture(u_shadow, vec3(c.xy + vec2(-step.x, step.y), c.z - bias));
  total += texture(u_shadow, vec3(c.xy + vec2(step.x, step.y), c.z - bias));
  return total * 0.25;
}
`

const PLACE = `
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec2 a_uv;
layout(location = 3) in float a_material;
layout(location = 4) in vec4 a_instance;
layout(location = 5) in float a_turn;
uniform mat4 u_model;
uniform float u_instanced;
uniform float u_time;
void place(out vec3 world, out vec3 normal) {
  vec3 p = a_position;
  vec3 n = a_normal;
  if (u_instanced > 0.5) {
    float c = cos(a_turn);
    float s = sin(a_turn);
    mat3 r = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
    p = r * p * a_instance.w;
    if (a_material == 5.0) {
      p.x += sin(u_time * 0.9 + a_instance.x + a_position.y * 3.0) * 0.025;
    }
    world = p + a_instance.xyz;
    normal = r * n;
  } else {
    world = (u_model * vec4(p, 1.0)).xyz;
    normal = mat3(u_model) * n;
  }
}
`

const COVER = `
uniform vec3 u_clear;
uniform float u_clearing;
uniform float u_nearFade;
bool overRaft(vec3 world, vec3 eye) {
  if (u_clearing < 0.5) return false;
  vec3 toRaft = u_clear - eye;
  float t = dot(world - eye, toRaft) / dot(toRaft, toRaft);
  if (t > 1.04) return false;
  float gap = length(world - eye - toRaft * t);
  float open = 1.0 - smoothstep(4.2, 6.6, gap);
  return open * 0.93 > hash(gl_FragCoord.xy);
}
bool crowding(vec3 world, vec3 eye) {
  return overRaft(world, eye) || length(world - eye) < u_nearFade;
}
`

const BARK = `
uniform float u_tide;
vec3 bark(vec2 uv, vec3 world) {
  float ridge = noise(vec2(uv.x * 6.0, uv.y * 30.0));
  vec3 colour = hex(0x6a5540) * (0.7 + ridge * 0.6);
  colour = mix(colour, hex(0x3a2c20), 1.0 - smoothstep(0.02, 0.3, world.y));
  float ragged = (noise(world.xz * 6.0) - 0.5) * 0.08;
  colour = mix(colour, hex(0xC7B7A0), smoothstep(0.07, 0.02, abs(world.y - 1.0 - ragged)) * 0.75);
  return mix(colour, colour * 0.42, 1.0 - smoothstep(u_tide - 0.02, u_tide + 0.02, world.y + ragged));
}
`

const DAYLIGHT = `
vec3 daylit(vec3 colour, vec3 n, vec3 view, vec3 sun, vec3 sunColor, float shadow, float gloss, float shine, float through) {
  float facing = dot(n, sun);
  vec3 ambient = mix(vec3(0.40, 0.33, 0.25), vec3(0.66, 0.62, 0.56), n.y * 0.5 + 0.5);
  vec3 light = ambient + sunColor * max(facing, 0.0) * 0.66 * shadow + sunColor * max(-facing, 0.0) * through;
  vec3 half1 = normalize(sun + view);
  float spec = pow(max(dot(n, half1), 0.0), shine) * gloss * (0.35 + 0.65 * shadow);
  float sky = pow(1.0 - max(dot(n, view), 0.0), 3.0) * gloss * 0.6;
  return colour * light + vec3(0.93, 0.84, 0.66) * spec + hex(0xC7B7A0) * sky;
}
`

export const LIT_VERTEX = `${HEAD}${PLACE}
uniform mat4 u_viewProj;
out vec3 v_world;
out vec3 v_normal;
out vec3 v_local;
out vec2 v_uv;
flat out int v_material;
flat out float v_seed;
void main() {
  vec3 world;
  vec3 normal;
  place(world, normal);
  v_world = world;
  v_normal = normal;
  v_local = a_position;
  v_uv = a_uv;
  v_material = int(a_material + 0.5);
  v_seed = fract(a_instance.x * 0.371 + a_instance.z * 0.713) * u_instanced;
  gl_Position = u_viewProj * vec4(world, 1.0);
}
`

export const LIT_FRAGMENT = `${HEAD}${NOISE}${SHADOW}${COVER}${BARK}${DAYLIGHT}
in vec3 v_world;
in vec3 v_normal;
in vec3 v_local;
in vec2 v_uv;
flat in int v_material;
flat in float v_seed;
uniform vec3 u_eye;
uniform vec3 u_sun;
uniform vec3 u_sunColor;
uniform float u_time;
uniform float u_wetTop;
uniform float u_highlight;
uniform vec3 u_splash[7];
uniform vec3 u_mast[4];
uniform float u_cutBelow;
uniform vec4 u_see[7];
uniform float u_seeRadius;
uniform float u_under;
uniform vec3 u_raftAt;
out vec4 outColor;

vec3 sawnEnd(vec3 ray) {
  float t = (u_cut.z - dot(u_eye.xz, u_cut.xy)) / dot(ray.xz, u_cut.xy);
  vec3 p = u_eye + ray * t;
  vec2 r = p.xz - u_raftAt.xy;
  float across = r.x * sin(u_raftAt.z) + r.y * cos(u_raftAt.z);
  float off = mod(across + 0.307, 0.614) - 0.307;
  float radius = length(vec2(off, p.y - 0.06)) + (noise(vec2(across * 9.0, p.y * 9.0)) - 0.5) * 0.04;
  float ring = sin(radius * 120.0) * 0.5 + 0.5;
  vec3 wood = mix(hex(0xD9C9A3), hex(0x9c8456), ring * 0.55);
  wood = mix(wood, hex(0x5E4630), smoothstep(0.26, 0.33, radius));
  wood *= 1.0 - smoothstep(0.55, 0.9, noise(vec2(atan(p.y - 0.06, off) * 7.0, radius * 4.0))) * 0.35;
  return wood * mix(0.55, 1.0, smoothstep(-0.2, 0.3, p.y));
}

float boardsBehind(vec2 p) {
  float found = 0.0;
  for (int i = 0; i < 7; i++) {
    vec2 a = u_see[i].xy;
    vec2 ab = u_see[i].zw - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1.0), 0.0, 1.0);
    found = max(found, 1.0 - smoothstep(u_seeRadius * 0.55, u_seeRadius, length(p - a - ab * t)));
  }
  return found;
}

float segmentShade(vec3 origin, vec3 dir, vec3 a, vec3 b) {
  vec3 u = dir;
  vec3 v = b - a;
  vec3 w = origin - a;
  float uv = dot(u, v);
  float vv = dot(v, v);
  float uw = dot(u, w);
  float vw = dot(v, w);
  float den = vv - uv * uv;
  float t = clamp((vw - uv * uw) / max(den, 0.0001), 0.0, 1.0);
  float s = dot(a + v * t - origin, u);
  if (s < 0.02) return 1.0;
  return smoothstep(0.07, 0.17, length(origin + u * s - a - v * t));
}

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_world);
  vec3 colour = vec3(0.5);
  float gloss = 0.0;
  float shine = 30.0;
  float through = 0.0;
  int m = v_material;
  if (v_world.y < u_cutBelow && cutAway(v_world)) discard;
  if (m == 6 && crowding(v_world, u_eye)) discard;
  if (u_under > 0.5 && v_world.y > 0.36) discard;
  if (u_cut.w > 0.5 && (m == 0 || m == 1) && dot(n, view) < -0.05) {
    outColor = vec4(sawnEnd(-view), 1.0);
    return;
  }

  if (m == 0 || m == 1) {
    float waterline = 0.13 + (noise(v_world.xz * 3.1) - 0.5) * 0.09;
    float wet = 1.0 - smoothstep(waterline, waterline + 0.045, v_world.y);
    for (int i = 0; i < 7; i++) {
      float reach = 0.25 + u_splash[i].z * 1.5;
      float d = length((v_world.xz - u_splash[i].xy) * vec2(1.0, 1.0)) + (noise(v_world.xz * 7.0) - 0.5) * 0.45;
      wet = max(wet, (1.0 - smoothstep(reach * 0.55, reach, d)) * min(1.0, u_splash[i].z * 2.2));
    }
    float flood = 0.0;
    for (int i = 0; i < 7; i++) {
      float d = length(v_world.xz - u_splash[i].xy) + (noise(v_world.xz * 5.0 - u_time * 1.7) - 0.5) * 0.55;
      flood = max(flood, (1.0 - smoothstep(0.25, 0.45 + u_splash[i].z * 0.9, d)) * min(1.0, u_splash[i].z * 1.8));
    }
    vec3 dry = hex(0xD9C9A3);
    vec3 soaked = hex(0x7A6442);
    colour = mix(dry, soaked, wet);
    if (m == 0) {
      float fibre = noise(vec2(v_uv.x * 1.3, v_uv.y * 34.0));
      float fine = noise(vec2(v_uv.x * 5.0, v_uv.y * 90.0));
      float patch1 = fbm(vec2(v_uv.x * 0.8, v_uv.y * 2.4));
      colour *= 0.83 + fibre * 0.26 + (fine - 0.5) * 0.14;
      colour = mix(colour, colour * vec3(0.72, 0.66, 0.56), smoothstep(0.52, 0.72, patch1));
      colour = mix(colour, hex(0x7A6442) * 0.8, smoothstep(0.82, 0.92, noise(vec2(v_uv.x * 2.0, v_uv.y * 14.0))) * 0.6);
      float trunk = hash(vec2(floor(v_local.z * 1.35 + 9.0), 3.0));
      colour *= mix(vec3(0.9, 0.86, 0.8), vec3(1.04, 1.02, 1.0), trunk);
      colour = mix(colour, hex(0x7A6442), smoothstep(0.55, 0.75, fbm(vec2(v_uv.x * 0.35 + trunk * 9.0, v_uv.y * 1.2))) * 0.4);
      colour *= mix(0.55, 1.04, smoothstep(0.04, 0.36, v_world.y));
      float crack = smoothstep(0.035, 0.0, abs(noise(vec2(v_uv.x * 0.55, v_uv.y * 13.0)) - 0.5)) * smoothstep(0.5, 0.7, noise(v_uv * 1.7));
      colour *= 1.0 - crack * 0.45;
    } else {
      float r = length(v_uv);
      float ring = sin(r * 95.0 + noise(v_uv * 9.0) * 5.0);
      float spoke = noise(vec2(atan(v_uv.y, v_uv.x) * 9.0, r * 3.0));
      colour *= 0.82 + ring * 0.08 + spoke * 0.2;
      colour *= 1.0 - smoothstep(0.73, 0.8, spoke) * 0.45;
      colour *= 0.82 + smoothstep(0.0, 0.1, r) * 0.18;
    }
    float run = noise(v_world.xz * 8.0 + u_time * vec2(2.6, -1.9));
    colour = mix(colour, mix(hex(0x8C6A45), hex(0xC7B7A0), smoothstep(0.55, 0.85, run)), flood * 0.65);
    float lip = smoothstep(0.035, 0.0, abs(v_world.y - waterline - 0.035));
    gloss = wet * 0.22 + lip * 0.55 + flood * 0.7;
    shine = 46.0;
  } else if (m == 2) {
    float grain = noise(vec2(v_uv.x * 46.0, v_uv.y * 2.2));
    colour = hex(0x4A2C1D) * (0.78 + grain * 0.62);
    colour = mix(colour, hex(0x6b432a), smoothstep(0.55, 0.8, noise(vec2(v_uv.x * 17.0, v_uv.y * 1.1))));
    float edge = v_local.y - u_wetTop - (noise(vec2(v_local.x * 14.0, 2.0)) - 0.5) * 0.05;
    float wet = 1.0 - smoothstep(-0.008, 0.008, edge);
    colour = mix(colour * 1.55 + vec3(0.05, 0.035, 0.015), colour * 0.62, wet);
    colour = mix(colour, hex(0xD9C9A3), smoothstep(0.028, 0.004, abs(edge - 0.014)) * 0.8 * step(u_wetTop, 2.6));
    gloss = 0.08 + wet * 0.55;
    shine = 40.0;
    colour = mix(colour, hex(0xB59B63), u_highlight * 0.14);
  } else if (m == 3) {
    float twist = abs(fract(v_uv.x * 13.0 + v_uv.y * 8.0) - 0.5) * 2.0;
    colour = hex(0xB59B63) * (0.7 + twist * 0.42) * (0.88 + noise(v_uv * 40.0) * 0.24);
    colour = mix(colour, vec3(1.0, 0.93, 0.74), u_highlight * (0.65 + 0.3 * sin(u_time * 5.0)));
  } else if (m == 4) {
    vec2 q = v_uv;
    float warp = noise(vec2(q.x * 22.0, q.y * 3.0));
    float weft = noise(vec2(q.x * 3.0, q.y * 24.0));
    vec2 thread = abs(fract(q * 11.0) - 0.5);
    float fw = fwidth(q.x * 11.0);
    float weave = (1.0 - smoothstep(0.0, 0.8, fw)) * (smoothstep(0.18, 0.5, max(thread.x, thread.y)) - 0.4);
    float panel = abs(fract(q.x / 0.64 + 0.5) - 0.5) * 0.64;
    float seam = smoothstep(0.045, 0.02, panel);
    float stitch = smoothstep(0.012, 0.004, abs(panel - 0.032)) * step(0.45, fract(q.y * 14.0));
    float hem = smoothstep(0.13, 0.08, min(min(q.x, 4.8 - q.x), min(q.y, 3.6 - q.y)));
    float stain = fbm(q * 1.3);
    colour = hex(0xE8DEC6) * (0.9 + (warp - 0.5) * 0.2 + (weft - 0.5) * 0.16 + weave * 0.12);
    colour = mix(colour, colour * vec3(0.86, 0.79, 0.66), smoothstep(0.45, 0.75, stain));
    float thick = max(seam, hem);
    colour = mix(colour, colour * 0.84, thick);
    colour *= 1.0 - stitch * 0.35;
    if (!gl_FrontFacing) n = -n;
    n = normalize(n);
    float shade = 1.0;
    shade *= segmentShade(v_world, u_sun, u_mast[0], u_mast[1]);
    shade *= segmentShade(v_world, u_sun, u_mast[2], u_mast[3]);
    if (dot(n, view) < 0.0) n = -n;
    float behind = max(dot(-n, u_sun), 0.0);
    float front = max(dot(n, u_sun), 0.0);
    vec3 ambient = vec3(0.66, 0.62, 0.56);
    vec3 lit = colour * (ambient * (0.84 + n.y * 0.1) + u_sunColor * front * 0.45 * shade);
    vec3 glow = colour * u_sunColor * vec3(1.0, 0.91, 0.7) * pow(behind, 0.7) * (0.74 - thick * 0.36 - (warp - 0.5) * 0.24);
    lit += glow * shade;
    lit *= mix(1.0, 0.8, (1.0 - shade) * step(0.01, behind));
    outColor = vec4(min(lit, vec3(0.97, 0.94, 0.86)), 1.0 - boardsBehind(gl_FragCoord.xy) * 0.8);
    return;
  } else if (m == 6) {
    colour = bark(v_uv, v_world);
  } else if (m == 7) {
    float fold = fbm(v_uv * vec2(4.0, 5.0));
    vec2 thread = abs(fract(v_uv * 16.0) - 0.5);
    colour = hex(0xD8CBB0) * (0.78 + fold * 0.4 + (max(thread.x, thread.y) - 0.35) * 0.14);
  } else if (m == 8) {
    float row = floor(v_uv.y * 17.0);
    float over = step(0.5, fract(v_uv.x * 7.0 + mod(row, 2.0) * 0.5));
    float round1 = sin(3.14159 * fract(v_uv.y * 17.0));
    colour = hex(0x9a7a46) * (0.55 + 0.35 * over + 0.3 * round1);
  } else if (m == 9) {
    float band = noise(v_local.xy * 30.0 + v_local.z * 11.0);
    colour = mix(hex(0xC4532F), hex(0xD97A4E), smoothstep(0.55, 0.85, band));
    colour = mix(colour, hex(0xE6CBA6), smoothstep(0.78, 0.9, noise(v_local.zx * 24.0)) * 0.6);
    gloss = 0.22;
  } else if (m == 10) {
    float taper = 1.0 - smoothstep(0.55, 1.0, v_uv.y);
    if (abs(v_uv.x - 0.5) > 0.5 * taper) discard;
    float barb = step(0.22, fract((v_uv.y + abs(v_uv.x - 0.5) * 0.7) * 9.0));
    colour = mix(hex(0xE8DEC6), hex(0x4a3524), smoothstep(0.45, 1.1, v_local.x)) * (0.8 + barb * 0.25);
    if (dot(n, view) < 0.0) n = -n;
  } else if (m == 11) {
    float ripple = noise(v_world.xz * 9.0 - u_time * 3.0);
    colour = mix(hex(0xa4855b), hex(0x5E4630), ripple * 0.8);
    colour = mix(colour, hex(0xe6d6b4), smoothstep(0.52, 0.85, noise(v_world.xz * 8.0 + u_time * 2.0)) * 0.85);
    gloss = 0.3;
    shine = 60.0;
  } else if (m == 12) {
    colour = hex(0x8a5434) * (0.8 + fbm(v_uv * 6.0) * 0.45);
    colour = mix(colour, hex(0x4A2C1D), smoothstep(0.03, 0.0, abs(v_local.y - 0.65)) * 0.8);
    gloss = 0.12;
  } else if (m == 14) {
    colour = hex(0xC4532F) * (0.86 + noise(v_uv * 25.0) * 0.24);
    if (dot(n, view) < 0.0) n = -n;
    through = 0.25;
  } else if (m == 15) {
    float node = smoothstep(0.04, 0.0, abs(fract(v_uv.x * 1.4) - 0.5));
    colour = hex(0x9c8456) * (0.82 + noise(vec2(v_uv.x * 3.0, v_uv.y * 60.0)) * 0.34) * (1.0 - node * 0.35);
  } else if (m == 17) {
    float ripple = noise(v_world.xz * 11.0 - u_time * 2.2);
    float rim = smoothstep(0.55, 1.0, max(abs(v_uv.x - 0.5), abs(v_uv.y - 0.5)) * 2.0);
    colour = mix(hex(0x2b1d10), hex(0x6e5036), ripple * 0.55);
    colour = mix(colour, hex(0xddd0b8), rim * smoothstep(0.35, 0.8, noise(v_world.xz * 7.0 + u_time * 1.6)));
    gloss = 0.7;
    shine = 70.0;
  } else if (m == 18) {
    float straw = noise(vec2(v_uv.x * 9.0, v_uv.y * 1.6));
    float course = smoothstep(0.75, 1.0, fract(v_uv.y * 2.2 + noise(vec2(v_uv.x * 2.0, 3.0)) * 0.3));
    colour = hex(0x9a7a46) * (0.68 + straw * 0.55) * (1.0 - course * 0.3);
    if (dot(n, view) < 0.0) n = -n;
  } else if (m == 19) {
    colour = hex(0xE8DEC6) * (0.84 + fbm(v_local.xy * 2.3 + v_local.z) * 0.22);
  } else if (m == 20) {
    float patch1 = fbm(v_uv * 0.42);
    float canopy = noise(v_uv * 1.9);
    colour = mix(hex(0x6f7a34), hex(0x34481f), smoothstep(0.35, 0.65, patch1));
    colour *= 0.72 + canopy * 0.55;
    colour = mix(colour, hex(0x9c7a50), smoothstep(0.62, 0.75, fbm(v_uv * 0.23 + 8.0)));
    colour = mix(colour, hex(0x8a7152), 1.0 - smoothstep(0.1, 1.2, v_local.y));
  } else if (m == 21) {
    colour = hex(0xf1ead8);
    if (dot(n, view) < 0.0) n = -n;
    through = 0.5;
  } else if (m == 22) {
    colour = hex(0xC4532F);
  } else {
    float grain = noise(vec2(v_uv.x * 3.0, v_uv.y * 40.0));
    colour = hex(0x8a6c48) * (0.74 + grain * 0.5);
  }

  float shadow = sunlit(v_world + n * 0.05, 0.0012);
  outColor = vec4(hazed(daylit(colour, n, view, u_sun, u_sunColor, shadow, gloss, shine, through), v_world, u_eye), 1.0);
  if (u_under > 0.5) {
    float depth = max(-v_world.y, 0.0);
    outColor = vec4(mix(colour * 1.25, hex(0x8C6A45), 0.18 + smoothstep(0.0, 1.8, depth) * 0.5), 0.94 - smoothstep(0.2, 2.0, depth) * 0.4);
  }
}
`

export const FOLIAGE_FRAGMENT = `${HEAD}${NOISE}${SHADOW}${COVER}${BARK}${DAYLIGHT}
in vec3 v_world;
in vec3 v_normal;
in vec2 v_uv;
flat in int v_material;
flat in float v_seed;
uniform vec3 u_eye;
uniform vec3 u_sun;
uniform vec3 u_sunColor;
out vec4 outColor;
void main() {
  if (cutAway(v_world)) discard;
  bool mangrove = v_material != 13;
  if (mangrove && crowding(v_world, u_eye)) discard;
  vec3 view = normalize(u_eye - v_world);
  vec3 n = normalize(v_normal);
  if (v_material == 6) {
    float shade = sunlit(v_world + n * 0.05, 0.0012);
    outColor = vec4(hazed(daylit(bark(v_uv, v_world), n, view, u_sun, u_sunColor, shade, 0.0, 30.0, 0.0), v_world, u_eye), 1.0);
    return;
  }
  float width = pow(max(sin(3.14159 * clamp(v_uv.y, 0.0, 1.0)), 0.0), mangrove ? 0.85 : 0.42) * 0.5;
  if (width < abs(v_uv.x - 0.5)) discard;
  vec3 colour = mangrove ? hex(0x3F5A2A) : hex(0x6F8F3A);
  colour *= 1.0 + (noise(v_world.xz * 2.3) - 0.5 + (v_seed - 0.5)) * 0.55;
  if (mangrove) colour = mix(colour, hex(0x6F8F3A), smoothstep(0.62, 0.9, noise(v_world.xz * 0.55 + v_seed * 9.0)) * 0.55);
  colour *= 0.86 + v_uv.y * 0.24;
  colour = mix(colour, colour * 1.45, smoothstep(0.045, 0.0, abs(v_uv.x - 0.5)) * 0.7);
  if (mangrove) colour *= mix(0.55, 1.08, smoothstep(0.7, 3.4, v_world.y));
  if (dot(n, view) < 0.0) n = -n;
  n = normalize(n + vec3(0.0, 0.6, 0.0));
  float shadow = mix(0.35, 1.0, sunlit(v_world + n * 0.3, 0.004));
  outColor = vec4(hazed(daylit(colour, n, view, u_sun, u_sunColor, shadow, 0.16, 18.0, 0.18), v_world, u_eye), 1.0);
}
`

export const DEPTH_VERTEX = `${HEAD}${PLACE}
uniform mat4 u_viewProj;
out vec2 v_uv;
flat out int v_material;
void main() {
  vec3 world;
  vec3 normal;
  place(world, normal);
  v_uv = a_uv;
  v_material = int(a_material + 0.5);
  gl_Position = u_viewProj * vec4(world, 1.0);
}
`

export const DEPTH_FRAGMENT = `${HEAD}
in vec2 v_uv;
flat in int v_material;
void main() {
  if (v_material == 5 && abs(v_uv.x - 0.5) > 0.5 * sin(3.14159 * v_uv.y)) discard;
}
`

export const GROUND_VERTEX = `${HEAD}
layout(location = 0) in vec2 a_cell;
uniform mat4 u_viewProj;
uniform vec2 u_centre;
uniform sampler2D u_field;
uniform vec4 u_bounds;
out vec3 v_world;
void main() {
  vec2 p = u_centre + a_cell + sign(a_cell) * pow(max(abs(a_cell) - 40.0, vec2(0.0)), vec2(2.0)) * 0.3;
  float d = texture(u_field, (p - u_bounds.xy) / u_bounds.zw).r;
  float y = d > -0.3 ? smoothstep(-0.3, 3.5, d) * 0.62 - 0.012 : 0.0;
  v_world = vec3(p.x, max(y, 0.0), p.y);
  gl_Position = u_viewProj * vec4(v_world, 1.0);
}
`

export const GROUND_FRAGMENT = `${HEAD}${NOISE}${SHADOW}
in vec3 v_world;
uniform vec3 u_eye;
uniform vec3 u_sun;
uniform vec3 u_sunColor;
uniform float u_time;
uniform sampler2D u_field;
uniform vec4 u_bounds;
uniform sampler2D u_trail;
uniform vec3 u_trailWindow;
uniform vec2 u_wind;
uniform vec2 u_windDrift;
uniform vec4 u_gusts[9];
uniform vec2 u_flow;
uniform vec2 u_flowDrift;
uniform vec3 u_raft;
uniform float u_speed;
uniform vec4 u_heaps[7];
uniform float u_tide;
out vec4 outColor;

float waveSlope(vec2 p, vec2 dir, float len, float speed, out vec2 slope) {
  float k = 6.28318 / len;
  float wob = noise(p / (len * 2.3)) * 5.0;
  float phase = dot(p, dir) * k - u_time * speed * k + wob;
  slope = dir * cos(phase);
  return sin(phase);
}

vec3 overcast(vec3 ray) {
  float up = clamp(ray.y, 0.0, 1.0);
  vec2 q = ray.xz / (up + 0.35);
  float cloud = fbm(q * 2.6 + vec2(3.0, u_time * 0.004));
  vec3 sky = mix(hex(0x9d8a70), hex(0xC7B7A0), smoothstep(0.3, 0.62, cloud));
  return mix(sky, hex(0xddd0b8), smoothstep(0.6, 0.8, cloud));
}

void main() {
  if (cutAway(v_world)) discard;
  vec2 p = v_world.xz;
  float depthField = texture(u_field, (p - u_bounds.xy) / u_bounds.zw).r;
  float d = depthField + (noise(p * 1.7) - 0.5) * 0.45;
  vec3 view = normalize(u_eye - v_world);
  float shadow = sunlit(v_world, 0.0015);
  vec2 q = p - u_flowDrift;

  if (d > 0.0) {
    float wetness = 1.0 - smoothstep(0.1, 2.6, d + (fbm(p * 0.7) - 0.5) * 1.6);
    vec3 mud = mix(hex(0x8a7152), hex(0x55402b), wetness);
    mud *= 0.82 + fbm(p * 1.9) * 0.36;
    float root = smoothstep(0.82, 0.9, noise(p * 7.5)) * smoothstep(0.35, 0.6, noise(p * 0.9));
    mud *= 1.0 - root * 0.45;
    float litter = smoothstep(0.72, 0.8, noise(p * 3.6 + 11.0)) * smoothstep(1.0, 3.0, d);
    mud = mix(mud, hex(0x3F5A2A) * 0.85, litter);
    mud = mix(mud, hex(0x3b4a28) * (0.7 + fbm(p * 1.1) * 0.6), smoothstep(3.5, 7.5, d));
    float e = 0.12;
    vec2 bump = vec2(fbm((p + vec2(e, 0.0)) * 2.4) - fbm((p - vec2(e, 0.0)) * 2.4), fbm((p + vec2(0.0, e)) * 2.4) - fbm((p - vec2(0.0, e)) * 2.4));
    vec3 n = normalize(vec3(-bump.x * 2.4, 1.0, -bump.y * 2.4));
    vec3 light = vec3(0.55, 0.5, 0.43) + u_sunColor * max(dot(n, u_sun), 0.0) * 0.72 * shadow;
    float spec = pow(max(dot(n, normalize(u_sun + view)), 0.0), 40.0) * wetness * 0.55;
    vec3 sheen = overcast(reflect(-view, n)) * wetness * wetness * 0.22;
    float edge = smoothstep(0.22, 0.0, d);
    float highWater = smoothstep(0.09, 0.02, abs(d - 1.5 + u_tide - (noise(p * 2.6) - 0.5) * 0.5));
    mud = mix(mud, hex(0xC7B7A0), highWater * 0.5);
    outColor = vec4(hazed(mix(mud * light + sheen + vec3(0.9, 0.8, 0.6) * spec * shadow, hex(0x8C6A45) * 0.95, edge * 0.7), v_world, u_eye), 1.0);
    return;
  }

  vec2 along = u_flow;
  vec2 across = vec2(-along.y, along.x);
  vec2 f = vec2(dot(q, along), dot(q, across));
  vec2 warp = vec2(fbm(f * 0.09 + 4.0), fbm(f * 0.11 + 9.0)) - 0.5;
  float streak = fbm(f * vec2(0.045, 0.34) + warp * 2.2);
  float fine = fbm(f * vec2(0.16, 1.25) + warp * 5.0);
  float cloudSilt = fbm(q * 0.045 + 17.0);
  vec3 body = hex(0x8C6A45);
  body = mix(body, hex(0x74563a), smoothstep(0.5, 0.74, streak) * 0.45);
  body = mix(body, hex(0x9c7a50), smoothstep(0.52, 0.78, 1.0 - streak) * 0.35);
  body = mix(body, hex(0xa4855b), smoothstep(0.6, 0.82, fine) * 0.1);
  body = mix(body, hex(0x6e5036), smoothstep(0.56, 0.8, cloudSilt) * 0.6);

  float gust = 0.0;
  vec2 ragged = (vec2(noise(p * 0.22 + 3.0), noise(p * 0.22 + 8.0)) - 0.5) * 6.0;
  for (int i = 0; i < 9; i++) {
    vec4 g = u_gusts[i];
    vec2 r = p - g.xy + ragged;
    float dist = length(r) / g.z;
    gust += g.w * max(0.0, 1.0 - dist * dist);
  }
  gust = smoothstep(0.03, 0.3, gust + (fbm(p * 0.35 - u_windDrift * 0.28) - 0.5) * 0.22);

  vec2 w = normalize(u_wind);
  vec2 wc = vec2(-w.y, w.x);
  vec2 rp = p - u_windDrift * 0.8;
  vec2 slope = vec2(0.0);
  vec2 sl;
  float crest = 0.0;
  crest += waveSlope(rp, w, 2.4, 0.3, sl) * 0.6;
  slope += sl * 0.06;
  float broken = smoothstep(0.25, 0.7, noise(vec2(dot(rp, w) * 0.9, dot(rp, wc) * 0.32)));
  float bend = noise(vec2(dot(rp, wc) * 0.7, dot(rp, w) * 0.45)) * 0.9 + noise(vec2(dot(rp, wc) * 2.1, dot(rp, w) * 1.3)) * 0.22;
  float ripplePhase = (dot(rp, w) + bend) * 6.28318 / 0.6;
  float ruffle = sin(ripplePhase);
  float cell = smoothstep(0.38, 0.72, noise(vec2(dot(rp, w) * 1.9, dot(rp, wc) * 1.05)));
  slope += w * cos(ripplePhase) * gust * cell * 0.15;
  slope *= 0.55 + broken * 0.6;
  float swell = 0.16;
  slope += (vec2(noise(q * 0.55 + u_time * 0.11), noise(q * 0.55 + 31.0 - u_time * 0.09)) - 0.5) * swell;

  vec2 uv = (q - u_trailWindow.xy) / u_trailWindow.z + 0.5;
  vec4 trail = vec4(0.0);
  float e = 1.0 / 1024.0;
  if (all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
    vec2 wobble = (vec2(noise(q * 2.2), noise(q * 2.2 + 7.0)) - 0.5) * 0.006;
    trail = texture(u_trail, uv + wobble);
    vec2 g = vec2(
      texture(u_trail, uv + wobble + vec2(e * 3.0, 0.0)).r - texture(u_trail, uv + wobble - vec2(e * 3.0, 0.0)).r,
      texture(u_trail, uv + wobble + vec2(0.0, e * 3.0)).r - texture(u_trail, uv + wobble - vec2(0.0, e * 3.0)).r
    );
    slope += g * 0.55;
  }

  vec2 local = p - u_raft.xy;
  float c = cos(u_raft.z);
  float sn = sin(u_raft.z);
  vec2 rl = vec2(local.x * c - local.y * sn, local.x * sn + local.y * c);
  vec2 box = abs(rl - vec2(0.1, 0.0)) - vec2(5.4 - max(0.0, abs(rl.y) - 0.7) * 0.75, 2.55);
  float hull = length(max(box, 0.0)) + min(max(box.x, box.y), 0.0);
  float lap = smoothstep(1.5, 0.0, hull) * (0.35 + u_speed * 0.45);
  slope += normalize(local + 0.001) * sin(hull * 13.0 - u_time * 6.0 + noise(p * 3.0) * 4.0) * lap * 0.09;

  float heapLight = 0.0;
  float heapDark = 0.0;
  for (int i = 0; i < 7; i++) {
    vec4 h = u_heaps[i];
    if (h.z < 0.01) continue;
    vec2 r = p - h.xy;
    vec2 flow = vec2(cos(h.w), sin(h.w));
    float ahead = dot(r, flow);
    float side = dot(r, vec2(-flow.y, flow.x));
    float bow = exp(-pow((length(vec2(ahead * 1.5, side)) - 1.1 - h.z) * 3.2, 2.0)) * smoothstep(-0.3, 0.6, ahead);
    float lee = smoothstep(0.3, -0.5, ahead) * exp(-pow(side / (0.55 - ahead * 0.14), 2.0)) * exp(ahead * 0.22);
    heapLight += bow * h.z;
    heapDark += lee * h.z * (0.6 + noise(vec2(ahead * 2.0 + u_time * 2.4, side * 3.0)) * 0.8);
    slope += normalize(r + 0.001) * bow * h.z * 0.5;
  }

  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 ray = reflect(-view, n);
  float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, view), 0.0), 4.0);
  float mirror = clamp(0.16 + fresnel * 1.6 - gust * 0.12, 0.0, 0.7);
  body = mix(body, hex(0x4d3a28), gust * 0.58);
  body = mix(body, hex(0x5E4630), clamp(heapDark * 0.9 + trail.g * 0.85, 0.0, 0.85));
  body = mix(body, hex(0xb8996c), clamp(trail.r * 0.85, 0.0, 0.7));

  vec3 sky = overcast(ray);
  vec3 colour = mix(body, sky, mirror);
  float tilt = dot(n.xz, normalize(u_sun.xz));
  colour *= 1.0 + tilt * 0.8;
  colour = mix(colour, hex(0xC7B7A0), smoothstep(0.3, 0.6, crest) * broken * 0.08);
  colour = mix(colour, hex(0xd2bd93), smoothstep(0.4, 0.98, ruffle) * gust * cell * 0.75);
  colour *= 1.0 - smoothstep(0.2, -0.9, ruffle) * gust * cell * 0.2;
  colour += hex(0xC7B7A0) * clamp(heapLight * 0.55, 0.0, 0.4);
  float glint = pow(max(dot(ray, u_sun), 0.0), 90.0);
  colour += vec3(0.95, 0.80, 0.55) * glint * 0.4 * shadow;

  float near = smoothstep(-6.5, -0.4, d + (noise(vec2(p.x * 0.5, p.y * 0.5) + n.xz * 4.0) - 0.5) * 3.5);
  vec3 reflected = mix(hex(0x4a4a2a), hex(0x3F5A2A), noise(p * 1.4 + n.xz * 9.0));
  colour = mix(colour, reflected, near * (0.35 + 0.35 * noise(p * 0.9 + n.xz * 11.0)));
  colour = mix(colour, hex(0x7b5c3c), smoothstep(-0.7, 0.0, d) * 0.8);

  colour *= mix(0.74, 1.0, shadow);
  colour *= 1.0 - smoothstep(0.75, -0.05, hull) * 0.34;
  colour = mix(colour, hex(0xC7B7A0), smoothstep(0.13, 0.02, abs(hull - 0.1 - noise(p * 4.0 + u_time) * 0.14)) * 0.22);
  outColor = vec4(hazed(colour * mix(vec3(1.0), u_sunColor, 0.25), v_world, u_eye), 1.0);
}
`

export const STAMP_VERTEX = `${HEAD}
layout(location = 0) in vec4 a_stamp;
layout(location = 1) in vec2 a_tint;
uniform vec3 u_trailWindow;
out vec2 v_tint;
out float v_alpha;
void main() {
  vec2 uv = (a_stamp.xy - u_trailWindow.xy) / u_trailWindow.z;
  gl_Position = vec4(uv * 2.0, 0.0, 1.0);
  gl_PointSize = a_stamp.z / u_trailWindow.z * 1024.0;
  v_alpha = a_stamp.w;
  v_tint = a_tint;
}
`

export const STAMP_FRAGMENT = `${HEAD}
in vec2 v_tint;
in float v_alpha;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.1, r) * v_alpha;
  outColor = vec4(v_tint * a, 0.0, a);
}
`

export const COPY_VERTEX = `${HEAD}
uniform vec2 u_offset;
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID & 1) * 4 - 1), float((gl_VertexID >> 1) * 4 - 1));
  v_uv = p * 0.5 + 0.5 + u_offset;
  gl_Position = vec4(p, 0.0, 1.0);
}
`

export const COPY_FRAGMENT = `${HEAD}
uniform sampler2D u_source;
uniform float u_fade;
in vec2 v_uv;
out vec4 outColor;
void main() {
  if (any(lessThan(v_uv, vec2(0.0))) || any(greaterThan(v_uv, vec2(1.0)))) outColor = vec4(0.0);
  else outColor = max(texture(u_source, v_uv) - u_fade, 0.0);
}
`

export const RIBBON_VERTEX = `${HEAD}
layout(location = 0) in vec3 a_position;
uniform mat4 u_viewProj;
out float v_alpha;
out vec3 v_world;
void main() {
  v_world = vec3(a_position.x, 0.035, a_position.y);
  v_alpha = a_position.z;
  gl_Position = u_viewProj * vec4(v_world, 1.0);
}
`

export const RIBBON_FRAGMENT = `${HEAD}${NOISE}
in float v_alpha;
in vec3 v_world;
uniform float u_time;
out vec4 outColor;
void main() {
  float lace = smoothstep(0.42, 0.66, noise(v_world.xz * 4.2 + u_time * 0.25));
  outColor = vec4(hex(0xddd0b8), v_alpha * lace * (0.4 + 0.6 * noise(v_world.xz * 0.9)));
}
`

export const SECTION_VERTEX = `${HEAD}
layout(location = 0) in vec2 a_corner;
uniform mat4 u_viewProj;
uniform vec3 u_origin;
uniform vec3 u_along;
out vec2 v_at;
out vec3 v_world;
void main() {
  v_at = vec2(a_corner.x * 14.0, a_corner.y * 7.0 - 6.9);
  v_world = u_origin + u_along * v_at.x + vec3(0.0, v_at.y, 0.0);
  gl_Position = u_viewProj * vec4(v_world, 1.0);
}
`

export const SECTION_FRAGMENT = `${HEAD}${NOISE}
in vec2 v_at;
in vec3 v_world;
uniform float u_time;
uniform vec4 u_blade;
uniform float u_show;
out vec4 outColor;
void main() {
  float surface = sin(v_at.x * 3.1 - u_time * 2.4) * 0.025 + (noise(vec2(v_at.x * 2.3 - u_time, u_time * 0.7)) - 0.5) * 0.07;
  float depth = surface - v_at.y;
  if (depth < -0.035) discard;
  vec3 colour = mix(hex(0xa07c4f), hex(0x5E4630), smoothstep(0.0, 1.1, depth));
  colour = mix(colour, hex(0x1f150c), smoothstep(0.9, 3.6, depth));
  float shaft = smoothstep(0.55, 0.9, noise(vec2((v_at.x + depth * 0.45) * 1.7 + sin(u_time * 0.4), u_time * 0.25))) * smoothstep(2.4, 0.0, depth);
  colour += hex(0xC7B7A0) * shaft * 0.2;
  float alpha = mix(0.2, 0.9, smoothstep(0.0, 2.0, depth));
  vec2 from = vec2((v_at.x - u_blade.x) * u_blade.w, -depth - u_blade.y);
  float trail = max(from.x, 0.0);
  float spread = 0.28 + trail * 0.42;
  float body = exp(-pow((from.y - trail * 0.12 - 0.12) / spread, 2.0)) * smoothstep(-0.45, 0.15, from.x) * exp(-trail * 0.34);
  vec2 roll = vec2(fbm(from * 1.3 - vec2(u_time * 0.9, 0.0)), fbm(from * 1.3 + 7.0 + vec2(0.0, u_time * 0.5))) - 0.5;
  float puff = smoothstep(0.34, 0.72, fbm((from + roll * 1.6) * 2.1 - vec2(u_time * 1.6, u_time * 0.2)));
  float silt = clamp(body * puff * (0.25 + u_blade.z * 1.6), 0.0, 1.0);
  colour = mix(colour, hex(0xd0a96f), silt);
  alpha = max(alpha, silt * 0.88);
  float speck = step(0.982, noise(vec2(v_at.x * 14.0 - u_time * 3.0 * u_blade.w, v_at.y * 14.0)));
  colour += hex(0xC7B7A0) * speck * 0.3 * smoothstep(2.0, 0.2, depth);
  float line = smoothstep(0.05, 0.0, abs(depth - 0.01));
  colour = mix(colour, hex(0xf1e6cc), line * (0.55 + 0.45 * noise(vec2(v_at.x * 5.0 - u_time * 2.0, 1.0))));
  alpha = max(alpha, line * 0.95);
  float edge = smoothstep(14.0, 11.0, abs(v_at.x));
  outColor = vec4(colour, alpha * u_show * edge);
}
`
