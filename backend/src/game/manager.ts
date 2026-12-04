import { randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { MATCH_MAX_PLAYERS, MATCH_MIN_PLAYERS } from "./constants.js";
import { createMatch, forfeit, requestAttack, setInput } from "./match.js";
import { sanitizeInput } from "./input.js";
import type { MatchState, PlayerSeat } from "./types.js";

export class MatchManager {
    private queue: Socket[] = [];
    private matches = new Map<string, MatchState>();   // matchId → partie
    private playerMatch = new Map<string, string>();   // socket.id → matchId

    constructor(private io: Server) {}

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
        if (this.queue.length < MATCH_MIN_PLAYERS)
            return;
        this.startMatchFor(this.queue.splice(0, MATCH_MAX_PLAYERS));
    }
    leaveQueue(socketId: string): void {
        this.queue = this.queue.filter((s) => s.id !== socketId);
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
        this.matches.set(newId, createMatch(newId, seats));
        for (const socket of sockets) {
            socket.join("match:" + newId); //WARNING Hardcoded word check for LUT later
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
        for (const match of this.matches.values()) {
            for (const fighter of match.fighters.values()) {
                if (fighter.id === socketId) {
                    forfeit(match, socketId);
                    this.playerMatch.delete(socketId);
                }
            }
        }
    }
}
