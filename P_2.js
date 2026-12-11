function P_2() {
  let cam = null;
  let cameraStream = null;
  let liveCamG;
  let maskG;
  let frozenCamG;
  let frozenMaskG;
  let overlayG;
  let crtShader;
  let sketchCanvas;

  let holistic = null;
  let holisticFrame = null;
  let holisticInput = null;
  let holisticContext = null;

  let holisticLoaded = false;
  let holisticBusy = false;
  let segmentationReady = false;
  let cameraReady = false;
  let disposed = false;

  let cameraError = "";
  let holisticError = "";
  let cameraStatus = "INITIALIZING CAMERA";

  let bgMode = 0;
  let mirror = true;
  let dissolveActive = false;
  let dissolveStartTime = 0;

  let faceBox = null;
  let destroyFaceBox = null;
  let happyDetected = false;
  let happyFrames = 0;
  let neutralFrames = 0;
  let happyPending = false;
  let happyPendingStartTime = 0;
  let happyTriggerArmed = true;
  let destroyOverlayActive = false;

  let lastHolisticAttempt = -Infinity;
  let cameraStartTime = 0;

  const DISSOLVE_DURATION = 5.2;
  const HAPPY_HOLD_FRAMES = 5;
  const HAPPY_TRIGGER_DELAY = 0.7;
  const NEUTRAL_REARM_FRAMES = 7;
  const OVERLAY_END_PROGRESS = 0.60;

  const CAM_W = 640;
  const CAM_H = 480;

  const MOBILE = navigator.maxTouchPoints > 0;
  const MAX_RENDER_SIZE = MOBILE ? 480 : 800;
  const HOLISTIC_INTERVAL = MOBILE ? 100 : 50;

  const HOLISTIC_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/holistic/";

  const vert = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

attribute vec3 aPosition;
attribute vec2 aTexCoord;

varying vec2 vTexCoord;

void main() {
  vTexCoord = aTexCoord;
  vec4 pos = vec4(aPosition, 1.0);
  pos.xy = pos.xy * 2.0 - 1.0;
  gl_Position = pos;
}
`;

  const frag = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform sampler2D tex0;
uniform sampler2D maskTex;

uniform vec2 resolution;
uniform vec2 cameraResolution;

uniform float time;
uniform float segReady;
uniform float bgMode;
uniform float mirror;
uniform float dissolveActive;
uniform float dissolveTime;

varying vec2 vTexCoord;

float rand(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float trianglePulse(float x, float center, float halfWidth) {
  float d = abs(x - center) / max(halfWidth, 0.0001);
  return max(1.0 - d, 0.0);
}

vec2 coverUV(vec2 uv, vec2 screenSize, vec2 textureSize) {
  float screenRatio = screenSize.x / screenSize.y;
  float textureRatio = textureSize.x / textureSize.y;

  if (screenRatio > textureRatio) {
    float scale = textureRatio / screenRatio;
    uv.y = (uv.y - 0.5) * scale + 0.5;
  } else {
    float scale = screenRatio / textureRatio;
    uv.x = (uv.x - 0.5) * scale + 0.5;
  }

  return uv;
}

vec2 screenToCameraUV(vec2 screenUV) {
  vec2 uv = coverUV(screenUV, resolution, cameraResolution);

  uv.y = 1.0 - uv.y;

  if (mirror > 0.5) uv.x = 1.0 - uv.x;

  return uv;
}

float getPersonMask(vec2 uv) {
  float px = 1.0 / cameraResolution.x;
  float py = 1.0 / cameraResolution.y;
  float m = 0.0;

  m += texture2D(maskTex, uv).r * 0.40;
  m += texture2D(maskTex, uv + vec2(px * 1.5, 0.0)).r * 0.15;
  m += texture2D(maskTex, uv - vec2(px * 1.5, 0.0)).r * 0.15;
  m += texture2D(maskTex, uv + vec2(0.0, py * 1.5)).r * 0.15;
  m += texture2D(maskTex, uv - vec2(0.0, py * 1.5)).r * 0.15;

  return smoothstep(0.20, 0.58, m);
}

float maskAtScreen(vec2 screenUV) {
  vec2 uv = screenToCameraUV(screenUV);

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;

  return getPersonMask(uv);
}

float erosionRing8(vec2 screenUV, float radiusPx) {
  float center = maskAtScreen(screenUV);

  if (center < 0.05) return 0.0;

  float diagonal = radiusPx * 0.70710678;

  vec2 dx = vec2(radiusPx / resolution.x, 0.0);
  vec2 dy = vec2(0.0, radiusPx / resolution.y);
  vec2 dd = vec2(diagonal / resolution.x, diagonal / resolution.y);

  float m = 1.0;

  m = min(m, maskAtScreen(screenUV + dx));
  m = min(m, maskAtScreen(screenUV - dx));
  m = min(m, maskAtScreen(screenUV + dy));
  m = min(m, maskAtScreen(screenUV - dy));

  m = min(m, maskAtScreen(screenUV + vec2(dd.x, dd.y)));
  m = min(m, maskAtScreen(screenUV + vec2(-dd.x, dd.y)));
  m = min(m, maskAtScreen(screenUV + vec2(dd.x, -dd.y)));
  m = min(m, maskAtScreen(screenUV - dd));

  return center * smoothstep(0.18, 0.74, m);
}

float getErosionSurvival(vec2 screenUV, float progress) {
  if (dissolveActive < 0.5) return 1.0;

  float minimumDimension = min(resolution.x, resolution.y);
  float maximumRadius = minimumDimension * 0.56;

  float erosionT = pow(smoothstep(0.0, 0.93, progress), 0.92);

  vec2 noiseCell = floor(screenUV * vec2(120.0, 80.0));

  float localNoise = (rand(noiseCell + vec2(31.71, 83.17)) - 0.5) * 0.026;
  float localT = clamp(erosionT + localNoise, 0.0, 1.0);
  float radius = maximumRadius * localT;

  float outer = erosionRing8(screenUV, radius);
  float inner = erosionRing8(screenUV, radius * 0.58);

  return min(outer, inner);
}

float depthRing4(vec2 screenUV, float radiusPx) {
  float center = maskAtScreen(screenUV);

  if (center < 0.05) return 0.0;

  vec2 dx = vec2(radiusPx / resolution.x, 0.0);
  vec2 dy = vec2(0.0, radiusPx / resolution.y);

  float m = 1.0;

  m = min(m, maskAtScreen(screenUV + dx));
  m = min(m, maskAtScreen(screenUV - dx));
  m = min(m, maskAtScreen(screenUV + dy));
  m = min(m, maskAtScreen(screenUV - dy));

  return smoothstep(0.18, 0.74, m) * center;
}

float estimateBreakProgress(vec2 screenUV) {
  float minimumDimension = min(resolution.x, resolution.y);

  float r1 = depthRing4(screenUV, minimumDimension * 0.025);
  float r2 = depthRing4(screenUV, minimumDimension * 0.065);
  float r3 = depthRing4(screenUV, minimumDimension * 0.125);
  float r4 = depthRing4(screenUV, minimumDimension * 0.215);
  float r5 = depthRing4(screenUV, minimumDimension * 0.335);
  float r6 = depthRing4(screenUV, minimumDimension * 0.500);

  r2 = min(r1, r2);
  r3 = min(r2, r3);
  r4 = min(r3, r4);
  r5 = min(r4, r5);
  r6 = min(r5, r6);

  float depth =
    r1 * 0.050 +
    r2 * 0.080 +
    r3 * 0.120 +
    r4 * 0.180 +
    r5 * 0.240 +
    r6 * 0.330;

  float breakProgress = smoothstep(0.0, 0.86, depth);

  breakProgress = mix(0.015, 0.84, breakProgress);

  return clamp(breakProgress, 0.015, 0.86);
}

float getLum(vec3 c) {
  float lum = dot(c, vec3(0.299, 0.587, 0.114));

  lum = smoothstep(0.055, 0.82, lum);

  return pow(lum, 0.92);
}

float spacingFromLum(float lum) {
  if (lum < 0.14) return 10000.0;
  if (lum < 0.27) return 16.0;
  if (lum < 0.40) return 8.0;
  if (lum < 0.55) return 4.0;
  if (lum < 0.72) return 2.0;

  return 1.0;
}

vec3 blueFromLum(float lum) {
  vec3 deepBlue = vec3(0.005, 0.10, 0.30);
  vec3 mediumBlue = vec3(0.01, 0.34, 0.68);
  vec3 brightBlue = vec3(0.06, 0.74, 1.00);

  vec3 col = mix(deepBlue, mediumBlue, smoothstep(0.15, 0.58, lum));

  col = mix(col, brightBlue, smoothstep(0.55, 1.0, lum));

  return col;
}

float waveEvent(float stripeID, float stripeCount, float y, float t, float seed) {
  float eventSpeed = mix(0.42, 0.68, rand(vec2(seed * 3.17, seed * 7.91)));

  float clock = t * eventSpeed + seed * 11.37;
  float eventID = floor(clock);
  float phase = fract(clock);

  float chance = rand(vec2(eventID, seed * 17.31));
  float enabled = step(0.34, chance);

  float stripeX = (stripeID + 0.5) / stripeCount;

  float centerX = mix(0.10, 0.90, rand(vec2(eventID + 3.71, seed * 23.17)));
  float groupWidth = mix(0.050, 0.130, rand(vec2(eventID + 8.93, seed * 31.71)));

  float gx = (stripeX - centerX) / groupWidth;
  float groupMask = exp(-gx * gx * 1.55);

  float centerY = mix(0.14, 0.86, rand(vec2(eventID + 14.31, seed * 41.17)));
  float span = mix(0.085, 0.190, rand(vec2(eventID + 19.73, seed * 47.91)));

  float direction = rand(vec2(eventID + 21.71, seed * 49.73)) > 0.5 ? 1.0 : -1.0;

  float y1 = centerY - span * 0.70;
  float y2 = centerY - span * 0.28;
  float y3 = centerY;
  float y4 = centerY + span * 0.32;
  float y5 = centerY + span * 0.72;

  float w1 = span * 0.30;
  float w2 = span * 0.33;
  float w3 = span * 0.27;
  float w4 = span * 0.31;
  float w5 = span * 0.25;

  float fold1 = trianglePulse(y, y1, w1) * direction * 0.35;
  float fold2 = trianglePulse(y, y2, w2) * direction * 0.70;
  float fold3 = trianglePulse(y, y3, w3) * direction;
  float fold4 = trianglePulse(y, y4, w4) * -direction * 0.72;
  float fold5 = trianglePulse(y, y5, w5) * direction * 0.30;

  float sharedProfile = fold1 + fold2 + fold3 + fold4 + fold5;

  sharedProfile = sign(sharedProfile) * pow(abs(sharedProfile), 0.88);

  float amplitudeStripes = mix(3.0, 7.0, rand(vec2(eventID + 23.17, seed * 51.31)));
  float baseAmplitude = amplitudeStripes / stripeCount;

  float ampPhase = rand(vec2(eventID + 24.91, seed * 52.73)) * 6.2831853;
  float ampPhase2 = rand(vec2(eventID + 25.73, seed * 53.81)) * 6.2831853;

  float smoothVariation =
    1.0 +
    0.14 * sin(stripeID * 0.22 + ampPhase) +
    0.065 * sin(stripeID * 0.08 + ampPhase2);

  float fanDirection = rand(vec2(eventID + 27.11, seed * 59.31)) > 0.5 ? 1.0 : -1.0;

  float fan = clamp(1.0 + gx * fanDirection * 0.10, 0.86, 1.14);

  smoothVariation *= fan;
  smoothVariation = clamp(smoothVariation, 0.80, 1.20);

  float commonOffset = sharedProfile * baseAmplitude * groupMask;
  float variationOffset = commonOffset * (smoothVariation - 1.0);
  float maxVariation = 0.30 / stripeCount;

  variationOffset = clamp(variationOffset, -maxVariation, maxVariation);

  float attackEnd = mix(0.006, 0.016, rand(vec2(eventID + 31.71, seed * 61.73)));
  float peakEnd = attackEnd + mix(0.018, 0.045, rand(vec2(eventID + 37.17, seed * 67.31)));
  float releaseEnd = mix(0.26, 0.52, rand(vec2(eventID + 41.17, seed * 71.19)));

  float attack = smoothstep(0.0, attackEnd, phase);
  float release = 1.0 - smoothstep(peakEnd, releaseEnd, phase);
  float life = attack * release;
  float snap = 1.0 + 0.20 * exp(-phase * 38.0);

  return (commonOffset + variationOffset) * life * snap * enabled;
}

float getStripeWave(float stripeID, float stripeCount, float y, float waveTime) {
  float d = 0.0;

  d += waveEvent(stripeID, stripeCount, y, waveTime, 1.17);
  d += waveEvent(stripeID, stripeCount, y, waveTime * 0.93, 4.73);
  d += waveEvent(stripeID, stripeCount, y, waveTime * 1.07, 8.19);
  d += waveEvent(stripeID, stripeCount, y, waveTime * 0.87, 12.71);
  d += waveEvent(stripeID, stripeCount, y, waveTime * 1.11, 17.31);

  float maximum = 8.0 / stripeCount;

  return clamp(d, -maximum, maximum);
}

vec3 wireframeBackground(vec2 uv) {
  vec3 col = vec3(0.0, 0.001, 0.004);

  float horizon = 0.38;
  float hGlow = exp(-abs(uv.y - horizon) * 38.0);

  col += vec3(0.0, 0.10, 0.16) * hGlow * 0.16;

  if (uv.y > horizon) {
    float depth = (uv.y - horizon) / (1.0 - horizon);
    float perspective = depth + 0.055;
    float x = (uv.x - 0.5) / perspective;

    float vg = abs(fract(x * 6.0) - 0.5);
    vg = 1.0 - smoothstep(0.47, 0.50, vg);

    float d = pow(depth, 0.55);

    float hg = abs(fract(d * 15.0) - 0.5);
    hg = 1.0 - smoothstep(0.465, 0.50, hg);

    float grid = max(vg, hg);

    col += vec3(0.01, 0.16, 0.25) * grid * 0.25;
  }

  return col;
}

void main() {
  vec2 screenUV = vTexCoord;

  vec3 bg = bgMode > 0.5 ? wireframeBackground(screenUV) : vec3(0.0);

  float progress = clamp(dissolveTime / 5.2, 0.0, 1.0);

  if (dissolveActive < 0.5) progress = 0.0;

  if (segReady < 0.5 || (dissolveActive > 0.5 && progress >= 0.999)) {
    gl_FragColor = vec4(bg, 1.0);
    return;
  }

  float waveRenderTime = time;

  if (dissolveActive > 0.5) waveRenderTime = max(time - dissolveTime, 0.0);

  vec2 uv = screenToCameraUV(screenUV);

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    gl_FragColor = vec4(bg, 1.0);
    return;
  }

  float mask = getPersonMask(uv);

  if (mask <= 0.0 && dissolveActive < 0.5) {
    gl_FragColor = vec4(bg, 1.0);
    return;
  }

  float erosionSurvival = 1.0;

  if (dissolveActive > 0.5 && mask > 0.0) {
    erosionSurvival = getErosionSurvival(screenUV, progress);
  }

  vec3 source = texture2D(tex0, uv).rgb;

  float lum = getLum(source);
  float spacing = spacingFromLum(lum);
  float active = smoothstep(0.11, 0.20, lum);

  vec3 lineColor = blueFromLum(lum);

  float stripeCount = max(1.0, resolution.x / 7.0);
  float approxID = floor(screenUV.x * stripeCount);

  float normalMain = 0.0;
  float normalGlow = 0.0;
  float particleMain = 0.0;
  float particleGlow = 0.0;

  if (mask > 0.0 && erosionSurvival > 0.0 && active > 0.0) {
    for (int i = -14; i <= 14; i++) {
      float stripeID = approxID + float(i);

      float valid = step(0.0, stripeID) * step(stripeID, stripeCount - 1.0);
      float remainder = mod(stripeID, spacing);
      float keep = 1.0 - step(0.5, remainder);

      if (valid * keep < 0.5) continue;

      float baseX = (stripeID + 0.5) / stripeCount;

      float normalWave = getStripeWave(stripeID, stripeCount, screenUV.y, waveRenderTime);
      float normalCurveX = baseX + normalWave;
      float normalDistance = abs(screenUV.x - normalCurveX) * stripeCount;

      float normalLine = 1.0 - smoothstep(0.06, 0.17, normalDistance);
      float nGlow = 1.0 - smoothstep(0.10, 0.33, normalDistance);

      normalMain = max(normalMain, normalLine);
      normalGlow = max(normalGlow, nGlow);
    }
  }

  vec3 normalHuman = vec3(0.0);

  normalHuman += lineColor * normalMain * active;
  normalHuman += lineColor * normalGlow * active * 0.16;

  normalHuman *= mask;
  normalHuman *= erosionSurvival;

  vec3 particleHuman = vec3(0.0);

  if (dissolveActive > 0.5) {
    float broadSide = screenUV.x < 0.5 ? -1.0 : 1.0;

    vec2 roughSourceScreen = screenUV;

    roughSourceScreen.x -= broadSide * progress * 0.055;
    roughSourceScreen.y -= progress * 0.18;

    float sourceBreakProgress = estimateBreakProgress(roughSourceScreen);

    vec2 sourceNoiseCell = floor(roughSourceScreen * vec2(80.0, 60.0));

    sourceBreakProgress += (rand(sourceNoiseCell + vec2(71.31, 19.73)) - 0.5) * 0.025;

    sourceBreakProgress = clamp(sourceBreakProgress, 0.01, 0.88);

    float particleAge = clamp(
      (progress - sourceBreakProgress) /
      max(1.0 - sourceBreakProgress, 0.001),
      0.0,
      1.0
    );

    float particleBorn = smoothstep(sourceBreakProgress, sourceBreakProgress + 0.035, progress);
    float particleMove = pow(particleAge, 1.16);
    float stringToDot = smoothstep(0.30, 0.68, particleAge);

    vec2 particleSourceScreen = screenUV;

    particleSourceScreen.x -= broadSide * particleMove * 0.095;
    particleSourceScreen.y -= particleMove * 0.285;

    vec2 particleSourceUV = screenToCameraUV(particleSourceScreen);

    float particleSourceValid =
      step(0.0, particleSourceUV.x) *
      step(particleSourceUV.x, 1.0) *
      step(0.0, particleSourceUV.y) *
      step(particleSourceUV.y, 1.0);

    float particlePersonMask = 0.0;

    vec3 particleSourceColor = vec3(0.0);

    if (particleSourceValid > 0.5 && particleBorn > 0.0) {
      particlePersonMask = getPersonMask(particleSourceUV);
      particleSourceColor = texture2D(tex0, particleSourceUV).rgb;
    }

    float particleLum = getLum(particleSourceColor);
    float particleSpacing = spacingFromLum(particleLum);
    float particleActive = smoothstep(0.11, 0.20, particleLum);

    vec3 particleBlue = blueFromLum(particleLum);

    if (particlePersonMask > 0.0 && particleActive > 0.0 && particleBorn > 0.0) {
      for (int i = -14; i <= 14; i++) {
        float stripeID = approxID + float(i);

        float valid = step(0.0, stripeID) * step(stripeID, stripeCount - 1.0);
        float particleRemainder = mod(stripeID, particleSpacing);
        float particleKeep = 1.0 - step(0.5, particleRemainder);

        if (valid * particleKeep < 0.5) continue;

        float baseX = (stripeID + 0.5) / stripeCount;

        float stripeRandom = rand(vec2(stripeID * 1.731, 71.17));
        float stripeRandom2 = rand(vec2(stripeID * 2.317, 113.71));

        float rise = mix(0.12, 0.30, stripeRandom) * particleMove;
        float sourceY = screenUV.y - rise;

        float stringRows = resolution.y / 11.0;
        float stringRowPosition = sourceY * stringRows;
        float stringRowID = floor(stringRowPosition);
        float stringPhase = fract(stringRowPosition);

        float charRandom = rand(vec2(
          stripeID * 3.713 + stringRowID * 1.173,
          stringRowID * 2.117 + 19.71
        ));

        float charRandom2 = rand(vec2(
          stripeID * 5.171 + stringRowID * 2.731,
          stringRowID * 0.913 + 73.17
        ));

        float charRandom3 = rand(vec2(
          stripeID * 7.313 + stringRowID * 4.117,
          stringRowID * 1.713 + 131.91
        ));

        rise += (charRandom - 0.5) * 0.035 * particleMove;

        sourceY = screenUV.y - rise;

        float side = baseX < 0.5 ? -1.0 : 1.0;
        float outwardSpeed = mix(0.026, 0.100, stripeRandom2);
        float outward = side * outwardSpeed * particleMove;
        float scatter = (charRandom - 0.5) * 0.028 * particleMove;

        float charJitter = (charRandom2 - 0.5) * 0.34 / stripeCount * (1.0 - stringToDot);

        float particleWave = getStripeWave(stripeID, stripeCount, sourceY, waveRenderTime);
        float particleCurveX = baseX + particleWave + outward + scatter + charJitter;

        float localCharX = (screenUV.x - particleCurveX) * stripeCount;
        float particleDistance = abs(localCharX);

        float charInsideX = 1.0 - smoothstep(0.34, 0.46, abs(localCharX));

        float charGridX = floor((localCharX + 0.45) * 3.4);
        float charGridY = floor(stringPhase * 5.0);

        float charCellX = fract((localCharX + 0.45) * 3.4);
        float charCellY = fract(stringPhase * 5.0);

        float cellInsetX =
          smoothstep(0.05, 0.16, charCellX) *
          (1.0 - smoothstep(0.84, 0.95, charCellX));

        float cellInsetY =
          smoothstep(0.05, 0.18, charCellY) *
          (1.0 - smoothstep(0.82, 0.95, charCellY));

        float glyphSeed = rand(vec2(
          stripeID * 17.31 + stringRowID * 7.17 + charGridX * 11.73,
          charGridY * 19.31 + stringRowID * 3.71
        ));

        float glyphCell = step(0.40, glyphSeed);

        float stringGroupID = floor(stringRowID / 6.0);

        float stringGroupRandom = rand(vec2(
          stripeID * 0.731 + stringGroupID * 7.17,
          stringGroupID * 3.91 + 17.31
        ));

        float stringGroupKeep = step(0.15, stringGroupRandom);
        float characterKeep = step(0.12, charRandom3);

        float glyphShape =
          charInsideX *
          cellInsetX *
          cellInsetY *
          glyphCell *
          stringGroupKeep *
          characterKeep;

        float glyphGlow =
          charInsideX *
          glyphCell *
          stringGroupKeep *
          characterKeep;

        float particleRows = resolution.y / 8.0;
        float dotRowPosition = sourceY * particleRows;
        float dotRowID = floor(dotRowPosition);

        float pointRandom = rand(vec2(
          stripeID * 1.371 + dotRowID * 0.731,
          dotRowID + stripeID * 0.117 + 37.31
        ));

        float pointRandom2 = rand(vec2(
          stripeID * 2.113 + dotRowID * 1.317,
          dotRowID * 0.713 + 91.17
        ));

        float rowPhase = fract(dotRowPosition);
        float pointCenter = 0.5 + (pointRandom2 - 0.5) * 0.20;
        float pointYDistance = abs(rowPhase - pointCenter);

        float pointShape = 1.0 - smoothstep(0.12, 0.27, pointYDistance);

        float dotLine = 1.0 - smoothstep(0.075, 0.235, particleDistance);
        float dotGlow = 1.0 - smoothstep(0.14, 0.40, particleDistance);

        float shapeMain = mix(glyphShape, dotLine * pointShape, stringToDot);
        float shapeGlow = mix(glyphGlow * 0.70, dotGlow * pointShape, stringToDot);

        float fadeStart = mix(0.70, 0.82, pointRandom);
        float fadeEnd = mix(0.90, 1.00, pointRandom2);

        fadeEnd = max(fadeEnd, fadeStart + 0.12);

        float individualFade = 1.0 - smoothstep(fadeStart, fadeEnd, particleAge);

        float fragmentMask =
          shapeMain *
          particleActive *
          particlePersonMask *
          particleSourceValid *
          particleBorn *
          individualFade;

        float fragmentGlowMask =
          shapeGlow *
          particleActive *
          particlePersonMask *
          particleSourceValid *
          particleBorn *
          individualFade;

        particleMain = max(particleMain, fragmentMask);
        particleGlow = max(particleGlow, fragmentGlowMask);
      }
    }

    particleHuman += particleBlue * particleMain;
    particleHuman += particleBlue * particleGlow * 0.20;
  }

  float flicker = 0.975 + 0.025 * sin(time * 43.0);

  normalHuman *= flicker;
  particleHuman *= flicker;

  vec3 finalColor = bg + normalHuman + particleHuman;

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

  function getRenderSize() {
    const w = Math.max(1, windowWidth);
    const h = Math.max(1, windowHeight);

    const scaleFactor = Math.min(1, MAX_RENDER_SIZE / Math.max(w, h));

    return {
      w: Math.max(1, Math.round(w * scaleFactor)),
      h: Math.max(1, Math.round(h * scaleFactor))
    };
  }

  function createBuffer(w, h) {
    const g = createGraphics(w, h);

    g.pixelDensity(1);
    g.background(0);

    return g;
  }

  function withTimeout(promise, duration, message) {
    let timer;

    return Promise.race([
      Promise.resolve(promise),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(message)), duration);
      })
    ]).finally(() => clearTimeout(timer));
  }

  function createHolisticFrame() {
    return withTimeout(new Promise((resolve, reject) => {
      holisticFrame = document.createElement("iframe");

      holisticFrame.width = 1;
      holisticFrame.height = 1;
      holisticFrame.tabIndex = -1;

      holisticFrame.setAttribute("aria-hidden", "true");

      Object.assign(holisticFrame.style, {
        position: "fixed",
        left: "0",
        top: "0",
        width: "1px",
        height: "1px",
        border: "0",
        opacity: "0",
        pointerEvents: "none"
      });

      holisticFrame.onload = () => {
        if (disposed) {
          holisticFrame.remove();
          reject(new Error("Artwork disposed"));
          return;
        }

        const win = holisticFrame.contentWindow;
        const doc = holisticFrame.contentDocument;

        if (!win || !doc) {
          reject(new Error("MediaPipe iframe unavailable"));
          return;
        }

        const script = doc.createElement("script");

        script.src = HOLISTIC_BASE + "holistic.js";
        script.crossOrigin = "anonymous";

        script.onload = () => {
          if (typeof win.Holistic !== "function") {
            reject(new Error("Holistic constructor unavailable"));
            return;
          }

          resolve(win);
        };

        script.onerror = () => {
          reject(new Error("Could not load MediaPipe Holistic"));
        };

        doc.head.appendChild(script);
      };

      holisticFrame.onerror = () => {
        reject(new Error("MediaPipe iframe initialization failed"));
      };

      holisticFrame.srcdoc = "<!doctype html><html><head></head><body></body></html>";

      document.body.appendChild(holisticFrame);

    }), 30000, "MEDIAPIPE LOADING TIMEOUT");
  }

  async function initCamera() {
    cameraStartTime = millis();
    cameraStatus = "WAITING FOR CAMERA PERMISSION";

    cameraReady = false;
    cameraError = "";

    if (!navigator.mediaDevices?.getUserMedia) {
      cameraError = "CAMERA ACCESS UNAVAILABLE";
      return false;
    }

    const policy = document.permissionsPolicy || document.featurePolicy;

    if (policy && typeof policy.allowsFeature === "function" && !policy.allowsFeature("camera")) {
      cameraError = "CAMERA BLOCKED BY IFRAME";
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: CAM_W },
          height: { ideal: CAM_H },
          facingMode: "user"
        },
        audio: false
      });

      if (disposed) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }

      cameraStream = stream;

      cam = document.createElement("video");

      cam.autoplay = true;
      cam.muted = true;
      cam.defaultMuted = true;
      cam.playsInline = true;

      cam.width = CAM_W;
      cam.height = CAM_H;

      cam.setAttribute("autoplay", "");
      cam.setAttribute("muted", "");
      cam.setAttribute("playsinline", "");
      cam.setAttribute("webkit-playsinline", "");

      Object.assign(cam.style, {
        position: "fixed",
        left: "0",
        top: "0",
        width: "1px",
        height: "1px",
        opacity: "0",
        pointerEvents: "none"
      });

      document.body.appendChild(cam);

      cam.srcObject = stream;

      cameraStatus = "STARTING CAMERA";

      cam.addEventListener("loadeddata", () => {
        if (disposed) return;

        cameraReady = cam.readyState >= 2;

        if (cameraReady) cameraError = "";
      });

      cam.addEventListener("playing", () => {
        if (disposed) return;

        cameraReady = cam.readyState >= 2;
        cameraError = "";
      });

      cam.addEventListener("error", () => {
        if (disposed) return;

        cameraError = "VIDEO PLAYBACK ERROR";
        cameraReady = false;
      });

      for (const track of stream.getVideoTracks()) {
        track.addEventListener("ended", () => {
          if (disposed) return;

          cameraReady = false;
          cameraError = "CAMERA DISCONNECTED";
        });
      }

      try {
        await cam.play();
      } catch (error) {
        cameraStatus = "CAMERA PLAYBACK PENDING";

        console.warn("Camera playback:", error);
      }

      cameraReady = cam.readyState >= 2;

      return true;

    } catch (error) {
      if (disposed) return false;

      cameraReady = false;

      if (error.name === "NotAllowedError") {
        cameraError = "CAMERA PERMISSION DENIED";
      } else if (error.name === "NotFoundError") {
        cameraError = "NO CAMERA FOUND";
      } else if (error.name === "NotReadableError") {
        cameraError = "CAMERA UNAVAILABLE OR IN USE";
      } else {
        cameraError = "CAMERA ERROR: " + (error.message || error);
      }

      console.error(error);

      return false;
    }
  }

  async function initHolistic() {
    if (disposed || holisticLoaded) return;

    cameraStatus = "LOADING MEDIAPIPE";
    holisticError = "";

    try {
      const win = await createHolisticFrame();

      if (disposed) return;

      const doc = holisticFrame.contentDocument;

      holisticInput = doc.createElement("canvas");

      holisticInput.width = CAM_W;
      holisticInput.height = CAM_H;

      holisticContext = holisticInput.getContext("2d");

      if (!holisticContext) {
        throw new Error("MediaPipe input canvas unavailable");
      }

      const options = new win.Object();

      options.locateFile = file => HOLISTIC_BASE + file;

      holistic = new win.Holistic(options);

      const settings = new win.Object();

      settings.modelComplexity = 0;
      settings.smoothLandmarks = true;
      settings.enableSegmentation = true;
      settings.smoothSegmentation = true;
      settings.refineFaceLandmarks = false;
      settings.minDetectionConfidence = 0.55;
      settings.minTrackingConfidence = 0.55;

      holistic.setOptions(settings);
      holistic.onResults(onHolisticResults);

      holisticLoaded = true;
      cameraStatus = "INITIALIZING TRACKING";

    } catch (error) {
      if (disposed) return;

      holisticLoaded = false;
      holisticError = "MEDIAPIPE ERROR: " + (error.message || error);

      console.error(error);
    }
  }

  async function initializeCameraAndTracking() {
    const started = await initCamera();

    if (!started || disposed) return;

    await initHolistic();
  }

  function updateCameraFrame() {
    if (disposed || !cam || !cameraStream) return false;

    const tracks = cameraStream.getVideoTracks();

    if (!tracks.some(track => track.readyState === "live")) {
      cameraReady = false;
      return false;
    }

    if (cam.readyState < 2 || !cam.videoWidth || !cam.videoHeight) {
      cameraReady = false;
      return false;
    }

    cameraReady = true;
    cameraError = "";

    if (dissolveActive) return true;

    const ctx = liveCamG.drawingContext;

    ctx.save();

    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      ctx.drawImage(cam, 0, 0, CAM_W, CAM_H);

    } finally {
      ctx.restore();
    }

    if (typeof liveCamG.setModified === "function") {
      liveCamG.setModified(true);
    }

    return true;
  }

  async function updateHolistic() {
    if (
      disposed ||
      !holisticLoaded ||
      !holistic ||
      !holisticContext ||
      !cameraReady ||
      holisticBusy ||
      dissolveActive
    ) return;

    if (!cam || cam.readyState < 2) return;

    const now = performance.now();

    const interval = holisticError ? 1000 : HOLISTIC_INTERVAL;

    if (now - lastHolisticAttempt < interval) return;

    lastHolisticAttempt = now;
    holisticBusy = true;

    try {
      holisticContext.drawImage(cam, 0, 0, CAM_W, CAM_H);

      const win = holisticFrame.contentWindow;

      const input = new win.Object();

      input.image = holisticInput;

      await holistic.send(input);

    } catch (error) {
      if (!disposed) {
        holisticError = "TRACKING ERROR: " + (error.message || error);

        console.error("Holistic:", error);
      }

    } finally {
      holisticBusy = false;
    }
  }

  function pointDistance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function detectHappy(landmarks) {
    if (!landmarks || landmarks.length < 455) return false;

    const mouthLeft = landmarks[61];
    const mouthRight = landmarks[291];

    const upperLip = landmarks[13];
    const lowerLip = landmarks[14];

    const faceLeft = landmarks[234];
    const faceRight = landmarks[454];

    const forehead = landmarks[10];
    const chin = landmarks[152];

    const faceWidth = pointDistance(faceLeft, faceRight);
    const faceHeight = pointDistance(forehead, chin);

    if (faceWidth < 0.01 || faceHeight < 0.01) return false;

    const mouthWidth = pointDistance(mouthLeft, mouthRight);
    const widthRatio = mouthWidth / faceWidth;

    const mouthCenterY = (upperLip.y + lowerLip.y) * 0.5;

    const leftLift = (mouthCenterY - mouthLeft.y) / faceHeight;
    const rightLift = (mouthCenterY - mouthRight.y) / faceHeight;

    const cornerLift = Math.min(leftLift, rightLift);
    const smileScore = widthRatio + cornerLift * 1.6;

    return widthRatio > 0.36 && cornerLift > 0.005 && smileScore > 0.40;
  }

  function getFaceBounds(landmarks) {
    let minX = 1;
    let minY = 1;
    let maxX = 0;
    let maxY = 0;

    for (const point of landmarks) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }

    const boxWidth = maxX - minX;
    const boxHeight = maxY - minY;

    minX -= boxWidth * 0.10;
    maxX += boxWidth * 0.10;
    minY -= boxHeight * 0.13;
    maxY += boxHeight * 0.10;

    return {
      minX: Math.max(0, minX),
      minY: Math.max(0, minY),
      maxX: Math.min(1, maxX),
      maxY: Math.min(1, maxY)
    };
  }

  function cameraBoxToScreen(box) {
    const scale = Math.max(width / CAM_W, height / CAM_H);

    const displayWidth = CAM_W * scale;
    const displayHeight = CAM_H * scale;

    const offsetX = (width - displayWidth) * 0.5;
    const offsetY = (height - displayHeight) * 0.5;

    let minX = box.minX;
    let maxX = box.maxX;

    if (mirror) {
      minX = 1 - box.maxX;
      maxX = 1 - box.minX;
    }

    return {
      x: offsetX + minX * displayWidth,
      y: offsetY + box.minY * displayHeight,
      w: (maxX - minX) * displayWidth,
      h: (box.maxY - box.minY) * displayHeight
    };
  }

  function cloneFaceBox(box) {
    if (!box) return null;

    return {
      minX: box.minX,
      minY: box.minY,
      maxX: box.maxX,
      maxY: box.maxY
    };
  }

  function updateHappyState(landmarks) {
    if (!landmarks || landmarks.length === 0) {
      faceBox = null;
      happyDetected = false;
      happyFrames = 0;

      neutralFrames++;

      if (!happyTriggerArmed && neutralFrames >= NEUTRAL_REARM_FRAMES) {
        happyTriggerArmed = true;
      }

      if (!dissolveActive) happyPending = false;

      return;
    }

    faceBox = getFaceBounds(landmarks);
    happyDetected = detectHappy(landmarks);

    if (happyDetected) {
      happyFrames++;
      neutralFrames = 0;
    } else {
      happyFrames = 0;
      neutralFrames++;
      happyPending = false;

      if (!happyTriggerArmed && neutralFrames >= NEUTRAL_REARM_FRAMES) {
        happyTriggerArmed = true;
      }
    }

    if (
      !dissolveActive &&
      happyTriggerArmed &&
      happyFrames >= HAPPY_HOLD_FRAMES &&
      !happyPending
    ) {
      happyPending = true;
      happyPendingStartTime = millis() / 1000.0;
      happyTriggerArmed = false;
    }
  }

  function onHolisticResults(results) {
    if (disposed || dissolveActive || !results) return;

    try {
      if (results.segmentationMask) {
        maskG.background(0);

        const ctx = maskG.drawingContext;

        ctx.save();

        try {
          ctx.setTransform(1, 0, 0, 1, 0, 0);

          ctx.drawImage(
            results.segmentationMask,
            0,
            0,
            CAM_W,
            CAM_H
          );

        } finally {
          ctx.restore();
        }

        if (typeof maskG.setModified === "function") {
          maskG.setModified(true);
        }

        segmentationReady = true;
        holisticError = "";
        cameraStatus = "TRACKING ACTIVE";
      }

      updateHappyState(results.faceLandmarks || null);

    } catch (error) {
      holisticError = "SEGMENTATION ERROR: " + (error.message || error);

      console.error(error);
    }
  }

  function getDissolveProgress() {
    if (!dissolveActive) return 0;

    return constrain(
      (millis() / 1000.0 - dissolveStartTime) / DISSOLVE_DURATION,
      0,
      1
    );
  }

  function drawDestroyOverlay() {
    overlayG.clear();

    let box = null;

    if (dissolveActive && destroyOverlayActive && destroyFaceBox) {
      if (getDissolveProgress() >= OVERLAY_END_PROGRESS) {
        destroyOverlayActive = false;
        return;
      }

      box = destroyFaceBox;

    } else if (!dissolveActive && (happyDetected || happyPending) && faceBox) {
      box = faceBox;
    }

    if (!box) return;

    const screenBox = cameraBoxToScreen(box);

    const fontSize = Math.max(14, Math.min(22, width * 0.013));
    const cornerLength = Math.min(screenBox.w, screenBox.h) * 0.16;

    const x = screenBox.x;
    const y = screenBox.y;
    const w = screenBox.w;
    const h = screenBox.h;

    overlayG.noFill();
    overlayG.stroke(0, 255, 70);
    overlayG.strokeWeight(2);

    overlayG.line(x, y, x + cornerLength, y);
    overlayG.line(x, y, x, y + cornerLength);

    overlayG.line(x + w, y, x + w - cornerLength, y);
    overlayG.line(x + w, y, x + w, y + cornerLength);

    overlayG.line(x, y + h, x + cornerLength, y + h);
    overlayG.line(x, y + h, x, y + h - cornerLength);

    overlayG.line(x + w, y + h, x + w - cornerLength, y + h);
    overlayG.line(x + w, y + h, x + w, y + h - cornerLength);

    overlayG.noStroke();
    overlayG.fill(0, 255, 70);

    overlayG.textFont("monospace");
    overlayG.textSize(fontSize);
    overlayG.textAlign(LEFT, BOTTOM);

    const labelY = y > fontSize + 14 ? y - 8 : y + h + fontSize + 8;

    overlayG.text("EXECUTE: DESTROY", x, labelY);
  }

  function captureDissolveFrame() {
    if (!frozenCamG || !frozenMaskG || !liveCamG || !maskG) return;

    frozenCamG.clear();
    frozenCamG.image(liveCamG, 0, 0, CAM_W, CAM_H);

    frozenMaskG.clear();
    frozenMaskG.image(maskG, 0, 0, CAM_W, CAM_H);
  }

  function triggerDissolve(fromHappy = false) {
    if (dissolveActive || !cameraReady || !segmentationReady) return;

    if (fromHappy) {
      destroyFaceBox = cloneFaceBox(faceBox);
      destroyOverlayActive = !!destroyFaceBox;
    } else {
      destroyFaceBox = null;
      destroyOverlayActive = false;
    }

    captureDissolveFrame();

    dissolveActive = true;
    dissolveStartTime = millis() / 1000.0;

    happyPending = false;
  }

  function updateHappyTrigger() {
    if (!happyPending || dissolveActive) return;

    const elapsed = millis() / 1000.0 - happyPendingStartTime;

    if (elapsed >= HAPPY_TRIGGER_DELAY) {
      triggerDissolve(true);
    }
  }

  function resetDissolve() {
    dissolveActive = false;
    dissolveStartTime = 0;

    destroyOverlayActive = false;
    destroyFaceBox = null;

    happyPending = false;
    happyDetected = false;
    faceBox = null;

    happyTriggerArmed = false;

    happyFrames = 0;
    neutralFrames = 0;
  }

  function handleSketchKeyDown(event) {
    if (event.repeat) return;

    let code = event.code;

    if (!code && event.key) {
      const k = event.key.toLowerCase();

      if (k === " ") code = "Space";
      if (k === "r") code = "KeyR";
      if (k === "g") code = "KeyG";
      if (k === "m") code = "KeyM";
    }

    if (["Space", "KeyR", "KeyG", "KeyM"].includes(code)) {
      event.preventDefault();
      event.stopPropagation();
    }

    if (code === "Space") {
      triggerDissolve(false);
      return;
    }

    if (code === "KeyR") {
      resetDissolve();
      return;
    }

    if (code === "KeyG") {
      bgMode = 1 - bgMode;
      return;
    }

    if (code === "KeyM") {
      mirror = !mirror;
    }
  }

  function handleArtworkPress(event) {
    if (event.button !== undefined && event.button !== 0) return;

    if (cam && cam.paused && !disposed) {
      cam.play().catch(error => {
        console.warn("Camera playback:", error);
      });
    }

    if (dissolveActive && getDissolveProgress() >= 1) {
      resetDissolve();
    }
  }

  function renderOverlay() {
    resetShader();

    const gl = drawingContext;
    const depthEnabled = gl.isEnabled(gl.DEPTH_TEST);
    const depthWrite = gl.getParameter(gl.DEPTH_WRITEMASK);

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);

    try {
      image(
        overlayG,
        -width / 2,
        -height / 2,
        width,
        height
      );

    } finally {
      gl.depthMask(depthWrite);

      if (depthEnabled) {
        gl.enable(gl.DEPTH_TEST);
      } else {
        gl.disable(gl.DEPTH_TEST);
      }
    }
  }

  function drawStatus(message) {
    resetShader();

    overlayG.clear();

    overlayG.noStroke();
    overlayG.fill(0, 190, 100);

    overlayG.textFont("monospace");
    overlayG.textSize(Math.max(11, width * 0.023));
    overlayG.textAlign(CENTER, CENTER);

    overlayG.text(
      message,
      width * 0.1,
      height * 0.15,
      width * 0.8,
      height * 0.7
    );

    renderOverlay();
  }

  function setup() {
    pixelDensity(1);

    const size = getRenderSize();

    sketchCanvas = createCanvas(size.w, size.h, WEBGL);

    window.__portfolioInputCanvas = sketchCanvas.elt;

    noStroke();

    Object.assign(sketchCanvas.elt.style, {
      display: "block",
      margin: "0",
      padding: "0",
      width: "100%",
      height: "100%",
      outline: "none",
      touchAction: "none",
      userSelect: "none"
    });

    Object.assign(document.documentElement.style, {
      margin: "0",
      padding: "0",
      background: "#000",
      overflow: "hidden"
    });

    Object.assign(document.body.style, {
      margin: "0",
      padding: "0",
      background: "#000",
      overflow: "hidden"
    });

    frameRate(MOBILE ? 20 : 30);

    liveCamG = createBuffer(CAM_W, CAM_H);
    maskG = createBuffer(CAM_W, CAM_H);

    frozenCamG = createBuffer(CAM_W, CAM_H);
    frozenMaskG = createBuffer(CAM_W, CAM_H);

    overlayG = createGraphics(width, height);
    overlayG.pixelDensity(1);

    crtShader = createShader(vert, frag);

    window.addEventListener("keydown", handleSketchKeyDown, true);

    sketchCanvas.elt.addEventListener(
      "mousedown",
      handleArtworkPress,
      true
    );

    sketchCanvas.elt.addEventListener("pointerdown", event => {
      if (event.pointerType === "touch") {
        event.preventDefault();
        handleArtworkPress(event);
      }
    }, { passive: false });

    initializeCameraAndTracking().catch(error => {
      if (!disposed) {
        cameraError = "INITIALIZATION ERROR: " + (error.message || error);

        console.error(error);
      }
    });
  }

  function draw() {
    background(0);

    if (disposed) return;

    try {
      updateCameraFrame();

      if (!cameraReady && !dissolveActive) {
        if (cameraError) {
          drawStatus(cameraError);

        } else if (millis() - cameraStartTime > 15000) {
          drawStatus("PLEASE CHECK CAMERA PERMISSION");

        } else {
          drawStatus(cameraStatus);
        }

        return;
      }

      updateHolistic();
      updateHappyTrigger();

      if (!holisticLoaded) {
        drawStatus(holisticError || "LOADING MEDIAPIPE...");
        return;
      }

      if (!segmentationReady) {
        drawStatus(holisticError || "INITIALIZING TRACKING...");
        return;
      }

      if (holisticError && !dissolveActive) {
        drawStatus(holisticError);
        return;
      }

      shader(crtShader);

      crtShader.setUniform(
        "tex0",
        dissolveActive ? frozenCamG : liveCamG
      );

      crtShader.setUniform(
        "maskTex",
        dissolveActive ? frozenMaskG : maskG
      );

      crtShader.setUniform("resolution", [width, height]);
      crtShader.setUniform("cameraResolution", [CAM_W, CAM_H]);

      const now = millis() / 1000.0;

      crtShader.setUniform("time", now);
      crtShader.setUniform("segReady", segmentationReady ? 1.0 : 0.0);
      crtShader.setUniform("bgMode", bgMode);
      crtShader.setUniform("mirror", mirror ? 1.0 : 0.0);
      crtShader.setUniform("dissolveActive", dissolveActive ? 1.0 : 0.0);

      const currentDissolveTime = dissolveActive ? now - dissolveStartTime : 0;

      crtShader.setUniform("dissolveTime", currentDissolveTime);

      rect(-width / 2, -height / 2, width, height);

      drawDestroyOverlay();
      renderOverlay();

    } catch (error) {
      resetShader();
      background(0);

      drawStatus("RENDER ERROR: " + (error.message || error));

      console.error(error);
    }
  }

  function windowResized() {
    if (disposed || !sketchCanvas) return;

    const size = getRenderSize();

    resizeCanvas(size.w, size.h);

    sketchCanvas.elt.style.width = "100%";
    sketchCanvas.elt.style.height = "100%";

    if (overlayG) {
      overlayG.resizeCanvas(size.w, size.h);
      overlayG.pixelDensity(1);
    }
  }

  function disposeP2() {
    if (disposed) return;

    disposed = true;
    cameraReady = false;
    holisticLoaded = false;

    window.removeEventListener(
      "keydown",
      handleSketchKeyDown,
      true
    );

    if (cameraStream) {
      for (const track of cameraStream.getTracks()) {
        track.stop();
      }
    }

    cameraStream = null;

    if (cam) {
      cam.pause();
      cam.srcObject = null;
      cam.remove();

      cam = null;
    }

    const frame = holisticFrame;

    if (holistic && typeof holistic.close === "function") {
      try {
        Promise.resolve(holistic.close())
          .catch(() => {})
          .finally(() => frame?.remove());

      } catch (error) {
        frame?.remove();
      }

    } else {
      frame?.remove();
    }

    holistic = null;
    holisticFrame = null;
    holisticInput = null;
    holisticContext = null;
  }

  window.__disposeArtwork = disposeP2;

  window.addEventListener("pagehide", disposeP2);
}