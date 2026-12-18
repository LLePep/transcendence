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

export async function blockUser(blockerId: string, targetId: string): Promise<boolean> {
    const existing = await prisma.friendship.findUnique({
        where: {requesterId_addresseeId: {requesterId: blockerId, addresseeId: targetId}},
    });
    if (existing && existing.status === 'BLOCKED') {
        return false;
    }

    await prisma.$transaction([
        prisma.friendship.deleteMany({
            where: {
                status: {not: 'BLOCKED'},
                OR: [
                    {requesterId: blockerId, addresseeId: targetId},
                    {requesterId: targetId, addresseeId: blockerId},
                ],
            },
        }),
        prisma.friendship.create({
            data: {requesterId: blockerId, addresseeId: targetId, status: 'BLOCKED'},
        }),
    ]);
    return true;
}

export async function unblockUser(blockerId: string, targetId: string): Promise<boolean> {
    const result = await prisma.friendship.deleteMany({
        where: {requesterId: blockerId, addresseeId: targetId, status: 'BLOCKED'},
    });
    return result.count > 0;
}
