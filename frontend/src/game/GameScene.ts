import * as Phaser from "phaser";
import i18n from "../i18n";
import { createAnimations } from "./animations/stickman";
import { preloadCountdown, showCountdown } from "./animations/countdown";
import { socket } from "./network";
import { LifeBar } from "./LifeBar";
import { Player } from "./Player";
import { Controls } from "./Controls";
import { Hud } from "./Hud";
import type {HitMessage, State, MatchStartMessage, AttackMessage} from "./protocol";

// Must match backend/src/shared/constants.ts
// TODO: move shared/ to the repo root so front and back import the same constants
export const ARENA_WIDTH = 800;
export const ARENA_HEIGHT = 600;
const TICK_RATE = 30;

export type PlaySceneError = "auth" | "connection" | "cancelled" | null;

export class GameScene extends Phaser.Scene {
  private playersById = new Map<string, Player>();
  private controls!: Controls;
  private hud!: Hud;
  private myPlayerId: string | null = null;
  private lastInput = { moveX: 0, moveY: 0 };
  private lastAim = { x: -1, y: -1 };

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

    createAnimations(this);

    this.controls = new Controls(this);

    this.hud = new Hud(this);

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
    socket.on("connect", () => {
      this.hud.setStatus("Connected");
      socket.emit("queue:join");
    });

    socket.on("player:attack", (attack: AttackMessage) => {
      if (attack.attackerId !== this.myPlayerId)
        this.playersById.get(attack.attackerId)?.playAttack();
    });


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
      showCountdown(this, Math.round(start.countdownTicks / TICK_RATE));
      this.hud.setStatus("Match found!");
    });

    socket.on("disconnect", () => {
      this.hud.setStatus("Disconnect, reconnection in progress...");
      this.clearArena();
    });

    socket.on("queue:joined", () => this.hud.setStatus("Waiting for an opponent..."));
    socket.on("connect_error", () => this.hud.setStatus("Unable to reach the server"));
    
    // Game events
    socket.on("state", (state: State) => this.applyState(state));
  
    socket.on("player:hit", (hit: HitMessage) => this.onHit(hit));
  }

  /** Syncs with the server: removes players who left, creates new ones, moves everyone. */
  private applyState(state: State) {
    for (const [id, player] of this.playersById) {
      if (!(id in state)) {
        player.destroy();
        this.playersById.delete(id);
      }
    }

    for (const [id, {x, y, hp, facingX, facingY}] of Object.entries(state)) {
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

  /** A hit landed. Our own attack was already played locally, so it is not replayed. */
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
