import * as Phaser from "phaser";
import { socket } from "./network";

// Doivent correspondre à backend/src/shared/constants.ts
const ARENA_WIDTH = 800;
const ARENA_HEIGHT = 600;
const PLAYER_SIZE = 24;

const KEY_BINDINGS: Record<Direction, string[]> = {
    up: ["W", "Z", "UP"],
    down: ["S", "DOWN"],
    left: ["A", "Q", "LEFT"],
    right: ["D", "RIGHT"],
  };

/** Format de l'event "state" envoyé par le serveur. */
type State = Record<string, { x: number; y: number }>;
type Direction = "up" | "down" | "left" | "right";

class GameScene extends Phaser.Scene {
  private playerRects = new Map<string, Phaser.GameObjects.Rectangle>();
  private status!: Phaser.GameObjects.Text;
  private playerCountText!: Phaser.GameObjects.Text;
  private keys!: Record<Direction, Phaser.Input.Keyboard.Key[]>;
  private lastInput = { moveX: 0, moveY: 0 };

  constructor() {
    super("game");
  }

  create() {
    this.status = this.add.text(10, 10, "Connexion...", { color: "#ffffff" });

    const keyboard = this.input.keyboard!;
    const bind = (Key_name:string[]) => Key_name.map((name) => keyboard.addKey(name));

    this.keys = {
      up: bind(KEY_BINDINGS.up),
      down: bind(KEY_BINDINGS.down),
      left: bind(KEY_BINDINGS.left),
      right: bind(KEY_BINDINGS.right),
    };

    this.playerCountText = this.add.text(10, 30, "Number of players: 0",  { color: "#ffffff" });

    socket.on("connect", () => {
      this.status.setText(`Connecté : ${socket.id}`);
      socket.emit("input", this.lastInput); // si une touche était déjà enfoncée
    });
    socket.on("disconnect", () => { this.status.setText("Déconnecté, reconnexion..."); this.clearArena()});
    socket.on("connect_error", () => this.status.setText("Impossible de joindre le serveur"));
    socket.on("state", (state: State) => this.applyState(state));

    socket.connect();
  }

  /** Met les carrés à jour à partir du state reçu du serveur. */
  private applyState(state: State) {
    // Joueurs partis : on retire leur carré
    for (const [id, rect] of this.playerRects) {
      if (!(id in state)) {
        rect.destroy();
        this.playerRects.delete(id);
      }
    }
    // Joueurs présents : on crée le carré si besoin, puis on le place
    for (const [id, { x, y }] of Object.entries(state)) {
      let rect = this.playerRects.get(id);
      if (!rect) {
        const color = id === socket.id ? 0x4ade80 : 0xf87171;
        rect = this.add.rectangle(x, y, PLAYER_SIZE, PLAYER_SIZE, color);
        this.playerRects.set(id, rect);
      }
      rect.setPosition(x, y);
    }
    this.updatePlayerCount();
  }

  private clearArena() {
    for (const rect of this.playerRects.values()) {
      rect.destroy();
    }
    this.playerRects.clear();
    this.updatePlayerCount();
  }

  private updatePlayerCount() {
    this.playerCountText.setText(`Number of players: ${this.playerRects.size}`);
  }

  update() {
    const input = {
      moveX: axis(anyDown(this.keys.left), anyDown(this.keys.right)),
      moveY: axis(anyDown(this.keys.up), anyDown(this.keys.down)),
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

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: ARENA_WIDTH,
  height: ARENA_HEIGHT,
  backgroundColor: "#1e1e2e",
  scene: [GameScene],
});
