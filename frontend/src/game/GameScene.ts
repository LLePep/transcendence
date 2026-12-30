import * as Phaser from "phaser";
import i18n from "../i18n";
import { createAnimations } from "./animations/stickman";
import { Countdown, preloadCountdown } from "./animations/countdown";
import { socket } from "./network";
import { LifeBar } from "./LifeBar";
import { Player } from "./Player";
import { Controls } from "./Controls";
import { AimLayer } from "./AimLayer";
import { EffectLayer } from "./EffectLayer";
import { EntityLayer } from "./EntityLayer";
import { Hud } from "./Hud";
import { SpellBar } from "./SpellBar";
import { matchEndText, roundEndText, scoreText } from "./matchTexts";
import type { AttackMessage, HitMessage, MatchStartMessage, RoundStartMessage, State, RoundEndMessage, MatchEndMessage, ClockMessage, EntitiesMessage, CastMessage } from "./protocol";

// Must match backend/src/shared/constants.ts
// TODO: move shared/ to the repo root so front and back import the same constants
export const ARENA_WIDTH = 800;
export const ARENA_HEIGHT = 600;
const TICK_RATE = 30;

export type PlaySceneError = "auth" | "connection" | "cancelled" | null;

export class GameScene extends Phaser.Scene {
  private entityLayer!: EntityLayer;
  private aimLayer!: AimLayer;
  private effectLayer!: EffectLayer;
  private playersById = new Map<string, Player>();
  private namesById = new Map<string, string>();
  private hud!: Hud;
  private controls!: Controls;
  private spellBar!: SpellBar;
  private myPlayerId: string | null = null;
  private lastInput = { moveX: 0, moveY: 0 };
  private lastAim = { x: -1, y: -1 };
  private cleanupSocket: (() => void) | null = null;
  private countdown!: Countdown;
  private isTornDown = false;
  private hasStartedMatch = false;
  private isMatchOver = false;
  private chargingSlot = -1;
  private roundDurationTicks = 0;

  constructor() {
    super("game");
  }

  /** Loads the images before the scene starts. */
  preload() {
    Player.preload(this);
    LifeBar.preload(this);
    preloadCountdown(this);
    EntityLayer.preload(this);
    EffectLayer.preload(this);
  }

  /** Builds the HUD, the controls and the server listeners, then connects. */
  create() {
    const isDisposed = this.registry.get("isDisposed") as (() => boolean) | undefined;
    if (isDisposed?.()) {
      this.isTornDown = true;
      return;
    }

    this.isTornDown = false;
    this.hasStartedMatch = false;
    this.isMatchOver = false;
    this.myPlayerId = null;
    this.lastInput = { moveX: 0, moveY: 0 };

    createAnimations(this);

    this.countdown = new Countdown(this);

    this.controls = new Controls(this);

    this.entityLayer = new EntityLayer(this);

    this.aimLayer = new AimLayer(this);

    this.effectLayer = new EffectLayer(this);

    this.spellBar = new SpellBar(this);

    this.hud = new Hud(this);

    this.registry.set("teardownScene", () => this.teardown());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.teardown());

    this.listenToServer();

    if (!socket.connected) {
      socket.connect();
    }
  }

  private setSceneError(error: PlaySceneError) {
    const onSceneError = this.registry.get("onSceneError") as ((err: PlaySceneError) => void) | undefined;
    onSceneError?.(error);
  }

  /** Registers the reactions to the events sent by the server. */
  private listenToServer() {
    this.cleanupSocket?.();

    const mode = this.registry.get("mode");
    const difficulty = this.registry.get("difficulty");
    const isDisposed = this.registry.get("isDisposed") as (() => boolean) | undefined;
    let activeMode: "online" | "ai" = mode === "ai" ? "ai" : "online";

    const isAlive = () => !this.isTornDown && !isDisposed?.() && this.scene.isActive();

    const onConnect = () => {
      if (!isAlive()) return;
      this.setSceneError(null);
      this.hud.setStatus(i18n.t("play.hud.connected", { id: socket.id }));
      // On the end screen, only the replay button starts a new match.
      if (!this.isMatchOver)
        joinQueue();
    };

    const onQueueJoined = () => {
      if (!isAlive()) return;
      this.hud.setStatus(
        i18n.t(activeMode === "ai" ? "play.hud.startingAi" : "play.hud.waitingOpponent")
      );
    };

    const syncMatchStart = (start: MatchStartMessage) => {
      if (!isAlive()) return;
      this.hasStartedMatch = true;
      this.isMatchOver = false;
      this.setSceneError(null);
      if (start.gameMode === "ARENA" || start.gameMode === "AI") {
        activeMode = start.gameMode === "AI" ? "ai" : "online";
        const onModeSync = this.registry.get("onModeSync") as ((syncedMode: "online" | "ai") => void) | undefined;
        onModeSync?.(activeMode);
      }
      this.myPlayerId = start.you;
      this.lastAim = { x: -1, y: -1 };
      this.namesById.clear();
      for (const p of start.players ?? []) {
        this.namesById.set(p.id, p.username);
      }
      this.hud.setStatus(i18n.t("play.hud.matchFound"));
      this.roundDurationTicks = start.rules.roundDurationTicks;
      this.spellBar.setSpells(start.spells);
    };

    const onMatchStart = (start: MatchStartMessage) => {
      if (!isAlive()) return;
      syncMatchStart(start);
      this.hud.setScore("");
      this.hud.setRound(1);
    };

    const onMatchResume = (resume: MatchStartMessage) => {
      if (!isAlive()) return;
      syncMatchStart(resume);
      if (resume.roundWins)
        this.hud.setScore(scoreText(resume.roundWins, this.myPlayerId, this.namesById));
    };

    const onRoundStart = (start: RoundStartMessage) => {
      if (!isAlive()) return;
      this.hud.setRound(start.round);
    };

    const onDisconnect = () => {
      if (!isAlive()) return;
      this.countdown.clear();
      if (this.isMatchOver) {
        this.hud.setStatus(i18n.t("play.hud.disconnected"));
        return;
      }
      this.clearArena();
      if (activeMode === "ai" && this.hasStartedMatch) {
        // AI matches have no server-side reconnect grace; stop auto-reconnect from starting a new match.
        socket.disconnect();
        this.hud.setStatus(i18n.t("play.hud.matchCancelled"));
        this.setSceneError("cancelled");
        return;
      }
      this.hud.setStatus(i18n.t("play.hud.disconnected"));
    };

    const onMatchCancelled = (payload?: { reason?: string }) => {
      if (!isAlive()) return;
      const isBotProblem = payload?.reason === "bot_timeout" || payload?.reason === "bot_unavailable";
      this.stopWithError("cancelled", isBotProblem ? "play.hud.botUnavailable" : "play.hud.matchCancelled");
    };

    const onQueueError = (payload?: { code?: string }) => {
      if (!isAlive()) return;
      this.stopWithError("cancelled", payload?.code === "already_in_game" ? "play.hud.alreadyInGame" : "play.hud.serverError");
    };

    const onClock = (clock: ClockMessage) => {
      if (!isAlive()) return;
      this.countdown.update(clock);
      this.hud.setRound(clock.round);
      // Between two rounds and after the match, the clock keeps its last value.
      if (clock.phase === "round_end" || clock.phase === "ended") return;
      const ticksLeft = clock.phase === "playing" ? this.roundDurationTicks - clock.tick : this.roundDurationTicks;
      this.hud.setClock(Math.max(0, Math.ceil(ticksLeft / TICK_RATE)));
    };

    const joinQueue = () => {
      socket.emit("loadout:set", {spells: this.registry.get("loadout") });
      if (activeMode === "ai")
        socket.emit("queue:join_bot", { difficulty });
      else
        socket.emit("queue:join");
    };

    const onConnectError = (err: Error) => {
      if (!isAlive()) return;
      if (err?.message?.startsWith("AUTH_")) {
        socket.disconnect();
        this.stopWithError("auth", "play.hud.authRequired");
      } else {
        this.stopWithError("connection", "play.hud.serverError");
      }
    };

    const onState = (state: State) => {
      if (!isAlive()) return;
      this.applyState(state);
    };

    const onAttack = (attack: AttackMessage) => {
      if (!isAlive()) return;
      this.playersById.get(attack.attackerId)?.playAttack();
    };

    const onHit = (hit: HitMessage) => {
      if (!isAlive()) return;
      this.onHit(hit);
    };

    const onCast = (cast: CastMessage) => {
      if (!isAlive()) return;
      this.effectLayer.onCast(cast);
    };

    const onRoundEnd = (end: RoundEndMessage) => {
      if (!isAlive()) return;
      this.hud.showBanner(roundEndText(end, this.myPlayerId, this.namesById));
      this.hud.setScore(scoreText(end.roundWins, this.myPlayerId, this.namesById));
    };

    const onMatchEnd = ({ result }: MatchEndMessage) => {
      if (!isAlive()) return;
      this.isMatchOver = true;
      this.aimLayer.clear();
      this.effectLayer.clear();
      this.hud.showBanner(matchEndText(result, this.myPlayerId), true);
      this.hud.showReplayButton(() => {
        this.hud.resetForNewMatch();
        this.clearArena();
        this.isMatchOver = false;
        // Offline, onConnect joins the queue when the connection is back.
        if (socket.connected)
          joinQueue();
      });
    };

    const handlersByEvent = {
      "connect": onConnect,
      "connect_error": onConnectError,
      "disconnect": onDisconnect,
      "queue:joined": onQueueJoined,
      "queue:error": onQueueError,
      "match:start": onMatchStart,
      "match:resume": onMatchResume,
      "match:cancelled": onMatchCancelled,
      "match:end": onMatchEnd,
      "round:start": onRoundStart,
      "round:end": onRoundEnd,
      "match:clock": onClock,
      "state": onState,
      "player:attack": onAttack,
      "player:hit": onHit,
      "spell:cast": onCast,
      "entities": ({ list }: EntitiesMessage) => { if (isAlive()) this.entityLayer.sync(list); },
    };

    for (const [event, handler] of Object.entries(handlersByEvent))
      socket.on(event, handler);

    this.cleanupSocket = () => {
      for (const [event, handler] of Object.entries(handlersByEvent))
        socket.off(event, handler);
    };

    // The handlers ignore everything until the scene is active, which is only true after create().
    this.events.once(Phaser.Scenes.Events.CREATE, () => {
      const resume = this.registry.get("resume") as MatchStartMessage | undefined;
      this.registry.remove("resume");
      if (resume)
        onMatchResume(resume);
      else if (socket.connected)
        onConnect();
    });
  }

  /** Removes all Socket.IO listeners, countdown timers, and arena objects on shutdown/destroy. */
  private teardown() {
    if (this.isTornDown) return;
    this.isTornDown = true;
    this.hasStartedMatch = false;
    this.countdown.clear();
    this.cleanupSocket?.();
    this.cleanupSocket = null;
    this.clearArena();
    this.myPlayerId = null;
    this.lastInput = { moveX: 0, moveY: 0 };
  }

  /** Syncs with the server: removes players who left, creates new ones, moves everyone. */
  private applyState(state: State) {
    for (const [id, player] of this.playersById) {
      if (!(id in state)) {
        player.destroy();
        this.playersById.delete(id);
      }
    }
    if (this.myPlayerId && state[this.myPlayerId])
      this.spellBar.update(state[this.myPlayerId].cooldowns);
    this.spellBar.fadeOver(Object.values(state));

    for (const [id, { x, y, hp, facingX, facingY }] of Object.entries(state)) {
      let player = this.playersById.get(id);
      if (!player) {
        const isSelf = id === this.myPlayerId;
        const color = isSelf ? 0x4ade80 : 0xf87171;
        const label = isSelf ? i18n.t("play.me") : (this.namesById.get(id) ?? id);
        player = new Player(this, x, y, color, label, isSelf);
        this.playersById.set(id, player);
      }
      player.update(x, y, hp, facingX, facingY);
    }
    this.aimLayer.update(state, this.myPlayerId);
    this.effectLayer.sync(state);
    this.updatePlayerCount();
  }

  /** A hit landed: the swing itself comes from "player:attack". */
  private onHit(hit: HitMessage) {
    this.playersById.get(hit.targetId)?.playHit();
  }

  /** Removes every player from the screen (on disconnect or teardown). */
  private clearArena() {
    for (const player of this.playersById.values()) {
      player.destroy();
    }
    this.playersById.clear();
    this.namesById.clear();
    this.updatePlayerCount();
    this.entityLayer.clear();
    this.aimLayer.clear();
    this.effectLayer.clear();
  }

  private updatePlayerCount() {
    if (this.isTornDown || !this.hud) return;
    this.hud.setPlayerCount(this.playersById.size);
  }

  /** Stops the match on screen and shows why. */
  private stopWithError(error: PlaySceneError, statusKey: string) {
    this.countdown.clear();
    this.clearArena();
    this.setSceneError(error);
    this.hud.setStatus(i18n.t(statusKey));
  }

  /** Called every frame: sends the attack, and the movement only when it changes. */
  update() {
    if (this.isTornDown) return;
    // The swing itself is played by "player:attack", once the server has accepted it.
    if (this.controls.attackPressed())
      socket.emit("attack");
    const input = this.controls.readMovement();
    if (input.moveX !== this.lastInput.moveX || input.moveY !== this.lastInput.moveY) {
      this.lastInput = input;
      socket.emit("input", input);
    }
    const aim = this.controls.readAim();
    if (aim.x !== this.lastAim.x || aim.y !== this.lastAim.y) {
      this.lastAim = aim;
      socket.emit("aim", aim);
    }

    if (this.chargingSlot === -1) {
      const heldSlot = this.controls.heldSpellSlot();
      if (heldSlot !== -1) {
        this.chargingSlot = heldSlot;
        socket.emit("spell:start", { slot: heldSlot });
      }
    }
    else if (!this.controls.isSpellButtonDown(this.chargingSlot)) {
      this.chargingSlot = -1;
      socket.emit("spell:release");
    }
  }
}
