import { io, type Socket } from "socket.io-client";
import { getStoredToken } from "../services/apiClient";

// Without a URL, socket.io-client connects to the same origin as the page,
// on the /socket.io/ path:
//   - prod: https://localhost/socket.io/ → nginx → backend:3000
//   - dev:  http://localhost:5173/socket.io/ → Vite proxy → localhost:3000
// It switches to wss:// on its own when the page is served over https://.
export const socket: Socket = io({
  autoConnect: false,
  auth: (cb) => cb({ token: getStoredToken() }),
});
