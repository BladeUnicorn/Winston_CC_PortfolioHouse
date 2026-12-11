function P_3() {
  let mona, shaderProgram, sketchCanvas;
  let video, cameraStream;
  let trackingFrame, trackingCanvas, trackingContext;
  let faceMesh;

  let trackingReady = false;
  let trackingBusy = false;
  let disposed = false;
  let imageReady = false;

  let cameraError = "";
  let trackingError = "";

  let faceCount = 0;
  let frontalFaceCount = 0;
  let lastResultTime = -Infinity;
  let lastTrackingTime = -Infinity;
  let lastVideoTime = -1;

  let absenceTime = 0;
  let dissolveTime = 0;
  let debugMode = false;

  const ABSENCE_DELAY = 0.5;
  const TOTAL_DISSOLVE_DURATION = 12;
  const DISSOLVE_LAYERS = 12;

  const TRACKING_INTERVAL = 80;
  const MAX_RESULT_GAP = 2000;

  const FACE_YAW_THRESHOLD = 0.25;
  const FACE_DEPTH_THRESHOLD = 0.75;
  const FACE_PITCH_MIN = 0.18;
  const FACE_PITCH_MAX = 0.78;

  const CAM_W = 640;
  const CAM_H = 480;

  const MOBILE = navigator.maxTouchPoints > 0;
  const MAX_RENDER_SIZE = MOBILE ? 512 : 900;

  const FACEMESH_BASE =
    "https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4.1633559619/";

  const vert = `
    precision highp float;

    attribute vec3 aPosition;
    attribute vec2 aTexCoord;

    varying vec2 vTexCoord;

    void main() {
      vTexCoord = aTexCoord;
      gl_Position = vec4(aPosition.xy * 2.0 - 1.0, 0.0, 1.0);
    }
  `;

  const frag = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
    #else
      precision mediump float;
    #endif

    varying vec2 vTexCoord;

    uniform sampler2D uImage;
    uniform vec2 uResolution;
    uniform vec2 uImageSize;
    uniform float uTime;
    uniform float uDissolve;
    uniform float uLayers;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);

      vec2 u = f * f * (3.0 - 2.0 * f);

      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    float glyph(vec2 uv, float seed) {
      vec2 cell = floor(uv * vec2(4.0, 6.0));

      float value = hash(cell + seed * 19.0);

      vec2 local = fract(uv * vec2(4.0, 6.0));

      float pixel = step(0.42, value);

      pixel *= step(0.12, local.x);
      pixel *= step(local.x, 0.88);
      pixel *= step(0.12, local.y);
      pixel *= step(local.y, 0.88);

      return pixel;
    }

    void main() {
      vec2 uv = vTexCoord;
      uv.y = 1.0 - uv.y;

      if (uDissolve >= 0.99999) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
      }

      vec2 p = uv * 2.0 - 1.0;

      p *= 1.0 + 0.035 * dot(p, p);

      uv = p * 0.5 + 0.5;

      float screenAspect = uResolution.x / uResolution.y;
      float imageAspect = uImageSize.x / uImageSize.y;

      vec2 imageUV = uv - 0.5;

      imageUV.y /= 0.88;
      imageUV.x *= screenAspect / (imageAspect * 0.88);

      imageUV += 0.5;

      if (
        imageUV.x < 0.0 ||
        imageUV.x > 1.0 ||
        imageUV.y < 0.0 ||
        imageUV.y > 1.0
      ) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
      }

      vec2 aberration = vec2(0.0015, 0.0);

      vec3 imageColor;

      imageColor.r = texture2D(uImage, imageUV + aberration).r;
      imageColor.g = texture2D(uImage, imageUV).g;
      imageColor.b = texture2D(uImage, imageUV - aberration).b;

      float edgeDepth = min(
        min(imageUV.x, 1.0 - imageUV.x),
        min(imageUV.y, 1.0 - imageUV.y)
      ) * 2.0;

      edgeDepth += (noise(imageUV * 22.0) - 0.5) * 0.18;
      edgeDepth += (noise(imageUV * 85.0) - 0.5) * 0.045;

      edgeDepth = clamp(edgeDepth, 0.0, 1.0);

      float layerValue = uDissolve * uLayers;
      float layerIndex = floor(layerValue);
      float progress = fract(layerValue);

      float fromDepth = layerIndex / uLayers;
      float toDepth = (layerIndex + 1.0) / uLayers;

      float previousSurvival = smoothstep(
        fromDepth - 0.0025,
        fromDepth + 0.0025,
        edgeDepth
      );

      float currentLayer =
        smoothstep(fromDepth - 0.006, fromDepth + 0.006, edgeDepth) *
        (1.0 - smoothstep(toDepth - 0.006, toDepth + 0.006, edgeDepth));

      float imageOpacity = previousSurvival *
        mix(1.0, 1.0 - progress, currentLayer);

      if (uDissolve <= 0.00001) {
        imageOpacity = 1.0;
        currentLayer = 0.0;
      }

      vec3 color = imageColor * imageOpacity;

      vec2 characterGrid = imageUV * vec2(76.0, 110.0);

      float column = floor(characterGrid.x);

      characterGrid.y += uTime *
        (1.5 + hash(vec2(column, 3.0)) * 4.0);

      vec2 characterID = floor(characterGrid);
      vec2 characterUV = fract(characterGrid);

      float seed = hash(
        characterID + floor(uTime * 6.0)
      );

      float character = glyph(characterUV, seed);

      float characterFade =
        smoothstep(0.0, 0.20, progress) *
        (1.0 - smoothstep(0.55, 0.95, progress));

      float stringMask = step(
        0.35,
        hash(vec2(column, layerIndex))
      );

      float characterAmount =
        character *
        characterFade *
        currentLayer *
        stringMask;

      float brightness = dot(
        imageColor,
        vec3(0.299, 0.587, 0.114)
      );

      color += vec3(0.45, 0.85, 0.62) *
        characterAmount *
        (0.35 + brightness);

      vec2 particleGrid = imageUV * vec2(160.0, 220.0);

      vec2 particleID = floor(particleGrid);
      vec2 particleUV = fract(particleGrid);

      vec2 particleOffset = vec2(
        hash(particleID),
        hash(particleID + 23.0)
      );

      float particle = 1.0 - smoothstep(
        0.05,
        0.22,
        length(particleUV - particleOffset)
      );

      float particleFade =
        smoothstep(0.45, 0.75, progress) *
        (1.0 - smoothstep(0.85, 1.0, progress));

      color += vec3(0.65, 0.9, 0.75) *
        particle *
        particleFade *
        currentLayer;

      float scanline =
        0.87 + 0.13 * sin(uv.y * uResolution.y * 3.14159);

      float flicker = 0.97 + 0.03 * sin(uTime * 37.0);

      float grain = hash(
        uv * uResolution + floor(uTime * 24.0)
      ) - 0.5;

      float vignette = 1.0 -
        smoothstep(0.25, 0.85, length(uv - 0.5)) * 0.45;

      color *= scanline * flicker * vignette;

      color += grain * 0.035 *
        clamp(imageOpacity + currentLayer, 0.0, 1.0);

      gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    }
  `;

  function getRenderSize() {
    const w = Math.max(1, windowWidth);
    const h = Math.max(1, windowHeight);
    const scale = Math.min(1, MAX_RENDER_SIZE / Math.max(w, h));

    return {
      w:Math.max(1, Math.round(w * scale)),
      h:Math.max(1, Math.round(h * scale))
    };
  }

  function setup() {
    pixelDensity(1);

    const size = getRenderSize();

    sketchCanvas = createCanvas(size.w, size.h, WEBGL);

    noStroke();
    frameRate(MOBILE ? 24 : 30);

    document.documentElement.style.margin = "0";
    document.documentElement.style.background = "#000";
    document.body.style.margin = "0";
    document.body.style.overflow = "hidden";
    document.body.style.background = "#000";

    Object.assign(sketchCanvas.elt.style, {
      display:"block",
      width:"100vw",
      height:"100vh",
      position:"fixed",
      inset:"0"
    });

    shaderProgram = createShader(vert, frag);

    loadImage(
      "mona_lisa.jpg",
      img => {
        if (disposed) return;

        mona = img;
        imageReady = true;
      },
      error => {
        trackingError = "IMAGE LOAD FAILED";

        console.error(error);
      }
    );

    createDebugUI();

    initCamera();
    initTracking();

    window.addEventListener("keydown", handleKey);
    document.addEventListener("visibilitychange", handleVisibility);

    window.__disposeArtwork = disposeArtwork;
  }

  async function initCamera() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera API unavailable");
      }

      cameraStream = await navigator.mediaDevices.getUserMedia({
        video:{
          facingMode:"user",
          width:{ideal:CAM_W},
          height:{ideal:CAM_H}
        },
        audio:false
      });

      if (disposed) {
        cameraStream.getTracks().forEach(t => t.stop());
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
        width:"1px",
        height:"1px",
        left:"0",
        top:"0",
        opacity:"0.01",
        pointerEvents:"none"
      });

      document.body.appendChild(video);

      video.srcObject = cameraStream;

      await video.play();

      cameraError = "";

      for (const track of cameraStream.getVideoTracks()) {
        track.addEventListener("ended", resetTrackingState);
        track.addEventListener("mute", resetTrackingState);
      }

    } catch (error) {
      cameraError = error.message || String(error);

      console.error("P_3 camera:", error);
    }
  }

  function createTrackingFrame() {
    return new Promise((resolve, reject) => {
      trackingFrame = document.createElement("iframe");

      Object.assign(trackingFrame.style, {
        position:"fixed",
        width:"1px",
        height:"1px",
        left:"-10px",
        top:"-10px",
        opacity:"0",
        pointerEvents:"none",
        border:"0"
      });

      const timeout = setTimeout(() => {
        reject(new Error("FaceMesh loading timeout"));
      }, 30000);

      trackingFrame.onload = () => {
        if (disposed) {
          clearTimeout(timeout);
          reject(new Error("Artwork disposed"));
          return;
        }

        try {
          const win = trackingFrame.contentWindow;
          const doc = trackingFrame.contentDocument;

          const script = doc.createElement("script");

          script.src = FACEMESH_BASE + "face_mesh.js";

          script.onload = () => {
            clearTimeout(timeout);
            resolve(win);
          };

          script.onerror = () => {
            clearTimeout(timeout);
            reject(new Error("FaceMesh script load failed"));
          };

          doc.head.appendChild(script);

        } catch (error) {
          clearTimeout(timeout);
          reject(error);
        }
      };

      trackingFrame.srcdoc =
        "<!DOCTYPE html><html><head></head><body></body></html>";

      document.body.appendChild(trackingFrame);
    });
  }

  async function initTracking() {
    try {
      const win = await createTrackingFrame();

      if (disposed) return;

      if (!win.FaceMesh) {
        throw new Error("FaceMesh constructor unavailable");
      }

      trackingCanvas = win.document.createElement("canvas");

      trackingCanvas.width = CAM_W;
      trackingCanvas.height = CAM_H;

      trackingContext = trackingCanvas.getContext("2d", {
        willReadFrequently:true
      });

      const config = new win.Object();

      config.locateFile = file => FACEMESH_BASE + file;

      faceMesh = new win.FaceMesh(config);

      const options = new win.Object();

      options.maxNumFaces = 2;
      options.refineLandmarks = false;
      options.minDetectionConfidence = 0.45;
      options.minTrackingConfidence = 0.45;

      faceMesh.setOptions(options);

      faceMesh.onResults(onTrackingResults);

      if (faceMesh.initialize) {
        await faceMesh.initialize();
      }

      if (disposed) return;

      trackingReady = true;
      trackingError = "";

    } catch (error) {
      trackingError = error.message || String(error);

      console.error("P_3 FaceMesh:", error);
    }
  }

  function cameraAvailable() {
    if (!video || !cameraStream) return false;

    if (
      video.readyState < 2 ||
      video.paused ||
      video.ended ||
      document.hidden
    ) return false;

    return cameraStream.getVideoTracks().some(track =>
      track.readyState === "live" &&
      track.enabled &&
      !track.muted
    );
  }

  function isFrontalFace(landmarks) {
    if (!landmarks || landmarks.length < 468) return false;

    const leftEye = landmarks[33];
    const rightEye = landmarks[263];
    const nose = landmarks[1];
    const chin = landmarks[152];

    const lx = leftEye.x * CAM_W;
    const ly = leftEye.y * CAM_H;

    const rx = rightEye.x * CAM_W;
    const ry = rightEye.y * CAM_H;

    const eyeX = rx - lx;
    const eyeY = ry - ly;

    const eyeDistance = Math.hypot(eyeX, eyeY);

    if (eyeDistance < 12) return false;

    const midX = (lx + rx) / 2;
    const midY = (ly + ry) / 2;

    const axisX = eyeX / eyeDistance;
    const axisY = eyeY / eyeDistance;

    let downX = -axisY;
    let downY = axisX;

    const chinX = chin.x * CAM_W - midX;
    const chinY = chin.y * CAM_H - midY;

    if (chinX * downX + chinY * downY < 0) {
      downX *= -1;
      downY *= -1;
    }

    const noseX = nose.x * CAM_W - midX;
    const noseY = nose.y * CAM_H - midY;

    const yawRatio = Math.abs(
      noseX * axisX + noseY * axisY
    ) / eyeDistance;

    const depthRatio = Math.abs(
      leftEye.z - rightEye.z
    ) * CAM_W / eyeDistance;

    const chinDepth =
      chinX * downX + chinY * downY;

    const noseDepth =
      noseX * downX + noseY * downY;

    const pitchRatio =
      noseDepth / Math.max(1, chinDepth);

    return yawRatio <= FACE_YAW_THRESHOLD &&
      depthRatio <= FACE_DEPTH_THRESHOLD &&
      pitchRatio >= FACE_PITCH_MIN &&
      pitchRatio <= FACE_PITCH_MAX;
  }

  function onTrackingResults(results) {
    if (disposed) return;

    const faces = results.multiFaceLandmarks || [];

    faceCount = faces.length;
    frontalFaceCount = 0;

    for (const landmarks of faces) {
      if (isFrontalFace(landmarks)) {
        frontalFaceCount++;
      }
    }

    lastResultTime = performance.now();

    if (frontalFaceCount > 0) {
      absenceTime = 0;
    }
  }

  async function updateTracking() {
    if (
      disposed ||
      !trackingReady ||
      trackingBusy ||
      !cameraAvailable()
    ) return;

    const now = performance.now();

    if (now - lastTrackingTime < TRACKING_INTERVAL) return;
    if (video.currentTime === lastVideoTime) return;

    lastTrackingTime = now;
    lastVideoTime = video.currentTime;

    trackingBusy = true;

    try {
      trackingContext.drawImage(
        video,
        0,
        0,
        CAM_W,
        CAM_H
      );

      const win = trackingFrame.contentWindow;

      const input = new win.Object();

      input.image = trackingCanvas;

      await faceMesh.send(input);

      trackingError = "";

    } catch (error) {
      trackingError = error.message || String(error);

      resetTrackingState();

      console.error("P_3 tracking:", error);

    } finally {
      trackingBusy = false;
    }
  }

  function resetTrackingState() {
    faceCount = 0;
    frontalFaceCount = 0;

    absenceTime = 0;
    lastResultTime = -Infinity;
  }

  function handleVisibility() {
    resetTrackingState();

    if (!document.hidden && video) {
      video.play().catch(() => {});
    }
  }

  function updateDissolve() {
    if (!imageReady) return;

    const valid = trackingReady &&
      cameraAvailable() &&
      !trackingError &&
      performance.now() - lastResultTime <= MAX_RESULT_GAP;

    if (!valid) {
      absenceTime = 0;
      return;
    }

    if (frontalFaceCount > 0) {
      absenceTime = 0;
      return;
    }

    const dt = Math.min(deltaTime / 1000, 0.15);

    const previousAbsence = absenceTime;

    absenceTime += dt;

    const activeTime =
      Math.max(0, absenceTime - ABSENCE_DELAY) -
      Math.max(0, previousAbsence - ABSENCE_DELAY);

    dissolveTime = Math.min(
      TOTAL_DISSOLVE_DURATION,
      dissolveTime + activeTime
    );
  }

  let debugPanel;

  function createDebugUI() {
    debugPanel = document.createElement("div");

    Object.assign(debugPanel.style, {
      position:"fixed",
      top:"12px",
      left:"12px",
      padding:"12px",
      background:"rgba(0,0,0,.8)",
      color:"#7dff9b",
      font:"13px monospace",
      whiteSpace:"pre-line",
      pointerEvents:"none",
      zIndex:"9999",
      display:"none"
    });

    document.body.appendChild(debugPanel);
  }

  function updateDebugUI() {
    if (!debugPanel) return;

    debugPanel.style.display =
      debugMode ? "block" : "none";

    if (!debugMode) return;

    const resultValid =
      performance.now() - lastResultTime <= MAX_RESULT_GAP;

    const status = cameraError
      ? "CAMERA ERROR"
      : trackingError
        ? "TRACKING ERROR"
        : !trackingReady
          ? "LOADING TRACKER"
          : !resultValid
            ? "WAITING FOR RESULT"
            : frontalFaceCount > 0
              ? "FRONTAL FACE — PAUSED"
              : absenceTime < ABSENCE_DELAY
                ? "ABSENCE DELAY"
                : "DISSOLVING";

    debugPanel.textContent = [
      "P_3 — MONA LISA",
      "STATUS: " + status,
      "CAMERA: " + (cameraAvailable() ? "ACTIVE" : "INACTIVE"),
      "TRACKER: " + (trackingReady ? "READY" : "LOADING"),
      "FACES: " + faceCount,
      "FRONTAL FACES: " + frontalFaceCount,
      "ABSENCE: " + absenceTime.toFixed(2) + "s",
      "DISSOLVE: " +
        (dissolveTime / TOTAL_DISSOLVE_DURATION * 100).toFixed(1) + "%",
      cameraError,
      trackingError
    ].filter(Boolean).join("\n");
  }

  function draw() {
    background(0);

    updateTracking();
    updateDissolve();

    if (imageReady && shaderProgram) {
      shader(shaderProgram);

      shaderProgram.setUniform("uImage", mona);

      shaderProgram.setUniform(
        "uResolution",
        [width, height]
      );

      shaderProgram.setUniform(
        "uImageSize",
        [mona.width, mona.height]
      );

      shaderProgram.setUniform(
        "uTime",
        millis() / 1000
      );

      shaderProgram.setUniform(
        "uDissolve",
        dissolveTime / TOTAL_DISSOLVE_DURATION
      );

      shaderProgram.setUniform(
        "uLayers",
        DISSOLVE_LAYERS
      );

      beginShape(TRIANGLE_STRIP);

      vertex(0, 0, 0, 0, 0);
      vertex(1, 0, 0, 1, 0);
      vertex(0, 1, 0, 0, 1);
      vertex(1, 1, 0, 1, 1);

      endShape();

      resetShader();
    }

    updateDebugUI();
  }

  function handleKey(event) {
    const key = event.key.toLowerCase();

    if (key === "d") {
      debugMode = !debugMode;
    }

    if (key === "r") {
      dissolveTime = 0;
      absenceTime = 0;
    }

    if (event.code === "Space" && !event.repeat) {
      event.preventDefault();

      dissolveTime = Math.min(
        TOTAL_DISSOLVE_DURATION,
        dissolveTime +
          TOTAL_DISSOLVE_DURATION / DISSOLVE_LAYERS
      );
    }
  }

  function mousePressed() {
    if (video && video.paused) {
      video.play().catch(() => {});
    }

    if (cameraError) {
      if (cameraStream) {
        cameraStream.getTracks().forEach(t => t.stop());
      }

      video?.remove();

      cameraStream = null;
      video = null;

      cameraError = "";

      initCamera();
    }
  }

  function windowResized() {
    const size = getRenderSize();

    resizeCanvas(size.w, size.h);
  }

  function disposeArtwork() {
    if (disposed) return;

    disposed = true;
    trackingReady = false;

    window.removeEventListener("keydown", handleKey);

    document.removeEventListener(
      "visibilitychange",
      handleVisibility
    );

    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
    }

    if (video) {
      video.pause();
      video.srcObject = null;
      video.remove();
    }

    try {
      const closing = faceMesh?.close?.();

      closing?.catch?.(() => {});
    } catch (error) {}

    trackingFrame?.remove();
    debugPanel?.remove();

    faceMesh = null;
    trackingCanvas = null;
    trackingContext = null;

    noLoop();
  }
}
