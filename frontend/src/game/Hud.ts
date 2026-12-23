import * as Phaser from "phaser";

const TEXT_STYLE = { color: "#ffffff" };

export class Hud {
        private status: Phaser.GameObjects.Text;
        private playerCount: Phaser.GameObjects.Text;

        constructor(scene: Phaser.Scene) {
            this.status = scene.add.text(10, 10, "Connecting...", TEXT_STYLE);
            this.playerCount = scene.add.text(10, 30, "", TEXT_STYLE);
        }

        setStatus(text: string) {
            this.status.setText(text);
        }

        setPlayerCount(count: number) {
            this.playerCount.setText(`Number of players: ${count}`);
        }
}
