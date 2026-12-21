import { Router } from 'express';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  environments,
  projectMembers,
  projects,
  ticketActivityLogs,
  tickets,
  users,
} from '../db/schema.js';
import { requireAuth, requireProjectAccess } from '../middleware/auth.js';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

function escapeCsv(value: unknown): string {
  const str = value == null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function readParam(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const val = params[key];
  return Array.isArray(val) ? val[0] : val;
}

dashboardRouter.get('/dashboard/summary', async (req, res, next) => {
  try {
    const auth = req.auth!;
    let allowedProjectIds: number[] | null = null;

    if (auth.role !== 'ADMIN') {
      const memberships = await db
        .select({ projectId: projectMembers.projectId })
        .from(projectMembers)
        .where(eq(projectMembers.userId, auth.userId));

      allowedProjectIds = memberships.map((m) => m.projectId);
      if (allowedProjectIds.length === 0) {
        return res.json({
          role: auth.role,
          projectCount: 0,
          userCount: 0,
          totalTickets: 0,
          openTickets: 0,
          criticalTickets: 0,
          assignedToMe: 0,
          reopenRate: 0,
          byStatus: [],
          byPriority: [],
          recentActivity: [],
        });
      }
    }

    const projectFilter = allowedProjectIds ? inArray(tickets.projectId, allowedProjectIds) : undefined;

    const projectRows = allowedProjectIds
      ? await db.select({ id: projects.id }).from(projects).where(inArray(projects.id, allowedProjectIds))
      : await db.select({ id: projects.id }).from(projects);

    const [userCountRow] =
      auth.role === 'ADMIN'
        ? await db.select({ count: sql<number>`COUNT(*)::int` }).from(users)
        : [{ count: 0 }];

    const ticketRows = await db
      .select({
        id: tickets.id,
        severity: tickets.severity,
        priority: tickets.priority,
        assigneeId: tickets.assigneeId,
        reopenCount: tickets.reopenCount,
        envName: environments.name,
        isClosed: environments.isClosedStatus,
      })
      .from(tickets)
      .innerJoin(environments, eq(tickets.environmentId, environments.id))
      .where(projectFilter);

    const totalTickets = ticketRows.length;
    const openTickets = ticketRows.filter((t) => !t.isClosed).length;
    const criticalTickets = ticketRows.filter((t) => t.severity === 'Critical').length;
    const assignedToMe = ticketRows.filter((t) => t.assigneeId === auth.userId).length;
    const reopenedTickets = ticketRows.filter((t) => t.reopenCount > 0).length;
    const reopenRate = totalTickets > 0 ? Number(((reopenedTickets / totalTickets) * 100).toFixed(1)) : 0;

    const statusCounts = new Map<string, number>();
    const priorityCounts = new Map<string, number>();
    for (const t of ticketRows) {
      statusCounts.set(t.envName, (statusCounts.get(t.envName) ?? 0) + 1);
      priorityCounts.set(t.priority, (priorityCounts.get(t.priority) ?? 0) + 1);
    }

    const activityWhere = allowedProjectIds
      ? inArray(tickets.projectId, allowedProjectIds)
      : undefined;

    const recentActivityRows = await db
      .select({
        id: ticketActivityLogs.id,
        action: ticketActivityLogs.action,
        fieldName: ticketActivityLogs.fieldName,
        oldValue: ticketActivityLogs.oldValue,
        newValue: ticketActivityLogs.newValue,
        createdAt: ticketActivityLogs.createdAt,
        testCaseKey: tickets.testCaseKey,
        projectId: tickets.projectId,
        actorName: users.name,
        actorActive: users.isActive,
      })
      .from(ticketActivityLogs)
      .innerJoin(tickets, eq(ticketActivityLogs.ticketId, tickets.id))
      .innerJoin(users, eq(ticketActivityLogs.actorId, users.id))
      .where(activityWhere)
      .orderBy(desc(ticketActivityLogs.createdAt))
      .limit(12);

    res.json({
      role: auth.role,
      projectCount: projectRows.length,
      userCount: Number(userCountRow?.count ?? 0),
      totalTickets,
      openTickets,
      criticalTickets,
      assignedToMe,
      reopenRate,
      byStatus: Array.from(statusCounts.entries()).map(([name, count]) => ({ name, count })),
      byPriority: Array.from(priorityCounts.entries()).map(([name, count]) => ({ name, count })),
      recentActivity: recentActivityRows.map((r) => ({
        id: r.id,
        action: r.action,
        fieldName: r.fieldName,
        oldValue: r.oldValue,
        newValue: r.newValue,
        createdAt: r.createdAt,
        testCaseKey: r.testCaseKey,
        projectId: r.projectId,
        actorName: r.actorActive ? r.actorName : 'Inactive User',
      })),
    });
  } catch (err) {
    next(err);
  }
});

dashboardRouter.get('/tickets/assigned-to-me', async (req, res, next) => {
  try {
    const rows = await db
      .select({
        id: tickets.id,
        projectId: tickets.projectId,
        projectName: projects.name,
        projectKey: projects.projectKey,
        testCaseKey: tickets.testCaseKey,
        type: tickets.type,
        title: tickets.title,
        severity: tickets.severity,
        priority: tickets.priority,
        reopenCount: tickets.reopenCount,
        environmentName: environments.name,
        environmentColor: environments.color,
        updatedAt: tickets.updatedAt,
      })
      .from(tickets)
      .innerJoin(projects, eq(tickets.projectId, projects.id))
      .innerJoin(environments, eq(tickets.environmentId, environments.id))
      .where(eq(tickets.assigneeId, req.auth!.userId))
      .orderBy(desc(tickets.updatedAt));

    res.json({ tickets: rows });
  } catch (err) {
    next(err);
  }
});

dashboardRouter.get('/projects/:projectId/tickets/export.csv', requireProjectAccess, async (req, res, next) => {
  try {
    const projectId = Number(readParam(req.params, 'projectId'));
    const { q, environmentId, severity, priority, type, assigneeId, assignedToMe } =
      req.query as Record<string, string | undefined>;

    const conditions = [eq(tickets.projectId, projectId)];
    if (environmentId && Number(environmentId) > 0) {
      conditions.push(eq(tickets.environmentId, Number(environmentId)));
    }
    if (severity) conditions.push(eq(tickets.severity, severity as never));
    if (priority) conditions.push(eq(tickets.priority, priority as never));
    if (type) conditions.push(eq(tickets.type, type as never));
    if (assignedToMe === 'true') {
      conditions.push(eq(tickets.assigneeId, req.auth!.userId));
    } else if (assigneeId && Number(assigneeId) > 0) {
      conditions.push(eq(tickets.assigneeId, Number(assigneeId)));
    }
    if (q && q.trim()) {
      const term = `%${q.trim()}%`;
      conditions.push(or(ilike(tickets.title, term), ilike(tickets.testCaseKey, term))!);
    }

    const rows = await db
      .select({
        testCaseKey: tickets.testCaseKey,
        type: tickets.type,
        title: tickets.title,
        environmentName: environments.name,
        severity: tickets.severity,
        priority: tickets.priority,
        assigneeId: tickets.assigneeId,
        assigneeName: users.name,
        assigneeActive: users.isActive,
        reopenCount: tickets.reopenCount,
        createdAt: tickets.createdAt,
      })
      .from(tickets)
      .innerJoin(environments, eq(tickets.environmentId, environments.id))
      .leftJoin(users, eq(tickets.assigneeId, users.id))
      .where(and(...conditions))
      .orderBy(desc(tickets.createdAt));

    const header = [
      'Key',
      'Type',
      'Title',
      'Environment',
      'Severity',
      'Priority',
      'Assignee',
      'Reopen Count',
      'Created At',
    ]
      .map(escapeCsv)
      .join(',');

    const lines = rows.map((r) =>
      [
        r.testCaseKey,
        r.type,
        r.title,
        r.environmentName,
        r.severity,
        r.priority,
        r.assigneeId === null
          ? 'Unassigned'
          : r.assigneeActive === false
            ? 'Inactive User'
            : r.assigneeName ?? 'Unassigned',
        r.reopenCount,
        r.createdAt.toISOString(),
      ]
        .map(escapeCsv)
        .join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="project-${projectId}-tickets.csv"`);
    res.status(200).send([header, ...lines].join('\n'));
  } catch (err) {
    next(err);
  }
});