import { randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { COUNTDOWN_TICKS, MATCH_MAX_PLAYERS, MATCH_MIN_PLAYERS, RECONNECT_GRACE_TICKS } from "./constants.js";
import {
    createMatch,
    forfeit,
    matchInfo,
    requestAttack,
    setAim,
    setInput,
    snapshotClock,
    snapshotEntities,
    snapshotState,
    stepMatch,
} from "./match.js";
import { onMatchEnd } from "./onMatchEnd.js";
import { sanitizeAim, sanitizeInput, sanitizeLoadout, sanitizeSlot } from "./input.js";
import { DEFAULT_LOADOUT } from "./spells/catalog.js";
import { requestSpellCancel, requestSpellRelease, requestSpellStart } from "./spells/channel.js";
import type { MatchResult, MatchState, PlayerSeat } from "./types.js";
import { sanitizeBotDifficulty } from "../bot/bots.js";
import type { BotClient } from "../bot/BotClient.js";
import { spawnMatchBot } from "../bot/spawnBot.js";

export class MatchManager {
    private queue: Socket[] = [];
    private pendingBotSlots = new Map<string, { socket: Socket; timeout: NodeJS.Timeout; bot?: BotClient }>();
    private matches = new Map<string, MatchState>();   // matchId → partie
    private playerMatch = new Map<string, string>();   // playerId → matchId
    private players = new Map<string, string>();       // socket.id → playerId
    private grace = new Map<string, number>();         // playerId → ticks left
    private loadouts = new Map<string, string[]>();    // playerId (account id, or socket id for a guest) → chosen spells
    private readonly botPort = Number(process.env.BACKEND_PORT || process.env.PORT) || 3000;

    constructor(
        private io: Server,
        private onEnd: (result: MatchResult) => Promise<void> = onMatchEnd,
        private onBotCancel?: (socket: Socket) => void
    ) {}

    private endMatch(match: MatchState): void {
        const room = "match:" + match.id;
        this.io.in(room).socketsLeave(room);
        for (const [socketId, playerId] of this.players) {
            if (match.fighters.has(playerId) && this.playerMatch.get(playerId) === match.id)
                this.players.delete(socketId);
        }
        for (const fighter of match.fighters.keys()) {
            if (this.playerMatch.get(fighter) === match.id) {
                this.playerMatch.delete(fighter);
                this.grace.delete(fighter);
            }
        }
        this.matches.delete(match.id);
    }

    // The loadout this player will get in his next match: a copy of the chosen one, or of DEFAULT_LOADOUT.
    loadoutOf(playerId: string): string[] {
        const ret = this.loadouts.get(playerId);
        if (ret === undefined) {
            return [...DEFAULT_LOADOUT];
        }
        return [...ret];
    }
    // loadout:set: keeps a valid loadout for the next match, then tells the socket which loadout is now in force.
    handleLoadout(socket: Socket, data: unknown): void {
        const user = socket.data.user;
        const playerId = user?.userId ?? socket.id;
        const loadout = sanitizeLoadout(data);
        if (loadout !== null) {
            this.loadouts.set(playerId, loadout);
        }
        socket.emit("loadout:current", { spells: this.loadoutOf(playerId) });
    }
    queueSize(): number {
        return this.queue.length;
    }
    matchOf(socketId: string): MatchState | undefined {
        const playerId = this.players.get(socketId);
        if (!playerId)
            return undefined;
        const matchId = this.playerMatch.get(playerId);
        if (!matchId)
            return undefined;
        return this.matches.get(matchId);
    }
    isBusy(userId: string): boolean {
        if (this.queue.some((s) => s.data.user?.userId === userId))
            return true;
        for (const pending of this.pendingBotSlots.values()) {
            if (pending.socket.data.user?.userId === userId)
                return true;
        }
        return this.playerMatch.has(userId);
    }
    isInQueue(socketId: string): boolean {
        return this.queue.some((s) => s.id === socketId);
    }
    hasPendingBot(socketId: string): boolean {
        for (const pending of this.pendingBotSlots.values()) {
            if (pending.socket.id === socketId)
                return true;
        }
        return false;
    }
    hasPendingBotToken(token: string): boolean {
        return this.pendingBotSlots.has(token);
    }
    joinQueue(socket: Socket): void {
        if (this.queue.some((s) => s.id === socket.id))
            return;
        if (this.players.has(socket.id))
            return;
        if (this.hasPendingBot(socket.id))
            return;
        if (socket.data.user && this.isBusy(socket.data.user.userId)) {
            socket.emit("queue:error", { code: "already_in_game" });
            return;
        }
        this.queue.push(socket);
        socket.emit("queue:joined", { size: this.queue.length });
        if (this.queue.length < MATCH_MIN_PLAYERS)
            return;
        this.startMatchFor(this.queue.splice(0, MATCH_MAX_PLAYERS));
    }
    leaveQueue(socketId: string): void {
        const socket = this.queue.find((s) => s.id === socketId);
        if (!socket)
            return;
        this.queue = this.queue.filter((s) => s.id !== socketId);
        socket.emit("queue:left", { size: this.queue.length });
    }
    private cancelPendingBot(botToken: string, reason: string): void {
        const pending = this.pendingBotSlots.get(botToken);
        if (!pending)
            return;
        clearTimeout(pending.timeout);
        this.pendingBotSlots.delete(botToken);
        pending.bot?.disconnect();
        if (pending.socket.connected) {
            pending.socket.emit("match:cancelled", { reason });
            this.onBotCancel?.(pending.socket);
        }
    }
    joinBotMatch(socket: Socket, data?: unknown): void {
        if (this.queue.some((s) => s.id === socket.id))
            return;
        if (this.players.has(socket.id))
            return;
        if (socket.data.user && this.isBusy(socket.data.user.userId)) {
            socket.emit("queue:error", { code: "already_in_game" });
            return;
        }
        for (const pending of this.pendingBotSlots.values()) {
            if (pending.socket.id === socket.id)
                return;
        }
        const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
        const difficulty = sanitizeBotDifficulty(d.difficulty);
        const botToken = randomUUID();
        const timeout = setTimeout(() => {
            this.cancelPendingBot(botToken, "bot_timeout");
        }, 5000);
        const entry: { socket: Socket; timeout: NodeJS.Timeout; bot?: BotClient } = { socket, timeout };
        this.pendingBotSlots.set(botToken, entry);
        socket.emit("queue:joined", { size: 1, mode: "ai", difficulty });
        try {
            entry.bot = spawnMatchBot(botToken, this.botPort, difficulty, () => {
                this.cancelPendingBot(botToken, "bot_unavailable");
            });
        } catch (error) {
            console.error("[MatchManager] Failed to spawn bot:", error);
            this.cancelPendingBot(botToken, "bot_unavailable");
        }
    }
    handleBotJoin(botSocket: Socket, data: unknown): void {
        if (botSocket.data.isBot !== true || this.players.has(botSocket.id)) {
            botSocket.disconnect();
            return;
        }
        const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
        const token = typeof d.token === "string" ? d.token : null;
        const authToken = typeof botSocket.handshake.auth?.botToken === "string" ? botSocket.handshake.auth.botToken : null;
        if (!token || !authToken || authToken !== token) {
            botSocket.disconnect();
            return;
        }
        const pending = this.pendingBotSlots.get(token);
        if (!pending) {
            botSocket.disconnect();
            return;
        }
        clearTimeout(pending.timeout);
        this.pendingBotSlots.delete(token);

        const humanSocket = pending.socket;
        if (!humanSocket.connected || this.players.has(humanSocket.id)) {
            botSocket.disconnect();
            return;
        }
        if (humanSocket.data.user && this.isBusy(humanSocket.data.user.userId)) {
            botSocket.disconnect();
            if (humanSocket.connected) {
                humanSocket.emit("queue:error", { code: "already_in_game" });
                this.onBotCancel?.(humanSocket);
            }
            return;
        }
        this.startMatchFor([humanSocket, botSocket]);
    }
    startMatchFor(sockets: Socket[]): string {
        const newId = randomUUID();
        const seats: PlayerSeat[] = [];
        for (const socket of sockets) {
            const user = socket.data.user;
            const botName = typeof socket.handshake.auth?.botName === "string" ? socket.handshake.auth.botName : null;
            const username = user?.username ?? botName ?? "guest-" + socket.id.slice(0, 4); //WARNING Hardcoded word check for LUT later
            seats.push({
                id: user?.userId ?? socket.id,
                userId: user?.userId ?? null,
                username: username,
                loadout: this.loadoutOf(user?.userId ?? socket.id),
                isBot: Boolean(socket.data.isBot),
            });
        }
        const match = createMatch(newId, seats);
        this.matches.set(newId, match);
        const players = [];
        for (const f of match.fighters.values()) {
            players.push({ id: f.id, username: f.username, x: f.x, y: f.y });
        }
        for (let i = 0; i < sockets.length; i++) {
            const socket = sockets[i];
            const playerId = seats[i].id;
            socket.join("match:" + newId); //WARNING Hardcoded word check for LUT later
            socket.emit("match:start", { matchId: newId, gameMode: match.gameMode, you: playerId, players, countdownTicks: COUNTDOWN_TICKS, roundsToWin: match.roundsToWin, ...matchInfo(match, playerId) });
            this.players.set(socket.id, playerId);
            this.playerMatch.set(playerId, newId);
        }
        return newId;
    }
    handleInput(socketId: string, data: unknown): void {
        const match = this.matchOf(socketId);
        if (!match)
            return;
        setInput(match, this.players.get(socketId)!, sanitizeInput(data));
    }
    handleAim(socketId: string, data: unknown): void {
        const match = this.matchOf(socketId);
        if (!match)
            return;
        const point = sanitizeAim(data);
        if (!point)
            return;
        setAim(match, this.players.get(socketId)!, point);
    }
    handleAttack(socketId: string): void {
        const match = this.matchOf(socketId);
        if (!match)
            return;
        requestAttack(match, this.players.get(socketId)!);
    }
    handleSpellStart(socketId: string, data: unknown): void {
        const match = this.matchOf(socketId);
        if (!match)
            return;
        const slot = sanitizeSlot(data);
        if (slot === null)
            return;
        requestSpellStart(match, this.players.get(socketId)!, slot);
    }
    handleSpellRelease(socketId: string): void {
        const match = this.matchOf(socketId);
        if (!match)
            return;
        requestSpellRelease(match, this.players.get(socketId)!);
    }
    handleSpellCancel(socketId: string): void {
        const match = this.matchOf(socketId);
        if (!match)
            return;
        requestSpellCancel(match, this.players.get(socketId)!);
    }
    private leaveOrDisconnect(socketId: string, allowGrace: boolean): void {
        this.leaveQueue(socketId);
        for (const [token, pending] of this.pendingBotSlots) {
            if (pending.socket.id === socketId) {
                clearTimeout(pending.timeout);
                this.pendingBotSlots.delete(token);
                pending.bot?.disconnect();
            }
        }
        const match = this.matchOf(socketId);
        if (!match)
            return;
        const playerId = this.players.get(socketId)!;
        const room = "match:" + match.id;
        if (match.round === 1 && (match.phase === "waiting" || match.phase === "countdown")) {
            this.io.to(room).emit("match:cancelled", { reason: "player_left" });
            this.endMatch(match);
            return;
        }
        this.players.delete(socketId);
        this.grace.delete(playerId);
        this.io.in(socketId).socketsLeave(room);
        if (allowGrace && match.gameMode !== "AI" && match.fighters.get(playerId)?.userId) {
            setInput(match, playerId, { moveX: 0, moveY: 0 });
            this.grace.set(playerId, RECONNECT_GRACE_TICKS);
            this.io.to(room).emit("player:disconnected", { playerId, graceTicks: RECONNECT_GRACE_TICKS });
            return;
        }
        const event = forfeit(match, playerId);
        if (event) {
            this.io.to(room).emit("player:eliminated", event);
        }
        this.playerMatch.delete(playerId);
    }
    handleLeaveMatch(socketId: string): void {
        this.leaveOrDisconnect(socketId, false);
    }
    handleDisconnect(socketId: string): void {
        this.loadouts.delete(socketId);
        this.leaveOrDisconnect(socketId, true);
    }
    handleReconnect(socket: Socket): boolean {
        const userId = socket.data.user?.userId;
        if (!userId || !this.grace.has(userId))
            return false;
        const match = this.matches.get(this.playerMatch.get(userId)!)!;
        const room = "match:" + match.id;
        this.grace.delete(userId);
        this.players.set(socket.id, userId);
        socket.join(room);
        this.io.to(room).emit("player:reconnected", { playerId: userId });
        const players = [];
        for (const f of match.fighters.values()) {
            players.push({ id: f.id, username: f.username, x: f.x, y: f.y });
        }
        const countdownTicks = match.phase === "countdown" ? match.countdownLeft : 0;
        socket.emit("match:resume", { matchId: match.id, gameMode: match.gameMode, you: userId, players, countdownTicks, roundsToWin: match.roundsToWin, roundWins: match.roundWins, ...matchInfo(match, userId) });
        return true;
    }
    tick(): void {
        for (const [playerId, left] of this.grace) {
            if (left > 1) {
                this.grace.set(playerId, left - 1);
                continue;
            }
            this.grace.delete(playerId);
            const match = this.matches.get(this.playerMatch.get(playerId)!)!;
            const event = forfeit(match, playerId);
            if (event) {
                this.io.to("match:" + match.id).emit("player:eliminated", event);
            }
            this.playerMatch.delete(playerId);
        }
        for (const match of this.matches.values()) {
            const room = "match:" + match.id;
            const events = stepMatch(match);
            this.io.to(room).emit("match:clock", snapshotClock(match));
            for (const attack of events.attacks) {
                this.io.to(room).emit("player:attack", attack);
            }
            for (const hit of events.hits) {
                this.io.to(room).emit("player:hit", hit);
            }
            for (const elim of events.eliminations) {
                this.io.to(room).emit("player:eliminated", elim);
            }
            if (events.roundEnd) {
                this.io.to(room).emit("round:end", events.roundEnd);
            }
            if (events.roundStart) {
                this.io.to(room).emit("round:start", events.roundStart);
            }
            for (const cancel of events.cancels) {
                this.io.to(room).emit("spell:cancel", cancel);
            }
            for (const cast of events.casts) {
                this.io.to(room).emit("spell:cast", cast);
            }
            this.io.to(room).emit("state", snapshotState(match));
            this.io.to(room).emit("entities", snapshotEntities(match));
            if (events.result) {
                this.io.to(room).emit("match:end", { result: events.result });
                void this.onEnd(events.result).catch(console.error);
                this.endMatch(match);
            }
        }
    }
}
