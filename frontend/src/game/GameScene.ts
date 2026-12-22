import * as Phaser from "phaser";
import { createAnimations } from "./animations/stickman";
import { preloadCountdown, showCountdown } from "./animations/countdown";
import { socket } from "./network";
import { LifeBar } from "./LifeBar";
import { Player } from "./Player";
import { Controls } from "./Controls";
import type {HitMessage, State, MatchStartMessage, AttackMessage} from "./protocol";

// Must match backend/src/shared/constants.ts
// TODO: move shared/ to the repo root so front and back import the same constants
export const ARENA_WIDTH = 800;
export const ARENA_HEIGHT = 600;
const TICK_RATE = 30;

export class GameScene extends Phaser.Scene {
  private playersById = new Map<string, Player>();
  private status!: Phaser.GameObjects.Text;
  private playerCountText!: Phaser.GameObjects.Text;
  private controls!: Controls;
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
    this.status = this.add.text(10, 10, "Connexion...", { color: "#ffffff" });

    createAnimations(this);

    this.controls = new Controls(this);

    this.playerCountText = this.add.text(10, 30, "Number of players: 0",  { color: "#ffffff" });

    this.listenToServer();

    socket.connect();
  }

  /** Registers the reactions to the events sent by the server. */
  private listenToServer() {
    socket.on("connect", () => {
      this.status.setText(`Connecté : ${socket.id}`);
      socket.emit("queue:join");
    });

    socket.on("player:attack", (attack: AttackMessage) => {
      if (attack.attackerId !== this.myPlayerId)
        this.playersById.get(attack.attackerId)?.playAttack();
    });

    socket.on("queue:joined", () => this.status.setText("En attente d'un adversaire..."));

    socket.on("match:start", (start: MatchStartMessage) => {
      this.myPlayerId = start.you;
      this.status.setText("Match trouvé !");
      this.lastAim = { x: -1, y: -1 };
      showCountdown(this, Math.round(start.countdownTicks / TICK_RATE));
    });

    socket.on("disconnect", () => {
      this.status.setText("Déconnecté, reconnexion...");
      this.clearArena();
    });

    socket.on("connect_error", () => this.status.setText("Impossible de joindre le serveur"));
    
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
        const color = id === this.myPlayerId ? 0x4ade80 : 0xf87171;
        player = new Player(this, x, y, color);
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

  /** Removes every player from the screen (on disconnect). */
  private clearArena() {
    for (const player of this.playersById.values()) {
      player.destroy();
    }
    this.playersById.clear();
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
    const aim = this.controls.readAim();
    if (aim.x !== this.lastAim.x || aim.y !== this.lastAim.y) {
      this.lastAim = aim;
      socket.emit("aim", aim);
    }
  }
}
