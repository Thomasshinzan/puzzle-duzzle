import {
  SLOT_COUNT,
  DEFAULT_INITIAL_GEMS,
  DEFAULT_DUNGEONS,
  state,
  wait,
  loadJsonSafe,
  getDungeonProgress,
  saveGameProgress,
  loadSavedProgress,
  clearSavedProgress,
  getAffinityMultiplier,
  getEnemyGrowthMultiplier,
  getEffectiveEnemyAttack,
  getPlayerLevel,
  getGemLevel,
  getPlayerMaxHp,
  getPlayerDamageMultiplier,
  getGemPowerMultiplier,
  getSealedSlotIndex,
  getMoveTimeSec,
  getGuardReduction,
  getEquipTypes,
  getEquipEffects,
  getEquipItemDef,
  getEquippedEffectCount
} from "./state.js?v=37";
import { createUI } from "./ui.js?v=37";
import { createBoardController } from "./board.js?v=37";

const puzzleBoardEl = document.getElementById("puzzle-board");

let boardCtrl = null;

const ui = createUI(state, {
  onSelectDungeon(dungeonIdx) {
    selectDungeonAndStart(dungeonIdx);
  },
  onReturnTitle() {
    boardCtrl?.stopMoveTimer();
    state.turnTimerActive = false;
    state.draggingIndex = null;
    state.slotDraggingIndex = null;
    // 無限回廊の途中離脱は敗北扱い（未確定の報酬は失われる）
    handleDefeatCleanup();
  },
  onSlotDragStarted() {
    boardCtrl?.startMoveTimer(() => boardCtrl.commitTurnAction());
  },
  onEquipGem(slotIdx, gemId) {
    if (state.slots.some((s) => s && s.id === gemId)) return;
    const baseGem = state.gemMap.get(gemId);
    if (baseGem) {
      state.slots[slotIdx] = { ...baseGem };
    }
  },
  onUnequipSlot(slotIdx) {
    state.slots[slotIdx] = null;
  },
  onClearAllSlots() {
    state.slots.fill(null);
  },
  onDeckSaved() {
    saveGameProgress();
  },
  onNextStage() {
    if (isEndlessRun()) {
      startEndlessFloor(state.endlessFloor + 1);
      state.isBusy = false;
      return;
    }
    const isFinalStage = state.stageIndex >= state.stages.length - 1;
    if (isFinalStage) {
      ui.showStartScreen();
      ui.openDungeonModal();
      state.isBusy = false;
      return;
    }
    startStage(state.stageIndex + 1);
    state.isBusy = false;
  },
  onRetreat() {
    // 無限回廊から撤退：未確定の報酬も確定して持ち帰る
    if (isEndlessRun()) {
      bankRewards(state.endlessPendingExp, state.endlessPendingGold);
      state.endlessPendingExp = 0;
      state.endlessPendingGold = 0;
      state.endlessFloor = 0;
      saveGameProgress();
    }
    ui.showStartScreen();
    state.isBusy = false;
  },
  onEquipItem(itemId) {
    const def = getEquipItemDef(itemId);
    if (!def) return;
    if ((state.equipInventory[itemId] ?? 0) <= 0) return;
    const slotIdx = getEquipTypes().findIndex((t) => t.id === def.type.id);
    if (slotIdx === -1) return;
    // 同じ種類の装備があれば外して入れ替える
    const current = state.equippedItems[slotIdx];
    if (current) {
      state.equipInventory[current] = (state.equipInventory[current] ?? 0) + 1;
    }
    state.equipInventory[itemId] -= 1;
    state.equippedItems[slotIdx] = itemId;
    saveGameProgress();
  },
  onUnequipItem(itemId) {
    const idx = state.equippedItems.indexOf(itemId);
    if (idx === -1) return;
    state.equippedItems[idx] = null;
    state.equipInventory[itemId] = (state.equipInventory[itemId] ?? 0) + 1;
    saveGameProgress();
  },
  onSellItem(itemId) {
    if ((state.equipInventory[itemId] ?? 0) <= 0) return;
    state.equipInventory[itemId] -= 1;
    state.totalGold += state.config?.equipment?.sellPrice ?? 100;
    saveGameProgress();
  },
  onResetSave() {
    resetAllProgress({ returnToTitle: true });
  }
});

boardCtrl = createBoardController(puzzleBoardEl, ui, resolveTurn);

function buildNormalizedSlots(rawEquippedIds) {
  const seenIds = new Set();
  const result = new Array(SLOT_COUNT).fill(null);

  for (let i = 0; i < SLOT_COUNT; i++) {
    const gemId = Array.isArray(rawEquippedIds) ? rawEquippedIds[i] : null;
    if (!gemId || !state.gemMap.has(gemId) || seenIds.has(gemId)) continue;
    seenIds.add(gemId);
    result[i] = { ...state.gemMap.get(gemId) };
  }
  return result;
}

async function init() {
  const [data, monstersData, gemsData, stagesData] = await Promise.all([
    loadJsonSafe("./data.json?v=37"),
    loadJsonSafe("./monsters.json?v=37"),
    loadJsonSafe("./gems.json?v=37"),
    loadJsonSafe("./stages.json?v=37", { dungeons: DEFAULT_DUNGEONS })
  ]);

  if (!data || !monstersData || !gemsData) {
    ui.setLog("データファイル(data/monsters/gems.json)の読み込みに失敗しました");
    return;
  }

  state.config = data;
  state.cols = data.board.cols;
  state.rows = data.board.rows;
  state.moveTimeSec = data.board.moveTimeSec ?? 5.0;
  state.attrKeys = Object.keys(data.attributes);

  monstersData.monsters.forEach((m) => state.monsterMap.set(m.id, m));
  const gemList =
    gemsData.gems ||
    [
      ...(gemsData.singleColorGems || []),
      ...(gemsData.multiColorGems || []),
      ...(gemsData.rareGems || [])
    ];
  gemList.forEach((g) => state.gemMap.set(g.id, g));
  // 単色魔石は全てスタート時から所有する（Alanの設計）
  state.singleColorGemIds = (gemsData.singleColorGems || [])
    .map((g) => g.id)
    .filter((id) => state.gemMap.has(id));
  state.multiColorGemIds = (gemsData.multiColorGems || [])
    .map((g) => g.id)
    .filter((id) => state.gemMap.has(id));
  // 新魔石（rareGems）はダンジョン3以降でのみドロップする（Alanの指定）
  state.rareGemIds = (gemsData.rareGems || [])
    .map((g) => g.id)
    .filter((id) => state.gemMap.has(id));

  if (Array.isArray(stagesData?.dungeons) && stagesData.dungeons.length > 0) {
    state.dungeons = stagesData.dungeons;
  } else if (Array.isArray(stagesData?.stages)) {
    state.dungeons = [
      {
        id: "dungeon_tutorial",
        name: "ダンジョン1：始まりの試練",
        badge: "TUTORIAL",
        description: "",
        stages: stagesData.stages
      }
    ];
  } else {
    state.dungeons = DEFAULT_DUNGEONS;
  }

  state.playerMaxHp = data.player.maxHp;
  state.playerHp = data.player.maxHp;
  state.enemyGrowthRatePerTurn = data.battle?.enemyGrowthRatePerTurn ?? 0.08;
  state.enemyGrowthMaxMultiplier = data.battle?.enemyGrowthMaxMultiplier ?? 2.5;

  const saved = loadSavedProgress();
  // 魔石IDのリネーム移行（2026-12-06の整理: gem_nature_atk → gem_nature）
  const migrateGemId = (id) => (id === "gem_nature_atk" ? "gem_nature" : id);
  const savedOwned = Array.isArray(saved?.ownedGemIds) ? saved.ownedGemIds.map(migrateGemId) : [];
  const savedEquipped = Array.isArray(saved?.equippedGemIds) ? saved.equippedGemIds.map((id) => (id ? migrateGemId(id) : id)) : [];
  const validSavedOwned = [...new Set(savedOwned.filter((id) => state.gemMap.has(id)))];

  if (validSavedOwned.length > 0) {
    // 既存セーブにも単色魔石は全て行き渡らせる
    state.ownedGemIds = [...new Set([...validSavedOwned, ...state.singleColorGemIds])];
    state.slots = buildNormalizedSlots(savedEquipped);
    state.dungeonProgress = saved.dungeonProgress || {};
    state.totalExp = saved.totalExp ?? 0;
    state.totalGold = saved.totalGold ?? 0;
    // 装備：種類×効果のitemId形式のみ有効（旧形式のセーブは引き継がない）
    state.equipInventory = {};
    Object.entries(saved.equipInventory ?? {}).forEach(([itemId, count]) => {
      if (getEquipItemDef(itemId) && count > 0) {
        state.equipInventory[itemId] = count;
      }
    });
    state.equippedItems = new Array(getEquipTypes().length).fill(null);
    if (Array.isArray(saved.equippedItems)) {
      saved.equippedItems.forEach((itemId) => {
        const def = getEquipItemDef(itemId);
        if (!def) return;
        const slotIdx = getEquipTypes().findIndex((t) => t.id === def.type.id);
        if (slotIdx >= 0 && !state.equippedItems[slotIdx]) {
          state.equippedItems[slotIdx] = itemId;
        }
      });
    }
    state.endlessBestFloor = saved.endlessBestFloor ?? 0;
    // 魔石の経験値：新形式（gemExp）があればそれを使い、旧形式（gemLevels）しかなければ換算する
    if (saved.gemExp) {
      state.gemExp = saved.gemExp;
    } else if (saved.gemLevels) {
      const thresholds = data.gemLevelThresholds ?? [
        200, 500, 900, 1400, 2000, 2800, 3800, 5000, 6500
      ];
      state.gemExp = {};
      Object.entries(saved.gemLevels).forEach(([id, lv]) => {
        state.gemExp[id] =
          lv <= 1 ? 0 : (thresholds[Math.min(lv - 2, thresholds.length - 1)] ?? 0);
      });
    } else {
      state.gemExp = {};
    }
  } else {
    applyInitialLoadout();
    state.dungeonProgress = {};
    state.totalExp = 0;
    state.gemExp = {};
    saveGameProgress();
  }

  // 所持魔石の経験値の初期値をそろえる（未登録は0）
  state.ownedGemIds.forEach((id) => {
    if (!(id in state.gemExp)) state.gemExp[id] = 0;
  });

  // プレイヤーレベルに応じた最大HPを反映
  state.playerMaxHp = getPlayerMaxHp();
  state.playerHp = state.playerMaxHp;

  boardCtrl.bindBoardEvents();
  ui.showStartScreen();
}

function applyInitialLoadout() {
  const initialIds =
    state.config?.initialEquippedGemIds ??
    state.config?.equippedGemIds ??
    DEFAULT_INITIAL_GEMS;

  // 所有は単色魔石すべて（無ければ初期装備分のみ）、装備は初期装備のまま
  const ownedSource = state.singleColorGemIds.length > 0 ? state.singleColorGemIds : initialIds;
  state.ownedGemIds = [
    ...new Set(ownedSource.filter((id) => id !== null && state.gemMap.has(id)))
  ];
  state.slots = buildNormalizedSlots(initialIds);
}

function resetAllProgress({ returnToTitle = false } = {}) {
  clearSavedProgress();
  applyInitialLoadout();
  state.totalExp = 0;
  state.totalGold = 0;
  state.equipInventory = {};
  state.equippedItems = new Array(getEquipTypes().length || 5).fill(null);
  state.endlessFloor = 0;
  state.endlessPendingExp = 0;
  state.endlessPendingGold = 0;
  state.endlessBestFloor = 0;
  state.gemExp = {};
  state.ownedGemIds.forEach((id) => {
    state.gemExp[id] = 0;
  });
  state.playerMaxHp = getPlayerMaxHp();
  state.playerHp = state.playerMaxHp;
  state.dungeonIndex = 0;
  state.dungeonProgress = {};
  state.stageIndex = 0;
  state.damageReduction = 0;
  state.turnTimerActive = false;
  state.isBusy = false;
  saveGameProgress();

  if (returnToTitle) {
    ui.showStartScreen();
  }
}

function isEndlessRun() {
  return (
    state.dungeons[state.dungeonIndex]?.endless === true && state.endlessFloor > 0
  );
}

function selectDungeonAndStart(dungeonIdx) {
  const dungeon = state.dungeons[dungeonIdx];
  if (!dungeon) return;

  // 無限回廊：解放条件を満たしていれば無料で1Fから挑戦
  if (dungeon.endless) {
    const unlockId = dungeon.unlockDungeonId;
    if (unlockId && !getDungeonProgress(unlockId).cleared) {
      const unlockDungeon = state.dungeons.find((d) => d.id === unlockId);
      ui.notifyDungeonHint(
        `「${unlockDungeon?.name ?? unlockId}」をクリアすると解放されます。`
      );
      return;
    }
    state.dungeonIndex = dungeonIdx;
    state.stages = [];
    state.endlessPendingExp = 0;
    state.endlessPendingGold = 0;
    ui.showGameScreen();
    state.playerHp = state.playerMaxHp;
    startEndlessFloor(1);
    state.isBusy = false;
    return;
  }

  // 特別ダンジョンの通行料：挑戦のたびにゴールドを消費する
  const fee = dungeon.entryFeeGold ?? 0;
  if (fee > 0) {
    if (state.totalGold < fee) {
      ui.notifyDungeonHint(
        `ゴールドが足りません（参加料 ${fee}G / 所持 ${state.totalGold}G）。通常ダンジョンで稼いでから挑戦しよう。`
      );
      return;
    }
    state.totalGold -= fee;
    saveGameProgress();
  }

  state.dungeonIndex = dungeonIdx;
  state.stages = dungeon.stages;

  const prog = getDungeonProgress(dungeon.id);
  const startIdx = prog.cleared
    ? 0
    : Math.max(0, Math.min(state.stages.length - 1, prog.stageIndex ?? 0));

  ui.showGameScreen();
  // ダンジョン挑戦の開始時は全回復（ステージ間では回復しない）
  state.playerHp = state.playerMaxHp;
  startStage(startIdx);
  state.isBusy = false;
}

function startStage(stageIdx) {
  state.stageIndex = stageIdx;
  state.encounterIndex = 0;
  state.stageExp = 0;
  state.stageGold = 0;
  // ステージ開始時の全回復はダンジョン1（チュートリアル）のみ。それ以外はHP持ち越し
  if (state.dungeonIndex === 0) {
    state.playerHp = state.playerMaxHp;
  }
  state.damageReduction = 0;
  state.absorbShield = false;
  state.turnTimerActive = false;

  const dungeon = state.dungeons[state.dungeonIndex];
  const prevProg = getDungeonProgress(dungeon.id);
  state.dungeonProgress[dungeon.id] = {
    stageIndex: stageIdx,
    cleared: prevProg.cleared
  };

  const stage = state.stages[state.stageIndex];
  spawnEncounter(stage.encounters[0]);
  boardCtrl.createInitialBoard();
  renderAll();
  saveGameProgress();

  ui.setLog(stage.description || `${stage.name} 開始！`);
}

function spawnEncounter(encounterEntry) {
  state.battleTurn = 0;
  const monsterIds = Array.isArray(encounterEntry) ? encounterEntry : [encounterEntry];
  state.enemies = monsterIds
    .map((id) => state.monsterMap.get(id))
    .filter(Boolean)
    .map((base) => {
      // ダンジョン別倍率（ダンジョン2以降のモンスターを強化する）
      // 無限回廊はフロア数に応じて倍率が上がる
      const endlessCfg = state.config?.endless ?? {};
      const hpScale = isEndlessRun()
        ? (endlessCfg.hpBase ?? 1.6) +
          (endlessCfg.hpPerFloor ?? 0.1) * (state.endlessFloor - 1)
        : state.config?.battle?.dungeonHpMultipliers?.[state.dungeonIndex] ?? 1;
      const atkScale = isEndlessRun()
        ? (endlessCfg.atkBase ?? 1.2) +
          (endlessCfg.atkPerFloor ?? 0.03) * (state.endlessFloor - 1)
        : state.config?.battle?.dungeonAtkMultipliers?.[state.dungeonIndex] ?? 1;
      const scaledMaxHp = Math.round((base.maxHp * hpScale) / 5) * 5;
      const scaledAttack = Math.round((base.attack * atkScale) / 5) * 5;
      return {
        ...base,
        maxHp: scaledMaxHp,
        hp: scaledMaxHp,
        attack: scaledAttack,
        currentTurn: base.initialTurn ?? base.turnInterval,
        rewardClaimed: false,
        actCount: 0,
        nullifyBuff: null,
        sealActive: false
      };
    });
  state.targetEnemyIndex = 0;
}

// ===== 無限回廊（エンドレスダンジョン） =====
// 1フロア=1戦闘、HP持ち越し。5フロアごとに報酬確定＋ドロップ抽選。
// 敗北・途中離脱で未確定の報酬は失われ、フロアクリア後の撤退では確定して持ち帰れる。

function generateEndlessEncounter(floor) {
  const monsters = [...state.monsterMap.values()];
  const bosses = monsters.filter((m) => m.isBoss);
  const normals = monsters.filter((m) => !m.isBoss);
  const draw = (pool, n) => {
    const copy = [...pool];
    const picked = [];
    while (picked.length < n && copy.length > 0) {
      picked.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
    }
    return picked;
  };
  const checkpointEvery = state.config?.endless?.checkpointEvery ?? 5;
  if (floor % checkpointEvery === 0 && bosses.length > 0) {
    return [draw(bosses, 1)[0].id, ...draw(normals, 2).map((m) => m.id)];
  }
  const count = floor <= 4 ? 2 : 3;
  return draw(normals, count).map((m) => m.id);
}

function startEndlessFloor(floor) {
  state.endlessFloor = floor;
  state.encounterIndex = 0;
  state.stageExp = 0;
  state.stageGold = 0;
  state.damageReduction = 0;
  state.absorbShield = false;
  state.turnTimerActive = false;
  spawnEncounter(generateEndlessEncounter(floor));
  boardCtrl.createInitialBoard();
  renderAll();
  const checkpointEvery = state.config?.endless?.checkpointEvery ?? 5;
  ui.setLog(
    floor % checkpointEvery === 0
      ? `無限回廊 ${floor}F — ボスフロア！`
      : `無限回廊 ${floor}F 開始！`
  );
}

// EXP・ゴールドを確定し、レベルアップしたら現在HPも増やす。戻り値は新レベル（無ければ0）
function bankRewards(exp, gold) {
  const prevLevel = getPlayerLevel(state.totalExp);
  state.totalExp += exp;
  state.totalGold += gold;
  const nowLevel = getPlayerLevel(state.totalExp);
  const playerLevelUp = nowLevel > prevLevel ? nowLevel : 0;
  if (playerLevelUp > 0) {
    state.playerMaxHp = getPlayerMaxHp();
    state.playerHp = Math.min(
      state.playerMaxHp,
      state.playerHp + 100 * (nowLevel - prevLevel)
    );
  }
  return playerLevelUp;
}

// 装備ドロップ：効果×種類のランダムな組み合わせを未装備の所持品に加える
function rollRandomEquipItem() {
  const effects = getEquipEffects();
  const types = getEquipTypes();
  const effect = effects[Math.floor(Math.random() * effects.length)];
  const type = types[Math.floor(Math.random() * types.length)];
  const itemId = `${effect.id}:${type.id}`;
  state.equipInventory[itemId] = (state.equipInventory[itemId] ?? 0) + 1;
  return { itemId, count: state.equipInventory[itemId] };
}

// 呪いの装備：ステージ（フロア）クリア時にHPが半分になる（最低1、重ねても1回）
function applyCursedHpHalving() {
  if (getEquippedEffectCount("cursed") === 0) return false;
  state.playerHp = Math.max(1, Math.floor(state.playerHp / 2));
  return true;
}

// チェックポイントのドロップ抽選：装備30% / 魔石70%（ダンジョン3以降プール）
function rollCheckpointDrop() {
  const itemRate = state.config?.endless?.itemDropRate ?? 0.3;
  if (Math.random() < itemRate) {
    return { droppedItem: rollRandomEquipItem() };
  }
  const pool = [...state.multiColorGemIds, ...state.rareGemIds];
  if (pool.length === 0) return {};
  const dropId = pool[Math.floor(Math.random() * pool.length)];
  const droppedGem = state.gemMap.get(dropId);
  if (state.ownedGemIds.includes(dropId)) {
    const prevGemLevel = getGemLevel(dropId);
    const dropExpGained = state.config?.duplicateGemExp ?? 100;
    state.gemExp[dropId] = (state.gemExp[dropId] ?? 0) + dropExpGained;
    const newGemLevel = getGemLevel(dropId);
    return {
      droppedGem,
      isNewGem: false,
      dropLevel: newGemLevel > prevGemLevel ? newGemLevel : 0,
      dropExpGained
    };
  }
  state.ownedGemIds.push(dropId);
  state.gemExp[dropId] = 0;
  return { droppedGem, isNewGem: true, dropLevel: 0, dropExpGained: 0 };
}

async function handleEndlessFloorClear() {
  const floor = state.endlessFloor;
  const checkpointEvery = state.config?.endless?.checkpointEvery ?? 5;
  ui.setLog(`無限回廊 ${floor}F の魔物をすべて撃破！`);
  await wait(700);

  state.endlessPendingExp += state.stageExp;
  state.endlessPendingGold += state.stageGold;
  if (floor > state.endlessBestFloor) state.endlessBestFloor = floor;

  const isCheckpoint = floor % checkpointEvery === 0;
  let drop = {};
  let playerLevelUp = 0;
  let bankedExp = 0;
  let bankedGold = 0;
  if (isCheckpoint) {
    bankedExp = state.endlessPendingExp;
    bankedGold = state.endlessPendingGold;
    playerLevelUp = bankRewards(bankedExp, bankedGold);
    state.endlessPendingExp = 0;
    state.endlessPendingGold = 0;
    drop = rollCheckpointDrop();
  }
  const cursedHalved = applyCursedHpHalving();
  saveGameProgress();

  const summaryText = isCheckpoint
    ? `チェックポイント到達！ 報酬確定 EXP +${bankedExp} / GOLD +${bankedGold}`
    : `未確定報酬 EXP ${state.endlessPendingExp} / GOLD ${state.endlessPendingGold}（あと${checkpointEvery - (floor % checkpointEvery)}Fで確定）`;
  const modalShown = ui.showStageClearModal({
    bannerText: isCheckpoint ? "CHECKPOINT!" : "FLOOR CLEAR!",
    titleText: `無限回廊 ${floor}F クリア！`,
    summaryText:
      summaryText +
      (playerLevelUp > 0 ? ` レベルアップ！ Lv${playerLevelUp}になった！` : "") +
      (cursedHalved ? ` 呪いの装備でHPが半分になった（残り${state.playerHp}）` : ""),
    nextBtnText: `次のフロア（${floor + 1}F）へ ▶`,
    showRetreat: true,
    droppedGem: drop.droppedGem ?? null,
    isNewGem: drop.isNewGem ?? false,
    dropLevel: drop.dropLevel ?? 0,
    dropExpGained: drop.dropExpGained ?? 0,
    droppedItem: drop.droppedItem ?? null
  });

  if (!modalShown) {
    await wait(1400);
    startEndlessFloor(floor + 1);
    return false;
  }
  return true;
}

// 敗北・途中離脱時の後始末：無限回廊の未確定報酬は失われる
function handleDefeatCleanup() {
  if (isEndlessRun()) {
    state.endlessPendingExp = 0;
    state.endlessPendingGold = 0;
    state.endlessFloor = 0;
    saveGameProgress();
  }
}

function getActiveTargetIndex() {
  if (
    state.enemies[state.targetEnemyIndex] &&
    state.enemies[state.targetEnemyIndex].hp > 0
  ) {
    return state.targetEnemyIndex;
  }
  const firstAlive = state.enemies.findIndex((e) => e.hp > 0);
  if (firstAlive !== -1) {
    state.targetEnemyIndex = firstAlive;
  }
  return firstAlive;
}

function areAllEnemiesDefeated() {
  return state.enemies.length > 0 && state.enemies.every((e) => e.hp <= 0);
}

function renderAll() {
  ui.renderBattleDialog();
  ui.renderManaPool();
  ui.renderSpellSlots();
  ui.renderPlayerHp();
  ui.updateMoveTimer(getMoveTimeSec(), getMoveTimeSec());
  boardCtrl.renderBoard();
}

async function resolveTurn() {
  state.isBusy = true;
  state.battleTurn += 1;
  let waitForClearModal = false;

  try {
    const totalCombo = await boardCtrl.resolveMatchesAndCascade();

    let defeatHandled = false;
    if (state.defeated) {
      // 毒ダメージでHPが0になった場合の敗北処理（このターンはここで終わる）
      ui.setLog("HPが0になった…敗北した！");
      await wait(1000);
      state.defeated = false;
      state.playerHp = state.playerMaxHp;
      state.damageReduction = 0;
      handleDefeatCleanup();
      ui.showStartScreen();
      defeatHandled = true;
    } else if (totalCombo > 0) {
      waitForClearModal = await executeAmuletSequence(totalCombo);
    } else {
      ui.setLog("コンボなし。敵のターンが進んだ！");
      await wait(350);
    }

    ui.hideCombo();
    state.manaPool = { fire: 0, water: 0, nature: 0, light: 0, dark: 0 };
    ui.renderManaPool();
    ui.renderSpellSlots();

    if (!waitForClearModal && !defeatHandled && !areAllEnemiesDefeated()) {
      // 属性無効バフと弱体デバフの残りターンを進める（プレイヤーの攻撃後に1ターン分）
      state.enemies.forEach((enemy) => {
        if (enemy.hp > 0 && enemy.nullifyBuff) {
          enemy.nullifyBuff.turnsLeft -= 1;
          if (enemy.nullifyBuff.turnsLeft <= 0) {
            const label =
              state.config?.attributes?.[enemy.nullifyBuff.attr]?.label ??
              enemy.nullifyBuff.attr;
            enemy.nullifyBuff = null;
            ui.setLog(`${enemy.name}の${label}属性無効が解けた！`);
          }
        }
        if (enemy.hp > 0 && enemy.weakenTurns > 0) {
          enemy.weakenTurns -= 1;
          if (enemy.weakenTurns <= 0) {
            ui.setLog(`${enemy.name}の弱体が解けた！`);
          }
        }
      });
      await advanceEnemyTurns();
      boardCtrl.renderBoard();
      if (state.defeated) {
        state.defeated = false;
        state.playerHp = state.playerMaxHp;
        state.damageReduction = 0;
        handleDefeatCleanup();
        ui.showStartScreen();
      } else {
        // 属性無効の残りターンはバトルログに出す（敵カードには出さない）
        const activeNullify = state.enemies.filter((e) => e.hp > 0 && e.nullifyBuff);
        if (activeNullify.length > 0) {
          const parts = activeNullify.map((e) => {
            const label =
              state.config?.attributes?.[e.nullifyBuff.attr]?.label ?? e.nullifyBuff.attr;
            return `${label}無効 あと${e.nullifyBuff.turnsLeft}T`;
          });
          ui.setLog(`【属性無効中】${parts.join(" ／ ")}`);
        }
      }
    }
  } catch (err) {
    console.error("ターン処理中にエラーが発生しました:", err);
    ui.setLog(`エラー発生: ${err.message}`);
    waitForClearModal = false;
  } finally {
    if (!waitForClearModal) {
      state.isBusy = false;
    }
  }
}

// 属性無効はプレイヤーへのデバフ：いずれかの敵が張っている間、
// その属性を含む魔石のダメージは全ての敵に通らない（張った敵が倒れると解除）
function getNullifiedAttrForGem(gem) {
  return gem.attributes.find((attr) =>
    state.enemies.some((e) => e.hp > 0 && e.nullifyBuff?.attr === attr)
  );
}

function applyAoeDamage(gem, tileScale, comboMultiplier) {
  let hitCount = 0;
  let blockedCount = 0;
  const nullifiedAttr = getNullifiedAttrForGem(gem);
  state.enemies.forEach((enemy, idx) => {
    if (enemy.hp <= 0) return;
    if (nullifiedAttr) {
      blockedCount++;
      return;
    }
    const affinityMult = getAffinityMultiplier(gem.attributes, enemy.attribute);
    const rawPower = Math.round(
      gem.basePower *
        tileScale *
        comboMultiplier *
        affinityMult *
        getPlayerDamageMultiplier() *
        getGemPowerMultiplier(gem.id)
    );
    const damage = Math.max(1, rawPower - enemy.defense);
    enemy.hp = Math.max(0, enemy.hp - damage);
    ui.flashEnemyHit(idx);
    hitCount++;

    if (enemy.hp === 0 && !enemy.rewardClaimed) {
      enemy.rewardClaimed = true;
      state.stageExp += enemy.exp;
      state.stageGold += enemy.gold;
    }
  });
  getActiveTargetIndex();
  return { hitCount, blockedCount };
}

async function executeAmuletSequence(totalCombo) {
  const slotStates = new Array(state.slots.length).fill("");
  const comboMultiplier = 1 + (totalCombo - 1) * 0.1;

  for (let i = 0; i < state.slots.length; i++) {
    const gem = state.slots[i];
    if (!gem) continue;
    if (areAllEnemiesDefeated()) break;

    // 魔石封印：左端の装備中スロットは発動できない（マナも消費しない）
    if (i === getSealedSlotIndex()) {
      slotStates[i] = "sealed";
      ui.renderSpellSlots(slotStates);
      ui.setLog(`スロット${i + 1}【${gem.name}】は封印されていて発動できない！`);
      await wait(420);
      slotStates[i] = "";
      ui.renderSpellSlots(slotStates);
      continue;
    }

    const reqEntries = Object.entries(gem.requirements);
    let minRequiredTotal = 0;
    reqEntries.forEach(([, minCount]) => {
      minRequiredTotal += minCount;
    });

    // 形魔石：マナではなく、消したタイルの形で発動する（形のタイルはマナになっていない）
    const shapeCharged = gem.shape ? !!state.shapeFlags[gem.id] : false;
    if (gem.shape && !shapeCharged) {
      slotStates[i] = "fizzled";
      ui.renderSpellSlots(slotStates);
      ui.setLog(`スロット${i + 1}【${gem.name}】形がそろわず不発！`);
      await wait(360);
      continue;
    }

    const canActivate =
      shapeCharged ||
      reqEntries.every(([attr, minCount]) => (state.manaPool[attr] || 0) >= minCount);

    if (!canActivate) {
      slotStates[i] = "fizzled";
      ui.renderSpellSlots(slotStates);
      ui.setLog(`スロット${i + 1}【${gem.name}】マナ不足で不発！`);
      await wait(360);
      continue;
    }

    let consumedTotal = 0;

    if (shapeCharged) {
      consumedTotal = minRequiredTotal;
    } else {
      reqEntries.forEach(([attr, minCount]) => {
        consumedTotal += state.manaPool[attr];
        state.manaPool[attr] = 0;
      });
    }

    ui.renderManaPool();

    const extraTiles = Math.max(0, consumedTotal - minRequiredTotal);
    const tileScale = 1 + extraTiles * 0.25;

    slotStates[i] = "casting";
    ui.renderSpellSlots(slotStates);

    if (gem.type === "attack") {
      const targetIdx = getActiveTargetIndex();
      const targetEnemy = state.enemies[targetIdx];
      if (targetEnemy) {
        // 属性無効デバフ：その属性を含む魔石のダメージは全ての敵に通らない
        const nullifiedAttr = getNullifiedAttrForGem(gem);
        if (nullifiedAttr) {
          const nullifyLabel =
            state.config?.attributes?.[nullifiedAttr]?.label ?? nullifiedAttr;
          ui.setLog(
            `[${i + 1}] ${gem.name}発動！しかし${nullifyLabel}属性は無効化されている！`
          );
          ui.renderBattleDialog();
          await wait(550);
          slotStates[i] = "";
          ui.renderSpellSlots(slotStates);
          continue;
        }
        const affinityMult = getAffinityMultiplier(gem.attributes, targetEnemy.attribute);
        const rawPower = Math.round(
          gem.basePower *
            tileScale *
            comboMultiplier *
            affinityMult *
            getPlayerDamageMultiplier() *
            getGemPowerMultiplier(gem.id)
        );
        const damage = Math.max(1, rawPower - targetEnemy.defense);
        targetEnemy.hp = Math.max(0, targetEnemy.hp - damage);
        ui.flashEnemyHit(targetIdx);

        // 複合効果：遅延（魔蔓）・回復（命雫）
        let riderTag = "";
        if (gem.delayTurns && targetEnemy.hp > 0) {
          targetEnemy.currentTurn += gem.delayTurns;
          riderTag += ` 行動を${gem.delayTurns}ターン遅らせた！`;
        }
        if (gem.healPower) {
          const rawHeal = Math.round(
            gem.healPower * tileScale * comboMultiplier * getGemPowerMultiplier(gem.id)
          );
          state.playerHp = Math.min(state.playerMaxHp, state.playerHp + rawHeal);
          riderTag += ` HP ${rawHeal}回復！`;
        }

        const affinityTag =
          affinityMult > 1 ? "【弱点1.5倍!】" : affinityMult < 1 ? "【半減0.5倍】" : "";
        ui.setLog(
          `[${i + 1}] ${gem.name}発動！${targetEnemy.name}に${affinityTag} ${damage}ダメージ！${riderTag}`
        );

        if (targetEnemy.hp === 0 && !targetEnemy.rewardClaimed) {
          targetEnemy.rewardClaimed = true;
          state.stageExp += targetEnemy.exp;
          state.stageGold += targetEnemy.gold;
          getActiveTargetIndex();
        }
      }
    } else if (gem.type === "aoe") {
      const { hitCount, blockedCount } = applyAoeDamage(gem, tileScale, comboMultiplier);
      const blockedTag = blockedCount > 0 ? `（${blockedCount}体は属性無効で効かない！）` : "";
      ui.setLog(`[${i + 1}] ${gem.name}発動！敵全体（${hitCount}体）に全体攻撃！${blockedTag}`);
    } else if (gem.type === "aoe_heal") {
      const { hitCount, blockedCount } = applyAoeDamage(gem, tileScale, comboMultiplier);
      const blockedTag = blockedCount > 0 ? `（${blockedCount}体は属性無効で効かない！）` : "";
      // 属性無効中は回復も無効
      if (getNullifiedAttrForGem(gem)) {
        ui.setLog(`[${i + 1}] ${gem.name}発動！しかし属性無効で回復も効かない！${blockedTag}`);
      } else {
        const rawHeal = Math.round(
          (gem.healPower ?? 150) * tileScale * comboMultiplier * getGemPowerMultiplier(gem.id)
        );
        state.playerHp = Math.min(state.playerMaxHp, state.playerHp + rawHeal);
        ui.setLog(`[${i + 1}] ${gem.name}発動！全体（${hitCount}体）攻撃＋HP ${rawHeal}回復！${blockedTag}`);
      }
    } else if (gem.type === "heal") {
      // 属性無効中は回復も無効
      const nullifiedAttr = getNullifiedAttrForGem(gem);
      if (nullifiedAttr) {
        const nullifyLabel =
          state.config?.attributes?.[nullifiedAttr]?.label ?? nullifiedAttr;
        ui.setLog(
          `[${i + 1}] ${gem.name}発動！しかし${nullifyLabel}属性は無効化されている！`
        );
      } else {
        const rawHeal = Math.round(
          gem.basePower * tileScale * comboMultiplier * getGemPowerMultiplier(gem.id)
        );
        state.playerHp = Math.min(state.playerMaxHp, state.playerHp + rawHeal);
        ui.setLog(`[${i + 1}] ${gem.name}発動！(計${consumedTotal}個消費) HP ${rawHeal}回復！`);
      }
    } else if (gem.type === "shield") {
      const baseReduction = gem.reduction ?? 0.5;
      const bonusReduction = Math.min(0.25, extraTiles * 0.05);
      const cap = gem.maxReduction ?? 0.75;
      const totalReduction = Math.min(cap, baseReduction + bonusReduction);
      state.damageReduction = Math.max(state.damageReduction, totalReduction);
      const pctLabel = Math.round(state.damageReduction * 100);
      ui.setLog(`[${i + 1}] ${gem.name}発動！防護が発生し次の被ダメージを${pctLabel}%軽減！`);
    } else if (gem.type === "delay") {
      const delayTurns = gem.delayTurns ?? 1;
      state.enemies.forEach((enemy) => {
        if (enemy.hp > 0) {
          enemy.currentTurn += delayTurns;
        }
      });
      ui.setLog(`[${i + 1}] ${gem.name}発動！敵全体の行動を${delayTurns}ターン遅らせた！`);
    } else if (gem.type === "weaken") {
      const targetIdx = getActiveTargetIndex();
      const targetEnemy = state.enemies[targetIdx];
      if (targetEnemy) {
        // 弱体：攻撃力を duration ターン下げる（重ねがけなし、再発動は持続を更新）
        targetEnemy.weakenRate = gem.weakenRate ?? 0.3;
        targetEnemy.weakenTurns = gem.duration ?? 3;
        const pct = Math.round((gem.weakenRate ?? 0.3) * 100);
        ui.setLog(
          `[${i + 1}] ${gem.name}発動！${targetEnemy.name}の攻撃力を${gem.duration ?? 3}ターン${pct}%下げた！`
        );
      }
    } else if (gem.type === "convert") {
      const converted = boardCtrl.convertAllTiles(gem.convertFrom, gem.convertTo);
      const fromLabel =
        state.config?.attributes?.[gem.convertFrom]?.label ?? gem.convertFrom;
      const toLabel =
        state.config?.attributes?.[gem.convertTo]?.label ?? gem.convertTo;
      ui.setLog(
        converted > 0
          ? `[${i + 1}] ${gem.name}発動！${fromLabel}タイル${converted}個が${toLabel}タイルに変わった！`
          : `[${i + 1}] ${gem.name}発動！しかし変換できる${fromLabel}タイルがなかった…`
      );
    } else if (gem.type === "aquaclothing") {
      // 聖水の衣：次の被ダメージを吸収し、同じ分だけHPを回復する
      state.absorbShield = true;
      ui.setLog(`[${i + 1}] ${gem.name}発動！聖なる水の衣をまとった！`);
    }

    ui.renderBattleDialog();
    ui.renderPlayerHp();
    await wait(550);

    slotStates[i] = "";
    ui.renderSpellSlots(slotStates);
  }

  if (areAllEnemiesDefeated()) {
    if (isEndlessRun()) {
      return await handleEndlessFloorClear();
    }
    const dungeon = state.dungeons[state.dungeonIndex];
    const stage = state.stages[state.stageIndex];
    ui.setLog(`${stage.name} の魔物をすべて撃破！`);
    await wait(700);

    state.encounterIndex++;
    if (state.encounterIndex < stage.encounters.length) {
      spawnEncounter(stage.encounters[state.encounterIndex]);
      ui.setLog("新たな魔物が現れた！");
      ui.renderBattleDialog();
      return false;
    }

    // ドロップ報酬：ダンジョン1は固定報酬、ダンジョン2以降は多色魔石からランダム
    // すでに持っている魔石が出たら、その魔石の経験値になり、貯まるとレベルアップする
    // 特別ダンジョンでは魔石ではなく装備（ランダムな属性）がドロップする
    let droppedGem = null;
    let isNewGem = false;
    let dropLevel = 0;
    let dropExpGained = 0;
    let droppedItem = null;
    // 特別ダンジョン：確率で装備、それ以外は通常の魔石ドロップ（D3以降プール）
    const itemDropRate = state.config?.specialItemDropRate ?? 0.3;
    if (dungeon.dropType === "enhanceItem" && Math.random() < itemDropRate) {
      droppedItem = rollRandomEquipItem();
    } else if (state.dungeonIndex === 0) {
      const rewardId = stage.rewardGemId;
      droppedGem = rewardId ? state.gemMap.get(rewardId) : null;
      if (droppedGem && !state.ownedGemIds.includes(rewardId)) {
        state.ownedGemIds.push(rewardId);
        state.gemExp[rewardId] = 0;
        isNewGem = true;
      }
    } else {
      // ドロップ候補：ダンジョン2は多色魔石のみ、ダンジョン3以降は新魔石も加わる
      const dropPool =
        state.dungeonIndex >= 2
          ? [...state.multiColorGemIds, ...state.rareGemIds]
          : [...state.multiColorGemIds];
      if (dropPool.length > 0) {
        const dropId = dropPool[Math.floor(Math.random() * dropPool.length)];
        droppedGem = state.gemMap.get(dropId);
        if (state.ownedGemIds.includes(dropId)) {
          const prevGemLevel = getGemLevel(dropId);
          dropExpGained = state.config?.duplicateGemExp ?? 100;
          state.gemExp[dropId] = (state.gemExp[dropId] ?? 0) + dropExpGained;
          const newGemLevel = getGemLevel(dropId);
          dropLevel = newGemLevel > prevGemLevel ? newGemLevel : 0;
        } else {
          state.ownedGemIds.push(dropId);
          state.gemExp[dropId] = 0;
          isNewGem = true;
        }
      }
    }

    // 経験値とゴールドを蓄積し、レベルアップ判定（どちらもセーブに残る）
    const prevLevel = getPlayerLevel(state.totalExp);
    state.totalExp += state.stageExp;
    state.totalGold += state.stageGold;
    const nowLevel = getPlayerLevel(state.totalExp);
    const playerLevelUp = nowLevel > prevLevel ? nowLevel : 0;
    if (playerLevelUp > 0) {
      // レベルアップで最大HPが増えた分、現在HPも増える
      state.playerMaxHp = getPlayerMaxHp();
      state.playerHp = Math.min(
        state.playerMaxHp,
        state.playerHp + 100 * (nowLevel - prevLevel)
      );
    }

    const isFinalStage = state.stageIndex >= state.stages.length - 1;
    const prevProg = getDungeonProgress(dungeon.id);
    if (isFinalStage) {
      state.dungeonProgress[dungeon.id] = {
        stageIndex: 0,
        cleared: true
      };
    } else {
      state.dungeonProgress[dungeon.id] = {
        stageIndex: state.stageIndex + 1,
        cleared: prevProg.cleared
      };
    }
    const cursedHalved = applyCursedHpHalving();
    saveGameProgress();

    const modalShown = ui.showStageClearModal({
      dungeonName: dungeon.name,
      stage,
      expGained: state.stageExp,
      goldGained: state.stageGold,
      droppedGem,
      isNewGem,
      dropLevel,
      dropExpGained,
      droppedItem,
      playerLevelUp,
      isFinalStage,
      summaryNote: cursedHalved
        ? `呪いの装備でHPが半分になった（残り${state.playerHp}）`
        : null
    });

    if (!modalShown) {
      const itemMsg = droppedItem
        ? `【${getEquipItemDef(droppedItem.itemId)?.name ?? "装備"}】を獲得！`
        : "";
      const rewardMsg =
        itemMsg ||
        (droppedGem
          ? dropLevel > 0
            ? `【${droppedGem.name}】のレベルが${dropLevel}に上がった！`
            : dropExpGained > 0
              ? `【${droppedGem.name}】の経験値+${dropExpGained}`
              : `【${droppedGem.name}】を獲得！`
          : "");
      ui.setLog(`${stage.name} クリア！ ${rewardMsg}`);
      if (!isFinalStage) {
        await wait(1400);
        startStage(state.stageIndex + 1);
        return false;
      }
      return true;
    }

    return true;
  }

  return false;
}

async function advanceEnemyTurns() {
  for (let idx = 0; idx < state.enemies.length; idx++) {
    const enemy = state.enemies[idx];
    if (!enemy || enemy.hp <= 0) continue;

    enemy.currentTurn--;
    if (enemy.currentTurn <= 0) {
      enemy.currentTurn = enemy.turnInterval;
      enemy.actCount = (enemy.actCount ?? 0) + 1;

      // 属性無効スキル：バフが切れている時に詠唱する（行動を消費、切れたら張り直す）
      const nullifySkill = (enemy.skills || []).find((s) => s.type === "nullify");
      if (nullifySkill && !enemy.nullifyBuff) {
        enemy.nullifyBuff = {
          attr: nullifySkill.attr,
          turnsLeft: nullifySkill.duration ?? 3
        };
        const nullifyLabel =
          state.config?.attributes?.[nullifySkill.attr]?.label ?? nullifySkill.attr;
        ui.setLog(
          `${enemy.name}のスキル！ ${nullifyLabel}属性の攻撃を無効化した！（${enemy.nullifyBuff.turnsLeft}ターン）`
        );
        ui.renderBattleDialog();
        await wait(550);
        continue;
      }

      // お邪魔スキル：初回の行動から通常攻撃と交互に発動（対象タイルが無い時は通常攻撃）
      const jamSkill = (enemy.skills || []).find((s) => s.type === "jam");
      if (jamSkill && enemy.actCount % 2 === 1) {
        const converted = boardCtrl.convertTilesToJunk(jamSkill.attr);
        if (converted > 0) {
          const attrLabel = state.config?.attributes?.[jamSkill.attr]?.label ?? jamSkill.attr;
          ui.setLog(
            `${enemy.name}のスキル！ ${attrLabel}のタイルすべて（${converted}個）がお邪魔タイルに変わった！`
          );
          ui.renderBattleDialog();
          await wait(550);
          continue;
        }
      }

      // 毒スキル：初回の行動から通常攻撃と交互に発動（対象タイルが無い時は通常攻撃）
      const poisonSkill = (enemy.skills || []).find((s) => s.type === "poison");
      if (poisonSkill && enemy.actCount % 2 === 1) {
        const converted = boardCtrl.convertTilesToPoison(
          poisonSkill.attr,
          poisonSkill.count ?? 5
        );
        if (converted > 0) {
          const attrLabel =
            state.config?.attributes?.[poisonSkill.attr]?.label ?? poisonSkill.attr;
          ui.setLog(
            `${enemy.name}のスキル！ ${attrLabel}のタイル${converted}個が毒タイルに変わった！`
          );
          ui.renderBattleDialog();
          await wait(550);
          continue;
        }
      }

      // 封印スキル：左端の魔石を封印する（封印した敵が生きている間持続、未発動の時だけ詠唱）
      const sealSkill = (enemy.skills || []).find((s) => s.type === "seal");
      const sealAlreadyActive = state.enemies.some((e) => e.hp > 0 && e.sealActive);
      if (sealSkill && !sealAlreadyActive) {
        enemy.sealActive = true;
        ui.setLog(`${enemy.name}のスキル！ 左端の魔石を封印した！`);
        ui.renderBattleDialog();
        ui.renderSpellSlots();
        await wait(550);
        continue;
      }

      const rawAttack = getEffectiveEnemyAttack(enemy);
      const growthPct = Math.round((getEnemyGrowthMultiplier() - 1) * 100);
      const growthTag = growthPct > 0 ? `（凶暴化+${growthPct}%）` : "";
      const reduction = state.damageReduction;
      // 魔法の装備：防御魔石の軽減のあとにさらに軽減する
      const finalDamage = Math.max(
        1,
        Math.round(rawAttack * (1 - reduction) * (1 - getGuardReduction()))
      );

      if (state.absorbShield) {
        // 聖水の衣：ダメージを受けず、同じ分だけHPを回復する
        state.absorbShield = false;
        if (reduction > 0) state.damageReduction = 0;
        state.playerHp = Math.min(state.playerMaxHp, state.playerHp + finalDamage);
        ui.setLog(
          `聖水の衣が${enemy.name}の攻撃${growthTag}を吸収！ HPが${finalDamage}回復した！`
        );
      } else {
        state.playerHp = Math.max(0, state.playerHp - finalDamage);

        if (reduction > 0) {
          state.damageReduction = 0;
          ui.setLog(
            `防護が${enemy.name}の攻撃${growthTag}を軽減！ ${finalDamage} のダメージを受けた！`
          );
        } else {
          ui.setLog(`${enemy.name}の攻撃${growthTag}！ ${finalDamage} のダメージを受けた！`);
        }
      }

      ui.renderBattleDialog();
      ui.renderPlayerHp();
      await wait(550);

      if (state.playerHp === 0) {
        if (state.dungeonIndex === 0) {
          // ダンジョン1（チュートリアル）のみ、その場で全回復して戦闘継続
          ui.setLog("HPが0になった！（戦闘不能のためHPを全回復します）");
          await wait(1000);
          state.playerHp = state.playerMaxHp;
          ui.renderPlayerHp();
        } else {
          // ダンジョン2以降は敗北：挑戦終了としてタイトルへ戻す
          ui.setLog("HPが0になった…敗北した！");
          await wait(1200);
          state.defeated = true;
          return;
        }
      }
    }
  }
  ui.renderBattleDialog();
}

init();
