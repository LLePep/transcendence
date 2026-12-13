import * as Phaser from "phaser";
import { socket } from "./network";

// Doivent correspondre à backend/src/shared/constants.ts
// TODO: déplacer shared/ à la racine pour que front et back importent les mêmes constantes
export const ARENA_WIDTH = 800;
export const ARENA_HEIGHT = 600;
const MAX_HP = 100; // doit correspondre à MAX_HP dans backend/src/shared/constants.ts

const TICK_RATE = 30;

const KEY_BINDINGS: Record<Direction, string[]> = {
    up: ["W", "Z", "UP"],
    down: ["S", "DOWN"],
    left: ["A", "Q", "LEFT"],
    right: ["D", "RIGHT"],
  };

/** Format de l'event "state" et "HitMessage" envoyé par le serveur. */
type State = Record<string, { x: number; y: number ; hp: number }>;
type LifeBar = { fill: Phaser.GameObjects.Graphics; frame: Phaser.GameObjects.Image };
type HitMessage = { attackerId: string; targetId: string; damage: number; hp: number };

type MatchStartMessage = { countdownTicks: number };
type Direction = "up" | "down" | "left" | "right";

export class GameScene extends Phaser.Scene {
  private spritesById = new Map<string, Phaser.GameObjects.Sprite>();
  private lifeBarsById = new Map<string, LifeBar>();
  private status!: Phaser.GameObjects.Text;
  private playerCountText!: Phaser.GameObjects.Text;
  private mouvementKeys!: Record<Direction, Phaser.Input.Keyboard.Key[]>;
  private attackKey!: Phaser.Input.Keyboard.Key;
  private lastInput = { moveX: 0, moveY: 0 };

  constructor() {
    super("game");
  }

  preload() {
    this.load.spritesheet("stickman", "assets/stickman/stickman-white.png", {
      frameWidth: 42,
      frameHeight: 42,
    });
    this.load.image("lifeBar", "assets/life_bar.png");
    this.load.image("go", "assets/countdown/go.png");
    this.load.spritesheet("countdownDigit", "assets/countdown/digits.png", { frameWidth: 24, frameHeight: 32 });
  }

  create() {
    this.status = this.add.text(10, 10, "Connexion...", { color: "#ffffff" });

    this.createAnimations();

    const keyboard = this.input.keyboard!;
    const bind = (Key_name:string[]) => Key_name.map((name) => keyboard.addKey(name));

    this.mouvementKeys = {
      up: bind(KEY_BINDINGS.up),
      down: bind(KEY_BINDINGS.down),
      left: bind(KEY_BINDINGS.left),
      right: bind(KEY_BINDINGS.right),
    };

    this.attackKey = keyboard.addKey("SPACE");

    this.playerCountText = this.add.text(10, 30, "Number of players: 0",  { color: "#ffffff" });

    socket.on("connect", () => {
      this.status.setText(`Connecté : ${socket.id}`);
      socket.emit("queue:join");
    });
    socket.on("player:hit", (hit: HitMessage) => this.onHit(hit));
    socket.on("queue:joined", () => this.status.setText("En attente d'un adversaire..."));
    socket.on("match:start", (start: MatchStartMessage) => {
      this.status.setText("Match trouvé !");
      this.showCountdown(Math.round(start.countdownTicks / TICK_RATE));
    });
    socket.on("disconnect", () => { this.status.setText("Déconnecté, reconnexion..."); this.clearArena()});
    socket.on("connect_error", () => this.status.setText("Impossible de joindre le serveur"));
    socket.on("state", (state: State) => this.applyState(state));

    socket.connect();
  }

  private createAnimations() {
    const animationConfigs = [
      { key: "idle",   start: 0,  end: 3,  frameRate: 4,  repeat: -1 },
      { key: "walk",   start: 4,  end: 7,  frameRate: 8,  repeat: -1 },
      { key: "attack", start: 8,  end: 11, frameRate: 12, repeat: 0 },
      { key: "hit",    start: 12, end: 13, frameRate: 8,  repeat: 0 },
    ];
    for (const config of animationConfigs) {
      if (this.anims.exists(config.key)) continue;
      this.anims.create({
        key: config.key,
        frames: this.anims.generateFrameNumbers("stickman", { start: config.start, end: config.end }),
        frameRate: config.frameRate,
        repeat: config.repeat,
      });
    }
  }

  /** Met les carrés à jour à partir du state reçu du serveur. */
  private applyState(state: State) {
    // Joueurs partis : on retire leur carré
    for (const [id, rect] of this.spritesById) {
      if (!(id in state)) {
        rect.destroy();
        const bar = this.lifeBarsById.get(id);
        if (bar)
          this.destroyLifeBar(bar);
        this.lifeBarsById.delete(id);
        this.spritesById.delete(id);
      }
    }
    // Joueurs présents : on crée le carré si besoin, puis on le place
    for (const [id, { x, y, hp }] of Object.entries(state)) {
      let spritePlayerByID = this.spritesById.get(id);
      let lifebarById = this.lifeBarsById.get(id);
      if (!lifebarById) {
        lifebarById = this.createLifeBar();
        this.lifeBarsById.set(id, lifebarById);
      }
      this.drawLifeBar(lifebarById, x, y, hp);
      if (!spritePlayerByID) {
        const color = id === socket.id ? 0x4ade80 : 0xf87171;
        spritePlayerByID = this.add.sprite(x, y, "stickman", 0).setTint(color).play("idle");
        this.spritesById.set(id, spritePlayerByID);
      }
      const dx = x - spritePlayerByID.x;
      const dy = y - spritePlayerByID.y;
      const isMoving = dx !== 0 || dy !== 0;
      const currentAnimation = spritePlayerByID.anims.getName();
      const isBusy = spritePlayerByID.anims.isPlaying && (currentAnimation === "attack" || currentAnimation === "hit");
      if (!isBusy)
        spritePlayerByID.play(isMoving ? "walk" : "idle", true);
      if (dx !== 0)
        spritePlayerByID.setFlipX(dx < 0);
      spritePlayerByID.setPosition(x, y);
    }
    this.updatePlayerCount();
  }

  /** Un coup a touché : l'attaquant frappe, la cible encaisse. */
  private onHit(hit: HitMessage) {
    if (hit.attackerId !== socket.id) {
      this.spritesById.get(hit.attackerId)?.play("attack");
    }
    this.spritesById.get(hit.targetId)?.play("hit");
  }

  private clearArena() {
    for (const rect of this.spritesById.values()) {
      rect.destroy();
    }
    this.spritesById.clear();
    for (const bar of this.lifeBarsById.values()) {
      this.destroyLifeBar(bar);
    }
    this.lifeBarsById.clear();
    this.updatePlayerCount();
  }

  private updatePlayerCount() {
    this.playerCountText.setText(`Number of players: ${this.spritesById.size}`);
  }

  private createLifeBar(): LifeBar {
    const fill = this.add.graphics();
    const frame = this.add.image(0, 0, "lifeBar");
    return { fill, frame };
  }

  /** Place la barre au-dessus de la tête et règle le remplissage selon les PV. */
  private drawLifeBar(bar: LifeBar, x: number, y: number, hp: number) {
    const left = x - 18;  // le cadre fait 40 px de large
    const top = y - 36;   // juste au-dessus de la tête
    const ratio = Math.max(hp, 0) / MAX_HP;

    bar.frame.setPosition(x, top + 6); // une image se place par son centre (12 px de haut / 2)
    bar.fill.clear();
    bar.fill.fillStyle(ratio > 0.5 ? 0x4ade80 : ratio > 0.25 ? 0xfacc15 : 0xef4444);
    bar.fill.fillRect(left + 11, top + 2, 26 * ratio, 6);
  }

  private destroyLifeBar(bar: LifeBar) {
    bar.fill.destroy();
    bar.frame.destroy();
  }

  private showCountdown(seconds: number) {
    for (let i = 0; i <= seconds; i++) {
      this.time.delayedCall(i * 1000, () => {
        const isGo = i === seconds;
        const label = isGo
          ? this.add.image(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, "go")
          : this.add.image(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, "countdownDigit", seconds - i);
        label.setScale(4).setTint(isGo ? 0x4ade80 : 0xfacc15);
        this.tweens.add({
          targets: label,
          scale: 6,
          alpha: 0,
          duration: 900,
          onComplete: () => label.destroy(),
        });
      });
    }
  }

  update() {
    if (Phaser.Input.Keyboard.JustDown(this.attackKey))
    {
      socket.emit("attack");
      const attackSprite = socket.id ? this.spritesById.get(socket.id) : undefined;
      attackSprite?.play("attack");
    }
    const input = {
      moveX: axis(anyDown(this.mouvementKeys.left), anyDown(this.mouvementKeys.right)),
      moveY: axis(anyDown(this.mouvementKeys.up), anyDown(this.mouvementKeys.down)),
    };
    // On n'envoie que quand ça change : le serveur garde le dernier input reçu
    if (input.moveX !== this.lastInput.moveX || input.moveY !== this.lastInput.moveY) {
      this.lastInput = input;
      socket.emit("input", input);
    }
  }
}

/** -1, 0 ou 1 selon les touches enfoncées (les deux en même temps = 0). */
function axis(negative: boolean, positive: boolean): number {
  return negative === positive ? 0 : negative ? -1 : 1;
}

function anyDown(keyList: Phaser.Input.Keyboard.Key[]): boolean {
  return keyList.some((key) => key.isDown);
}
