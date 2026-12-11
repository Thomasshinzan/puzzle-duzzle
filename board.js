import { state, wait, getMoveTimeSec } from "./state.js?v=36";

export function createBoardController(puzzleBoardEl, ui, onTurnEnd) {
  function randomAttr() {
    return state.attrKeys[Math.floor(Math.random() * state.attrKeys.length)];
  }

  function makeTileObj(attr) {
    return { uid: state.nextUid++, attr };
  }

  function createInitialBoard() {
    const total = state.cols * state.rows;
    state.board = new Array(total).fill(null);
    state.tileEls.clear();
    puzzleBoardEl.innerHTML = "";

    for (let i = 0; i < total; i++) {
      const r = Math.floor(i / state.cols);
      const c = i % state.cols;
      let attr;
      do {
        attr = randomAttr();
      } while (
        (c >= 2 &&
          state.board[i - 1].attr === attr &&
          state.board[i - 2].attr === attr) ||
        (r >= 2 &&
          state.board[i - state.cols].attr === attr &&
          state.board[i - state.cols * 2].attr === attr)
      );
      state.board[i] = makeTileObj(attr);
    }
  }

  function getOrCreateTileEl(tileObj) {
    let el = state.tileEls.get(tileObj.uid);
    if (!el) {
      const isJunk = tileObj.attr === "junk";
      const isPoison = tileObj.attr === "poison";
      const attrInfo = state.config.attributes[tileObj.attr];
      el = document.createElement("div");
      el.className = "tile";
      el.dataset.uid = tileObj.uid;

      const inner = document.createElement("div");
      inner.className = `tile-inner attr-${tileObj.attr}`;
      inner.textContent = isJunk ? "✖" : isPoison ? "☠" : attrInfo.symbol;
      el.appendChild(inner);

      puzzleBoardEl.appendChild(el);
      state.tileEls.set(tileObj.uid, el);
    }
    return el;
  }

  function renderBoard({ falling = false } = {}) {
    const activeUids = new Set();
    // 属性無効がかかっている属性のタイルはグレーアウトする
    const nullifiedAttrs = new Set(
      state.enemies
        .filter((e) => e.hp > 0 && e.nullifyBuff)
        .map((e) => e.nullifyBuff.attr)
    );

    state.board.forEach((tileObj, idx) => {
      if (!tileObj) return;
      activeUids.add(tileObj.uid);

      const el = getOrCreateTileEl(tileObj);
      const r = Math.floor(idx / state.cols);
      const c = idx % state.cols;

      el.classList.toggle("falling", falling);
      el.classList.toggle("dragging", state.draggingIndex === idx);
      el.classList.toggle("nullified", nullifiedAttrs.has(tileObj.attr));

      if (state.draggingIndex === idx) {
        el.style.transform = `translate3d(${state.dragOffset.x}px, ${state.dragOffset.y}px, 0)`;
      } else {
        el.style.transform = `translate3d(${c * 100}%, ${r * 100}%, 0)`;
      }
    });

    for (const [uid, el] of state.tileEls.entries()) {
      if (!activeUids.has(uid)) {
        el.remove();
        state.tileEls.delete(uid);
      }
    }
  }

  function stopMoveTimer() {
    if (state.timerRafId !== null) {
      cancelAnimationFrame(state.timerRafId);
      state.timerRafId = null;
    }
  }

  function startMoveTimer(onTimeout) {
    stopMoveTimer();
    if (!state.turnTimerActive) {
      state.moveStartTime = performance.now();
      state.turnTimerActive = true;
    }

    const tick = (now) => {
      if (!state.turnTimerActive || state.isBusy) return;
      const elapsedSec = (now - state.moveStartTime) / 1000;
      const remainingSec = getMoveTimeSec() - elapsedSec;

      ui.updateMoveTimer(remainingSec, getMoveTimeSec());

      if (remainingSec <= 0) {
        state.timerRafId = null;
        onTimeout();
        return;
      }
      state.timerRafId = requestAnimationFrame(tick);
    };

    state.timerRafId = requestAnimationFrame(tick);
  }

  async function commitTurnAction() {
    stopMoveTimer();
    state.draggingIndex = null;
    state.slotDraggingIndex = null;
    state.turnTimerActive = false;
    renderBoard();
    ui.renderSpellSlots();

    await wait(120);
    await onTurnEnd();
    ui.updateMoveTimer(getMoveTimeSec(), getMoveTimeSec());
  }

  function bindBoardEvents() {
    let moved = false;

    const finishDrag = async () => {
      if (state.draggingIndex === null) return;
      stopMoveTimer();
      state.draggingIndex = null;
      renderBoard();

      if (moved) {
        state.turnTimerActive = false;
        await wait(120);
        await onTurnEnd();
        ui.updateMoveTimer(getMoveTimeSec(), getMoveTimeSec());
      }
    };

    const updatePointerPos = (clientX, clientY) => {
      const rect = puzzleBoardEl.getBoundingClientRect();
      const cellW = rect.width / state.cols;
      const cellH = rect.height / state.rows;

      const relX = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const relY = Math.max(0, Math.min(rect.height, clientY - rect.top));

      state.dragOffset.x = relX - cellW / 2;
      state.dragOffset.y = relY - cellH / 2;

      const targetC = Math.max(0, Math.min(state.cols - 1, Math.floor(relX / cellW)));
      const targetR = Math.max(0, Math.min(state.rows - 1, Math.floor(relY / cellH)));
      const targetIdx = targetR * state.cols + targetC;

      if (targetIdx !== state.draggingIndex) {
        const temp = state.board[state.draggingIndex];
        state.board[state.draggingIndex] = state.board[targetIdx];
        state.board[targetIdx] = temp;
        state.draggingIndex = targetIdx;

        if (!moved) {
          moved = true;
          startMoveTimer(commitTurnAction);
        }
      }

      renderBoard();
    };

    puzzleBoardEl.addEventListener("pointerdown", (e) => {
      if (state.isBusy) return;
      const rect = puzzleBoardEl.getBoundingClientRect();
      const cellW = rect.width / state.cols;
      const cellH = rect.height / state.rows;

      const c = Math.floor((e.clientX - rect.left) / cellW);
      const r = Math.floor((e.clientY - rect.top) / cellH);
      if (c < 0 || c >= state.cols || r < 0 || r >= state.rows) return;

      state.draggingIndex = r * state.cols + c;
      moved = false;
      if (state.turnTimerActive) {
        moved = true;
        startMoveTimer(commitTurnAction);
      }
      puzzleBoardEl.setPointerCapture(e.pointerId);
      updatePointerPos(e.clientX, e.clientY);
    });

    puzzleBoardEl.addEventListener("pointermove", (e) => {
      if (state.draggingIndex === null || state.isBusy) return;
      updatePointerPos(e.clientX, e.clientY);
    });

    puzzleBoardEl.addEventListener("pointerup", finishDrag);
    puzzleBoardEl.addEventListener("pointercancel", finishDrag);
  }

  function findMatches() {
    const matched = new Set();

    for (let r = 0; r < state.rows; r++) {
      for (let c = 0; c <= state.cols - 3; c++) {
        const i = r * state.cols + c;
        const a = state.board[i]?.attr;
        if (a && a !== "junk" && a === state.board[i + 1]?.attr && a === state.board[i + 2]?.attr) {
          matched.add(i);
          matched.add(i + 1);
          matched.add(i + 2);
        }
      }
    }

    for (let c = 0; c < state.cols; c++) {
      for (let r = 0; r <= state.rows - 3; r++) {
        const i = r * state.cols + c;
        const a = state.board[i]?.attr;
        if (
          a &&
          a !== "junk" &&
          a === state.board[i + state.cols]?.attr &&
          a === state.board[i + state.cols * 2]?.attr
        ) {
          matched.add(i);
          matched.add(i + state.cols);
          matched.add(i + state.cols * 2);
        }
      }
    }

    return matched;
  }

  async function resolveMatchesAndCascade() {
    let totalCombo = 0;
    state.manaPool = { fire: 0, water: 0, nature: 0, light: 0, dark: 0 };
    state.shapeFlags = {};
    ui.renderManaPool();

    while (true) {
      const matched = findMatches();

      // 形判定（形魔石）：装備中の形魔石に対応する形がそろったら、そのタイルは
      // マナにならず形の発動に使われる（1ターンに1回まで）
      const shapeConsumed = new Set();
      const rowGem = state.slots.find((g) => g && g.shape === "row");
      if (rowGem && !state.shapeFlags[rowGem.id]) {
        for (let r = 0; r < state.rows; r++) {
          const rowIdx = [];
          for (let c = 0; c < state.cols; c++) rowIdx.push(r * state.cols + c);
          if (
            rowIdx.every(
              (idx) => matched.has(idx) && state.board[idx]?.attr === "fire"
            )
          ) {
            state.shapeFlags[rowGem.id] = true;
            rowIdx.forEach((idx) => shapeConsumed.add(idx));
            break;
          }
        }
      }
      const squareGem = state.slots.find((g) => g && g.shape === "square");
      if (squareGem && !state.shapeFlags[squareGem.id]) {
        // 2×2は単独では3個マッチにならないので、マッチ集合ではなく盤面から直接探す
        let found = false;
        for (let r = 0; r < state.rows - 1 && !found; r++) {
          for (let c = 0; c < state.cols - 1 && !found; c++) {
            const sq = [
              r * state.cols + c,
              r * state.cols + c + 1,
              (r + 1) * state.cols + c,
              (r + 1) * state.cols + c + 1
            ];
            if (sq.every((idx) => state.board[idx]?.attr === "water")) {
              state.shapeFlags[squareGem.id] = true;
              sq.forEach((idx) => shapeConsumed.add(idx));
              found = true;
            }
          }
        }
      }

      const blockGem = state.slots.find((g) => g && g.shape === "block");
      if (blockGem && !state.shapeFlags[blockGem.id]) {
        // 3×3ブロック（炎球）も盤面から直接探す
        let found = false;
        for (let r = 0; r < state.rows - 2 && !found; r++) {
          for (let c = 0; c < state.cols - 2 && !found; c++) {
            const block = [];
            for (let dr = 0; dr < 3; dr++) {
              for (let dc = 0; dc < 3; dc++) {
                block.push((r + dr) * state.cols + (c + dc));
              }
            }
            if (block.every((idx) => state.board[idx]?.attr === "fire")) {
              state.shapeFlags[blockGem.id] = true;
              block.forEach((idx) => shapeConsumed.add(idx));
              found = true;
            }
          }
        }
      }

      if (matched.size === 0 && shapeConsumed.size === 0) break;

      totalCombo++;
      ui.showCombo(totalCombo);

      matched.forEach((idx) => {
        const tileObj = state.board[idx];
        // 毒タイルはマナにならない（お邪魔タイルはそもそもマッチしない）
        // 形判定に使われたタイルもマナにならない
        if (!shapeConsumed.has(idx) && tileObj.attr in state.manaPool) {
          state.manaPool[tileObj.attr]++;
        }
        const el = state.tileEls.get(tileObj.uid);
        if (el) el.classList.add("matched");
      });
      // 形判定で消えるタイル（マッチに含まれない分）にも消去表示を付ける
      shapeConsumed.forEach((idx) => {
        if (matched.has(idx)) return;
        const el = state.tileEls.get(state.board[idx].uid);
        if (el) el.classList.add("matched");
      });

      // お邪魔タイルはマッチの隣にあると巻き込まれて消える（マナ・効果なし）
      const swept = new Set();
      [...matched, ...shapeConsumed].forEach((idx) => {
        const r = Math.floor(idx / state.cols);
        const c = idx % state.cols;
        const neighbors = [];
        if (r > 0) neighbors.push(idx - state.cols);
        if (r < state.rows - 1) neighbors.push(idx + state.cols);
        if (c > 0) neighbors.push(idx - 1);
        if (c < state.cols - 1) neighbors.push(idx + 1);
        neighbors.forEach((nIdx) => {
          if (state.board[nIdx]?.attr === "junk") swept.add(nIdx);
        });
      });
      swept.forEach((idx) => {
        const el = state.tileEls.get(state.board[idx].uid);
        if (el) el.classList.add("matched");
      });

      ui.renderManaPool();
      await wait(260);

      const poisonCount = [...matched].filter(
        (idx) => state.board[idx]?.attr === "poison"
      ).length;

      // 形判定タイルはマッチと重なることがある（炎壁は全て重なる）ので重複を除く
      [...new Set([...matched, ...shapeConsumed, ...swept])].forEach((idx) => {
        const tileObj = state.board[idx];
        if (!tileObj) return;
        const el = state.tileEls.get(tileObj.uid);
        if (el) el.remove();
        state.tileEls.delete(tileObj.uid);
        state.board[idx] = null;
      });

      // 毒タイルを消すとプレイヤーがダメージを受ける（マナにはならない）
      if (poisonCount > 0) {
        const poisonDamage = poisonCount * (state.config?.poisonDamagePerTile ?? 50);
        state.playerHp = Math.max(0, state.playerHp - poisonDamage);
        ui.setLog(
          `毒タイルを${poisonCount}個消してしまった！ ${poisonDamage}の毒ダメージ！`
        );
        ui.renderPlayerHp();
        if (state.playerHp <= 0) {
          if (state.dungeonIndex === 0) {
            // ダンジョン1（チュートリアル）のみ、その場で全回復して戦闘継続
            state.playerHp = state.playerMaxHp;
            ui.renderPlayerHp();
          } else {
            state.defeated = true;
          }
        }
      }

      const newTilesStartPos = [];

      for (let c = 0; c < state.cols; c++) {
        const colTiles = [];
        for (let r = state.rows - 1; r >= 0; r--) {
          const val = state.board[r * state.cols + c];
          if (val !== null) colTiles.push(val);
        }

        const missingCount = state.rows - colTiles.length;
        for (let k = 0; k < missingCount; k++) {
          const newTile = makeTileObj(randomAttr());
          colTiles.push(newTile);
          newTilesStartPos.push({
            tileObj: newTile,
            col: c,
            startRow: -(k + 1)
          });
        }

        for (let r = state.rows - 1; r >= 0; r--) {
          state.board[r * state.cols + c] = colTiles[state.rows - 1 - r];
        }
      }

      newTilesStartPos.forEach(({ tileObj, col, startRow }) => {
        const el = getOrCreateTileEl(tileObj);
        el.style.transition = "none";
        el.style.transform = `translate3d(${col * 100}%, ${startRow * 100}%, 0)`;
      });

      puzzleBoardEl.getBoundingClientRect();
      newTilesStartPos.forEach(({ tileObj }) => {
        const el = state.tileEls.get(tileObj.uid);
        if (el) el.style.transition = "";
      });

      renderBoard({ falling: true });
      await wait(290);
      renderBoard({ falling: false });
    }

    return totalCombo;
  }

  // 敵スキル用：指定属性のタイルをすべてお邪魔タイルに変える
  // 対象は発動時点の盤面にあるタイルのみ。補充タイルはそのターンは変換されず、
  // 次回発動時に盤面にあれば対象になる（Alan確認済み仕様 2026-12-10）
  function convertTilesToJunk(attr) {
    const targets = [];
    state.board.forEach((tileObj, idx) => {
      if (tileObj && tileObj.attr === attr) targets.push(idx);
    });
    targets.forEach((idx) => {
      const tileObj = state.board[idx];
      tileObj.attr = "junk";
      const el = state.tileEls.get(tileObj.uid);
      if (el) el.remove();
      state.tileEls.delete(tileObj.uid);
    });
    if (targets.length > 0) renderBoard();
    return targets.length;
  }

  // 敵スキル用：指定属性のタイルを最大count個まで毒タイルに変える
  // 対象は発動時点の盤面にあるタイルのみ（同上）
  function convertTilesToPoison(attr, count = 5) {
    const targets = [];
    state.board.forEach((tileObj, idx) => {
      if (tileObj && tileObj.attr === attr && targets.length < count) {
        targets.push(idx);
      }
    });

    targets.forEach((idx) => {
      const tileObj = state.board[idx];
      tileObj.attr = "poison";
      const el = state.tileEls.get(tileObj.uid);
      if (el) el.remove();
      state.tileEls.delete(tileObj.uid);
    });

    if (targets.length > 0) renderBoard();
    return targets.length;
  }

  // 魔石効果用：指定属性のタイルをすべて別の属性に変える（聖化・魔化）
  function convertAllTiles(fromAttr, toAttr) {
    let count = 0;
    state.board.forEach((tileObj) => {
      if (tileObj && tileObj.attr === fromAttr) {
        tileObj.attr = toAttr;
        const el = state.tileEls.get(tileObj.uid);
        if (el) el.remove();
        state.tileEls.delete(tileObj.uid);
        count++;
      }
    });
    if (count > 0) renderBoard();
    return count;
  }

  return {
    createInitialBoard,
    renderBoard,
    bindBoardEvents,
    resolveMatchesAndCascade,
    startMoveTimer,
    stopMoveTimer,
    commitTurnAction,
    convertTilesToJunk,
    convertTilesToPoison,
    convertAllTiles
  };
}
