import { BotClient } from "./BotClient.js";
import { createBotBrain, type BotDifficulty } from "./bots.js";

export function spawnMatchBot(
  botToken: string,
  port: number,
  difficulty: BotDifficulty = "beginner",
  onFail?: () => void
): BotClient {
  const serverUrl = `http://127.0.0.1:${port}`;
  const { brain, botName, loadout } = createBotBrain(difficulty);
  return new BotClient({
    serverUrl,
    botToken,
    botName,
    loadout,
    brain,
    onFail,
  });
}
