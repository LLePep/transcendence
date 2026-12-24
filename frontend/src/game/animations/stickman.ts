import * as Phaser from "phaser";


export function createAnimations(scene: Phaser.Scene) {
    const animationConfigs = [
        { key: "idle", texture: "stickman", start: 0,  end: 3,  frameRate: 4,  repeat: -1 },
        { key: "walk", texture: "stickman", start: 4,  end: 7,  frameRate: 8,  repeat: -1 },
        { key: "attack", texture: "stickman", start: 8,  end: 11, frameRate: 12, repeat: 0 },
        { key: "hit", texture: "stickman", start: 12, end: 13, frameRate: 8,  repeat: 0 },
        { key: "slash", texture: "slash", start:0, end: 3, frameRate: 24, repeat: 0},
    ];

    for (const config of animationConfigs) {
        if (scene.anims.exists(config.key))
            continue;
        scene.anims.create({
            key: config.key,
            frames: scene.anims.generateFrameNumbers(config.texture, { start: config.start, end: config.end }),
            frameRate: config.frameRate,
            repeat: config.repeat,
        });
    }
}