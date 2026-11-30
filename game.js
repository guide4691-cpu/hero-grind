// ============================================================================
// Hero Grind - เกมเก็บเวล 2D ด้วย HTML5 Canvas + JavaScript
// อ่านโค้ดจากบนลงล่างได้เลย มีคอมเมนต์อธิบายการทำงานทุกส่วนครับ!
// ============================================================================

// 1. เชื่อมต่อกับ Element บนหน้าเว็บ (HTML) เพื่อวาดภาพและอัปเดตตัวเลข UI
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const ui = {
  level: document.getElementById("ui-level"),
  hpBar: document.getElementById("ui-hp-bar"),
  hpText: document.getElementById("ui-hp-text"),
  expBar: document.getElementById("ui-exp-bar"),
  expText: document.getElementById("ui-exp-text"),
  atk: document.getElementById("ui-atk"),
  spd: document.getElementById("ui-spd"),
  kills: document.getElementById("ui-kills"),
  levelUpModal: document.getElementById("levelup-modal"),
  gameOverModal: document.getElementById("gameover-modal"),
  gameOverSummary: document.getElementById("gameover-summary"),
  restartBtn: document.getElementById("restart-btn"),
  upgradeButtons: document.querySelectorAll(".upgrade-btn"),
};

// 2. ค่าตั้งต้นของเกม (ลองแก้ตัวเลขตรงนี้เพื่อปรับความยากง่ายได้เลย!)
const CONFIG = {
  baseSpawnInterval: 1.8,   // ระยะเวลาก่อนมอนสเตอร์เกิดใหม่ (วินาที)
  minSpawnInterval: 0.45,   // เกิดเร็วสุดไม่เกินเท่าไร
  maxMonsters: 25,          // จำนวนมอนสเตอร์สูงสุดบนหน้าจอ
  playerAttackCooldown: 0.32,
  pickupMagnetRange: 95,    // ระยะดูดลูกแก้ว EXP เข้าหาตัวละคร
  potionDropChance: 0.18,   // โอกาสดรอปยาเพิ่มเลือด (0.18 = 18%)
};

// ตารางข้อมูลมอนสเตอร์แต่ละชนิด (เพิ่มมอนสเตอร์ใหม่ได้ง่ายๆ แค่เพิ่มใน Array นี้)
const MONSTER_TYPES = [
  {
    name: "Slime",
    minLevel: 1,
    radius: 16,
    color: "#4ade80",
    hp: 25,
    speed: 70,
    damage: 10,
    exp: 10,
  },
  {
    name: "Goblin",
    minLevel: 2,
    radius: 18,
    color: "#facc15",
    hp: 48,
    speed: 105,
    damage: 16,
    exp: 22,
  },
  {
    name: "Orc",
    minLevel: 4,
    radius: 24,
    color: "#fb923c",
    hp: 95,
    speed: 82,
    damage: 24,
    exp: 42,
  },
  {
    name: "Dark Knight",
    minLevel: 6,
    radius: 28,
    color: "#c084fc",
    hp: 170,
    speed: 112,
    damage: 34,
    exp: 80,
  },
];

// 3. ตัวแปรเก็บสถานะทั้งหมดของเกม (State)
let state = null;
const keys = {}; // เก็บสถานะปุ่มคีย์บอร์ดที่กำลังกดค้างอยู่

/** สร้างค่าเริ่มต้นใหม่ทั้งหมด (ใช้ทั้งตอนเริ่มเกม และตอนกดเล่นใหม่) */
function createInitialState() {
  return {
    isPaused: false,
    isGameOver: false,
    kills: 0,
    spawnTimer: 0.5,
    lastTime: performance.now(),
    player: {
      x: canvas.width / 2,
      y: canvas.height / 2,
      radius: 18,
      color: "#38bdf8",
      level: 1,
      hp: 100,
      maxHp: 100,
      exp: 0,
      expToNext: 30,
      atk: 15,
      speed: 220,
      attackRange: 78,
      facingAngle: 0,
      attackCooldown: 0,
      invulnTimer: 0, // เวลาอมตะชั่วคราวหลังโดนตี เพื่อไม่ให้เลือดลดรวดเดียว
    },
    monsters: [],
    pickups: [],       // ลูกแก้ว EXP และโพชั่นเพิ่มเลือด
    slashes: [],       // เอฟเฟกต์รอยฟันดาบ
    floatingTexts: [], // ตัวเลขดาเมจและ EXP ที่ลอยขึ้น
  };
}

// 4. ระบบรับอินพุตจากผู้เล่น (คีย์บอร์ด + เมาส์ + ปุ่มหน้าจอ)
window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();

  // ป้องกันหน้าเว็บเลื่อนเวลาเล่นด้วยปุ่มลูกศรหรือ Spacebar
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
    event.preventDefault();
  }

  keys[key] = true;

  // ถ้าหน้าต่าง Level Up เปิดอยู่ ให้กดเลข 1, 2, 3 เพื่อเลือกอัปเกรดได้
  if (state && !ui.levelUpModal.classList.contains("hidden")) {
    if (key === "1") applyUpgrade("atk");
    if (key === "2") applyUpgrade("hp");
    if (key === "3") applyUpgrade("spd");
    return;
  }

  // กด Spacebar เพื่อโจมตี
  if (key === " " && state && !state.isPaused && !state.isGameOver) {
    performAttack();
  }
});

window.addEventListener("keyup", (event) => {
  keys[event.key.toLowerCase()] = false;
});

// ล้างสถานะปุ่มเมื่อสลับหน้าต่าง เพื่อไม่ให้ตัวละครเดินค้าง
window.addEventListener("blur", () => {
  Object.keys(keys).forEach((key) => {
    keys[key] = false;
  });
});

// คลิกซ้ายบน Canvas เพื่อฟันไปทางเมาส์
canvas.addEventListener("mousedown", (event) => {
  if (!state || state.isPaused || state.isGameOver) return;

  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const mouseX = (event.clientX - rect.left) * scaleX;
  const mouseY = (event.clientY - rect.top) * scaleY;

  state.player.facingAngle = Math.atan2(
    mouseY - state.player.y,
    mouseX - state.player.x
  );
  performAttack();
});

// ปุ่มเลือกอัปเกรดเมื่อ Level Up
ui.upgradeButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    applyUpgrade(btn.dataset.upgrade);
  });
});

// ปุ่มเล่นใหม่เมื่อ Game Over
ui.restartBtn.addEventListener("click", startGame);

// 5. ฟังก์ชันช่วยคำนวณ (Math Helpers)
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** คำนวณส่วนต่างของมุมให้อยู่ในช่วง -PI ถึง PI */
function angleDiff(a, b) {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/** เพิ่มข้อความลอยบนหน้าจอ เช่น -15, +10 EXP, LEVEL UP! */
function addFloatingText(x, y, text, color = "#ffffff") {
  state.floatingTexts.push({
    x,
    y,
    text,
    color,
    life: 0.75,
    maxLife: 0.75,
  });
}

// 6. ระบบต่อสู้ มอนสเตอร์ และเก็บเลเวล (Game Mechanics)
function performAttack() {
  const player = state.player;
  if (player.attackCooldown > 0) return;

  player.attackCooldown = CONFIG.playerAttackCooldown;

  // สร้างเอฟเฟกต์วงฟันดาบ
  const slashArc = Math.PI * 0.9; // ฟันกว้าง ~162 องศา
  state.slashes.push({
    x: player.x,
    y: player.y,
    angle: player.facingAngle,
    arc: slashArc,
    radius: player.attackRange,
    life: 0.16,
    maxLife: 0.16,
  });

  // ตรวจสอบว่ามอนสเตอร์ตัวไหนอยู่ในระยะและมุมที่ฟัน
  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const monster = state.monsters[i];
    const dist = distanceBetween(player, monster);
    const angleToMonster = Math.atan2(monster.y - player.y, monster.x - player.x);
    const inFrontArc = Math.abs(angleDiff(angleToMonster, player.facingAngle)) <= slashArc / 2;
    const veryClose = dist <= player.radius + monster.radius + 16;

    if (dist <= player.attackRange + monster.radius && (inFrontArc || veryClose)) {
      damageMonster(i, player.atk, angleToMonster);
    }
  }
}

function damageMonster(index, damage, knockAngle) {
  const monster = state.monsters[index];
  monster.hp -= damage;
  monster.hitFlash = 0.12;

  // กระแทกมอนสเตอร์ถอยหลังเล็กน้อย
  monster.x += Math.cos(knockAngle) * 14;
  monster.y += Math.sin(knockAngle) * 14;

  addFloatingText(monster.x, monster.y - monster.radius, `-${damage}`, "#fde047");

  if (monster.hp <= 0) {
    handleMonsterDefeated(index);
  }
}

function handleMonsterDefeated(index) {
  const monster = state.monsters[index];
  state.kills += 1;

  // ดรอปลูกแก้ว EXP ณ จุดที่มอนสเตอร์ตาย
  state.pickups.push({
    type: "exp",
    x: monster.x,
    y: monster.y,
    radius: 8,
    value: monster.exp,
  });

  // มีโอกาสดรอปโพชั่นเพิ่มเลือด
  if (Math.random() < CONFIG.potionDropChance) {
    state.pickups.push({
      type: "potion",
      x: monster.x + (Math.random() * 24 - 12),
      y: monster.y + (Math.random() * 24 - 12),
      radius: 9,
      value: 25,
    });
  }

  state.monsters.splice(index, 1);
  updateHUD();
}

function spawnMonster() {
  if (state.monsters.length >= CONFIG.maxMonsters) return;

  // คัดเฉพาะมอนสเตอร์ที่เหมาะสมกับเลเวลของผู้เล่น
  const available = MONSTER_TYPES.filter((m) => state.player.level >= m.minLevel);
  const template = available[Math.floor(Math.random() * available.length)];

  // สุ่มเกิดจากขอบจอทั้ง 4 ด้าน
  const side = Math.floor(Math.random() * 4);
  let x = 0;
  let y = 0;
  const pad = template.radius + 10;

  if (side === 0) {
    x = Math.random() * canvas.width;
    y = -pad;
  } else if (side === 1) {
    x = canvas.width + pad;
    y = Math.random() * canvas.height;
  } else if (side === 2) {
    x = Math.random() * canvas.width;
    y = canvas.height + pad;
  } else {
    x = -pad;
    y = Math.random() * canvas.height;
  }

  // มอนสเตอร์เก่งขึ้นเล็กน้อยตามเลเวลผู้เล่น
  const scale = 1 + (state.player.level - 1) * 0.12;
  const maxHp = Math.round(template.hp * scale);

  state.monsters.push({
    name: template.name,
    x,
    y,
    radius: template.radius,
    color: template.color,
    hp: maxHp,
    maxHp,
    speed: template.speed,
    damage: Math.round(template.damage * (1 + (state.player.level - 1) * 0.08)),
    exp: template.exp,
    hitFlash: 0,
  });
}

function gainExp(amount) {
  const player = state.player;
  player.exp += amount;
  addFloatingText(player.x, player.y - 26, `+${amount} EXP`, "#38bdf8");

  // ถ้า EXP เต็มหลอด -> LEVEL UP!
  if (player.exp >= player.expToNext) {
    player.exp -= player.expToNext;
    player.level += 1;
    player.expToNext = Math.round(player.expToNext * 1.35 + 15);
    addFloatingText(player.x, player.y - 44, "LEVEL UP!", "#fbbf24");

    // หยุดเกมชั่วคราวเพื่อให้ผู้เล่นเลือกอัปสเตตัส
    state.isPaused = true;
    ui.levelUpModal.classList.remove("hidden");
  }

  updateHUD();
}

function applyUpgrade(type) {
  const player = state.player;

  if (type === "atk") {
    player.atk += 6;
  } else if (type === "hp") {
    player.maxHp += 35;
    player.hp = player.maxHp;
  } else if (type === "spd") {
    player.speed += 25;
    player.attackRange += 8;
  }

  ui.levelUpModal.classList.add("hidden");
  state.isPaused = false;
  state.lastTime = performance.now();
  updateHUD();
}

function triggerGameOver() {
  state.isGameOver = true;
  state.isPaused = true;
  ui.gameOverSummary.textContent =
    `คุณไปถึงเลเวล ${state.player.level} และปราบมอนสเตอร์ได้ ${state.kills} ตัว`;
  ui.gameOverModal.classList.remove("hidden");
}

// 7. Game Loop: อัปเดตตรรกะ (Update) และ วาดภาพ (Draw) ทุกเฟรม
function update(dt) {
  const player = state.player;

  // ลดเวลานับถอยหลังต่างๆ
  if (player.attackCooldown > 0) player.attackCooldown -= dt;
  if (player.invulnTimer > 0) player.invulnTimer -= dt;

  // --- การเดินของผู้เล่น ---
  let moveX = 0;
  let moveY = 0;
  if (keys["w"] || keys["arrowup"]) moveY -= 1;
  if (keys["s"] || keys["arrowdown"]) moveY += 1;
  if (keys["a"] || keys["arrowleft"]) moveX -= 1;
  if (keys["d"] || keys["arrowright"]) moveX += 1;

  if (moveX !== 0 || moveY !== 0) {
    // Normalize เวกเตอร์ เพื่อไม่ให้เดินเฉียงเร็วกว่าเดินตรง
    const length = Math.hypot(moveX, moveY);
    moveX /= length;
    moveY /= length;

    player.x += moveX * player.speed * dt;
    player.y += moveY * player.speed * dt;
    player.facingAngle = Math.atan2(moveY, moveX);

    // จำกัดไม่ให้เดินทะลุขอบสนาม
    player.x = clamp(player.x, player.radius, canvas.width - player.radius);
    player.y = clamp(player.y, player.radius, canvas.height - player.radius);
  }

  // --- การเกิดของมอนสเตอร์ ---
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnMonster();
    const interval = Math.max(
      CONFIG.minSpawnInterval,
      CONFIG.baseSpawnInterval - (player.level - 1) * 0.12
    );
    state.spawnTimer = interval;
  }

  // --- การเคลื่อนที่และการชนของมอนสเตอร์ ---
  for (const monster of state.monsters) {
    if (monster.hitFlash > 0) monster.hitFlash -= dt;

    const angle = Math.atan2(player.y - monster.y, player.x - monster.x);
    monster.x += Math.cos(angle) * monster.speed * dt;
    monster.y += Math.sin(angle) * monster.speed * dt;

    // ตรวจสอบการชนกับผู้เล่น
    if (
      player.invulnTimer <= 0 &&
      distanceBetween(player, monster) < player.radius + monster.radius
    ) {
      player.hp = Math.max(0, player.hp - monster.damage);
      player.invulnTimer = 0.65;
      addFloatingText(player.x, player.y - 24, `-${monster.damage}`, "#f87171");
      updateHUD();

      if (player.hp <= 0) {
        triggerGameOver();
        return;
      }
    }
  }

  // --- เก็บไอเทมที่ตกบนพื้น (EXP และ โพชั่น) ---
  for (let i = state.pickups.length - 1; i >= 0; i--) {
    const item = state.pickups[i];
    const dist = distanceBetween(player, item);

    // ดูดไอเทมเข้าหาตัวเมื่อผู้เล่นเข้าใกล้
    if (dist < CONFIG.pickupMagnetRange) {
      const pullAngle = Math.atan2(player.y - item.y, player.x - item.x);
      item.x += Math.cos(pullAngle) * 260 * dt;
      item.y += Math.sin(pullAngle) * 260 * dt;
    }

    if (dist < player.radius + item.radius) {
      if (item.type === "exp") {
        gainExp(item.value);
      } else if (item.type === "potion") {
        const healed = Math.min(item.value, player.maxHp - player.hp);
        player.hp += healed;
        addFloatingText(player.x, player.y - 26, `+${healed} HP`, "#4ade80");
        updateHUD();
      }
      state.pickups.splice(i, 1);
    }
  }

  // --- อัปเดตเอฟเฟกต์รอยฟันและตัวเลขลอย ---
  updateTimedList(state.slashes, dt);
  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.y -= 36 * dt; // ลอยขึ้นด้านบน
    ft.life -= dt;
    if (ft.life <= 0) state.floatingTexts.splice(i, 1);
  }
}

function updateTimedList(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].life -= dt;
    if (list[i].life <= 0) list.splice(i, 1);
  }
}

function draw() {
  // 1) วาดพื้นสนามหญ้าพร้อมตารางจางๆ เพื่อให้เห็นความเร็วการเคลื่อนที่ชัดขึ้น
  ctx.fillStyle = "#1a2e22";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= canvas.width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  // 2) วาดไอเทมที่ตกบนพื้น
  for (const item of state.pickups) {
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
    ctx.fillStyle = item.type === "exp" ? "#38bdf8" : "#ef4444";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // 3) วาดเอฟเฟกต์ฟันดาบ
  for (const slash of state.slashes) {
    const alpha = slash.life / slash.maxLife;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(slash.x, slash.y);
    ctx.arc(
      slash.x,
      slash.y,
      slash.radius,
      slash.angle - slash.arc / 2,
      slash.angle + slash.arc / 2
    );
    ctx.closePath();
    ctx.fillStyle = `rgba(253, 224, 71, ${alpha * 0.35})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(254, 240, 138, ${alpha})`;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // 4) วาดมอนสเตอร์ + หลอดเลือดบนหัว
  for (const monster of state.monsters) {
    ctx.beginPath();
    ctx.arc(monster.x, monster.y, monster.radius, 0, Math.PI * 2);
    ctx.fillStyle = monster.hitFlash > 0 ? "#ffffff" : monster.color;
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();

    // ตาของมอนสเตอร์
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(monster.x - 5, monster.y - 3, 2.5, 0, Math.PI * 2);
    ctx.arc(monster.x + 5, monster.y - 3, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // หลอด HP มอนสเตอร์
    const barW = monster.radius * 2;
    const barX = monster.x - barW / 2;
    const barY = monster.y - monster.radius - 10;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(barX, barY, barW, 5);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(barX, barY, barW * (monster.hp / monster.maxHp), 5);
  }

  // 5) วาดตัวละครผู้เล่น (ฮีโร่)
  const player = state.player;
  const blink = player.invulnTimer > 0 && Math.floor(player.invulnTimer * 16) % 2 === 0;

  if (!blink) {
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
    ctx.fillStyle = player.color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // วาดอาวุธชี้ไปทางที่หันหน้า
    const tipX = player.x + Math.cos(player.facingAngle) * (player.radius + 10);
    const tipY = player.y + Math.sin(player.facingAngle) * (player.radius + 10);
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(tipX, tipY);
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // 6) วาดตัวเลขดาเมจและ EXP ที่ลอยขึ้น
  ctx.font = "bold 14px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  for (const ft of state.floatingTexts) {
    ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.globalAlpha = 1;
}

/** อัปเดตตัวเลขและหลอด HP / EXP บนหน้าเว็บ */
function updateHUD() {
  const player = state.player;
  ui.level.textContent = player.level;
  ui.hpText.textContent = `${player.hp} / ${player.maxHp}`;
  ui.hpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;

  ui.expText.textContent = `${player.exp} / ${player.expToNext}`;
  ui.expBar.style.width = `${Math.min(100, (player.exp / player.expToNext) * 100)}%`;

  ui.atk.textContent = player.atk;
  ui.spd.textContent = player.speed;
  ui.kills.textContent = state.kills;
}

/** วนลูปทำงาน 60 เฟรมต่อวินาที (Game Loop) */
function gameLoop(now) {
  const dt = Math.min((now - state.lastTime) / 1000, 0.05);
  state.lastTime = now;

  if (!state.isPaused && !state.isGameOver) {
    update(dt);
  }

  draw();
  requestAnimationFrame(gameLoop);
}

/** เริ่มเกมใหม่ */
function startGame() {
  state = createInitialState();
  ui.levelUpModal.classList.add("hidden");
  ui.gameOverModal.classList.add("hidden");
  updateHUD();
}

// เริ่มต้นเกมทันทีเมื่อโหลดหน้าเว็บเสร็จ!
startGame();
requestAnimationFrame(gameLoop);
