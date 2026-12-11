let canvas, hud, surfaceShader, fallbackImage, loadingNotice;
let scenes = {}, doorModel = null, frameModel = null;
let sceneStatus = "WAITING", sceneError = "", currentWorld = "Scene_1";
let pressedKeys = new Set(), textureReport = {loaded:[], missing:[]};
let showColliders = false, collisionEnabled = true, flashlightOn = false;
let portalDebug = false, hudVisible = false;
let blocked = false, yaw = Math.PI, pitch = 0;
let warmupQueue = [], warmupIndex = 0;
let stencilAvailable = false, loadVersion = 0;
let levelStates = {}, doorCounts = {};
let sketchGraphics = {}, sketchFrames = {};
let finalGraphics, finalCode = "";
let viewFOV = Math.PI / 3;

let mobileDevice = false, mobileUI, joystickBase, joystickKnob;
let joystickID = null, joystickX = 0, joystickY = 0;
let mobileRunning = false, lookPointer = null;
let lookLastX = 0, lookLastY = 0;
let artCursor, artButton;

let artMode = false, artMouseDown = false;
let artPointer = null, artLastTarget = null;
let artX = 0, artY = 0, artStartX = 0, artStartY = 0;
let artKeys = new Map();

const MODEL_SCALE = 100;
const DOOR_TEXTURE = "animated_door_texture_(11).png";

const LEVELS = ["Scene_1", "Scene_2", "Scene_3", "Scene_4"];
const ROOM_FILES = [...LEVELS, "Scene_0"];

const NEXT_SCENE = {
  Scene_1:"Scene_2",
  Scene_2:"Scene_3",
  Scene_3:"Scene_4",
  Scene_4:"Scene_0"
};

const SKETCH_SOURCES = {
  Scene_1:"P_1",
  Scene_2:"P_2",
  Scene_3:"P_3",
  Scene_4:"P_4"
};

const SKETCH_LIBRARIES = {
  P_1:[],
  P_2:[],
  P_3:[],
  P_4:[]
};

const SKETCH_STREAM = {
  fps:20,
  iframeWidth:900,
  iframeHeight:900,
  fit:"contain",
  background:12,
  preloadNext:false,
  p5URL:""
};

const SKETCH_VISUAL = {
  opacity:0.65,
  edgeFeather:0.18,
  edgeBlur:8
};

const MOBILE = {
  lookSensitivity:0.006,
  joystickDeadzone:0.10,
  joystickRadius:43,
  moveSpeed:5,
  runSpeed:10,
  ambientBoost:0.08,
  textureLimit:1024
};

const FLOOR_TEXTURE_OVERRIDES = {
  Scene_1:"",
  Scene_2:"",
  Scene_3:"",
  Scene_4:""
};

const FLOOR_SETTINGS = {
  fallbackTexture:"Pattern_1.png",
  fallbackColor:[155,140,140],
  minimumAmbient:0.37
};

const DOOR = {
  width:106,
  depth:22,
  hingeX:50,
  openAngle:-1.6
};

const DOOR_LAYOUT = {
  minCount:1,
  maxCount:9,
  gridSize:7,
  spacing:210,
  jitterX:30,
  jitterZ:30,
  rotationJitter:0.30,
  spawnClearance:230
};

const SKETCH_PLANE = {
  x:0,
  z:0,
  size:1200,
  resolution:1024,
  fitToRoom:true,
  roomFill:0.96
};

const FINAL_DISPLAY = {
  size:1200,
  textSize:260,
  font:"Georgia",
  color:[255,255,255]
};

const PORTAL = {
  left:-49,
  right:58,
  top:-250,
  bottom:-7,
  frontZ:-5
};

const PORTAL_TRANSITION = {
  lead:5,
  openThreshold:1.1,
  edgePadding:1,
  maxStep:3
};

const WARMUP = {
  budgetMs:6,
  maxItemsPerFrame:8
};

const DOOR_INTERACTION = {
  maxDistance:112,
  maxLateral:54,
  minFrontDistance:8,
  maxFrontDistance:108,
  minFacingDot:0.83,
  maxVerticalAngle:0.65
};

const MATERIAL_SETTINGS = {
  Scene_0:{ambient:0.29, flash:1.9, flipV:false},
  Scene_1:{ambient:0.29, flash:1.9, flipV:false},
  Scene_2:{ambient:0.29, flash:1.9, flipV:false},
  Scene_3:{ambient:0.29, flash:1.9, flipV:false},
  Scene_4:{ambient:0.29, flash:1.9, flipV:false},
  Door:{ambient:0.38, flash:1.6, flipV:false},
  DoorFrame:{ambient:0.38, flash:1.6, flipV:false}
};

const FLASHLIGHT = {
  coreWidth:0.24,
  haloWidth:0.63,
  range:1900,
  distancePower:1.6
};

const spawn = {
  x:0,
  y:-165,
  z:-850,
  yaw:Math.PI,
  pitch:0
};

let player = {
  x:spawn.x,
  y:spawn.y,
  z:spawn.z,
  radius:20,
  height:170,
  speed:3,
  runSpeed:6
};

const commonColliders = [
  {name:"Left_Boundary", x:-1300, y:-250, z:0, w:40, h:600, d:2600},
  {name:"Right_Boundary", x:1300, y:-250, z:0, w:40, h:600, d:2600},
  {name:"Front_Boundary", x:0, y:-250, z:-1300, w:2600, h:600, d:40},
  {name:"Back_Boundary", x:0, y:-250, z:1300, w:2600, h:600, d:40}
];

const stationColliders = [
  {name:"Station_Left", x:-207, y:-90, z:0, w:172, h:190, d:450},
  {name:"Station_Right", x:281, y:-90, z:0, w:294, h:190, d:450}
];

const scene0Curtains = [
  {name:"Curtain_Open", x:-0.13, y:-452.69, z:-1096.33, w:994, h:877.14, d:35},
  {name:"Curtain_C0", x:-1109.28, y:-449.68, z:-21.45, w:24, h:878.52, d:2430},
  {name:"Curtain_C1", x:1085.27, y:-449.68, z:-16.46, w:24, h:878.52, d:2430},
  {name:"Curtain_C2", x:0.26, y:-449.68, z:1090.64, w:2430, h:878.52, d:24},
  {name:"Curtain_C3", x:822.84, y:-449.68, z:-1091, w:832, h:878.52, d:24},
  {name:"Curtain_C4", x:-838.49, y:-449.68, z:-1091, w:855, h:878.52, d:24}
];

const regularCurtains = [
  {name:"Curtain_Left", x:-1109.5, y:-449.5, z:21.5, w:24, h:880, d:2430},
  {name:"Curtain_Right", x:1085.5, y:-449.5, z:16.5, w:24, h:880, d:2430},
  {name:"Curtain_Back", x:0.5, y:-449.5, z:1090.5, w:2430, h:880, d:24},
  {name:"Curtain_Front", x:0.5, y:-449.5, z:-1090.5, w:2430, h:880, d:24}
];

const VERTEX_SOURCE = `
precision highp float;

attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aTexCoord;

uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;
uniform mat3 uNormalMatrix;

varying vec3 vEyePosition;
varying vec3 vEyeNormal;
varying vec2 vUV;

void main() {
  vec4 eyePosition = uModelViewMatrix * vec4(aPosition, 1.0);
  vEyePosition = eyePosition.xyz;
  vEyeNormal = normalize(uNormalMatrix * aNormal);
  vUV = aTexCoord;
  gl_Position = uProjectionMatrix * eyePosition;
}
`;

const FRAGMENT_SOURCE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform sampler2D uAlbedoTexture;
uniform vec3 uBaseColor;
uniform float uHasTexture;
uniform float uAmbient;
uniform float uFlashPower;
uniform float uFlashOn;
uniform float uCoreWidth;
uniform float uHaloWidth;
uniform float uFlashRange;
uniform float uDistancePower;
uniform float uPortalClip;
uniform vec4 uClipPlaneEye;
uniform float uUnlit;
uniform float uCutout;

uniform float uSketchSurface;
uniform float uSketchOpacity;
uniform float uEdgeFeather;
uniform float uEdgeBlur;
uniform vec2 uTextureSize;

uniform float uMobile;
uniform float uFloor;
uniform vec2 uFloorProbe;
uniform vec3 uFloorFallbackColor;

varying vec3 vEyePosition;
varying vec3 vEyeNormal;
varying vec2 vUV;

vec4 sampleSketch(vec2 uv, float blurAmount) {
  vec2 offset = vec2(blurAmount) / max(uTextureSize, vec2(1.0));

  vec4 result = texture2D(uAlbedoTexture, uv) * 0.28;

  result += texture2D(uAlbedoTexture, clamp(uv + vec2(offset.x, 0.0), 0.0, 1.0)) * 0.12;
  result += texture2D(uAlbedoTexture, clamp(uv - vec2(offset.x, 0.0), 0.0, 1.0)) * 0.12;
  result += texture2D(uAlbedoTexture, clamp(uv + vec2(0.0, offset.y), 0.0, 1.0)) * 0.12;
  result += texture2D(uAlbedoTexture, clamp(uv - vec2(0.0, offset.y), 0.0, 1.0)) * 0.12;

  result += texture2D(uAlbedoTexture, clamp(uv + offset, 0.0, 1.0)) * 0.06;
  result += texture2D(uAlbedoTexture, clamp(uv - offset, 0.0, 1.0)) * 0.06;
  result += texture2D(uAlbedoTexture, clamp(uv + vec2(offset.x, -offset.y), 0.0, 1.0)) * 0.06;
  result += texture2D(uAlbedoTexture, clamp(uv + vec2(-offset.x, offset.y), 0.0, 1.0)) * 0.06;

  return result;
}

float maxChannel(vec3 c) {
  return max(c.r, max(c.g, c.b));
}

vec3 fallbackFloor(vec2 uv) {
  vec2 cell = floor(uv * 16.0);
  float pattern = mod(cell.x + cell.y, 2.0);
  return uFloorFallbackColor * mix(0.58, 1.0, pattern);
}

void main() {
  if (uPortalClip > 0.5 && dot(uClipPlaneEye.xyz, vEyePosition) + uClipPlaneEye.w < 0.0) discard;

  if (uSketchSurface > 0.5) {
    vec2 edge = min(vUV, vec2(1.0) - vUV);
    float featherWidth = max(uEdgeFeather, 0.0001);

    float fadeX = smoothstep(0.0, featherWidth, edge.x);
    float fadeY = smoothstep(0.0, featherWidth, edge.y);
    float edgeMask = fadeX * fadeY;

    float edgeDistance = min(edge.x, edge.y);
    float blurWeight = 1.0 - smoothstep(0.0, featherWidth * 1.4, edgeDistance);

    vec4 tex = texture2D(uAlbedoTexture, vUV);

    if (blurWeight > 0.001 && uEdgeBlur > 0.0) {
      tex = mix(tex, sampleSketch(vUV, uEdgeBlur * blurWeight), blurWeight);
    }

    float alpha = clamp(uSketchOpacity * edgeMask * tex.a, 0.0, 1.0);

    if (alpha < 0.003) discard;

    gl_FragColor = vec4(tex.rgb * alpha, alpha);
    return;
  }

  vec3 base = uBaseColor;
  float alpha = 1.0;

  if (uHasTexture > 0.5) {
    vec2 uv = vUV;

    if (uFloor > 0.5 && uMobile > 0.5) {
      uv = fract(uv);
    }

    vec4 tex = texture2D(uAlbedoTexture, uv);
    base = tex.rgb;
    alpha = tex.a;

    if (uFloor > 0.5 && uMobile > 0.5) {
      vec3 probeA = texture2D(uAlbedoTexture, uFloorProbe).rgb;
      vec3 probeB = texture2D(uAlbedoTexture, vec2(uFloorProbe.x, 1.0 - uFloorProbe.y)).rgb;

      float probeValue = max(maxChannel(probeA), maxChannel(probeB));

      if (probeValue < 0.015) {
        base = fallbackFloor(vUV);
        alpha = 1.0;
      }
    }
  } else if (uFloor > 0.5) {
    base = fallbackFloor(vUV);
  }

  if (uCutout > 0.5 && alpha < 0.35) discard;

  if (uUnlit > 0.5) {
    gl_FragColor = vec4(base, 1.0);
    return;
  }

  float illumination = uAmbient;

  if (uFlashOn > 0.5) {
    vec3 origin = vec3(0.0, 3.0, -10.0);
    vec3 ray = vEyePosition - origin;

    float dist = length(ray);
    float front = smoothstep(-8.0, 15.0, -ray.z);
    float angle = atan(length(ray.xy), max(-ray.z, 0.001));

    float core = exp(-1.35 * pow(angle / max(uCoreWidth, 0.01), 2.0));
    float halo = exp(-1.25 * pow(angle / max(uHaloWidth, 0.01), 2.0));
    float beam = 0.66 * core + 0.34 * halo;

    float ratio = dist / max(uFlashRange, 1.0);
    float falloff = 1.0 / (1.0 + pow(ratio, uDistancePower) * 1.6);

    vec3 normal = normalize(vEyeNormal);
    vec3 toLight = normalize(origin - vEyePosition);

    float facing = abs(dot(normal, toLight));
    float response = 0.45 + 0.55 * sqrt(clamp(facing, 0.0, 1.0));

    illumination += beam * falloff * response * uFlashPower * front;
  }

  vec3 color = pow(clamp(base * illumination, 0.0, 1.0), vec3(0.95));

  gl_FragColor = vec4(color, 1.0);
}
`;

function setup() {
  mobileDevice = detectMobile();

  if (mobileDevice) {
    SKETCH_PLANE.resolution = 512;
    SKETCH_STREAM.iframeWidth = 600;
    SKETCH_STREAM.iframeHeight = 600;
    SKETCH_STREAM.fps = 12;
    SKETCH_VISUAL.edgeBlur = 4;
    player.speed = MOBILE.moveSpeed;
    player.runSpeed = MOBILE.runSpeed;
  }

  pixelDensity(1);

  canvas = createCanvas(windowWidth, windowHeight, WEBGL);

  applyProjection();
  blendMode(BLEND);

  canvas.elt.tabIndex = 0;

  Object.assign(canvas.elt.style, {
    position:"fixed",
    left:"0",
    top:"0",
    display:"block",
    outline:"none",
    touchAction:"none",
    userSelect:"none",
    zIndex:"1"
  });

  Object.assign(document.documentElement.style, {
    margin:"0",
    padding:"0",
    overflow:"hidden",
    background:"#07080b",
    overscrollBehavior:"none"
  });

  Object.assign(document.body.style, {
    margin:"0",
    padding:"0",
    overflow:"hidden",
    touchAction:"none",
    overscrollBehavior:"none"
  });

  stencilAvailable = drawingContext.getParameter(drawingContext.STENCIL_BITS) > 0;

  surfaceShader = createShader(VERTEX_SOURCE, FRAGMENT_SOURCE);

  fallbackImage = createImage(2, 2);
  fallbackImage.loadPixels();

  for (let i = 0; i < fallbackImage.pixels.length; i++) {
    fallbackImage.pixels[i] = 255;
  }

  fallbackImage.updatePixels();

  prepareSketchGraphics();
  prepareLevels();
  setupHUD();
  setupArtCursor();
  setupLoadingNotice();
  setupInput();

  if (mobileDevice) setupMobileUI();

  canvas.elt.addEventListener("webglcontextlost", e => {
    e.preventDefault();
    sceneStatus = "FAILED";
    sceneError = "WEBGL context lost. Please reload.";
  });

  loadEverything();
}

function setupLoadingNotice() {
  loadingNotice = document.createElement("div");

  Object.assign(loadingNotice.style, {
    position:"fixed",
    left:"50%",
    top:"50%",
    transform:"translate(-50%,-50%)",
    color:"white",
    font:"14px monospace",
    textAlign:"center",
    maxWidth:"80vw",
    pointerEvents:"none",
    zIndex:"9998"
  });

  document.body.appendChild(loadingNotice);
}

function detectMobile() {
  return window.matchMedia("(pointer: coarse)").matches ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function applyProjection() {
  const aspect = Math.max(width / height, 0.1);

  viewFOV = mobileDevice
    ? Math.min(110, Math.max(78, 2 * Math.atan(Math.tan(35 * Math.PI / 180) / aspect) * 180 / Math.PI)) * Math.PI / 180
    : Math.PI / 3;

  perspective(viewFOV, aspect, 2, 7000);
}

function randomRange(a, b) {
  return a + Math.random() * (b - a);
}

function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }

  return array;
}

function generateDoorSlots() {
  let slots = [];
  let grid = DOOR_LAYOUT.gridSize;
  let center = (grid - 1) / 2;

  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      if (row !== 0 && row !== grid - 1 && col !== 0 && col !== grid - 1) continue;

      let x = (col - center) * DOOR_LAYOUT.spacing;
      let z = (row - center) * DOOR_LAYOUT.spacing;

      if (Math.hypot(x - spawn.x, z - spawn.z) < DOOR_LAYOUT.spawnClearance) continue;

      slots.push({id:row * grid + col, x, z});
    }
  }

  return slots;
}

function generateRandomDoors(slots, excludedSlots = new Set()) {
  let available = slots.filter(slot => !excludedSlots.has(slot.id));

  shuffleArray(available);

  let maxCount = Math.min(DOOR_LAYOUT.maxCount, available.length);

  if (maxCount < 1) return [];

  let minCount = Math.min(DOOR_LAYOUT.minCount, maxCount);
  let count = Math.floor(randomRange(minCount, maxCount + 1));
  let doors = [];

  for (let i = 0; i < count; i++) {
    let slot = available[i];

    let x = slot.x + randomRange(-DOOR_LAYOUT.jitterX, DOOR_LAYOUT.jitterX);
    let z = slot.z + randomRange(-DOOR_LAYOUT.jitterZ, DOOR_LAYOUT.jitterZ);
    let angle = Math.atan2(-x, -z) + randomRange(-DOOR_LAYOUT.rotationJitter, DOOR_LAYOUT.rotationJitter);

    doors.push({
      number:i + 1,
      slotId:slot.id,
      x,
      z,
      angle,
      open:false,
      panelAngle:0
    });
  }

  return doors;
}

function prepareLevels() {
  levelStates = {};
  doorCounts = {};

  let slots = generateDoorSlots();
  let previousSlots = new Set();

  for (let level of LEVELS) {
    let doors = generateRandomDoors(slots, previousSlots);

    levelStates[level] = {doors, selected:null};
    doorCounts[level] = doors.length;

    previousSlots = new Set(doors.map(p => p.slotId));
  }

  finalCode = LEVELS.map(name => doorCounts[name]).join("");

  updateFinalGraphics();
}

function prepareSketchGraphics() {
  for (let name of LEVELS) {
    let g = createGraphics(SKETCH_PLANE.resolution, SKETCH_PLANE.resolution);

    g.pixelDensity(1);
    g.background(12);

    sketchGraphics[name] = g;

    showSketchStatus(name, "ENTER ROOM TO ACTIVATE");
  }

  finalGraphics = createGraphics(SKETCH_PLANE.resolution, SKETCH_PLANE.resolution);

  finalGraphics.pixelDensity(1);
  finalGraphics.clear();
}

function updateFinalGraphics() {
  if (!finalGraphics) return;

  let g = finalGraphics;

  g.clear();
  g.push();
  g.noStroke();
  g.fill(...FINAL_DISPLAY.color);
  g.textFont(FINAL_DISPLAY.font);
  g.textSize(FINAL_DISPLAY.textSize * g.width / 1024);
  g.textAlign(CENTER, CENTER);
  g.text(finalCode, g.width / 2, g.height / 2);
  g.pop();
}

function getSketchFactory(name) {
  if (name === "P_1" && typeof P_1 === "function") return P_1;
  if (name === "P_2" && typeof P_2 === "function") return P_2;
  if (name === "P_3" && typeof P_3 === "function") return P_3;
  if (name === "P_4" && typeof P_4 === "function") return P_4;

  return null;
}

function getSketchSource(name) {
  let factory = getSketchFactory(SKETCH_SOURCES[name]);

  if (!factory) return "";

  let source = factory.toString();

  return source.slice(source.indexOf("{") + 1, source.lastIndexOf("}"));
}

function getP5LibraryURL() {
  if (SKETCH_STREAM.p5URL) return SKETCH_STREAM.p5URL;

  for (let script of document.querySelectorAll("script[src]")) {
    if (/\/p5(?:\.min)?\.js(?:[?#]|$)/i.test(script.src)) return script.src;
  }

  let version = typeof p5 !== "undefined" ? String(p5.VERSION || "") : "";

  if (!/^\d+\.\d+\.\d+(?:[-.\w]+)?$/.test(version)) version = "2.0.0";

  return `https://cdn.jsdelivr.net/npm/p5@${version}/lib/p5.min.js`;
}

function escapeHTML(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function createSketchHTML(name) {
  const source = getSketchSource(name);

  if (!source.trim()) return "";

  const libraries = [
    getP5LibraryURL(),
    ...(SKETCH_LIBRARIES[SKETCH_SOURCES[name]] || [])
  ];

  const scripts = libraries.map(url =>
    `<script src="${escapeHTML(url)}"><\/script>`
  ).join("\n");

  const boot = `
window.__portfolioError = "";

window.addEventListener("error", e => {
  window.__portfolioError = e.message || "Script error";
});

window.addEventListener("unhandledrejection", e => {
  window.__portfolioError = String(e.reason?.message || e.reason || "Sketch error");
});

${source}

;(() => {
  const oldDraw = typeof draw === "function" ? draw : null;

  if (!oldDraw) return;

  let output, ctx, pixels, imageData;
  let last = -Infinity;

  draw = function(...args) {
    const result = oldDraw.apply(this, args);
    const now = performance.now();

    if (now - last < ${1000 / SKETCH_STREAM.fps}) return result;

    last = now;

    const input = window.__portfolioInputCanvas ||
      document.querySelector("canvas.p5Canvas") ||
      document.querySelector("canvas[id^='defaultCanvas']");

    if (!input || !input.width || !input.height) return result;

    window.__portfolioInputCanvas = input;

    if (!output) {
      output = document.createElement("canvas");
      ctx = output.getContext("2d");
    }

    const gl = typeof drawingContext !== "undefined" ? drawingContext : null;

    if (gl && typeof gl.readPixels === "function" && gl.canvas === input) {
      if (gl.isContextLost()) throw new Error("WEBGL context lost");

      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;

      if (!w || !h) return result;

      if (output.width !== w) output.width = w;
      if (output.height !== h) output.height = h;

      if (!imageData || imageData.width !== w || imageData.height !== h) {
        pixels = new Uint8Array(w * h * 4);
        imageData = ctx.createImageData(w, h);
      }

      const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING);

      try {
        if (fb) gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      } finally {
        if (fb) gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      }

      for (let y = 0; y < h; y++) {
        imageData.data.set(
          pixels.subarray((h - 1 - y) * w * 4, (h - y) * w * 4),
          y * w * 4
        );
      }

      ctx.putImageData(imageData, 0, 0);
    } else {
      if (output.width !== input.width) output.width = input.width;
      if (output.height !== input.height) output.height = input.height;

      ctx.clearRect(0, 0, output.width, output.height);
      ctx.drawImage(input, 0, 0);
    }

    window.__portfolioOutputCanvas = output;

    return result;
  };
})();
`;

  return `<!doctype html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<base href="${escapeHTML(document.baseURI)}">
<style>
html,body {
  margin:0;
  padding:0;
  overflow:hidden;
  background:transparent;
}
canvas {
  display:block;
  touch-action:none;
}
</style>
${scripts}
</head>
<body>
<script>
${boot.replace(/<\/script/gi, "<\\/script")}
<\/script>
</body>
</html>`;
}

function createSketchFrame(name) {
  if (sketchFrames[name]) return;

  let html = createSketchHTML(name);

  if (!html) {
    showSketchStatus(name, "MISSING " + SKETCH_SOURCES[name]);
    return;
  }

  let iframe = document.createElement("iframe");

  iframe.width = name === "Scene_3" ? 600 : SKETCH_STREAM.iframeWidth;
  iframe.height = name === "Scene_3" ? 735 : SKETCH_STREAM.iframeHeight;

  iframe.tabIndex = -1;
  iframe.title = SKETCH_SOURCES[name];

  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("allow", "camera; autoplay");

  Object.assign(iframe.style, {
    position:"fixed",
    left:"0",
    top:"0",
    width:iframe.width + "px",
    height:iframe.height + "px",
    border:"0",
    opacity:"0",
    pointerEvents:"none",
    zIndex:"-1"
  });

  let entry = {
    name,
    iframe,
    status:"LOADING",
    nextAt:0,
    lastFrame:0,
    source:null
  };

  sketchFrames[name] = entry;

  iframe.addEventListener("load", () => {
    entry.status = "WAITING FOR CANVAS";
    entry.nextAt = 0;
  });

  iframe.addEventListener("error", () => {
    entry.status = "IFRAME ERROR";
  });

  iframe.srcdoc = html;

  document.body.appendChild(iframe);
}

function removeSketchFrame(name) {
  let entry = sketchFrames[name];

  if (!entry) return;

  try {
    const win = entry.iframe.contentWindow;

    win?.__disposeArtwork?.();

    for (const video of entry.iframe.contentDocument.querySelectorAll("video")) {
      video.srcObject?.getTracks?.().forEach(t => t.stop());
    }

    win?.noLoop?.();
  } catch (error) {}

  entry.iframe.remove();

  delete sketchFrames[name];
}

function resetSketchFrames() {
  for (let name of Object.keys(sketchFrames)) removeSketchFrame(name);

  for (let name of LEVELS) {
    showSketchStatus(name, "ENTER ROOM TO ACTIVATE");
  }
}

function syncSketchSources() {
  for (const name of Object.keys(sketchFrames)) {
    if (name !== currentWorld) removeSketchFrame(name);
  }

  if (LEVELS.includes(currentWorld) && !sketchFrames[currentWorld]) {
    createSketchFrame(currentWorld);
  }
}

function findSourceCanvas(entry) {
  try {
    return entry?.iframe?.contentWindow?.__portfolioOutputCanvas || null;
  } catch (error) {
    return null;
  }
}

function getSketchFit(source, w, h) {
  let sx = w / source.width;
  let sy = h / source.height;

  let scaleFactor = SKETCH_STREAM.fit === "cover"
    ? Math.max(sx, sy)
    : Math.min(sx, sy);

  let dw = source.width * scaleFactor;
  let dh = source.height * scaleFactor;

  return {
    x:(w - dw) / 2,
    y:(h - dh) / 2,
    w:dw,
    h:dh
  };
}

function copySketchFrame(name, source) {
  let g = sketchGraphics[name];

  if (!g || !source || !source.width || !source.height) return false;

  let ctx = g.drawingContext;
  let fit = getSketchFit(source, g.width, g.height);

  ctx.save();

  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, g.width, g.height);

    let bg = SKETCH_STREAM.background;

    ctx.fillStyle = `rgb(${bg},${bg},${bg})`;
    ctx.fillRect(0, 0, g.width, g.height);

    ctx.drawImage(source, fit.x, fit.y, fit.w, fit.h);

    g.setModified?.(true);

    return true;
  } catch (error) {
    return false;
  } finally {
    ctx.restore();
  }
}

function updateSketchTexture(name) {
  const entry = sketchFrames[name];

  if (!entry) return;

  const now = performance.now();

  if (now < entry.nextAt) return;

  entry.nextAt = now + 1000 / SKETCH_STREAM.fps;

  try {
    const win = entry.iframe.contentWindow;

    if (win.__portfolioError) throw new Error(win.__portfolioError);

    const source = findSourceCanvas(entry);

    if (!source) {
      entry.status = "WAITING FOR CANVAS";
      showSketchStatus(name, entry.status);
      return;
    }

    entry.source = source;

    if (!copySketchFrame(name, source)) throw new Error("Canvas copy failed");

    entry.status = "LIVE / LOCAL";
    entry.lastFrame = now;
  } catch (error) {
    entry.status = "ERROR: " + (error.message || error);

    showSketchStatus(name, entry.status);
  }
}

function showSketchStatus(name, message) {
  const g = sketchGraphics[name];

  if (!g) return;

  g.background(12);
  g.push();
  g.noStroke();
  g.fill(220);
  g.textFont("monospace");
  g.textSize(g.width * 0.027);
  g.textAlign(CENTER, CENTER);

  g.text(
    SKETCH_SOURCES[name] + "\n\n" + message,
    g.width * 0.1,
    g.height * 0.1,
    g.width * 0.8,
    g.height * 0.8
  );

  g.pop();
  g.setModified?.(true);
}

function updateVisibleSketchTextures() {
  syncSketchSources();
  updateSketchTexture(currentWorld);
}

function getSketchPlaneTransform(name) {
  let asset = scenes[name];
  let ceilingY = -880;
  let floorY = 0;

  if (asset && asset.bounds) {
    let b = asset.bounds;
    let top = -b.maxY * MODEL_SCALE;
    let bottom = -b.minY * MODEL_SCALE;

    if (Number.isFinite(top) && Number.isFinite(bottom) && bottom > top) {
      ceilingY = top;
      floorY = bottom;
    }
  }

  let roomHeight = floorY - ceilingY;
  let y = (ceilingY + floorY) / 2;
  let size = name === "Scene_0" ? FINAL_DISPLAY.size : SKETCH_PLANE.size;

  if (SKETCH_PLANE.fitToRoom) {
    size = Math.min(size, roomHeight * SKETCH_PLANE.roomFill);
  }

  let dx = player.x - SKETCH_PLANE.x;
  let dz = player.z - SKETCH_PLANE.z;
  let horizontal = Math.hypot(dx, dz);

  let billboardYaw = horizontal > 0.001 ? Math.atan2(dx, dz) : yaw;

  return {
    x:SKETCH_PLANE.x,
    y,
    z:SKETCH_PLANE.z,
    size,
    billboardYaw
  };
}

function drawSketchPlane(name, clipPlane = null) {
  let isFinal = name === "Scene_0";

  if (!isFinal && !LEVELS.includes(name)) return;

  let g = isFinal ? finalGraphics : sketchGraphics[name];

  if (!g) return;

  let p = getSketchPlaneTransform(name);

  push();

  translate(p.x, p.y, p.z);
  rotateY(p.billboardYaw);

  drawTexturedPlane(g, p.size, p.size, clipPlane, isFinal, !isFinal);

  pop();
}

function setupArtCursor() {
  artCursor = document.createElement("div");

  Object.assign(artCursor.style, {
    position:"fixed",
    width:"13px",
    height:"13px",
    border:"1px solid white",
    borderRadius:"50%",
    boxShadow:"0 0 5px black",
    transform:"translate(-50%,-50%)",
    pointerEvents:"none",
    zIndex:"10002",
    display:"none"
  });

  document.body.appendChild(artCursor);
}

function beginArtMode(x, y) {
  if (artMode || sceneStatus !== "LOADED" || !LEVELS.includes(currentWorld)) return;

  artMode = true;

  pressedKeys.clear();
  resetJoystick();

  mobileRunning = false;
  lookPointer = null;

  let rect = canvas.elt.getBoundingClientRect();

  artX = Number.isFinite(x) ? x : rect.left + rect.width / 2;
  artY = Number.isFinite(y) ? y : rect.top + rect.height / 2;

  artLastTarget = null;
  artMouseDown = false;

  canvas.elt.style.cursor = "none";

  if (mobileUI) mobileUI.classList.add("art-active");
  if (artButton) artButton.textContent = "EXIT";

  updateArtCursor();

  if (!mobileDevice) sendArtMove();
}

function endArtMode() {
  if (!artMode) return;

  releaseArtMouse(false);
  releaseArtKeys();

  artMode = false;
  artPointer = null;
  artLastTarget = null;

  pressedKeys.clear();
  resetJoystick();

  canvas.elt.style.cursor = "default";

  if (artCursor) artCursor.style.display = "none";
  if (mobileUI) mobileUI.classList.remove("art-active");
  if (artButton) artButton.textContent = "ART";
}

function updateArtCursor() {
  if (!artCursor) return;

  if (!artMode || mobileDevice) {
    artCursor.style.display = "none";
    return;
  }

  let rect = canvas.elt.getBoundingClientRect();

  artX = constrain(artX, rect.left, rect.right);
  artY = constrain(artY, rect.top, rect.bottom);

  let target = getArtTarget(artX, artY);

  artCursor.style.display = "block";
  artCursor.style.left = artX + "px";
  artCursor.style.top = artY + "px";
  artCursor.style.background = target?.inside ? "rgba(255,255,255,0.65)" : "transparent";
  artCursor.style.opacity = target?.inside ? "1" : "0.4";
}

function screenRay(screenX, screenY) {
  let rect = canvas.elt.getBoundingClientRect();

  if (!rect.width || !rect.height) return null;

  let nx = ((screenX - rect.left) / rect.width) * 2 - 1;
  let ny = ((screenY - rect.top) / rect.height) * 2 - 1;

  let sy = Math.sin(yaw);
  let cy = Math.cos(yaw);
  let sp = Math.sin(pitch);
  let cp = Math.cos(pitch);

  let f = [sy * cp, sp, -cy * cp];
  let r = [cy, 0, sy];
  let d = [-sy * sp, cp, cy * sp];

  let scaleY = Math.tan(viewFOV / 2);
  let scaleX = scaleY * width / height;

  return [
    f[0] + r[0] * nx * scaleX + d[0] * ny * scaleY,
    f[1] + r[1] * nx * scaleX + d[1] * ny * scaleY,
    f[2] + r[2] * nx * scaleX + d[2] * ny * scaleY
  ];
}

function getArtTarget(screenX, screenY) {
  let entry = sketchFrames[currentWorld];

  if (!entry) return null;

  let source = entry.source || findSourceCanvas(entry);

  if (!source) return null;

  let ray = screenRay(screenX, screenY);

  if (!ray) return null;

  let p = getSketchPlaneTransform(currentWorld);

  let sn = Math.sin(p.billboardYaw);
  let cs = Math.cos(p.billboardYaw);

  let denominator = ray[0] * sn + ray[2] * cs;

  if (Math.abs(denominator) < 0.000001) return null;

  let t = ((p.x - player.x) * sn + (p.z - player.z) * cs) / denominator;

  if (t <= 0) return null;

  let hitX = player.x + ray[0] * t;
  let hitY = player.y + ray[1] * t;
  let hitZ = player.z + ray[2] * t;

  let localX = (hitX - p.x) * cs - (hitZ - p.z) * sn;
  let localY = hitY - p.y;

  let u = localX / p.size + 0.5;
  let v = localY / p.size + 0.5;

  let resolution = SKETCH_PLANE.resolution;
  let fit = getSketchFit(source, resolution, resolution);

  let sourceU = (u * resolution - fit.x) / fit.w;
  let sourceV = (v * resolution - fit.y) / fit.h;

  let inside = u >= 0 && u <= 1 && v >= 0 && v <= 1 &&
    sourceU >= 0 && sourceU <= 1 && sourceV >= 0 && sourceV <= 1;

  let win = entry.iframe.contentWindow;
  let input = win.__portfolioInputCanvas;

  if (!input) return null;

  let rect = input.getBoundingClientRect();

  if (!rect.width || !rect.height) return null;

  return {
    source:input,
    win,
    inside,
    x:rect.left + constrain(sourceU, 0, 1) * Math.max(0, rect.width - 0.01),
    y:rect.top + constrain(sourceV, 0, 1) * Math.max(0, rect.height - 0.01)
  };
}

function dispatchArtMouse(type, target, buttons = 0) {
  if (!target?.source || !target.win) return;

  try {
    const win = target.win;
    const input = target.source;
    const rect = input.getBoundingClientRect();

    if (!rect.width || !rect.height) return;

    const u = constrain(
      (target.x - rect.left) / rect.width,
      0,
      1
    );

    const v = constrain(
      (target.y - rect.top) / rect.height,
      0,
      1
    );

    const previous = win.__portfolioPointer;

    const pointer = {
      u,
      v,
      x:u * (win.width || input.width),
      y:v * (win.height || input.height),
      previousX:previous?.x ?? u * input.width,
      previousY:previous?.y ?? v * input.height,
      inside:target.inside,
      active:true,
      pressed:buttons !== 0,
      buttons,
      type,
      time:performance.now()
    };

    win.__portfolioPointer = pointer;

    if (typeof win.__portfolioPointerHandler === "function") {
      win.__portfolioPointerHandler(pointer);
    }

    const event = new win.MouseEvent(type, {
      bubbles:true,
      cancelable:true,
      view:win,
      clientX:target.x,
      clientY:target.y,
      screenX:target.x,
      screenY:target.y,
      button:0,
      buttons
    });

    input.dispatchEvent(event);
  } catch (error) {
    console.warn("Sketch mouse input:", error);
  }
}

function sendArtMove() {
  if (!artMode) return;

  let target = getArtTarget(artX, artY);

  if (!target || (!target.inside && !artMouseDown)) return;

  artLastTarget = target;

  dispatchArtMouse("mousemove", target, artMouseDown ? 1 : 0);
}

function pressArtMouse() {
  if (!artMode || artMouseDown) return;

  let target = getArtTarget(artX, artY);

  if (!target?.inside) return;

  artMouseDown = true;
  artLastTarget = target;

  artStartX = artX;
  artStartY = artY;

  dispatchArtMouse("mousemove", target, 0);
  dispatchArtMouse("mousedown", target, 1);
}

function releaseArtMouse(allowClick = true) {
  if (!artMouseDown) return;

  let target = getArtTarget(artX, artY) || artLastTarget;

  artMouseDown = false;

  if (!target) return;

  dispatchArtMouse("mouseup", target, 0);

  if (allowClick && target.inside && Math.hypot(artX - artStartX, artY - artStartY) < 8) {
    dispatchArtMouse("click", target, 0);
  }
}

function dispatchArtKey(type, data) {
  let entry = sketchFrames[currentWorld];

  if (!entry) return;

  try {
    let win = entry.iframe.contentWindow;
    let target = win.__portfolioInputCanvas || win.document.body;

    let event = new win.KeyboardEvent(type, {
      key:data.key,
      code:data.code,
      repeat:!!data.repeat,
      shiftKey:!!data.shiftKey,
      ctrlKey:!!data.ctrlKey,
      altKey:!!data.altKey,
      metaKey:!!data.metaKey,
      bubbles:true,
      cancelable:true
    });

    try {
      Object.defineProperty(event, "keyCode", {
        get:() => data.keyCode || 0
      });

      Object.defineProperty(event, "which", {
        get:() => data.keyCode || 0
      });
    } catch (error) {}

    target.dispatchEvent(event);
  } catch (error) {
    console.warn("Sketch keyboard input:", error);
  }
}

function releaseArtKeys() {
  for (let data of artKeys.values()) {
    dispatchArtKey("keyup", {...data, repeat:false});
  }

  artKeys.clear();
}

function sendArtWheel(e) {
  let target = getArtTarget(artX, artY);

  if (!target?.inside) return;

  try {
    let event = new target.win.WheelEvent("wheel", {
      bubbles:true,
      cancelable:true,
      clientX:target.x,
      clientY:target.y,
      deltaX:e.deltaX,
      deltaY:e.deltaY,
      deltaMode:e.deltaMode
    });

    target.source.dispatchEvent(event);
  } catch (error) {}
}

function setupMobileUI() {
  let style = document.createElement("style");

  style.textContent = `
#portfolio-mobile {
  position:fixed;
  inset:0;
  pointer-events:none;
  z-index:10001;
  user-select:none;
  -webkit-user-select:none;
  touch-action:none;
  font-family:Arial,sans-serif;
}

#portfolio-mobile button {
  position:absolute;
  width:56px;
  height:56px;
  border-radius:50%;
  border:1px solid rgba(255,255,255,.48);
  background:rgba(20,20,20,.38);
  color:white;
  font-size:15px;
  font-weight:500;
  pointer-events:auto;
  touch-action:none;
  -webkit-tap-highlight-color:transparent;
  padding:0;
}

#portfolio-mobile button:active,
#portfolio-mobile button.active {
  background:rgba(255,255,255,.3);
}

#portfolio-joystick {
  position:absolute;
  left:calc(22px + env(safe-area-inset-left,0px));
  bottom:calc(22px + env(safe-area-inset-bottom,0px));
  width:124px;
  height:124px;
  border:1px solid rgba(255,255,255,.38);
  border-radius:50%;
  background:rgba(255,255,255,.07);
  pointer-events:auto;
  touch-action:none;
}

#portfolio-knob {
  position:absolute;
  left:50%;
  top:50%;
  width:47px;
  height:47px;
  border-radius:50%;
  background:rgba(255,255,255,.33);
  border:1px solid rgba(255,255,255,.45);
  transform:translate(-50%,-50%);
  pointer-events:none;
}

#portfolio-door {
  right:calc(24px + env(safe-area-inset-right,0px));
  bottom:calc(94px + env(safe-area-inset-bottom,0px));
}

#portfolio-light {
  right:calc(24px + env(safe-area-inset-right,0px));
  bottom:calc(24px + env(safe-area-inset-bottom,0px));
}

#portfolio-run {
  right:calc(94px + env(safe-area-inset-right,0px));
  bottom:calc(24px + env(safe-area-inset-bottom,0px));
  font-size:12px!important;
}

#portfolio-art {
  right:calc(24px + env(safe-area-inset-right,0px));
  top:calc(20px + env(safe-area-inset-top,0px));
  font-size:12px!important;
}

#portfolio-mobile.art-active #portfolio-joystick,
#portfolio-mobile.art-active #portfolio-door,
#portfolio-mobile.art-active #portfolio-light,
#portfolio-mobile.art-active #portfolio-run {
  display:none;
}

#portfolio-mobile.art-active #portfolio-art {
  background:rgba(255,255,255,.3);
}

@media (orientation:portrait) {
  #portfolio-joystick {
    width:112px;
    height:112px;
    left:calc(15px + env(safe-area-inset-left,0px));
    bottom:calc(32px + env(safe-area-inset-bottom,0px));
  }

  #portfolio-mobile button {
    width:49px;
    height:49px;
  }

  #portfolio-door {
    right:calc(17px + env(safe-area-inset-right,0px));
    bottom:calc(97px + env(safe-area-inset-bottom,0px));
  }

  #portfolio-light {
    right:calc(17px + env(safe-area-inset-right,0px));
    bottom:calc(32px + env(safe-area-inset-bottom,0px));
  }

  #portfolio-run {
    right:calc(76px + env(safe-area-inset-right,0px));
    bottom:calc(32px + env(safe-area-inset-bottom,0px));
  }

  #portfolio-art {
    right:calc(17px + env(safe-area-inset-right,0px));
    top:calc(17px + env(safe-area-inset-top,0px));
  }
}
`;

  document.head.appendChild(style);

  mobileUI = document.createElement("div");
  mobileUI.id = "portfolio-mobile";

  joystickBase = document.createElement("div");
  joystickBase.id = "portfolio-joystick";

  joystickKnob = document.createElement("div");
  joystickKnob.id = "portfolio-knob";

  joystickBase.appendChild(joystickKnob);
  mobileUI.appendChild(joystickBase);

  document.body.appendChild(mobileUI);

  createMobileButton("portfolio-door", "E", () => tryDoor());

  let lightButton = createMobileButton("portfolio-light", "F", () => {
    flashlightOn = !flashlightOn;

    lightButton.classList.toggle("active", flashlightOn);
  });

  let runButton = createMobileButton("portfolio-run", "RUN", () => {
    mobileRunning = true;

    runButton.classList.add("active");
  });

  function stopRun() {
    mobileRunning = false;
    runButton.classList.remove("active");
  }

  runButton.addEventListener("pointerup", stopRun);
  runButton.addEventListener("pointercancel", stopRun);
  runButton.addEventListener("lostpointercapture", stopRun);

  artButton = createMobileButton("portfolio-art", "ART", () => {
    if (artMode) endArtMode();
    else beginArtMode();
  });

  joystickBase.addEventListener("pointerdown", e => {
    e.preventDefault();
    e.stopPropagation();

    if (artMode || joystickID !== null) return;

    joystickID = e.pointerId;

    joystickBase.setPointerCapture(e.pointerId);

    updateJoystick(e.clientX, e.clientY);
  });

  joystickBase.addEventListener("pointermove", e => {
    if (e.pointerId !== joystickID) return;

    e.preventDefault();

    updateJoystick(e.clientX, e.clientY);
  });

  function stopJoystick(e) {
    if (e.pointerId === joystickID) resetJoystick();
  }

  joystickBase.addEventListener("pointerup", stopJoystick);
  joystickBase.addEventListener("pointercancel", stopJoystick);
  joystickBase.addEventListener("lostpointercapture", stopJoystick);
}

function createMobileButton(id, label, action) {
  let button = document.createElement("button");

  button.id = id;
  button.textContent = label;
  button.type = "button";

  button.addEventListener("pointerdown", e => {
    e.preventDefault();
    e.stopPropagation();

    try {
      button.setPointerCapture(e.pointerId);
    } catch (error) {}

    action();
  });

  button.addEventListener("contextmenu", e => e.preventDefault());

  mobileUI.appendChild(button);

  return button;
}

function updateJoystick(x, y) {
  if (!joystickBase || !joystickKnob) return;

  let rect = joystickBase.getBoundingClientRect();

  let cx = rect.left + rect.width / 2;
  let cy = rect.top + rect.height / 2;

  let dx = x - cx;
  let dy = y - cy;

  let radius = Math.min(MOBILE.joystickRadius, rect.width * 0.34);
  let distance = Math.hypot(dx, dy);

  if (distance > radius) {
    dx *= radius / distance;
    dy *= radius / distance;
  }

  let strength = Math.min(1, distance / radius);

  if (strength < MOBILE.joystickDeadzone) {
    joystickX = 0;
    joystickY = 0;
  } else {
    let adjusted = (strength - MOBILE.joystickDeadzone) / (1 - MOBILE.joystickDeadzone);

    joystickX = dx / radius / strength * adjusted;
    joystickY = dy / radius / strength * adjusted;
  }

  joystickKnob.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
}

function resetJoystick() {
  joystickID = null;
  joystickX = 0;
  joystickY = 0;

  if (joystickKnob) {
    joystickKnob.style.transform = "translate(-50%,-50%)";
  }
}

function doorAt(level, n) {
  return levelStates[level]?.doors.find(p => p.number === n) || null;
}

function getDoorDestination(level) {
  return NEXT_SCENE[level] || null;
}

function doorLocal(p, x, z) {
  let dx = x - p.x;
  let dz = z - p.z;

  return {
    x:Math.cos(p.angle) * dx - Math.sin(p.angle) * dz,
    z:Math.sin(p.angle) * dx + Math.cos(p.angle) * dz
  };
}

function getDoorInteractionCandidate(p) {
  if (!p) return null;

  let local = doorLocal(p, player.x, player.z);

  if (local.z > -DOOR_INTERACTION.minFrontDistance || local.z < -DOOR_INTERACTION.maxFrontDistance) return null;
  if (Math.abs(local.x) > DOOR_INTERACTION.maxLateral) return null;

  let dx = p.x - player.x;
  let dz = p.z - player.z;
  let distance = Math.hypot(dx, dz);

  if (distance < 0.001 || distance > DOOR_INTERACTION.maxDistance) return null;

  let fx = Math.sin(yaw);
  let fz = -Math.cos(yaw);
  let facing = (fx * dx + fz * dz) / distance;

  if (facing < DOOR_INTERACTION.minFacingDot || Math.abs(pitch) > DOOR_INTERACTION.maxVerticalAngle) return null;

  return {
    door:p,
    distance,
    facing,
    score:distance + Math.abs(local.x) * 0.5
  };
}

function findInteractableDoor() {
  let state = levelStates[currentWorld];

  if (!state) return null;

  let best = null;

  for (let p of state.doors) {
    let candidate = getDoorInteractionCandidate(p);

    if (candidate && (!best || candidate.score < best.score)) {
      best = candidate;
    }
  }

  return best;
}

async function fetchText(path) {
  let r = await fetch(path, {cache:"no-store"});

  if (!r.ok) throw new Error(path + " HTTP " + r.status);

  let content = await r.text();

  if (/^\s*<!doctype html|^\s*<html/i.test(content)) {
    throw new Error(path + " returned HTML");
  }

  return content;
}

function textureFilename(value) {
  let cleaned = value.trim().replace(/\\/g, "/").replace(/^"|"$/g, "");

  let m = cleaned.match(/([^\/\s"]+\.(?:png|jpe?g|webp))/i);

  return m ? m[1] : cleaned.split("/").pop();
}

function parseMTL(text) {
  let materials = {};
  let current = null;

  for (let raw of text.split(/\r?\n/)) {
    let line = raw.trim();

    if (!line || line.startsWith("#")) continue;

    let match = line.match(/^(\S+)\s*(.*)$/);

    if (!match) continue;

    let key = match[1].toLowerCase();
    let value = match[2].trim();

    if (key === "newmtl") {
      current = {
        color:[190,190,190],
        map:null
      };

      materials[value] = current;
    } else if (current && key === "kd") {
      let v = value.split(/\s+/).slice(0, 3).map(Number);

      if (v.length === 3 && v.every(Number.isFinite)) {
        current.color = v.map(x => Math.round(Math.max(0, Math.min(1, x)) * 255));
      }
    } else if (current && key === "map_kd") {
      current.map = textureFilename(value);
    }
  }

  return materials;
}

function parseOBJ(text) {
  let positions = [null];
  let uvs = [null];
  let normals = [null];

  let groups = new Map();
  let groupNames = new Map();

  let material = "initialShadingGroup";
  let objectName = "default";
  let count = 0;

  let bounds = {
    minX:Infinity,
    maxX:-Infinity,
    minY:Infinity,
    maxY:-Infinity,
    minZ:Infinity,
    maxZ:-Infinity
  };

  for (let raw of text.split(/\r?\n/)) {
    let line = raw.trim();

    if (!line || line.startsWith("#")) continue;

    let match = line.match(/^(\S+)\s+(.*)$/);

    if (!match) continue;

    let key = match[1];
    let data = match[2].trim();

    if (key === "v") {
      positions.push("v " + data);

      let a = data.split(/\s+/).slice(0, 3).map(Number);

      if (a.length === 3 && a.every(Number.isFinite)) {
        let [x, y, z] = a;

        bounds.minX = Math.min(bounds.minX, x);
        bounds.maxX = Math.max(bounds.maxX, x);
        bounds.minY = Math.min(bounds.minY, y);
        bounds.maxY = Math.max(bounds.maxY, y);
        bounds.minZ = Math.min(bounds.minZ, z);
        bounds.maxZ = Math.max(bounds.maxZ, z);
      }
    } else if (key === "vt") {
      uvs.push("vt " + data);
    } else if (key === "vn") {
      normals.push("vn " + data);
    } else if (key === "usemtl") {
      material = data;
    } else if (key === "g" || key === "o") {
      objectName = data;
    } else if (key === "f") {
      let corners = data.split(/\s+/).map(corner => {
        let values = corner.split("/");
        let lengths = [positions.length, uvs.length, normals.length];

        return values.map((value, i) => {
          let n = Number(value);

          if (value && n < 0) return String(lengths[i] + n);

          return value;
        }).join("/");
      });

      if (corners.length < 3) continue;

      let id = material + "||" + objectName;

      if (!groups.has(id)) {
        groups.set(id, []);
        groupNames.set(id, {material, objectName});
      }

      for (let i = 1; i < corners.length - 1; i++) {
        groups.get(id).push([corners[0], corners[i], corners[i + 1]]);
        count++;
      }
    }
  }

  return {
    positions,
    uvs,
    normals,
    groups,
    groupNames,
    count,
    bounds
  };
}

function buildMaterialOBJ(triangles, obj) {
  let vertices = [];
  let uvs = [];
  let normals = [];
  let faces = [];

  let vm = new Map();
  let tm = new Map();
  let nm = new Map();

  function remap(value, map, source, output) {
    if (!value) return "";

    let index = Number(value);

    if (!Number.isInteger(index) || index === 0) return "";
    if (index < 0) index = source.length + index;
    if (index < 1 || index >= source.length) return "";

    if (!map.has(index)) {
      map.set(index, output.length + 1);
      output.push(source[index]);
    }

    return String(map.get(index));
  }

  for (let tri of triangles) {
    let result = tri.map(corner => {
      let [v, t, n] = corner.split("/");

      let vi = remap(v, vm, obj.positions, vertices);
      let ti = remap(t, tm, obj.uvs, uvs);
      let ni = remap(n, nm, obj.normals, normals);

      if (!vi) throw new Error("Invalid OBJ vertex: " + corner);
      if (ni) return `${vi}/${ti}/${ni}`;
      if (ti) return `${vi}/${ti}`;

      return vi;
    });

    faces.push("f " + result.join(" "));
  }

  return vertices.concat(uvs, normals, faces).join("\n") + "\n";
}

async function fetchMTL(name, objText = "") {
  let filenames = [];

  for (let match of objText.matchAll(/^\s*mtllib\s+(.+)$/gm)) {
    let filename = match[1].trim().replace(/\\/g, "/").split("/").pop();

    if (filename) filenames.push(filename);
  }

  filenames.push(name + ".mtl", name + "(1).mtl");

  for (let filename of [...new Set(filenames)]) {
    try {
      return await fetchText(filename);
    } catch (error) {}
  }

  return "";
}

function portfolioTextureSize(w, h) {
  const gl = drawingContext;

  const limit = Math.min(
    mobileDevice ? MOBILE.textureLimit : gl.getParameter(gl.MAX_TEXTURE_SIZE),
    gl.getParameter(gl.MAX_TEXTURE_SIZE)
  );

  if (!mobileDevice) {
    let ratio = Math.min(1, limit / Math.max(w, h));

    return {
      w:Math.max(1, Math.floor(w * ratio)),
      h:Math.max(1, Math.floor(h * ratio))
    };
  }

  const pot = n => Math.max(1, Math.min(
    limit,
    Math.pow(2, Math.floor(Math.log2(Math.max(1, n))))
  ));

  return {
    w:pot(w),
    h:pot(h)
  };
}

async function portfolioDecodeImage(filename) {
  const response = await fetch(filename, {cache:"default"});

  if (!response.ok) {
    throw new Error(filename + " HTTP " + response.status);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);

  try {
    return await new Promise((resolve, reject) => {
      const img = new window.Image();

      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Image decode failed: " + filename));

      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function portfolioCreateTexture(source) {
  const sourceCanvas = source.canvas || source.elt || source;

  const sourceWidth = sourceCanvas.naturalWidth || sourceCanvas.width;
  const sourceHeight = sourceCanvas.naturalHeight || sourceCanvas.height;

  if (!sourceWidth || !sourceHeight) {
    throw new Error("Invalid texture dimensions");
  }

  const size = portfolioTextureSize(sourceWidth, sourceHeight);

  const staging = document.createElement("canvas");

  staging.width = size.w;
  staging.height = size.h;

  const ctx = staging.getContext("2d", {
    willReadFrequently:true
  });

  if (!ctx) throw new Error("Texture canvas unavailable");

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.drawImage(
    sourceCanvas,
    0,
    0,
    sourceWidth,
    sourceHeight,
    0,
    0,
    size.w,
    size.h
  );

  const rgba = ctx.getImageData(0, 0, size.w, size.h);

  const result = createImage(size.w, size.h);

  result.loadPixels();

  if (typeof result.pixels.set === "function") {
    result.pixels.set(rgba.data);
  } else {
    for (let i = 0; i < rgba.data.length; i++) {
      result.pixels[i] = rgba.data[i];
    }
  }

  result.updatePixels();
  result.setModified?.(true);

  return result;
}

function portfolioTextureProbe(img) {
  if (!img || !img.width || !img.height) return null;

  const source = img.canvas || img.elt || img;

  const probe = document.createElement("canvas");

  probe.width = 32;
  probe.height = 32;

  const ctx = probe.getContext("2d", {
    willReadFrequently:true
  });

  if (!ctx) return null;

  try {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, 0, 0, 32, 32);

    const data = ctx.getImageData(0, 0, 32, 32).data;

    let bestValue = 0;
    let bestIndex = -1;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;

      let value = Math.max(data[i], data[i + 1], data[i + 2]);

      if (value > bestValue) {
        bestValue = value;
        bestIndex = i / 4;
      }
    }

    if (bestIndex < 0 || bestValue < 12) return null;

    return {
      u:(bestIndex % 32 + 0.5) / 32,
      v:(Math.floor(bestIndex / 32) + 0.5) / 32,
      value:bestValue
    };
  } catch (error) {
    console.warn("Texture probe failed:", error);

    return null;
  }
}

async function loadTextureSafe(filename, cache) {
  if (!filename) return null;
  if (cache.has(filename)) return cache.get(filename);

  let img = null;
  let lastError = null;

  try {
    if (mobileDevice) {
      const source = await portfolioDecodeImage(filename);

      img = portfolioCreateTexture(source);
    } else {
      img = await loadImage(filename);
    }

    if (!img || !img.width || !img.height) {
      throw new Error("Invalid texture: " + filename);
    }
  } catch (error) {
    lastError = error;
    img = null;
  }

  if (!img) {
    try {
      const source = mobileDevice
        ? await loadImage(filename)
        : await portfolioDecodeImage(filename);

      img = portfolioCreateTexture(source);

      if (!img || !img.width || !img.height) {
        throw new Error("Invalid fallback texture");
      }
    } catch (error) {
      lastError = error;
      img = null;
    }
  }

  if (img) {
    cache.set(filename, img);

    if (!textureReport.loaded.includes(filename)) {
      textureReport.loaded.push(filename);
    }

    textureReport.missing = textureReport.missing.filter(
      name => name !== filename
    );

    console.log(
      "TEXTURE READY:",
      filename,
      img.width + "x" + img.height
    );

    return img;
  }

  cache.set(filename, null);

  if (!textureReport.missing.includes(filename)) {
    textureReport.missing.push(filename);
  }

  console.warn("TEXTURE FAILED:", filename, lastError);

  return null;
}

function portfolioGeometryBounds(geometry) {
  if (!geometry?.vertices?.length) return null;

  let b = {
    minX:Infinity,
    maxX:-Infinity,
    minY:Infinity,
    maxY:-Infinity,
    minZ:Infinity,
    maxZ:-Infinity
  };

  for (let v of geometry.vertices) {
    b.minX = Math.min(b.minX, v.x);
    b.maxX = Math.max(b.maxX, v.x);
    b.minY = Math.min(b.minY, v.y);
    b.maxY = Math.max(b.maxY, v.y);
    b.minZ = Math.min(b.minZ, v.z);
    b.maxZ = Math.max(b.maxZ, v.z);
  }

  b.sizeX = b.maxX - b.minX;
  b.sizeY = b.maxY - b.minY;
  b.sizeZ = b.maxZ - b.minZ;
  b.centerY = (b.minY + b.maxY) * 0.5;

  return b;
}

function portfolioIsFloor(geometry, sceneName) {
  if (!LEVELS.includes(sceneName)) return false;

  const b = portfolioGeometryBounds(geometry);

  if (!b) return false;

  return b.sizeX >= 10 &&
    b.sizeZ >= 10 &&
    b.sizeY <= 1.5 &&
    Math.abs(b.centerY) <= 1.5;
}

function portfolioHasValidUV(geometry) {
  if (!geometry?.uvs?.length || !geometry?.vertices?.length) return false;

  let uv = geometry.uvs;

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  if (Array.isArray(uv[0])) {
    if (uv.length < geometry.vertices.length) return false;

    for (let pair of uv) {
      let u = Number(pair[0]);
      let v = Number(pair[1]);

      if (!Number.isFinite(u) || !Number.isFinite(v)) return false;

      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
  } else {
    if (uv.length < geometry.vertices.length * 2) return false;

    for (let i = 0; i + 1 < uv.length; i += 2) {
      let u = Number(uv[i]);
      let v = Number(uv[i + 1]);

      if (!Number.isFinite(u) || !Number.isFinite(v)) return false;

      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
  }

  return maxU - minU > 0.0001 && maxV - minV > 0.0001;
}

function portfolioGenerateFloorUV(geometry) {
  const b = portfolioGeometryBounds(geometry);

  if (!b) return false;

  let sizeX = Math.max(b.sizeX, 0.0001);
  let sizeZ = Math.max(b.sizeZ, 0.0001);

  let nested = Array.isArray(geometry.uvs?.[0]);

  geometry.uvs = [];

  for (let v of geometry.vertices) {
    let u = (v.x - b.minX) / sizeX;
    let t = (v.z - b.minZ) / sizeZ;

    if (nested) {
      geometry.uvs.push([u, t]);
    } else {
      geometry.uvs.push(u, t);
    }
  }

  return true;
}

async function portfolioResolveFloorTexture(sceneName, mapName, cache) {
  let candidates = [
    FLOOR_TEXTURE_OVERRIDES[sceneName],
    mapName,
    FLOOR_SETTINGS.fallbackTexture
  ].filter(Boolean);

  for (let filename of [...new Set(candidates)]) {
    let img = await loadTextureSafe(filename, cache);
    let probe = portfolioTextureProbe(img);

    if (img && probe) {
      return {
        image:img,
        probe:[probe.u, probe.v],
        filename
      };
    }

    try {
      const source = await portfolioDecodeImage(filename);

      img = portfolioCreateTexture(source);
      probe = portfolioTextureProbe(img);

      if (probe) {
        cache.set(filename, img);

        if (!textureReport.loaded.includes(filename)) {
          textureReport.loaded.push(filename);
        }

        textureReport.missing = textureReport.missing.filter(
          name => name !== filename
        );

        return {
          image:img,
          probe:[probe.u, probe.v],
          filename
        };
      }
    } catch (error) {
      console.warn("Floor texture retry failed:", filename, error);
    }
  }

  return null;
}

async function loadAsset(config, cache) {
  const name = config.name;
  const objFile = config.obj || name;
  const mtlFile = config.mtl || objFile;

  const objText = await fetchText(objFile + ".obj");
  const mtlText = await fetchMTL(mtlFile, objText);

  const materials = parseMTL(mtlText);
  const obj = parseOBJ(objText);

  const parts = [];

  for (const [id, faces] of obj.groups) {
    if (!faces.length) continue;

    const info = obj.groupNames.get(id);

    const m = materials[info.material] || {
      color:[190,190,190],
      map:null
    };

    try {
      const geometry = createModel(
        buildMaterialOBJ(faces, obj),
        ".obj",
        {
          normalize:false,
          flipV:MATERIAL_SETTINGS[name]?.flipV || false
        }
      );

      if (!geometry?.vertices?.length) continue;

      let hasUV = faces.some(
        tri => tri.some(corner => !!corner.split("/")[1])
      );

      let color = [...m.color];
      let image = null;
      let floorProbe = [0.5, 0.5];
      let textureName = "";

      const isFloor = portfolioIsFloor(geometry, name);

      if (isFloor) {
        const resolved = await portfolioResolveFloorTexture(
          name,
          m.map,
          cache
        );

        if (!hasUV || !portfolioHasValidUV(geometry)) {
          hasUV = portfolioGenerateFloorUV(geometry);
        }

        if (resolved && hasUV) {
          image = resolved.image;
          floorProbe = resolved.probe;
          textureName = resolved.filename;
          color = [255,255,255];

          console.log(
            "FLOOR READY:",
            name,
            info.objectName,
            textureName,
            image.width,
            image.height
          );
        } else {
          color = [...FLOOR_SETTINGS.fallbackColor];

          console.warn(
            "FLOOR FALLBACK:",
            name,
            info.objectName
          );
        }
      } else if (hasUV) {
        if (m.map) {
          image = await loadTextureSafe(m.map, cache);

          if (image) textureName = m.map;
        }

        if (!image && config.texture) {
          image = await loadTextureSafe(config.texture, cache);

          if (image) textureName = config.texture;
        }
      }

      parts.push({
        geometry,
        color,
        image,
        hasUV,
        isFloor,
        floorProbe,
        textureName,
        name:info.objectName,
        source:name
      });
    } catch (error) {
      console.error("Mesh skipped:", name, info.objectName, error);
    }

    await new Promise(resolve => setTimeout(resolve, 0));
  }

  if (!parts.length) {
    throw new Error(name + " has no usable meshes");
  }

  return {
    parts,
    bounds:obj.bounds
  };
}

async function loadEverything() {
  let version = ++loadVersion;

  endArtMode();
  resetSketchFrames();

  sceneError = "";
  textureReport = {loaded:[], missing:[]};

  let cache = new Map();

  try {
    let newScenes = {};

    for (let name of ROOM_FILES) {
      if (version !== loadVersion) return;

      sceneStatus = "LOADING " + name;

      newScenes[name] = await loadAsset({name}, cache);
    }

    if (version !== loadVersion) return;

    sceneStatus = "LOADING DoorFrame";

    let newFrame = await loadAsset({
      name:"DoorFrame",
      texture:DOOR_TEXTURE
    }, cache);

    if (version !== loadVersion) return;

    sceneStatus = "LOADING Door";

    let newDoor = await loadAsset({
      name:"Door",
      texture:DOOR_TEXTURE
    }, cache);

    if (version !== loadVersion) return;

    scenes = newScenes;
    frameModel = newFrame;
    doorModel = newDoor;

    prepareRenderWarmup();
  } catch (error) {
    if (version !== loadVersion) return;

    sceneStatus = "FAILED";
    sceneError = error.message || String(error);

    console.error(error);
  }
}

function prepareRenderWarmup() {
  warmupQueue = [];
  warmupIndex = 0;

  let assets = mobileDevice
    ? [scenes[currentWorld], frameModel, doorModel]
    : [...Object.values(scenes), frameModel, doorModel];

  for (let asset of assets) {
    if (!asset) continue;

    for (let part of asset.parts) {
      warmupQueue.push({part});
    }
  }

  for (let name of mobileDevice ? [currentWorld] : LEVELS) {
    warmupQueue.push({sketch:name});
  }

  warmupQueue.push({sketch:"Scene_0"});

  sceneStatus = "WARMING UP";
}

function warmupRenderFrame() {
  updateCamera();

  let start = performance.now();
  let count = 0;

  while (
    warmupIndex < warmupQueue.length &&
    count < WARMUP.maxItemsPerFrame
  ) {
    let item = warmupQueue[warmupIndex++];

    if (item.part) drawParts([item.part]);
    else if (item.sketch) drawSketchPlane(item.sketch);

    count++;

    if (performance.now() - start >= WARMUP.budgetMs) break;
  }

  if (warmupIndex >= warmupQueue.length) {
    warmupQueue = [];
    warmupIndex = 0;

    sceneStatus = "LOADED";

    syncSketchSources();
  }

  background(7,8,11);
}

function updateCamera() {
  let x = Math.sin(yaw) * Math.cos(pitch);
  let y = Math.sin(pitch);
  let z = -Math.cos(yaw) * Math.cos(pitch);

  camera(
    player.x,
    player.y,
    player.z,
    player.x + x,
    player.y + y,
    player.z + z,
    0,
    1,
    0
  );
}

function configureSurfaceShader(
  clipPlane = null,
  unlit = false,
  cutout = false,
  sketchSurface = false
) {
  noStroke();
  shader(surfaceShader);

  surfaceShader.setUniform("uFlashOn", flashlightOn ? 1 : 0);
  surfaceShader.setUniform("uCoreWidth", FLASHLIGHT.coreWidth);
  surfaceShader.setUniform("uHaloWidth", FLASHLIGHT.haloWidth);
  surfaceShader.setUniform("uFlashRange", FLASHLIGHT.range);
  surfaceShader.setUniform("uDistancePower", FLASHLIGHT.distancePower);

  surfaceShader.setUniform("uPortalClip", clipPlane ? 1 : 0);
  surfaceShader.setUniform("uClipPlaneEye", clipPlane || [0,0,0,99999]);

  surfaceShader.setUniform("uUnlit", unlit ? 1 : 0);
  surfaceShader.setUniform("uCutout", cutout ? 1 : 0);

  surfaceShader.setUniform("uSketchSurface", sketchSurface ? 1 : 0);
  surfaceShader.setUniform("uSketchOpacity", constrain(SKETCH_VISUAL.opacity, 0, 1));
  surfaceShader.setUniform("uEdgeFeather", constrain(SKETCH_VISUAL.edgeFeather, 0, 0.5));
  surfaceShader.setUniform("uEdgeBlur", Math.max(0, SKETCH_VISUAL.edgeBlur));
  surfaceShader.setUniform("uTextureSize", [SKETCH_PLANE.resolution, SKETCH_PLANE.resolution]);

  surfaceShader.setUniform("uMobile", mobileDevice ? 1 : 0);
  surfaceShader.setUniform("uFloor", 0);
  surfaceShader.setUniform("uFloorProbe", [0.5,0.5]);

  surfaceShader.setUniform(
    "uFloorFallbackColor",
    FLOOR_SETTINGS.fallbackColor.map(v => v / 255)
  );
}

function drawParts(parts, clipPlane = null) {
  if (!parts || !surfaceShader) return;

  configureSurfaceShader(clipPlane, false, false, false);

  for (let part of parts) {
    let setting = MATERIAL_SETTINGS[part.source] || MATERIAL_SETTINGS.Scene_1;
    let textured = !!(part.image && part.hasUV);

    let ambient = setting.ambient;

    if (mobileDevice) {
      ambient += MOBILE.ambientBoost;

      if (part.isFloor) {
        ambient = Math.max(ambient, FLOOR_SETTINGS.minimumAmbient);
      }
    }

    surfaceShader.setUniform("uAmbient", ambient);
    surfaceShader.setUniform("uFlashPower", setting.flash);

    surfaceShader.setUniform(
      "uBaseColor",
      textured ? [1,1,1] : part.color.map(v => v / 255)
    );

    surfaceShader.setUniform("uHasTexture", textured ? 1 : 0);

    surfaceShader.setUniform(
      "uAlbedoTexture",
      textured ? part.image : fallbackImage
    );

    surfaceShader.setUniform("uFloor", part.isFloor ? 1 : 0);
    surfaceShader.setUniform("uFloorProbe", part.floorProbe || [0.5,0.5]);

    model(part.geometry);
  }

  resetShader();
}

function drawTexturedPlane(
  img,
  w,
  h,
  clipPlane = null,
  cutout = false,
  sketchSurface = false
) {
  if (!img) return;

  let gl = drawingContext;
  let previousDepthMask = gl.getParameter(gl.DEPTH_WRITEMASK);

  configureSurfaceShader(clipPlane, true, cutout, sketchSurface);

  surfaceShader.setUniform("uAmbient", 1);
  surfaceShader.setUniform("uFlashPower", 0);
  surfaceShader.setUniform("uBaseColor", [1,1,1]);
  surfaceShader.setUniform("uHasTexture", 1);
  surfaceShader.setUniform("uAlbedoTexture", img);
  surfaceShader.setUniform("uTextureSize", [img.width, img.height]);

  try {
    if (sketchSurface) {
      blendMode(BLEND);

      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(
        gl.ONE,
        gl.ONE_MINUS_SRC_ALPHA,
        gl.ONE,
        gl.ONE_MINUS_SRC_ALPHA
      );

      gl.depthMask(false);
    }

    plane(w, h);
  } finally {
    gl.depthMask(previousDepthMask);

    resetShader();
  }
}

function drawWorld(name, clipPlane = null) {
  let asset = scenes[name];

  if (!asset) return;

  push();

  rotateX(Math.PI);
  scale(MODEL_SCALE);

  drawParts(asset.parts, clipPlane);

  pop();
}

function drawDoorFrameAt(p, clipPlane = null) {
  if (!frameModel) return;

  push();

  translate(p.x, 0, p.z);
  rotateY(p.angle);
  rotateX(Math.PI);
  scale(MODEL_SCALE);

  drawParts(frameModel.parts, clipPlane);

  pop();
}

function drawDoorPanelAt(p, angle = 0, clipPlane = null) {
  if (!doorModel) return;

  push();

  translate(p.x, 0, p.z);
  rotateY(p.angle);

  translate(DOOR.hingeX, 0, 0);
  rotateY(angle);
  translate(-DOOR.hingeX, 0, 0);

  rotateX(Math.PI);
  scale(MODEL_SCALE);

  drawParts(doorModel.parts, clipPlane);

  pop();
}

function drawLevelDoors(level, clipPlane = null) {
  let state = levelStates[level];

  if (!state) return;

  for (let p of state.doors) {
    drawDoorFrameAt(p, clipPlane);
    drawDoorPanelAt(p, p.panelAngle, clipPlane);
  }
}

function portalTriggerZ() {
  return PORTAL.frontZ - PORTAL_TRANSITION.lead;
}

function portalOpeningContains(x) {
  let clearance = DOOR.width / 2 - player.radius - 5;
  let padding = player.radius + PORTAL_TRANSITION.edgePadding;

  let left = Math.max(-clearance, PORTAL.left + padding);
  let right = Math.min(clearance, PORTAL.right - padding);

  return x >= left - 0.000001 && x <= right + 0.000001;
}

function doorPassable(state, p) {
  let destination = getDoorDestination(currentWorld);

  return state.selected === p.number &&
    p.open &&
    Math.abs(p.panelAngle) >= PORTAL_TRANSITION.openThreshold &&
    !!scenes[destination];
}

function getVisiblePortal() {
  let state = levelStates[currentWorld];

  if (!state || state.selected === null) return null;

  let p = doorAt(currentWorld, state.selected);

  if (!p || p.panelAngle > -0.25) return null;

  let local = doorLocal(p, player.x, player.z);

  if (
    local.z >= PORTAL.frontZ ||
    local.z < -1800 ||
    Math.abs(local.x) > 900
  ) return null;

  return p;
}

function portalVisible() {
  return !!getVisiblePortal();
}

function getPortalClipPlane(p) {
  let nx = Math.sin(p.angle);
  let nz = Math.cos(p.angle);

  let planeX = p.x + nx * PORTAL.frontZ;
  let planeZ = p.z + nz * PORTAL.frontZ;

  let sy = Math.sin(yaw);
  let cy = Math.cos(yaw);
  let sp = Math.sin(pitch);
  let cp = Math.cos(pitch);

  let eyeX = nx * cy + nz * sy;
  let eyeY = nx * (-sy * sp) + nz * (cy * sp);
  let eyeZ = nx * (-sy * cp) + nz * (cy * cp);

  let offset = nx * (player.x - planeX) + nz * (player.z - planeZ);

  return [eyeX, eyeY, eyeZ, offset];
}

function drawPortalRectangle(p, color = [255,255,255]) {
  resetShader();

  push();

  translate(p.x, 0, p.z);
  rotateY(p.angle);

  noStroke();
  fill(...color);

  beginShape(TRIANGLES);

  vertex(PORTAL.left, PORTAL.top, PORTAL.frontZ);
  vertex(PORTAL.right, PORTAL.top, PORTAL.frontZ);
  vertex(PORTAL.right, PORTAL.bottom, PORTAL.frontZ);

  vertex(PORTAL.left, PORTAL.top, PORTAL.frontZ);
  vertex(PORTAL.right, PORTAL.bottom, PORTAL.frontZ);
  vertex(PORTAL.left, PORTAL.bottom, PORTAL.frontZ);

  endShape();

  pop();
}

function drawPortalDestination(destination, p) {
  let clipPlane = getPortalClipPlane(p);

  drawWorld(destination, clipPlane);
  drawLevelDoors(destination, clipPlane);
  drawSketchPlane(destination, clipPlane);
}

function drawPortal() {
  if (!stencilAvailable) return;

  let p = getVisiblePortal();
  let destination = getDoorDestination(currentWorld);

  if (!p || !destination || !scenes[destination]) return;

  let gl = drawingContext;

  resetShader();

  try {
    gl.enable(gl.STENCIL_TEST);
    gl.enable(gl.DEPTH_TEST);

    gl.stencilMask(0xff);
    gl.clearStencil(0);
    gl.clear(gl.STENCIL_BUFFER_BIT);

    gl.stencilFunc(gl.ALWAYS, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);

    gl.colorMask(false, false, false, false);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);

    drawPortalRectangle(p);

    gl.stencilMask(0);
    gl.stencilFunc(gl.EQUAL, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);

    gl.colorMask(true, true, true, true);
    gl.disable(gl.DEPTH_TEST);

    drawPortalRectangle(
      p,
      portalDebug ? [240,20,220] : [7,8,11]
    );

    gl.colorMask(false, false, false, false);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);

    gl.depthFunc(gl.ALWAYS);
    gl.depthRange(1,1);

    drawPortalRectangle(p);

    gl.depthRange(0,1);
    gl.depthFunc(gl.LEQUAL);
    gl.colorMask(true, true, true, true);

    if (!portalDebug) {
      drawPortalDestination(destination, p);
    }

    gl.colorMask(false, false, false, false);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);

    drawPortalRectangle(p);
  } finally {
    gl.stencilMask(0xff);
    gl.disable(gl.STENCIL_TEST);

    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthRange(0,1);
    gl.depthFunc(gl.LEQUAL);

    resetShader();
  }
}

function updateDoorAnimation() {
  let state = levelStates[currentWorld];

  if (!state) return;

  let factor = 1 - Math.pow(
    0.88,
    Math.min(deltaTime / 16.667, 3)
  );

  for (let p of state.doors) {
    let target = p.open ? DOOR.openAngle : 0;

    p.panelAngle += (target - p.panelAngle) * factor;

    if (Math.abs(target - p.panelAngle) < 0.001) {
      p.panelAngle = target;
    }
  }
}

function draw() {
  background(7,8,11);

  if (loadingNotice) {
    loadingNotice.style.display = sceneStatus === "LOADED"
      ? "none"
      : "block";

    loadingNotice.textContent = sceneStatus +
      (sceneError ? " — " + sceneError : "");
  }

  try {
    if (sceneStatus === "WARMING UP") {
      warmupRenderFrame();

      if (hudVisible) updateHUD();

      return;
    }

    if (sceneStatus !== "LOADED") {
      if (hudVisible) updateHUD();

      return;
    }

    updateDoorAnimation();

    if (!artMode) updateMovement();

    updateCamera();
    updateVisibleSketchTextures();

    if (scenes[currentWorld]) {
      drawWorld(currentWorld);
      drawLevelDoors(currentWorld);

      if (portalVisible()) drawPortal();

      drawSketchPlane(currentWorld);
    }

    if (artMode) updateArtCursor();
    if (showColliders) drawColliders();
    if (hudVisible) updateHUD();
  } catch (error) {
    sceneStatus = "FAILED";
    sceneError = error.message || String(error);

    console.error("Render error:", error);

    if (loadingNotice) {
      loadingNotice.style.display = "block";
      loadingNotice.textContent = "RENDER ERROR — " + sceneError;
    }
  }
}

function tryDoor() {
  if (sceneStatus !== "LOADED" || artMode) return;

  let state = levelStates[currentWorld];

  if (!state) return;

  let candidate = findInteractableDoor();

  if (!candidate) return;

  let p = candidate.door;

  if (state.selected === p.number) {
    p.open = !p.open;
  } else {
    for (let other of state.doors) {
      other.open = false;
    }

    state.selected = p.number;
    p.open = true;
  }
}

function crossPortal(oldX, oldZ, newX, newZ) {
  let state = levelStates[currentWorld];

  if (!state || state.selected === null) return false;

  let p = doorAt(currentWorld, state.selected);

  if (!p || !doorPassable(state, p)) return false;

  let before = doorLocal(p, oldX, oldZ);
  let after = doorLocal(p, newX, newZ);

  let planeZ = portalTriggerZ();
  let dz = after.z - before.z;

  if (
    dz <= 0.000001 ||
    before.z >= PORTAL.frontZ ||
    after.z < planeZ
  ) return false;

  let t = constrain((planeZ - before.z) / dz, 0, 1);
  let hitX = before.x + (after.x - before.x) * t;

  if (!portalOpeningContains(hitX)) return false;

  let destination = getDoorDestination(currentWorld);

  if (!destination || !scenes[destination]) return false;

  let hitWorldX = oldX + (newX - oldX) * t;
  let hitWorldZ = oldZ + (newZ - oldZ) * t;

  endArtMode();

  for (let door of state.doors) {
    door.open = false;
    door.panelAngle = 0;
  }

  state.selected = null;

  currentWorld = destination;

  player.x = hitWorldX;
  player.z = hitWorldZ;

  let remainingX = (newX - oldX) * (1 - t);
  let remainingZ = (newZ - oldZ) * (1 - t);

  let nx = player.x + remainingX;
  let nz = player.z + remainingZ;

  if (canMoveTo(nx, nz)) {
    player.x = nx;
    player.z = nz;
  } else {
    if (canMoveTo(nx, player.z)) player.x = nx;
    if (canMoveTo(player.x, nz)) player.z = nz;
  }

  syncSketchSources();

  return true;
}

function updateMovement() {
  let f = -joystickY;
  let s = joystickX;

  if (pressedKeys.has("KeyW")) f++;
  if (pressedKeys.has("KeyS")) f--;
  if (pressedKeys.has("KeyA")) s--;
  if (pressedKeys.has("KeyD")) s++;

  blocked = false;

  let len = Math.hypot(f, s);

  if (len < 0.001) return;

  if (len > 1) {
    f /= len;
    s /= len;
  }

  let running = mobileRunning ||
    pressedKeys.has("ShiftLeft") ||
    pressedKeys.has("ShiftRight");

  let distance = (running ? player.runSpeed : player.speed) *
    Math.min(deltaTime / 16.667, 2);

  let dx = (
    Math.sin(yaw) * f +
    Math.cos(yaw) * s
  ) * distance;

  let dz = (
    -Math.cos(yaw) * f +
    Math.sin(yaw) * s
  ) * distance;

  let steps = Math.max(
    1,
    Math.ceil(Math.hypot(dx, dz) / PORTAL_TRANSITION.maxStep)
  );

  dx /= steps;
  dz /= steps;

  for (let i = 0; i < steps; i++) {
    let nx = player.x + dx;
    let nz = player.z + dz;

    if (canMoveTo(nx, nz)) {
      if (!crossPortal(player.x, player.z, nx, nz)) {
        player.x = nx;
        player.z = nz;
      }

      continue;
    }

    blocked = true;

    if (Math.abs(dx) > 0.000001 && canMoveTo(nx, player.z)) {
      if (crossPortal(player.x, player.z, nx, player.z)) continue;

      player.x = nx;
    }

    if (Math.abs(dz) > 0.000001 && canMoveTo(player.x, nz)) {
      if (!crossPortal(player.x, player.z, player.x, nz)) {
        player.z = nz;
      }
    }
  }
}

function getColliders() {
  return currentWorld === "Scene_0"
    ? commonColliders.concat(stationColliders, scene0Curtains)
    : commonColliders.concat(regularCurtains);
}

function canMoveTo(x, z) {
  if (!collisionEnabled) return true;

  for (let c of getColliders()) {
    if (playerBoxCollision(x, z, c)) return false;
  }

  let state = levelStates[currentWorld];

  if (!state) return true;

  for (let p of state.doors) {
    let local = doorLocal(p, x, z);

    let dx = Math.abs(local.x);
    let dz = Math.abs(local.z);

    if (dz >= DOOR.depth + player.radius) continue;
    if (dx >= DOOR.width / 2 + player.radius + 10) continue;

    if (!portalOpeningContains(local.x)) return false;
    if (!doorPassable(state, p)) return false;

    let before = doorLocal(p, player.x, player.z);

    if (before.z >= PORTAL.frontZ) return false;
  }

  return true;
}

function playerBoxCollision(x, z, c) {
  let top = player.y - 5;
  let bottom = player.y + player.height - 5;

  if (
    bottom <= c.y - c.h / 2 ||
    top >= c.y + c.h / 2
  ) return false;

  let dx = x - constrain(
    x,
    c.x - c.w / 2,
    c.x + c.w / 2
  );

  let dz = z - constrain(
    z,
    c.z - c.d / 2,
    c.z + c.d / 2
  );

  return dx * dx + dz * dz < player.radius * player.radius;
}

function drawColliders() {
  resetShader();

  for (let c of getColliders()) {
    push();

    translate(c.x, c.y, c.z);

    noFill();

    stroke(
      /Curtain/.test(c.name) ? 25 : 40,
      /Curtain/.test(c.name) ? 205 : 255,
      120
    );

    strokeWeight(2);

    box(c.w, c.h, c.d);

    pop();
  }

  let state = levelStates[currentWorld];

  if (!state) return;

  for (let p of state.doors) {
    push();

    translate(p.x, -126, p.z);
    rotateY(p.angle);

    noFill();
    stroke(255,185,45);
    strokeWeight(2);

    box(DOOR.width, 250, DOOR.depth);

    stroke(60,220,150);

    line(0, 0, -130, 0, 0, -45);
    line(0, 0, -45, -15, 0, -65);
    line(0, 0, -45, 15, 0, -65);

    pop();
  }
}

function setupInput() {
  canvas.elt.addEventListener("contextmenu", e => {
    e.preventDefault();
  });

  canvas.elt.addEventListener("pointerdown", e => {
    if (e.pointerType === "touch") {
      e.preventDefault();

      if (artMode) {
        if (artPointer !== null) return;

        artPointer = e.pointerId;

        artX = e.clientX;
        artY = e.clientY;

        try {
          canvas.elt.setPointerCapture(e.pointerId);
        } catch (error) {}

        pressArtMouse();
      } else {
        if (lookPointer !== null) return;

        lookPointer = e.pointerId;

        lookLastX = e.clientX;
        lookLastY = e.clientY;

        try {
          canvas.elt.setPointerCapture(e.pointerId);
        } catch (error) {}
      }

      return;
    }

    if (e.button === 2 || artMode) return;
    if (e.button !== 0) return;

    canvas.elt.focus();

    if (
      document.pointerLockElement !== canvas.elt &&
      canvas.elt.requestPointerLock
    ) {
      try {
        let promise = canvas.elt.requestPointerLock();

        if (promise?.catch) promise.catch(() => {});
      } catch (error) {}
    }
  });

  document.addEventListener("mousedown", e => {
    if (mobileDevice) return;

    if (
      e.target !== canvas.elt &&
      document.pointerLockElement !== canvas.elt
    ) return;

    if (e.button === 2) {
      e.preventDefault();

      if (document.pointerLockElement === canvas.elt) {
        beginArtMode();
      } else {
        beginArtMode(e.clientX, e.clientY);
      }
    }

    if (e.button === 0 && artMode) {
      e.preventDefault();

      if (document.pointerLockElement !== canvas.elt) {
        artX = e.clientX;
        artY = e.clientY;
      }

      pressArtMouse();
    }
  });

  document.addEventListener("mouseup", e => {
    if (mobileDevice) return;

    if (e.button === 2) {
      endArtMode();
    } else if (e.button === 0 && artMode) {
      releaseArtMouse();
    }
  });

  document.addEventListener("mousemove", e => {
    if (mobileDevice && document.pointerLockElement !== canvas.elt) return;

    let rightHeld = (e.buttons & 2) !== 0;
    let leftHeld = (e.buttons & 1) !== 0;

    if (
      !artMode &&
      rightHeld &&
      (
        e.target === canvas.elt ||
        document.pointerLockElement === canvas.elt
      )
    ) {
      if (document.pointerLockElement === canvas.elt) {
        beginArtMode();
      } else {
        beginArtMode(e.clientX, e.clientY);
      }
    }

    if (artMode) {
      if (!rightHeld) {
        endArtMode();
        return;
      }

      if (document.pointerLockElement === canvas.elt) {
        artX += e.movementX || 0;
        artY += e.movementY || 0;
      } else {
        artX = e.clientX;
        artY = e.clientY;
      }

      updateArtCursor();

      if (leftHeld && !artMouseDown) pressArtMouse();
      else if (!leftHeld && artMouseDown) releaseArtMouse();

      sendArtMove();

      return;
    }

    if (document.pointerLockElement === canvas.elt) {
      updateLook(e.movementX, e.movementY);
    } else if (e.buttons === 1) {
      updateLook(e.movementX, e.movementY);
    }
  });

  document.addEventListener("pointermove", e => {
    if (e.pointerType !== "touch") return;

    if (artMode && e.pointerId === artPointer) {
      artX = e.clientX;
      artY = e.clientY;

      sendArtMove();

      return;
    }

    if (!artMode && e.pointerId === lookPointer) {
      let dx = e.clientX - lookLastX;
      let dy = e.clientY - lookLastY;

      lookLastX = e.clientX;
      lookLastY = e.clientY;

      updateLook(dx, dy, MOBILE.lookSensitivity);
    }
  });

  function finishPointer(e, canceled = false) {
    if (e.pointerType === "touch") {
      if (e.pointerId === artPointer) {
        artX = e.clientX;
        artY = e.clientY;

        releaseArtMouse(!canceled);

        artPointer = null;
      }

      if (e.pointerId === lookPointer) {
        lookPointer = null;
      }

      return;
    }

    if (canceled && artMode) {
      endArtMode();
    }
  }

  document.addEventListener("pointerup", e => {
    finishPointer(e);
  });

  document.addEventListener("pointercancel", e => {
    finishPointer(e, true);
  });

  canvas.elt.addEventListener("wheel", e => {
    if (!artMode) return;

    e.preventDefault();

    sendArtWheel(e);
  }, {passive:false});

  document.addEventListener("keydown", e => {
    if (artMode) {
      e.preventDefault();

      if (e.code === "Escape") {
        endArtMode();
        return;
      }

      let data = {
        key:e.key,
        code:e.code,
        keyCode:e.keyCode,
        repeat:e.repeat,
        shiftKey:e.shiftKey,
        ctrlKey:e.ctrlKey,
        altKey:e.altKey,
        metaKey:e.metaKey
      };

      artKeys.set(e.code, data);

      dispatchArtKey("keydown", data);

      if (
        e.key.length === 1 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        dispatchArtKey("keypress", {
          ...data,
          keyCode:e.key.charCodeAt(0)
        });
      }

      return;
    }

    if (e.code === "Tab") {
      e.preventDefault();

      if (e.repeat) return;

      hudVisible = !hudVisible;

      if (hudVisible) {
        hud.show();
        updateHUD();
      } else {
        hud.hide();
      }

      return;
    }

    if (["KeyW","KeyA","KeyS","KeyD","Space"].includes(e.code)) {
      e.preventDefault();
    }

    pressedKeys.add(e.code);

    if (e.repeat) return;

    if (e.code === "KeyF") {
      flashlightOn = !flashlightOn;

      document.getElementById("portfolio-light")
        ?.classList.toggle("active", flashlightOn);
    }

    if (e.code === "KeyE") tryDoor();
    if (e.code === "KeyB") showColliders = !showColliders;
    if (e.code === "KeyC") collisionEnabled = !collisionEnabled;
    if (e.code === "KeyP") portalDebug = !portalDebug;
    if (e.code === "KeyR") resetPlayer();
    if (e.code === "KeyL") loadEverything();
  });

  document.addEventListener("keyup", e => {
    pressedKeys.delete(e.code);

    if (!artMode) return;

    let data = artKeys.get(e.code);

    if (data) {
      dispatchArtKey("keyup", {
        ...data,
        repeat:false
      });

      artKeys.delete(e.code);
    }
  });

  window.addEventListener("blur", () => {
    endArtMode();

    pressedKeys.clear();
    resetJoystick();

    mobileRunning = false;
    lookPointer = null;

    document.getElementById("portfolio-run")
      ?.classList.remove("active");
  });

  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement !== canvas.elt) {
      pressedKeys.clear();

      endArtMode();
    }
  });

  window.addEventListener("pagehide", () => {
    for (let name of Object.keys(sketchFrames)) {
      removeSketchFrame(name);
    }
  });
}

function updateLook(dx, dy, sensitivity = 0.0025) {
  if (artMode) return;

  yaw += dx * sensitivity;

  pitch = constrain(
    pitch + dy * sensitivity,
    -Math.PI * 0.48,
    Math.PI * 0.48
  );
}

function resetPlayer() {
  endArtMode();

  currentWorld = "Scene_1";

  player.x = spawn.x;
  player.y = spawn.y;
  player.z = spawn.z;

  yaw = spawn.yaw;
  pitch = spawn.pitch;

  pressedKeys.clear();
  resetJoystick();

  mobileRunning = false;
  lookPointer = null;

  resetSketchFrames();
  prepareLevels();

  if (sceneStatus === "LOADED") {
    syncSketchSources();
  }
}

function setupHUD() {
  hud = createDiv("");

  let styles = {
    position:"fixed",
    left:"20px",
    top:"20px",
    maxWidth:"min(570px, calc(100vw - 40px))",
    overflowWrap:"anywhere",
    fontFamily:"monospace",
    fontSize:"13px",
    lineHeight:"1.7",
    color:"white",
    background:"rgba(0,0,0,0.68)",
    padding:"12px 16px",
    pointerEvents:"none",
    zIndex:"9999"
  };

  for (let [k, v] of Object.entries(styles)) {
    hud.style(k, v);
  }

  hud.hide();
}

function getSketchStatus(name) {
  if (name === "Scene_0") return "FINAL CODE";
  if (!LEVELS.includes(name)) return "NONE";

  if (!getSketchFactory(SKETCH_SOURCES[name])) {
    return "MISSING " + SKETCH_SOURCES[name];
  }

  return sketchFrames[name]?.status || "NOT LOADED";
}

function getFloorStatus(name) {
  let asset = scenes[name];

  if (!asset) return "NOT LOADED";

  let floors = asset.parts.filter(part => part.isFloor);

  if (!floors.length) return "NOT DETECTED";

  return floors.map(part => {
    if (part.image) {
      return `${part.textureName || "TEXTURE"} ${part.image.width}x${part.image.height}`;
    }

    return "FALLBACK";
  }).join(" | ");
}

function updateHUD() {
  let state = levelStates[currentWorld];
  let destination = getDoorDestination(currentWorld);
  let candidate = findInteractableDoor();

  let selected = state && state.selected !== null
    ? doorAt(currentWorld, state.selected)
    : null;

  let sketch = LEVELS.includes(currentWorld) || currentWorld === "Scene_0"
    ? getSketchPlaneTransform(currentWorld)
    : null;

  let counts = LEVELS.map(
    name => name + ": " + doorCounts[name]
  ).join(" | ");

  let ambient = (
    MATERIAL_SETTINGS[currentWorld]?.ambient || 0.29
  ) + (mobileDevice ? MOBILE.ambientBoost : 0);

  hud.html(
    `WINSTON'S CC PORTFOLIO HOUSE<br>` +
    `Device: ${mobileDevice ? "MOBILE" : "DESKTOP"}<br>` +
    `Mode: ${artMode ? "SKETCH INTERACTION" : "NAVIGATION"}<br>` +
    `Scene: ${currentWorld} | Assets: ${sceneStatus}<br>` +
    (sceneError ? `Error: ${escapeHTML(sceneError)}<br>` : "") +
    `Textures: ${textureReport.loaded.length} loaded | ${textureReport.missing.length} missing<br>` +
    `Floor: ${escapeHTML(getFloorStatus(currentWorld))}<br>` +
    `Ambient: ${ambient.toFixed(2)}<br>` +
    `FOV: ${(viewFOV * 180 / Math.PI).toFixed(1)}<br>` +
    `Stencil: ${stencilAvailable ? "READY" : "UNAVAILABLE"}<br>` +
    `Door Count: ${state ? state.doors.length : 0}<br>` +
    `Recorded: ${counts}<br>` +
    `Final Code: ${finalCode}<br>` +
    `Selected Door: ${selected ? selected.number : "--"}<br>` +
    `Destination: ${destination || "FINAL ROOM"}<br>` +
    `Interactable: ${candidate ? "YES" : "NONE"}<br>` +
    `Portal: ${portalVisible() ? "VISIBLE" : "HIDDEN"}<br>` +
    `Sketch: ${escapeHTML(getSketchStatus(currentWorld))}<br>` +
    (destination ? `Next Sketch: ${escapeHTML(getSketchStatus(destination))}<br>` : "") +
    (sketch ? `Sketch Size: ${sketch.size.toFixed(0)}<br>` : "") +
    `Flashlight: ${flashlightOn ? "ON" : "OFF"}<br>` +
    `Position: ${player.x.toFixed(1)}, ${player.y.toFixed(1)}, ${player.z.toFixed(1)}<br>` +
    `Yaw: ${(yaw * 180 / Math.PI).toFixed(1)} | Pitch: ${(pitch * 180 / Math.PI).toFixed(1)}<br>` +
    `Collision: ${collisionEnabled ? (blocked ? "BLOCKED" : "ON") : "OFF"}<br>` +
    `FPS: ${frameRate().toFixed(1)}<br>` +
    `WASD Move | Shift Run | Mouse Look<br>` +
    `E Door | F Flashlight | Hold RMB Art<br>` +
    `Tab UI | R Restart | L Reload`
  );
}

function windowResized() {
  if (!canvas) return;

  releaseArtMouse(false);

  artPointer = null;
  lookPointer = null;

  resetJoystick();

  mobileRunning = false;

  document.getElementById("portfolio-run")
    ?.classList.remove("active");

  resizeCanvas(windowWidth, windowHeight);

  applyProjection();

  if (artMode) updateArtCursor();
}

window.__portfolioReadModel = async function(filename) {
  const text = await fetchText(filename);
  const obj = parseOBJ(text);

  const base = filename.replace(/\.obj$/i, "");

  const materials = parseMTL(
    await fetchMTL(base, text)
  );

  for (const match of text.matchAll(/^\s*mtllib\s+(.+)$/gm)) {
    try {
      const mtlName = match[1]
        .trim()
        .replace(/\\/g, "/")
        .split("/")
        .pop();

      Object.assign(
        materials,
        parseMTL(await fetchText(mtlName))
      );
    } catch (error) {}
  }

  const parts = [];

  for (const [id, faces] of obj.groups) {
    if (!faces.length) continue;

    const info = obj.groupNames.get(id);

    parts.push({
      text:buildMaterialOBJ(faces, obj),
      color:materials[info.material]?.color || [190,190,190]
    });
  }

  if (!parts.length) {
    throw new Error("OBJ has no faces: " + filename);
  }

  return parts;
};