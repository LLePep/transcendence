import * as Phaser from "phaser";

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
        const { centerX } = this.cameras.main;
        this.add.text(centerX, 60, "Choose your spells", {color: "#ffffff"}).setOrigin(0.5);
        
        this.playButton = this.add.text(700, 300, "PLAY", { color: "#4ade80", fontSize: "28px" }).setOrigin(0.5);
        this.playButton.setInteractive({ useHandCursor: true}).setVisible(false);
        this.playButton.on("pointerdown", () => {
            this.registry.set("loadout", this.spellBySlot);
            this.scene.start("game")
        });

        CATALOG_SPELL_ID.forEach((spellId, index) => {
            const label = this.add.text(centerX, 140 + index * 50, spellId, {color: "#ffffff"}).setOrigin(0.5);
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

    private toggleSpell(spellId: string, label: Phaser.GameObjects.Text) {
        const usedSlot = this.spellBySlot.indexOf(spellId);
        if (usedSlot !== -1) {
            this.spellBySlot[usedSlot] = null;
            label.setText(spellId).setColor('#ffffff');
            this.refreshSlots();
            return;
        }

        const freeSlot = this.spellBySlot.indexOf(null);
        if (freeSlot === -1) return;
        this.spellBySlot[freeSlot] = spellId;
        label.setText(`[${freeSlot +1}] ${spellId}`).setColor('#4ade80');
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