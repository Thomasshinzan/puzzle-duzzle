import {
  getDungeonProgress,
  getEffectiveEnemyAttack,
  getPlayerLevel,
  getGemLevel
} from "./state.js?v=14";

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
    deckModal: document.getElementById("deck-modal"),
    closeDeckBtn: document.getElementById("close-deck-btn"),
    modalSlotsGrid: document.getElementById("modal-slots-grid"),
    selectedSlotInfo: document.getElementById("selected-slot-info"),
    clearAllSlotsBtn: document.getElementById("clear-all-slots-btn"),
    gemInventoryList: document.getElementById("gem-inventory-list"),
    clearModal: document.getElementById("clear-modal"),
    clearBanner: document.getElementById("clear-banner"),
    clearStageName: document.getElementById("clear-modal-title"),
    clearSummaryText: document.getElementById("clear-summary-text"),
    rewardGemBox: document.getElementById("reward-gem-box"),
    rewardGemIcon: document.getElementById("reward-gem-icon"),
    rewardGemName: document.getElementById("reward-gem-name"),
    rewardGemDesc: document.getElementById("reward-gem-desc"),
    clearOpenDeckBtn: document.getElementById("clear-open-deck-btn"),
    nextStageBtn: document.getElementById("next-stage-btn")
  };

  let selectedSlotIdx = 0;

  function findNextEmptySlot(startIdx = 0) {
    const len = state.slots.length;
    for (let offset = 0; offset < len; offset++) {
      const idx = (startIdx + offset) % len;
      if (state.slots[idx] === null) return idx;
    }
    return startIdx % len;
  }

  function showStartScreen() {
    if (dom.appContainer) dom.appContainer.classList.add("hidden");
    if (dom.startScreen) dom.startScreen.classList.remove("hidden");
    updateStartProgress();
  }

  function showGameScreen() {
    if (dom.startScreen) dom.startScreen.classList.add("hidden");
    if (dom.dungeonModal) dom.dungeonModal.classList.add("hidden");
    if (dom.appContainer) dom.appContainer.classList.remove("hidden");
  }

  function updateStartProgress() {
    if (!dom.startProgressBadge) return;
    const totalDungeons = state.dungeons?.length || 0;
    const clearedCount = (state.dungeons || []).filter(
      (d) => getDungeonProgress(d.id).cleared
    ).length;
    const gemCount = state.ownedGemIds?.length || 0;
    dom.startProgressBadge.textContent = `Lv${getPlayerLevel()} ・ 所持魔石 ${gemCount}個 ・ クリア済ダンジョン ${clearedCount}/${totalDungeons}`;
  }

  function openDungeonModal() {
    if (!dom.dungeonModal || !dom.dungeonList) return;
    dom.dungeonList.innerHTML = "";

    state.dungeons.forEach((dungeon, idx) => {
      const prog = getDungeonProgress(dungeon.id);
      const totalStages = dungeon.stages.length;
      const stageNum = Math.min(totalStages, (prog.stageIndex ?? 0) + 1);
      const statusText = prog.cleared ? "★ CLEARED" : `STAGE ${stageNum}/${totalStages}`;
      const isAdv = dungeon.badge === "ADVANCED";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dungeon-card-btn";
      btn.innerHTML = `
        <div class="dungeon-card-top">
          <div class="dungeon-card-title-group">
            <span class="dungeon-type-badge ${isAdv ? "advanced" : ""}">${dungeon.badge || "DUNGEON"}</span>
            <span class="dungeon-card-name">${dungeon.name}</span>
          </div>
          <span class="dungeon-status-pill ${prog.cleared ? "cleared" : ""}">${statusText}</span>
        </div>
        <p class="dungeon-card-desc">${dungeon.description || ""}</p>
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
    const stage = state.stages[state.stageIndex];
    if (!stage || !dom.enemyList) return;

    const waveText = `${stage.name} (${state.encounterIndex + 1}/${stage.encounters.length})`;
    dom.stageLabel.textContent = waveText;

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
      const nullifyText = enemy.nullifyBuff
        ? ` / ${state.config.attributes[enemy.nullifyBuff.attr]?.label ?? enemy.nullifyBuff.attr}無効あと${enemy.nullifyBuff.turnsLeft}T`
        : "";
      const statsText =
        (isMulti
          ? `攻${getEffectiveEnemyAttack(enemy)} 防${enemy.defense}`
          : `攻撃 ${getEffectiveEnemyAttack(enemy)} / 防御 ${enemy.defense} / ${enemy.turnInterval}T毎`) +
        nullifyText;

      card.innerHTML = `
        ${targetBadgeHtml}
        <div class="enemy-sprite" aria-hidden="true">${enemy.sprite}</div>
        <div class="enemy-info">
          <div class="enemy-header-row">
            <div class="enemy-name-group">
              <span class="attr-dot attr-${enemy.attribute}">${attrInfo.label}</span>
              ${bossTagHtml}
              <h2 class="enemy-name">${enemy.name}</h2>
            </div>
            <span class="turn-badge ${enemy.currentTurn === 1 ? "urgent" : ""}">${turnText}</span>
          </div>
          <div class="hp-bar-track enemy-hp-track">
            <div class="hp-bar-fill enemy-hp-fill" style="width: ${pct}%"></div>
          </div>
          <div class="enemy-stats-row">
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
        const label = state.config.attributes[attr].label;
        return `<span class="req-pill bg-${attr}">${label}${minCount}</span>`;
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
    state.slots.forEach((gem, idx) => {
      const card = buildSlotElement(gem, idx, {
        status: slotStates[idx] || ""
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

  function renderDeckModal() {
    dom.modalSlotsGrid.innerHTML = "";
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
          renderDeckModal();
        }
      });
      dom.modalSlotsGrid.appendChild(card);
    });

    const currentGem = state.slots[selectedSlotIdx];
    dom.selectedSlotInfo.textContent = currentGem
      ? `スロット ${selectedSlotIdx + 1}（${currentGem.name}）を選択中`
      : `スロット ${selectedSlotIdx + 1}（空き枠）を選択中`;

    dom.gemInventoryList.innerHTML = "";
    state.ownedGemIds.forEach((gemId) => {
      const gem = state.gemMap.get(gemId);
      if (!gem) return;

      const equippedSlotIndex = state.slots.findIndex((s) => s && s.id === gem.id);
      const isAlreadyEquipped = equippedSlotIndex !== -1;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `gem-item-btn ${isAlreadyEquipped ? "equipped-disabled" : ""}`;
      btn.disabled = isAlreadyEquipped;

      const reqText = Object.entries(gem.requirements)
        .map(([attr, cnt]) => `${state.config.attributes[attr].label}${cnt}`)
        .join("＋");

      const typeLabel =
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
          : `威力 ${gem.basePower}`;

      const equippedBadge = isAlreadyEquipped
        ? `<span class="gem-equipped-tag">装備中 (枠${equippedSlotIndex + 1})</span>`
        : "";

      btn.innerHTML = `
        <span class="gem-item-icon">${gem.icon}</span>
        <div class="gem-item-body">
          <div class="gem-item-top">
            <span class="gem-item-name">${gem.name}${getGemLevel(gem.id) > 1 ? ` Lv${getGemLevel(gem.id)}` : ""}（${reqText}）${equippedBadge}</span>
            <span class="gem-item-power">${typeLabel}</span>
          </div>
          <div class="gem-item-desc">${gem.description}</div>
        </div>
      `;

      if (!isAlreadyEquipped) {
        btn.addEventListener("click", () => {
          callbacks.onEquipGem(selectedSlotIdx, gem.id);
          selectedSlotIdx = findNextEmptySlot(selectedSlotIdx + 1);
          renderDeckModal();
        });
      }

      dom.gemInventoryList.appendChild(btn);
    });
  }

  function openDeckModal(initialSlot = 0) {
    if (!dom.deckModal) return;
    selectedSlotIdx = initialSlot;
    renderDeckModal();
    dom.deckModal.style.zIndex = "120";
    dom.deckModal.classList.remove("hidden");
  }

  function closeDeckModal() {
    if (!dom.deckModal) return;
    dom.deckModal.classList.add("hidden");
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
    playerLevelUp = 0,
    isFinalStage
  }) {
    if (!dom.clearModal) {
      return false;
    }

    const currentDungeon = state.dungeons?.[state.dungeonIndex];
    const resolvedDungeonName = dungeonName || currentDungeon?.name || "ダンジョン";

    if (dom.clearBanner) {
      dom.clearBanner.textContent = isFinalStage ? "DUNGEON CLEAR!" : "STAGE CLEAR!";
    }
    if (dom.clearStageName) {
      dom.clearStageName.textContent = isFinalStage
        ? `${resolvedDungeonName} 踏破！`
        : stage.name;
    }
    if (dom.clearSummaryText) {
      const baseText = isFinalStage
        ? `獲得 EXP +${expGained} / GOLD +${goldGained} — 全5ステージ制覇！`
        : `獲得 EXP +${expGained} / GOLD +${goldGained}`;
      dom.clearSummaryText.textContent =
        playerLevelUp > 0
          ? `${baseText} レベルアップ！ Lv${playerLevelUp}になった！`
          : baseText;
    }

    if (droppedGem && dom.rewardGemBox) {
      dom.rewardGemBox.classList.remove("hidden");
      if (dom.rewardGemIcon) dom.rewardGemIcon.textContent = droppedGem.icon;
      if (dom.rewardGemName) {
        const rewardSuffix = isNewGem
          ? "（NEW!）"
          : dropLevel > 0
            ? `（Lv${dropLevel}にアップ！）`
            : "";
        dom.rewardGemName.textContent = `${droppedGem.name}${rewardSuffix}`;
      }
      if (dom.rewardGemDesc) dom.rewardGemDesc.textContent = droppedGem.description;
    } else if (dom.rewardGemBox) {
      dom.rewardGemBox.classList.add("hidden");
    }

    if (dom.nextStageBtn) {
      dom.nextStageBtn.textContent = isFinalStage ? "ダンジョン選択へ 🗺️" : "次のステージへ ▶";
    }

    dom.clearModal.style.zIndex = "100";
    dom.clearModal.classList.remove("hidden");
    return true;
  }

  function hideStageClearModal() {
    if (dom.clearModal) dom.clearModal.classList.add("hidden");
  }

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
    renderDeckModal();
  });

  dom.clearOpenDeckBtn?.addEventListener("click", () => {
    openDeckModal(findNextEmptySlot(0));
  });

  dom.nextStageBtn?.addEventListener("click", () => {
    hideStageClearModal();
    callbacks.onNextStage?.();
  });

  bindBattleSlotDragEvents();

  return {
    showStartScreen,
    showGameScreen,
    openDungeonModal,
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
