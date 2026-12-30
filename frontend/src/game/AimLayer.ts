import type * as Phaser from "phaser";
import { AIM_LOOKS, aimPreview, type AimLook, type AimPreview } from "./aimLooks";
import type { State } from "./protocol";

const URGENT_COLOR = 0xef4444;
/** Over the zones (0), under the players (1). */
const AIM_DEPTH = 0.5;

/** Draws where my spell will land while I am charging it. */
export class AimLayer {
  private graphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.graphics = scene.add.graphics().setDepth(AIM_DEPTH);
  }

  /** Redraws my aim from the last "state". Only mine: the opponents' stay secret. */
  update(state: State, myPlayerId: string | null) {
    this.clear();
    if (!myPlayerId) {
      return;
    }
    const player = state[myPlayerId];
    if (!player) {
      return;
    }
    const preview = aimPreview(player);
    if (!preview) {
      return;
    }
    const look = AIM_LOOKS[preview.spellId];
    if (!look) {
      return;
    }
    this.paint(preview, look);
  }

  /** Erases the aim. */
  clear() {
    this.graphics.clear();
  }

  /** Draws the line, then the shape of what will land at its end. */
  private paint({ fromX, fromY, toX, toY, angle, isUrgent }: AimPreview, { color, landing }: AimLook) {
    const paintColor = isUrgent ? URGENT_COLOR : color;
    this.graphics.lineStyle(2, paintColor, 0.7).fillStyle(paintColor, 0.18);

    // Against the edge of the arena, the landing point can be closer than the start of the line.
    const isAhead = (toX - fromX) * Math.cos(angle) + (toY - fromY) * Math.sin(angle) > 0;
    if (isAhead) this.graphics.lineBetween(fromX, fromY, toX, toY);

    if (landing.kind === "circle") {
      this.graphics.fillCircle(toX, toY, landing.radius).strokeCircle(toX, toY, landing.radius);
      return;
    }
    const { halfLength, halfWidth } = landing;
    this.graphics.save();
    this.graphics.translateCanvas(toX, toY);
    this.graphics.rotateCanvas(angle);
    this.graphics.fillRect(-halfWidth, -halfLength, halfWidth * 2, halfLength * 2);
    this.graphics.strokeRect(-halfWidth, -halfLength, halfWidth * 2, halfLength * 2);
    this.graphics.restore();
  }
}
