const SAVE_KEY = "spell_amulet_puzzle_save_v2";
const LEGACY_SAVE_KEY = "spell_amulet_puzzle_save_v1";

export const SLOT_COUNT = 6;

export const DEFAULT_INITIAL_GEMS = [
  "gem_nature",
  "gem_fire",
  "gem_light",
  "gem_water",
  "gem_dark",
  "gem_nature_heal"
];

export const DEFAULT_DUNGEONS = [
  {
    id: "dungeon_tutorial",
    name: "ダンジョン1：始まりの試練",
    badge: "TUTORIAL",
    description: "基本属性・複合魔法・防護の霧・複数戦までを学ぶ全5ステージの入門ダンジョン。",
    stages: [
      {
        id: "tut_1",
        name: "STAGE 1：水辺の試練",
        description: "水属性の魔物には自然（緑）の攻撃魔法が有効だ！",
        encounters: [["slime_water"]],
        rewardGemId: "gem_water"
      },
      {
        id: "tut_2",
        name: "STAGE 2：灼熱の試練",
        description: "火属性の魔物には、手に入れた水（青）の魔石を護符にセットして挑もう！",
        encounters: [["salamander_fire"]],
        rewardGemId: "gem_steam"
      },
      {
        id: "tut_3",
        name: "STAGE 3：剛腕の試練",
        description: "敵の一撃は超強力！行動前に『濃霧の双魔石』を左端へスライドしてダメージを半減せよ！",
        encounters: [["golem_giant"]],
        rewardGemId: "gem_wildfire"
      },
      {
        id: "tut_4",
        name: "STAGE 4：双魔の挟撃",
        description: "2体の魔物が同時出現！モンスターをタップして狙う相手を切り替えよう！",
        encounters: [["goblin_nature", "flame_drake"]],
        rewardGemId: "gem_light"
      },
      {
        id: "tut_5",
        name: "STAGE 5：深淵の魔王",
        description: "【BOSS戦】魔王の剛撃を『濃霧』で凌ぎ、弱点の『閃光の魔石（光）』で討ち倒せ！",
        encounters: [["abyss_demon_lord"]],
        rewardGemId: "gem_eclipse"
      }
    ]
  }
];

export const state = {
  config: null,
  monsterMap: new Map(),
  gemMap: new Map(),
  dungeons: [],
  dungeonIndex: 0,
  dungeonProgress: {},
  stages: [],
  stageIndex: 0,
  encounterIndex: 0,
  stageExp: 0,
  stageGold: 0,
  totalExp: 0,
  totalGold: 0,
  equipInventory: {},
  equippedItems: [null, null, null, null, null],
  gemLevels: {},
  gemExp: {},
  cols: 6,
  rows: 5,
  moveTimeSec: 6.0,
  attrKeys: [],
  board: [],
  tileEls: new Map(),
  nextUid: 1,
  playerHp: 1000,
  playerMaxHp: 1000,
  damageReduction: 0,
  battleTurn: 0,
  enemyGrowthRatePerTurn: 0.08,
  enemyGrowthMaxMultiplier: 2.5,
  enemies: [],
  targetEnemyIndex: 0,
  ownedGemIds: [],
  singleColorGemIds: [],
  multiColorGemIds: [],
  rareGemIds: [],
  shapeFlags: {},
  absorbShield: false,
  // 無限回廊：現在のフロア（0=挑戦中ではない）、未確定報酬、最高到達記録
  endlessFloor: 0,
  endlessPendingExp: 0,
  endlessPendingGold: 0,
  endlessBestFloor: 0,
  slots: new Array(SLOT_COUNT).fill(null),
  manaPool: { fire: 0, water: 0, nature: 0, light: 0, dark: 0 },
  draggingIndex: null,
  dragOffset: { x: 0, y: 0 },
  slotDraggingIndex: null,
  timerRafId: null,
  moveStartTime: 0,
  turnTimerActive: false,
  isBusy: false
};

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function loadJsonSafe(path, fallback = null) {
  try {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.warn(`${path} の読み込みに失敗したためデフォルト値を使用します:`, err);
    return fallback;
  }
}

export function getDungeonProgress(dungeonId) {
  return state.dungeonProgress[dungeonId] || { stageIndex: 0, cleared: false };
}

export function saveGameProgress() {
  try {
    const payload = {
      dungeonProgress: state.dungeonProgress,
      ownedGemIds: [...state.ownedGemIds],
      equippedGemIds: state.slots.map((g) => (g ? g.id : null)),
      totalExp: state.totalExp,
      totalGold: state.totalGold,
      equipInventory: { ...state.equipInventory },
      equippedItems: [...state.equippedItems],
      endlessBestFloor: state.endlessBestFloor,
      gemExp: { ...state.gemExp }
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn("オートセーブに失敗しました:", err);
  }
}

export function loadSavedProgress() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      return JSON.parse(raw);
    }
    const legacyRaw = localStorage.getItem(LEGACY_SAVE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      return {
        dungeonProgress: {
          dungeon_tutorial: {
            stageIndex: legacy.stageIndex ?? 0,
            cleared: false
          }
        },
        ownedGemIds: legacy.ownedGemIds || [],
        equippedGemIds: legacy.equippedGemIds || []
      };
    }
    return null;
  } catch (err) {
    console.warn("セーブデータの読み込みに失敗しました:", err);
    return null;
  }
}

export function clearSavedProgress() {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(LEGACY_SAVE_KEY);
  } catch (err) {
    console.warn("セーブデータの削除に失敗しました:", err);
  }
}

// 敵の凶暴化：戦闘ターンが進むほど敵の攻撃力が上がる（①バランス調整）
// プレイヤーレベル：累積EXPがしきい値に達するごとに+1（しきい値はdata.jsonのplayer.levelThresholds）
export function getPlayerLevel(exp = state.totalExp) {
  const thresholds = state.config?.player?.levelThresholds ?? [
    600, 1400, 2600, 4000, 5800, 8200, 11200, 15000, 19800
  ];
  return 1 + thresholds.filter((t) => exp >= t).length;
}

// 魔石レベル：重複ドロップで経験値が貯まり、しきい値でレベルアップする
export function getGemExp(gemId) {
  return state.gemExp?.[gemId] ?? 0;
}

export function getGemLevelThresholds() {
  return (
    state.config?.gemLevelThresholds ?? [200, 500, 900, 1400, 2000, 2800, 3800, 5000, 6500]
  );
}

export function getGemLevel(gemId) {
  const exp = getGemExp(gemId);
  return 1 + getGemLevelThresholds().filter((t) => exp >= t).length;
}

// プレイヤーレベルのメリット（A案）：最大HP +100/Lv、魔石ダメージ ×1.05/Lv（いずれもLv1基準）
export function getPlayerMaxHp() {
  const base = state.config?.player?.maxHp ?? 1000;
  return base + 100 * (getPlayerLevel() - 1);
}

export function getPlayerDamageMultiplier() {
  return Math.pow(1.05, getPlayerLevel() - 1);
}

// 魔石レベルのメリット（①案）：ダメージ・回復量 +5%/Lv（Lv1基準）
export function getGemPowerMultiplier(gemId) {
  const gem = state.gemMap.get(gemId);
  return (1 + 0.05 * (getGemLevel(gemId) - 1)) * getEnhanceMultiplier(gem);
}

// 装備：種類（指輪・ローブ等、同じ種類は1つまで）×効果（属性強化・刻の等）の組み合わせ。
// itemId は "効果id:種類id" 形式。属性強化は重ねがけ可、呪いのだけ重ねがけ不可。
export function getEquipTypes() {
  return state.config?.equipment?.types ?? [];
}

export function getEquipEffects() {
  return state.config?.equipment?.effects ?? [];
}

export function getEquipItemDef(itemId) {
  if (!itemId || !itemId.includes(":")) return null;
  const [effectId, typeId] = itemId.split(":");
  const effect = getEquipEffects().find((e) => e.id === effectId);
  const type = getEquipTypes().find((t) => t.id === typeId);
  if (!effect || !type) return null;
  return {
    itemId,
    effect,
    type,
    name: `${effect.prefix}${type.name}`,
    description: equipEffectDescription(effect)
  };
}

export function equipEffectDescription(effect) {
  switch (effect.kind) {
    case "attr": {
      const label = state.config?.attributes?.[effect.attr]?.label ?? effect.attr;
      return `${label}属性を含む魔石の効果 +${Math.round(effect.bonus * 100)}%`;
    }
    case "time":
      return `タイル操作時間 +${effect.seconds}秒`;
    case "guard":
      return `被ダメージ -${Math.round(effect.reduction * 100)}%`;
    case "holy":
      return `光属性魔法 +${Math.round(effect.lightBonus * 100)}%／闇属性魔法 ${Math.round(effect.darkBonus * 100)}%`;
    case "cursed":
      return `闇属性魔法 +${Math.round(effect.darkBonus * 100)}%（重ねがけ不可）／ステージクリア時にHP半減`;
    default:
      return "";
  }
}

// その効果の装備を何個セットしているか
export function getEquippedEffectCount(effectId) {
  return (state.equippedItems || []).filter(
    (itemId) => itemId && itemId.split(":")[0] === effectId
  ).length;
}

// 未装備の所持数
export function getEquipInventoryCount(itemId) {
  return state.equipInventory?.[itemId] ?? 0;
}

// 装備による魔石効果の倍率。属性強化は1個につき+5%（複数属性は加算）。
// 同一ターンに同じ属性のマナは最初の魔石が全消費するため、二重取りにはならない
export function getEnhanceMultiplier(gem) {
  if (!gem) return 1;
  const attrs = gem.attributes || [];
  let bonus = 0;
  let cursedApplied = false;
  (state.equippedItems || []).forEach((itemId) => {
    const def = getEquipItemDef(itemId);
    if (!def) return;
    const { effect } = def;
    if (effect.kind === "attr" && attrs.includes(effect.attr)) {
      bonus += effect.bonus;
    } else if (effect.kind === "holy") {
      if (attrs.includes("light")) bonus += effect.lightBonus;
      if (attrs.includes("dark")) bonus += effect.darkBonus;
    } else if (effect.kind === "cursed" && !cursedApplied) {
      cursedApplied = true;
      if (attrs.includes("dark")) bonus += effect.darkBonus;
    }
  });
  return 1 + bonus;
}

// 刻の装備による操作時間の延長
export function getMoveTimeSec() {
  const toki = getEquipEffects().find((e) => e.kind === "time");
  const count = toki ? getEquippedEffectCount(toki.id) : 0;
  return state.moveTimeSec + count * (toki?.seconds ?? 1);
}

// 魔法の装備による被ダメージ軽減率
export function getGuardReduction() {
  const magic = getEquipEffects().find((e) => e.kind === "guard");
  if (!magic) return 0;
  return getEquippedEffectCount(magic.id) * magic.reduction;
}

// 魔石封印：封印スキル持ちの敵が生きている間、左端の装備中スロットが使用不可になる
export function getSealedSlotIndex() {
  const sealActive = state.enemies.some((e) => e.hp > 0 && e.sealActive);
  if (!sealActive) return -1;
  return state.slots.findIndex((s) => s !== null);
}

export function getEnemyGrowthMultiplier() {
  const rate = state.enemyGrowthRatePerTurn ?? 0.08;
  const max = state.enemyGrowthMaxMultiplier ?? 2.5;
  return Math.min(max, 1 + rate * Math.max(0, state.battleTurn - 1));
}

export function getEffectiveEnemyAttack(enemy) {
  // 弱体デバフ（萎枯）：持続中は攻撃力が weakenRate 分下がる
  const weakenMult = enemy.weakenTurns > 0 ? 1 - (enemy.weakenRate ?? 0.3) : 1;
  return Math.round(enemy.attack * getEnemyGrowthMultiplier() * weakenMult);
}

export function getAffinityMultiplier(gemAttributes, enemyAttribute) {
  const chart = state.config?.typeChart || {};
  let bestMultiplier = 0;

  gemAttributes.forEach((attr) => {
    const mult = chart[attr]?.[enemyAttribute] ?? 1.0;
    if (mult > bestMultiplier) {
      bestMultiplier = mult;
    }
  });

  return bestMultiplier || 1.0;
}
