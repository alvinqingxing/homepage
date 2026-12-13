const BALL_COUNT = 6;

// Classic American billiards ball set (6 balls for lightweight GPU performance):
// 0: Cue ball (ivory + red pro-cup spots)
// 1: 3-ball (solid crimson red)
// 2: 5-ball (solid tangerine orange)
// 3: 8-ball (solid obsidian black)
// 4: 9-ball (yellow stripe)
// 5: 10-ball (royal blue stripe)
const BALL_COLORS = new Float32Array([
  0.95, 0.93, 0.87, // 0: Cue ball
  0.80, 0.14, 0.14, // 1: 3-ball (solid red)
  0.92, 0.40, 0.10, // 2: 5-ball (solid orange)
  0.09, 0.10, 0.11, // 3: 8-ball (solid black)
  0.94, 0.73, 0.11, // 4: 9-ball (yellow stripe)
  0.13, 0.35, 0.78, // 5: 10-ball (blue stripe)
]);

const VERTEX_SHADER_SOURCE = `#version 300 es
  in vec2 aPosition;
  void main() {
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
  precision highp float;

  const int NUM_BALLS = 6;

  uniform vec2 uResolution;
  uniform vec2 uHalfSize;
  uniform float uRadius;
  uniform vec2 uBallPos[NUM_BALLS];
  uniform vec4 uBallQuat[NUM_BALLS];
  uniform vec3 uBallColor[NUM_BALLS];

  out vec4 fragColor;

  // Sin-free 2D hash (consistent across older and mobile GPUs)
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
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

  // Rotate world-space normal into ball-local space using inverse quaternion
  vec3 quatRotateInv(vec4 q, vec3 v) {
    vec3 u = -q.xyz;
    vec3 t = 2.0 * cross(u, v);
    return v + q.w * t + cross(u, t);
  }

  // Lightweight 2D SDF primitives for crisp vector ball numbers (evaluated only inside white spots)
  float sdSeg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
  }

  // Exact circular arc symmetric around +Y with aperture sc = vec2(sin(a), cos(a))
  float sdArc(vec2 p, vec2 sc, float r) {
    p.x = abs(p.x);
    return (sc.y * p.x > sc.x * p.y)
      ? length(p - sc * r)
      : abs(length(p) - r);
  }

  // Distance to numeral strokes in normalized spot space q (approx [-1, 1])
  float evalBallNumber(int ballIdx, vec2 q) {
    if (ballIdx == 1) {
      // "3": two clean right-facing arcs
      vec2 scTop = vec2(0.863, -0.505); // ~120 deg half-angle
      vec2 scBot = vec2(0.837, -0.547); // ~123 deg half-angle
      vec2 pTop = q - vec2(-0.04, 0.31);
      vec2 pBot = q - vec2(-0.04, -0.31);
      float dTop = sdArc(vec2(pTop.y, pTop.x), scTop, 0.30);
      float dBot = sdArc(vec2(pBot.y, pBot.x), scBot, 0.32);
      return min(dTop, dBot);
    }
    if (ballIdx == 2) {
      // "5": top bar + left stem + lower rounded belly
      float dTop = sdSeg(q, vec2(-0.27, 0.62), vec2(0.28, 0.62));
      float dStem = sdSeg(q, vec2(-0.27, 0.62), vec2(-0.29, 0.05));
      vec2 pBelly = q - vec2(-0.05, -0.24);
      vec2 scBelly = vec2(0.778, -0.628);
      float dBelly = sdArc(vec2(pBelly.y, pBelly.x), scBelly, 0.37);
      return min(min(dTop, dStem), dBelly);
    }
    if (ballIdx == 3) {
      // "8": iconic stacked circles
      float dTop = abs(length(q - vec2(0.0, 0.31)) - 0.28);
      float dBot = abs(length(q - vec2(0.0, -0.30)) - 0.33);
      return min(dTop, dBot);
    }
    if (ballIdx == 4) {
      // "9": upper circle + curved lower tail + classic pool underline bar
      float dTop = abs(length(q - vec2(0.0, 0.28)) - 0.29);
      float dStem = sdSeg(q, vec2(0.29, 0.26), vec2(0.24, -0.18));
      float dHook = sdSeg(q, vec2(0.24, -0.18), vec2(0.05, -0.49));
      float dFoot = sdSeg(q, vec2(0.05, -0.49), vec2(-0.22, -0.50));
      float dBar = sdSeg(q, vec2(-0.24, -0.76), vec2(0.24, -0.76));
      return min(min(dTop, dBar), min(dStem, min(dHook, dFoot)));
    }
    // ballIdx == 5: "10" (compact "1" + stadium-oval "0")
    float dOne = sdSeg(q, vec2(-0.40, 0.50), vec2(-0.40, -0.50));
    float dSerif = sdSeg(q, vec2(-0.40, 0.50), vec2(-0.54, 0.36));
    float dBase = sdSeg(q, vec2(-0.52, -0.50), vec2(-0.28, -0.50));
    float dZero = abs(sdSeg(q, vec2(0.24, 0.22), vec2(0.24, -0.22)) - 0.28);
    return min(min(dOne, min(dSerif, dBase)), dZero);
  }

  vec3 sampleFelt(vec2 p, float px) {
    // Overhead pool-table lamp radial illumination
    vec2 lampDelta = (p - vec2(0.0, 0.12)) * vec2(0.62, 0.82);
    float lampFalloff = exp(-dot(lampDelta, lampDelta) * 0.55);

    vec3 darkBaize = vec3(0.036, 0.175, 0.102);
    vec3 litBaize  = vec3(0.088, 0.365, 0.212);
    vec3 felt = mix(darkBaize, litBaize, lampFalloff);

    // Subtle low-frequency brushed wool nap
    float nap = valueNoise(p * vec2(7.5, 11.0)) - 0.5;
    felt *= 1.0 + nap * 0.065;

    // Fine woven fabric grain (warp & weft + micro fiber speckle)
    vec2 weaveCoord = gl_FragCoord.xy * 0.65;
    float weave = (sin(weaveCoord.x * 3.14159) * sin(weaveCoord.y * 3.14159)) * 0.5;
    float fiber = hash12(floor(gl_FragCoord.xy)) - 0.5;
    felt *= 1.0 + weave * 0.022 + fiber * 0.038;

    // Subtle cushion rail shadow framing the screen perimeter
    float edgeDist = min(uHalfSize.x - abs(p.x), uHalfSize.y - abs(p.y));
    float railShadow = smoothstep(0.0, max(0.085, px * 24.0), edgeDist);
    felt *= mix(0.62, 1.0, railShadow);

    return felt;
  }

  void main() {
    float px = 2.0 / uResolution.y;
    vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * uResolution.y);

    vec3 color = sampleFelt(p, px);

    vec2 lampXY = vec2(0.0, 0.15);
    float lampZ = 2.65;
    vec3 lampPos = vec3(lampXY, lampZ);

    // Pass 1: Soft directional cast shadows & tight contact ambient occlusion
    float shadow = 1.0;
    float maxShadowDist = uRadius * 1.65;
    for (int i = 0; i < NUM_BALLS; i++) {
      vec2 bp = uBallPos[i];
      vec2 rel = p - bp;
      if (abs(rel.x) > maxShadowDist || abs(rel.y) > maxShadowDist) continue;

      float dContact = length(rel);
      float contactAO = smoothstep(uRadius * 0.72, uRadius * 1.12, dContact);
      shadow *= mix(0.45, 1.0, contactAO);

      vec2 shadowOffset = (bp - lampXY) * (uRadius / lampZ) * 1.35;
      float dCast = length(rel - shadowOffset);
      float castMask = smoothstep(uRadius * 0.58, uRadius * 1.24, dCast);
      shadow *= mix(0.64, 1.0, castMask);
    }
    color *= shadow;

    // Pass 2: Analytic billiards balls (cue, solids, stripes, white spots & numerals)
    float outerR = uRadius + px * 1.2;
    float outerR2 = outerR * outerR;
    vec3 viewDir = vec3(0.0, 0.0, 1.0);
    vec3 feltBounceColor = vec3(0.07, 0.34, 0.19);
    vec3 ivory = vec3(0.95, 0.93, 0.87);
    vec3 inkColor = vec3(0.07, 0.08, 0.09);

    for (int i = 0; i < NUM_BALLS; i++) {
      vec2 d = p - uBallPos[i];
      float r2 = dot(d, d);
      if (r2 >= outerR2) continue;

      float dist = sqrt(r2);
      float alpha = 1.0 - smoothstep(uRadius - px * 1.15, uRadius + px * 0.35, dist);

      vec2 nxy = d / max(uRadius, 1e-4);
      float nz = sqrt(max(0.0, 1.0 - dot(nxy, nxy)));
      vec3 N = normalize(vec3(nxy, nz));

      // Rotate normal into ball-local space for authentic 3D rolling
      vec3 localN = quatRotateInv(uBallQuat[i], N);
      float surfAA = clamp(px / max(uRadius * max(nz, 0.32), 1e-4), 0.014, 0.085);

      vec3 baseColor = uBallColor[i];

      if (i == 0) {
        // Cue ball: ivory resin with 6 classic tournament red pro-cup spots
        float maxAxis = max(abs(localN.x), max(abs(localN.y), abs(localN.z)));
        float redDot = smoothstep(0.986 - surfAA * 0.12, 0.991, maxAxis);
        baseColor = mix(ivory, vec3(0.76, 0.12, 0.12), redDot);
      } else {
        // Striped balls (9-ball & 10-ball): colored equatorial band with ivory polar caps
        if (i >= 4) {
          float stripeBand = 1.0 - smoothstep(0.55 - surfAA, 0.55 + surfAA, abs(localN.y));
          baseColor = mix(ivory, uBallColor[i], stripeBand);
        }

        // White number circle on opposite poles (localN.z = +/-1)
        vec2 spotUV = vec2(localN.x * (localN.z >= 0.0 ? 1.0 : -1.0), localN.y);
        float spotR = length(spotUV);
        float spotMask = 1.0 - smoothstep(0.45 - surfAA, 0.45 + surfAA, spotR);
        baseColor = mix(baseColor, ivory, spotMask);

        // Crisp vector numeral evaluated only inside the white spot
        if (spotR < 0.43) {
          vec2 q = spotUV / 0.29;
          float dNum = evalBallNumber(i, q);
          float stroke = (i == 5) ? 0.095 : 0.115;
          float numAA = surfAA * 3.4;
          float numMask = 1.0 - smoothstep(stroke - numAA, stroke + numAA, dNum);
          baseColor = mix(baseColor, inkColor, numMask * spotMask);
        }
      }

      vec3 surfacePos = vec3(p, nz * uRadius);
      vec3 L = normalize(lampPos - surfacePos);
      vec3 H = normalize(L + viewDir);

      float ndotl = max(dot(N, L), 0.0);
      float ndoth = max(dot(N, H), 0.0);

      // Warm overhead diffuse + soft ambient fill
      float diffuse = 0.22 + 0.82 * ndotl;
      vec3 ballCol = baseColor * diffuse;

      // Green baize bounce light around the lower/grazing hemisphere
      float bounce = pow(1.0 - nz, 1.8) * 0.28;
      ballCol += feltBounceColor * bounce * (0.4 + 0.6 * baseColor);

      // Glossy phenolic resin highlights (tight lamp reflection + broader clearcoat)
      float specTight = pow(ndoth, 92.0) * 0.82;
      float specBroad = pow(ndoth, 18.0) * 0.14;
      float fresnel = pow(1.0 - nz, 3.2) * 0.16;
      ballCol += vec3(1.0, 0.98, 0.93) * (specTight + specBroad);
      ballCol += vec3(0.78, 0.92, 0.84) * fresnel;

      color = mix(color, ballCol, alpha);
    }

    color = clamp(color, 0.0, 1.0);
    fragColor = vec4(color, 1.0);
  }
`;

// Initial well-distributed layout (normalized in [-1, 1] x [-1, 1] relative to table half-size)
const INITIAL_LAYOUT = [
  { rx: -0.58, ry: 0.42, vx: 0.34, vy: -0.21 },
  { rx: 0.52, ry: 0.48, vx: -0.29, vy: -0.26 },
  { rx: 0.14, ry: -0.06, vx: 0.24, vy: 0.31 },
  { rx: 0.66, ry: -0.34, vx: -0.33, vy: 0.22 },
  { rx: -0.18, ry: -0.58, vx: 0.28, vy: 0.25 },
  { rx: -0.68, ry: -0.28, vx: 0.31, vy: 0.19 },
];

// Initial tilted orientations so spots and stripes are clearly visible even on frame 0
const INITIAL_QUATS = [
  [0.24, -0.18, 0.12, 0.95], // Cue ball
  [0.18, 0.22, -0.14, 0.95], // 3-ball
  [-0.20, 0.16, 0.24, 0.93], // 5-ball
  [0.12, -0.18, 0.08, 0.97], // 8-ball
  [0.26, -0.14, 0.22, 0.93], // 9-ball stripe
  [-0.22, -0.24, -0.18, 0.93], // 10-ball stripe
];

function multiplyQuat(out, ax, ay, az, aw, bx, by, bz, bw) {
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
}

function normalizeQuat(q, offset) {
  const x = q[offset];
  const y = q[offset + 1];
  const z = q[offset + 2];
  const w = q[offset + 3];
  const invLen = 1.0 / (Math.hypot(x, y, z, w) || 1.0);
  q[offset] = x * invLen;
  q[offset + 1] = y * invLen;
  q[offset + 2] = z * invLen;
  q[offset + 3] = w * invLen;
}

export function initBilliardsBackground({ canvas, prefersReducedMotion }) {
  if (!canvas) return;

  let rafId = null;

  function enableFallback() {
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
    console.warn(
      "WebGL2 not supported or context creation failed. Triggering fallback.",
    );
    enableFallback();
    return;
  }

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    enableFallback();
  });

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
    return;
  }

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Could not initialize billiards shader program.");
    enableFallback();
    return;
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
  const halfSizeLocation = gl.getUniformLocation(program, "uHalfSize");
  const radiusLocation = gl.getUniformLocation(program, "uRadius");
  const ballPosLocation = gl.getUniformLocation(program, "uBallPos[0]");
  const ballQuatLocation = gl.getUniformLocation(program, "uBallQuat[0]");
  const ballColorLocation = gl.getUniformLocation(program, "uBallColor[0]");

  gl.uniform3fv(ballColorLocation, BALL_COLORS);

  // Table & physics state
  let currentDpr = Math.min(window.devicePixelRatio || 1.0, 1.25);
  let halfW = Math.max(window.innerWidth / Math.max(window.innerHeight, 1), 0.5);
  const halfH = 1.0;
  let radius = Math.max(0.085, Math.min(0.13, halfW * 0.2));

  const ballPos = new Float32Array(BALL_COUNT * 2);
  const ballVel = new Float32Array(BALL_COUNT * 2);
  const ballQuat = new Float32Array(BALL_COUNT * 4);
  const tmpQuat = new Float32Array(4);

  // Initialize balls within current table bounds
  for (let i = 0; i < BALL_COUNT; i++) {
    const spec = INITIAL_LAYOUT[i];
    const q = INITIAL_QUATS[i];
    ballPos[i * 2] = spec.rx * Math.max(halfW - radius * 1.4, 0.1);
    ballPos[i * 2 + 1] = spec.ry * (halfH - radius * 1.4);
    ballVel[i * 2] = spec.vx;
    ballVel[i * 2 + 1] = spec.vy;

    ballQuat[i * 4] = q[0];
    ballQuat[i * 4 + 1] = q[1];
    ballQuat[i * 4 + 2] = q[2];
    ballQuat[i * 4 + 3] = q[3];
    normalizeQuat(ballQuat, i * 4);
  }

  // Pointer state in table coordinates for subtle ball nudging
  const pointer = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    active: false,
    lastTime: 0,
  };

  function handlePointerMove(e) {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const tx = (e.clientX - w * 0.5) / (h * 0.5);
    const ty = (h * 0.5 - e.clientY) / (h * 0.5);
    const now = performance.now();

    if (pointer.active) {
      const dt = Math.max((now - pointer.lastTime) * 0.001, 0.008);
      const rawVx = (tx - pointer.x) / dt;
      const rawVy = (ty - pointer.y) / dt;
      pointer.vx = Math.max(-2.5, Math.min(2.5, rawVx));
      pointer.vy = Math.max(-2.5, Math.min(2.5, rawVy));
    }

    pointer.x = tx;
    pointer.y = ty;
    pointer.active = true;
    pointer.lastTime = now;
  }

  window.addEventListener("pointermove", handlePointerMove, { passive: true });

  function clampAndSeparateBalls() {
    const maxX = Math.max(halfW - radius, 0.01);
    const maxY = Math.max(halfH - radius, 0.01);
    const minDist = radius * 2.0;
    const minDistSq = minDist * minDist;

    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < BALL_COUNT; i++) {
        const ix = i * 2;
        if (ballPos[ix] < -maxX) ballPos[ix] = -maxX;
        if (ballPos[ix] > maxX) ballPos[ix] = maxX;
        if (ballPos[ix + 1] < -maxY) ballPos[ix + 1] = -maxY;
        if (ballPos[ix + 1] > maxY) ballPos[ix + 1] = maxY;
      }

      for (let i = 0; i < BALL_COUNT; i++) {
        const ix = i * 2;
        for (let j = i + 1; j < BALL_COUNT; j++) {
          const jx = j * 2;
          const dx = ballPos[jx] - ballPos[ix];
          const dy = ballPos[jx + 1] - ballPos[ix + 1];
          const d2 = dx * dx + dy * dy;
          if (d2 < minDistSq) {
            const dist = Math.sqrt(d2);
            const nx = dist > 1e-5 ? dx / dist : 1.0;
            const ny = dist > 1e-5 ? dy / dist : 0.0;
            const push = (minDist - dist) * 0.5 + 1e-4;
            ballPos[ix] -= nx * push;
            ballPos[ix + 1] -= ny * push;
            ballPos[jx] += nx * push;
            ballPos[jx + 1] += ny * push;
          }
        }
      }
    }
  }

  function stepPhysics(dt) {
    const substeps = 3;
    const subDt = dt / substeps;
    const maxX = Math.max(halfW - radius, 0.01);
    const maxY = Math.max(halfH - radius, 0.01);
    const minDist = radius * 2.0;
    const minDistSq = minDist * minDist;
    const restitution = 0.99;
    const minSpeed = 0.18;
    const targetMaxSpeed = 0.48;
    const hardMaxSpeed = 1.05;
    const nudgeRadius = radius * 2.1;
    const nudgeRadiusSq = nudgeRadius * nudgeRadius;

    // Decay pointer velocity when mouse stops moving
    pointer.vx *= Math.exp(-dt * 8.0);
    pointer.vy *= Math.exp(-dt * 8.0);
    const pointerSpeed = Math.hypot(pointer.vx, pointer.vy);

    for (let step = 0; step < substeps; step++) {
      // 1. Subtle pointer nudge, integrate positions, update 3D roll quaternions, bounce off edges
      for (let i = 0; i < BALL_COUNT; i++) {
        const ix = i * 2;
        const iq = i * 4;

        if (pointer.active && pointerSpeed > 0.05) {
          const pdx = ballPos[ix] - pointer.x;
          const pdy = ballPos[ix + 1] - pointer.y;
          const pd2 = pdx * pdx + pdy * pdy;
          if (pd2 < nudgeRadiusSq && pd2 > 1e-5) {
            const pdist = Math.sqrt(pd2);
            const influence = (1.0 - pdist / nudgeRadius) * subDt * 1.4;
            ballVel[ix] += (pointer.vx * 0.45 + (pdx / pdist) * 0.4) * influence;
            ballVel[ix + 1] +=
              (pointer.vy * 0.45 + (pdy / pdist) * 0.4) * influence;
          }
        }

        const dx = ballVel[ix] * subDt;
        const dy = ballVel[ix + 1] * subDt;
        ballPos[ix] += dx;
        ballPos[ix + 1] += dy;

        // Roll without slipping: rotate around (-dy, dx, 0) by angle = dist / radius
        const moveDist = Math.hypot(dx, dy);
        if (moveDist > 1e-6) {
          const invDist = 1.0 / moveDist;
          const ax = -dy * invDist;
          const ay = dx * invDist;
          const halfAngle = 0.5 * (moveDist / radius);
          const s = Math.sin(halfAngle);
          const c = Math.cos(halfAngle);

          multiplyQuat(
            tmpQuat,
            ax * s,
            ay * s,
            0.0,
            c,
            ballQuat[iq],
            ballQuat[iq + 1],
            ballQuat[iq + 2],
            ballQuat[iq + 3],
          );
          ballQuat[iq] = tmpQuat[0];
          ballQuat[iq + 1] = tmpQuat[1];
          ballQuat[iq + 2] = tmpQuat[2];
          ballQuat[iq + 3] = tmpQuat[3];
        }

        // Cushion bounces against viewport edges
        if (ballPos[ix] < -maxX) {
          ballPos[ix] = -maxX;
          ballVel[ix] = Math.abs(ballVel[ix]);
        } else if (ballPos[ix] > maxX) {
          ballPos[ix] = maxX;
          ballVel[ix] = -Math.abs(ballVel[ix]);
        }

        if (ballPos[ix + 1] < -maxY) {
          ballPos[ix + 1] = -maxY;
          ballVel[ix + 1] = Math.abs(ballVel[ix + 1]);
        } else if (ballPos[ix + 1] > maxY) {
          ballPos[ix + 1] = maxY;
          ballVel[ix + 1] = -Math.abs(ballVel[ix + 1]);
        }
      }

      // 2. Elastic ball-to-ball collisions
      for (let i = 0; i < BALL_COUNT; i++) {
        const ix = i * 2;
        for (let j = i + 1; j < BALL_COUNT; j++) {
          const jx = j * 2;
          const dx = ballPos[jx] - ballPos[ix];
          const dy = ballPos[jx + 1] - ballPos[ix + 1];
          const d2 = dx * dx + dy * dy;

          if (d2 < minDistSq) {
            const dist = Math.sqrt(d2);
            const nx = dist > 1e-5 ? dx / dist : 1.0;
            const ny = dist > 1e-5 ? dy / dist : 0.0;

            const overlap = (minDist - dist) * 0.5;
            ballPos[ix] -= nx * overlap;
            ballPos[ix + 1] -= ny * overlap;
            ballPos[jx] += nx * overlap;
            ballPos[jx + 1] += ny * overlap;

            const rvx = ballVel[jx] - ballVel[ix];
            const rvy = ballVel[jx + 1] - ballVel[ix + 1];
            const velAlongNormal = rvx * nx + rvy * ny;

            if (velAlongNormal < 0.0) {
              const impulse = -(1.0 + restitution) * 0.5 * velAlongNormal;
              ballVel[ix] -= impulse * nx;
              ballVel[ix + 1] -= impulse * ny;
              ballVel[jx] += impulse * nx;
              ballVel[jx + 1] += impulse * ny;
            }
          }
        }
      }
    }

    // 3. Gentle speed regulation & quaternion renormalization
    for (let i = 0; i < BALL_COUNT; i++) {
      const ix = i * 2;
      const speed = Math.hypot(ballVel[ix], ballVel[ix + 1]);
      if (speed < 1e-4) {
        ballVel[ix] = 0.22;
        ballVel[ix + 1] = 0.14;
      } else if (speed < minSpeed) {
        const target = speed + (0.24 - speed) * Math.min(dt * 1.2, 1.0);
        const scale = target / speed;
        ballVel[ix] *= scale;
        ballVel[ix + 1] *= scale;
      } else if (speed > targetMaxSpeed) {
        const clamped = Math.min(speed, hardMaxSpeed);
        const target = clamped + (0.42 - clamped) * Math.min(dt * 1.5, 1.0);
        const scale = target / speed;
        ballVel[ix] *= scale;
        ballVel[ix + 1] *= scale;
      }

      normalizeQuat(ballQuat, i * 4);
    }
  }

  function drawFrame() {
    gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
    gl.uniform2f(halfSizeLocation, halfW, halfH);
    gl.uniform1f(radiusLocation, radius);
    gl.uniform2fv(ballPosLocation, ballPos);
    gl.uniform4fv(ballQuatLocation, ballQuat);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function resizeCanvas() {
    currentDpr = Math.min(window.devicePixelRatio || 1.0, 1.25);
    const targetWidth = Math.max(1, Math.floor(window.innerWidth * currentDpr));
    const targetHeight = Math.max(
      1,
      Math.floor(window.innerHeight * currentDpr),
    );

    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);

      halfW = canvas.width / canvas.height;
      radius = Math.max(0.085, Math.min(0.13, halfW * 0.2));
      clampAndSeparateBalls();

      if (prefersReducedMotion.matches) {
        drawFrame();
      }
    }
  }

  window.addEventListener("resize", resizeCanvas, { passive: true });
  resizeCanvas();
  clampAndSeparateBalls();

  let lastTimestamp = 0;

  function render(time) {
    if (document.hidden || prefersReducedMotion.matches) {
      rafId = null;
      return;
    }

    if (lastTimestamp === 0) lastTimestamp = time;
    const dt = Math.min((time - lastTimestamp) * 0.001, 0.1);
    lastTimestamp = time;

    stepPhysics(dt);
    drawFrame();
    rafId = requestAnimationFrame(render);
  }

  function startLoop() {
    if (rafId !== null || document.hidden || prefersReducedMotion.matches) {
      return;
    }
    lastTimestamp = 0;
    rafId = requestAnimationFrame(render);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTimestamp = 0;
    } else {
      startLoop();
    }
  });

  prefersReducedMotion.addEventListener("change", () => {
    if (prefersReducedMotion.matches) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      drawFrame();
    } else {
      startLoop();
    }
  });

  canvas.style.opacity = "1";
  if (prefersReducedMotion.matches) {
    drawFrame();
  } else {
    startLoop();
  }
}
