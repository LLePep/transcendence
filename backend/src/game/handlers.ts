import type { Socket } from "socket.io";
import type { MatchManager } from "./manager.js";

export function registerGameHandlers(socket: Socket, manager: MatchManager): void {
    manager.handleReconnect(socket);
    socket.on("queue:join", () => manager.joinQueue(socket));
    socket.on("queue:join_bot", (data: unknown) => manager.joinBotMatch(socket, data));
    socket.on("bot:join", (data: unknown) => manager.handleBotJoin(socket, data));
    socket.on("queue:leave", () => manager.leaveQueue(socket.id));
    socket.on("match:leave", () => manager.handleLeaveMatch(socket.id));
    socket.on("attack", () => manager.handleAttack(socket.id));
    socket.on("aim", (data: unknown) => manager.handleAim(socket.id, data));
    socket.on("input", (data: unknown) => manager.handleInput(socket.id, data));
    socket.on("spell:start", (data: unknown) => manager.handleSpellStart(socket.id, data));
    socket.on("spell:release", () => manager.handleSpellRelease(socket.id));
    socket.on("spell:cancel", () => manager.handleSpellCancel(socket.id));
    socket.on("disconnect", () => manager.handleDisconnect(socket.id));
    socket.on("loadout:set", (data: unknown) => manager.handleLoadout(socket, data));
}
