;(() => {
  const ENDING = {
    scene:"Scene_End",
    file:"Cabin_shed.fbx",

    passwordTrigger:{
      x:5,
      y:-85,
      z:-250,
      w:180,
      h:200,
      d:120
    },

    fadeInTime:2.5,
    modelSize:8,
    modelRotationY:0,
    cameraAngle:0.30,
    cameraFOV:50,
    retreatDistance:38,
    riseDistance:22,
    motionTime:16,
    background:0x000000
  };

  const MUSIC = {
    file:"Dance of the Dream Man.mp3",
    volume:0.65,
    loop:true,
    preservePitch:true,

    transitionTime:3.0,
    endingRate:1.0,
    endingRateTime:3.0,
    endingFadeTime:8.0,

    rates:{
      Scene_1:1.00,
      Scene_2:0.90,
      Scene_3:0.80,
      Scene_4:0.70,
      Scene_0:0.60
    }
  };

  const MUSIC_DEBUG = false;

  const original = {
    setup, draw, prepareLevels, updateFinalGraphics,
    copySketchFrame, showSketchStatus, resetSketchFrames,
    getSketchStatus, updateHUD, updateMovement, updateLook,
    tryDoor, beginArtMode, resetPlayer, loadEverything,
    windowResized, syncSketchSources, updateDoorAnimation,
    updateCamera, drawDoorFrameAt, drawDoorPanelAt,
    drawSketchPlane, drawPortal
  };

  let mode = "navigation";

  let passwordPanel, passwordForm, passwordInput;
  let passwordMessage, passwordSubmit;

  let endingNotice, endingRenderer, endingScene;
  let endingCamera, endingAsset;

  let endingPromise = null;
  let endingStarted = 0;
  let endingRadius = 1;
  let endingPrefetched = false;

  const cachedFrames = new Set();
  const EPS = 0.00001;

  let arrivalGate = null;
  let renderingPortal = null;
  let sketchSyncPending = false;
  let sketchSyncVersion = 0;
  let previousNear = 2;

  let musicAudio = null;
  let musicDebugPanel = null;

  let musicInitialized = false;
  let musicStarted = false;
  let musicAutoplayBlocked = false;
  let musicManuallyPaused = false;
  let musicDisposed = false;

  let musicEndingActive = false;
  let musicEndingFinished = false;

  let musicPreviousWorld = null;
  let musicAnimationID = null;

  let musicCurrentRate = 1;
  let musicStartRate = 1;
  let musicTargetRate = 1;

  let musicCurrentVolume = MUSIC.volume;
  let musicStartVolume = MUSIC.volume;
  let musicTargetVolume = MUSIC.volume;

  let musicRateStartTime = 0;
  let musicVolumeStartTime = 0;

  let musicRateDuration = MUSIC.transitionTime;
  let musicVolumeDuration = MUSIC.transitionTime;

  let musicError = "";
  let musicStatus = "INITIALIZING";

  let musicLastDebugUpdate = 0;

  const musicUnlockEvents = [
    "pointerdown",
    "pointerup",
    "mousedown",
    "touchend",
    "click",
    "keydown"
  ];

  function musicClamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function musicSmoothStep(t) {
    t = musicClamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  }

  function musicProgress(now, start, duration) {
    return musicClamp(
      (now - start) / Math.max(1, duration * 1000),
      0,
      1
    );
  }

  function getMusicRate(now) {
    const t = musicSmoothStep(
      musicProgress(now, musicRateStartTime, musicRateDuration)
    );

    return musicStartRate + (musicTargetRate - musicStartRate) * t;
  }

  function getMusicVolume(now) {
    const t = musicSmoothStep(
      musicProgress(now, musicVolumeStartTime, musicVolumeDuration)
    );

    return musicStartVolume + (musicTargetVolume - musicStartVolume) * t;
  }

  function setMusicRate(rate, duration, now = performance.now()) {
    musicCurrentRate = getMusicRate(now);

    musicStartRate = musicCurrentRate;
    musicTargetRate = musicClamp(rate, 0.5, 2);

    musicRateStartTime = now;
    musicRateDuration = duration;
  }

  function setMusicVolume(volume, duration, now = performance.now()) {
    musicCurrentVolume = getMusicVolume(now);

    musicStartVolume = musicCurrentVolume;
    musicTargetVolume = musicClamp(volume, 0, 1);

    musicVolumeStartTime = now;
    musicVolumeDuration = duration;
  }

  function applyMusicRate(rate) {
    if (!musicAudio) return;
    if (Math.abs(musicAudio.playbackRate - rate) < 0.0005) return;

    try {
      musicAudio.playbackRate = rate;
    } catch (error) {
      musicError = error.message || String(error);
    }
  }

  function applyMusicVolume(volume) {
    if (!musicAudio) return;

    volume = musicClamp(volume, 0, 1);

    if (Math.abs(musicAudio.volume - volume) < 0.0005) return;

    try {
      musicAudio.volume = volume;
    } catch (error) {
      musicError = error.message || String(error);
    }
  }

  function getMusicWorld() {
    return typeof currentWorld === "undefined"
      ? "Scene_1"
      : currentWorld;
  }

  function playMusic() {
    if (!musicAudio || musicDisposed || musicEndingFinished || musicManuallyPaused) return;
    if (musicStarted && !musicAudio.paused) return;

    musicStatus = "STARTING";

    try {
      const result = musicAudio.play();

      Promise.resolve(result).then(() => {
        if (musicDisposed || musicEndingFinished || musicManuallyPaused) {
          musicAudio.pause();
          return;
        }

        musicStarted = true;
        musicAutoplayBlocked = false;

        musicStatus = "PLAYING";
        musicError = "";

      }).catch(error => {
        if (musicDisposed || musicEndingFinished) return;
        if (error.name === "AbortError") return;
        if (musicStarted && !musicAudio.paused) return;

        musicAutoplayBlocked = error.name === "NotAllowedError";

        musicStatus = musicAutoplayBlocked
          ? "WAITING FOR INTERACTION"
          : "PLAYBACK ERROR";

        musicError = error.message || String(error);

        if (!musicAutoplayBlocked) {
          console.warn("Music playback:", error);
        }
      });

    } catch (error) {
      musicStatus = "PLAYBACK ERROR";
      musicError = error.message || String(error);

      console.warn("Music playback:", error);
    }
  }

  function unlockMusic(event) {
    if (musicDisposed || musicEndingFinished || musicManuallyPaused) return;
    if (event && !event.isTrusted) return;

    playMusic();
  }

  function beginEndingMusic(now = performance.now()) {
    if (musicEndingActive) return;

    musicEndingActive = true;
    musicEndingFinished = false;

    setMusicRate(
      MUSIC.endingRate,
      MUSIC.endingRateTime,
      now
    );

    setMusicVolume(
      0,
      MUSIC.endingFadeTime,
      now
    );
  }

  function finishEndingMusic() {
    if (musicEndingFinished) return;

    musicEndingFinished = true;

    musicCurrentVolume = 0;
    musicStartVolume = 0;
    musicTargetVolume = 0;

    applyMusicVolume(0);

    musicAudio?.pause();

    musicStatus = "ENDING COMPLETE";
  }

  function changeMusicWorld(world, now) {
    if (world === ENDING.scene) {
      beginEndingMusic(now);
      return;
    }

    const wasEnding = musicEndingActive || musicEndingFinished;

    musicEndingActive = false;
    musicEndingFinished = false;

    setMusicRate(
      MUSIC.rates[world] ?? 1,
      MUSIC.transitionTime,
      now
    );

    setMusicVolume(
      MUSIC.volume,
      MUSIC.transitionTime,
      now
    );

    if (wasEnding && !musicManuallyPaused) {
      playMusic();
    }
  }

  function createMusicDebugPanel() {
    if (!MUSIC_DEBUG) return;

    musicDebugPanel = document.createElement("div");

    Object.assign(musicDebugPanel.style, {
      position:"fixed",
      top:"12px",
      right:"12px",
      maxWidth:"min(360px,85vw)",
      padding:"12px",
      background:"rgba(0,0,0,.85)",
      color:"#9affad",
      font:"12px monospace",
      whiteSpace:"pre-wrap",
      overflowWrap:"anywhere",
      lineHeight:"1.5",
      pointerEvents:"none",
      zIndex:"10020"
    });

    document.body.appendChild(musicDebugPanel);
  }

  function updateMusicDebugPanel(now) {
    if (!musicDebugPanel || !musicAudio) return;
    if (now - musicLastDebugUpdate < 150) return;

    musicLastDebugUpdate = now;

    const readyStates = [
      "NO DATA",
      "METADATA",
      "CURRENT DATA",
      "FUTURE DATA",
      "ENOUGH DATA"
    ];

    musicDebugPanel.textContent = [
      "MUSIC DEBUG",
      "Status: " + musicStatus,
      "World: " + getMusicWorld(),
      "Playing: " + (!musicAudio.paused),
      "Muted: " + musicAudio.muted,
      "Ready: " + readyStates[musicAudio.readyState],
      "Network: " + musicAudio.networkState,
      "Time: " + musicAudio.currentTime.toFixed(2) + "s",
      "Rate: " + musicAudio.playbackRate.toFixed(3),
      "Target Rate: " + musicTargetRate.toFixed(3),
      "Volume: " + musicAudio.volume.toFixed(3),
      "Target Volume: " + musicTargetVolume.toFixed(3),
      "Source: " + musicAudio.src,
      musicError ? "Error: " + musicError : ""
    ].filter(Boolean).join("\n");
  }

  function updateMusic(now) {
    if (musicDisposed || !musicAudio) return;

    const world = getMusicWorld();

    if (world !== musicPreviousWorld) {
      musicPreviousWorld = world;
      changeMusicWorld(world, now);
    }

    musicCurrentRate = getMusicRate(now);
    musicCurrentVolume = getMusicVolume(now);

    applyMusicRate(musicCurrentRate);
    applyMusicVolume(musicCurrentVolume);

    if (musicEndingActive && !musicEndingFinished) {
      const progress = musicProgress(
        now,
        musicVolumeStartTime,
        musicVolumeDuration
      );

      if (progress >= 1) {
        finishEndingMusic();
      }
    }

    updateMusicDebugPanel(now);

    musicAnimationID = requestAnimationFrame(updateMusic);
  }

  function handleMusicVisibility() {
    if (!document.hidden && !musicEndingFinished && !musicManuallyPaused) {
      playMusic();
    }
  }

  function disposeMusic() {
    if (musicDisposed) return;

    musicDisposed = true;

    if (musicAnimationID !== null) {
      cancelAnimationFrame(musicAnimationID);
    }

    if (musicAudio) {
      musicAudio.pause();
      musicAudio.removeAttribute("src");
      musicAudio.load();
      musicAudio.remove();
    }

    for (const type of musicUnlockEvents) {
      window.removeEventListener(type, unlockMusic, true);
    }

    document.removeEventListener(
      "visibilitychange",
      handleMusicVisibility
    );

    musicDebugPanel?.remove();
  }

  function initializeMusic() {
    if (musicInitialized) return;

    musicInitialized = true;

    musicAudio = document.createElement("audio");

    musicAudio.id = "portfolio-background-music";
    musicAudio.preload = "auto";
    musicAudio.loop = MUSIC.loop;
    musicAudio.volume = MUSIC.volume;
    musicAudio.muted = false;

    musicAudio.playbackRate = 1;
    musicAudio.defaultPlaybackRate = 1;

    musicAudio.setAttribute("playsinline", "");
    musicAudio.setAttribute("webkit-playsinline", "");

    if ("preservesPitch" in musicAudio) {
      musicAudio.preservesPitch = MUSIC.preservePitch;
    }

    if ("webkitPreservesPitch" in musicAudio) {
      musicAudio.webkitPreservesPitch = MUSIC.preservePitch;
    }

    if ("mozPreservesPitch" in musicAudio) {
      musicAudio.mozPreservesPitch = MUSIC.preservePitch;
    }

    Object.assign(musicAudio.style, {
      position:"fixed",
      width:"1px",
      height:"1px",
      opacity:"0",
      pointerEvents:"none",
      left:"0",
      top:"0"
    });

    document.body.appendChild(musicAudio);

    const now = performance.now();

    musicRateStartTime = now;
    musicVolumeStartTime = now;

    for (const type of musicUnlockEvents) {
      window.addEventListener(
        type,
        unlockMusic,
        {capture:true, passive:true}
      );
    }

    document.addEventListener(
      "visibilitychange",
      handleMusicVisibility
    );

    musicAudio.addEventListener("loadstart", () => {
      musicStatus = "LOADING AUDIO";
    });

    musicAudio.addEventListener("loadedmetadata", () => {
      console.log(
        "Music metadata loaded:",
        musicAudio.duration,
        musicAudio.src
      );
    });

    musicAudio.addEventListener("canplay", () => {
      if (!musicStarted && !musicEndingFinished) {
        musicStatus = musicAutoplayBlocked
          ? "WAITING FOR INTERACTION"
          : "READY";

        if (!musicAutoplayBlocked) {
          playMusic();
        }
      }
    });

    musicAudio.addEventListener("playing", () => {
      musicStarted = true;
      musicAutoplayBlocked = false;
      musicStatus = "PLAYING";
      musicError = "";
    });

    musicAudio.addEventListener("waiting", () => {
      if (!musicEndingFinished) {
        musicStatus = "BUFFERING";
      }
    });

    musicAudio.addEventListener("pause", () => {
      musicStatus = musicEndingFinished
        ? "ENDING COMPLETE"
        : "PAUSED";
    });

    musicAudio.addEventListener("error", () => {
      const code = musicAudio.error?.code || 0;

      const messages = {
        1:"MEDIA ABORTED",
        2:"NETWORK ERROR",
        3:"AUDIO DECODE ERROR",
        4:"SOURCE NOT SUPPORTED OR FILE NOT FOUND"
      };

      musicStatus = "LOAD ERROR";

      musicError =
        messages[code] ||
        musicAudio.error?.message ||
        "UNKNOWN AUDIO ERROR";

      console.error(
        "Music load failed:",
        musicError,
        musicAudio.src
      );
    });

    window.addEventListener("pagehide", event => {
      if (!event.persisted) {
        disposeMusic();
      }
    });

    window.__portfolioMusic = {
      audio:musicAudio,

      play:() => {
        musicManuallyPaused = false;
        playMusic();
      },

      pause:() => {
        musicManuallyPaused = true;
        musicAudio.pause();
      },

      setVolume:value => {
        MUSIC.volume = musicClamp(value, 0, 1);

        if (!musicEndingActive && !musicEndingFinished) {
          setMusicVolume(MUSIC.volume, 0.5);
        }
      },

      getState:() => ({
        world:getMusicWorld(),
        status:musicStatus,
        error:musicError,
        source:musicAudio.src,
        playing:!musicAudio.paused,
        started:musicStarted,
        autoplayBlocked:musicAutoplayBlocked,
        muted:musicAudio.muted,
        readyState:musicAudio.readyState,
        networkState:musicAudio.networkState,
        currentRate:musicAudio.playbackRate,
        targetRate:musicTargetRate,
        currentVolume:musicAudio.volume,
        targetVolume:musicTargetVolume,
        currentTime:musicAudio.currentTime,
        endingActive:musicEndingActive,
        endingFinished:musicEndingFinished
      }),

      dispose:disposeMusic
    };

    createMusicDebugPanel();

    musicAudio.src = MUSIC.file;

    musicAudio.load();

    playMusic();

    musicAnimationID = requestAnimationFrame(updateMusic);
  }

  function locked() {
    return mode !== "navigation";
  }

  function cancelSketchSync() {
    sketchSyncVersion++;
    sketchSyncPending = false;
  }

  function deferSketchSync() {
    const version = ++sketchSyncVersion;

    sketchSyncPending = true;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(() => {
          if (version !== sketchSyncVersion) return;

          sketchSyncPending = false;

          if (!locked() && sceneStatus === "LOADED") {
            original.syncSketchSources();
          }
        }, 0);
      });
    });
  }

  syncSketchSources = function() {
    if (!sketchSyncPending) {
      return original.syncSketchSources();
    }
  };

  function closeDoors(state) {
    if (!state) return;

    state.selected = null;

    for (const door of state.doors) {
      door.open = false;
      door.panelAngle = 0;
    }
  }

  function clearControls() {
    endArtMode();
    pressedKeys.clear();

    for (const id of [lookPointer, artPointer]) {
      if (id !== null && canvas.elt.hasPointerCapture?.(id)) {
        try {
          canvas.elt.releasePointerCapture(id);
        } catch (error) {}
      }
    }

    if (joystickID !== null && joystickBase?.hasPointerCapture?.(joystickID)) {
      try {
        joystickBase.releasePointerCapture(joystickID);
      } catch (error) {}
    }

    resetJoystick();

    mobileRunning = false;
    lookPointer = null;
    artPointer = null;
    artMouseDown = false;

    artKeys.clear();

    document.getElementById("portfolio-run")?.classList.remove("active");

    if (document.pointerLockElement === canvas.elt) {
      document.exitPointerLock?.();
    }

    if (mobileUI) mobileUI.style.display = "none";
    if (artCursor) artCursor.style.display = "none";

    hudVisible = false;
    hud?.hide();
  }

  prepareLevels = function() {
    arrivalGate = null;
    renderingPortal = null;

    cancelSketchSync();

    original.prepareLevels();

    levelStates.Scene_0 = {
      doors:[],
      selected:null
    };
  };

  getDoorDestination = function(level, door = null) {
    const state = levelStates[level];

    const p = door ||
      (level === currentWorld ? renderingPortal : null) ||
      state?.doors.find(d => d.number === state.selected);

    return p?.returnDoor
      ? p.destination
      : NEXT_SCENE[level] || null;
  };

  doorPassable = function(state, p) {
    return p.open &&
      Math.abs(p.panelAngle) >= PORTAL_TRANSITION.openThreshold &&
      !!scenes[getDoorDestination(currentWorld, p)];
  };

  portalTriggerZ = function() {
    return PORTAL.frontZ;
  };

  portalOpeningContains = function(x) {
    const center = (PORTAL.left + PORTAL.right) / 2;

    const clearance = DOOR.width / 2 - player.radius - 5;

    const padding = player.radius + PORTAL_TRANSITION.edgePadding;

    const left = Math.max(
      center - clearance,
      PORTAL.left + padding
    );

    const right = Math.min(
      center + clearance,
      PORTAL.right - padding
    );

    return x >= left - EPS && x <= right + EPS;
  };

  function getPhysicalDoor(p) {
    return p.physicalDoor || p;
  }

  drawDoorFrameAt = function(p, clipPlane = null) {
    return original.drawDoorFrameAt(
      getPhysicalDoor(p),
      clipPlane
    );
  };

  drawDoorPanelAt = function(p, angle = 0, clipPlane = null) {
    return original.drawDoorPanelAt(
      getPhysicalDoor(p),
      angle,
      clipPlane
    );
  };

  function findReturnDoor(from, destination, p) {
    return levelStates[destination]?.doors.find(d =>
      d.returnDoor &&
      d.destination === from &&
      d.linkNumber === p.number
    ) || null;
  }

  function makeReturnDoor(from, destination, p) {
    const c = Math.cos(p.angle);
    const s = Math.sin(p.angle);

    const lateral = PORTAL.left + PORTAL.right;
    const depth = 2 * PORTAL.frontZ;

    const physical = getPhysicalDoor(p);

    const number = Math.min(
      1,
      ...levelStates[destination].doors.map(d => d.number)
    ) - 1;

    return {
      number,
      slotId:p.slotId,

      x:p.x + c * lateral + s * depth,
      z:p.z - s * lateral + c * depth,

      angle:p.angle + Math.PI,

      open:p.open,
      panelAngle:p.panelAngle,

      returnDoor:true,
      destination:from,
      linkNumber:p.number,

      physicalDoor:{
        x:physical.x,
        z:physical.z,
        angle:physical.angle
      }
    };
  }

  function linkedDoor(from, p) {
    const destination = getDoorDestination(from, p);

    if (!destination) return null;

    return p.returnDoor
      ? doorAt(destination, p.linkNumber)
      : findReturnDoor(from, destination, p);
  }

  function arrivalClear(p) {
    const local = doorLocal(p, player.x, player.z);

    return local.z < -(DOOR.depth + player.radius + 4) ||
      Math.abs(local.x) > DOOR.width / 2 + player.radius + 14;
  }

  updateDoorAnimation = function() {
    if (
      arrivalGate &&
      arrivalGate.world === currentWorld &&
      arrivalClear(arrivalGate.door)
    ) {
      arrivalGate = null;
    }

    const factor = 1 - Math.pow(
      0.88,
      Math.min(deltaTime / 16.667, 3)
    );

    for (const state of Object.values(levelStates)) {
      for (const p of state.doors) {
        const target = p.open ? DOOR.openAngle : 0;

        p.panelAngle += (target - p.panelAngle) * factor;

        if (Math.abs(target - p.panelAngle) < 0.001) {
          p.panelAngle = target;
        }
      }
    }
  };

  canMoveTo = function(x, z) {
    if (!collisionEnabled) return true;

    for (const c of getColliders()) {
      if (playerBoxCollision(x, z, c)) return false;
    }

    const state = levelStates[currentWorld];

    if (!state) return true;

    for (const p of state.doors) {
      const local = doorLocal(p, x, z);

      if (Math.abs(local.z) >= DOOR.depth + player.radius) continue;
      if (Math.abs(local.x) >= DOOR.width / 2 + player.radius + 10) continue;

      if (!portalOpeningContains(local.x)) return false;
      if (!doorPassable(state, p)) return false;

      const before = doorLocal(p, player.x, player.z);

      if (before.z > PORTAL.frontZ + EPS) return false;
    }

    return true;
  };

  crossPortal = function(oldX, oldZ, newX, newZ) {
    if (locked()) return false;

    const from = currentWorld;
    const state = levelStates[from];

    if (!state) return false;

    const planeZ = portalTriggerZ();

    let crossing = null;

    for (const p of state.doors) {
      if (!doorPassable(state, p)) continue;

      const before = doorLocal(p, oldX, oldZ);
      const after = doorLocal(p, newX, newZ);

      const dz = after.z - before.z;

      if (
        dz <= EPS ||
        before.z > planeZ + EPS ||
        after.z < planeZ
      ) continue;

      const t = constrain(
        (planeZ - before.z) / dz,
        0,
        1
      );

      const hitX = before.x + (after.x - before.x) * t;

      if (!portalOpeningContains(hitX)) continue;

      if (!crossing || t < crossing.t) {
        crossing = {p,t};
      }
    }

    if (!crossing) return false;

    const p = crossing.p;

    const destination = getDoorDestination(from, p);
    const targetState = levelStates[destination];

    if (!targetState || !scenes[destination]) return false;

    let arrival = linkedDoor(from, p);

    if (!arrival) {
      if (p.returnDoor) return false;

      arrival = makeReturnDoor(from, destination, p);

      targetState.doors.push(arrival);
    }

    endArtMode();

    arrival.open = p.open;
    arrival.panelAngle = p.panelAngle;

    state.selected = p.number;
    targetState.selected = arrival.number;

    currentWorld = destination;

    player.x = newX;
    player.z = newZ;

    arrivalGate = {
      world:destination,
      door:arrival
    };

    deferSketchSync();

    return true;
  };

  function visiblePortals() {
    const state = levelStates[currentWorld];

    if (!state) return [];

    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);

    const tanV = Math.tan(viewFOV / 2);
    const tanH = tanV * Math.max(width / height, 0.1);

    const radius = Math.hypot(
      (PORTAL.right - PORTAL.left) / 2,
      (PORTAL.bottom - PORTAL.top) / 2
    ) + 20;

    return state.doors.filter(p => {
      if (
        p.panelAngle > -0.25 ||
        !scenes[getDoorDestination(currentWorld, p)]
      ) return false;

      const local = doorLocal(p, player.x, player.z);

      if (
        local.z >= PORTAL.frontZ ||
        local.z < -1800 ||
        Math.abs(local.x) > 900
      ) return false;

      const center = (PORTAL.left + PORTAL.right) / 2;

      const dx = p.x +
        Math.cos(p.angle) * center +
        Math.sin(p.angle) * PORTAL.frontZ -
        player.x;

      const dz = p.z -
        Math.sin(p.angle) * center +
        Math.cos(p.angle) * PORTAL.frontZ -
        player.z;

      const dy = (PORTAL.top + PORTAL.bottom) / 2 - player.y;

      const forward = dx * sy * cp + dy * sp - dz * cy * cp;

      const right = dx * cy + dz * sy;

      const down = -dx * sy * sp + dy * cp + dz * cy * sp;

      return forward >= -radius &&
        Math.abs(right) <= forward * tanH + radius * Math.hypot(1, tanH) &&
        Math.abs(down) <= forward * tanV + radius * Math.hypot(1, tanV);
    });
  }

  function portalDistance(p) {
    return Math.hypot(
      p.x - player.x,
      p.z - player.z
    );
  }

  getVisiblePortal = function() {
    if (renderingPortal) return renderingPortal;

    return visiblePortals().sort(
      (a,b) => portalDistance(a) - portalDistance(b)
    )[0] || null;
  };

  drawPortal = function() {
    const portals = visiblePortals().sort(
      (a,b) => portalDistance(b) - portalDistance(a)
    );

    try {
      for (const p of portals) {
        renderingPortal = p;
        original.drawPortal();
      }
    } finally {
      renderingPortal = null;
    }
  };

  drawPortalDestination = function(destination, p) {
    const clipPlane = getPortalClipPlane(p);

    drawWorld(destination, clipPlane);

    const state = levelStates[destination];
    const arrival = linkedDoor(currentWorld, p);

    if (state) {
      for (const door of state.doors) {
        if (door === arrival) continue;

        drawDoorFrameAt(door, clipPlane);

        drawDoorPanelAt(
          door,
          door.panelAngle,
          clipPlane
        );
      }
    }

    const preview = arrival ||
      (!p.returnDoor && state
        ? makeReturnDoor(currentWorld, destination, p)
        : null);

    if (preview) {
      drawDoorFrameAt(preview, clipPlane);

      drawDoorPanelAt(
        preview,
        p.panelAngle,
        clipPlane
      );
    }

    drawSketchPlane(destination, clipPlane);
  };

  updateCamera = function() {
    original.updateCamera();

    let near = 2;

    const p = sceneStatus === "LOADED"
      ? getVisiblePortal()
      : null;

    if (p) {
      const local = doorLocal(p, player.x, player.z);

      const distance = PORTAL.frontZ - local.z;

      if (distance < 8 && portalOpeningContains(local.x)) {
        near = Math.max(
          0.05,
          Math.min(2, distance * 0.25)
        );
      }
    }

    if (near !== 2 || previousNear !== 2) {
      perspective(
        viewFOV,
        Math.max(width / height, 0.1),
        near,
        7000
      );
    }

    previousNear = near;
  };

  copySketchFrame = function(name, source) {
    const result = original.copySketchFrame(name, source);

    if (result) cachedFrames.add(name);

    return result;
  };

  showSketchStatus = function(name, message) {
    if (
      cachedFrames.has(name) &&
      /WAITING FOR CANVAS|ENTER ROOM TO ACTIVATE/.test(message)
    ) return;

    original.showSketchStatus(name, message);
  };

  resetSketchFrames = function() {
    cancelSketchSync();

    cachedFrames.clear();

    original.resetSketchFrames();
  };

  updateFinalGraphics = function() {
    if (!finalGraphics) return;

    finalGraphics.clear();
    finalGraphics.setModified?.(true);
  };

  drawSketchPlane = function(name, clipPlane = null) {
    if (name === "Scene_0") return;

    return original.drawSketchPlane(name, clipPlane);
  };

  function insidePasswordRange() {
    const t = ENDING.passwordTrigger;

    const bodyY = player.y + player.height / 2 - 5;

    return Math.abs(player.x - t.x) <= t.w / 2 &&
      Math.abs(bodyY - t.y) <= t.h / 2 &&
      Math.abs(player.z - t.z) <= t.d / 2;
  }

  getSketchStatus = function(name) {
    if (name === "Scene_0") return "PASSWORD TERMINAL";
    if (name === ENDING.scene) return "ENDING";

    if (cachedFrames.has(name) && !sketchFrames[name]) {
      return "CACHED FRAME";
    }

    return original.getSketchStatus(name);
  };

  updateHUD = function() {
    original.updateHUD();

    if (!hud?.elt) return;

    const state = levelStates[currentWorld];

    const forwardCount = state?.doors.filter(p => !p.returnDoor).length || 0;

    const returnCount = state?.doors.filter(p => p.returnDoor).length || 0;

    const openCount = state?.doors.filter(p => p.open).length || 0;

    hud.elt.innerHTML = hud.elt.innerHTML
      .replace(/Recorded: [^<]*<br\s*\/?\s*>/i, "")
      .replace(/Final Code: [^<]*<br\s*\/?\s*>/i, "")
      .replace(
        /Door Count: [^<]*<br\s*\/?\s*>/i,
        `Forward Doors: ${forwardCount} | Return Doors: ${returnCount} | Open: ${openCount}<br>`
      );
  };

  function setupPasswordUI() {
    passwordPanel = document.createElement("div");

    passwordPanel.id = "portfolio-password";

    Object.assign(passwordPanel.style, {
      position:"fixed",
      inset:"0",
      display:"none",
      alignItems:"center",
      justifyContent:"center",
      background:"rgba(0,0,0,.82)",
      zIndex:"10010",
      color:"white",
      fontFamily:"Georgia,serif",
      padding:"20px",
      boxSizing:"border-box",
      touchAction:"auto"
    });

    passwordForm = document.createElement("form");

    passwordForm.noValidate = true;

    Object.assign(passwordForm.style, {
      width:"min(360px,100%)",
      textAlign:"center",
      display:"flex",
      flexDirection:"column",
      alignItems:"stretch",
      gap:"18px"
    });

    const heading = document.createElement("div");

    heading.textContent = "ENTER THE CODE";

    Object.assign(heading.style, {
      fontSize:"24px",
      letterSpacing:"3px"
    });

    passwordInput = document.createElement("input");

    passwordInput.type = "text";
    passwordInput.inputMode = "numeric";
    passwordInput.maxLength = 4;
    passwordInput.autocomplete = "off";
    passwordInput.placeholder = "0000";

    passwordInput.setAttribute(
      "aria-label",
      "Four digit code"
    );

    Object.assign(passwordInput.style, {
      width:"100%",
      boxSizing:"border-box",
      background:"rgba(255,255,255,.06)",
      border:"1px solid rgba(255,255,255,.55)",
      color:"white",
      borderRadius:"0",
      textAlign:"center",
      fontFamily:"monospace",
      fontSize:"32px",
      letterSpacing:"12px",
      padding:"14px 0 14px 12px",
      outline:"none",
      touchAction:"manipulation"
    });

    passwordSubmit = document.createElement("button");

    passwordSubmit.type = "submit";
    passwordSubmit.textContent = "ENTER";

    Object.assign(passwordSubmit.style, {
      padding:"14px",
      border:"1px solid rgba(255,255,255,.6)",
      color:"white",
      background:"transparent",
      fontFamily:"Georgia,serif",
      fontSize:"16px",
      letterSpacing:"3px",
      cursor:"pointer",
      touchAction:"manipulation"
    });

    passwordMessage = document.createElement("div");

    passwordMessage.setAttribute("aria-live", "polite");

    Object.assign(passwordMessage.style, {
      fontSize:"14px",
      minHeight:"20px",
      letterSpacing:"1px"
    });

    passwordForm.append(
      heading,
      passwordInput,
      passwordSubmit,
      passwordMessage
    );

    passwordPanel.appendChild(passwordForm);

    document.body.appendChild(passwordPanel);

    passwordInput.addEventListener("input", () => {
      passwordInput.value = passwordInput.value
        .replace(/[^0-9]/g, "")
        .slice(0, 4);

      passwordMessage.textContent = "";
    });

    passwordForm.addEventListener("submit", e => {
      e.preventDefault();

      if (mode !== "password") return;

      const code = passwordInput.value;

      if (!/^\d{4}$/.test(code)) {
        passwordMessage.textContent = "ENTER FOUR DIGITS";
        return;
      }

      if (code === finalCode) {
        startEnding();

      } else {
        mode = "wrong";

        passwordInput.disabled = true;
        passwordSubmit.disabled = true;

        passwordMessage.textContent = "INCORRECT CODE";

        setTimeout(restartAfterWrong, 900);
      }
    });

    for (const type of [
      "keydown", "keyup", "keypress",
      "mousedown", "mouseup", "mousemove",
      "pointerdown", "pointerup", "pointermove",
      "wheel"
    ]) {
      passwordPanel.addEventListener(type, e => {
        e.stopPropagation();
      });
    }

    for (const type of [
      "keydown",
      "keyup",
      "keypress"
    ]) {
      window.addEventListener(type, e => {
        if (!locked()) return;

        if (
          mode === "password" &&
          passwordPanel.contains(e.target)
        ) return;

        e.preventDefault();
        e.stopImmediatePropagation();
      }, true);
    }
  }

  function showPassword() {
    if (locked() || currentWorld !== "Scene_0") return;

    mode = "password";

    clearControls();

    passwordInput.value = "";
    passwordInput.disabled = false;
    passwordSubmit.disabled = false;

    passwordMessage.textContent = "";

    passwordPanel.style.display = "flex";

    if (!mobileDevice) {
      passwordInput.focus();
    }
  }

  function restartAfterWrong() {
    if (mode !== "wrong") return;

    passwordInput.blur();

    passwordPanel.style.display = "none";

    for (const state of Object.values(levelStates)) {
      state.doors = state.doors.filter(p => !p.returnDoor);

      closeDoors(state);
    }

    arrivalGate = null;
    renderingPortal = null;

    currentWorld = "Scene_1";

    player.x = spawn.x;
    player.y = spawn.y;
    player.z = spawn.z;

    yaw = spawn.yaw;
    pitch = spawn.pitch;

    flashlightOn = false;
    blocked = false;

    document.getElementById("portfolio-light")?.classList.remove("active");

    resetSketchFrames();

    mode = "navigation";

    if (mobileUI) {
      mobileUI.style.display = "";
    }

    syncSketchSources();

    if (!mobileDevice) {
      canvas.elt.focus();
    }
  }

  function setupEndingNotice() {
    endingNotice = document.createElement("div");

    Object.assign(endingNotice.style, {
      position:"fixed",
      inset:"0",
      display:"none",
      alignItems:"center",
      justifyContent:"center",
      textAlign:"center",
      padding:"24px",
      background:"#000",
      color:"white",
      font:"14px monospace",
      opacity:"1",
      zIndex:"10011"
    });

    document.body.appendChild(endingNotice);
  }

  function loadEndingAsset() {
    if (endingAsset) {
      return Promise.resolve(endingAsset);
    }

    if (endingPromise) return endingPromise;

    endingPromise = (async () => {
      const [THREE, loaderModule] = await Promise.all([
        import("https://esm.sh/three@0.170.0"),
        import("https://esm.sh/three@0.170.0/examples/jsm/loaders/FBXLoader.js")
      ]);

      const manager = new THREE.LoadingManager();

      manager.onError = url => {
        console.warn("Cabin resource failed:", url);
      };

      const loader = new loaderModule.FBXLoader(manager);

      const url = new URL(
        ENDING.file,
        document.baseURI
      ).href;

      const object = await loader.loadAsync(url);

      object.updateMatrixWorld(true);

      const bounds = new THREE.Box3().setFromObject(object);

      if (bounds.isEmpty()) {
        throw new Error("Cabin model has no geometry");
      }

      endingAsset = {
        THREE,
        object,
        bounds
      };

      return endingAsset;

    })().catch(error => {
      endingPromise = null;

      throw error;
    });

    return endingPromise;
  }

  async function startEnding() {
    mode = "ending";

    clearControls();

    passwordInput.blur();

    endingNotice.style.display = "flex";
    endingNotice.style.opacity = "1";
    endingNotice.textContent = "LOADING...";

    passwordPanel.style.display = "none";

    closeDoors(levelStates[currentWorld]);

    arrivalGate = null;
    renderingPortal = null;

    currentWorld = ENDING.scene;

    beginEndingMusic();

    resetSketchFrames();

    canvas.elt.style.visibility = "hidden";

    if (loadingNotice) {
      loadingNotice.style.display = "none";
    }

    try {
      const {
        THREE,
        object,
        bounds
      } = await loadEndingAsset();

      const center = bounds.getCenter(
        new THREE.Vector3()
      );

      const size = bounds.getSize(
        new THREE.Vector3()
      );

      const scaleFactor = ENDING.modelSize /
        Math.max(size.x, size.y, size.z, 0.0001);

      endingRadius = bounds.getBoundingSphere(
        new THREE.Sphere()
      ).radius * scaleFactor;

      endingScene = new THREE.Scene();

      endingScene.background = new THREE.Color(
        ENDING.background
      );

      endingCamera = new THREE.PerspectiveCamera(
        ENDING.cameraFOV,
        1,
        0.01,
        10000
      );

      endingRenderer = new THREE.WebGLRenderer({
        antialias:!mobileDevice,
        alpha:false,
        powerPreference:"high-performance"
      });

      endingRenderer.setPixelRatio(
        mobileDevice
          ? 1
          : Math.min(window.devicePixelRatio || 1, 1.5)
      );

      endingRenderer.outputColorSpace = THREE.SRGBColorSpace;

      endingRenderer.toneMapping = THREE.ACESFilmicToneMapping;

      endingRenderer.toneMappingExposure = 1.15;

      const pivot = new THREE.Group();

      pivot.add(object);

      pivot.position.copy(center).multiplyScalar(-1);

      const cabin = new THREE.Group();

      cabin.add(pivot);

      cabin.scale.setScalar(scaleFactor);
      cabin.rotation.y = ENDING.modelRotationY;

      endingScene.add(cabin);

      endingScene.add(
        new THREE.HemisphereLight(
          0xffffff,
          0x57515b,
          2.0
        )
      );

      const key = new THREE.DirectionalLight(
        0xfff0d8,
        2.5
      );

      key.position.set(5, 9, 7);

      endingScene.add(key);

      const fill = new THREE.DirectionalLight(
        0xc8d8ff,
        1.1
      );

      fill.position.set(-5, 4, -6);

      endingScene.add(fill);

      const element = endingRenderer.domElement;

      Object.assign(element.style, {
        position:"fixed",
        inset:"0",
        display:"block",
        width:"100%",
        height:"100%",
        zIndex:"10009",
        pointerEvents:"none"
      });

      document.body.appendChild(element);

      element.addEventListener("webglcontextlost", e => {
        e.preventDefault();

        endingNotice.style.display = "flex";
        endingNotice.style.opacity = "1";

        endingNotice.textContent = "ENDING WEBGL CONTEXT LOST";
      });

      resizeEnding();

      endingNotice.textContent = "";

      endingStarted = performance.now();

      renderEnding();

      endingStarted = performance.now();

    } catch (error) {
      console.error("Ending failed:", error);

      endingNotice.style.opacity = "1";
      endingNotice.style.display = "flex";

      endingNotice.textContent =
        "ENDING LOAD ERROR — " +
        (error.message || String(error));
    }
  }

  function resizeEnding() {
    if (!endingRenderer || !endingCamera) return;

    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);

    endingCamera.aspect = w / h;

    endingCamera.updateProjectionMatrix();

    endingRenderer.setSize(w, h, false);
  }

  function updateEndingFade(elapsed) {
    if (!endingNotice || endingNotice.textContent) return;

    const t = Math.min(
      1,
      elapsed / Math.max(0.001, ENDING.fadeInTime)
    );

    const fade = t * t * (3 - 2 * t);

    endingNotice.style.opacity = String(1 - fade);

    if (t >= 1) {
      endingNotice.style.display = "none";
    }
  }

  function renderEnding() {
    if (!endingRenderer || !endingCamera || !endingScene) return;

    const elapsed = Math.max(
      0,
      (performance.now() - endingStarted) / 1000
    );

    const travel = 1 - Math.exp(-elapsed / ENDING.motionTime);

    const vertical = ENDING.cameraFOV * Math.PI / 360;

    const horizontal = Math.atan(
      Math.tan(vertical) * endingCamera.aspect
    );

    const startDistance = endingRadius /
      Math.sin(Math.min(vertical, horizontal)) * 1.12;

    const distance = startDistance + ENDING.retreatDistance * travel;

    const elevation = startDistance * 0.10 + ENDING.riseDistance * travel;

    endingCamera.position.set(
      Math.sin(ENDING.cameraAngle) * distance,
      elevation,
      Math.cos(ENDING.cameraAngle) * distance
    );

    endingCamera.lookAt(0, 0, 0);

    endingRenderer.render(
      endingScene,
      endingCamera
    );

    updateEndingFade(elapsed);
  }

  setup = function() {
    original.setup();

    setupPasswordUI();
    setupEndingNotice();

    initializeMusic();
  };

  draw = function() {
    if (mode === "ending") {
      renderEnding();
      return;
    }

    original.draw();

    if (sceneStatus !== "LOADED") return;

    if (!endingPrefetched && currentWorld === "Scene_0") {
      endingPrefetched = true;

      loadEndingAsset().catch(error => {
        console.warn("Ending preload failed:", error);
      });
    }

    if (
      !locked() &&
      currentWorld === "Scene_0" &&
      insidePasswordRange()
    ) {
      showPassword();
    }
  };

  updateMovement = function(...args) {
    if (!locked()) {
      return original.updateMovement(...args);
    }
  };

  updateLook = function(...args) {
    if (!locked()) {
      return original.updateLook(...args);
    }
  };

  tryDoor = function() {
    if (locked() || sceneStatus !== "LOADED" || artMode) return;

    const state = levelStates[currentWorld];
    const p = findInteractableDoor()?.door;

    if (!state || !p) return;

    if (
      arrivalGate &&
      arrivalGate.world === currentWorld &&
      p === arrivalGate.door &&
      !arrivalClear(p)
    ) return;

    p.open = !p.open;

    state.selected = p.number;

    const linked = linkedDoor(currentWorld, p);

    if (linked) {
      linked.open = p.open;
      linked.panelAngle = p.panelAngle;
    }
  };

  beginArtMode = function(...args) {
    if (!locked()) {
      return original.beginArtMode(...args);
    }
  };

  resetPlayer = function(...args) {
    if (!locked()) {
      arrivalGate = null;
      renderingPortal = null;

      return original.resetPlayer(...args);
    }
  };

  loadEverything = function(...args) {
    if (!locked()) {
      return original.loadEverything(...args);
    }
  };

  windowResized = function(...args) {
    if (mode === "ending") {
      resizeEnding();
    } else {
      original.windowResized(...args);
    }
  };

})();

;(() => {
  const MUSIC_PROTECTION = {
    checkInterval:200,
    resumeInterval:500,
    transitionGraceTime:1500,
    stallThreshold:2500,
    debug:false
  };

  let protectedAudio = null;
  let protectedController = null;

  let previousWorld = null;
  let previousTime = 0;
  let previousProgressTime = performance.now();
  let lastTransitionTime = -Infinity;
  let lastResumeTime = -Infinity;

  let resumePending = false;
  let hasPlayed = false;
  let disposed = false;

  let protectionTimer = null;

  function logMusic(...args) {
    if (MUSIC_PROTECTION.debug) {
      console.log("[Music Protection]", ...args);
    }
  }

  function getController() {
    return window.__portfolioMusic || null;
  }

  function getState() {
    try {
      return protectedController?.getState() || null;
    } catch (error) {
      return null;
    }
  }

  function canRecover() {
    const state = getState();

    if (!state || !protectedAudio || disposed) return false;
    if (state.endingFinished || document.hidden) return false;
    if (protectedAudio.error || protectedAudio.ended) return false;
    if (!hasPlayed && !state.started) return false;

    return true;
  }

  function resumeMusic(reason) {
    if (!canRecover() || resumePending) return;

    const now = performance.now();

    if (now - lastResumeTime < MUSIC_PROTECTION.resumeInterval) return;

    lastResumeTime = now;
    resumePending = true;

    logMusic("Recovering:", reason);

    try {
      Promise.resolve(protectedAudio.play()).then(() => {
        resumePending = false;

        const state = getState();

        if (disposed || state?.endingFinished) {
          protectedAudio.pause();
          return;
        }

        previousProgressTime = performance.now();

        logMusic("Playback restored");

      }).catch(error => {
        resumePending = false;

        logMusic("Recovery failed:", error.message);
      });

    } catch (error) {
      resumePending = false;

      logMusic("Recovery failed:", error.message);
    }
  }

  function handlePlaying() {
    hasPlayed = true;
    previousProgressTime = performance.now();

    logMusic("Playing");
  }

  function handlePause() {
    if (!canRecover()) return;

    logMusic("Unexpected pause");

    resumeMusic("pause event");
  }

  function handleWaiting() {
    logMusic("Buffering");
  }

  function handleCanPlay() {
    if (canRecover() && protectedAudio.paused) {
      resumeMusic("audio ready");
    }
  }

  function handleInteraction(event) {
    if (!event.isTrusted) return;

    if (canRecover() && protectedAudio.paused) {
      resumeMusic("user interaction");
    }
  }

  function detachAudio() {
    if (!protectedAudio) return;

    protectedAudio.removeEventListener("playing", handlePlaying);
    protectedAudio.removeEventListener("pause", handlePause);
    protectedAudio.removeEventListener("waiting", handleWaiting);
    protectedAudio.removeEventListener("canplay", handleCanPlay);
  }

  function attachAudio(controller) {
    if (!controller?.audio) return;

    detachAudio();

    protectedController = controller;
    protectedAudio = controller.audio;

    const state = getState();

    hasPlayed = !!state?.started || !protectedAudio.paused;

    previousTime = protectedAudio.currentTime;
    previousWorld = state?.world || null;
    previousProgressTime = performance.now();

    resumePending = false;

    protectedAudio.addEventListener("playing", handlePlaying);
    protectedAudio.addEventListener("pause", handlePause);
    protectedAudio.addEventListener("waiting", handleWaiting);
    protectedAudio.addEventListener("canplay", handleCanPlay);

    logMusic("Protection attached");
  }

  function updateProtection() {
    if (disposed) return;

    const controller = getController();

    if (!controller?.audio) return;

    if (protectedAudio !== controller.audio) {
      attachAudio(controller);
    }

    const state = getState();

    if (!state || !protectedAudio) return;

    const now = performance.now();

    if (state.started) {
      hasPlayed = true;
    }

    if (state.world !== previousWorld) {
      previousWorld = state.world;
      lastTransitionTime = now;
      previousProgressTime = now;

      logMusic("World changed:", state.world);
    }

    if (state.endingFinished) {
      if (!protectedAudio.paused) {
        protectedAudio.pause();
      }

      return;
    }

    if (!canRecover()) return;

    if (protectedAudio.paused) {
      resumeMusic("periodic playback check");
      return;
    }

    const currentTime = protectedAudio.currentTime;

    if (Math.abs(currentTime - previousTime) > 0.005) {
      previousTime = currentTime;
      previousProgressTime = now;
      return;
    }

    const transitionElapsed = now - lastTransitionTime;
    const stalledTime = now - previousProgressTime;

    if (transitionElapsed < MUSIC_PROTECTION.transitionGraceTime) return;
    if (stalledTime < MUSIC_PROTECTION.stallThreshold) return;

    if (protectedAudio.readyState >= 3 && !protectedAudio.seeking) {
      previousProgressTime = now;

      resumeMusic("playback stalled");
    }
  }

  function handleVisibility() {
    if (!document.hidden) {
      previousProgressTime = performance.now();

      updateProtection();
    }
  }

  function disposeProtection() {
    if (disposed) return;

    disposed = true;

    clearInterval(protectionTimer);

    detachAudio();

    document.removeEventListener("visibilitychange", handleVisibility);

    window.removeEventListener("pointerdown", handleInteraction, true);
    window.removeEventListener("pointerup", handleInteraction, true);
    window.removeEventListener("keydown", handleInteraction, true);
    window.removeEventListener("touchend", handleInteraction, true);
  }

  window.addEventListener("pointerdown", handleInteraction, true);
  window.addEventListener("pointerup", handleInteraction, true);
  window.addEventListener("keydown", handleInteraction, true);
  window.addEventListener("touchend", handleInteraction, true);

  document.addEventListener("visibilitychange", handleVisibility);

  window.addEventListener("pagehide", event => {
    if (!event.persisted) {
      disposeProtection();
    }
  });

  protectionTimer = setInterval(
    updateProtection,
    MUSIC_PROTECTION.checkInterval
  );

  updateProtection();
})();
