function P_3() {

  let mona, monaShader, sketchCanvas, debugG;
  let video = null, cameraStream = null, faceMesh = null;

  let trackingReady = false;
  let trackingBusy = false;
  let disposed = false;

  let cameraError = "";
  let trackingError = "";
  let imageError = "";

  let debugMode = false;
  let faceCount = 0;
  let frontalFaceCount = 0;
  let facePresent = false;

  let absenceMs = 0;
  let erosionMs = 0;
  let renderErosionMs = 0;

  let lastResultAt = null;
  let lastFrontState = null;
  let lastTrackingAttempt = -1000;
  let lastVideoTime = -1;

  const MOBILE = navigator.maxTouchPoints > 0;
  const MAX_RENDER_SIZE = MOBILE ? 512 : 900;

  const CAM_W = 640;
  const CAM_H = 480;

  const ABSENCE_DELAY = 2.0;
  const TOTAL_DISSOLVE_DURATION = 36.0;
  const DISSOLVE_LAYERS = 12;

  const LAYER_DURATION = TOTAL_DISSOLVE_DURATION / DISSOLVE_LAYERS;
  const IMAGE_HEIGHT_RATIO = 0.88;

  const FACE_YAW_THRESHOLD = 0.22;
  const FACE_DEPTH_THRESHOLD = 0.65;
  const FACE_PITCH_MIN = 0.22;
  const FACE_PITCH_MAX = 0.72;
  const MIN_EYE_DISTANCE = 18;

  const TRACKING_INTERVAL = MOBILE ? 120 : 75;
  const MAX_RESULT_GAP = 1500;

  const FACEMESH_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/";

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
uniform vec2 resolution;
uniform vec2 imageResolution;

uniform float dissolveFrom;
uniform float dissolveTo;
uniform float dissolveProgress;
uniform float dissolveActive;
uniform float fullyDissolved;

varying vec2 vTexCoord;

float rand(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453123);
}

float rand2(vec2 p) {
  return fract(sin(dot(p, vec2(39.3468, 11.1351))) * 24634.6345);
}

vec2 getImageSize() {
  float targetH = resolution.y * ${IMAGE_HEIGHT_RATIO.toFixed(3)};
  float aspect = imageResolution.x / imageResolution.y;
  float targetW = targetH * aspect;
  float maxW = resolution.x * 0.90;

  if (targetW > maxW) {
    targetW = maxW;
    targetH = targetW / aspect;
  }

  return vec2(targetW, targetH);
}

vec2 screenToImageUV(vec2 screenUV) {
  vec2 imageSize = getImageSize();
  vec2 pixel = screenUV * resolution;
  vec2 imageMin = (resolution - imageSize) * 0.5;

  return (pixel - imageMin) / imageSize;
}

bool insideImage(vec2 uv) {
  return uv.x >= 0.0 && uv.x <= 1.0 &&
         uv.y >= 0.0 && uv.y <= 1.0;
}

float edgeDepth(vec2 uv) {
  float dx = min(uv.x, 1.0 - uv.x) * 2.0;
  float dy = min(uv.y, 1.0 - uv.y) * 2.0;
  float d = min(dx, dy);

  vec2 cell1 = floor(uv * vec2(22.0, 30.0));
  vec2 cell2 = floor(uv * vec2(70.0, 95.0));

  float n1 = rand(cell1);
  float n2 = rand2(cell2);

  float protection = smoothstep(0.0, 0.07, d);

  float noise = (n1 - 0.5) * 0.060;

  noise += (n2 - 0.5) * 0.020;
  noise += sin(uv.y * 31.0 + uv.x * 8.0) * 0.009;
  noise += sin(uv.x * 43.0 - uv.y * 7.0) * 0.006;
  noise *= protection;

  return clamp(d + noise, 0.0, 1.0);
}

float luminance(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

float glyphPattern(vec2 local, float seed) {
  vec2 grid = vec2(3.0, 5.0);
  vec2 g = local * grid;
  vec2 id = floor(g);
  vec2 f = fract(g);

  float r = rand(id + seed);

  float insetX = smoothstep(0.08, 0.20, f.x) *
    (1.0 - smoothstep(0.80, 0.94, f.x));

  float insetY = smoothstep(0.08, 0.20, f.y) *
    (1.0 - smoothstep(0.80, 0.94, f.y));

  return insetX * insetY * step(0.42, r);
}

void main() {
  if (fullyDissolved > 0.5) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec2 screenUV = vTexCoord;

  screenUV.y = 1.0 - screenUV.y;

  vec3 backgroundColor = vec3(0.0);

  vec2 uv = screenToImageUV(screenUV);

  if (!insideImage(uv)) {
    gl_FragColor = vec4(backgroundColor, 1.0);
    return;
  }

  vec3 original = texture2D(tex0, uv).rgb;

  if (dissolveFrom <= 0.00001 && dissolveProgress <= 0.00001) {
    gl_FragColor = vec4(original, 1.0);
    return;
  }

  float depth = edgeDepth(uv);

  float previousEdgeSoftness = 0.0025;

  float previousSurvival = dissolveFrom <= 0.00001
    ? 1.0
    : smoothstep(
        dissolveFrom - previousEdgeSoftness,
        dissolveFrom + previousEdgeSoftness,
        depth
      );

  float layerSoftness = 0.006;

  float insideCurrentLayer =
    smoothstep(
      dissolveFrom - layerSoftness,
      dissolveFrom + layerSoftness,
      depth
    ) *
    (
      1.0 -
      smoothstep(
        dissolveTo - layerSoftness,
        dissolveTo + layerSoftness,
        depth
      )
    );

  if (dissolveFrom <= 0.00001) {
    insideCurrentLayer =
      1.0 - smoothstep(
        dissolveTo - layerSoftness,
        dissolveTo + layerSoftness,
        depth
      );
  }

  if (dissolveTo >= 0.99999) {
    insideCurrentLayer = smoothstep(
      dissolveFrom - layerSoftness,
      dissolveFrom + layerSoftness,
      depth
    );
  }

  float currentLayerOpacity = 1.0 - dissolveProgress;

  float imageOpacity = previousSurvival;

  imageOpacity *= mix(
    1.0,
    currentLayerOpacity,
    insideCurrentLayer
  );

  vec3 imageColor = original * imageOpacity;

  if (dissolveActive < 0.5 || insideCurrentLayer < 0.0001) {
    gl_FragColor = vec4(imageColor, 1.0);
    return;
  }

  float fragmentMask = insideCurrentLayer;
  float p = dissolveProgress;

  float stringAppear = clamp(p / 0.25, 0.0, 1.0);

  float stringDisappear = 1.0 - clamp(
    (p - 0.48) / 0.30,
    0.0,
    1.0
  );

  float stringStrength = stringAppear * stringDisappear;

  float particleAppear = clamp(
    (p - 0.38) / 0.28,
    0.0,
    1.0
  );

  float particleDisappear = 1.0 - clamp(
    (p - 0.72) / 0.28,
    0.0,
    1.0
  );

  float particleStrength = particleAppear * particleDisappear;

  float moveProgress = p;

  vec2 centered = uv - 0.5;
  vec2 outwardDirection = normalize(centered + vec2(0.0001));

  vec2 sourceUV = uv;

  sourceUV -= outwardDirection * moveProgress * 0.075;
  sourceUV.y += moveProgress * 0.125;

  vec2 particleCell = floor(uv * vec2(135.0, 175.0));

  float randomA = rand(particleCell);
  float randomB = rand2(particleCell);

  sourceUV.x -= (randomA - 0.5) * moveProgress * 0.055;
  sourceUV.y -= (randomB - 0.5) * moveProgress * 0.035;

  vec3 sourceColor = original;

  if (insideImage(sourceUV)) {
    sourceColor = texture2D(tex0, sourceUV).rgb;
  }

  float sourceLum = luminance(sourceColor);

  float columns = 170.0;
  float rows = 90.0;

  float columnPosition = uv.x * columns;
  float columnID = floor(columnPosition);
  float columnPhase = fract(columnPosition);

  float rowPosition = (uv.y + moveProgress * 0.14) * rows;
  float rowID = floor(rowPosition);
  float rowPhase = fract(rowPosition);

  float columnRandom = rand(
    vec2(
      columnID * 3.17,
      floor(rowID / 5.0) * 7.31
    )
  );

  float columnKeep = step(0.20, columnRandom);

  float glyph = glyphPattern(
    vec2(columnPhase, rowPhase),
    columnID * 11.71 + rowID * 3.17
  );

  glyph *= columnKeep;

  float stringLengthRandom = rand(
    vec2(
      columnID * 5.71,
      floor(rowID / 3.0) * 2.91
    )
  );

  float verticalStringMask = step(
    0.15 + stringLengthRandom * 0.20,
    rand(vec2(columnID * 1.13, rowID * 0.71))
  );

  glyph *= verticalStringMask;

  float dotColumns = 150.0;
  float dotRows = 145.0;

  float dotX = uv.x * dotColumns;
  float dotY = (uv.y + moveProgress * 0.19) * dotRows;

  float dotColumnID = floor(dotX);
  float dotRowID = floor(dotY);

  float dotPhaseX = fract(dotX);
  float dotPhaseY = fract(dotY);

  float dotRandomX = rand(
    vec2(
      dotColumnID * 2.17,
      dotRowID * 5.13
    )
  );

  float dotRandomY = rand2(
    vec2(
      dotColumnID * 7.13,
      dotRowID * 3.71
    )
  );

  float dotCenterX = 0.5 + (dotRandomX - 0.5) * 0.45;
  float dotCenterY = 0.5 + (dotRandomY - 0.5) * 0.45;

  float dotDistance = length(
    vec2(
      dotPhaseX - dotCenterX,
      dotPhaseY - dotCenterY
    )
  );

  float dotMask = 1.0 - smoothstep(
    0.07,
    0.21,
    dotDistance
  );

  float dotKeep = step(
    0.30,
    rand(
      vec2(
        dotColumnID * 9.17,
        dotRowID * 13.71
      )
    )
  );

  dotMask *= dotKeep;

  float particleRandom = rand(
    vec2(
      dotColumnID * 17.31,
      dotRowID * 11.17
    )
  );

  float individualFadeStart = 0.70 + particleRandom * 0.12;

  float individualFade = 1.0 - clamp(
    (p - individualFadeStart) /
    max(1.0 - individualFadeStart, 0.001),
    0.0,
    1.0
  );

  float visibility = mix(
    0.50,
    1.0,
    smoothstep(
      0.02,
      0.55,
      sourceLum
    )
  );

  vec3 stringColor = sourceColor * 1.05;
  vec3 particleColor = sourceColor * 1.08;

  vec3 strings =
    stringColor *
    glyph *
    stringStrength *
    fragmentMask *
    visibility;

  vec3 particles =
    particleColor *
    dotMask *
    particleStrength *
    individualFade *
    fragmentMask *
    visibility;

  vec3 glow = (strings + particles) * 0.045;

  vec3 finalColor =
    backgroundColor +
    imageColor +
    strings +
    particles +
    glow;

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

  async function setup() {
    pixelDensity(1);

    const size = getRenderSize();

    sketchCanvas = createCanvas(size.w, size.h, WEBGL);

    noStroke();
    frameRate(MOBILE ? 24 : 30);

    Object.assign(document.documentElement.style, {
      margin:"0",
      padding:"0",
      overflow:"hidden",
      background:"#000"
    });

    Object.assign(document.body.style, {
      margin:"0",
      padding:"0",
      overflow:"hidden",
      background:"#000",
      touchAction:"none",
      userSelect:"none",
      webkitUserSelect:"none"
    });

    Object.assign(sketchCanvas.elt.style, {
      position:"fixed",
      left:"0",
      top:"0",
      width:"100%",
      height:"100%",
      display:"block",
      outline:"none",
      touchAction:"none"
    });

    sketchCanvas.elt.tabIndex = 0;

    debugG = createGraphics(size.w, size.h);
    debugG.pixelDensity(1);

    monaShader = createShader(vert, frag);

    try {
      mona = await loadImage("mona_lisa.jpg");

      if (!mona || !mona.width || !mona.height) {
        throw new Error("Invalid image");
      }
    } catch (error) {
      imageError = "IMAGE LOAD FAILED";

      console.error(error);
    }

    if (disposed) return;

    startCamera();
    loadFaceMesh();

    window.addEventListener("keydown", handleKeyboard, true);

    document.addEventListener("visibilitychange", () => {
      resetAbsence();
    });
  }

  function getRenderSize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);

    const scaleFactor = Math.min(
      1,
      MAX_RENDER_SIZE / Math.max(w, h)
    );

    return {
      w:Math.max(1, Math.round(w * scaleFactor)),
      h:Math.max(1, Math.round(h * scaleFactor))
    };
  }

  async function startCamera() {
    if (disposed) return;

    cameraError = "";

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("CAMERA UNAVAILABLE");
      }

      const policy = document.permissionsPolicy || document.featurePolicy;

      if (policy?.allowsFeature && !policy.allowsFeature("camera")) {
        throw new Error("CAMERA BLOCKED BY IFRAME");
      }

      cameraStream = await navigator.mediaDevices.getUserMedia({
        video:{
          width:{ideal:CAM_W},
          height:{ideal:CAM_H},
          facingMode:{ideal:"user"}
        },
        audio:false
      });

      if (disposed) {
        cameraStream.getTracks().forEach(track => track.stop());
        return;
      }

      video = document.createElement("video");

      video.autoplay = true;
      video.muted = true;
      video.playsInline = true;

      video.setAttribute("playsinline", "");
      video.setAttribute("webkit-playsinline", "");

      Object.assign(video.style, {
        position:"fixed",
        left:"0",
        top:"0",
        width:"1px",
        height:"1px",
        opacity:"0",
        pointerEvents:"none"
      });

      document.body.appendChild(video);

      video.srcObject = cameraStream;

      await video.play();

      if (disposed) return;

      for (const track of cameraStream.getVideoTracks()) {
        track.addEventListener("ended", () => {
          cameraError = "CAMERA DISCONNECTED";
          resetAbsence();
        });

        track.addEventListener("mute", () => {
          resetAbsence();
        });
      }

      cameraError = "";

      resetAbsence();
    } catch (error) {
      if (disposed) return;

      cameraError = error.message || "CAMERA ACCESS FAILED";

      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }

      resetAbsence();

      console.error("P_3 Camera:", error);
    }
  }

  let faceMeshFrame = null;

function loadExternalScript(src, globalName) {
  return new Promise((resolve, reject) => {
    if (faceMeshFrame) faceMeshFrame.remove();

    faceMeshFrame = document.createElement("iframe");

    Object.assign(faceMeshFrame.style, {
      position:"fixed",
      left:"0",
      top:"0",
      width:"1px",
      height:"1px",
      opacity:"0",
      pointerEvents:"none",
      border:"none"
    });

    faceMeshFrame.onload = () => {
      const win = faceMeshFrame.contentWindow;
      const doc = win.document;

      const script = doc.createElement("script");

      script.src = src;
      script.crossOrigin = "anonymous";

      script.onload = () => {
        const constructor = win[globalName];

        if (typeof constructor === "function") {
          resolve(constructor);
        } else {
          reject(new Error(globalName + " unavailable"));
        }
      };

      script.onerror = () => {
        reject(new Error("Could not load " + globalName));
      };

      doc.head.appendChild(script);
    };

    faceMeshFrame.srcdoc = "<!doctype html><html><head></head><body></body></html>";

    document.body.appendChild(faceMeshFrame);
  });
}

async function loadFaceMesh() {
  try {
    const FaceMeshClass = await loadExternalScript(
      FACEMESH_BASE + "face_mesh.js",
      "FaceMesh"
    );

    if (disposed) {
      faceMeshFrame?.remove();
      return;
    }

    const win = faceMeshFrame.contentWindow;

    faceMesh = new FaceMeshClass(
      Object.assign(new win.Object(), {
        locateFile:file => FACEMESH_BASE + file
      })
    );

    faceMesh.setOptions(
      Object.assign(new win.Object(), {
        maxNumFaces:MOBILE ? 2 : 3,
        refineLandmarks:false,
        minDetectionConfidence:0.60,
        minTrackingConfidence:0.60
      })
    );

    faceMesh.onResults(onFaceMeshResults);

    trackingReady = true;
    trackingError = "";
  } catch (error) {
    trackingReady = false;
    trackingError = "FACEMESH: " + error.message;

    resetAbsence();

    console.error("P_3 FaceMesh:", error);
  }
}

  async function loadFaceMesh() {
    try {
      await loadExternalScript(
        FACEMESH_BASE + "face_mesh.js",
        "FaceMesh"
      );

      if (disposed) return;

      faceMesh = new window.FaceMesh({
        locateFile:file => FACEMESH_BASE + file
      });

      faceMesh.setOptions({
        maxNumFaces:MOBILE ? 2 : 3,
        refineLandmarks:false,
        minDetectionConfidence:0.60,
        minTrackingConfidence:0.60
      });

      faceMesh.onResults(onFaceMeshResults);

      trackingReady = true;
      trackingError = "";
    } catch (error) {
      trackingReady = false;
      trackingError = "FACEMESH LOAD FAILED";

      resetAbsence();

      console.error("P_3 FaceMesh:", error);
    }
  }

  function isFrontalFace(landmarks) {
    if (!landmarks || landmarks.length < 455) return false;

    const w = video?.videoWidth || CAM_W;
    const h = video?.videoHeight || CAM_H;

    const leftEye = landmarks[33];
    const rightEye = landmarks[263];
    const nose = landmarks[1];
    const chin = landmarks[152];

    if (!leftEye || !rightEye || !nose || !chin) return false;

    const lx = leftEye.x * w;
    const ly = leftEye.y * h;

    const rx = rightEye.x * w;
    const ry = rightEye.y * h;

    const nx = nose.x * w;
    const ny = nose.y * h;

    const cx = chin.x * w;
    const cy = chin.y * h;

    const eyeDX = rx - lx;
    const eyeDY = ry - ly;

    const eyeDistance = Math.hypot(eyeDX, eyeDY);

    if (!Number.isFinite(eyeDistance) || eyeDistance < MIN_EYE_DISTANCE) {
      return false;
    }

    const horizontalX = eyeDX / eyeDistance;
    const horizontalY = eyeDY / eyeDistance;

    let verticalX = -horizontalY;
    let verticalY = horizontalX;

    const eyeCenterX = (lx + rx) * 0.5;
    const eyeCenterY = (ly + ry) * 0.5;

    const noseDX = nx - eyeCenterX;
    const noseDY = ny - eyeCenterY;

    const chinDX = cx - eyeCenterX;
    const chinDY = cy - eyeCenterY;

    if (chinDX * verticalX + chinDY * verticalY < 0) {
      verticalX *= -1;
      verticalY *= -1;
    }

    const yawRatio = Math.abs(
      noseDX * horizontalX +
      noseDY * horizontalY
    ) / eyeDistance;

    const depthRatio = Math.abs(
      (rightEye.z - leftEye.z) * w
    ) / eyeDistance;

    const noseHeight =
      noseDX * verticalX +
      noseDY * verticalY;

    const chinHeight =
      chinDX * verticalX +
      chinDY * verticalY;

    if (chinHeight < 1) return false;

    const pitchRatio = noseHeight / chinHeight;

    if (!Number.isFinite(yawRatio) ||
        !Number.isFinite(depthRatio) ||
        !Number.isFinite(pitchRatio)) {
      return false;
    }

    const yawValid = yawRatio <= FACE_YAW_THRESHOLD;
    const depthValid = depthRatio <= FACE_DEPTH_THRESHOLD;

    const pitchValid =
      pitchRatio >= FACE_PITCH_MIN &&
      pitchRatio <= FACE_PITCH_MAX;

    return yawValid && depthValid && pitchValid;
  }

  function cameraAvailable() {
    if (!video || !cameraStream) return false;
    if (video.readyState < 2 || video.paused || video.ended) return false;
    if (document.visibilityState === "hidden") return false;

    return cameraStream.getVideoTracks().some(track =>
      track.readyState === "live" &&
      track.enabled &&
      !track.muted
    );
  }

  function onFaceMeshResults(results) {
    if (disposed) return;

    if (!cameraAvailable()) {
      resetAbsence();
      return;
    }

    const faces = results?.multiFaceLandmarks || [];

    faceCount = faces.length;

    frontalFaceCount = faces.filter(
      landmarks => isFrontalFace(landmarks)
    ).length;

    facePresent = frontalFaceCount > 0;

    trackingError = "";

    updateAbsenceState(facePresent);
  }

  function resetAbsence() {
    absenceMs = 0;

    lastResultAt = null;
    lastFrontState = null;

    faceCount = 0;
    frontalFaceCount = 0;
    facePresent = false;
  }

  function updateAbsenceState(detected) {
    const now = performance.now();

    const previousTime = lastResultAt;
    const previousState = lastFrontState;

    lastResultAt = now;
    lastFrontState = detected;

    if (detected) {
      absenceMs = 0;
      return;
    }

    if (previousTime === null || previousState !== false) {
      absenceMs = 0;
      return;
    }

    const dt = now - previousTime;

    if (dt <= 0 || dt > MAX_RESULT_GAP) {
      absenceMs = 0;
      return;
    }

    const delayMs = ABSENCE_DELAY * 1000;

    const previousEffective = Math.max(
      0,
      absenceMs - delayMs
    );

    absenceMs += dt;

    const currentEffective = Math.max(
      0,
      absenceMs - delayMs
    );

    const additionalErosion =
      currentEffective - previousEffective;

    erosionMs = Math.min(
      TOTAL_DISSOLVE_DURATION * 1000,
      erosionMs + additionalErosion
    );
  }

  async function updateFaceMesh() {
    if (disposed || !trackingReady || !faceMesh) return;
    if (trackingBusy) return;
    if (!cameraAvailable()) return;

    const now = performance.now();

    const interval = trackingError ? 1000 : TRACKING_INTERVAL;

    if (now - lastTrackingAttempt < interval) return;
    if (video.currentTime === lastVideoTime) return;

    lastTrackingAttempt = now;
    lastVideoTime = video.currentTime;

    trackingBusy = true;

    try {
      await faceMesh.send({
        image:video
      });
    } catch (error) {
      if (!disposed) {
        trackingError = "FACE TRACKING FAILED";

        resetAbsence();

        console.error("P_3 Tracking:", error);
      }
    } finally {
      trackingBusy = false;

      if (disposed) closeFaceMesh();
    }
  }

  function updateTrackingValidity() {
    if (!cameraAvailable()) {
      resetAbsence();
      return;
    }

    if (lastResultAt !== null &&
        performance.now() - lastResultAt > MAX_RESULT_GAP) {
      resetAbsence();
    }
  }

  function updateRenderErosion() {
    const dt = Math.min(
      Math.max(deltaTime || 0, 0),
      100
    );

    const remaining = Math.max(
      0,
      erosionMs - renderErosionMs
    );

    renderErosionMs += Math.min(
      remaining,
      dt * 1.5
    );

    renderErosionMs = Math.min(
      renderErosionMs,
      TOTAL_DISSOLVE_DURATION * 1000
    );
  }

  function getDissolveState() {
    const totalMs = TOTAL_DISSOLVE_DURATION * 1000;
    const layerMs = LAYER_DURATION * 1000;

    const amount = constrain(
      renderErosionMs / totalMs,
      0,
      1
    );

    if (amount >= 1) {
      return {
        from:1,
        to:1,
        progress:1,
        active:false,
        finished:true,
        amount:1
      };
    }

    const layer = Math.min(
      DISSOLVE_LAYERS - 1,
      Math.floor(renderErosionMs / layerMs)
    );

    const layerStart = layer * layerMs;

    const progress = constrain(
      (renderErosionMs - layerStart) / layerMs,
      0,
      1
    );

    return {
      from:layer / DISSOLVE_LAYERS,
      to:(layer + 1) / DISSOLVE_LAYERS,
      progress,
      active:progress > 0.00001,
      finished:false,
      amount
    };
  }

  function draw() {
    background(0);

    if (disposed) return;

    updateTrackingValidity();
    updateFaceMesh();
    updateRenderErosion();

    if (!mona || !monaShader) {
      drawDebug(null, true);
      return;
    }

    const state = getDissolveState();

    if (!state.finished) {
      shader(monaShader);

      monaShader.setUniform("tex0", mona);

      monaShader.setUniform(
        "resolution",
        [width, height]
      );

      monaShader.setUniform(
        "imageResolution",
        [mona.width, mona.height]
      );

      monaShader.setUniform(
        "dissolveFrom",
        state.from
      );

      monaShader.setUniform(
        "dissolveTo",
        state.to
      );

      monaShader.setUniform(
        "dissolveProgress",
        state.progress
      );

      monaShader.setUniform(
        "dissolveActive",
        state.active ? 1.0 : 0.0
      );

      monaShader.setUniform(
        "fullyDissolved",
        state.finished ? 1.0 : 0.0
      );

      rect(-width / 2, -height / 2, width, height);

      resetShader();
    }

    if (debugMode) drawDebug(state);
  }

  function getTrackingStatus() {
    if (cameraError) return cameraError;
    if (trackingError) return trackingError;

    if (!cameraAvailable()) {
      return "WAITING FOR CAMERA";
    }

    if (!trackingReady) {
      return "LOADING FACE MESH";
    }

    if (lastResultAt === null) {
      return "WAITING FOR TRACKING";
    }

    if (facePresent) {
      return "FRONTAL FACE DETECTED";
    }

    if (absenceMs < ABSENCE_DELAY * 1000) {
      return "ABSENCE DELAY";
    }

    if (erosionMs >= TOTAL_DISSOLVE_DURATION * 1000) {
      return "FULLY DISSOLVED";
    }

    return "DISSOLVING";
  }

  function drawDebug(state, imageOnly = false) {
    if (!debugG) return;

    const g = debugG;

    g.clear();

    g.push();
    g.noStroke();

    if (imageOnly) {
      g.fill(255);
      g.textFont("monospace");
      g.textSize(13);
      g.textAlign(CENTER, CENTER);

      g.text(
        imageError || "LOADING IMAGE...",
        g.width / 2,
        g.height / 2
      );
    } else {
      const fontSize = Math.max(
        10,
        Math.min(14, g.width * 0.025)
      );

      const panelWidth = Math.min(
        g.width - 20,
        360
      );

      g.fill(0, 215);
      g.rect(10, 10, panelWidth, 205);

      g.fill(255);
      g.textFont("monospace");
      g.textSize(fontSize);
      g.textAlign(LEFT, TOP);
      g.textLeading(fontSize * 1.5);

      const lines = [
        "MONA LISA / ABSENCE EROSION",
        "",
        "FACES: " + faceCount,
        "FRONTAL: " + frontalFaceCount,
        "ABSENCE: " + (absenceMs / 1000).toFixed(1) + "s",
        "EROSION: " + ((state?.amount || 0) * 100).toFixed(1) + "%",
        "STATE: " + getTrackingStatus(),
        "",
        "SPACE test / R reset / D debug"
      ];

      g.text(
        lines.join("\n"),
        20,
        20,
        panelWidth - 20,
        190
      );
    }

    g.pop();

    resetShader();

    const gl = drawingContext;
    const depthEnabled = gl.isEnabled(gl.DEPTH_TEST);

    gl.disable(gl.DEPTH_TEST);

    push();

    noTint();
    imageMode(CORNER);

    image(
      g,
      -width / 2,
      -height / 2,
      width,
      height
    );

    pop();

    if (depthEnabled) {
      gl.enable(gl.DEPTH_TEST);
    }
  }

  function resetArtwork() {
    erosionMs = 0;
    renderErosionMs = 0;

    resetAbsence();
  }

  function manualDissolve() {
    erosionMs = Math.min(
      TOTAL_DISSOLVE_DURATION * 1000,
      erosionMs + LAYER_DURATION * 1000
    );
  }

  function handleKeyboard(event) {
    if (event.repeat || disposed) return;

    const code = event.code;
    const pressed = String(event.key || "").toLowerCase();

    if (code === "Space" || pressed === " ") {
      event.preventDefault();

      manualDissolve();
    }

    if (code === "KeyR" || pressed === "r") {
      event.preventDefault();

      resetArtwork();
    }

    if (code === "KeyD" || pressed === "d") {
      event.preventDefault();

      debugMode = !debugMode;
    }
  }

  function windowResized() {
    if (!sketchCanvas) return;

    const size = getRenderSize();

    resizeCanvas(size.w, size.h);

    if (debugG) {
      debugG.resizeCanvas(size.w, size.h);
      debugG.pixelDensity(1);
    }
  }

  function closeFaceMesh() {
  const instance = faceMesh;
  const frame = faceMeshFrame;

  faceMesh = null;
  faceMeshFrame = null;

  if (!instance) {
    frame?.remove();
    return;
  }

  try {
    Promise.resolve(instance.close())
      .catch(() => {})
      .finally(() => frame?.remove());
  } catch (error) {
    frame?.remove();
	}
  }

  function disposeArtwork() {
    if (disposed) return;

    disposed = true;
    trackingReady = false;

    window.removeEventListener(
      "keydown",
      handleKeyboard,
      true
    );

    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());

      cameraStream = null;
    }

    if (video) {
      video.pause();
      video.srcObject = null;
      video.remove();

      video = null;
    }

    if (!trackingBusy) closeFaceMesh();

    resetAbsence();
  }

  window.__disposeArtwork = disposeArtwork;

  window.addEventListener(
    "pagehide",
    disposeArtwork
  );

}