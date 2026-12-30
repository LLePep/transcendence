import * as Phaser from "phaser";
import i18n from "../i18n";
import { socket } from "./network";
import type { MatchStartMessage } from "./protocol";

const CATALOG_SPELL_ID = ["teleport", "arrow", "fireball", "poison_flask", "haste_potion", "wall", "slow_field"];


export class SpellSelectScene extends Phaser.Scene {
    private spellBySlot: (string | null)[] = [null, null, null];
    private slotIcons: Phaser.GameObjects.Image[] = [];
    private playButton!: Phaser.GameObjects.Text;
    
    constructor() {
        super("spell-select");
    }

    preload() {
        for (const spellId of CATALOG_SPELL_ID)
            this.load.image(`spell-${spellId}`, `/assets/spells/${spellId}.png`);
    }

    create() {
        const isDisposed = this.registry.get("isDisposed") as (() => boolean) | undefined;
        if (isDisposed?.()) return;
        this.resumeRunningMatch();

        const { centerX } = this.cameras.main;
        this.add.text(centerX, 60, i18n.t("play.spells.title"), {color: "#ffffff"}).setOrigin(0.5);
        
        this.playButton = this.add.text(700, 300, i18n.t("play.spells.play"), { color: "#4ade80", fontSize: "28px" }).setOrigin(0.5);
        this.playButton.setInteractive({ useHandCursor: true}).setVisible(false);
        this.playButton.on("pointerdown", () => {
            this.registry.set("loadout", this.spellBySlot);
            this.scene.start("game")
        });

        CATALOG_SPELL_ID.forEach((spellId, index) => {
            const label = this.add.text(centerX, 140 + index * 50, this.nameOf(spellId), {color: "#ffffff"}).setOrigin(0.5);
            label.setInteractive({ useHandCursor: true });
            label.on("pointerdown", () => this.toggleSpell(spellId, label));
        });

        this.spellBySlot = [null, null, null];

        this.slotIcons = this.spellBySlot.map((_, slot) => {
            const x = centerX + (slot - 1) * 100;
            this.add.rectangle(x, 520, 80, 80, 0x1e293b).setStrokeStyle(2, 0x22d3ee);
            this.add.text(x, 575, `${slot + 1}`, { color: "#ffffff" }).setOrigin(0.5);
            return this.add.image(x, 520, "__DEFAULT").setScale(4).setVisible(false);
        });
    }

    /** After a page reload, the server gives our match back: go straight to it. */
    private resumeRunningMatch() {
        const onResume = (resume: MatchStartMessage) => {
            this.registry.set("resume", resume);
            this.registry.set("loadout", resume.spells.map(({ id }) => id));
            this.scene.start("game");
        };
        const stopListening = () => { socket.off("match:resume", onResume); };
        socket.on("match:resume", onResume);
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, stopListening);
        this.events.once(Phaser.Scenes.Events.DESTROY, stopListening);
        if (!socket.connected) socket.connect();
    }

    private nameOf(spellId: string): string {
        return i18n.t(`play.spells.${spellId}`);
    }

    private toggleSpell(spellId: string, label: Phaser.GameObjects.Text) {
        const usedSlot = this.spellBySlot.indexOf(spellId);
        if (usedSlot !== -1) {
            this.spellBySlot[usedSlot] = null;
            label.setText(this.nameOf(spellId)).setColor('#ffffff');
            this.refreshSlots();
            return;
        }

        const freeSlot = this.spellBySlot.indexOf(null);
        if (freeSlot === -1) return;
        this.spellBySlot[freeSlot] = spellId;
        label.setText(`[${freeSlot +1}] ${this.nameOf(spellId)}`).setColor('#4ade80');
        this.refreshSlots();
    }

    private refreshSlots() {
        this.slotIcons.forEach((icon, slot) => {
            const spellId = this.spellBySlot[slot];
            icon.setVisible(spellId !== null);
            if (spellId !== null) icon.setTexture(`spell-${spellId}`);
        });
        this.playButton.setVisible(!this.spellBySlot.includes(null));
    }
}