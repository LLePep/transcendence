import * as Phaser from "phaser";

const TEXT_STYLE = { color: "#ffffff" };

export class Hud {
    private status: Phaser.GameObjects.Text;
    private playerCount: Phaser.GameObjects.Text;
    private round: Phaser.GameObjects.Text;

    constructor(scene: Phaser.Scene) {
        this.status = scene.add.text(10, 10, "Connecting...", TEXT_STYLE);
        this.playerCount = scene.add.text(10, 30, "", TEXT_STYLE);
        this.round = scene.add.text(scene.cameras.main.width - 10, 10, "", TEXT_STYLE).setOrigin(1, 0);
    }

    setStatus(text: string) {
        this.status.setText(text);
    }

    setPlayerCount(count: number) {
        this.playerCount.setText(`Number of players: ${count}`);
    }

    setRound(round: number) {
        this.round.setText(`Round ${round}`);
    }
}
