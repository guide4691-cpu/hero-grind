// ============================================================================
// Hero Grind: Night Camp Online - Client (รองรับทั้งเล่นออนไลน์ Socket.io และ Offline)
// ============================================================================

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const lightCanvas = document.createElement("canvas");
lightCanvas.width = canvas.width;
lightCanvas.height = canvas.height;
const lightCtx = lightCanvas.getContext("2d");

const ui = {
  level: document.getElementById("ui-level"),
  hpBar: document.getElementById("ui-hp-bar"),
  hpText: document.getElementById("ui-hp-text"),
  mpBar: document.getElementById("ui-mp-bar"),
  mpText: document.getElementById("ui-mp-text"),
  expBar: document.getElementById("ui-exp-bar"),
  expText: document.getElementById("ui-exp-text"),
  timePill: document.getElementById("ui-time-pill"),
  wood: document.getElementById("ui-wood"),
  ore: document.getElementById("ui-ore"),
  atk: document.getElementById("ui-atk"),
  kills: document.getElementById("ui-kills"),
  onlineCount: document.getElementById("ui-online"),
  muteBtn: document.getElementById("mute-btn"),
  bossHud: document.getElementById("boss-hud"),
  bossName: document.getElementById("ui-boss-name"),
  bossHpText: document.getElementById("ui-boss-hp-text"),
  bossHpBar: document.getElementById("ui-boss-hp-bar"),
  campPrompt: document.getElementById("camp-prompt"),
  chatBox: document.getElementById("chat-box"),
  chatMessages: document.getElementById("chat-messages"),
  chatInput: document.getElementById("chat-input"),
  joinModal: document.getElementById("join-modal"),
  joinStatus: document.getElementById("join-status"),
  playerNameInput: document.getElementById("player-name-input"),
  colorDots: document.querySelectorAll(".color-dot"),
  joinOnlineBtn: document.getElementById("join-online-btn"),
  joinSoloBtn: document.getElementById("join-solo-btn"),
  craftModal: document.getElementById("craft-modal"),
  craftBag: document.getElementById("craft-bag"),
  craftFeedback: document.getElementById("craft-feedback"),
  craftButtons: document.querySelectorAll(".craft-btn"),
  closeCraftBtn: document.getElementById("close-craft-btn"),
  levelUpModal: document.getElementById("levelup-modal"),
  gameOverModal: document.getElementById("gameover-modal"),
  gameOverSummary: document.getElementById("gameover-summary"),
  restartBtn: document.getElementById("restart-btn"),
  upgradeButtons: document.querySelectorAll(".upgrade-btn[data-upgrade]"),
  skills: {
    dash: { slot: document.getElementById("skill-q"), cd: document.getElementById("cd-q") },
    wave: { slot: document.getElementById("skill-e"), cd: document.getElementById("cd-e") },
    nova: { slot: document.getElementById("skill-r"), cd: document.getElementById("cd-r") },
  },
  autoBtn: document.getElementById("auto-btn"),
  autoStatus: document.getElementById("auto-status"),
};

// ค่าตั้งต้นของโลก แคมป์ และเวลา
const WORLD = { width: 2200, height: 2200 };
const CAMP = { x: 1100, y: 1100, safeRadius: 175, fireRadius: 22 };
const TIME_CYCLE = { daySeconds: 35, nightSeconds: 30 };

const CONFIG = {
  baseSpawnInterval: 1.7,
  minSpawnInterval: 0.42,
  maxMonsters: 24,
  playerAttackCooldown: 0.28,
  pickupMagnetRange: 110,
  potionDropChance: 0.16,
  manaDropChance: 0.14,
};

const SKILLS = {
  dash: { cooldown: 2.3, cost: 0 },
  wave: { cooldown: 3.0, cost: 25 },
  nova: { cooldown: 7.5, cost: 45 },
};

const CRAFT_RECIPES = {
  sword: { wood: 3, ore: 2 },
  armor: { wood: 4, ore: 2 },
  brew:  { wood: 2, ore: 0 },
};

const MONSTER_TYPES = [
  { name: "Slime", minLevel: 1, radius: 16, color: "#4ade80", hp: 26, speed: 74, damage: 10, exp: 12 },
  { name: "Goblin", minLevel: 2, radius: 18, color: "#facc15", hp: 50, speed: 108, damage: 16, exp: 22 },
  { name: "Orc", minLevel: 4, radius: 24, color: "#fb923c", hp: 98, speed: 86, damage: 24, exp: 44 },
  { name: "Dark Knight", minLevel: 6, radius: 27, color: "#c084fc", hp: 175, speed: 114, damage: 32, exp: 84 },
];

const BOSS_TYPES = [
  { name: "Goblin King", color: "#eab308", radius: 36, hp: 340, speed: 84, damage: 24, exp: 130, pattern: "radial" },
  { name: "Crimson Ogre", color: "#ef4444", radius: 40, hp: 580, speed: 94, damage: 34, exp: 210, pattern: "charge" },
  { name: "Shadow Dragon", color: "#a855f7", radius: 44, hp: 900, speed: 102, damage: 42, exp: 340, pattern: "aimed" },
];

// โหมดการเล่น: "lobby" | "online" | "solo"
let mode = "lobby";
let socket = null;
let myPlayerId = null;
let selectedColor = "#38bdf8";
let state = null;
let nextMonsterId = 1;
let lastSentMove = "";
const keys = {};

// 1. สร้าง State เริ่มต้น (ใช้ร่วมกันทั้ง Solo และตอนรอข้อมูล Online)
function createInitialResources() {
  const nodes = [];
  const createGroup = (type, count) => {
    for (let i = 0; i < count; i++) {
      let x = 0;
      let y = 0;
      for (let attempt = 0; attempt < 20; attempt++) {
        x = 90 + Math.random() * (WORLD.width - 180);
        y = 90 + Math.random() * (WORLD.height - 180);
        if (Math.hypot(x - CAMP.x, y - CAMP.y) > CAMP.safeRadius + 95) break;
      }
      nodes.push({
        type, x, y,
        radius: type === "tree" ? 22 : 18,
        hp: type === "tree" ? 36 : 45,
        maxHp: type === "tree" ? 36 : 45,
        hitFlash: 0, respawnTimer: 0,
      });
    }
  };
  createGroup("tree", 28);
  createGroup("ore", 20);
  return nodes;
}

function createInitialState(playerName = "Hero", playerColor = "#38bdf8") {
  const player = {
    id: "local",
    name: playerName,
    color: playerColor,
    x: CAMP.x,
    y: CAMP.y + 72,
    radius: 18,
    level: 1,
    hp: 100, maxHp: 100,
    mp: 100, maxMp: 100,
    mpRegen: 6.5, cdMultiplier: 1,
    exp: 0, expToNext: 30,
    atk: 16, speed: 230, attackRange: 82,
    wood: 0, ore: 0, kills: 0,
    facingAngle: -Math.PI / 2,
    attackCooldown: 0, invulnTimer: 0,
    dashTimer: 0, dashVx: 0, dashVy: 0,
    skillCd: { dash: 0, wave: 0, nova: 0 },
    inCamp: true, isDead: false,
    autoFarm: false, autoRetreat: false,
  };

  return {
    isPaused: false,
    isGameOver: false,
    pendingBoss: false,
    autoFarm: false,
    autoRetreat: false,
    autoWanderTimer: 0,
    autoWanderAngle: 0,
    kills: 0,
    spawnTimer: 0.8,
    cycleTime: 0,
    isNight: false,
    nightAlpha: 0,
    inCamp: true,
    shakeTimer: 0,
    lastTime: performance.now(),
    banner: null,
    camera: { x: CAMP.x - canvas.width / 2, y: CAMP.y - canvas.height / 2 },
    player,
    players: [player],
    resources: createInitialResources(),
    monsters: [],
    pickups: [],
    slashes: [],
    afterimages: [],
    waves: [],
    novas: [],
    enemyProjectiles: [],
    particles: [],
    floatingTexts: [],
  };
}

// 2. หน้าต่างเข้าเกม (Join Online / Solo) และแชท
ui.colorDots.forEach((dot) => {
  dot.addEventListener("click", () => {
    ui.colorDots.forEach((d) => d.classList.remove("selected"));
    dot.classList.add("selected");
    selectedColor = dot.dataset.color;
  });
});

ui.joinOnlineBtn.addEventListener("click", connectOnline);
ui.joinSoloBtn.addEventListener("click", startSoloGame);

function getServerUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("server") || undefined;
}

function appendChat(name, color, text) {
  const row = document.createElement("div");
  const sender = document.createElement("strong");
  sender.style.color = color || "#38bdf8";
  sender.textContent = `${name}: `;
  const msg = document.createElement("span");
  msg.textContent = text;
  row.appendChild(sender);
  row.appendChild(msg);
  ui.chatMessages.appendChild(row);
  ui.chatMessages.scrollTop = ui.chatMessages.scrollHeight;
  while (ui.chatMessages.children.length > 35) {
    ui.chatMessages.removeChild(ui.chatMessages.firstChild);
  }
}

function connectOnline() {
  if (typeof io === "undefined") {
    ui.joinStatus.textContent = "❌ ไม่พบ Server (ต้องรัน node server.js ก่อน หรือกดเล่นคนเดียว)";
    return;
  }

  const name = ui.playerNameInput.value.trim() || "Hero";
  ui.joinStatus.textContent = "⏳ กำลังเชื่อมต่อเซิร์ฟเวอร์...";

  if (socket) socket.disconnect();
  socket = io(getServerUrl());

  socket.on("connect", () => {
    socket.emit("join", { name, color: selectedColor });
  });

  socket.on("connect_error", () => {
    ui.joinStatus.textContent = "❌ เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ ลองกดเล่นคนเดียว (Offline) ก่อนได้ครับ";
  });

  socket.on("joined", ({ playerId }) => {
    myPlayerId = playerId;
    mode = "online";
    state = createInitialState(name, selectedColor);
    state.player.id = playerId;
    ui.joinModal.classList.add("hidden");
    ui.chatBox.classList.remove("hidden");
    ui.restartBtn.textContent = "🔄 เกิดใหม่ที่แคมป์";
    ui.chatMessages.innerHTML = "";
    updateHUD();
  });

  socket.on("state", (snap) => {
    if (mode !== "online" || !state) return;
    state.cycleTime = snap.cycleTime;
    state.isNight = snap.isNight;
    state.nightAlpha = snap.nightAlpha;
    state.players = snap.players;
    state.resources = snap.resources;
    state.monsters = snap.monsters;
    state.pickups = snap.pickups;
    state.waves = snap.waves;
    state.enemyProjectiles = snap.enemyProjectiles;

    const me = snap.players.find((p) => p.id === myPlayerId);
    if (me) {
      state.player = me;
      state.inCamp = me.inCamp;
      state.autoFarm = me.autoFarm;
      state.autoRetreat = me.autoRetreat;
      state.kills = me.kills;
      state.camera.x = clamp(me.x - canvas.width / 2, 0, WORLD.width - canvas.width);
      state.camera.y = clamp(me.y - canvas.height / 2, 0, WORLD.height - canvas.height);

      ui.campPrompt.classList.toggle("hidden", !state.inCamp || me.isDead);
      updateAutoFarmUI();
      if (!ui.craftModal.classList.contains("hidden")) {
        updateCraftModalText();
      }
    }

    ui.onlineCount.textContent = snap.players.length;
    updateHUD();
  });

  socket.on("fx", (fx) => {
    if (!state) return;
    if (fx.type === "sound") playSound(fx.sound);
    else if (fx.type === "slash") {
      state.slashes.push({ x: fx.x, y: fx.y, angle: fx.angle, arc: fx.arc, radius: fx.radius, life: 0.16, maxLife: 0.16 });
    } else if (fx.type === "nova") {
      state.novas.push({ x: fx.x, y: fx.y, radius: 24, maxRadius: fx.maxRadius, life: 0.36, maxLife: 0.36 });
      state.shakeTimer = 0.22;
    } else if (fx.type === "afterimage") {
      state.afterimages.push({ x: fx.x, y: fx.y, radius: fx.radius, life: 0.22, maxLife: 0.22 });
    } else if (fx.type === "particles") {
      spawnParticles(fx.x, fx.y, fx.color, fx.count, fx.speed);
    } else if (fx.type === "text") {
      addFloatingText(fx.x, fx.y, fx.text, fx.color);
    } else if (fx.type === "banner") {
      showBanner(fx.text, fx.duration);
    }
  });

  socket.on("chat", ({ name: senderName, color, text }) => {
    appendChat(senderName, color, text);
  });

  socket.on("levelup", () => {
    if (mode !== "online") return;
    ui.craftModal.classList.add("hidden");
    ui.levelUpModal.classList.remove("hidden");
  });

  socket.on("craftResult", (res) => {
    if (res.ok) {
      setCraftFeedback(res.message, false);
    } else {
      playSound("hurt");
      setCraftFeedback(`❌ วัตถุดิบไม่พอ! ต้องการ 🪵 ${res.needWood} ไม้ และ 🪨 ${res.needOre} แร่`, true);
    }
  });

  socket.on("gameover", ({ level, kills }) => {
    if (mode !== "online") return;
    state.isGameOver = true;
    ui.craftModal.classList.add("hidden");
    ui.levelUpModal.classList.add("hidden");
    ui.gameOverSummary.textContent = `คุณไปถึงเลเวล ${level} และปราบมอนสเตอร์ได้ ${kills} ตัว`;
    ui.gameOverModal.classList.remove("hidden");
  });

  socket.on("disconnect", () => {
    if (mode === "online") {
      showBanner("⚠️ ขาดการเชื่อมต่อจากเซิร์ฟเวอร์", 4);
    }
  });
}

function startSoloGame() {
  mode = "solo";
  const name = ui.playerNameInput.value.trim() || "Hero";
  state = createInitialState(name, selectedColor);
  ui.joinModal.classList.add("hidden");
  ui.chatBox.classList.add("hidden");
  ui.levelUpModal.classList.add("hidden");
  ui.craftModal.classList.add("hidden");
  ui.gameOverModal.classList.add("hidden");
  ui.restartBtn.textContent = "🔄 เล่นใหม่อีกครั้ง";
  ui.onlineCount.textContent = "1";
  updateAutoFarmUI();
  updateHUD();
}

// 3. ระบบรับอินพุต (คีย์บอร์ด + เมาส์ + ปุ่ม UI)
function isTypingInInput() {
  const active = document.activeElement;
  return active === ui.playerNameInput || active === ui.chatInput;
}

window.addEventListener("keydown", (event) => {
  const code = event.code;

  // พิมพ์ในช่องชื่อหรือช่องแชท
  if (isTypingInInput()) {
    if (code === "Enter" && document.activeElement === ui.chatInput) {
      const text = ui.chatInput.value.trim();
      if (text && socket && mode === "online") {
        socket.emit("chat", { text });
      }
      ui.chatInput.value = "";
      ui.chatInput.blur();
    } else if (code === "Escape") {
      ui.chatInput.blur();
    }
    return;
  }

  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
    event.preventDefault();
  }

  // กด Enter เพื่อเปิดช่องแชทตอนเล่นออนไลน์
  if (code === "Enter" && mode === "online" && !ui.chatBox.classList.contains("hidden")) {
    ui.chatInput.focus();
    return;
  }

  keys[code] = true;
  sendOnlineInput();

  if (state && !ui.levelUpModal.classList.contains("hidden")) {
    const upgradeMap = {
      Digit1: "atk", Numpad1: "atk",
      Digit2: "hp",  Numpad2: "hp",
      Digit3: "mp",  Numpad3: "mp",
      Digit4: "spd", Numpad4: "spd",
    };
    if (upgradeMap[code]) chooseUpgrade(upgradeMap[code]);
    return;
  }

  if (state && !ui.craftModal.classList.contains("hidden")) {
    if (code === "KeyC" || code === "Escape") {
      closeCraftModal();
      return;
    }
    const craftMap = {
      Digit1: "sword", Numpad1: "sword",
      Digit2: "armor", Numpad2: "armor",
      Digit3: "brew",  Numpad3: "brew",
    };
    if (craftMap[code]) requestCraft(craftMap[code]);
    return;
  }

  if (!state || mode === "lobby" || state.isPaused || state.isGameOver) return;

  if (code === "Space") triggerAttack();
  if (code === "KeyQ") triggerSkill("dash");
  if (code === "KeyE") triggerSkill("wave");
  if (code === "KeyR") triggerSkill("nova");
  if (code === "KeyF") toggleAutoFarm();
  if (code === "KeyC") {
    if (state.inCamp) openCraftModal();
    else addFloatingText(state.player.x, state.player.y - 30, "🔥 ต้องเดินกลับเข้าเขตแคมป์ก่อน!", "#fbbf24");
  }
});

window.addEventListener("keyup", (event) => {
  keys[event.code] = false;
  sendOnlineInput();
});

window.addEventListener("blur", () => {
  Object.keys(keys).forEach((k) => { keys[k] = false; });
  sendOnlineInput();
});

canvas.addEventListener("mousedown", (event) => {
  if (isTypingInInput()) ui.chatInput.blur();
  if (!state || mode === "lobby" || state.isPaused || state.isGameOver) return;

  const rect = canvas.getBoundingClientRect();
  const mouseWorldX = (event.clientX - rect.left) * (canvas.width / rect.width) + state.camera.x;
  const mouseWorldY = (event.clientY - rect.top) * (canvas.height / rect.height) + state.camera.y;

  state.player.facingAngle = Math.atan2(mouseWorldY - state.player.y, mouseWorldX - state.player.x);
  triggerAttack();
});

Object.entries(ui.skills).forEach(([skillName, refs]) => {
  refs.slot.addEventListener("click", () => {
    refs.slot.blur();
    if (state && mode !== "lobby" && !state.isPaused && !state.isGameOver) {
      triggerSkill(skillName);
    }
  });
});

ui.autoBtn.addEventListener("click", () => {
  ui.autoBtn.blur();
  if (state && mode !== "lobby" && !state.isGameOver) toggleAutoFarm();
});

ui.campPrompt.addEventListener("click", () => {
  ui.campPrompt.blur();
  if (state && state.inCamp && !state.isPaused && !state.isGameOver) openCraftModal();
});

ui.craftButtons.forEach((btn) => {
  btn.addEventListener("click", () => requestCraft(btn.dataset.craft));
});
ui.closeCraftBtn.addEventListener("click", closeCraftModal);

ui.upgradeButtons.forEach((btn) => {
  btn.addEventListener("click", () => chooseUpgrade(btn.dataset.upgrade));
});

ui.muteBtn.addEventListener("click", () => {
  if (typeof SoundFX !== "undefined") {
    const muted = SoundFX.toggleMute();
    ui.muteBtn.textContent = muted ? "🔇" : "🔊";
  }
  ui.muteBtn.blur();
});

ui.restartBtn.addEventListener("click", () => {
  if (mode === "online" && socket) {
    socket.emit("respawn");
    state.isGameOver = false;
    ui.gameOverModal.classList.add("hidden");
  } else {
    startSoloGame();
  }
});

// 4. ตัวส่งคำสั่ง (แยก Online vs Solo อัตโนมัติ)
function sendOnlineInput() {
  if (mode !== "online" || !socket || !state) return;
  const { moveX, moveY } = getMoveDirection();
  const sig = `${moveX},${moveY}`;
  if (sig !== lastSentMove) {
    lastSentMove = sig;
    socket.emit("input", { moveX, moveY, facingAngle: state.player.facingAngle });
  }
}

function triggerAttack() {
  if (mode === "online" && socket) {
    socket.emit("attack", { facingAngle: state.player.facingAngle });
  } else {
    performAttack();
  }
}

function triggerSkill(name) {
  const slot = ui.skills[name]?.slot;
  if (slot && state.player.skillCd[name] <= 0 && state.player.mp >= SKILLS[name].cost) {
    slot.classList.remove("triggered");
    void slot.offsetWidth;
    slot.classList.add("triggered");
  }

  if (mode === "online" && socket) {
    socket.emit("skill", { name, facingAngle: state.player.facingAngle });
  } else {
    useSkill(name);
  }
}

function chooseUpgrade(type) {
  if (mode === "online" && socket) {
    ui.levelUpModal.classList.add("hidden");
    socket.emit("upgrade", { type });
  } else {
    applyUpgrade(type);
  }
}

function requestCraft(type) {
  if (mode === "online" && socket) {
    socket.emit("craft", { type });
  } else {
    craftItem(type);
  }
}

function toggleAutoFarm() {
  if (mode === "online" && socket) {
    socket.emit("toggleAuto");
  } else {
    state.autoFarm = !state.autoFarm;
    state.autoRetreat = false;
    updateAutoFarmUI();
    addFloatingText(
      state.player.x,
      state.player.y - 32,
      state.autoFarm ? "🤖 เปิดฟาร์มอัตโนมัติ!" : "✋ ปิดฟาร์มอัตโนมัติ",
      state.autoFarm ? "#4ade80" : "#cbd5e1"
    );
  }
}

// 5. ฟังก์ชันช่วยเหลือ
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function angleDiff(a, b) {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function playSound(name) {
  if (typeof SoundFX !== "undefined" && typeof SoundFX[name] === "function") {
    SoundFX[name]();
  }
}

function getMoveDirection() {
  let moveX = 0;
  let moveY = 0;
  if (keys["KeyW"] || keys["ArrowUp"]) moveY -= 1;
  if (keys["KeyS"] || keys["ArrowDown"]) moveY += 1;
  if (keys["KeyA"] || keys["ArrowLeft"]) moveX -= 1;
  if (keys["KeyD"] || keys["ArrowRight"]) moveX += 1;
  return { moveX, moveY };
}

function addFloatingText(x, y, text, color = "#ffffff") {
  state.floatingTexts.push({ x, y, text, color, life: 0.8, maxLife: 0.8 });
}

function showBanner(text, duration = 2.4) {
  state.banner = { text, life: duration, maxLife: duration };
}

function spawnParticles(x, y, color, count = 8, speed = 130) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = (0.3 + Math.random() * 0.7) * speed;
    state.particles.push({
      x, y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd,
      radius: 2 + Math.random() * 3, color,
      life: 0.25 + Math.random() * 0.25, maxLife: 0.5,
    });
  }
}

function findNearest(list, origin, maxDist = Infinity, filterFn = null) {
  let best = null;
  let bestDist = maxDist;
  for (const item of list) {
    if (filterFn && !filterFn(item)) continue;
    const d = Math.hypot(item.x - origin.x, item.y - origin.y);
    if (d < bestDist) {
      bestDist = d;
      best = item;
    }
  }
  return best ? { item: best, dist: bestDist } : null;
}

// 6. หน้าต่างคราฟต์
function setCraftFeedback(text, isError = false) {
  ui.craftFeedback.textContent = text;
  ui.craftFeedback.classList.remove("ok", "err");
  if (text) ui.craftFeedback.classList.add(isError ? "err" : "ok");
}

function openCraftModal() {
  if (mode === "solo") state.isPaused = true;
  setCraftFeedback("");
  updateCraftModalText();
  ui.craftModal.classList.remove("hidden");
}

function closeCraftModal() {
  ui.craftModal.classList.add("hidden");
  if (mode === "solo") {
    state.isPaused = false;
    state.lastTime = performance.now();
  }
}

function updateCraftModalText() {
  const player = state.player;
  ui.craftBag.textContent =
    `วัตถุดิบของคุณ: 🪵 ไม้ ${player.wood} · 🪨 แร่ ${player.ore} (กด 1-3 เพื่อคราฟต์ หรือ C เพื่อปิด)`;

  ui.craftButtons.forEach((btn) => {
    const cost = CRAFT_RECIPES[btn.dataset.craft];
    const affordable = cost && player.wood >= cost.wood && player.ore >= cost.ore;
    btn.classList.toggle("can-afford", Boolean(affordable));
    btn.classList.toggle("cant-afford", !affordable);
  });
}

function craftItem(type) {
  const player = state.player;
  const cost = CRAFT_RECIPES[type];
  if (!cost) return;

  if (player.wood < cost.wood || player.ore < cost.ore) {
    playSound("hurt");
    setCraftFeedback(`❌ วัตถุดิบไม่พอ! ต้องการ 🪵 ${cost.wood} ไม้ และ 🪨 ${cost.ore} แร่`, true);
    return;
  }

  player.wood -= cost.wood;
  player.ore -= cost.ore;
  playSound("craft");
  spawnParticles(player.x, player.y, "#fbbf24", 16, 150);

  if (type === "sword") {
    player.atk += 6;
    setCraftFeedback("✅ ตีบวกดาบสำเร็จ! (+6 ATK)", false);
  } else if (type === "armor") {
    player.maxHp += 35;
    player.hp = Math.min(player.maxHp, player.hp + 35);
    setCraftFeedback("✅ ทำเกราะสำเร็จ! (+35 Max HP และฟื้นเลือด)", false);
  } else if (type === "brew") {
    player.hp = player.maxHp;
    player.mp = player.maxMp;
    setCraftFeedback("✅ ต้มยาแคมป์สำเร็จ! (ฟื้น HP/MP เต็ม + 25 EXP)", false);
    gainExp(25);
    if (!ui.levelUpModal.classList.contains("hidden")) ui.craftModal.classList.add("hidden");
  }

  updateCraftModalText();
  updateHUD();
}

// 7. โหมดเล่นคนเดียว (Solo Simulation — ใช้เมื่อเปิดโดยไม่มี Server)
function hitResourcesInArea(originX, originY, range, damage, arcCheck = null) {
  for (const node of state.resources) {
    if (node.respawnTimer > 0) continue;
    const dist = Math.hypot(node.x - originX, node.y - originY);
    if (dist > range + node.radius) continue;

    if (arcCheck) {
      const angleToNode = Math.atan2(node.y - originY, node.x - originX);
      const inArc = Math.abs(angleDiff(angleToNode, state.player.facingAngle)) <= arcCheck / 2;
      const veryClose = dist <= state.player.radius + node.radius + 14;
      if (!inArc && !veryClose) continue;
    }

    node.hp -= damage;
    node.hitFlash = 0.12;
    playSound("chop");
    spawnParticles(node.x, node.y, node.type === "tree" ? "#4ade80" : "#94a3b8", 6, 95);

    if (node.hp <= 0) {
      node.respawnTimer = 18;
      const dropType = node.type === "tree" ? "wood" : "ore";
      const amount = state.isNight ? 2 : 1;
      state.pickups.push({ type: dropType, x: node.x, y: node.y, radius: 10, value: amount });
      addFloatingText(node.x, node.y - 16, `+${amount} ${dropType === "wood" ? "🪵" : "🪨"}`, "#fef08a");
    }
  }
}

function performAttack() {
  const player = state.player;
  if (player.attackCooldown > 0) return;

  player.attackCooldown = CONFIG.playerAttackCooldown;
  playSound("slash");

  const slashArc = Math.PI * 0.9;
  state.slashes.push({ x: player.x, y: player.y, angle: player.facingAngle, arc: slashArc, radius: player.attackRange, life: 0.16, maxLife: 0.16 });

  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const monster = state.monsters[i];
    const dist = distanceBetween(player, monster);
    const angleToMonster = Math.atan2(monster.y - player.y, monster.x - player.x);
    const inArc = Math.abs(angleDiff(angleToMonster, player.facingAngle)) <= slashArc / 2;
    const veryClose = dist <= player.radius + monster.radius + 16;

    if (dist <= player.attackRange + monster.radius && (inArc || veryClose)) {
      damageMonster(i, player.atk, angleToMonster, 14);
    }
  }
  hitResourcesInArea(player.x, player.y, player.attackRange, player.atk, slashArc);
}

function useSkill(name) {
  const player = state.player;
  const spec = SKILLS[name];
  if (!spec || player.skillCd[name] > 0) return;

  if (player.mp < spec.cost) {
    addFloatingText(player.x, player.y - 30, "MP ไม่พอ!", "#a78bfa");
    return;
  }

  player.mp -= spec.cost;
  player.skillCd[name] = spec.cooldown * player.cdMultiplier;

  if (name === "dash") {
    const { moveX, moveY } = getMoveDirection();
    if (moveX !== 0 || moveY !== 0) player.facingAngle = Math.atan2(moveY, moveX);
    const dashSpeed = 720;
    player.dashTimer = 0.18;
    player.dashVx = Math.cos(player.facingAngle) * dashSpeed;
    player.dashVy = Math.sin(player.facingAngle) * dashSpeed;
    player.invulnTimer = Math.max(player.invulnTimer, 0.28);
    playSound("dash");
    spawnParticles(player.x, player.y, "#7dd3fc", 16, 150);
    addFloatingText(player.x, player.y - 28, "💨 พุ่งหลบ!", "#7dd3fc");
  } else if (name === "wave") {
    const speed = 490;
    state.waves.push({
      x: player.x + Math.cos(player.facingAngle) * 24,
      y: player.y + Math.sin(player.facingAngle) * 24,
      vx: Math.cos(player.facingAngle) * speed,
      vy: Math.sin(player.facingAngle) * speed,
      angle: player.facingAngle, radius: 36, damage: Math.round(player.atk * 1.75), life: 0.95, hitIds: new Set(),
    });
    playSound("wave");
    spawnParticles(player.x, player.y, "#fb923c", 10, 120);
    addFloatingText(player.x, player.y - 28, "🔥 คลื่นพลัง!", "#fb923c");
  } else if (name === "nova") {
    const maxRadius = 185;
    state.novas.push({ x: player.x, y: player.y, radius: 24, maxRadius, life: 0.36, maxLife: 0.36 });
    state.shakeTimer = 0.22;
    playSound("nova");
    spawnParticles(player.x, player.y, "#f97316", 28, 250);
    addFloatingText(player.x, player.y - 32, "💥 ระเบิดพลัง!", "#fde047");

    const novaDamage = Math.round(player.atk * 2.3);
    for (let i = state.monsters.length - 1; i >= 0; i--) {
      const monster = state.monsters[i];
      if (distanceBetween(player, monster) <= maxRadius + monster.radius) {
        damageMonster(i, novaDamage, Math.atan2(monster.y - player.y, monster.x - player.x), 38);
      }
    }
    hitResourcesInArea(player.x, player.y, maxRadius, novaDamage);
  }
  updateHUD();
}

function damageMonster(index, damage, knockAngle, knockDist = 14) {
  const monster = state.monsters[index];
  if (!monster) return;
  monster.hp -= damage;
  monster.hitFlash = 0.12;
  playSound("hit");
  const actualKnock = monster.isBoss ? knockDist * 0.25 : knockDist;
  monster.x = clamp(monster.x + Math.cos(knockAngle) * actualKnock, 0, WORLD.width);
  monster.y = clamp(monster.y + Math.sin(knockAngle) * actualKnock, 0, WORLD.height);
  spawnParticles(monster.x, monster.y, monster.color, 5, 95);
  addFloatingText(monster.x, monster.y - monster.radius, `-${damage}`, "#fde047");

  if (monster.hp <= 0) {
    state.kills += 1;
    state.player.kills = state.kills;
    state.player.mp = Math.min(state.player.maxMp, state.player.mp + 4);
    const bonus = state.isNight ? 1.5 : 1;

    if (monster.isBoss) {
      playSound("levelUp");
      showBanner(`👑 ปราบ ${monster.name} สำเร็จ!`, 2.5);
      spawnParticles(monster.x, monster.y, "#fbbf24", 28, 220);
      for (let i = 0; i < 5; i++) {
        state.pickups.push({ type: "exp", x: monster.x + (Math.random() * 50 - 25), y: monster.y + (Math.random() * 50 - 25), radius: 9, value: Math.round((monster.exp * bonus) / 5) });
      }
      state.pickups.push({ type: "potion", x: monster.x - 16, y: monster.y, radius: 9, value: 45 });
      state.pickups.push({ type: "mana", x: monster.x + 16, y: monster.y, radius: 9, value: 40 });
      state.pickups.push({ type: "ore", x: monster.x, y: monster.y + 18, radius: 10, value: 3 });
    } else {
      state.pickups.push({ type: "exp", x: monster.x, y: monster.y, radius: 8, value: Math.round(monster.exp * bonus) });
      if (Math.random() < CONFIG.potionDropChance) {
        state.pickups.push({ type: "potion", x: monster.x + (Math.random() * 24 - 12), y: monster.y + (Math.random() * 24 - 12), radius: 9, value: 28 });
      } else if (Math.random() < CONFIG.manaDropChance) {
        state.pickups.push({ type: "mana", x: monster.x + (Math.random() * 24 - 12), y: monster.y + (Math.random() * 24 - 12), radius: 9, value: 25 });
      }
    }
    state.monsters.splice(index, 1);
    updateHUD();
  }
}

function getViewportEdgeSpawn(pad) {
  const cam = state.camera;
  for (let attempt = 0; attempt < 15; attempt++) {
    const side = Math.floor(Math.random() * 4);
    let x = cam.x + Math.random() * canvas.width;
    let y = cam.y + Math.random() * canvas.height;
    if (side === 0) y = cam.y - pad;
    else if (side === 1) x = cam.x + canvas.width + pad;
    else if (side === 2) y = cam.y + canvas.height + pad;
    else x = cam.x - pad;
    x = clamp(x, 30, WORLD.width - 30);
    y = clamp(y, 30, WORLD.height - 30);
    if (Math.hypot(x - CAMP.x, y - CAMP.y) > CAMP.safeRadius + pad + 35) return { x, y };
  }
  return { x: CAMP.x + CAMP.safeRadius + 160, y: CAMP.y };
}

function spawnMonster() {
  if (state.monsters.length >= CONFIG.maxMonsters) return;
  const available = MONSTER_TYPES.filter((m) => state.player.level >= m.minLevel);
  const template = available[Math.floor(Math.random() * available.length)];
  const pos = getViewportEdgeSpawn(template.radius + 16);
  const scale = 1 + (state.player.level - 1) * 0.13;
  state.monsters.push({
    id: nextMonsterId++, name: template.name, isBoss: false, x: pos.x, y: pos.y,
    radius: template.radius, color: template.color,
    hp: Math.round(template.hp * scale), maxHp: Math.round(template.hp * scale),
    speed: template.speed * (state.isNight ? 1.12 : 1),
    damage: Math.round(template.damage * (1 + (state.player.level - 1) * 0.08)),
    exp: template.exp, hitFlash: 0,
  });
}

function spawnBoss() {
  const bossTier = Math.min(BOSS_TYPES.length - 1, Math.floor(state.player.level / 3) - 1);
  const template = BOSS_TYPES[bossTier];
  const pos = getViewportEdgeSpawn(template.radius + 20);
  const maxHp = Math.round(template.hp * (1 + (state.player.level - 3) * 0.15));
  state.monsters.push({
    id: nextMonsterId++, name: template.name, isBoss: true, pattern: template.pattern,
    x: pos.x, y: pos.y, radius: template.radius, color: template.color,
    hp: maxHp, maxHp, speed: template.speed, damage: template.damage, exp: template.exp,
    hitFlash: 0, actionTimer: 2.2, chargeTimer: 0,
  });
  playSound("bossWarn");
  showBanner(`⚠️ BOSS ปรากฏตัว: ${template.name}!`, 2.8);
}

function updateBossBehavior(boss, dt) {
  boss.actionTimer -= dt;
  if (boss.chargeTimer > 0) {
    boss.chargeTimer -= dt;
    boss.x = clamp(boss.x + boss.chargeVx * dt, boss.radius, WORLD.width - boss.radius);
    boss.y = clamp(boss.y + boss.chargeVy * dt, boss.radius, WORLD.height - boss.radius);
    return true;
  }
  if (boss.actionTimer > 0) return false;
  const angle = Math.atan2(state.player.y - boss.y, state.player.x - boss.x);
  if (boss.pattern === "radial") {
    boss.actionTimer = 3.2;
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      state.enemyProjectiles.push({ x: boss.x, y: boss.y, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185, radius: 7, damage: Math.round(boss.damage * 0.75), color: "#facc15", life: 3.0 });
    }
  } else if (boss.pattern === "charge") {
    boss.actionTimer = 3.0;
    boss.chargeTimer = 0.45;
    boss.chargeVx = Math.cos(angle) * 340;
    boss.chargeVy = Math.sin(angle) * 340;
    addFloatingText(boss.x, boss.y - boss.radius - 10, "CHARGE!", "#ef4444");
  } else if (boss.pattern === "aimed") {
    boss.actionTimer = 2.4;
    [-0.25, 0, 0.25].forEach((off) => {
      const a = angle + off;
      state.enemyProjectiles.push({ x: boss.x, y: boss.y, vx: Math.cos(a) * 235, vy: Math.sin(a) * 235, radius: 8, damage: Math.round(boss.damage * 0.8), color: "#c084fc", life: 3.0 });
    });
  }
  return false;
}

function gainExp(amount) {
  const player = state.player;
  player.exp += amount;
  addFloatingText(player.x, player.y - 28, `+${amount} EXP`, "#38bdf8");
  if (player.exp >= player.expToNext) {
    player.exp -= player.expToNext;
    player.level += 1;
    player.expToNext = Math.round(player.expToNext * 1.35 + 15);
    playSound("levelUp");
    spawnParticles(player.x, player.y, "#fbbf24", 22, 180);
    addFloatingText(player.x, player.y - 46, "LEVEL UP!", "#fbbf24");
    if (player.level % 3 === 0) state.pendingBoss = true;
    state.isPaused = true;
    ui.levelUpModal.classList.remove("hidden");
  }
  updateHUD();
}

function applyUpgrade(type) {
  const player = state.player;
  if (type === "atk") player.atk += 7;
  else if (type === "hp") { player.maxHp += 40; player.hp = player.maxHp; }
  else if (type === "mp") {
    player.maxMp += 30;
    player.mp = player.maxMp;
    player.mpRegen += 2;
    player.cdMultiplier = Math.max(0.55, player.cdMultiplier * 0.9);
  } else if (type === "spd") {
    player.speed += 25;
    player.attackRange += 10;
  }
  ui.levelUpModal.classList.add("hidden");
  state.isPaused = false;
  state.lastTime = performance.now();
  if (state.pendingBoss) {
    state.pendingBoss = false;
    spawnBoss();
  }
  updateHUD();
}

function hurtPlayer(damage) {
  const player = state.player;
  if (player.invulnTimer > 0 || state.isGameOver) return;
  player.hp = Math.max(0, player.hp - damage);
  player.invulnTimer = 0.65;
  playSound("hurt");
  addFloatingText(player.x, player.y - 26, `-${damage}`, "#f87171");
  spawnParticles(player.x, player.y, "#ef4444", 8, 120);
  updateHUD();
  if (player.hp <= 0) {
    state.isGameOver = true;
    state.isPaused = true;
    ui.gameOverSummary.textContent = `คุณไปถึงเลเวล ${player.level} และปราบมอนสเตอร์ได้ ${state.kills} ตัว`;
    ui.gameOverModal.classList.remove("hidden");
  }
}

function runAutoFarm(dt) {
  const player = state.player;
  if (player.hp <= player.maxHp * 0.28) state.autoRetreat = true;
  else if (player.hp >= player.maxHp * 0.85) state.autoRetreat = false;

  if (state.autoRetreat) {
    const campTarget = { x: CAMP.x, y: CAMP.y + 68 };
    const distCamp = Math.hypot(campTarget.x - player.x, campTarget.y - player.y);
    if (distCamp > 40) {
      const angle = Math.atan2(campTarget.y - player.y, campTarget.x - player.x);
      if (distCamp > 200 && player.skillCd.dash <= 0) {
        player.facingAngle = angle;
        useSkill("dash");
      }
      return { moveX: Math.cos(angle), moveY: Math.sin(angle) };
    }
    return { moveX: 0, moveY: 0 };
  }

  const dangerProj = findNearest(state.enemyProjectiles, player, 85);
  if (dangerProj && player.skillCd.dash <= 0) {
    player.facingAngle = Math.atan2(player.y - dangerProj.item.y, player.x - dangerProj.item.x) + Math.PI / 2;
    useSkill("dash");
  }

  const closeThreat = findNearest(state.monsters, player, 75);
  const nearPickup = findNearest(state.pickups, player, 230);
  if (nearPickup && !closeThreat) {
    const angle = Math.atan2(nearPickup.item.y - player.y, nearPickup.item.x - player.x);
    return { moveX: Math.cos(angle), moveY: Math.sin(angle) };
  }

  const monsterTarget = findNearest(state.monsters, player, 560);
  const resourceTarget = !monsterTarget
    ? findNearest(state.resources, player, 520, (r) => r.respawnTimer <= 0)
    : null;
  const chosen = monsterTarget || resourceTarget;

  if (chosen) {
    const target = chosen.item;
    const dist = chosen.dist;
    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    player.facingAngle = angle;
    if (dist <= player.attackRange + target.radius - 4) performAttack();
    if (monsterTarget) {
      let nearby = 0;
      for (const m of state.monsters) if (distanceBetween(player, m) <= 170) nearby += 1;
      if ((nearby >= 2 || target.isBoss) && player.skillCd.nova <= 0 && player.mp >= 50) useSkill("nova");
      else if (dist >= 70 && dist <= 310 && player.skillCd.wave <= 0 && player.mp >= 30) useSkill("wave");
    }
    const desiredDist = Math.max(player.radius + target.radius + 10, player.attackRange * 0.68);
    if (dist > desiredDist) return { moveX: Math.cos(angle), moveY: Math.sin(angle) };
    return { moveX: 0, moveY: 0 };
  }

  state.autoWanderTimer -= dt;
  const distFromCamp = Math.hypot(player.x - CAMP.x, player.y - CAMP.y);
  if (state.autoWanderTimer <= 0 || distFromCamp < CAMP.safeRadius + 30 || distFromCamp > 680) {
    state.autoWanderTimer = 2.4;
    if (distFromCamp > 650) state.autoWanderAngle = Math.atan2(CAMP.y - player.y, CAMP.x - player.x);
    else if (distFromCamp < CAMP.safeRadius + 50) state.autoWanderAngle = Math.random() * Math.PI * 2;
    else state.autoWanderAngle += (Math.random() - 0.5) * 1.4;
  }
  return { moveX: Math.cos(state.autoWanderAngle), moveY: Math.sin(state.autoWanderAngle) };
}

function updateSolo(dt) {
  const player = state.player;
  const totalCycle = TIME_CYCLE.daySeconds + TIME_CYCLE.nightSeconds;
  const wasNight = state.isNight;
  state.cycleTime = (state.cycleTime + dt) % totalCycle;
  state.isNight = state.cycleTime >= TIME_CYCLE.daySeconds;
  if (!wasNight && state.isNight) showBanner("🌙 ยามค่ำคืนมาเยือนแล้ว! มอนสเตอร์ดุขึ้น + EXP x1.5", 2.6);
  else if (wasNight && !state.isNight) showBanner("☀️ เช้าแล้ว! โลกกลับมาสว่างอีกครั้ง", 2.2);

  state.nightAlpha += ((state.isNight ? 0.78 : 0) - state.nightAlpha) * Math.min(1, dt * 1.4);

  if (player.attackCooldown > 0) player.attackCooldown -= dt;
  if (player.invulnTimer > 0) player.invulnTimer -= dt;
  Object.keys(player.skillCd).forEach((s) => {
    if (player.skillCd[s] > 0) player.skillCd[s] = Math.max(0, player.skillCd[s] - dt);
  });
  player.mp = Math.min(player.maxMp, player.mp + player.mpRegen * dt);

  if (player.dashTimer > 0) {
    player.dashTimer -= dt;
    state.afterimages.push({ x: player.x, y: player.y, radius: player.radius, life: 0.22, maxLife: 0.22 });
    player.x += player.dashVx * dt;
    player.y += player.dashVy * dt;
    spawnParticles(player.x, player.y, "#7dd3fc", 3, 60);
  } else {
    let { moveX, moveY } = getMoveDirection();
    if (moveX === 0 && moveY === 0 && state.autoFarm) ({ moveX, moveY } = runAutoFarm(dt));
    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      player.x += (moveX / len) * player.speed * dt;
      player.y += (moveY / len) * player.speed * dt;
      player.facingAngle = Math.atan2(moveY, moveX);
    }
  }

  player.x = clamp(player.x, player.radius, WORLD.width - player.radius);
  player.y = clamp(player.y, player.radius, WORLD.height - player.radius);

  const distFire = Math.hypot(player.x - CAMP.x, player.y - CAMP.y);
  if (distFire < CAMP.fireRadius + player.radius && distFire > 0.01) {
    const push = CAMP.fireRadius + player.radius;
    player.x = CAMP.x + ((player.x - CAMP.x) / distFire) * push;
    player.y = CAMP.y + ((player.y - CAMP.y) / distFire) * push;
  }

  state.inCamp = Math.hypot(player.x - CAMP.x, player.y - CAMP.y) <= CAMP.safeRadius;
  ui.campPrompt.classList.toggle("hidden", !state.inCamp);
  if (state.inCamp) {
    player.hp = Math.min(player.maxHp, player.hp + 9 * dt);
    player.mp = Math.min(player.maxMp, player.mp + 14 * dt);
  }

  state.camera.x = clamp(player.x - canvas.width / 2, 0, WORLD.width - canvas.width);
  state.camera.y = clamp(player.y - canvas.height / 2, 0, WORLD.height - canvas.height);
  state.players = [player];

  for (const node of state.resources) {
    if (node.hitFlash > 0) node.hitFlash -= dt;
    if (node.respawnTimer > 0) {
      node.respawnTimer -= dt;
      if (node.respawnTimer <= 0) node.hp = node.maxHp;
    }
  }

  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnMonster();
    const base = Math.max(CONFIG.minSpawnInterval, CONFIG.baseSpawnInterval - (player.level - 1) * 0.11);
    state.spawnTimer = state.isNight ? base * 0.72 : base;
  }

  for (let i = state.waves.length - 1; i >= 0; i--) {
    const wave = state.waves[i];
    wave.x += wave.vx * dt;
    wave.y += wave.vy * dt;
    wave.life -= dt;
    spawnParticles(wave.x, wave.y, "#fb923c", 1, 40);
    for (let m = state.monsters.length - 1; m >= 0; m--) {
      const monster = state.monsters[m];
      if (!wave.hitIds.has(monster.id) && distanceBetween(wave, monster) <= wave.radius + monster.radius) {
        wave.hitIds.add(monster.id);
        damageMonster(m, wave.damage, wave.angle, 20);
      }
    }
    if (wave.life <= 0) state.waves.splice(i, 1);
  }

  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const monster = state.monsters[i];
    if (monster.hitFlash > 0) monster.hitFlash -= dt;
    if (!monster.isBoss && distanceBetween(player, monster) > 1250) {
      state.monsters.splice(i, 1);
      continue;
    }
    let skipMove = false;
    if (monster.isBoss) skipMove = updateBossBehavior(monster, dt);
    if (!skipMove) {
      const angle = Math.atan2(player.y - monster.y, player.x - monster.x);
      monster.x += Math.cos(angle) * monster.speed * dt;
      monster.y += Math.sin(angle) * monster.speed * dt;
    }
    const distCamp = Math.hypot(monster.x - CAMP.x, monster.y - CAMP.y);
    const minCampDist = CAMP.safeRadius + monster.radius;
    if (distCamp < minCampDist && distCamp > 0.01) {
      monster.x = CAMP.x + ((monster.x - CAMP.x) / distCamp) * minCampDist;
      monster.y = CAMP.y + ((monster.y - CAMP.y) / distCamp) * minCampDist;
    }
    if (distanceBetween(player, monster) < player.radius + monster.radius) {
      hurtPlayer(monster.damage);
      if (state.isGameOver) return;
    }
  }

  for (let i = state.enemyProjectiles.length - 1; i >= 0; i--) {
    const proj = state.enemyProjectiles[i];
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.life -= dt;
    if (Math.hypot(proj.x - CAMP.x, proj.y - CAMP.y) < CAMP.safeRadius) {
      state.enemyProjectiles.splice(i, 1);
      continue;
    }
    if (distanceBetween(player, proj) < player.radius + proj.radius) {
      hurtPlayer(proj.damage);
      state.enemyProjectiles.splice(i, 1);
      if (state.isGameOver) return;
      continue;
    }
    if (proj.life <= 0) state.enemyProjectiles.splice(i, 1);
  }

  for (let i = state.pickups.length - 1; i >= 0; i--) {
    const item = state.pickups[i];
    const dist = distanceBetween(player, item);
    if (dist < CONFIG.pickupMagnetRange) {
      const pullAngle = Math.atan2(player.y - item.y, player.x - item.x);
      item.x += Math.cos(pullAngle) * 290 * dt;
      item.y += Math.sin(pullAngle) * 290 * dt;
    }
    if (dist < player.radius + item.radius) {
      playSound("pickup");
      if (item.type === "exp") gainExp(item.value);
      else if (item.type === "potion") {
        const healed = Math.min(item.value, player.maxHp - player.hp);
        player.hp += healed;
        addFloatingText(player.x, player.y - 26, `+${Math.round(healed)} HP`, "#4ade80");
      } else if (item.type === "mana") {
        const gained = Math.min(item.value, player.maxMp - player.mp);
        player.mp += gained;
        addFloatingText(player.x, player.y - 26, `+${Math.round(gained)} MP`, "#c084fc");
      } else if (item.type === "wood") {
        player.wood += item.value;
        addFloatingText(player.x, player.y - 26, `+${item.value} 🪵`, "#d97706");
      } else if (item.type === "ore") {
        player.ore += item.value;
        addFloatingText(player.x, player.y - 26, `+${item.value} 🪨`, "#cbd5e1");
      }
      state.pickups.splice(i, 1);
      updateHUD();
    }
  }
}

// 8. อัปเดตเอฟเฟกต์ฝั่ง Client และวาดภาพ (ใช้ร่วมกันทั้ง Online & Solo)
function updateVisualEffects(dt) {
  if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
  updateTimedList(state.slashes, dt);
  updateTimedList(state.afterimages, dt);

  for (let i = state.novas.length - 1; i >= 0; i--) {
    const nova = state.novas[i];
    nova.life -= dt;
    nova.radius = 24 + (nova.maxRadius - 24) * (1 - nova.life / nova.maxLife);
    if (nova.life <= 0) state.novas.splice(i, 1);
  }
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.y -= 36 * dt;
    ft.life -= dt;
    if (ft.life <= 0) state.floatingTexts.splice(i, 1);
  }
  if (state.banner) {
    state.banner.life -= dt;
    if (state.banner.life <= 0) state.banner = null;
  }
}

function updateTimedList(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].life -= dt;
    if (list[i].life <= 0) list.splice(i, 1);
  }
}

function drawCampArea(nowSec) {
  ctx.beginPath();
  ctx.arc(CAMP.x, CAMP.y, CAMP.safeRadius, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(180, 120, 60, 0.14)";
  ctx.fill();
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#b45309";
  ctx.beginPath();
  ctx.moveTo(CAMP.x - 95, CAMP.y - 45);
  ctx.lineTo(CAMP.x - 135, CAMP.y + 5);
  ctx.lineTo(CAMP.x - 55, CAMP.y + 5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#fde68a";
  ctx.lineWidth = 2;
  ctx.stroke();

  const flicker = Math.sin(nowSec * 9) * 6;
  const glow = ctx.createRadialGradient(CAMP.x, CAMP.y, 8, CAMP.x, CAMP.y, 120 + flicker);
  glow.addColorStop(0, "rgba(251, 146, 60, 0.45)");
  glow.addColorStop(1, "rgba(251, 146, 60, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(CAMP.x, CAMP.y, 120 + flicker, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(CAMP.x, CAMP.y, CAMP.fireRadius, 0, Math.PI * 2);
  ctx.fillStyle = "#57534e";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(CAMP.x, CAMP.y - 3, 14 + Math.sin(nowSec * 14) * 2.5, 0, Math.PI * 2);
  ctx.fillStyle = "#f97316";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(CAMP.x, CAMP.y - 2, 8 + Math.cos(nowSec * 16) * 1.5, 0, Math.PI * 2);
  ctx.fillStyle = "#fde047";
  ctx.fill();
}

function drawNightLighting(nowSec) {
  if (state.nightAlpha <= 0.01) return;
  const cam = state.camera;
  lightCtx.clearRect(0, 0, lightCanvas.width, lightCanvas.height);
  lightCtx.globalCompositeOperation = "source-over";
  lightCtx.fillStyle = `rgba(8, 12, 30, ${state.nightAlpha})`;
  lightCtx.fillRect(0, 0, lightCanvas.width, lightCanvas.height);
  lightCtx.globalCompositeOperation = "destination-out";

  const punchLight = (worldX, worldY, radius) => {
    const sx = worldX - cam.x;
    const sy = worldY - cam.y;
    if (sx < -radius || sx > canvas.width + radius || sy < -radius || sy > canvas.height + radius) return;
    const g = lightCtx.createRadialGradient(sx, sy, radius * 0.15, sx, sy, radius);
    g.addColorStop(0, "rgba(0, 0, 0, 1)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    lightCtx.fillStyle = g;
    lightCtx.beginPath();
    lightCtx.arc(sx, sy, radius, 0, Math.PI * 2);
    lightCtx.fill();
  };

  punchLight(CAMP.x, CAMP.y, 265 + Math.sin(nowSec * 8) * 8);
  for (const p of state.players) {
    if (!p.isDead) punchLight(p.x, p.y, 170);
  }
  for (const wave of state.waves) punchLight(wave.x, wave.y, 95);
  for (const nova of state.novas) punchLight(nova.x, nova.y, nova.radius + 50);

  ctx.drawImage(lightCanvas, 0, 0);
}

function drawMinimap() {
  const size = 112;
  const pad = 12;
  const mx = canvas.width - size - pad;
  const my = pad;
  const scale = size / WORLD.width;

  ctx.save();
  ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
  ctx.fillRect(mx, my, size, size);
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(mx, my, size, size);

  ctx.beginPath();
  ctx.arc(mx + CAMP.x * scale, my + CAMP.y * scale, Math.max(4, CAMP.safeRadius * scale), 0, Math.PI * 2);
  ctx.fillStyle = "rgba(251, 146, 60, 0.45)";
  ctx.fill();

  for (const m of state.monsters) {
    ctx.beginPath();
    ctx.arc(mx + m.x * scale, my + m.y * scale, m.isBoss ? 4 : 1.8, 0, Math.PI * 2);
    ctx.fillStyle = m.isBoss ? "#fde047" : "#ef4444";
    ctx.fill();
  }

  for (const p of state.players) {
    if (p.isDead) continue;
    const isMe = p.id === state.player.id;
    ctx.beginPath();
    ctx.arc(mx + p.x * scale, my + p.y * scale, isMe ? 3.2 : 2.5, 0, Math.PI * 2);
    ctx.fillStyle = isMe ? "#ffffff" : p.color;
    ctx.fill();
  }
  ctx.restore();
}

function draw() {
  if (!state) return;
  const nowSec = performance.now() / 1000;
  const cam = state.camera;

  ctx.save();
  if (state.shakeTimer > 0) {
    const intensity = 6 * (state.shakeTimer / 0.22);
    ctx.translate((Math.random() - 0.5) * intensity * 2, (Math.random() - 0.5) * intensity * 2);
  }

  ctx.fillStyle = "#1a2e22";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(-cam.x, -cam.y);

  const startX = Math.floor(cam.x / 60) * 60;
  const startY = Math.floor(cam.y / 60) * 60;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
  ctx.lineWidth = 1;
  for (let x = startX; x <= cam.x + canvas.width; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, cam.y);
    ctx.lineTo(x, cam.y + canvas.height);
    ctx.stroke();
  }
  for (let y = startY; y <= cam.y + canvas.height; y += 60) {
    ctx.beginPath();
    ctx.moveTo(cam.x, y);
    ctx.lineTo(cam.x + canvas.width, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "#ef4444";
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, WORLD.width, WORLD.height);

  drawCampArea(nowSec);

  for (const node of state.resources) {
    if (node.respawnTimer > 0) continue;
    if (node.x < cam.x - 50 || node.x > cam.x + canvas.width + 50 || node.y < cam.y - 50 || node.y > cam.y + canvas.height + 50) continue;
    if (node.type === "tree") {
      ctx.fillStyle = "#78350f";
      ctx.fillRect(node.x - 5, node.y + 4, 10, 14);
      ctx.beginPath();
      ctx.arc(node.x, node.y - 4, node.radius, 0, Math.PI * 2);
      ctx.fillStyle = node.hitFlash > 0 ? "#ffffff" : "#15803d";
      ctx.fill();
      ctx.strokeStyle = "#052e16";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      ctx.fillStyle = node.hitFlash > 0 ? "#ffffff" : "#64748b";
      ctx.fill();
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(node.x - 5, node.y - 5, 5, 5);
    }
  }

  const pickupColors = { exp: "#38bdf8", potion: "#ef4444", mana: "#a855f7", wood: "#b45309", ore: "#94a3b8" };
  for (const item of state.pickups) {
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
    ctx.fillStyle = pickupColors[item.type] || "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  for (const ghost of state.afterimages) {
    const alpha = clamp(ghost.life / ghost.maxLife, 0, 1) * 0.55;
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y, ghost.radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(125, 211, 252, ${alpha})`;
    ctx.fill();
  }

  for (const nova of state.novas) {
    const alpha = clamp(nova.life / nova.maxLife, 0, 1);
    ctx.beginPath();
    ctx.arc(nova.x, nova.y, nova.radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(249, 115, 22, ${alpha * 0.25})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(249, 115, 22, ${alpha})`;
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(nova.x, nova.y, nova.radius * 0.72, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(254, 240, 138, ${alpha})`;
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  for (const slash of state.slashes) {
    const alpha = slash.life / slash.maxLife;
    ctx.beginPath();
    ctx.moveTo(slash.x, slash.y);
    ctx.arc(slash.x, slash.y, slash.radius, slash.angle - slash.arc / 2, slash.angle + slash.arc / 2);
    ctx.closePath();
    ctx.fillStyle = `rgba(253, 224, 71, ${alpha * 0.35})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(254, 240, 138, ${alpha})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  for (const wave of state.waves) {
    ctx.save();
    ctx.translate(wave.x, wave.y);
    ctx.rotate(wave.angle);
    ctx.beginPath();
    ctx.arc(0, 0, wave.radius, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.strokeStyle = "rgba(249, 115, 22, 0.5)";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, wave.radius, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.strokeStyle = "#fb923c";
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();
  }

  for (const monster of state.monsters) {
    ctx.beginPath();
    ctx.ellipse(monster.x, monster.y + monster.radius * 0.85, monster.radius * 0.85, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(monster.x, monster.y, monster.radius, 0, Math.PI * 2);
    ctx.fillStyle = monster.hitFlash > 0 ? "#ffffff" : monster.color;
    ctx.fill();
    ctx.strokeStyle = monster.isBoss ? "#fef08a" : "#0f172a";
    ctx.lineWidth = monster.isBoss ? 3.5 : 2;
    ctx.stroke();

    if (monster.isBoss) {
      ctx.font = "20px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("👑", monster.x, monster.y - monster.radius - 14);
    }

    ctx.fillStyle = "#0f172a";
    const eyeOffset = monster.radius * 0.32;
    ctx.beginPath();
    ctx.arc(monster.x - eyeOffset, monster.y - 3, monster.isBoss ? 4 : 2.5, 0, Math.PI * 2);
    ctx.arc(monster.x + eyeOffset, monster.y - 3, monster.isBoss ? 4 : 2.5, 0, Math.PI * 2);
    ctx.fill();

    if (!monster.isBoss) {
      const barW = monster.radius * 2;
      const barX = monster.x - barW / 2;
      const barY = monster.y - monster.radius - 10;
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(barX, barY, barW, 5);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(barX, barY, barW * (monster.hp / monster.maxHp), 5);
    }
  }

  for (const proj of state.enemyProjectiles) {
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
    ctx.fillStyle = proj.color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // วาดผู้เล่นทุกคนในแผนที่ (ตัวเรา + เพื่อนออนไลน์!)
  for (const p of state.players) {
    if (p.isDead) continue;
    const isMe = p.id === state.player.id;
    const blink = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 18) % 2 === 0;

    if (!blink) {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + p.radius * 0.85, p.radius * 0.85, 6, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      ctx.fill();

      const capeX = p.x - Math.cos(p.facingAngle) * 10;
      const capeY = p.y - Math.sin(p.facingAngle) * 10;
      ctx.beginPath();
      ctx.arc(capeX, capeY, p.radius * 0.78, 0, Math.PI * 2);
      ctx.fillStyle = "#1d4ed8";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.dashTimer > 0 ? "#bae6fd" : p.color;
      ctx.fill();
      ctx.strokeStyle = isMe ? "#ffffff" : "#cbd5e1";
      ctx.lineWidth = isMe ? 2.5 : 2;
      ctx.stroke();

      const hiltX = p.x + Math.cos(p.facingAngle) * (p.radius - 2);
      const hiltY = p.y + Math.sin(p.facingAngle) * (p.radius - 2);
      const tipX = p.x + Math.cos(p.facingAngle) * (p.radius + 16);
      const tipY = p.y + Math.sin(p.facingAngle) * (p.radius + 16);
      ctx.beginPath();
      ctx.moveTo(hiltX, hiltY);
      ctx.lineTo(tipX, tipY);
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // ชื่อ + เลเวล + หลอดเลือดเพื่อน
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = isMe ? "#fef08a" : "#e2e8f0";
    ctx.fillText(`Lv.${p.level} ${p.name}`, p.x, p.y - p.radius - 14);

    if (!isMe) {
      const bw = 34;
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(p.x - bw / 2, p.y - p.radius - 10, bw, 4);
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(p.x - bw / 2, p.y - p.radius - 10, bw * (p.hp / p.maxHp), 4);
    }

    if (p.autoFarm) {
      ctx.fillStyle = p.autoRetreat ? "#fbbf24" : "#4ade80";
      ctx.fillText(p.autoRetreat ? "🤖 กลับแคมป์" : "🤖 AUTO", p.x, p.y - p.radius - 26);
    }
  }

  for (const p of state.particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.font = "bold 14px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  for (const ft of state.floatingTexts) {
    ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  drawNightLighting(nowSec);
  drawMinimap();

  if (state.banner) {
    ctx.save();
    ctx.globalAlpha = clamp(state.banner.life / 0.5, 0, 1);
    ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
    ctx.fillRect(canvas.width / 2 - 240, 74, 480, 44);
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2;
    ctx.strokeRect(canvas.width / 2 - 240, 74, 480, 44);
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 18px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(state.banner.text, canvas.width / 2, 102);
    ctx.restore();
  }

  ctx.restore();
}

function updateAutoFarmUI() {
  if (!state) return;
  ui.autoBtn.classList.toggle("active", Boolean(state.autoFarm));
  ui.autoStatus.textContent = state.autoFarm ? "เปิด" : "ปิด";
}

function updateSkillUI() {
  if (!state) return;
  const player = state.player;
  Object.entries(SKILLS).forEach(([name, spec]) => {
    const refs = ui.skills[name];
    const cd = player.skillCd[name] || 0;
    refs.slot.classList.toggle("no-mana", player.mp < spec.cost);
    if (cd > 0) {
      refs.cd.classList.add("active");
      refs.cd.textContent = cd.toFixed(1);
    } else {
      refs.cd.classList.remove("active");
      refs.cd.textContent = "";
    }
  });
}

function updateHUD() {
  if (!state) return;
  const player = state.player;
  ui.level.textContent = player.level;
  ui.hpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
  ui.hpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;
  ui.mpText.textContent = `${Math.floor(player.mp)} / ${player.maxMp}`;
  ui.mpBar.style.width = `${(player.mp / player.maxMp) * 100}%`;
  ui.expText.textContent = `${player.exp} / ${player.expToNext}`;
  ui.expBar.style.width = `${Math.min(100, (player.exp / player.expToNext) * 100)}%`;
  ui.wood.textContent = player.wood;
  ui.ore.textContent = player.ore;
  ui.atk.textContent = player.atk;
  ui.kills.textContent = player.kills ?? state.kills;

  if (state.isNight) {
    const left = Math.ceil(TIME_CYCLE.daySeconds + TIME_CYCLE.nightSeconds - state.cycleTime);
    ui.timePill.textContent = `🌙 กลางคืน (${left}s)`;
    ui.timePill.classList.add("is-night");
  } else {
    const left = Math.ceil(TIME_CYCLE.daySeconds - state.cycleTime);
    ui.timePill.textContent = `☀️ กลางวัน (${left}s)`;
    ui.timePill.classList.remove("is-night");
  }

  const boss = state.monsters.find((m) => m.isBoss);
  if (boss) {
    ui.bossHud.classList.remove("hidden");
    ui.bossName.textContent = `👑 ${boss.name}`;
    ui.bossHpText.textContent = `${Math.max(0, Math.ceil(boss.hp))} / ${boss.maxHp}`;
    ui.bossHpBar.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
  } else {
    ui.bossHud.classList.add("hidden");
  }

  updateSkillUI();
}

function gameLoop(now) {
  if (state) {
    const dt = Math.min((now - state.lastTime) / 1000, 0.05);
    state.lastTime = now;

    if (mode === "solo" && !state.isPaused && !state.isGameOver) {
      updateSolo(dt);
      updateHUD();
    }
    if (mode === "online" || (mode === "solo" && !state.isPaused)) {
      updateVisualEffects(dt);
    }
    draw();
  }
  requestAnimationFrame(gameLoop);
}

// เริ่มต้นแสดงฉากพื้นหลังรอผู้เล่นกดเข้าเกม
state = createInitialState();
if (typeof io === "undefined") {
  ui.joinStatus.textContent = "💡 เปิดแบบไฟล์ตรง: กด 'เล่นคนเดียว' หรือรัน node server.js เพื่อเล่นออนไลน์";
}
requestAnimationFrame(gameLoop);
