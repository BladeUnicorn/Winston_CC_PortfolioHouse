function P_1() {

  let sketchCanvas;
  let points = [];
  let distances = [];

  let n = 35;
  let noiseSpeed = 0.002;
  let maxDistance = 220;
  let mouseRadius = 280;
  let mouseForce = 0.08;

  let artworkMouseX = 0;
  let artworkMouseY = 0;
  let pointerReady = false;

  let palette = [
    [255, 80, 100],
    [255, 180, 80],
    [240, 230, 100],
    [80, 220, 160],
    [80, 160, 255],
    [180, 100, 255]
  ];

  function setup() {
    pixelDensity(1);

    sketchCanvas = createCanvas(windowWidth, windowHeight);

    frameRate(60);

    window.__portfolioInputCanvas = sketchCanvas.elt;

    Object.assign(sketchCanvas.elt.style, {
      display:"block",
      position:"fixed",
      left:"0",
      top:"0",
      width:"100%",
      height:"100%",
      touchAction:"none",
      outline:"none"
    });

    Object.assign(document.body.style, {
      margin:"0",
      padding:"0",
      overflow:"hidden",
      background:"#000",
      touchAction:"none"
    });

    artworkMouseX = width / 2;
    artworkMouseY = height / 2;

    createPoints();
    setupArtworkInput();
  }

  function createPoints() {
    points = [];
    distances = [];

    for (let i = 0; i < n; i++) {
      points.push({
        x:random(width),
        y:random(height),
        vx:random(-1, 1),
        vy:random(-1, 1),
        noiseX:random(10000),
        noiseY:random(10000),
        color:palette[i % palette.length],
        size:random(2, 5),
        phase:random(TWO_PI),
        life:random(0.5, 1)
      });

      distances.push(new Float32Array(n));
    }
  }

  function setArtworkPointer(u, v) {
    if (!Number.isFinite(u) || !Number.isFinite(v)) return;

    artworkMouseX = constrain(u, 0, 1) * width;
    artworkMouseY = constrain(v, 0, 1) * height;

    pointerReady = true;
  }

  function setupArtworkInput() {
    window.__portfolioPointerHandler = function(pointer) {
      if (!pointer || !pointer.active) return;
      if (pointer.inside === false) return;

      setArtworkPointer(pointer.u, pointer.v);
    };

    function readNativePointer(event) {
      let rect = sketchCanvas.elt.getBoundingClientRect();

      if (!rect.width || !rect.height) return;

      let u = (event.clientX - rect.left) / rect.width;
      let v = (event.clientY - rect.top) / rect.height;

      if (u < 0 || u > 1 || v < 0 || v > 1) return;

      setArtworkPointer(u, v);
    }

    sketchCanvas.elt.addEventListener("mousemove", readNativePointer);
    sketchCanvas.elt.addEventListener("mousedown", readNativePointer);

    sketchCanvas.elt.addEventListener("pointermove", readNativePointer);
    sketchCanvas.elt.addEventListener("pointerdown", readNativePointer);

    sketchCanvas.elt.addEventListener("touchstart", event => {
      if (!event.touches.length) return;

      event.preventDefault();

      readNativePointer(event.touches[0]);
    }, {passive:false});

    sketchCanvas.elt.addEventListener("touchmove", event => {
      if (!event.touches.length) return;

      event.preventDefault();

      readNativePointer(event.touches[0]);
    }, {passive:false});
  }

  function updateArtworkPointer() {
    let pointer = window.__portfolioPointer;

    if (!pointer || !pointer.active) return;
    if (pointer.inside === false) return;

    setArtworkPointer(pointer.u, pointer.v);
  }

  function draw() {
    background(0);

    updateArtworkPointer();
    updatePoints();
    updateDistances();

    drawTriangles();
    drawConnections();
    drawPoints();
  }

  function updatePoints() {
    let t = frameCount * noiseSpeed;
    let dt = constrain(deltaTime / 16.667, 0, 2);

    for (let p of points) {
      let nx = noise(p.noiseX + t) * 2 - 1;
      let ny = noise(p.noiseY + t) * 2 - 1;

      p.vx += nx * 0.08 * dt;
      p.vy += ny * 0.08 * dt;

      if (pointerReady) {
        let dx = artworkMouseX - p.x;
        let dy = artworkMouseY - p.y;
        let d = Math.hypot(dx, dy);

        if (d < mouseRadius && d > 0.001) {
          let strength = (1 - d / mouseRadius) * mouseForce;

          p.vx += dx / d * strength * dt;
          p.vy += dy / d * strength * dt;
        }
      }

      p.vx *= Math.pow(0.985, dt);
      p.vy *= Math.pow(0.985, dt);

      let speed = Math.hypot(p.vx, p.vy);

      if (speed > 3) {
        p.vx = p.vx / speed * 3;
        p.vy = p.vy / speed * 3;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.x < -10) p.x = width + 10;
      if (p.x > width + 10) p.x = -10;

      if (p.y < -10) p.y = height + 10;
      if (p.y > height + 10) p.y = -10;

      p.life = 0.65 + sin(frameCount * 0.025 + p.phase) * 0.35;
    }
  }

  function updateDistances() {
    for (let i = 0; i < n; i++) {
      distances[i][i] = 0;

      for (let j = i + 1; j < n; j++) {
        let a = points[i];
        let b = points[j];

        let d = Math.hypot(a.x - b.x, a.y - b.y);

        distances[i][j] = d;
        distances[j][i] = d;
      }
    }
  }

  function drawTriangles() {
    noStroke();

    for (let i = 0; i < n - 2; i++) {
      let a = points[i];

      for (let j = i + 1; j < n - 1; j++) {
        let dab = distances[i][j];

        if (dab >= maxDistance) continue;

        let b = points[j];

        for (let k = j + 1; k < n; k++) {
          let dac = distances[i][k];
          let dbc = distances[j][k];

          if (dac >= maxDistance || dbc >= maxDistance) continue;

          let c = points[k];

          let averageDistance = (dab + dac + dbc) / 3;
          let strength = 1 - averageDistance / maxDistance;

          let r = (a.color[0] + b.color[0] + c.color[0]) / 3;
          let g = (a.color[1] + b.color[1] + c.color[1]) / 3;
          let bl = (a.color[2] + b.color[2] + c.color[2]) / 3;

          let life = (a.life + b.life + c.life) / 3;
          let alpha = strength * life * 38;

          fill(r, g, bl, alpha);

          triangle(a.x, a.y, b.x, b.y, c.x, c.y);
        }
      }
    }
  }

  function drawConnections() {
    strokeWeight(0.8);

    for (let i = 0; i < n - 1; i++) {
      let a = points[i];

      for (let j = i + 1; j < n; j++) {
        let d = distances[i][j];

        if (d >= maxDistance) continue;

        let b = points[j];

        let strength = 1 - d / maxDistance;

        let r = (a.color[0] + b.color[0]) / 2;
        let g = (a.color[1] + b.color[1]) / 2;
        let bl = (a.color[2] + b.color[2]) / 2;

        let alpha = strength * 150 * (a.life + b.life) / 2;

        stroke(r, g, bl, alpha);

        line(a.x, a.y, b.x, b.y);
      }
    }
  }

  function drawPoints() {
    noStroke();

    for (let p of points) {
      let pulse = 1 + sin(frameCount * 0.04 + p.phase) * 0.25;
      let size = p.size * pulse;

      fill(...p.color, 18 * p.life);
      circle(p.x, p.y, size * 5);

      fill(...p.color, 45 * p.life);
      circle(p.x, p.y, size * 2.5);

      fill(...p.color, 255 * p.life);
      circle(p.x, p.y, size);
    }
  }

  function windowResized() {
    let oldWidth = width;
    let oldHeight = height;

    resizeCanvas(windowWidth, windowHeight);

    let sx = width / Math.max(oldWidth, 1);
    let sy = height / Math.max(oldHeight, 1);

    for (let p of points) {
      p.x *= sx;
      p.y *= sy;
    }

    artworkMouseX *= sx;
    artworkMouseY *= sy;
  }

  function disposeArtwork() {
    window.__portfolioPointerHandler = null;
    window.__portfolioPointer = null;
  }

  window.__disposeArtwork = disposeArtwork;

  window.addEventListener("pagehide", disposeArtwork);

}