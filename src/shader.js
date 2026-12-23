const VERTEX_SHADER_SOURCE = `#version 300 es
  in vec2 aPosition;
  void main() {
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
  precision highp float;

  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uScroll;
  uniform vec2 uParallax; // smooth pointer parallax in [-1, 1]
  uniform float uTheme;   // 0.0 = dark (night + full moon), 1.0 = light (day + sun)

  out vec4 fragColor;

  // Sin-free hashes for consistent star & cloud noise across mobile/desktop GPUs
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  // 4-octave rotated fBM for sculpted cloud billows
  float fbm4(vec2 p) {
    const mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    float sum = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      sum += amp * valueNoise(p);
      p = rot * p * 2.04 + vec2(13.7, 9.2);
      amp *= 0.49;
    }
    return sum;
  }

  // Crisp tiled star layer with organic twinkle & occasional 4-point glint
  vec3 starLayer(vec2 p, float scale, float density, float time, float seed) {
    vec2 gv = p * scale;
    vec2 id = floor(gv);
    vec2 f = fract(gv) - 0.5;

    float rnd = hash12(id + seed);
    if (rnd > density) return vec3(0.0);

    vec2 jitter = (hash22(id + seed * 1.7) - 0.5) * 0.72;
    vec2 d = f - jitter;
    float dist = length(d);

    float size = mix(0.028, 0.072, fract(rnd * 37.3));
    float core = smoothstep(size, 0.0, dist);
    float glow = exp(-dist * dist / (size * size * 2.4)) * 0.35;

    // Gentle twinkle
    float twinkleSpeed = mix(1.1, 3.2, fract(rnd * 91.7));
    float twinklePhase = fract(rnd * 53.1) * 6.28318;
    float twinkle = 0.68 + 0.32 * sin(time * twinkleSpeed + twinklePhase);

    // Subtle 4-point diffraction sparkle on the brightest stars
    float sparkle = 0.0;
    if (rnd < density * 0.16) {
      float sx = exp(-abs(d.x) * 34.0) * exp(-abs(d.y) * 7.5);
      float sy = exp(-abs(d.y) * 34.0) * exp(-abs(d.x) * 7.5);
      sparkle = (sx + sy) * 0.42 * twinkle;
    }

    // Natural stellar color temperature (warm champagne, crisp white, pale sapphire)
    float temp = fract(rnd * 17.9);
    vec3 starCol = mix(
      vec3(0.76, 0.87, 1.0),
      vec3(1.0, 0.91, 0.74),
      smoothstep(0.25, 0.85, temp)
    );

    float brightness = mix(0.45, 1.15, fract(rnd * 123.4));
    return starCol * (core + glow + sparkle) * twinkle * brightness;
  }

  // Sculpted cloud density field: combines broad cloud banks with billowy edges
  float sampleCloudBank(vec2 uv, float t) {
    vec2 drift = vec2(-t * 0.022, t * 0.004);
    float base = fbm4(uv * vec2(0.85, 1.45) + drift);
    float detail = fbm4(uv * vec2(2.05, 3.10) + drift * 1.65 + vec2(4.1, 2.7));
    float billow = base * 0.72 + detail * 0.28;
    // Carve clear sky openings so distinct clouds & stars breathe
    return smoothstep(0.46, 0.80, billow);
  }

  // High wispy cirrus streaks
  float sampleCirrus(vec2 uv, float t) {
    vec2 drift = vec2(-t * 0.011, 0.0);
    float warp = valueNoise(uv * vec2(0.9, 1.8) + drift);
    float wisp = fbm4(uv * vec2(0.65, 2.8) + drift + vec2(warp * 0.55, 0.0));
    return smoothstep(0.55, 0.86, wisp) * 0.55;
  }

  // Smooth union & tapered capsule SDFs for an organic daytime flying bird
  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  float sdTaperedCapsule(vec2 p, vec2 a, vec2 b, float rA, float rB) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    return length(pa - ba * h) - mix(rA, rB, h);
  }

  // Articulated 3/4 silhouette of a gliding/flapping bird in local space (+x = forward)
  float sdFlyingBird(vec2 q, float beat, float tipLag) {
    float body = sdTaperedCapsule(q, vec2(-0.26, -0.01), vec2(0.26, 0.02), 0.032, 0.044);
    float beak = sdTaperedCapsule(q, vec2(0.24, 0.025), vec2(0.41, 0.01), 0.024, 0.006);
    float tailLower = sdTaperedCapsule(q, vec2(-0.22, -0.01), vec2(-0.54, -0.05), 0.028, 0.009);
    float tailUpper = sdTaperedCapsule(q, vec2(-0.22, -0.01), vec2(-0.48, 0.015), 0.024, 0.008);
    float d = smin(body, beak, 0.020);
    d = smin(d, min(tailLower, tailUpper), 0.024);

    // Wide sweeping near wing with primary-tip phase lag
    vec2 nShoulder = vec2(0.04, 0.01);
    vec2 nWrist    = vec2(-0.18, 0.24 + beat * 0.36);
    vec2 nTip      = vec2(-0.78, 0.16 + beat * 0.44 + tipLag * 0.40);
    float nearInner = sdTaperedCapsule(q, nShoulder, nWrist, 0.056, 0.038);
    float nearOuter = sdTaperedCapsule(q, nWrist, nTip, 0.036, 0.009);
    float nearWing = smin(nearInner, nearOuter, 0.030);

    // Distinct far wing sweeping open in 3/4 perspective
    vec2 fShoulder = vec2(0.08, 0.03);
    vec2 fWrist    = vec2(0.30, 0.30 + beat * 0.30);
    vec2 fTip      = vec2(0.10, 0.54 + beat * 0.36 + tipLag * 0.32);
    float farInner = sdTaperedCapsule(q, fShoulder, fWrist, 0.044, 0.030);
    float farOuter = sdTaperedCapsule(q, fWrist, fTip, 0.028, 0.008);
    float farWing = smin(farInner, farOuter, 0.026);

    d = smin(d, nearWing, 0.028);
    d = smin(d, farWing, 0.024);
    return d;
  }

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 uv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
    // Aspect-corrected sky coordinates: y in [-1, 1], x in [-aspect, aspect]
    vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / max(0.5 * uResolution.y, 1.0);
    float dayMix = clamp(uTheme, 0.0, 1.0);
    float nightMix = 1.0 - dayMix;

    // 1. Sky dome gradients (nocturnal twilight vs clear daytime blue sky)
    float skyY = clamp(uv.y - uScroll * 0.08, 0.0, 1.0);

    vec3 colZenith  = vec3(0.016, 0.032, 0.075);
    vec3 colMidSky  = vec3(0.038, 0.082, 0.168);
    vec3 colHorizon = vec3(0.085, 0.165, 0.290);
    vec3 colDuskRim = vec3(0.240, 0.175, 0.145);

    vec3 nightSky = mix(colHorizon, colMidSky, smoothstep(0.0, 0.52, skyY));
    nightSky = mix(nightSky, colZenith, smoothstep(0.42, 1.0, skyY));
    nightSky += colDuskRim * exp(-pow(skyY * 3.8, 2.0)) * (0.28 + 0.18 * uScroll);

    vec3 dayZenith  = vec3(0.135, 0.425, 0.800);
    vec3 dayMidSky  = vec3(0.315, 0.630, 0.910);
    vec3 dayHorizon = vec3(0.740, 0.890, 0.985);

    vec3 daySky = mix(dayHorizon, dayMidSky, smoothstep(0.0, 0.54, skyY));
    daySky = mix(daySky, dayZenith, smoothstep(0.38, 1.0, skyY));

    // Shared celestial coordinate space (locked with starfield so stars don't drift across the moon)
    vec2 celestialP = p - uParallax * 0.018 + vec2(0.0, uScroll * 0.12);
    float bodyX = mix(aspect * 0.46, aspect * 0.78, smoothstep(0.9, 1.5, aspect));
    vec2 bodyCenter = vec2(bodyX, 0.64);
    vec2 bodyRel = celestialP - bodyCenter;
    float bodyDist = length(bodyRel);
    float pxSize = 2.5 / max(uResolution.y, 1.0);

    // 2. Night sky: twinkling starfield + shooting star + full moon
    vec3 nightBase = nightSky;
    if (nightMix > 0.001) {
      float moonRadius = mix(0.115, 0.138, smoothstep(0.6, 1.5, aspect));
      float moonMask = 1.0 - smoothstep(moonRadius - pxSize, moonRadius + pxSize, bodyDist);

      float horizonFade = smoothstep(0.04, 0.36, uv.y);
      vec3 stars = vec3(0.0);
      stars += starLayer(celestialP, 7.5,  0.22, uTime, 11.3) * 1.0;
      stars += starLayer(celestialP, 14.0, 0.28, uTime, 47.9) * 0.72;
      stars += starLayer(celestialP, 24.0, 0.32, uTime, 83.1) * 0.44;
      stars *= horizonFade;

      // Subtle occasional shooting star high in the sky (every ~14s)
      float meteorCycle = mod(uTime, 14.0);
      if (meteorCycle < 1.15) {
        float mt = meteorCycle / 1.15;
        float seed = floor(uTime / 14.0);
        vec2 startPos = vec2(
          mix(-aspect * 0.65, aspect * 0.35, hash12(vec2(seed, 3.1))),
          mix(0.45, 0.85, hash12(vec2(seed, 7.7)))
        );
        vec2 dir = normalize(vec2(0.82, -0.34));
        vec2 head = startPos + dir * (mt * 0.95);
        vec2 rel = p - head;
        float along = dot(rel, -dir);
        float perp = length(rel + dir * clamp(along, 0.0, 0.26));
        float trail = smoothstep(0.0055, 0.0, perp) * smoothstep(0.26, 0.0, along) * step(0.0, along);
        float fadeEnv = sin(mt * 3.14159);
        stars += vec3(0.98, 0.92, 0.78) * trail * fadeEnv * 1.15;
      }

      // Occlude stars behind the full moon disc
      stars *= (1.0 - moonMask);

      // Soft atmospheric moonlight corona & outer glow
      float moonInnerGlow = exp(-max(bodyDist - moonRadius, 0.0) * 13.0) * 0.40;
      float moonOuterGlow = exp(-bodyDist * 2.5) * 0.24;
      vec3 moonHalo = vec3(0.98, 0.95, 0.86) * moonInnerGlow
                    + vec3(0.62, 0.76, 0.96) * moonOuterGlow;

      nightBase += stars + moonHalo;

      // Full moon disc with limb darkening and procedural lunar maria
      if (moonMask > 0.001) {
        vec2 mNorm = bodyRel / moonRadius;
        float z = sqrt(max(0.0, 1.0 - dot(mNorm, mNorm)));
        float limb = mix(0.74, 1.0, pow(z, 0.45));
        vec2 lunarUV = mNorm / (0.65 + 0.35 * z);
        float maria = fbm4(lunarUV * 2.05 + vec2(2.4, 1.3));
        float regolith = fbm4(lunarUV * 5.6 + vec2(7.1, 4.9));
        float seaMask = smoothstep(0.47, 0.73, maria);

        vec3 highland = vec3(0.97, 0.95, 0.89);
        vec3 mariaCol = vec3(0.67, 0.71, 0.78);
        vec3 moonCol = mix(highland, mariaCol, seaMask * 0.65)
                     * (0.92 + 0.13 * regolith) * limb;
        nightBase = mix(nightBase, moonCol, moonMask);
      }
    }

    // 3. Daytime sky: radiant circular sun with smooth golden corona & airy Mie glow
    vec3 dayBase = daySky;
    if (dayMix > 0.001) {
      float sunRadius = mix(0.088, 0.105, smoothstep(0.6, 1.5, aspect));
      float sunDisc = 1.0 - smoothstep(sunRadius * 0.90, sunRadius * 1.12, bodyDist);
      float sunInnerGlow = exp(-max(bodyDist - sunRadius * 0.85, 0.0) * 14.0);
      float sunMidGlow = exp(-bodyDist * 3.1);
      float sunWideGlow = exp(-bodyDist * 1.15);

      vec3 scatterGlow = vec3(0.84, 0.93, 1.0) * sunWideGlow * 0.24
                       + vec3(1.0, 0.95, 0.78) * sunMidGlow * 0.38
                       + vec3(1.0, 0.93, 0.70) * sunInnerGlow * 0.56;
      // Screen-blend solar atmosphere so the corona stays silky and circular without hard clipping
      dayBase = 1.0 - (1.0 - dayBase) * (1.0 - clamp(scatterGlow, 0.0, 0.95));
      dayBase = mix(dayBase, vec3(1.0, 0.992, 0.935), sunDisc);
    }

    vec3 color = mix(nightBase, dayBase, dayMix);

    // 4. High wispy cirrus clouds (distant layer)
    vec2 cirrusUV = p * 1.15 - uParallax * 0.045 + vec2(0.0, uScroll * 0.16);
    float cirrusMask = smoothstep(-0.35, 0.85, p.y) * (1.0 - smoothstep(0.88, 1.15, p.y));
    float cirrus = sampleCirrus(cirrusUV, uTime) * cirrusMask;
    vec3 nightCirrusCol = vec3(0.18, 0.29, 0.48);
    vec3 dayCirrusCol   = vec3(0.97, 0.985, 1.0);
    color = mix(
      color,
      mix(nightCirrusCol, dayCirrusCol, dayMix),
      cirrus * mix(0.38, 0.56, dayMix)
    );

    // 5. Lower sculpted cumulus cloud deck with celestial rim lighting
    vec2 cloudP = p - uParallax * 0.095 + vec2(0.0, uScroll * 0.28);
    float deckEnvelope = smoothstep(0.95, -0.25, p.y) * 0.85 + 0.22;
    float d0 = sampleCloudBank(cloudP * 1.25 + vec2(0.0, 0.35), uTime) * deckEnvelope;

    // Directional rim lighting oriented toward the moon / sun
    vec2 skyLightDir = normalize(bodyCenter - p + vec2(0.001, 0.18));
    float dLight = sampleCloudBank((cloudP + skyLightDir * 0.065) * 1.25 + vec2(0.0, 0.35), uTime) * deckEnvelope;
    float rimLight = clamp((d0 - dLight) * 2.35 + 0.22, 0.0, 1.0);
    float cloudEdgeGlow = smoothstep(0.05, 0.42, d0) * (1.0 - smoothstep(0.42, 0.92, d0));
    float nearLight = exp(-bodyDist * 2.2);

    vec3 nightCloudDark = vec3(0.030, 0.058, 0.120);
    vec3 nightCloudMid  = vec3(0.105, 0.185, 0.330);
    vec3 nightCloudRim  = vec3(0.56, 0.69, 0.88);
    vec3 nightCloudCol  = mix(nightCloudDark, nightCloudMid, rimLight * 0.82);
    nightCloudCol += nightCloudRim * (rimLight * 0.28 + cloudEdgeGlow * (0.26 + nearLight * 0.42));

    vec3 dayCloudShadow = vec3(0.73, 0.83, 0.94);
    vec3 dayCloudBody   = vec3(0.955, 0.98, 1.0);
    vec3 dayCloudBright = vec3(1.0, 0.995, 0.97);
    vec3 dayCloudCol    = mix(dayCloudShadow, dayCloudBody, smoothstep(0.06, 0.76, rimLight));
    dayCloudCol = mix(
      dayCloudCol,
      dayCloudBright,
      clamp(rimLight * 0.55 + cloudEdgeGlow * (0.34 + nearLight * 0.46), 0.0, 1.0)
    );

    vec3 cloudCol = mix(nightCloudCol, dayCloudCol, dayMix);
    float cloudAlpha = clamp(d0 * mix(0.86, 0.92, dayMix), 0.0, mix(0.88, 0.94, dayMix));
    color = mix(color, cloudCol, cloudAlpha);

    // 5b. Daytime soaring bird gliding gracefully across the sky (counterpart to night shooting star)
    if (dayMix > 0.001) {
      float birdPeriod = 16.0;
      float birdDuration = 8.5;
      float birdClock = uTime + 10.5;
      float birdCycle = mod(birdClock, birdPeriod);
      if (birdCycle < birdDuration) {
        float bt = birdCycle / birdDuration;
        float birdSeed = floor(birdClock / birdPeriod);
        float flyDir = hash12(vec2(birdSeed, 11.7)) > 0.5 ? 1.0 : -1.0;

        float startX = -flyDir * (aspect + 0.22);
        float endX   =  flyDir * (aspect + 0.22);
        float startY = mix(0.42, 0.78, hash12(vec2(birdSeed, 4.3)));
        float endY   = clamp(startY + mix(-0.14, 0.16, hash12(vec2(birdSeed, 9.1))), 0.34, 0.86);

        float flapPhase = uTime * 4.8 + birdSeed * 6.28318;
        float flapAmp = mix(0.35, 1.0, 0.5 + 0.5 * sin(bt * 6.28318 * 1.35 + birdSeed * 3.1));
        float beat = sin(flapPhase - 0.22 * sin(flapPhase)) * flapAmp;
        float tipLag = sin(flapPhase - 0.72 - 0.22 * sin(flapPhase - 0.72)) * flapAmp;

        float arcLift = sin(bt * 3.14159) * 0.075;
        float wingBob = -0.010 * beat;
        vec2 birdPos = vec2(
          mix(startX, endX, bt),
          mix(startY, endY, bt) + arcLift + wingBob
        );

        vec2 birdP = p - uParallax * 0.07 + vec2(0.0, uScroll * 0.22);
        vec2 birdRel = birdP - birdPos;
        float birdScale = mix(0.095, 0.118, smoothstep(0.6, 1.5, aspect));

        if (abs(birdRel.x) < birdScale * 1.35 && abs(birdRel.y) < birdScale * 1.55) {
          // Orient along gentle climb/descent slope and flight direction
          float slope = (endY - startY + cos(bt * 3.14159) * 0.235) / max(abs(endX - startX), 0.5);
          float tilt = clamp(slope * 0.65, -0.26, 0.26);
          vec2 local = vec2(birdRel.x * flyDir, birdRel.y) / birdScale;
          float c = cos(-tilt);
          float s = sin(-tilt);
          local = mat2(c, -s, s, c) * local;

          float dBird = sdFlyingBird(local, beat, tipLag);
          float aa = (2.0 / max(uResolution.y, 1.0)) / birdScale;
          float birdMask = 1.0 - smoothstep(-aa, aa, dBird);

          // Crisp atmospheric slate-navy silhouette with subtle sunlit upper rim
          float sunHighlight = smoothstep(-0.08, 0.35, local.y) * 0.35;
          vec3 birdCol = mix(vec3(0.08, 0.15, 0.26), vec3(0.24, 0.36, 0.52), sunHighlight);
          float edgeFade = smoothstep(0.0, 0.06, bt) * smoothstep(1.0, 0.94, bt);
          color = mix(color, birdCol, birdMask * 0.92 * edgeFade * dayMix);
        }
      }
    }

    // 6. Subtle foreground low-altitude mist bank near the bottom edge
    vec2 lowCloudP = p * 1.55 - uParallax * 0.14 + vec2(-uTime * 0.034, uScroll * 0.38 + 1.8);
    float lowMask = smoothstep(-0.15, -1.02, p.y);
    float lowDensity = smoothstep(0.42, 0.78, fbm4(lowCloudP * vec2(0.75, 1.4))) * lowMask;
    vec3 nightLowCol = mix(vec3(0.028, 0.056, 0.115), vec3(0.15, 0.24, 0.40), 0.48);
    vec3 dayLowCol   = mix(vec3(0.85, 0.92, 0.98), vec3(0.985, 0.992, 1.0), 0.65);
    color = mix(
      color,
      mix(nightLowCol, dayLowCol, dayMix),
      lowDensity * mix(0.65, 0.72, dayMix)
    );

    // Gentle dithering to prevent 8-bit sky gradient banding
    float dither = (hash12(gl_FragCoord.xy + fract(uTime) * 29.3) - 0.5) / 255.0;
    color = clamp(color + dither, 0.0, 1.0);

    fragColor = vec4(color, 1.0);
  }
`;

export function initTwilightBackground({
  canvas,
  prefersReducedMotion,
  initialTheme = "dark",
}) {
  const noopController = { setTheme() {} };
  if (!canvas) return noopController;

  let rafId = null;
  let fallbackActive = false;
  const listenerController = new AbortController();
  const { signal } = listenerController;

  function enableFallback() {
    if (fallbackActive) return;
    fallbackActive = true;
    listenerController.abort();
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    canvas.classList.add("hidden");
    document.body.classList.add("webgl-fallback");
  }

  const gl = canvas.getContext("webgl2", {
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
    alpha: false,
    depth: false,
    stencil: false,
    antialias: false,
  });

  if (!gl) {
    enableFallback();
    return noopController;
  }

  canvas.addEventListener(
    "webglcontextlost",
    (event) => {
      event.preventDefault();
      enableFallback();
    },
    { signal },
  );

  function createShader(type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  const vertexShader = createShader(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fragmentShader = createShader(
    gl.FRAGMENT_SHADER,
    FRAGMENT_SHADER_SOURCE,
  );

  if (!vertexShader || !fragmentShader) {
    enableFallback();
    return noopController;
  }

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Could not initialize sky shader program.");
    enableFallback();
    return noopController;
  }

  gl.useProgram(program);

  const positionBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([
      -1.0, -1.0, 1.0, -1.0, -1.0, 1.0, -1.0, 1.0, 1.0, -1.0, 1.0, 1.0,
    ]),
    gl.STATIC_DRAW,
  );

  const positionLocation = gl.getAttribLocation(program, "aPosition");
  if (positionLocation !== -1) {
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
  }

  const resolutionLocation = gl.getUniformLocation(program, "uResolution");
  const timeLocation = gl.getUniformLocation(program, "uTime");
  const scrollLocation = gl.getUniformLocation(program, "uScroll");
  const parallaxLocation = gl.getUniformLocation(program, "uParallax");
  const themeLocation = gl.getUniformLocation(program, "uTheme");

  const initialThemeValue = initialTheme === "light" ? 1.0 : 0.0;
  const state = {
    elapsed: 6.4, // Curated starting cloud/star phase (away from meteor burst)
    scrollTarget: 0,
    scrollCurrent: 0,
    pxTarget: 0,
    pyTarget: 0,
    px: 0,
    py: 0,
    themeTarget: initialThemeValue,
    themeCurrent: initialThemeValue,
  };

  function computeScrollProgress() {
    const maxScroll = Math.max(
      document.documentElement.scrollHeight - window.innerHeight,
      1,
    );
    return Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
  }

  state.scrollTarget = computeScrollProgress();
  state.scrollCurrent = state.scrollTarget;

  function handleScroll() {
    state.scrollTarget = computeScrollProgress();
    if (prefersReducedMotion.matches) {
      state.scrollCurrent = state.scrollTarget;
      drawFrame();
    }
  }

  function handlePointerMove(e) {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    state.pxTarget = (e.clientX / w - 0.5) * 2.0;
    state.pyTarget = (0.5 - e.clientY / h) * 2.0;
  }

  function handlePointerLeave() {
    state.pxTarget = 0;
    state.pyTarget = 0;
  }

  window.addEventListener("scroll", handleScroll, { passive: true, signal });
  window.addEventListener("pointermove", handlePointerMove, {
    passive: true,
    signal,
  });
  document.addEventListener("pointerleave", handlePointerLeave, {
    passive: true,
    signal,
  });

  function drawFrame() {
    if (fallbackActive) return;
    gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
    gl.uniform1f(timeLocation, state.elapsed);
    gl.uniform1f(scrollLocation, state.scrollCurrent);
    gl.uniform2f(parallaxLocation, state.px, state.py);
    gl.uniform1f(themeLocation, state.themeCurrent);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function resizeCanvas() {
    if (fallbackActive) return;
    const dprCap = window.innerWidth < 768 ? 1.0 : 1.5;
    const dpr = Math.min(window.devicePixelRatio || 1.0, dprCap);
    const targetWidth = Math.max(1, Math.floor(window.innerWidth * dpr));
    const targetHeight = Math.max(1, Math.floor(window.innerHeight * dpr));

    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
      state.scrollTarget = computeScrollProgress();

      if (prefersReducedMotion.matches) {
        state.scrollCurrent = state.scrollTarget;
        drawFrame();
      }
    }
  }

  window.addEventListener("resize", resizeCanvas, { passive: true, signal });
  resizeCanvas();

  let lastTimestamp = 0;

  function render(time) {
    if (fallbackActive || document.hidden || prefersReducedMotion.matches) {
      rafId = null;
      return;
    }

    if (lastTimestamp === 0) lastTimestamp = time;
    const dt = Math.min((time - lastTimestamp) * 0.001, 0.1);
    lastTimestamp = time;

    state.elapsed += dt;

    const smoothScroll = 1.0 - Math.exp(-dt * 5.0);
    const smoothParallax = 1.0 - Math.exp(-dt * 3.5);
    const smoothTheme = 1.0 - Math.exp(-dt * 4.5);

    state.scrollCurrent +=
      (state.scrollTarget - state.scrollCurrent) * smoothScroll;
    state.px += (state.pxTarget - state.px) * smoothParallax;
    state.py += (state.pyTarget - state.py) * smoothParallax;
    state.themeCurrent +=
      (state.themeTarget - state.themeCurrent) * smoothTheme;
    if (Math.abs(state.themeTarget - state.themeCurrent) < 0.001) {
      state.themeCurrent = state.themeTarget;
    }

    drawFrame();
    rafId = requestAnimationFrame(render);
  }

  function startLoop() {
    if (
      fallbackActive ||
      rafId !== null ||
      document.hidden ||
      prefersReducedMotion.matches
    ) {
      return;
    }
    lastTimestamp = 0;
    rafId = requestAnimationFrame(render);
  }

  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        lastTimestamp = 0;
      } else {
        startLoop();
      }
    },
    { signal },
  );

  prefersReducedMotion.addEventListener(
    "change",
    () => {
      if (prefersReducedMotion.matches) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        state.px = 0;
        state.py = 0;
        state.themeCurrent = state.themeTarget;
        drawFrame();
      } else {
        startLoop();
      }
    },
    { signal },
  );

  canvas.style.opacity = "1";
  if (prefersReducedMotion.matches) {
    drawFrame();
  } else {
    startLoop();
  }

  return {
    setTheme(nextTheme) {
      if (fallbackActive) return;
      state.themeTarget = nextTheme === "light" ? 1.0 : 0.0;
      if (prefersReducedMotion.matches || document.hidden) {
        state.themeCurrent = state.themeTarget;
        drawFrame();
      }
    },
  };
}
