import {
  getDungeonProgress,
  getEffectiveEnemyAttack,
  getPlayerLevel,
  getGemLevel,
  getGemExp,
  getGemLevelThresholds,
  getSealedSlotIndex,
  getEquipInventoryCount,
  getEquipTypes,
  getEquipItemDef,
  getEnhanceMultiplier
} from "./state.js?v=37";

export function createUI(state, callbacks) {
  const dom = {
    startScreen: document.getElementById("start-screen"),
    appContainer: document.getElementById("app"),
    startProgressBadge: document.getElementById("start-progress-badge"),
    startPuzzleBtn: document.getElementById("start-puzzle-btn"),
    startEditBtn: document.getElementById("start-edit-btn"),
    startResetBtn: document.getElementById("start-reset-btn"),
    backToStartBtn: document.getElementById("back-to-start-btn"),
    dungeonModal: document.getElementById("dungeon-modal"),
    closeDungeonBtn: document.getElementById("close-dungeon-btn"),
    dungeonList: document.getElementById("dungeon-list"),
    stageLabel: document.getElementById("stage-label"),
    fogStatusBadge: document.getElementById("fog-status-badge"),
    enemyList: document.getElementById("enemy-list"),
    battleLog: document.getElementById("battle-log"),
    manaPoolBar: document.getElementById("mana-pool-bar"),
    spellSlots: document.getElementById("spell-slots"),
    comboIndicator: document.getElementById("combo-indicator"),
    playerHpText: document.getElementById("player-hp-text"),
    playerHpFill: document.getElementById("player-hp-fill"),
    moveTimerText: document.getElementById("move-timer-text"),
    moveTimerFill: document.getElementById("move-timer-fill"),
    deckScreen: document.getElementById("deck-screen"),
    closeDeckBtn: document.getElementById("close-deck-btn"),
    deckSlotsGrid: document.getElementById("deck-slots-grid"),
    deckSelectedSlotInfo: document.getElementById("deck-selected-slot-info"),
    clearAllSlotsBtn: document.getElementById("clear-all-slots-btn"),
    deckGemGrid: document.getElementById("deck-gem-grid"),
    deckGemDetail: document.getElementById("deck-gem-detail"),
    clearModal: document.getElementById("clear-modal"),
    clearBanner: document.getElementById("clear-banner"),
    clearStageName: document.getElementById("clear-modal-title"),
    clearSummaryText: document.getElementById("clear-summary-text"),
    rewardGemBox: document.getElementById("reward-gem-box"),
    rewardGemIcon: document.getElementById("reward-gem-icon"),
    rewardGemName: document.getElementById("reward-gem-name"),
    rewardGemDesc: document.getElementById("reward-gem-desc"),
    clearOpenDeckBtn: document.getElementById("clear-open-deck-btn"),
    nextStageBtn: document.getElementById("next-stage-btn"),
    retreatBtn: document.getElementById("retreat-btn"),
    zukanScreen: document.getElementById("zukan-screen"),
    settingsScreen: document.getElementById("settings-screen"),
    navDungeonBtn: document.getElementById("nav-dungeon-btn"),
    navEquipBtn: document.getElementById("nav-equip-btn"),
    navZukanBtn: document.getElementById("nav-zukan-btn"),
    equipScreen: document.getElementById("equip-screen"),
    equipBackBtn: document.getElementById("equip-back-btn"),
    equipGold: document.getElementById("equip-gold"),
    equipSlots: document.getElementById("equip-slots"),
    equipList: document.getElementById("equip-list"),
    navSettingsBtn: document.getElementById("nav-settings-btn"),
    zukanBackBtn: document.getElementById("zukan-back-btn"),
    settingsBackBtn: document.getElementById("settings-back-btn"),
    statusLevel: document.getElementById("status-level"),
    statusExp: document.getElementById("status-exp"),
    statusGold: document.getElementById("status-gold"),
    statusEndless: document.getElementById("status-endless"),
    statusItems: document.getElementById("status-items"),
    zukanGemGrid: document.getElementById("zukan-gem-grid"),
    zukanGemDetail: document.getElementById("zukan-gem-detail"),
    dungeonModalHint: document.getElementById("dungeon-modal-hint"),
    rewardLabel: document.getElementById("reward-label")
  };

  let selectedSlotIdx = 0;
  let selectedGemId = null;

  function findNextEmptySlot(startIdx = 0) {
    const len = state.slots.length;
    for (let offset = 0; offset < len; offset++) {
      const idx = (startIdx + offset) % len;
      if (state.slots[idx] === null) return idx;
    }
    return startIdx % len;
  }

  function hideMenuScreens() {
    if (dom.startScreen) dom.startScreen.classList.add("hidden");
    if (dom.zukanScreen) dom.zukanScreen.classList.add("hidden");
    if (dom.settingsScreen) dom.settingsScreen.classList.add("hidden");
    if (dom.equipScreen) dom.equipScreen.classList.add("hidden");
  }

  // ステータス画面がホーム（旧スタート画面）
  function showStartScreen() {
    if (dom.appContainer) dom.appContainer.classList.add("hidden");
    hideMenuScreens();
    if (dom.startScreen) dom.startScreen.classList.remove("hidden");
    updateStartProgress();
  }

  function showZukanScreen() {
    if (dom.appContainer) dom.appContainer.classList.add("hidden");
    hideMenuScreens();
    renderZukan();
    if (dom.zukanScreen) dom.zukanScreen.classList.remove("hidden");
  }

  function showSettingsScreen() {
    if (dom.appContainer) dom.appContainer.classList.add("hidden");
    hideMenuScreens();
    if (dom.settingsScreen) dom.settingsScreen.classList.remove("hidden");
  }

  function showEquipScreen() {
    if (dom.appContainer) dom.appContainer.classList.add("hidden");
    hideMenuScreens();
    renderEquipScreen();
    if (dom.equipScreen) dom.equipScreen.classList.remove("hidden");
  }

  function renderEquipScreen() {
    if (dom.equipGold) {
      dom.equipGold.textContent = `所持ゴールド ${state.totalGold} G`;
    }
    if (dom.equipSlots) {
      dom.equipSlots.innerHTML = getEquipTypes()
        .map((type, idx) => {
          const def = getEquipItemDef(state.equippedItems[idx]);
          if (!def) {
            return `<div class="equip-slot is-empty">${type.icon}<span>${type.name}：空き</span></div>`;
          }
          return `<div class="equip-slot">${def.type.icon}<span>${def.name}</span></div>`;
        })
        .join("");
    }
    if (dom.equipList) {
      const sellPrice = state.config?.equipment?.sellPrice ?? 100;
      const ownedIds = new Set([
        ...Object.keys(state.equipInventory).filter(
          (itemId) => getEquipInventoryCount(itemId) > 0
        ),
        ...state.equippedItems.filter(Boolean)
      ]);
      if (ownedIds.size === 0) {
        dom.equipList.innerHTML = `<p class="deck-detail-empty">装備を所持していない。特別ダンジョンや無限回廊でドロップする。</p>`;
      } else {
        dom.equipList.innerHTML = [...ownedIds]
          .map((itemId) => ({ itemId, def: getEquipItemDef(itemId) }))
          .filter(({ def }) => def)
          .sort((a, b) => a.def.name.localeCompare(b.def.name, "ja"))
          .map(({ itemId, def }) => {
            const isEquipped = state.equippedItems.includes(itemId);
            const inventoryCount = getEquipInventoryCount(itemId);
            return `
          <div class="equip-row">
            <div class="equip-row-info">
              <span class="equip-row-name">${def.type.icon} ${def.name}${isEquipped ? "（装備中）" : ""}</span>
              <span class="equip-row-desc">${def.description}</span>
              <span class="equip-row-count">未装備 ${inventoryCount}個</span>
            </div>
            <div class="equip-row-actions">
              <button type="button" class="equip-action-btn" data-action="equip" data-attr="${itemId}" ${inventoryCount === 0 ? "disabled" : ""}>装備</button>
              <button type="button" class="equip-action-btn" data-action="unequip" data-attr="${itemId}" ${!isEquipped ? "disabled" : ""}>外す</button>
              <button type="button" class="equip-action-btn" data-action="sell" data-attr="${itemId}" ${inventoryCount === 0 ? "disabled" : ""}>売る ${sellPrice}G</button>
            </div>
          </div>`;
          })
          .join("");
      }
    }
  }

  function showGameScreen() {
    hideMenuScreens();
    if (dom.dungeonModal) dom.dungeonModal.classList.add("hidden");
    if (dom.appContainer) dom.appContainer.classList.remove("hidden");
  }

  function updateStartProgress() {
    if (!dom.startProgressBadge) return;
    // 無限回廊は「クリア」の概念がないので分母から除く
    const countable = (state.dungeons || []).filter((d) => !d.endless);
    const totalDungeons = countable.length;
    const clearedCount = countable.filter(
      (d) => getDungeonProgress(d.id).cleared
    ).length;
    const gemCount = state.ownedGemIds?.length || 0;
    dom.startProgressBadge.textContent = `Lv${getPlayerLevel()} ・ 所持魔石 ${gemCount}個 ・ クリア済ダンジョン ${clearedCount}/${totalDungeons}`;

    // ステータス画面のパネル
    const level = getPlayerLevel();
    if (dom.statusLevel) dom.statusLevel.textContent = `Lv${level}`;
    if (dom.statusExp) {
      const thresholds = state.config?.player?.levelThresholds ?? [];
      const next = thresholds[level - 1];
      dom.statusExp.textContent =
        next != null
          ? `${state.totalExp}（次のLvまで あと${next - state.totalExp}）`
          : `${state.totalExp}（MAX）`;
    }
    if (dom.statusGold) dom.statusGold.textContent = `${state.totalGold} G`;
    if (dom.statusEndless) {
      dom.statusEndless.textContent =
        state.endlessBestFloor > 0 ? `${state.endlessBestFloor}F` : "未挑戦";
    }
    if (dom.statusItems) {
      const equippedDefs = state.equippedItems
        .map((itemId) => getEquipItemDef(itemId))
        .filter(Boolean);
      if (equippedDefs.length === 0) {
        const inventoryTotal = Object.values(state.equipInventory).reduce(
          (sum, count) => sum + count,
          0
        );
        dom.statusItems.textContent =
          inventoryTotal > 0
            ? `未装備（所持 ${inventoryTotal}個 — 装備画面でセット）`
            : "なし";
      } else {
        dom.statusItems.innerHTML = equippedDefs
          .map(
            (def) =>
              `<span class="status-item-chip">${def.type.icon} ${def.name}</span>`
          )
          .join("");
      }
    }
  }

  const DUNGEON_HINT_DEFAULT = "挑戦するダンジョンを選択してください";

  function notifyDungeonHint(text) {
    if (dom.dungeonModalHint) dom.dungeonModalHint.textContent = text;
  }

  function openDungeonModal() {
    if (!dom.dungeonModal || !dom.dungeonList) return;
    dom.dungeonList.innerHTML = "";
    notifyDungeonHint(DUNGEON_HINT_DEFAULT);

    state.dungeons.forEach((dungeon, idx) => {
      const prog = getDungeonProgress(dungeon.id);
      const totalStages = dungeon.stages.length;
      const stageNum = Math.min(totalStages, (prog.stageIndex ?? 0) + 1);
      const isEndless = dungeon.endless === true;
      const unlocked =
        !isEndless ||
        !dungeon.unlockDungeonId ||
        getDungeonProgress(dungeon.unlockDungeonId).cleared;
      const statusText = isEndless
        ? unlocked
          ? state.endlessBestFloor > 0
            ? `最高 ${state.endlessBestFloor}F`
            : "挑戦可能"
          : "🔒 LOCKED"
        : prog.cleared
          ? "★ CLEARED"
          : `STAGE ${stageNum}/${totalStages}`;
      const isAdv = dungeon.badge === "ADVANCED";
      const feeText = dungeon.entryFeeGold
        ? `<p class="dungeon-card-desc">💰 参加料 ${dungeon.entryFeeGold}G（所持 ${state.totalGold}G）</p>`
        : "";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dungeon-card-btn";
      btn.innerHTML = `
        <div class="dungeon-card-top">
          <div class="dungeon-card-title-group">
            <span class="dungeon-type-badge ${isEndless ? "endless" : isAdv ? "advanced" : ""}">${dungeon.badge || "DUNGEON"}</span>
            <span class="dungeon-card-name">${dungeon.name}</span>
          </div>
          <span class="dungeon-status-pill ${prog.cleared ? "cleared" : ""}">${statusText}</span>
        </div>
        <p class="dungeon-card-desc">${dungeon.description || ""}</p>
        ${feeText}
      `;

      btn.addEventListener("click", () => {
        callbacks.onSelectDungeon?.(idx);
      });

      dom.dungeonList.appendChild(btn);
    });

    dom.dungeonModal.style.zIndex = "90";
    dom.dungeonModal.classList.remove("hidden");
  }

  function closeDungeonModal() {
    if (dom.dungeonModal) dom.dungeonModal.classList.add("hidden");
  }

  function setLog(text) {
    if (dom.battleLog) dom.battleLog.textContent = text;
  }

  function showCombo(count) {
    if (!dom.comboIndicator) return;
    dom.comboIndicator.textContent = `${count} COMBO`;
    dom.comboIndicator.classList.remove("hidden");
  }

  function hideCombo() {
    if (!dom.comboIndicator) return;
    dom.comboIndicator.classList.add("hidden");
  }

  function flashEnemyHit(enemyIdx = 0) {
    if (!dom.enemyList) return;
    const sprites = dom.enemyList.querySelectorAll(".enemy-sprite");
    const targetSprite = sprites[enemyIdx];
    if (!targetSprite) return;
    targetSprite.classList.add("hit");
    setTimeout(() => targetSprite.classList.remove("hit"), 180);
  }

  function updateMoveTimer(remainingSec, maxSec) {
    if (!dom.moveTimerText || !dom.moveTimerFill) return;
    const clamped = Math.max(0, remainingSec);
    const ratio = maxSec > 0 ? clamped / maxSec : 1;
    const isWarn = ratio <= 0.3;

    dom.moveTimerText.textContent = `TIME ${clamped.toFixed(1)}s`;
    dom.moveTimerText.classList.toggle("warning", isWarn);
    dom.moveTimerFill.style.width = `${ratio * 100}%`;
    dom.moveTimerFill.classList.toggle("warning", isWarn);
  }

  function renderBattleDialog() {
    const dungeon = state.dungeons[state.dungeonIndex];
    if (dungeon?.endless) {
      if (!dom.enemyList) return;
      const checkpointEvery = state.config?.endless?.checkpointEvery ?? 5;
      dom.stageLabel.textContent = `無限回廊 ${state.endlessFloor}F${
        state.endlessFloor % checkpointEvery === 0 ? "（ボス）" : ""
      }`;
    } else {
      const stage = state.stages[state.stageIndex];
      if (!stage || !dom.enemyList) return;
      const waveText = `${stage.name} (${state.encounterIndex + 1}/${stage.encounters.length})`;
      dom.stageLabel.textContent = waveText;
    }

    if (dom.fogStatusBadge) {
      if (state.damageReduction > 0) {
        const pct = Math.round(state.damageReduction * 100);
        dom.fogStatusBadge.textContent = `🌫️防護${pct}%軽減`;
        dom.fogStatusBadge.classList.remove("hidden");
      } else {
        dom.fogStatusBadge.classList.add("hidden");
      }
    }

    const isMulti = state.enemies.length > 1;
    dom.enemyList.classList.toggle("multi-enemy", isMulti);
    dom.enemyList.innerHTML = "";

    state.enemies.forEach((enemy, idx) => {
      const attrInfo = state.config.attributes[enemy.attribute];
      const isDefeated = enemy.hp <= 0;
      const isTargeted = !isDefeated && isMulti && state.targetEnemyIndex === idx;
      const pct = Math.max(0, (enemy.hp / enemy.maxHp) * 100);

      const card = document.createElement("article");
      card.className = [
        "enemy-card",
        enemy.isBoss ? "boss-card" : "",
        isTargeted ? "targeted" : "",
        isDefeated ? "defeated" : ""
      ]
        .filter(Boolean)
        .join(" ");

      const targetBadgeHtml = isTargeted ? `<span class="target-badge">TARGET</span>` : "";
      const bossTagHtml = enemy.isBoss ? `<span class="boss-tag">BOSS</span>` : "";
      const turnText = isMulti
        ? `${enemy.currentTurn}/${enemy.turnInterval}T`
        : `あと ${enemy.currentTurn} / ${enemy.turnInterval} ターン`;
      const statsText = isMulti
        ? `攻${getEffectiveEnemyAttack(enemy)} 防${enemy.defense}`
        : `攻撃 ${getEffectiveEnemyAttack(enemy)} / 防御 ${enemy.defense} / ${enemy.turnInterval}T毎`;

      card.innerHTML = `
        ${targetBadgeHtml}
        <div class="enemy-sprite" aria-hidden="true">${enemy.sprite}</div>
        <div class="enemy-info">
          <div class="enemy-header-row">
            <div class="enemy-name-group">
              <span class="attr-dot attr-${enemy.attribute}">${attrInfo.label}</span>
              <h2 class="enemy-name">${enemy.name}</h2>
            </div>
            <span class="turn-badge ${enemy.currentTurn === 1 ? "urgent" : ""}">${turnText}</span>
          </div>
          <div class="hp-bar-track enemy-hp-track">
            <div class="hp-bar-fill enemy-hp-fill" style="width: ${pct}%"></div>
          </div>
          <div class="enemy-stats-row">
            ${bossTagHtml}
            <span class="enemy-sub-stats">${statsText}</span>
            <span class="hp-text">HP ${enemy.hp}/${enemy.maxHp}</span>
          </div>
        </div>
      `;

      if (!isDefeated) {
        card.addEventListener("click", () => {
          if (state.isBusy) return;
          state.targetEnemyIndex = idx;
          renderBattleDialog();
          setLog(`【ターゲット変更】${enemy.name}（${attrInfo.label}属性）を狙います！`);
        });
      }

      dom.enemyList.appendChild(card);
    });
  }

  function renderManaPool() {
    dom.manaPoolBar.innerHTML = "";
    state.attrKeys.forEach((attr) => {
      const count = state.manaPool[attr] || 0;
      if (count > 0) {
        const chip = document.createElement("span");
        chip.className = `mana-chip bg-${attr}`;
        chip.textContent = `${state.config.attributes[attr].symbol}${count}`;
        dom.manaPoolBar.appendChild(chip);
      }
    });
  }

  function buildSlotElement(gem, idx, { status = "", isSelected = false, onClick = null } = {}) {
    const card = document.createElement("div");
    const isDragging = state.slotDraggingIndex === idx;

    if (!gem) {
      card.className = `spell-slot empty ${isSelected ? "selected-slot" : ""} ${isDragging ? "slot-dragging" : ""}`;
      card.innerHTML = `
        <span class="slot-order-badge">${idx + 1}</span>
        <span class="slot-icon">＋</span>
        <span class="slot-name">EMPTY</span>
      `;
      if (onClick) card.addEventListener("click", onClick);
      return card;
    }

    card.className = `spell-slot ${status} ${isSelected ? "selected-slot" : ""} ${isDragging ? "slot-dragging" : ""}`;

    if (gem.attributes.length === 1) {
      card.style.borderColor = `var(--${gem.attributes[0]})`;
    } else {
      const c1 = `var(--${gem.attributes[0]})`;
      const c2 = `var(--${gem.attributes[1]})`;
      card.style.borderImage = `linear-gradient(135deg, ${c1}, ${c2}) 1`;
    }

    const reqBadges = Object.entries(gem.requirements)
      .map(([attr, minCount]) => {
        // 属性は色で示し、文字は出さない（数字のみ）。3色魔石でも崩れないように
        return `<span class="req-pill bg-${attr}">${minCount}</span>`;
      })
      .join("");

    card.innerHTML = `
      <span class="slot-order-badge">${idx + 1}</span>
      <span class="slot-icon">${gem.icon}</span>
      <span class="slot-name">${gem.name}${getGemLevel(gem.id) > 1 ? ` Lv${getGemLevel(gem.id)}` : ""}</span>
      <div class="slot-reqs">${reqBadges}</div>
    `;

    if (onClick) card.addEventListener("click", onClick);
    return card;
  }

  function renderSpellSlots(slotStates = []) {
    dom.spellSlots.innerHTML = "";
    const sealedIdx = getSealedSlotIndex();
    state.slots.forEach((gem, idx) => {
      const card = buildSlotElement(gem, idx, {
        status: slotStates[idx] || (idx === sealedIdx ? "sealed" : "")
      });
      dom.spellSlots.appendChild(card);
    });
  }

  function bindBattleSlotDragEvents() {
    if (!dom.spellSlots) return;
    let moved = false;

    const getSlotIdxFromX = (clientX) => {
      const rect = dom.spellSlots.getBoundingClientRect();
      const slotW = rect.width / state.slots.length;
      const relX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
      return Math.floor(relX / slotW);
    };

    const finishSlotDrag = () => {
      if (state.slotDraggingIndex === null) return;
      const releasedIdx = state.slotDraggingIndex;
      state.slotDraggingIndex = null;
      renderSpellSlots();

      if (moved) {
        callbacks.onDeckSaved?.();
        setLog("護符の順番を変更しました！（5秒以内にパズルを揃えよう）");
      } else {
        const gem = state.slots[releasedIdx];
        if (gem) {
          setLog(`【スロット${releasedIdx + 1}: ${gem.name}】${gem.description}`);
        } else {
          setLog(`【スロット${releasedIdx + 1}: 空き枠】左右にスライドして魔石の順序を入替可能`);
        }
      }
    };

    dom.spellSlots.addEventListener("pointerdown", (e) => {
      if (state.isBusy) return;
      const idx = getSlotIdxFromX(e.clientX);
      state.slotDraggingIndex = idx;
      moved = false;
      dom.spellSlots.setPointerCapture(e.pointerId);
      renderSpellSlots();
    });

    dom.spellSlots.addEventListener("pointermove", (e) => {
      if (state.slotDraggingIndex === null || state.isBusy) return;
      const targetIdx = getSlotIdxFromX(e.clientX);
      if (targetIdx !== state.slotDraggingIndex) {
        const temp = state.slots[state.slotDraggingIndex];
        state.slots[state.slotDraggingIndex] = state.slots[targetIdx];
        state.slots[targetIdx] = temp;
        state.slotDraggingIndex = targetIdx;

        if (!moved) {
          moved = true;
          callbacks.onSlotDragStarted?.();
        }
        renderSpellSlots();
      }
    });

    dom.spellSlots.addEventListener("pointerup", finishSlotDrag);
    dom.spellSlots.addEventListener("pointercancel", finishSlotDrag);
  }

  function renderPlayerHp() {
    const pct = Math.max(0, (state.playerHp / state.playerMaxHp) * 100);
    dom.playerHpText.textContent = `Lv${getPlayerLevel()} ${state.playerHp} / ${state.playerMaxHp}`;
    dom.playerHpFill.style.width = `${pct}%`;
  }

  function gemTypeLabel(gem) {
    const label =
      gem.type === "heal"
        ? `回復 ${gem.basePower}`
        : gem.type === "shield"
          ? `被ダメ${Math.round((gem.reduction ?? 0.5) * 100)}%軽減`
          : gem.type === "aoe"
            ? `全体 ${gem.basePower}`
            : gem.type === "aoe_heal"
              ? `全体${gem.basePower}/癒${gem.healPower ?? 150}`
              : gem.type === "delay"
                ? `遅延 ${gem.delayTurns ?? 1}T`
                : gem.type === "weaken"
                  ? `弱体 ${Math.round((gem.weakenRate ?? 0.3) * 100)}%・${gem.duration ?? 3}T`
                  : gem.type === "convert"
                    ? `タイル変換`
                    : gem.type === "aquaclothing"
                      ? `ダメ吸収→回復`
                      : `威力 ${gem.basePower}` +
                        (gem.delayTurns ? `・遅延${gem.delayTurns}T` : "") +
                        (gem.healPower ? `/癒${gem.healPower}` : "");
    return gem.shape ? `形：${label}` : label;
  }

  function renderGemDetail() {
    if (!dom.deckGemDetail) return;
    const gem = selectedGemId ? state.gemMap.get(selectedGemId) : null;
    if (!gem) {
      dom.deckGemDetail.innerHTML = `<div class="deck-detail-empty">下の魔石をタップすると詳細が表示されます</div>`;
      return;
    }

    const level = getGemLevel(gem.id);
    const exp = getGemExp(gem.id);
    const thresholds = getGemLevelThresholds();
    const nextThreshold = thresholds[level - 1];
    const expText =
      nextThreshold == null
        ? `EXP ${exp}（最大レベル）`
        : `EXP ${exp} / 次のLvまで あと${nextThreshold - exp}`;
    const reqText = Object.entries(gem.requirements)
      .map(([attr, cnt]) => `${cnt}`)
      .join("＋");
    const equippedSlotIndex = state.slots.findIndex((s) => s && s.id === gem.id);

    let actionHtml;
    if (equippedSlotIndex === selectedSlotIdx) {
      actionHtml = `<button type="button" class="unequip-btn" data-detail-action="unequip">この枠から外す</button>`;
    } else if (equippedSlotIndex !== -1) {
      actionHtml = `<button type="button" class="unequip-btn" disabled>装備中（枠${equippedSlotIndex + 1}）</button>`;
    } else {
      actionHtml = `<button type="button" class="equip-btn" data-detail-action="equip">スロット${selectedSlotIdx + 1}に装備</button>`;
    }

    dom.deckGemDetail.innerHTML = `
      <div class="deck-detail-head">
        <span class="gem-item-icon">${gem.icon}</span>
        <div class="deck-detail-title">
          <span class="gem-item-name">${gem.name} Lv${level}</span>
          <span class="gem-item-power">${gemTypeLabel(gem)}（${reqText}）</span>
        </div>
      </div>
      <div class="gem-item-desc">${gem.description}</div>
      <div class="deck-detail-exp">${expText}</div>
      <div class="deck-detail-actions">${actionHtml}</div>
    `;

    const actionBtn = dom.deckGemDetail.querySelector("[data-detail-action]");
    actionBtn?.addEventListener("click", () => {
      if (actionBtn.dataset.detailAction === "equip") {
        callbacks.onEquipGem(selectedSlotIdx, gem.id);
        selectedSlotIdx = findNextEmptySlot(selectedSlotIdx + 1);
      } else {
        callbacks.onUnequipSlot(selectedSlotIdx);
      }
      renderDeckScreen();
    });
  }

  function renderDeckScreen() {
    dom.deckSlotsGrid.innerHTML = "";
    state.slots.forEach((gem, idx) => {
      const card = buildSlotElement(gem, idx, {
        isSelected: idx === selectedSlotIdx,
        onClick: () => {
          if (gem) {
            callbacks.onUnequipSlot(idx);
            selectedSlotIdx = idx;
          } else {
            selectedSlotIdx = idx;
          }
          renderDeckScreen();
        }
      });
      dom.deckSlotsGrid.appendChild(card);
    });

    const currentGem = state.slots[selectedSlotIdx];
    dom.deckSelectedSlotInfo.textContent = currentGem
      ? `スロット ${selectedSlotIdx + 1}（${currentGem.name}）を選択中`
      : `スロット ${selectedSlotIdx + 1}（空き枠）を選択中`;

    dom.deckGemGrid.innerHTML = "";
    state.ownedGemIds.forEach((gemId) => {
      const gem = state.gemMap.get(gemId);
      if (!gem) return;

      const equippedSlotIndex = state.slots.findIndex((s) => s && s.id === gem.id);
      const isEquipped = equippedSlotIndex !== -1;
      const level = getGemLevel(gem.id);

      const card = document.createElement("button");
      card.type = "button";
      // attr-* クラスは付けない（タイル用のベタ塗り背景が付き、文字が読めなくなるため）。
      // 属性色はボーダーで表す（単色=単色ボーダー、複合=グラデーションボーダー）
      card.className =
        `gem-grid-card` +
        (isEquipped ? " is-equipped" : "") +
        (gem.id === selectedGemId ? " is-selected" : "");
      if (gem.attributes.length >= 2) {
        const stops = gem.attributes.map((a) => `var(--${a})`).join(", ");
        card.style.borderImage = `linear-gradient(135deg, ${stops}) 1`;
      } else if (gem.attributes.length === 1) {
        card.style.borderColor = `var(--${gem.attributes[0]})`;
      }

      const reqPills = Object.entries(gem.requirements)
        .map(
          ([attr, cnt]) =>
            `<span class="slot-req-pill" style="color: var(--${attr}); border-color: var(--${attr});">${cnt}</span>`
        )
        .join("");
      const equippedTag = isEquipped
        ? `<span class="gem-grid-equipped">枠${equippedSlotIndex + 1}</span>`
        : "";

      card.innerHTML = `
        <span class="gem-grid-icon">${gem.icon}</span>
        <span class="gem-grid-name">${gem.name}${level > 1 ? ` <span class="gem-level-badge">Lv${level}</span>` : ""}</span>
        <span class="slot-req-container">${reqPills}</span>
        ${equippedTag}
      `;

      card.addEventListener("click", () => {
        selectedGemId = gem.id;
        renderDeckScreen();
      });

      dom.deckGemGrid.appendChild(card);
    });

    renderGemDetail();
  }

  function openDeckModal(initialSlot = 0) {
    if (!dom.deckScreen) return;
    selectedSlotIdx = initialSlot;
    selectedGemId = state.slots[initialSlot]?.id ?? null;
    renderDeckScreen();
    dom.deckScreen.classList.remove("hidden");
  }

  // ---- 魔石図鑑 ----
  let selectedZukanGemId = null;

  function zukanDropHint(gem) {
    if (state.singleColorGemIds.includes(gem.id)) return "最初から所持している";
    if (state.rareGemIds.includes(gem.id))
      return "ダンジョン3以降・無限回廊のチェックポイントでドロップ";
    return "ダンジョン2以降・無限回廊のチェックポイントでドロップ";
  }

  function renderZukanDetail() {
    if (!dom.zukanGemDetail) return;
    const gem = selectedZukanGemId ? state.gemMap.get(selectedZukanGemId) : null;
    if (!gem) {
      dom.zukanGemDetail.innerHTML = `<p class="deck-detail-empty">魔石をタップすると詳細が表示されます</p>`;
      return;
    }
    const owned = state.ownedGemIds.includes(gem.id);
    if (!owned) {
      dom.zukanGemDetail.innerHTML = `
        <div class="deck-detail-head">
          <span class="deck-detail-icon zukan-silhouette">${gem.icon}</span>
          <div class="deck-detail-titles">
            <span class="deck-detail-name">？？？</span>
            <span class="deck-detail-type">未入手の魔石</span>
          </div>
        </div>
        <p class="deck-detail-desc">入手方法：${zukanDropHint(gem)}</p>
      `;
      return;
    }
    const level = getGemLevel(gem.id);
    const exp = getGemExp(gem.id);
    const thresholds = getGemLevelThresholds();
    const nextThreshold = thresholds[level - 1];
    const expText =
      nextThreshold != null
        ? `EXP ${exp} / ${nextThreshold}`
        : `EXP ${exp}（MAX）`;
    const equipBonusPct = Math.round((getEnhanceMultiplier(gem) - 1) * 100);
    const enhanceText =
      equipBonusPct !== 0
        ? `装備ボーナス ${equipBonusPct > 0 ? "+" : ""}${equipBonusPct}%`
        : "";
    const reqText = Object.entries(gem.requirements)
      .map(([attr, cnt]) => `${state.config.attributes[attr].label}×${cnt}`)
      .join(" ");
    dom.zukanGemDetail.innerHTML = `
      <div class="deck-detail-head">
        <span class="deck-detail-icon">${gem.icon}</span>
        <div class="deck-detail-titles">
          <span class="deck-detail-name">${gem.name}${level > 1 ? ` <span class="gem-level-badge">Lv${level}</span>` : ""}</span>
          <span class="deck-detail-type">${gemTypeLabel(gem)} ／ 必要：${reqText}</span>
        </div>
      </div>
      <p class="deck-detail-desc">${gem.description || ""}</p>
      <p class="deck-detail-exp">${expText}${enhanceText ? ` ／ ${enhanceText}` : ""}</p>
    `;
  }

  function renderZukan() {
    if (!dom.zukanGemGrid) return;
    dom.zukanGemGrid.innerHTML = "";
    state.gemMap.forEach((gem) => {
      const owned = state.ownedGemIds.includes(gem.id);
      const level = getGemLevel(gem.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className =
        `gem-grid-card` +
        (owned ? "" : " zukan-unowned") +
        (gem.id === selectedZukanGemId ? " is-selected" : "");
      if (owned) {
        if (gem.attributes.length >= 2) {
          const stops = gem.attributes.map((a) => `var(--${a})`).join(", ");
          card.style.borderImage = `linear-gradient(135deg, ${stops}) 1`;
        } else if (gem.attributes.length === 1) {
          card.style.borderColor = `var(--${gem.attributes[0]})`;
        }
        const reqPills = Object.entries(gem.requirements)
          .map(
            ([attr, cnt]) =>
              `<span class="slot-req-pill" style="color: var(--${attr}); border-color: var(--${attr});">${cnt}</span>`
          )
          .join("");
        card.innerHTML = `
          <span class="gem-grid-icon">${gem.icon}</span>
          <span class="gem-grid-name">${gem.name}${level > 1 ? ` <span class="gem-level-badge">Lv${level}</span>` : ""}</span>
          <span class="slot-req-container">${reqPills}</span>
        `;
      } else {
        card.innerHTML = `
          <span class="gem-grid-icon zukan-silhouette">${gem.icon}</span>
          <span class="gem-grid-name">？？？</span>
        `;
      }
      card.addEventListener("click", () => {
        selectedZukanGemId = gem.id;
        renderZukan();
      });
      dom.zukanGemGrid.appendChild(card);
    });
    renderZukanDetail();
  }

  function closeDeckModal() {
    if (!dom.deckScreen) return;
    dom.deckScreen.classList.add("hidden");
    renderSpellSlots();
    callbacks.onDeckSaved?.();
    updateStartProgress();
    setLog("護符の編成を更新し、セーブしました！");
  }

  function showStageClearModal({
    dungeonName,
    stage,
    expGained,
    goldGained,
    droppedGem,
    isNewGem,
    dropLevel = 0,
    dropExpGained = 0,
    droppedItem = null,
    playerLevelUp = 0,
    isFinalStage,
    // 無限回廊用：文言を直接指定する
    bannerText = null,
    titleText = null,
    summaryText = null,
    nextBtnText = null,
    showRetreat = false,
    summaryNote = null
  }) {
    if (!dom.clearModal) {
      return false;
    }

    const currentDungeon = state.dungeons?.[state.dungeonIndex];
    const resolvedDungeonName = dungeonName || currentDungeon?.name || "ダンジョン";

    if (dom.clearBanner) {
      dom.clearBanner.textContent =
        bannerText ?? (isFinalStage ? "DUNGEON CLEAR!" : "STAGE CLEAR!");
    }
    if (dom.clearStageName) {
      dom.clearStageName.textContent =
        titleText ??
        (isFinalStage ? `${resolvedDungeonName} 踏破！` : stage.name);
    }
    if (dom.clearSummaryText) {
      if (summaryText != null) {
        dom.clearSummaryText.textContent = summaryText;
      } else {
        const baseText = isFinalStage
          ? `獲得 EXP +${expGained} / GOLD +${goldGained} — 全5ステージ制覇！`
          : `獲得 EXP +${expGained} / GOLD +${goldGained}`;
        dom.clearSummaryText.textContent =
          baseText +
          (playerLevelUp > 0 ? ` レベルアップ！ Lv${playerLevelUp}になった！` : "") +
          (summaryNote ? ` ${summaryNote}` : "");
      }
    }

    if (droppedItem && dom.rewardGemBox) {
      const def = getEquipItemDef(droppedItem.itemId);
      dom.rewardGemBox.classList.remove("hidden");
      if (dom.rewardLabel) dom.rewardLabel.textContent = "✨ 装備を入手！";
      if (dom.rewardGemIcon) dom.rewardGemIcon.textContent = def?.type.icon ?? "✨";
      if (dom.rewardGemName) {
        dom.rewardGemName.textContent = `${def?.name ?? "装備"}（未装備 ${droppedItem.count}個）`;
      }
      if (dom.rewardGemDesc) {
        dom.rewardGemDesc.textContent = def?.description ?? "";
      }
    } else if (droppedGem && dom.rewardGemBox) {
      dom.rewardGemBox.classList.remove("hidden");
      if (dom.rewardLabel) dom.rewardLabel.textContent = "✨ 新しい魔石を入手！";
      if (dom.rewardGemIcon) dom.rewardGemIcon.textContent = droppedGem.icon;
      if (dom.rewardGemName) {
        const rewardSuffix = isNewGem
          ? "（NEW!）"
          : dropLevel > 0
            ? `（Lv${dropLevel}にアップ！）`
            : dropExpGained > 0
              ? `（経験値+${dropExpGained}）`
              : "";
        dom.rewardGemName.textContent = `${droppedGem.name}${rewardSuffix}`;
      }
      if (dom.rewardGemDesc) dom.rewardGemDesc.textContent = droppedGem.description;
    } else if (dom.rewardGemBox) {
      dom.rewardGemBox.classList.add("hidden");
    }

    if (dom.nextStageBtn) {
      dom.nextStageBtn.textContent =
        nextBtnText ?? (isFinalStage ? "ダンジョン選択へ 🗺️" : "次のステージへ ▶");
    }
    if (dom.retreatBtn) {
      dom.retreatBtn.classList.toggle("hidden", !showRetreat);
    }

    dom.clearModal.style.zIndex = "100";
    dom.clearModal.classList.remove("hidden");
    return true;
  }

  function hideStageClearModal() {
    if (dom.clearModal) dom.clearModal.classList.add("hidden");
  }

  dom.navDungeonBtn?.addEventListener("click", () => {
    openDungeonModal();
  });

  dom.navZukanBtn?.addEventListener("click", () => {
    showZukanScreen();
  });

  dom.navEquipBtn?.addEventListener("click", () => {
    showEquipScreen();
  });

  dom.equipBackBtn?.addEventListener("click", () => {
    showStartScreen();
  });

  dom.equipList?.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-action]");
    if (!btn || btn.disabled) return;
    const { action, attr } = btn.dataset;
    if (action === "equip") callbacks.onEquipItem?.(attr);
    else if (action === "unequip") callbacks.onUnequipItem?.(attr);
    else if (action === "sell") callbacks.onSellItem?.(attr);
    renderEquipScreen();
    updateStartProgress();
  });

  dom.navSettingsBtn?.addEventListener("click", () => {
    showSettingsScreen();
  });

  dom.zukanBackBtn?.addEventListener("click", () => {
    showStartScreen();
  });

  dom.settingsBackBtn?.addEventListener("click", () => {
    showStartScreen();
  });

  dom.startPuzzleBtn?.addEventListener("click", () => {
    openDungeonModal();
  });

  dom.closeDungeonBtn?.addEventListener("click", closeDungeonModal);

  dom.startEditBtn?.addEventListener("click", () => {
    openDeckModal(findNextEmptySlot(0));
  });

  dom.startResetBtn?.addEventListener("click", () => {
    callbacks.onResetSave?.();
    updateStartProgress();
  });

  dom.backToStartBtn?.addEventListener("click", () => {
    if (state.isBusy) return;
    callbacks.onReturnTitle?.();
    showStartScreen();
  });

  dom.closeDeckBtn?.addEventListener("click", closeDeckModal);

  dom.clearAllSlotsBtn?.addEventListener("click", () => {
    callbacks.onClearAllSlots?.();
    selectedSlotIdx = 0;
    renderDeckScreen();
  });

  dom.clearOpenDeckBtn?.addEventListener("click", () => {
    openDeckModal(findNextEmptySlot(0));
  });

  dom.nextStageBtn?.addEventListener("click", () => {
    hideStageClearModal();
    callbacks.onNextStage?.();
  });

  dom.retreatBtn?.addEventListener("click", () => {
    hideStageClearModal();
    callbacks.onRetreat?.();
  });

  bindBattleSlotDragEvents();

  return {
    showStartScreen,
    showGameScreen,
    showZukanScreen,
    showSettingsScreen,
    openDungeonModal,
    notifyDungeonHint,
    updateStartProgress,
    setLog,
    showCombo,
    hideCombo,
    flashEnemyHit,
    updateMoveTimer,
    renderBattleDialog,
    renderManaPool,
    renderSpellSlots,
    renderPlayerHp,
    showStageClearModal
  };
}
