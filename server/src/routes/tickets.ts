import { Router } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  environments,
  projectMembers,
  projects,
  ticketActivityLogs,
  ticketComments,
  tickets,
  users,
} from '../db/schema.js';
import { requireAuth, requireProjectAccess } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const ticketsRouter = Router({ mergeParams: true });

ticketsRouter.use(requireAuth, requireProjectAccess);

const testStepSchema = z.object({
  order: z.number().int().positive(),
  action: z.string().trim().min(1).max(1000),
  expected: z.string().trim().max(1000).default(''),
});

const severityEnum = z.enum(['Critical', 'Major', 'Medium', 'Low']);
const priorityEnum = z.enum(['Urgent (P0)', 'High (P1)', 'Medium (P2)', 'Low (P3)']);
const typeEnum = z.enum(['Bug', 'Test Case']);

const createTicketSchema = z.object({
  type: typeEnum,
  title: z.string().trim().min(2).max(240),
  description: z.string().trim().max(5000).optional().default(''),
  preconditions: z.string().trim().max(3000).optional().default(''),
  testSteps: z.array(testStepSchema).optional().default([]),
  testData: z.string().trim().max(3000).optional().default(''),
  expectedResult: z.string().trim().max(3000).optional().default(''),
  actualResult: z.string().trim().max(3000).optional().default(''),
  environmentId: z.number().int().positive().optional(),
  severity: severityEnum.optional().default('Medium'),
  priority: priorityEnum.optional().default('Medium (P2)'),
  assigneeId: z.number().int().positive().nullable().optional(),
});

const updateTicketSchema = z.object({
  title: z.string().trim().min(2).max(240).optional(),
  type: typeEnum.optional(),
  description: z.string().trim().max(5000).optional(),
  preconditions: z.string().trim().max(3000).optional(),
  testSteps: z.array(testStepSchema).optional(),
  testData: z.string().trim().max(3000).optional(),
  expectedResult: z.string().trim().max(3000).optional(),
  actualResult: z.string().trim().max(3000).optional(),
  environmentId: z.number().int().positive().optional(),
  severity: severityEnum.optional(),
  priority: priorityEnum.optional(),
  assigneeId: z.number().int().positive().nullable().optional(),
});

const moveTicketSchema = z.object({
  environmentId: z.number().int().positive(),
  boardPosition: z.number().int().min(0).optional(),
  comment: z.string().trim().max(3000).optional(),
});

const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

function parseId(params: Record<string, string | string[] | undefined>, key: string): number {
  const raw = params[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(`Invalid ${key}`, 400);
  }
  return id;
}

async function validateAssignee(projectId: number, assigneeId: number | null | undefined) {
  if (assigneeId === undefined || assigneeId === null) return null;

  const [row] = await db
    .select({
      id: users.id,
      role: users.role,
      isActive: users.isActive,
      isMember: projectMembers.id,
    })
    .from(users)
    .leftJoin(
      projectMembers,
      and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, projectId))
    )
    .where(eq(users.id, assigneeId))
    .limit(1);

  if (!row || !row.isActive) {
    throw new AppError('Assignee user not found or inactive', 400);
  }
  if (row.role !== 'DEV' && row.role !== 'QA') {
    throw new AppError('Assignee must have DEV or QA role', 400);
  }
  if (!row.isMember) {
    throw new AppError('Assignee must be a member of this project', 400);
  }

  return row.id;
}

async function logActivity(params: {
  ticketId: number;
  actorId: number;
  action: string;
  fieldName?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
}) {
  await db.insert(ticketActivityLogs).values({
    ticketId: params.ticketId,
    actorId: params.actorId,
    action: params.action,
    fieldName: params.fieldName ?? null,
    oldValue: params.oldValue ?? null,
    newValue: params.newValue ?? null,
  });
}

ticketsRouter.get('/', async (req, res, next) => {
  try {
    const projectId = parseId(req.params, 'projectId');
    const {
      q,
      environmentId,
      severity,
      priority,
      type,
      assigneeId,
      assignedToMe,
      sortBy = 'createdAt',
      sortDir = 'desc',
      page = '1',
      pageSize = '25',
    } = req.query as Record<string, string | undefined>;

    const conditions = [eq(tickets.projectId, projectId)];

    if (environmentId) {
      const envNum = Number(environmentId);
      if (Number.isInteger(envNum) && envNum > 0) {
        conditions.push(eq(tickets.environmentId, envNum));
      }
    }
    if (severity && severityEnum.safeParse(severity).success) {
      conditions.push(eq(tickets.severity, severity as z.infer<typeof severityEnum>));
    }
    if (priority && priorityEnum.safeParse(priority).success) {
      conditions.push(eq(tickets.priority, priority as z.infer<typeof priorityEnum>));
    }
    if (type && typeEnum.safeParse(type).success) {
      conditions.push(eq(tickets.type, type as z.infer<typeof typeEnum>));
    }
    if (assignedToMe === 'true') {
      conditions.push(eq(tickets.assigneeId, req.auth!.userId));
    } else if (assigneeId) {
      const assNum = Number(assigneeId);
      if (Number.isInteger(assNum) && assNum > 0) {
        conditions.push(eq(tickets.assigneeId, assNum));
      }
    }
    if (q && q.trim()) {
      const term = `%${q.trim()}%`;
      conditions.push(
        or(ilike(tickets.title, term), ilike(tickets.testCaseKey, term), ilike(tickets.description, term))!
      );
    }

    const orderCol =
      sortBy === 'boardPosition'
        ? tickets.boardPosition
        : sortBy === 'severity'
          ? tickets.severity
          : sortBy === 'priority'
            ? tickets.priority
            : sortBy === 'testCaseKey'
              ? tickets.testCaseKey
              : tickets.createdAt;

    const dirFn = sortDir === 'asc' ? asc : desc;
    const pageNum = Math.max(1, Number(page) || 1);
    const sizeNum = Math.min(200, Math.max(1, Number(pageSize) || 25));
    const offset = (pageNum - 1) * sizeNum;

    const whereClause = and(...conditions);

    const [countRow] = await db
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(tickets)
      .where(whereClause);

    const rows = await db
      .select({
        id: tickets.id,
        projectId: tickets.projectId,
        testCaseKey: tickets.testCaseKey,
        type: tickets.type,
        title: tickets.title,
        description: tickets.description,
        preconditions: tickets.preconditions,
        testSteps: tickets.testSteps,
        testData: tickets.testData,
        expectedResult: tickets.expectedResult,
        actualResult: tickets.actualResult,
        environmentId: tickets.environmentId,
        environmentName: environments.name,
        environmentColor: environments.color,
        isReopenStatus: environments.isReopenStatus,
        isClosedStatus: environments.isClosedStatus,
        severity: tickets.severity,
        priority: tickets.priority,
        assigneeId: tickets.assigneeId,
        assigneeName: users.name,
        assigneeActive: users.isActive,
        reporterId: tickets.reporterId,
        reopenCount: tickets.reopenCount,
        boardPosition: tickets.boardPosition,
        createdAt: tickets.createdAt,
        updatedAt: tickets.updatedAt,
        commentCount: sql<number>`(SELECT COUNT(*)::int FROM ticket_comments tc WHERE tc.ticket_id = ${tickets.id})`,
      })
      .from(tickets)
      .innerJoin(environments, eq(tickets.environmentId, environments.id))
      .leftJoin(users, eq(tickets.assigneeId, users.id))
      .where(whereClause)
      .orderBy(dirFn(orderCol), asc(tickets.id))
      .limit(sizeNum)
      .offset(offset);

    res.json({
      tickets: rows,
      pagination: {
        page: pageNum,
        pageSize: sizeNum,
        total: Number(countRow?.total ?? 0),
      },
    });
  } catch (err) {
    next(err);
  }
});

ticketsRouter.post('/', async (req, res, next) => {
  try {
    const projectId = parseId(req.params, 'projectId');
    const parsed = createTicketSchema.parse(req.body);
    const validAssigneeId = await validateAssignee(projectId, parsed.assigneeId);

    const projectEnvs = await db
      .select()
      .from(environments)
      .where(eq(environments.projectId, projectId))
      .orderBy(asc(environments.position), asc(environments.id));

    if (projectEnvs.length === 0) {
      throw new AppError('Project has no environments configured', 400);
    }

    const targetEnvId = parsed.environmentId ?? projectEnvs[0].id;
    const targetEnv = projectEnvs.find((e) => e.id === targetEnvId);
    if (!targetEnv) {
      throw new AppError('Environment does not belong to this project', 400);
    }

    // Atomic sequential key generation via projects.ticket_counter
    const [updatedProject] = await db
      .update(projects)
      .set({
        ticketCounter: sql`${projects.ticketCounter} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, projectId))
      .returning({ projectKey: projects.projectKey, ticketCounter: projects.ticketCounter });

    if (!updatedProject) {
      throw new AppError('Project not found', 404);
    }

    const testCaseKey = `${updatedProject.projectKey}-${String(updatedProject.ticketCounter).padStart(3, '0')}`;

    const [created] = await db
      .insert(tickets)
      .values({
        projectId,
        testCaseKey,
        type: parsed.type,
        title: parsed.title,
        description: parsed.description,
        preconditions: parsed.preconditions,
        testSteps: parsed.testSteps,
        testData: parsed.testData,
        expectedResult: parsed.expectedResult,
        actualResult: parsed.actualResult,
        environmentId: targetEnv.id,
        severity: parsed.severity,
        priority: parsed.priority,
        assigneeId: validAssigneeId,
        reporterId: req.auth!.userId,
        reopenCount: targetEnv.isReopenStatus ? 1 : 0,
        boardPosition: 0,
      })
      .returning();

    await logActivity({
      ticketId: created.id,
      actorId: req.auth!.userId,
      action: 'CREATED',
      fieldName: 'environment',
      oldValue: null,
      newValue: targetEnv.name,
    });

    res.status(201).json({ ticket: created });
  } catch (err) {
    next(err);
  }
});

ticketsRouter.get('/:ticketId', async (req, res, next) => {
  try {
    const projectId = parseId(req.params, 'projectId');
    const ticketId = parseId(req.params, 'ticketId');

    const [ticket] = await db
      .select()
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.projectId, projectId)))
      .limit(1);

    if (!ticket) {
      throw new AppError('Ticket not found', 404);
    }

    res.json({ ticket });
  } catch (err) {
    next(err);
  }
});

ticketsRouter.patch('/:ticketId', async (req, res, next) => {
  try {
    const projectId = parseId(req.params, 'projectId');
    const ticketId = parseId(req.params, 'ticketId');
    const parsed = updateTicketSchema.parse(req.body);

    const [existing] = await db
      .select()
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.projectId, projectId)))
      .limit(1);

    if (!existing) {
      throw new AppError('Ticket not found', 404);
    }

    let nextAssigneeId = existing.assigneeId;
    if (parsed.assigneeId !== undefined) {
      nextAssigneeId = await validateAssignee(projectId, parsed.assigneeId);
    }

    let nextEnvId = existing.environmentId;
    let nextEnvName: string | null = null;
    let nextEnvIsReopen = false;

    if (parsed.environmentId !== undefined && parsed.environmentId !== existing.environmentId) {
      const [envRow] = await db
        .select()
        .from(environments)
        .where(and(eq(environments.id, parsed.environmentId), eq(environments.projectId, projectId)))
        .limit(1);

      if (!envRow) {
        throw new AppError('Environment does not belong to this project', 400);
      }
      nextEnvId = envRow.id;
      nextEnvName = envRow.name;
      nextEnvIsReopen = envRow.isReopenStatus;
    }

    const nextReopenCount = nextEnvIsReopen ? existing.reopenCount + 1 : existing.reopenCount;

    const [updated] = await db
      .update(tickets)
      .set({
        title: parsed.title ?? existing.title,
        type: parsed.type ?? existing.type,
        description: parsed.description ?? existing.description,
        preconditions: parsed.preconditions ?? existing.preconditions,
        testSteps: parsed.testSteps ?? existing.testSteps,
        testData: parsed.testData ?? existing.testData,
        expectedResult: parsed.expectedResult ?? existing.expectedResult,
        actualResult: parsed.actualResult ?? existing.actualResult,
        environmentId: nextEnvId,
        severity: parsed.severity ?? existing.severity,
        priority: parsed.priority ?? existing.priority,
        assigneeId: nextAssigneeId,
        reopenCount: nextReopenCount,
        updatedAt: new Date(),
      })
      .where(eq(tickets.id, ticketId))
      .returning();

    const actorId = req.auth!.userId;
    if (nextEnvName !== null) {
      const [oldEnv] = await db.select().from(environments).where(eq(environments.id, existing.environmentId));
      await logActivity({
        ticketId,
        actorId,
        action: 'STATUS_CHANGED',
        fieldName: 'environment',
        oldValue: oldEnv?.name ?? String(existing.environmentId),
        newValue: nextEnvName,
      });
    }
    if (nextAssigneeId !== existing.assigneeId) {
      await logActivity({
        ticketId,
        actorId,
        action: 'ASSIGNEE_CHANGED',
        fieldName: 'assignee_id',
        oldValue: existing.assigneeId ? String(existing.assigneeId) : 'Unassigned',
        newValue: nextAssigneeId ? String(nextAssigneeId) : 'Unassigned',
      });
    }
    if (parsed.severity && parsed.severity !== existing.severity) {
      await logActivity({
        ticketId,
        actorId,
        action: 'SEVERITY_CHANGED',
        fieldName: 'severity',
        oldValue: existing.severity,
        newValue: parsed.severity,
      });
    }
    if (parsed.priority && parsed.priority !== existing.priority) {
      await logActivity({
        ticketId,
        actorId,
        action: 'PRIORITY_CHANGED',
        fieldName: 'priority',
        oldValue: existing.priority,
        newValue: parsed.priority,
      });
    }

    res.json({ ticket: updated });
  } catch (err) {
    next(err);
  }
});

ticketsRouter.patch('/:ticketId/move', async (req, res, next) => {
  try {
    const projectId = parseId(req.params, 'projectId');
    const ticketId = parseId(req.params, 'ticketId');
    const parsed = moveTicketSchema.parse(req.body);

    const [existing] = await db
      .select()
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.projectId, projectId)))
      .limit(1);

    if (!existing) {
      throw new AppError('Ticket not found', 404);
    }

    const [targetEnv] = await db
      .select()
      .from(environments)
      .where(and(eq(environments.id, parsed.environmentId), eq(environments.projectId, projectId)))
      .limit(1);

    if (!targetEnv) {
      throw new AppError('Target environment does not belong to this project', 400);
    }

    const isEnvChange = targetEnv.id !== existing.environmentId;
    const nextReopenCount =
      isEnvChange && targetEnv.isReopenStatus ? existing.reopenCount + 1 : existing.reopenCount;

    const [updated] = await db
      .update(tickets)
      .set({
        environmentId: targetEnv.id,
        boardPosition: parsed.boardPosition ?? existing.boardPosition,
        reopenCount: nextReopenCount,
        updatedAt: new Date(),
      })
      .where(eq(tickets.id, ticketId))
      .returning();

    if (isEnvChange) {
      const [oldEnv] = await db.select().from(environments).where(eq(environments.id, existing.environmentId));
      await logActivity({
        ticketId,
        actorId: req.auth!.userId,
        action: targetEnv.isReopenStatus ? 'REOPENED' : 'STATUS_CHANGED',
        fieldName: 'environment',
        oldValue: oldEnv?.name ?? String(existing.environmentId),
        newValue: targetEnv.name,
      });
    }

    if (parsed.comment && parsed.comment.trim()) {
      await db.insert(ticketComments).values({
        ticketId,
        authorId: req.auth!.userId,
        body: parsed.comment.trim(),
      });
    }

    res.json({ ticket: updated });
  } catch (err) {
    next(err);
  }
});

ticketsRouter.delete('/:ticketId', async (req, res, next) => {
  try {
    const projectId = parseId(req.params, 'projectId');
    const ticketId = parseId(req.params, 'ticketId');

    const [existing] = await db
      .select()
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.projectId, projectId)))
      .limit(1);

    if (!existing) {
      throw new AppError('Ticket not found', 404);
    }

    if (req.auth!.role !== 'ADMIN' && existing.reporterId !== req.auth!.userId) {
      throw new AppError('Only Admin or Reporter can delete this ticket', 403);
    }

    await db.delete(tickets).where(eq(tickets.id, ticketId));
    res.json({ message: 'Ticket deleted' });
  } catch (err) {
    next(err);
  }
});

ticketsRouter.get('/:ticketId/comments', async (req, res, next) => {
  try {
    const projectId = parseId(req.params, 'projectId');
    const ticketId = parseId(req.params, 'ticketId');

    const [ticket] = await db
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.projectId, projectId)))
      .limit(1);

    if (!ticket) {
      throw new AppError('Ticket not found', 404);
    }

    const rows = await db
      .select({
        id: ticketComments.id,
        body: ticketComments.body,
        createdAt: ticketComments.createdAt,
        updatedAt: ticketComments.updatedAt,
        authorId: users.id,
        authorName: users.name,
        authorRole: users.role,
        authorActive: users.isActive,
      })
      .from(ticketComments)
      .innerJoin(users, eq(ticketComments.authorId, users.id))
      .where(eq(ticketComments.ticketId, ticketId))
      .orderBy(asc(ticketComments.createdAt));

    res.json({
      comments: rows.map((r) => ({
        id: r.id,
        body: r.body,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        author: {
          id: r.authorId,
          name: r.authorActive ? r.authorName : 'Inactive User',
          role: r.authorRole,
          isActive: r.authorActive,
        },
      })),
    });
  } catch (err) {
    next(err);
  }
});

ticketsRouter.post('/:ticketId/comments', async (req, res, next) => {
  try {
    const projectId = parseId(req.params, 'projectId');
    const ticketId = parseId(req.params, 'ticketId');
    const parsed = createCommentSchema.parse(req.body);

    const [ticket] = await db
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.projectId, projectId)))
      .limit(1);

    if (!ticket) {
      throw new AppError('Ticket not found', 404);
    }

    const [created] = await db
      .insert(ticketComments)
      .values({
        ticketId,
        authorId: req.auth!.userId,
        body: parsed.body,
      })
      .returning();

    await logActivity({
      ticketId,
      actorId: req.auth!.userId,
      action: 'COMMENTED',
    });

    res.status(201).json({ comment: created });
  } catch (err) {
    next(err);
  }
});

ticketsRouter.get('/:ticketId/activity', async (req, res, next) => {
  try {
    const projectId = parseId(req.params, 'projectId');
    const ticketId = parseId(req.params, 'ticketId');

    const [ticket] = await db
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.projectId, projectId)))
      .limit(1);

    if (!ticket) {
      throw new AppError('Ticket not found', 404);
    }

    const rows = await db
      .select({
        id: ticketActivityLogs.id,
        action: ticketActivityLogs.action,
        fieldName: ticketActivityLogs.fieldName,
        oldValue: ticketActivityLogs.oldValue,
        newValue: ticketActivityLogs.newValue,
        createdAt: ticketActivityLogs.createdAt,
        actorId: users.id,
        actorName: users.name,
        actorRole: users.role,
        actorActive: users.isActive,
      })
      .from(ticketActivityLogs)
      .innerJoin(users, eq(ticketActivityLogs.actorId, users.id))
      .where(eq(ticketActivityLogs.ticketId, ticketId))
      .orderBy(desc(ticketActivityLogs.createdAt));

    res.json({
      activity: rows.map((r) => ({
        id: r.id,
        action: r.action,
        fieldName: r.fieldName,
        oldValue: r.oldValue,
        newValue: r.newValue,
        createdAt: r.createdAt,
        actor: {
          id: r.actorId,
          name: r.actorActive ? r.actorName : 'Inactive User',
          role: r.actorRole,
          isActive: r.actorActive,
        },
      })),
    });
  } catch (err) {
    next(err);
  }
});