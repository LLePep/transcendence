export type ChatCommand =
    | { kind: "say"; text: string }
    | { kind: "pm"; to: string; text: string }
    | { kind: "block" | "unblock" | "invite" | "profile"; target: string }
    | { kind: "error"; reason: "empty" | "too_long" | "unknown_command" | "missing_target" | "missing_text" };

export function parseChatCommand(raw: string): ChatCommand {
    const input = raw.trim();
    if (input[0] !== '/') {
        return { kind: "say", text: input };
    }
    const com = input.split(/\s+/);
    const cmd = com[0].slice(1).toLowerCase();
    const target = com[1];
    switch (cmd) {
        case "pm": {
            if (!target) {
                return { kind: "error", reason: "missing_target" };
            }
            const pseudoBegin = input.indexOf(target, com[0].length);
            const text = input.slice(pseudoBegin + target.length).trim();
            if (!text) {
                return { kind: "error", reason: "missing_text" };
            }
            return { kind: "pm", to: target, text: text };
        }
        case "block":
        case "unblock":
        case "invite":
        case "profile":
            if (!target) {
                return { kind: "error", reason: "missing_target" };
            }
            return { kind: cmd, target: target };
        default:
            return { kind: "error", reason: "unknown_command" };
    }
}
