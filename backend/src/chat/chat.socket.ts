import type {Server, Socket} from 'socket.io';

// Creates the /chat namespace
export const registerChat = (io: Server): void => {
    const chat = io.of('/chat');

    chat.on('connection', (socket: Socket): void => {
        console.log(`[Chat] connected socket ${socket.id}`);

        socket.on('disconnect', (reason: string): void => {
            console.log(`[Chat] disconnected socket ${socket.id}, reason: ${reason}`);
        });
    });
};
