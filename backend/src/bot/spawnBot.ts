import { BotClient } from "./BotClient.js";

export function spawnMatchBot(botToken: string, port: number, botName = "Bot"): BotClient {
  const serverUrl = `http://127.0.0.1:${port}`;
  return new BotClient({
    serverUrl,
    botToken,
    botName,
  });
}
