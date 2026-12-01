export const MESSAGE_MAX_LENGTH = 500;
export const HISTORY_LIMIT = 50;

export type ValidateResult = { ok: true; text: string } | { ok: false; reason: "empty" | "too_long" | "not_text" };

export function validateMessageText(raw: unknown): ValidateResult {
    if (typeof raw !== "string") {
        return { ok: false, reason: "not_text" };
    }
    const text = raw.trim();
    if (!text) {
        return { ok: false, reason: "empty" };
    }
    if (text.length > MESSAGE_MAX_LENGTH)
        return { ok: false, reason: "too_long" };
    return { ok: true, text: text };
}
