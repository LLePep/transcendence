export type ChatCommand =
    | { kind: "say"; text: string }
    | { kind: "pm"; to: string; text: string }
    | { kind: "block" | "unblock" | "invite" | "profile"; target: string }
    | { kind: "error"; reason: "empty" | "too_long" | "unknown_command" | "missing_target" | "missing_text" };

export function parseChatCommand(raw: string): ChatCommand {
    if (raw[0] !== '/') {
        return { kind: "say", text: raw };
    }
    const com = raw.split(/\s+/);
    const cmd = com[0].slice(1).toLowerCase();
    const target = com[1];
    switch (cmd) {
        case "pm":
            if (!target) {
                return { kind: "error", reason: "missing_target" };
            }
            if (com.length < 3) {
                return { kind: "error", reason: "missing_text" };
            }
            const pseudoBegin = raw.indexOf(target, com[0].length);
            const left = raw.slice(pseudoBegin + target.length);
            const text = left.trimStart();
            return { kind: "pm", to: com[1], text: text };
        case "block":
            if (!target) {
                return { kind: "error", reason: "missing_target" };
            }
            return { kind: "block", target: com[1] };
        case "unblock":
            if (!target) {
                return { kind: "error", reason: "missing_target" };
            }
            return { kind: "unblock", target: com[1] };
        case "invite":
            if (!target) {
                return { kind: "error", reason: "missing_target" };
            }
            return { kind: "invite", target: com[1] };
        case "profile":
            if (!target) {
                return { kind: "error", reason: "missing_target" };
            }
            return { kind: "profile", target: com[1] };
        default:
            return { kind: "error", reason: "unknown_command" };
    }
}
