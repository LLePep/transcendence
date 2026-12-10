import { randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { COUNTDOWN_TICKS, MATCH_MAX_PLAYERS, MATCH_MIN_PLAYERS, ROUNDS_TO_WIN } from "./constants.js";
import { createMatch, forfeit, requestAttack, setInput, snapshotState, stepMatch } from "./match.js";
import { onMatchEnd } from "./onMatchEnd.js";
import { sanitizeInput } from "./input.js";
import type { MatchResult, MatchState, PlayerSeat } from "./types.js";

export class MatchManager {
    private queue: Socket[] = [];
    private matches = new Map<string, MatchState>();   // matchId → partie
    private playerMatch = new Map<string, string>();   // socket.id → matchId

    constructor(private io: Server, private onEnd: (result: MatchResult) => Promise<void> = onMatchEnd) {}

    private endMatch(match: MatchState): void {
        const room = "match:" + match.id;
        this.io.in(room).socketsLeave(room);
        for (const fighter of match.fighters.keys()) {
            this.playerMatch.delete(fighter);
        }
        this.matches.delete(match.id);
    }

    queueSize(): number {
        return this.queue.length;
    }
    matchOf(socketId: string): MatchState | undefined {
        const matchId = this.playerMatch.get(socketId);
        if (!matchId)
            return undefined;
        return this.matches.get(matchId);
    }
    isBusy(userId: string): boolean {
        if (this.queue.some((s) => s.data.user?.userId === userId))
            return true;
        for (const [socketId, matchId] of this.playerMatch) {
            const fighter = this.matches.get(matchId)?.fighters.get(socketId);
            if (fighter?.userId === userId)
                return true;
        }
        return false;
    }
    joinQueue(socket: Socket): void {
        if (this.queue.some((s) => s.id === socket.id))
            return;
        if (this.playerMatch.has(socket.id))
            return;
        if (socket.data.user && this.isBusy(socket.data.user.userId))
            return;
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
    startMatchFor(sockets: Socket[]): string {
        const newId = randomUUID();
        const seats: PlayerSeat[] = [];
        for (const socket of sockets) {
            const user = socket.data.user;
            const username = user?.username ?? "guest-" + socket.id.slice(0, 4); //WARNING Hardcoded word check for LUT later
            seats.push({
                id: socket.id,
                userId: user?.userId ?? null,
                username: username,
            });
        }
        const match = createMatch(newId, seats);
        this.matches.set(newId, match);
        const players = [];
        for (const f of match.fighters.values()) {
            players.push({ id: f.id, username: f.username, x: f.x, y: f.y });
        }
        for (const socket of sockets) {
            socket.join("match:" + newId); //WARNING Hardcoded word check for LUT later
            socket.emit("match:start", { matchId: newId, you: socket.id, players, countdownTicks: COUNTDOWN_TICKS, roundsToWin: ROUNDS_TO_WIN });
            this.playerMatch.set(socket.id, newId);
        }
        return newId;
    }
    handleInput(socketId: string, data: unknown): void {
        const match = this.matchOf(socketId);
        if (!match)
            return;
        setInput(match, socketId, sanitizeInput(data));
    }
    handleAttack(socketId: string): void {
        const match = this.matchOf(socketId);
        if (!match)
            return;
        requestAttack(match, socketId);
    }
    handleDisconnect(socketId: string): void {
        this.leaveQueue(socketId);
        const match = this.matchOf(socketId);
        if (!match)
            return;
        const room = "match:" + match.id;
        if (match.round === 1 && (match.phase === "waiting" || match.phase === "countdown")) {
            this.io.to(room).emit("match:cancelled", { reason: "player_left" });
            this.endMatch(match);
            return;
        }
        const event = forfeit(match, socketId);
        if (event) {
            this.io.to(room).emit("player:eliminated", event);
        }
        this.playerMatch.delete(socketId);
    }
    tick(): void {
        for (const match of this.matches.values()) {
            const room = "match:" + match.id;
            const events = stepMatch(match);
            for (const hit of events.hits) {
                this.io.to(room).emit("player:hit", hit);
            }
            for (const elim of events.eliminations) {
                this.io.to(room).emit("player:eliminated", elim);
            }
            if (events.roundEnd) {
                this.io.to(room).emit("round:end", events.roundEnd);
            }
            this.io.to(room).emit("state", snapshotState(match));
            if (events.result) {
                this.io.to(room).emit("match:end", { result: events.result });
                void this.onEnd(events.result).catch(console.error);
                this.endMatch(match);
            }
        }
    }
}
