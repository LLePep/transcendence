import {prisma} from '../db.js';

// Ids of all players in a block relation with userId, in both directions
export async function getBlockedUserIds(userId: string): Promise<string[]> {
    const rows = await prisma.friendship.findMany({
        where: {
            status: 'BLOCKED',
            OR: [{requesterId: userId}, {addresseeId: userId}],
        },
    });

    const ids: string[] = [];
    for (const row of rows) {
        if (row.requesterId === userId) {
            ids.push(row.addresseeId);
        } else {
            ids.push(row.requesterId);
        }
    }
    return ids;
}

export async function isBlockedBetween(userA: string, userB: string): Promise<boolean> {
    const count = await prisma.friendship.count({
        where: {
            status: 'BLOCKED',
            OR: [
                {requesterId: userA, addresseeId: userB},
                {requesterId: userB, addresseeId: userA},
            ],
        },
    });
    return count > 0;
}
