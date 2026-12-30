import * as Phaser from "phaser";
import i18n from "../i18n";

const TEXT_STYLE = { color: "#ffffff" };

export class Hud {
    private status: Phaser.GameObjects.Text;
    private playerCount: Phaser.GameObjects.Text;
    private round: Phaser.GameObjects.Text;

    constructor(scene: Phaser.Scene) {
        this.status = scene.add.text(10, 10, i18n.t("play.hud.connecting"), TEXT_STYLE).setDepth(20);
        this.playerCount = scene.add.text(10, 30, "", TEXT_STYLE).setDepth(20);
        this.round = scene.add.text(scene.cameras.main.width - 10, 10, "", TEXT_STYLE).setOrigin(1, 0).setDepth(20);
        this.setPlayerCount(0);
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
}
