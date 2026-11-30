// ============================================================================
// server.js - เซิร์ฟเวอร์กลางสำหรับเกม Hero Grind: Night Camp (Multiplayer)
// รันด้วยคำสั่ง: node server.js
// ============================================================================

const path = require("path");
const http = require("http");
const express = require("express");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
});

const PORT = process.env.PORT || 3000;

// เสิร์ฟไฟล์หน้าเว็บเกม (index.html, style.css, audio.js, game.js)
app.use(express.static(__dirname));

// ค่าตั้งต้นของโลก แคมป์ และตารางข้อมูล
const WORLD = { width: 2200, height: 2200 };
const CAMP = { x: 1100, y: 1100, safeRadius: 175, fireRadius: 22 };
const TIME_CYCLE = { daySeconds: 35, nightSeconds: 30 };

const CONFIG = {
  tickRate: 30,
  baseSpawnInterval: 1.7,
  minSpawnInterval: 0.4,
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
  { name: "Goblin King", color: "#eab308", radius: 36, hp: 360, speed: 84, damage: 24, exp: 140, pattern: "radial" },
  { name: "Crimson Ogre", color: "#ef4444", radius: 40, hp: 620, speed: 94, damage: 34, exp: 220, pattern: "charge" },
  { name: "Shadow Dragon", color: "#a855f7", radius: 44, hp: 960, speed: 102, damage: 42, exp: 360, pattern: "aimed" },
];

const ALLOWED_COLORS = new Set(["#38bdf8", "#4ade80", "#f472b6", "#fbbf24", "#a855f7"]);

let nextMonsterId = 1;
let nextPickupId = 1;
let nextResourceId = 1;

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
        id: nextResourceId++,
        type,
        x,
        y,
        radius: type === "tree" ? 22 : 18,
        hp: type === "tree" ? 36 : 45,
        maxHp: type === "tree" ? 36 : 45,
        hitFlash: 0,
        respawnTimer: 0,
      });
    }
  };
  createGroup("tree", 28);
  createGroup("ore", 20);
  return nodes;
}

const worldState = {
  cycleTime: 0,
  isNight: false,
  nightAlpha: 0,
  spawnTimer: 1.0,
  lastBossLevel: 0,
  players: {},
  resources: createInitialResources(),
  monsters: [],
  pickups: [],
  waves: [],
  enemyProjectiles: [],
};

// Helpers
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const distBetween = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function angleDiff(a, b) {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function emitFx(fx) {
  io.emit("fx", fx);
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

function createPlayer(id, name, color) {
  const angle = Math.random() * Math.PI * 2;
  return {
    id,
    name: String(name || "Hero").trim().slice(0, 16) || "Hero",
    color: ALLOWED_COLORS.has(color) ? color : "#38bdf8",
    x: CAMP.x + Math.cos(angle) * 65,
    y: CAMP.y + Math.sin(angle) * 65,
    radius: 18,
    level: 1,
    hp: 100,
    maxHp: 100,
    mp: 100,
    maxMp: 100,
    mpRegen: 6.5,
    cdMultiplier: 1,
    exp: 0,
    expToNext: 30,
    atk: 16,
    speed: 230,
    attackRange: 82,
    wood: 0,
    ore: 0,
    kills: 0,
    facingAngle: -Math.PI / 2,
    moveX: 0,
    moveY: 0,
    attackCooldown: 0,
    invulnTimer: 2.0,
    dashTimer: 0,
    dashVx: 0,
    dashVy: 0,
    skillCd: { dash: 0, wave: 0, nova: 0 },
    inCamp: true,
    isDead: false,
    isChoosingUpgrade: false,
    autoFarm: false,
    autoRetreat: false,
    autoWanderTimer: 0,
    autoWanderAngle: Math.random() * Math.PI * 2,
  };
}

// Combat & World Actions
function hitResources(player, originX, originY, range, damage, arcCheck = null) {
  for (const node of worldState.resources) {
    if (node.respawnTimer > 0) continue;
    const dist = Math.hypot(node.x - originX, node.y - originY);
    if (dist > range + node.radius) continue;

    if (arcCheck) {
      const angleToNode = Math.atan2(node.y - originY, node.x - originX);
      const inArc = Math.abs(angleDiff(angleToNode, player.facingAngle)) <= arcCheck / 2;
      const veryClose = dist <= player.radius + node.radius + 14;
      if (!inArc && !veryClose) continue;
    }

    node.hp -= damage;
    node.hitFlash = 0.12;
    emitFx({ type: "sound", sound: "chop" });
    emitFx({ type: "particles", x: node.x, y: node.y, color: node.type === "tree" ? "#4ade80" : "#94a3b8", count: 6, speed: 95 });

    if (node.hp <= 0) {
      node.respawnTimer = 18;
      const dropType = node.type === "tree" ? "wood" : "ore";
      const amount = worldState.isNight ? 2 : 1;
      worldState.pickups.push({ id: nextPickupId++, type: dropType, x: node.x, y: node.y, radius: 10, value: amount });
      emitFx({ type: "text", x: node.x, y: node.y - 16, text: `+${amount} ${dropType === "wood" ? "🪵" : "🪨"}`, color: "#fef08a" });
    }
  }
}

function damageMonster(index, damage, knockAngle, knockDist, attacker) {
  const monster = worldState.monsters[index];
  if (!monster) return;

  monster.hp -= damage;
  monster.hitFlash = 0.12;
  emitFx({ type: "sound", sound: "hit" });

  const actualKnock = monster.isBoss ? knockDist * 0.25 : knockDist;
  monster.x = clamp(monster.x + Math.cos(knockAngle) * actualKnock, 0, WORLD.width);
  monster.y = clamp(monster.y + Math.sin(knockAngle) * actualKnock, 0, WORLD.height);

  emitFx({ type: "particles", x: monster.x, y: monster.y, color: monster.color, count: 5, speed: 95 });
  emitFx({ type: "text", x: monster.x, y: monster.y - monster.radius, text: `-${damage}`, color: "#fde047" });

  if (monster.hp <= 0) {
    handleMonsterDefeated(index, attacker);
  }
}

function handleMonsterDefeated(index, attacker) {
  const monster = worldState.monsters[index];
  if (attacker) {
    attacker.kills += 1;
    attacker.mp = Math.min(attacker.maxMp, attacker.mp + 4);
  }

  const nightExpBonus = worldState.isNight ? 1.5 : 1;

  if (monster.isBoss) {
    emitFx({ type: "sound", sound: "levelUp" });
    emitFx({ type: "banner", text: `👑 ปราบ ${monster.name} สำเร็จ!`, duration: 2.5 });
    emitFx({ type: "particles", x: monster.x, y: monster.y, color: "#fbbf24", count: 28, speed: 220 });

    for (let i = 0; i < 5; i++) {
      worldState.pickups.push({
        id: nextPickupId++,
        type: "exp",
        x: monster.x + (Math.random() * 50 - 25),
        y: monster.y + (Math.random() * 50 - 25),
        radius: 9,
        value: Math.round((monster.exp * nightExpBonus) / 5),
      });
    }
    worldState.pickups.push({ id: nextPickupId++, type: "potion", x: monster.x - 16, y: monster.y, radius: 9, value: 45 });
    worldState.pickups.push({ id: nextPickupId++, type: "mana", x: monster.x + 16, y: monster.y, radius: 9, value: 40 });
    worldState.pickups.push({ id: nextPickupId++, type: "ore", x: monster.x, y: monster.y + 18, radius: 10, value: 3 });
  } else {
    worldState.pickups.push({
      id: nextPickupId++,
      type: "exp",
      x: monster.x,
      y: monster.y,
      radius: 8,
      value: Math.round(monster.exp * nightExpBonus),
    });
    if (Math.random() < CONFIG.potionDropChance) {
      worldState.pickups.push({
        id: nextPickupId++,
        type: "potion",
        x: monster.x + (Math.random() * 24 - 12),
        y: monster.y + (Math.random() * 24 - 12),
        radius: 9,
        value: 28,
      });
    } else if (Math.random() < CONFIG.manaDropChance) {
      worldState.pickups.push({
        id: nextPickupId++,
        type: "mana",
        x: monster.x + (Math.random() * 24 - 12),
        y: monster.y + (Math.random() * 24 - 12),
        radius: 9,
        value: 25,
      });
    }
  }

  worldState.monsters.splice(index, 1);
}

function performAttack(player) {
  if (!player || player.isDead || player.isChoosingUpgrade || player.attackCooldown > 0) return;

  player.attackCooldown = CONFIG.playerAttackCooldown;
  const slashArc = Math.PI * 0.9;

  emitFx({ type: "sound", sound: "slash" });
  emitFx({
    type: "slash",
    x: player.x,
    y: player.y,
    angle: player.facingAngle,
    arc: slashArc,
    radius: player.attackRange,
  });

  for (let i = worldState.monsters.length - 1; i >= 0; i--) {
    const monster = worldState.monsters[i];
    const dist = distBetween(player, monster);
    const angleToMonster = Math.atan2(monster.y - player.y, monster.x - player.x);
    const inArc = Math.abs(angleDiff(angleToMonster, player.facingAngle)) <= slashArc / 2;
    const veryClose = dist <= player.radius + monster.radius + 16;

    if (dist <= player.attackRange + monster.radius && (inArc || veryClose)) {
      damageMonster(i, player.atk, angleToMonster, 14, player);
    }
  }

  hitResources(player, player.x, player.y, player.attackRange, player.atk, slashArc);
}

function useSkill(player, name) {
  if (!player || player.isDead || player.isChoosingUpgrade) return;
  const spec = SKILLS[name];
  if (!spec || player.skillCd[name] > 0) return;

  if (player.mp < spec.cost) {
    emitFx({ type: "text", x: player.x, y: player.y - 30, text: "MP ไม่พอ!", color: "#a78bfa" });
    return;
  }

  player.mp -= spec.cost;
  player.skillCd[name] = spec.cooldown * player.cdMultiplier;

  if (name === "dash") {
    if (player.moveX !== 0 || player.moveY !== 0) {
      player.facingAngle = Math.atan2(player.moveY, player.moveX);
    }
    const dashSpeed = 720;
    player.dashTimer = 0.18;
    player.dashVx = Math.cos(player.facingAngle) * dashSpeed;
    player.dashVy = Math.sin(player.facingAngle) * dashSpeed;
    player.invulnTimer = Math.max(player.invulnTimer, 0.28);
    emitFx({ type: "sound", sound: "dash" });
    emitFx({ type: "particles", x: player.x, y: player.y, color: "#7dd3fc", count: 16, speed: 150 });
    emitFx({ type: "text", x: player.x, y: player.y - 28, text: "💨 พุ่งหลบ!", color: "#7dd3fc" });
  } else if (name === "wave") {
    const speed = 490;
    worldState.waves.push({
      ownerId: player.id,
      x: player.x + Math.cos(player.facingAngle) * 24,
      y: player.y + Math.sin(player.facingAngle) * 24,
      vx: Math.cos(player.facingAngle) * speed,
      vy: Math.sin(player.facingAngle) * speed,
      angle: player.facingAngle,
      radius: 36,
      damage: Math.round(player.atk * 1.75),
      life: 0.95,
      hitIds: new Set(),
    });
    emitFx({ type: "sound", sound: "wave" });
    emitFx({ type: "particles", x: player.x, y: player.y, color: "#fb923c", count: 10, speed: 120 });
    emitFx({ type: "text", x: player.x, y: player.y - 28, text: "🔥 คลื่นพลัง!", color: "#fb923c" });
  } else if (name === "nova") {
    const maxRadius = 185;
    emitFx({ type: "nova", x: player.x, y: player.y, maxRadius });
    emitFx({ type: "sound", sound: "nova" });
    emitFx({ type: "particles", x: player.x, y: player.y, color: "#f97316", count: 28, speed: 250 });
    emitFx({ type: "text", x: player.x, y: player.y - 32, text: "💥 ระเบิดพลัง!", color: "#fde047" });

    const novaDamage = Math.round(player.atk * 2.3);
    for (let i = worldState.monsters.length - 1; i >= 0; i--) {
      const monster = worldState.monsters[i];
      if (distBetween(player, monster) <= maxRadius + monster.radius) {
        const pushAngle = Math.atan2(monster.y - player.y, monster.x - player.x);
        damageMonster(i, novaDamage, pushAngle, 38, player);
      }
    }
    hitResources(player, player.x, player.y, maxRadius, novaDamage);
  }
}

function gainExp(player, amount) {
  player.exp += amount;
  emitFx({ type: "text", x: player.x, y: player.y - 28, text: `+${amount} EXP`, color: "#38bdf8" });

  if (player.exp >= player.expToNext) {
    player.exp -= player.expToNext;
    player.level += 1;
    player.expToNext = Math.round(player.expToNext * 1.35 + 15);
    player.isChoosingUpgrade = true;
    player.invulnTimer = Math.max(player.invulnTimer, 10);

    emitFx({ type: "sound", sound: "levelUp" });
    emitFx({ type: "particles", x: player.x, y: player.y, color: "#fbbf24", count: 22, speed: 180 });
    emitFx({ type: "text", x: player.x, y: player.y - 46, text: "LEVEL UP!", color: "#fbbf24" });
    io.to(player.id).emit("levelup", { level: player.level });
  }
}

function hurtPlayer(player, damage) {
  if (!player || player.isDead || player.isChoosingUpgrade || player.invulnTimer > 0) return;

  player.hp = Math.max(0, player.hp - damage);
  player.invulnTimer = 0.65;
  emitFx({ type: "sound", sound: "hurt" });
  emitFx({ type: "text", x: player.x, y: player.y - 26, text: `-${damage}`, color: "#f87171" });
  emitFx({ type: "particles", x: player.x, y: player.y, color: "#ef4444", count: 8, speed: 120 });

  if (player.hp <= 0) {
    player.isDead = true;
    io.to(player.id).emit("gameover", { level: player.level, kills: player.kills });
  }
}

function spawnMonsterAroundPlayers() {
  const activePlayers = Object.values(worldState.players).filter((p) => !p.isDead);
  if (activePlayers.length === 0) return;

  const maxMonsters = 20 + activePlayers.length * 6;
  if (worldState.monsters.length >= maxMonsters) return;

  const anchor = activePlayers[Math.floor(Math.random() * activePlayers.length)];
  const maxLvl = Math.max(...activePlayers.map((p) => p.level));
  const available = MONSTER_TYPES.filter((m) => maxLvl >= m.minLevel);
  const template = available[Math.floor(Math.random() * available.length)];

  let x = 0;
  let y = 0;
  for (let attempt = 0; attempt < 15; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 380 + Math.random() * 140;
    x = clamp(anchor.x + Math.cos(angle) * dist, 35, WORLD.width - 35);
    y = clamp(anchor.y + Math.sin(angle) * dist, 35, WORLD.height - 35);
    if (Math.hypot(x - CAMP.x, y - CAMP.y) > CAMP.safeRadius + template.radius + 45) break;
  }

  if (Math.hypot(x - CAMP.x, y - CAMP.y) <= CAMP.safeRadius + template.radius + 20) return;

  const scale = 1 + (maxLvl - 1) * 0.13;
  const nightSpeed = worldState.isNight ? 1.12 : 1;

  worldState.monsters.push({
    id: nextMonsterId++,
    name: template.name,
    isBoss: false,
    x,
    y,
    radius: template.radius,
    color: template.color,
    hp: Math.round(template.hp * scale),
    maxHp: Math.round(template.hp * scale),
    speed: template.speed * nightSpeed,
    damage: Math.round(template.damage * (1 + (maxLvl - 1) * 0.08)),
    exp: template.exp,
    hitFlash: 0,
  });
}

function spawnBoss(triggerLevel) {
  const activeBoss = worldState.monsters.find((m) => m.isBoss);
  if (activeBoss) return;

  const activePlayers = Object.values(worldState.players).filter((p) => !p.isDead);
  const anchor = activePlayers[0] || { x: CAMP.x + 320, y: CAMP.y };

  const bossTier = Math.min(BOSS_TYPES.length - 1, Math.floor(triggerLevel / 3) - 1);
  const template = BOSS_TYPES[bossTier];
  const playerScale = 1 + Math.max(0, activePlayers.length - 1) * 0.45;
  const maxHp = Math.round(template.hp * (1 + (triggerLevel - 3) * 0.15) * playerScale);

  const angle = Math.random() * Math.PI * 2;
  let x = clamp(anchor.x + Math.cos(angle) * 340, 60, WORLD.width - 60);
  let y = clamp(anchor.y + Math.sin(angle) * 340, 60, WORLD.height - 60);
  if (Math.hypot(x - CAMP.x, y - CAMP.y) <= CAMP.safeRadius + 70) {
    x = CAMP.x + CAMP.safeRadius + 140;
    y = CAMP.y;
  }

  worldState.monsters.push({
    id: nextMonsterId++,
    name: template.name,
    isBoss: true,
    pattern: template.pattern,
    x,
    y,
    radius: template.radius,
    color: template.color,
    hp: maxHp,
    maxHp,
    speed: template.speed,
    damage: template.damage,
    exp: template.exp,
    hitFlash: 0,
    actionTimer: 2.2,
    chargeTimer: 0,
  });

  emitFx({ type: "sound", sound: "bossWarn" });
  emitFx({ type: "banner", text: `⚠️ BOSS ปรากฏตัว: ${template.name}!`, duration: 2.8 });
}

function updateBossBehavior(boss, dt, targetPlayer) {
  boss.actionTimer -= dt;

  if (boss.chargeTimer > 0) {
    boss.chargeTimer -= dt;
    boss.x = clamp(boss.x + boss.chargeVx * dt, boss.radius, WORLD.width - boss.radius);
    boss.y = clamp(boss.y + boss.chargeVy * dt, boss.radius, WORLD.height - boss.radius);
    return true;
  }

  if (boss.actionTimer > 0 || !targetPlayer) return false;

  const angleToPlayer = Math.atan2(targetPlayer.y - boss.y, targetPlayer.x - boss.x);

  if (boss.pattern === "radial") {
    boss.actionTimer = 3.2;
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      worldState.enemyProjectiles.push({
        x: boss.x, y: boss.y, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185,
        radius: 7, damage: Math.round(boss.damage * 0.75), color: "#facc15", life: 3.0,
      });
    }
  } else if (boss.pattern === "charge") {
    boss.actionTimer = 3.0;
    boss.chargeTimer = 0.45;
    boss.chargeVx = Math.cos(angleToPlayer) * 340;
    boss.chargeVy = Math.sin(angleToPlayer) * 340;
    emitFx({ type: "text", x: boss.x, y: boss.y - boss.radius - 10, text: "CHARGE!", color: "#ef4444" });
  } else if (boss.pattern === "aimed") {
    boss.actionTimer = 2.4;
    [-0.25, 0, 0.25].forEach((offset) => {
      const a = angleToPlayer + offset;
      worldState.enemyProjectiles.push({
        x: boss.x, y: boss.y, vx: Math.cos(a) * 235, vy: Math.sin(a) * 235,
        radius: 8, damage: Math.round(boss.damage * 0.8), color: "#c084fc", life: 3.0,
      });
    });
  }
  return false;
}

function runAutoFarmForPlayer(player, dt) {
  if (player.hp <= player.maxHp * 0.28) player.autoRetreat = true;
  else if (player.hp >= player.maxHp * 0.85) player.autoRetreat = false;

  if (player.autoRetreat) {
    const campTarget = { x: CAMP.x, y: CAMP.y + 68 };
    const distCamp = Math.hypot(campTarget.x - player.x, campTarget.y - player.y);
    if (distCamp > 40) {
      const angle = Math.atan2(campTarget.y - player.y, campTarget.x - player.x);
      if (distCamp > 200 && player.skillCd.dash <= 0) {
        player.facingAngle = angle;
        useSkill(player, "dash");
      }
      return { moveX: Math.cos(angle), moveY: Math.sin(angle) };
    }
    return { moveX: 0, moveY: 0 };
  }

  const dangerProj = findNearest(worldState.enemyProjectiles, player, 85);
  if (dangerProj && player.skillCd.dash <= 0) {
    player.facingAngle = Math.atan2(player.y - dangerProj.item.y, player.x - dangerProj.item.x) + Math.PI / 2;
    useSkill(player, "dash");
  }

  const closeThreat = findNearest(worldState.monsters, player, 75);
  const nearPickup = findNearest(worldState.pickups, player, 230);
  if (nearPickup && !closeThreat) {
    const angle = Math.atan2(nearPickup.item.y - player.y, nearPickup.item.x - player.x);
    return { moveX: Math.cos(angle), moveY: Math.sin(angle) };
  }

  const monsterTarget = findNearest(worldState.monsters, player, 560);
  const resourceTarget = !monsterTarget
    ? findNearest(worldState.resources, player, 520, (r) => r.respawnTimer <= 0)
    : null;
  const chosen = monsterTarget || resourceTarget;

  if (chosen) {
    const target = chosen.item;
    const dist = chosen.dist;
    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    player.facingAngle = angle;

    if (dist <= player.attackRange + target.radius - 4) performAttack(player);

    if (monsterTarget) {
      let nearbyCount = 0;
      for (const m of worldState.monsters) {
        if (distBetween(player, m) <= 170) nearbyCount += 1;
      }
      if ((nearbyCount >= 2 || target.isBoss) && player.skillCd.nova <= 0 && player.mp >= 50) {
        useSkill(player, "nova");
      } else if (dist >= 70 && dist <= 310 && player.skillCd.wave <= 0 && player.mp >= 30) {
        useSkill(player, "wave");
      }
    }

    const desiredDist = Math.max(player.radius + target.radius + 10, player.attackRange * 0.68);
    if (dist > desiredDist) return { moveX: Math.cos(angle), moveY: Math.sin(angle) };
    return { moveX: 0, moveY: 0 };
  }

  player.autoWanderTimer -= dt;
  const distFromCamp = Math.hypot(player.x - CAMP.x, player.y - CAMP.y);
  if (player.autoWanderTimer <= 0 || distFromCamp < CAMP.safeRadius + 30 || distFromCamp > 680) {
    player.autoWanderTimer = 2.4;
    if (distFromCamp > 650) player.autoWanderAngle = Math.atan2(CAMP.y - player.y, CAMP.x - player.x);
    else if (distFromCamp < CAMP.safeRadius + 50) player.autoWanderAngle = Math.random() * Math.PI * 2;
    else player.autoWanderAngle += (Math.random() - 0.5) * 1.4;
  }
  return { moveX: Math.cos(player.autoWanderAngle), moveY: Math.sin(player.autoWanderAngle) };
}

// Main Server Tick Loop
function updateWorld(dt) {
  const playerList = Object.values(worldState.players);
  if (playerList.length === 0) return;

  // กลางวัน / กลางคืน
  const totalCycle = TIME_CYCLE.daySeconds + TIME_CYCLE.nightSeconds;
  const wasNight = worldState.isNight;
  worldState.cycleTime = (worldState.cycleTime + dt) % totalCycle;
  worldState.isNight = worldState.cycleTime >= TIME_CYCLE.daySeconds;

  if (!wasNight && worldState.isNight) {
    emitFx({ type: "banner", text: "🌙 ยามค่ำคืนมาเยือนแล้ว! มอนสเตอร์ดุขึ้น + EXP x1.5", duration: 2.6 });
  } else if (wasNight && !worldState.isNight) {
    emitFx({ type: "banner", text: "☀️ เช้าแล้ว! โลกกลับมาสว่างอีกครั้ง", duration: 2.2 });
  }

  const targetDarkness = worldState.isNight ? 0.78 : 0;
  worldState.nightAlpha += (targetDarkness - worldState.nightAlpha) * Math.min(1, dt * 1.4);

  // อัปเดตผู้เล่นแต่ละคน
  for (const player of playerList) {
    if (player.isDead) continue;

    if (player.attackCooldown > 0) player.attackCooldown -= dt;
    if (player.invulnTimer > 0) player.invulnTimer -= dt;
    Object.keys(player.skillCd).forEach((s) => {
      if (player.skillCd[s] > 0) player.skillCd[s] = Math.max(0, player.skillCd[s] - dt);
    });
    player.mp = Math.min(player.maxMp, player.mp + player.mpRegen * dt);

    if (player.isChoosingUpgrade) continue;

    if (player.dashTimer > 0) {
      player.dashTimer -= dt;
      player.x += player.dashVx * dt;
      player.y += player.dashVy * dt;
      emitFx({ type: "afterimage", x: player.x, y: player.y, radius: player.radius });
      emitFx({ type: "particles", x: player.x, y: player.y, color: "#7dd3fc", count: 2, speed: 50 });
    } else {
      let mx = player.moveX;
      let my = player.moveY;
      if (mx === 0 && my === 0 && player.autoFarm) {
        const aiMove = runAutoFarmForPlayer(player, dt);
        mx = aiMove.moveX;
        my = aiMove.moveY;
      }
      if (mx !== 0 || my !== 0) {
        const len = Math.hypot(mx, my);
        player.x += (mx / len) * player.speed * dt;
        player.y += (my / len) * player.speed * dt;
        player.facingAngle = Math.atan2(my, mx);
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

    player.inCamp = Math.hypot(player.x - CAMP.x, player.y - CAMP.y) <= CAMP.safeRadius;
    if (player.inCamp) {
      player.hp = Math.min(player.maxHp, player.hp + 9 * dt);
      player.mp = Math.min(player.maxMp, player.mp + 14 * dt);
    }
  }

  // ทรัพยากรเกิดใหม่
  for (const node of worldState.resources) {
    if (node.hitFlash > 0) node.hitFlash -= dt;
    if (node.respawnTimer > 0) {
      node.respawnTimer -= dt;
      if (node.respawnTimer <= 0) node.hp = node.maxHp;
    }
  }

  // มอนสเตอร์เกิดใหม่
  worldState.spawnTimer -= dt;
  if (worldState.spawnTimer <= 0) {
    spawnMonsterAroundPlayers();
    const maxLvl = Math.max(1, ...playerList.map((p) => p.level));
    const base = Math.max(CONFIG.minSpawnInterval, CONFIG.baseSpawnInterval - (maxLvl - 1) * 0.1);
    worldState.spawnTimer = worldState.isNight ? base * 0.72 : base;
  }

  // คลื่นพลังจากสกิล E
  for (let i = worldState.waves.length - 1; i >= 0; i--) {
    const wave = worldState.waves[i];
    wave.x += wave.vx * dt;
    wave.y += wave.vy * dt;
    wave.life -= dt;
    const owner = worldState.players[wave.ownerId];

    for (let m = worldState.monsters.length - 1; m >= 0; m--) {
      const monster = worldState.monsters[m];
      if (!wave.hitIds.has(monster.id) && distBetween(wave, monster) <= wave.radius + monster.radius) {
        wave.hitIds.add(monster.id);
        damageMonster(m, wave.damage, wave.angle, 20, owner);
      }
    }
    if (wave.life <= 0) worldState.waves.splice(i, 1);
  }

  // อัปเดตมอนสเตอร์และบอส
  const aliveOutsideCamp = playerList.filter((p) => !p.isDead && !p.inCamp);
  const alivePlayers = playerList.filter((p) => !p.isDead);

  for (let i = worldState.monsters.length - 1; i >= 0; i--) {
    const monster = worldState.monsters[i];
    if (monster.hitFlash > 0) monster.hitFlash -= dt;

    // ลบมอนสเตอร์ธรรมดาถ้าไม่มีผู้เล่นอยู่ใกล้เลย
    if (!monster.isBoss && alivePlayers.length > 0) {
      const nearestAny = findNearest(alivePlayers, monster);
      if (nearestAny && nearestAny.dist > 1300) {
        worldState.monsters.splice(i, 1);
        continue;
      }
    }

    const targetPool = aliveOutsideCamp.length > 0 ? aliveOutsideCamp : alivePlayers;
    const nearest = findNearest(targetPool, monster);
    const targetPlayer = nearest ? nearest.item : null;

    let skipMove = false;
    if (monster.isBoss) {
      skipMove = updateBossBehavior(monster, dt, targetPlayer);
    }

    if (!skipMove && targetPlayer) {
      const angle = Math.atan2(targetPlayer.y - monster.y, targetPlayer.x - monster.x);
      monster.x += Math.cos(angle) * monster.speed * dt;
      monster.y += Math.sin(angle) * monster.speed * dt;
    }

    // กันไม่ให้มอนสเตอร์เข้าเขตแคมป์ไฟ
    const distCamp = Math.hypot(monster.x - CAMP.x, monster.y - CAMP.y);
    const minCampDist = CAMP.safeRadius + monster.radius;
    if (distCamp < minCampDist && distCamp > 0.01) {
      monster.x = CAMP.x + ((monster.x - CAMP.x) / distCamp) * minCampDist;
      monster.y = CAMP.y + ((monster.y - CAMP.y) / distCamp) * minCampDist;
    }

    for (const p of alivePlayers) {
      if (distBetween(p, monster) < p.radius + monster.radius) {
        hurtPlayer(p, monster.damage);
      }
    }
  }

  // กระสุนบอส
  for (let i = worldState.enemyProjectiles.length - 1; i >= 0; i--) {
    const proj = worldState.enemyProjectiles[i];
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.life -= dt;

    if (Math.hypot(proj.x - CAMP.x, proj.y - CAMP.y) < CAMP.safeRadius) {
      worldState.enemyProjectiles.splice(i, 1);
      continue;
    }

    let hit = false;
    for (const p of alivePlayers) {
      if (distBetween(p, proj) < p.radius + proj.radius) {
        hurtPlayer(p, proj.damage);
        hit = true;
        break;
      }
    }
    if (hit || proj.life <= 0) worldState.enemyProjectiles.splice(i, 1);
  }

  // เก็บไอเทมบนพื้น
  for (let i = worldState.pickups.length - 1; i >= 0; i--) {
    const item = worldState.pickups[i];
    const nearest = findNearest(alivePlayers, item, CONFIG.pickupMagnetRange);
    if (nearest) {
      const p = nearest.item;
      const pullAngle = Math.atan2(p.y - item.y, p.x - item.x);
      item.x += Math.cos(pullAngle) * 290 * dt;
      item.y += Math.sin(pullAngle) * 290 * dt;

      if (distBetween(p, item) < p.radius + item.radius) {
        emitFx({ type: "sound", sound: "pickup" });
        if (item.type === "exp") gainExp(p, item.value);
        else if (item.type === "potion") {
          const healed = Math.min(item.value, p.maxHp - p.hp);
          p.hp += healed;
          emitFx({ type: "text", x: p.x, y: p.y - 26, text: `+${Math.round(healed)} HP`, color: "#4ade80" });
        } else if (item.type === "mana") {
          const gained = Math.min(item.value, p.maxMp - p.mp);
          p.mp += gained;
          emitFx({ type: "text", x: p.x, y: p.y - 26, text: `+${Math.round(gained)} MP`, color: "#c084fc" });
        } else if (item.type === "wood") {
          p.wood += item.value;
          emitFx({ type: "text", x: p.x, y: p.y - 26, text: `+${item.value} 🪵`, color: "#d97706" });
        } else if (item.type === "ore") {
          p.ore += item.value;
          emitFx({ type: "text", x: p.x, y: p.y - 26, text: `+${item.value} 🪨`, color: "#cbd5e1" });
        }
        worldState.pickups.splice(i, 1);
      }
    }
  }
}

// Socket.io Connection Handling
io.on("connection", (socket) => {
  socket.on("join", ({ name, color }) => {
    const player = createPlayer(socket.id, name, color);
    worldState.players[socket.id] = player;

    socket.emit("joined", { playerId: socket.id, world: WORLD, camp: CAMP });
    io.emit("chat", { name: "ระบบ", color: "#fbbf24", text: `🌟 ${player.name} เข้าสู่แคมป์แล้ว!` });
  });

  socket.on("input", ({ moveX, moveY, facingAngle }) => {
    const player = worldState.players[socket.id];
    if (!player) return;
    player.moveX = clamp(Number(moveX) || 0, -1, 1);
    player.moveY = clamp(Number(moveY) || 0, -1, 1);
    if (typeof facingAngle === "number" && Number.isFinite(facingAngle)) {
      player.facingAngle = facingAngle;
    }
  });

  socket.on("attack", ({ facingAngle } = {}) => {
    const player = worldState.players[socket.id];
    if (!player) return;
    if (typeof facingAngle === "number" && Number.isFinite(facingAngle)) {
      player.facingAngle = facingAngle;
    }
    performAttack(player);
  });

  socket.on("skill", ({ name, facingAngle }) => {
    const player = worldState.players[socket.id];
    if (!player) return;
    if (typeof facingAngle === "number" && Number.isFinite(facingAngle)) {
      player.facingAngle = facingAngle;
    }
    useSkill(player, name);
  });

  socket.on("toggleAuto", () => {
    const player = worldState.players[socket.id];
    if (!player || player.isDead) return;
    player.autoFarm = !player.autoFarm;
    player.autoRetreat = false;
    emitFx({
      type: "text",
      x: player.x,
      y: player.y - 32,
      text: player.autoFarm ? "🤖 เปิดฟาร์มอัตโนมัติ!" : "✋ ปิดฟาร์มอัตโนมัติ",
      color: player.autoFarm ? "#4ade80" : "#cbd5e1",
    });
  });

  socket.on("upgrade", ({ type }) => {
    const player = worldState.players[socket.id];
    if (!player || !player.isChoosingUpgrade) return;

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

    player.isChoosingUpgrade = false;
    player.invulnTimer = 1.5;

    if (player.level % 3 === 0 && player.level > worldState.lastBossLevel) {
      worldState.lastBossLevel = player.level;
      spawnBoss(player.level);
    }
  });

  socket.on("craft", ({ type }) => {
    const player = worldState.players[socket.id];
    if (!player || !player.inCamp || player.isDead) return;
    const cost = CRAFT_RECIPES[type];
    if (!cost) return;

    if (player.wood < cost.wood || player.ore < cost.ore) {
      socket.emit("craftResult", { ok: false, needWood: cost.wood, needOre: cost.ore });
      return;
    }

    player.wood -= cost.wood;
    player.ore -= cost.ore;
    emitFx({ type: "sound", sound: "craft" });
    emitFx({ type: "particles", x: player.x, y: player.y, color: "#fbbf24", count: 16, speed: 150 });

    let message = "";
    if (type === "sword") {
      player.atk += 6;
      message = "✅ ตีบวกดาบสำเร็จ! (+6 ATK)";
    } else if (type === "armor") {
      player.maxHp += 35;
      player.hp = Math.min(player.maxHp, player.hp + 35);
      message = "✅ ทำเกราะสำเร็จ! (+35 Max HP และฟื้นเลือด)";
    } else if (type === "brew") {
      player.hp = player.maxHp;
      player.mp = player.maxMp;
      gainExp(player, 25);
      message = "✅ ต้มยาแคมป์สำเร็จ! (ฟื้น HP/MP เต็ม + 25 EXP)";
    }

    socket.emit("craftResult", { ok: true, message });
  });

  socket.on("respawn", () => {
    const player = worldState.players[socket.id];
    if (!player || !player.isDead) return;
    player.isDead = false;
    player.hp = player.maxHp;
    player.mp = player.maxMp;
    player.x = CAMP.x;
    player.y = CAMP.y + 72;
    player.invulnTimer = 2.5;
    player.autoRetreat = false;
  });

  socket.on("chat", ({ text }) => {
    const player = worldState.players[socket.id];
    if (!player) return;
    const clean = String(text || "").trim().slice(0, 120);
    if (!clean) return;
    io.emit("chat", { name: player.name, color: player.color, text: clean });
  });

  socket.on("disconnect", () => {
    const player = worldState.players[socket.id];
    if (player) {
      io.emit("chat", { name: "ระบบ", color: "#94a3b8", text: `👋 ${player.name} ออกจากแคมป์` });
      delete worldState.players[socket.id];
    }
  });
});

// รัน Server Tick 30 ครั้ง/วินาที และส่ง Snapshot ล่าสุดให้ผู้เล่นทุกคน
setInterval(() => {
  const dt = 1 / CONFIG.tickRate;
  updateWorld(dt);

  if (Object.keys(worldState.players).length === 0) return;

  io.emit("state", {
    cycleTime: worldState.cycleTime,
    isNight: worldState.isNight,
    nightAlpha: worldState.nightAlpha,
    players: Object.values(worldState.players).map((p) => ({
      id: p.id, name: p.name, color: p.color, x: Math.round(p.x), y: Math.round(p.y),
      radius: p.radius, level: p.level, hp: p.hp, maxHp: p.maxHp, mp: p.mp, maxMp: p.maxMp,
      exp: p.exp, expToNext: p.expToNext, atk: p.atk, speed: p.speed, attackRange: p.attackRange,
      wood: p.wood, ore: p.ore, kills: p.kills, facingAngle: p.facingAngle,
      invulnTimer: p.invulnTimer, dashTimer: p.dashTimer, skillCd: p.skillCd,
      inCamp: p.inCamp, isDead: p.isDead, autoFarm: p.autoFarm, autoRetreat: p.autoRetreat,
    })),
    resources: worldState.resources.map((r) => ({
      type: r.type, x: r.x, y: r.y, radius: r.radius, hitFlash: r.hitFlash, respawnTimer: r.respawnTimer,
    })),
    monsters: worldState.monsters.map((m) => ({
      id: m.id, name: m.name, isBoss: m.isBoss, x: Math.round(m.x), y: Math.round(m.y),
      radius: m.radius, color: m.color, hp: m.hp, maxHp: m.maxHp, hitFlash: m.hitFlash,
    })),
    pickups: worldState.pickups,
    waves: worldState.waves.map((w) => ({ x: w.x, y: w.y, angle: w.angle, radius: w.radius })),
    enemyProjectiles: worldState.enemyProjectiles,
  });
}, 1000 / CONFIG.tickRate);

server.listen(PORT, () => {
  console.log(`🔥 Hero Grind: Night Camp Multiplayer Server กำลังทำงานที่ http://localhost:${PORT}`);
});
