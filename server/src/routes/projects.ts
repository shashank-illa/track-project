import { Router } from 'express';
import { z } from 'zod';
import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import { environments, projectMembers, projects, users } from '../db/schema.js';
import { DEFAULT_ENVIRONMENTS } from '../db/defaultEnvironments.js';
import { requireAuth, requireProjectAccess, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const projectsRouter = Router();

projectsRouter.use(requireAuth);

const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  projectKey: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,8}$/, 'Project key must be 2-8 uppercase alphanumeric chars'),
  description: z.string().trim().max(1000).optional().default(''),
});

const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
});

projectsRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!;
    if (auth.role === 'ADMIN') {
      const rows = await db.select().from(projects).orderBy(asc(projects.id));
      return res.json({ projects: rows });
    }

    const memberships = await db
      .select({ projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(eq(projectMembers.userId, auth.userId));

    const ids = memberships.map((m) => m.projectId);
    if (ids.length === 0) {
      return res.json({ projects: [] });
    }

    const rows = await db
      .select()
      .from(projects)
      .where(inArray(projects.id, ids))
      .orderBy(asc(projects.id));

    return res.json({ projects: rows });
  } catch (err) {
    next(err);
  }
});

projectsRouter.get('/:projectId', requireProjectAccess, async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId);
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project) {
      throw new AppError('Project not found', 404);
    }

    const members = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
      })
      .from(projectMembers)
      .innerJoin(users, eq(projectMembers.userId, users.id))
      .where(eq(projectMembers.projectId, projectId));

    res.json({ project, members });
  } catch (err) {
    next(err);
  }
});

projectsRouter.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = createProjectSchema.parse(req.body);
    const existing = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.projectKey, parsed.projectKey))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError('Project key already exists', 409);
    }

    const [created] = await db
      .insert(projects)
      .values({
        name: parsed.name,
        projectKey: parsed.projectKey,
        description: parsed.description,
        ticketCounter: 0,
        createdBy: req.auth!.userId,
      })
      .returning();

    try {
      await db.insert(environments).values(
        DEFAULT_ENVIRONMENTS.map((env) => ({
          projectId: created.id,
          ...env,
        }))
      );
    } catch (envErr) {
      // Compensate if env seeding fails on HTTP driver
      await db.delete(projects).where(eq(projects.id, created.id));
      throw envErr;
    }

    res.status(201).json({ project: created });
  } catch (err) {
    next(err);
  }
});

projectsRouter.patch('/:projectId', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      throw new AppError('Invalid projectId', 400);
    }

    const parsed = updateProjectSchema.parse(req.body);
    const [existing] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!existing) {
      throw new AppError('Project not found', 404);
    }

    const [updated] = await db
      .update(projects)
      .set({
        name: parsed.name ?? existing.name,
        description: parsed.description ?? existing.description,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, projectId))
      .returning();

    res.json({ project: updated });
  } catch (err) {
    next(err);
  }
});

projectsRouter.delete('/:projectId', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      throw new AppError('Invalid projectId', 400);
    }

    const [deleted] = await db.delete(projects).where(eq(projects.id, projectId)).returning({ id: projects.id });
    if (!deleted) {
      throw new AppError('Project not found', 404);
    }

    res.json({ message: 'Project deleted' });
  } catch (err) {
    next(err);
  }
});