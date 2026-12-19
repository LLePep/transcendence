import * as Phaser from "phaser";
import i18n from "../i18n";
import { createAnimations } from "./animations/stickman";
import { preloadCountdown, showCountdown } from "./animations/countdown";
import { socket } from "./network";
import { LifeBar } from "./LifeBar";
import { Player } from "./Player";
import { Controls } from "./Controls";
import type {HitMessage, State, MatchStartMessage} from "./protocol";

// Must match backend/src/shared/constants.ts
// TODO: move shared/ to the repo root so front and back import the same constants
export const ARENA_WIDTH = 800;
export const ARENA_HEIGHT = 600;
const TICK_RATE = 30;

export class GameScene extends Phaser.Scene {
  private playersById = new Map<string, Player>();
  private namesById = new Map<string, string>();
  private status!: Phaser.GameObjects.Text;
  private playerCountText!: Phaser.GameObjects.Text;
  private controls!: Controls;
  private myPlayerId: string | null = null;
  private lastInput = { moveX: 0, moveY: 0 };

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
    this.status = this.add.text(10, 10, "Connexion...", { color: "#ffffff" });

    createAnimations(this);

    this.controls = new Controls(this);

    this.playerCountText = this.add.text(10, 30, "Number of players: 0",  { color: "#ffffff" });

    this.listenToServer();

    socket.connect();
  }

  /** Registers the reactions to the events sent by the server. */
  private listenToServer() {
    const mode = this.registry.get("mode");
    const difficulty = this.registry.get("difficulty");

    socket.on("connect", () => {
      this.status.setText(`Connecté : ${socket.id}`);
      if (mode === "ai") {
        socket.emit("queue:join_bot", { difficulty });
      } else {
        socket.emit("queue:join");
      }
    });

    socket.on("queue:joined", () =>
      this.status.setText(
        mode === "ai" ? "Lancement du match contre l'IA..." : "En attente d'un adversaire..."
      )
    );

    const syncMatchStart = (start: MatchStartMessage) => {
      this.myPlayerId = start.you;
      this.namesById.clear();
      for (const p of start.players ?? []) {
        this.namesById.set(p.id, p.username);
      }
      this.status.setText("Match trouvé !");
      if (start.countdownTicks > 0) {
        showCountdown(this, Math.round(start.countdownTicks / TICK_RATE));
      }
    };

    socket.on("match:start", syncMatchStart);
    socket.on("match:resume", syncMatchStart);

    socket.on("disconnect", () => {
      this.status.setText("Déconnecté, reconnexion...");
      this.clearArena();
    });

    socket.on("connect_error", (err: Error) => {
      if (err?.message?.startsWith("AUTH_")) {
        this.status.setText("Connectez-vous pour jouer");
      } else {
        this.status.setText("Impossible de joindre le serveur");
      }
    });
    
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

    for (const [id, {x, y, hp}] of Object.entries(state)) {
      let player = this.playersById.get(id);
      if (!player) {
        const isSelf = id === this.myPlayerId;
        const color = isSelf ? 0x4ade80 : 0xf87171;
        const label = isSelf ? i18n.t("play.me") : (this.namesById.get(id) ?? id);
        player = new Player(this, x, y, color, label, isSelf);
        this.playersById.set(id, player);
      }
      player.update(x, y, hp);
    }
    this.updatePlayerCount();
  }

  /** A hit landed. Our own attack was already played locally, so it is not replayed. */
  private onHit(hit: HitMessage) {
    if (hit.attackerId !== this.myPlayerId) {
      this.playersById.get(hit.attackerId)?.playAttack();
    }
    this.playersById.get(hit.targetId)?.playHit();
  }

  /** Removes every player from the screen (on disconnect). */
  private clearArena() {
    for (const player of this.playersById.values()) {
      player.destroy();
    }
    this.playersById.clear();
    this.namesById.clear();
    this.updatePlayerCount();
  }

  private updatePlayerCount() {
    this.playerCountText.setText(`Number of players: ${this.playersById.size}`);
  }

  /** Called every frame: sends the attack, and the movement only when it changes. */
  update() {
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
  }
}
