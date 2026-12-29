import * as Phaser from "phaser";
import i18n from "../i18n";

const TEXT_STYLE = { color: "#ffffff" };

export class Hud {
    private status: Phaser.GameObjects.Text;
    private playerCount: Phaser.GameObjects.Text;
    private round: Phaser.GameObjects.Text;
    private banner: Phaser.GameObjects.Text;
    private score: Phaser.GameObjects.Text;
    private replayButton: Phaser.GameObjects.Text;
     private clock: Phaser.GameObjects.Text;

    constructor(scene: Phaser.Scene) {
        const { centerX, centerY } = scene.cameras.main;
        this.banner = scene.add.text(centerX, centerY - 80, "", { color: "#ffffff", fontSize: "32px" })
            .setOrigin(0.5)
            .setDepth(20)
            .setAlpha(0);
        this.replayButton = scene.add.text(centerX, centerY - 20, i18n.t("play.hud.playAgain"), {
            color: "#000000", backgroundColor: "#4ade80", fontSize: "20px", padding: { x: 16, y: 8 },
        }).setOrigin(0.5).setDepth(20).setVisible(false).setInteractive({ useHandCursor: true });
        this.status = scene.add.text(10, 10, i18n.t("play.hud.connecting"), TEXT_STYLE).setDepth(20);
        this.playerCount = scene.add.text(10, 30, "", TEXT_STYLE).setDepth(20);
        this.round = scene.add.text(scene.cameras.main.width - 10, 10, "", TEXT_STYLE).setOrigin(1, 0).setDepth(20);
        this.setPlayerCount(0);
        this.score = scene.add.text(scene.cameras.main.centerX, 10, "", { color: "#ffffff", fontSize: "20px" }).setOrigin(0.5, 0).setDepth(20);
        this.clock = scene.add.text(scene.cameras.main.centerX, 36, "", { color: "#ffffff", fontSize: "18px" })
            .setOrigin(0.5, 0)
            .setDepth(20);
    }

    setStatus(text: string) {
        this.status.setText(text);
    }

    setPlayerCount(count: number) {
        this.playerCount.setText(i18n.t("play.hud.playersCount", { count }));
    }

    setRound(round: number) {
        this.round.setText(i18n.t("play.hud.round", { round }));
    }

    setScore(text: string) {
        this.score.setText(text);
    }

    setClock(secondsLeft: number) {
        const minutes = Math.floor(secondsLeft / 60);
        const seconds = String(secondsLeft % 60).padStart(2, "0");
        const text = `${minutes}:${seconds}`;
        if (this.clock.text !== text)
            this.clock.setText(text);
    }

    showBanner(text: string, stay = false) {
        const tweens = this.banner.scene.tweens;
        tweens.killTweensOf(this.banner);
        this.banner.setText(text).setAlpha(1);
        if (!stay)
            tweens.add({ targets: this.banner, alpha: 0, delay: 1500, duration: 500 });
    }

    showReplayButton(onClick: () => void) {
        this.replayButton.setVisible(true);
        this.replayButton.once("pointerdown", () => onClick());
    }

    resetForNewMatch() {
        this.replayButton.setVisible(false).removeAllListeners("pointerdown");
        this.banner.scene.tweens.killTweensOf(this.banner);
        this.banner.setAlpha(0);
        this.setScore("");
    }
}
