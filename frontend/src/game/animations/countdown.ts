import * as Phaser from "phaser";

const TEXTURE_COUNTDOWN_KEY = "countdownDigit";
const TEXTURE_GO_KEY = "go"

export function preloadCountdown(scene: Phaser.Scene)
{
  scene.load.spritesheet(TEXTURE_COUNTDOWN_KEY, "/assets/countdown/digits.png", {
    frameWidth: 24,
    frameHeight: 32,
  });
  scene.load.image(TEXTURE_GO_KEY, "/assets/countdown/go.png");
}

export function showCountdown(scene: Phaser.Scene, seconds: number) {
  const { centerX, centerY } = scene.cameras.main;
  for (let i = 0; i <= seconds; i++) {
    scene.time.delayedCall(i * 1000, () => {
      const isGo = i === seconds;
      const label = isGo 
        ? scene.add.image(centerX, centerY, TEXTURE_GO_KEY)
        : scene.add.image(centerX, centerY, TEXTURE_COUNTDOWN_KEY, seconds - i);
      label.setScale(4).setTint(isGo ? 0x4ade80 : 0xfacc15);
      scene.tweens.add({
        targets: label,
        scale: 6,
        alpha: 0,
        duration: 900,
        onComplete: () => label.destroy(),
      });
    });
  }
}