import { prisma } from '../../infrastructure/database/prisma';
import { AppError } from '../../common/errors/app-error';
import { PlannerService, approvedBlocksSchema } from '../planner/planner.service';
import { toolRegistryService } from '../tools/tool-registry.service';
import { UsersService } from '../users/users.service';
import { formatTime } from '../../common/timezone';
import { z } from 'zod';

const EXPIRY_MS = 24 * 60 * 60_000;

export class ApprovalsService {
  static async listPending(userId: string) {
    await prisma.approvalRequest.updateMany({
      where: { userId, status: 'PENDING', createdAt: { lt: new Date(Date.now() - EXPIRY_MS) } },
      data: { status: 'EXPIRED', resolvedAt: new Date() },
    });
    return prisma.approvalRequest.findMany({
      where: { userId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  static async reject(userId: string, id: string) {
    await this.claim(userId, id, 'REJECTED');
    return { status: 'REJECTED' as const, message: 'Cancelled. Nothing was changed.' };
  }

  static async approve(userId: string, id: string, blocks?: z.infer<typeof approvedBlocksSchema>) {
    const approval = await this.claim(userId, id, 'APPROVED');
    try {
      if (approval.actionType === 'PLAN_COMMIT') {
        const result = await PlannerService.commitBlocks(userId, id, approval.payload as any, blocks);
        const { timezone } = await UsersService.getSettings(userId);
        const lines = result.blocks.map((b) => `- ${formatTime(b.startAt, timezone)}: ${b.title}`).join('\n');
        const personal = result.blocks.filter((b) => b.source === 'personal').length;
        const where =
          personal === result.blocks.length
            ? 'day'
            : result.keptHere
              ? 'day in Jarvis (LeadDesk does not allow adding to its calendar)'
              : personal
                ? 'day, with work blocks in your LeadDesk calendar'
                : 'LeadDesk calendar';
        return { status: 'APPROVED' as const, message: `Added to your ${where}:\n\n${lines}` };
      }
      const toolName = approval.actionType.replace(/^TOOL:/, '');
      const message = await toolRegistryService.runApproved(userId, toolName, approval.payload);
      return { status: 'APPROVED' as const, message };
    } catch (err) {
      // The action did not finish, so let the user try again.
      await prisma.approvalRequest.update({ where: { id }, data: { status: 'PENDING', resolvedAt: null } });
      throw err;
    }
  }

  /** Moves a request out of PENDING exactly once, so a double click cannot run it twice. */
  private static async claim(userId: string, id: string, status: 'APPROVED' | 'REJECTED') {
    const approval = await prisma.approvalRequest.findFirst({ where: { id, userId } });
    if (!approval) throw new AppError('NOT_FOUND', 'That request was not found.', 404);
    if (approval.status === 'PENDING' && approval.createdAt.getTime() < Date.now() - EXPIRY_MS) {
      throw new AppError('CONFLICT', 'That request has expired. Please ask again.', 409);
    }
    const claimed = await prisma.approvalRequest.updateMany({
      where: { id, userId, status: 'PENDING' },
      data: { status, resolvedAt: new Date() },
    });
    if (!claimed.count) {
      const latest = await prisma.approvalRequest.findUnique({ where: { id } });
      throw new AppError('CONFLICT', `That request is already ${(latest?.status ?? 'resolved').toLowerCase()}.`, 409);
    }
    return approval;
  }
}
