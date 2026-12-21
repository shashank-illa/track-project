import { Router } from 'express';
import { z } from 'zod';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { environments, tickets } from '../db/schema.js';
import { requireAuth, requireProjectAccess, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const environmentsRouter = Router({ mergeParams: true });

environmentsRouter.use(requireAuth, requireProjectAccess);

function toSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const createEnvSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#64748b'),
  isReopenStatus: z.boolean().optional().default(false),
  isClosedStatus: z.boolean().optional().default(false),
});

const updateEnvSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  isReopenStatus: z.boolean().optional(),
  isClosedStatus: z.boolean().optional(),
});

const reorderEnvSchema = z.object({
  orderedIds: z.array(z.number().int().positive()).min(1),
});

const deleteEnvSchema = z
  .object({
    reassignToEnvironmentId: z.number().int().positive().optional(),
  })
  .optional();

function readParam(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const val = params[key];
  return Array.isArray(val) ? val[0] : val;
}

function parseProjectId(params: Record<string, string | string[] | undefined>): number {
  const id = Number(readParam(params, 'projectId'));
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid projectId', 400);
  }
  return id;
}

function parseEnvId(params: Record<string, string | string[] | undefined>): number {
  const id = Number(readParam(params, 'envId'));
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid envId', 400);
  }
  return id;
}

environmentsRouter.get('/', async (req, res, next) => {
  try {
    const projectId = parseProjectId(req.params);

    const rows = await db
      .select()
      .from(environments)
      .where(eq(environments.projectId, projectId))
      .orderBy(asc(environments.position), asc(environments.id));

    res.json({ environments: rows });
  } catch (err) {
    next(err);
  }
});

environmentsRouter.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const projectId = parseProjectId(req.params);
    const parsed = createEnvSchema.parse(req.body);
    const slug = toSlug(parsed.name);

    if (!slug) {
      throw new AppError('Environment name must contain alphanumeric characters', 400);
    }

    const existing = await db
      .select({ id: environments.id })
      .from(environments)
      .where(and(eq(environments.projectId, projectId), eq(environments.slug, slug)))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError('An environment with this name already exists in this project', 409);
    }

    const [maxRow] = await db
      .select({ maxPos: sql<number>`COALESCE(MAX(${environments.position}), -1)` })
      .from(environments)
      .where(eq(environments.projectId, projectId));

    const [created] = await db
      .insert(environments)
      .values({
        projectId,
        name: parsed.name,
        slug,
        color: parsed.color,
        position: Number(maxRow?.maxPos ?? -1) + 1,
        isReopenStatus: parsed.isReopenStatus,
        isClosedStatus: parsed.isClosedStatus,
      })
      .returning();

    res.status(201).json({ environment: created });
  } catch (err) {
    next(err);
  }
});

environmentsRouter.patch('/reorder', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const projectId = parseProjectId(req.params);
    const parsed = reorderEnvSchema.parse(req.body);

    const projectEnvs = await db
      .select({ id: environments.id })
      .from(environments)
      .where(eq(environments.projectId, projectId));

    const validIds = new Set(projectEnvs.map((e) => e.id));
    if (
      parsed.orderedIds.length !== validIds.size ||
      new Set(parsed.orderedIds).size !== parsed.orderedIds.length ||
      parsed.orderedIds.some((id) => !validIds.has(id))
    ) {
      throw new AppError('orderedIds must include every environment in this project exactly once', 400);
    }

    for (let i = 0; i < parsed.orderedIds.length; i++) {
      await db
        .update(environments)
        .set({ position: i })
        .where(and(eq(environments.id, parsed.orderedIds[i]), eq(environments.projectId, projectId)));
    }

    const updated = await db
      .select()
      .from(environments)
      .where(eq(environments.projectId, projectId))
      .orderBy(asc(environments.position), asc(environments.id));

    res.json({ environments: updated });
  } catch (err) {
    next(err);
  }
});

environmentsRouter.patch('/:envId', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const projectId = parseProjectId(req.params);
    const envId = parseEnvId(req.params);
    const parsed = updateEnvSchema.parse(req.body);

    const [existing] = await db
      .select()
      .from(environments)
      .where(and(eq(environments.id, envId), eq(environments.projectId, projectId)))
      .limit(1);

    if (!existing) {
      throw new AppError('Environment not found in this project', 404);
    }

    let nextSlug = existing.slug;
    if (parsed.name && parsed.name !== existing.name) {
      nextSlug = toSlug(parsed.name);
      if (!nextSlug) {
        throw new AppError('Environment name must contain alphanumeric characters', 400);
      }

      const conflict = await db
        .select({ id: environments.id })
        .from(environments)
        .where(
          and(
            eq(environments.projectId, projectId),
            eq(environments.slug, nextSlug),
            ne(environments.id, envId)
          )
        )
        .limit(1);

      if (conflict.length > 0) {
        throw new AppError('An environment with this name already exists in this project', 409);
      }
    }

    const [updated] = await db
      .update(environments)
      .set({
        name: parsed.name ?? existing.name,
        slug: nextSlug,
        color: parsed.color ?? existing.color,
        isReopenStatus: parsed.isReopenStatus ?? existing.isReopenStatus,
        isClosedStatus: parsed.isClosedStatus ?? existing.isClosedStatus,
      })
      .where(and(eq(environments.id, envId), eq(environments.projectId, projectId)))
      .returning();

    res.json({ environment: updated });
  } catch (err) {
    next(err);
  }
});

environmentsRouter.delete('/:envId', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const projectId = parseProjectId(req.params);
    const envId = parseEnvId(req.params);
    const body = deleteEnvSchema.parse(req.body);

    const [existing] = await db
      .select()
      .from(environments)
      .where(and(eq(environments.id, envId), eq(environments.projectId, projectId)))
      .limit(1);

    if (!existing) {
      throw new AppError('Environment not found in this project', 404);
    }

    const [countRow] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(tickets)
      .where(and(eq(tickets.projectId, projectId), eq(tickets.environmentId, envId)));

    const ticketCount = Number(countRow?.count ?? 0);

    if (ticketCount > 0) {
      const targetId = body?.reassignToEnvironmentId;
      if (!targetId || targetId === envId) {
        throw new AppError(
          `Environment has ${ticketCount} ticket(s). Provide reassignToEnvironmentId to move them before deleting.`,
          400
        );
      }

      const [targetEnv] = await db
        .select({ id: environments.id })
        .from(environments)
        .where(and(eq(environments.id, targetId), eq(environments.projectId, projectId)))
        .limit(1);

      if (!targetEnv) {
        throw new AppError('Target reassignment environment not found in this project', 400);
      }

      await db
        .update(tickets)
        .set({ environmentId: targetId, updatedAt: new Date() })
        .where(and(eq(tickets.projectId, projectId), eq(tickets.environmentId, envId)));
    }

    await db
      .delete(environments)
      .where(and(eq(environments.id, envId), eq(environments.projectId, projectId)));

    res.json({ message: 'Environment deleted', reassignedTickets: ticketCount });
  } catch (err) {
    next(err);
  }
});