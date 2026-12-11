function P_4() {
  let unit = null, parts = [], input, statusG;
  let ready = false, loading = false, message = "LOADING OBJ";
  let normalMode = false;

  const MODEL = "reversibleRhombus_unit.obj";
  const mobile = navigator.maxTouchPoints > 0;

  let cols = 20;
  let rows = 20;
  let spacingX = 1.73;
  let spacingZ = 1.50;
  let modelScale = 28;
  let units = [];

  let camMode = 1;

  let camX = 0;
  let camY = -700;
  let camZ = 0;

  let targetCamX = 0;
  let targetCamY = -700;
  let targetCamZ = 0;

  let upX = 0;
  let upY = 0;
  let upZ = 1;

  let targetUpX = 0;
  let targetUpY = 0;
  let targetUpZ = 1;

  let orthoSize = 300;

  let flipDuration = 650;
  let rippleSpeed = 0.021;
  let rippleThickness = 1.5;

  let ripples = [];
  let nextRippleID = 0;

  function setup() {
    pixelDensity(1);

    input = createCanvas(600, 600, WEBGL).elt;

    window.__portfolioInputCanvas = input;

    input.style.touchAction = "none";
    input.style.userSelect = "none";

    frameRate(mobile ? 20 : 30);

    statusG = createGraphics(600, 600);
    statusG.pixelDensity(1);

    createUnits();
    setupInteraction();
    loadUnit();
  }

  function setupInteraction() {
    input.addEventListener("mousedown", handleMousePress, true);

    input.addEventListener("pointerdown", event => {
      if (event.pointerType !== "touch") return;

      event.preventDefault();

      handlePosition(event.clientX, event.clientY);
    }, {passive:false});

    input.addEventListener("contextmenu", event => {
      event.preventDefault();
    });
  }

  function handleMousePress(event) {
    if (event.button !== 0) return;

    event.preventDefault();

    handlePosition(event.clientX, event.clientY);
  }

  function handlePosition(clientX, clientY) {
    if (!ready || (camMode !== 1 && camMode !== 2)) return;

    let rect = input.getBoundingClientRect();

    if (!rect.width || !rect.height) return;

    let mx = (clientX - rect.left) / rect.width * width;
    let my = (clientY - rect.top) / rect.height * height;

    if (mx < 0 || mx > width || my < 0 || my > height) return;

    triggerRippleAtScreenPosition(mx, my);
  }

  function triggerRippleAtScreenPosition(mx, my) {
    let cameraLength = Math.hypot(camX, camY, camZ);

    if (cameraLength < 0.0001) return;

    let zx = camX / cameraLength;
    let zy = camY / cameraLength;
    let zz = camZ / cameraLength;

    let rx = upY * zz - upZ * zy;
    let ry = upZ * zx - upX * zz;
    let rz = upX * zy - upY * zx;

    let rightLength = Math.hypot(rx, ry, rz);

    if (rightLength < 0.0001) return;

    rx /= rightLength;
    ry /= rightLength;
    rz /= rightLength;

    let dx = zy * rz - zz * ry;
    let dy = zz * rx - zx * rz;
    let dz = zx * ry - zy * rx;

    let screenLocalX = map(mx, 0, width, -orthoSize, orthoSize);
    let screenLocalY = map(my, 0, height, -orthoSize, orthoSize);

    let closest = null;
    let closestDistance = Infinity;

    for (let u of units) {
      let ux = u.x * modelScale;
      let uz = u.z * modelScale;

      let projectedX = ux * rx + uz * rz;
      let projectedY = ux * dx + uz * dz;

      let distance = Math.hypot(
        projectedX - screenLocalX,
        projectedY - screenLocalY
      );

      if (distance < closestDistance) {
        closestDistance = distance;
        closest = u;
      }
    }

    if (closest) createRipple(closest.x, closest.z);
  }

  function timeout(promise, ms) {
    let timer;

    return Promise.race([
      Promise.resolve(promise),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("Model load timeout"));
        }, ms);
      })
    ]).finally(() => clearTimeout(timer));
  }

  function valid(geometry) {
    return geometry?.vertices?.length > 0 &&
      geometry?.faces?.length > 0;
  }

  async function loadUnit() {
    if (loading) return;

    loading = true;
    ready = false;

    unit = null;
    parts = [];

    let firstError = "";

    try {
      message = "LOADING OBJ THROUGH MAIN";

      if (
        window.parent === window ||
        typeof window.parent.__portfolioReadModel !== "function"
      ) {
        throw new Error("Main model reader unavailable");
      }

      const data = await timeout(
        window.parent.__portfolioReadModel(MODEL),
        20000
      );

      for (const part of data) {
        const geometry = await createModel(
          part.text,
          ".obj",
          {normalize:false}
        );

        if (valid(geometry)) {
          parts.push({
            geometry,
            color:part.color
          });
        }
      }

      if (!parts.length) throw new Error("No usable OBJ faces");

      ready = true;

    } catch (error) {
      firstError = error.message || String(error);

      parts = [];

      try {
        message = "LOADING OBJ DIRECTLY";

        unit = await timeout(loadModel(MODEL), 10000);

        if (!valid(unit)) throw new Error("Empty geometry");

        ready = true;

      } catch (error) {
        unit = null;

        message = "MODEL LOAD FAILED\n" +
          firstError + "\n" +
          (error.message || error);
      }

    } finally {
      loading = false;
    }
  }

  function createUnits() {
    units = [];

    let totalWidth = (cols - 1) * spacingX;
    let totalHeight = (rows - 1) * spacingZ;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        let x = col * spacingX - totalWidth / 2;
        let z = row * spacingZ - totalHeight / 2;

        if (row % 2 === 1) x += spacingX / 2;

        units.push({
          row,
          col,
          x,
          z,
          angle:0,
          startAngle:0,
          targetAngle:0,
          startTime:0,
          flipping:false,
          pendingFlips:0,
          triggeredRipples:new Set()
        });
      }
    }
  }

  function drawStatus() {
    resetShader();

    camera(0, 0, 700, 0, 0, 0, 0, 1, 0);
    ortho(-300, 300, -300, 300, 1, 3000);

    statusG.background(10, 15, 20);
    statusG.noStroke();
    statusG.fill(235);
    statusG.textFont("monospace");
    statusG.textSize(16);
    statusG.textAlign(CENTER, CENTER);

    statusG.text("P_4\n\n" + message, 40, 40, 520, 520);

    image(statusG, -300, -300, 600, 600);
  }

  function draw() {
    background(10, 15, 20);

    if (!ready) {
      drawStatus();
      return;
    }

    try {
      camX = lerp(camX, targetCamX, 0.06);
      camY = lerp(camY, targetCamY, 0.06);
      camZ = lerp(camZ, targetCamZ, 0.06);

      upX = lerp(upX, targetUpX, 0.06);
      upY = lerp(upY, targetUpY, 0.06);
      upZ = lerp(upZ, targetUpZ, 0.06);

      camera(
        camX, camY, camZ,
        0, 0, 0,
        upX, upY, upZ
      );

      ortho(
        -orthoSize, orthoSize,
        -orthoSize, orthoSize,
        1, 3000
      );

      if (normalMode) {
        normalMaterial();
      } else {
        fill(255);
        ambientLight(255);
      }

      updateRipples();
      updateUnits();
      drawGrid();

    } catch (error) {
      ready = false;

      message = "RENDER FAILED\n" + (error.message || error);

      drawStatus();
    }
  }

  function updateRipples() {
    let now = millis();

    for (let ripple of ripples) {
      let radius = (now - ripple.startTime) * rippleSpeed;

      for (let u of units) {
        if (u.triggeredRipples.has(ripple.id)) continue;

        let dx = u.x - ripple.x;
        let dz = u.z - ripple.z;

        let distance = Math.hypot(dx, dz);

        if (distance <= radius + rippleThickness) {
          u.triggeredRipples.add(ripple.id);

          requestFlip(u);
        }
      }
    }

    let maxDistance = Math.hypot(
      cols * spacingX,
      rows * spacingZ
    );

    for (let i = ripples.length - 1; i >= 0; i--) {
      let radius = (now - ripples[i].startTime) * rippleSpeed;

      if (radius > maxDistance + 5) {
        let id = ripples[i].id;

        for (let u of units) u.triggeredRipples.delete(id);

        ripples.splice(i, 1);
      }
    }
  }

  function updateUnits() {
    let now = millis();

    for (let u of units) {
      if (!u.flipping && u.pendingFlips > 0) {
        u.pendingFlips--;

        beginFlip(u);
      }

      if (!u.flipping) continue;

      let progress = constrain(
        (now - u.startTime) / flipDuration,
        0, 1
      );

      let eased = progress * progress * (3 - 2 * progress);

      u.angle = lerp(u.startAngle, u.targetAngle, eased);

      if (progress >= 1) {
        u.angle = u.targetAngle;
        u.flipping = false;

        if (u.pendingFlips > 0) {
          u.pendingFlips--;

          beginFlip(u);
        }
      }
    }
  }

  function requestFlip(u) {
    if (u.flipping) {
      u.pendingFlips++;
      return;
    }

    beginFlip(u);
  }

  function beginFlip(u) {
    u.startAngle = u.angle;
    u.targetAngle = u.angle + PI;
    u.startTime = millis();
    u.flipping = true;
  }

  function drawGrid() {
    noStroke();

    for (let u of units) {
      push();

      translate(u.x * modelScale, 0, u.z * modelScale);
      scale(modelScale);
      rotateZ(u.angle);

      if (unit) {
        model(unit);
      } else {
        for (let part of parts) {
          if (!normalMode) fill(...part.color);

          model(part.geometry);
        }
      }

      pop();
    }
  }

  function createRipple(x, z) {
    ripples.push({
      id:nextRippleID++,
      x,
      z,
      startTime:millis()
    });
  }

  function flipAll() {
    for (let u of units) requestFlip(u);
  }

  function keyPressed(event) {
    const pressed = String(event?.key || key || "").toLowerCase();

    if (pressed === "1") {
      camMode = 1;

      targetCamX = 0;
      targetCamY = -700;
      targetCamZ = 0;

      targetUpX = 0;
      targetUpY = 0;
      targetUpZ = 1;
    }

    if (pressed === "2") {
      camMode = 2;

      targetCamX = 500;
      targetCamY = -500;
      targetCamZ = 500;

      targetUpX = 0;
      targetUpY = 1;
      targetUpZ = 0;
    }

    if (pressed === "3") {
      camMode = 3;

      targetCamX = 700;
      targetCamY = 0;
      targetCamZ = 0;

      targetUpX = 0;
      targetUpY = 1;
      targetUpZ = 0;
    }

    if (pressed === " " && ready) flipAll();

    if (pressed === "v") normalMode = !normalMode;

    if (pressed === "r" && !ready) loadUnit();

    return false;
  }
}