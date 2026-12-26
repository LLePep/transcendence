import * as Phaser from "phaser";
import i18n from "../i18n";
import { createAnimations } from "./animations/stickman";
import { preloadCountdown, showCountdown } from "./animations/countdown";
import { socket } from "./network";
import { LifeBar } from "./LifeBar";
import { Player } from "./Player";
import { Controls } from "./Controls";
import { Hud } from "./Hud";
import type { AttackMessage, HitMessage, MatchStartMessage, RoundStartMessage, State, RoundEndMessage, MatchEndMessage } from "./protocol";

// Must match backend/src/shared/constants.ts
// TODO: move shared/ to the repo root so front and back import the same constants
export const ARENA_WIDTH = 800;
export const ARENA_HEIGHT = 600;
const TICK_RATE = 30;

export type PlaySceneError = "auth" | "connection" | "cancelled" | null;

export class GameScene extends Phaser.Scene {
  private playersById = new Map<string, Player>();
  private namesById = new Map<string, string>();
  private controls!: Controls;
  private hud!: Hud;
  private myPlayerId: string | null = null;
  private lastInput = { moveX: 0, moveY: 0 };
  private lastAim = { x: -1, y: -1 };
  private cleanupSocket: (() => void) | null = null;
  private cancelCountdown: (() => void) | null = null;
  private isTornDown = false;
  private hasStartedMatch = false;

  constructor() {
    super("game");
  }

  /** Loads the images before the scene starts. */
  preload() {
    Player.preload(this);
    LifeBar.preload(this);
    preloadCountdown(this);
  }

  /** Builds the HUD, the controls and the server listeners, then connects. */
  create() {
    const isDisposed = this.registry.get("isDisposed") as (() => boolean) | undefined;
    if (isDisposed?.()) {
      this.isTornDown = true;
      return;
    }

    this.isTornDown = false;
    this.hasStartedMatch = false;
    this.myPlayerId = null;
    this.lastInput = { moveX: 0, moveY: 0 };

    createAnimations(this);

    this.controls = new Controls(this);

    this.hud = new Hud(this);

    this.registry.set("teardownScene", () => this.teardown());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.teardown());

    this.listenToServer();

    if (!socket.connected) {
      socket.connect();
    }
  }

  private setSceneError(error: PlaySceneError) {
    const onSceneError = this.registry.get("onSceneError") as ((err: PlaySceneError) => void) | undefined;
    onSceneError?.(error);
  }

  private stopCountdown() {
    this.cancelCountdown?.();
    this.cancelCountdown = null;
  }

  /** Registers the reactions to the events sent by the server. */
  private listenToServer() {
    this.cleanupSocket?.();

    const mode = this.registry.get("mode");
    const difficulty = this.registry.get("difficulty");
    const isDisposed = this.registry.get("isDisposed") as (() => boolean) | undefined;
    let activeMode: "online" | "ai" = mode === "ai" ? "ai" : "online";

    const isAlive = () => !this.isTornDown && !isDisposed?.() && this.scene.isActive();

    const onConnect = () => {
      if (!isAlive()) return;
      this.setSceneError(null);
      this.hud.setStatus(i18n.t("play.hud.connected", { id: socket.id }));
      if (activeMode === "ai") {
        socket.emit("queue:join_bot", { difficulty });
      } else {
        socket.emit("queue:join");
      }
    };

    const onQueueJoined = () => {
      if (!isAlive()) return;
      this.hud.setStatus(
        i18n.t(activeMode === "ai" ? "play.hud.startingAi" : "play.hud.waitingOpponent")
      );
    };

    const syncMatchStart = (start: MatchStartMessage) => {
      if (!isAlive()) return;
      this.hasStartedMatch = true;
      this.setSceneError(null);
      if (start.gameMode === "ARENA" || start.gameMode === "AI") {
        activeMode = start.gameMode === "AI" ? "ai" : "online";
        const onModeSync = this.registry.get("onModeSync") as ((syncedMode: "online" | "ai") => void) | undefined;
        onModeSync?.(activeMode);
      }
      this.myPlayerId = start.you;
      this.lastAim = { x: -1, y: -1 };
      this.namesById.clear();
      for (const p of start.players ?? []) {
        this.namesById.set(p.id, p.username);
      }
      this.hud.setStatus(i18n.t("play.hud.matchFound"));
      this.stopCountdown();
      if (start.countdownTicks > 0) {
        this.cancelCountdown = showCountdown(this, Math.round(start.countdownTicks / TICK_RATE));
      }
    };

    const onMatchStart = (start: MatchStartMessage) => {
      if (!isAlive()) return;
      syncMatchStart(start);
      this.hud.setScore("");
      this.hud.setRound(1);
    };

    const onRoundStart = (start: RoundStartMessage) => {
      if (!isAlive()) return;
      this.hud.setRound(start.round);
      this.stopCountdown();
      this.cancelCountdown = showCountdown(this, Math.round(start.countdownTicks / TICK_RATE));
    };

    const onDisconnect = () => {
      if (!isAlive()) return;
      this.stopCountdown();
      this.clearArena();
      if (activeMode === "ai" && this.hasStartedMatch) {
        // AI matches have no server-side reconnect grace; stop auto-reconnect from starting a new match.
        socket.disconnect();
        this.hud.setStatus(i18n.t("play.hud.matchCancelled"));
        this.setSceneError("cancelled");
        return;
      }
      this.hud.setStatus(i18n.t("play.hud.disconnected"));
    };

    const onMatchCancelled = (payload?: { reason?: string }) => {
      if (!isAlive()) return;
      this.stopCountdown();
      this.clearArena();
      this.setSceneError("cancelled");
      if (payload?.reason === "bot_timeout" || payload?.reason === "bot_unavailable") {
        this.hud.setStatus(i18n.t("play.hud.botUnavailable"));
      } else {
        this.hud.setStatus(i18n.t("play.hud.matchCancelled"));
      }
    };

    const onQueueError = (payload?: { code?: string }) => {
      if (!isAlive()) return;
      this.stopCountdown();
      this.clearArena();
      this.setSceneError("cancelled");
      if (payload?.code === "already_in_game") {
        this.hud.setStatus(i18n.t("play.hud.alreadyInGame"));
      } else {
        this.hud.setStatus(i18n.t("play.hud.serverError"));
      }
    };

    const onConnectError = (err: Error) => {
      if (!isAlive()) return;
      this.stopCountdown();
      if (err?.message?.startsWith("AUTH_")) {
        socket.disconnect();
        this.setSceneError("auth");
        this.hud.setStatus(i18n.t("play.hud.authRequired"));
      } else {
        this.setSceneError("connection");
        this.hud.setStatus(i18n.t("play.hud.serverError"));
      }
    };

    const onState = (state: State) => {
      if (!isAlive()) return;
      this.applyState(state);
    };

    const onAttack = (attack: AttackMessage) => {
      if (!isAlive()) return;
      // Our own attack was already played locally.
      if (attack.attackerId !== this.myPlayerId)
        this.playersById.get(attack.attackerId)?.playAttack();
    };

    const onHit = (hit: HitMessage) => {
      if (!isAlive()) return;
      this.onHit(hit);
    };

    const onRoundEnd = (end: RoundEndMessage) => {
      if (!isAlive()) return;
      const scoreText = [...this.namesById].map(([id, name]) => `${id === this.myPlayerId ? i18n.t("play.me") : name} ${end.roundWins[id] ?? 0}`).join("  —  ");
      if (end.winnerId === null)
        this.hud.showBanner(i18n.t("play.hud.roundDraw", { round: end.round }));
      else if (end.winnerId === this.myPlayerId)
        this.hud.showBanner(i18n.t("play.hud.roundWon"));
      else
        this.hud.showBanner(i18n.t("play.hud.roundWonBy", { name: this.namesById.get(end.winnerId) ?? "?" }));
      this.hud.setScore(scoreText);
    };

    const onMatchEnd = ({ result }: MatchEndMessage) => {
      if (!isAlive()) return;
      this.stopCountdown();
      if (result.isDraw)
        this.hud.showBanner(i18n.t("play.hud.matchDraw"), true);
      else if (result.winnerPlayerId === this.myPlayerId)
        this.hud.showBanner(i18n.t("play.hud.matchWon"), true);
      else
        this.hud.showBanner(i18n.t("play.hud.matchLost"), true);
    };

    socket.on("match:end", onMatchEnd);
    socket.on("connect", onConnect);
    socket.on("queue:joined", onQueueJoined);
    socket.on("match:start", onMatchStart);
    socket.on("round:start", onRoundStart);
    socket.on("player:attack", onAttack);
    socket.on("match:resume", syncMatchStart);
    socket.on("disconnect", onDisconnect);
    socket.on("match:cancelled", onMatchCancelled);
    socket.on("queue:error", onQueueError);
    socket.on("connect_error", onConnectError);
    socket.on("state", onState);
    socket.on("player:hit", onHit);
    socket.on("round:end", onRoundEnd); 

    this.cleanupSocket = () => {
      socket.off("match:end", onMatchEnd)
      socket.off("connect", onConnect);
      socket.off("queue:joined", onQueueJoined);
      socket.off("match:start", onMatchStart);
      socket.off("round:start", onRoundStart);
      socket.off("player:attack", onAttack);
      socket.off("match:resume", syncMatchStart);
      socket.off("disconnect", onDisconnect);
      socket.off("match:cancelled", onMatchCancelled);
      socket.off("queue:error", onQueueError);
      socket.off("connect_error", onConnectError);
      socket.off("state", onState);
      socket.off("player:hit", onHit);
      socket.off("round:end", onRoundEnd);
    };

    if (socket.connected) {
      onConnect();
    }
  }

  /** Removes all Socket.IO listeners, countdown timers, and arena objects on shutdown/destroy. */
  private teardown() {
    if (this.isTornDown) return;
    this.isTornDown = true;
    this.hasStartedMatch = false;
    this.stopCountdown();
    this.cleanupSocket?.();
    this.cleanupSocket = null;
    this.clearArena();
    this.myPlayerId = null;
    this.lastInput = { moveX: 0, moveY: 0 };
  }

  /** Syncs with the server: removes players who left, creates new ones, moves everyone. */
  private applyState(state: State) {
    for (const [id, player] of this.playersById) {
      if (!(id in state)) {
        player.destroy();
        this.playersById.delete(id);
      }
    }

    for (const [id, { x, y, hp, facingX, facingY }] of Object.entries(state)) {
      let player = this.playersById.get(id);
      if (!player) {
        const isSelf = id === this.myPlayerId;
        const color = isSelf ? 0x4ade80 : 0xf87171;
        const label = isSelf ? i18n.t("play.me") : (this.namesById.get(id) ?? id);
        player = new Player(this, x, y, color, label, isSelf);
        this.playersById.set(id, player);
      }
      player.update(x, y, hp, facingX, facingY);
    }
    this.updatePlayerCount();
  }

  /** A hit landed: the swing itself comes from "player:attack". */
  private onHit(hit: HitMessage) {
    this.playersById.get(hit.targetId)?.playHit();
  }

  /** Removes every player from the screen (on disconnect or teardown). */
  private clearArena() {
    for (const player of this.playersById.values()) {
      player.destroy();
    }
    this.playersById.clear();
    this.namesById.clear();
    this.updatePlayerCount();
  }

  private updatePlayerCount() {
    if (this.isTornDown || !this.hud) return;
    this.hud.setPlayerCount(this.playersById.size);
  }

  /** Called every frame: sends the attack, and the movement only when it changes. */
  update() {
    if (this.isTornDown) return;
    if (this.controls.attackPressed()) {
      socket.emit("attack");
      if (this.myPlayerId)
        this.playersById.get(this.myPlayerId)?.playAttack();
    }
    const input = this.controls.readMovement();
    if (input.moveX !== this.lastInput.moveX || input.moveY !== this.lastInput.moveY) {
      this.lastInput = input;
      socket.emit("input", input);
    }
    const aim = this.controls.readAim();
    if (aim.x !== this.lastAim.x || aim.y !== this.lastAim.y) {
      this.lastAim = aim;
      socket.emit("aim", aim);
    }
  }
}
