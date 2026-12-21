import { Router } from 'express';
import { z } from 'zod';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import { projectMembers, projects, refreshTokens, users } from '../db/schema.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { hashPassword } from '../utils/password.js';

export const usersRouter = Router();

usersRouter.use(requireAuth, requireRole('ADMIN'));

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  role: z.enum(['ADMIN', 'DEV', 'QA']),
  projectIds: z.array(z.number().int().positive()).optional(),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(['ADMIN', 'DEV', 'QA']).optional(),
  isActive: z.boolean().optional(),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

const assignProjectsSchema = z.object({
  projectIds: z.array(z.number().int().positive()),
});

usersRouter.get('/', async (_req, res, next) => {
  try {
    const allUsers = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.id));

    const memberships = await db
      .select({
        userId: projectMembers.userId,
        projectId: projects.id,
        projectName: projects.name,
        projectKey: projects.projectKey,
      })
      .from(projectMembers)
      .innerJoin(projects, eq(projectMembers.projectId, projects.id));

    const byUser = new Map<number, Array<{ id: number; name: string; projectKey: string }>>();
    for (const m of memberships) {
      const list = byUser.get(m.userId) ?? [];
      list.push({ id: m.projectId, name: m.projectName, projectKey: m.projectKey });
      byUser.set(m.userId, list);
    }

    res.json({
      users: allUsers.map((u) => ({
        ...u,
        projects: byUser.get(u.id) ?? [],
      })),
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.post('/', async (req, res, next) => {
  try {
    const parsed = createUserSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      throw new AppError('Email is already in use', 409);
    }

    const passwordHash = await hashPassword(parsed.password);
    const [created] = await db
      .insert(users)
      .values({
        name: parsed.name,
        email,
        passwordHash,
        role: parsed.role,
        isActive: true,
      })
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
      });

    if (parsed.projectIds && parsed.projectIds.length > 0) {
      const validProjects = await db
        .select({ id: projects.id })
        .from(projects)
        .where(inArray(projects.id, parsed.projectIds));

      if (validProjects.length > 0) {
        await db
          .insert(projectMembers)
          .values(validProjects.map((p) => ({ projectId: p.id, userId: created.id })))
          .onConflictDoNothing();
      }
    }

    res.status(201).json({ user: created });
  } catch (err) {
    next(err);
  }
});

usersRouter.patch('/:userId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new AppError('Invalid userId', 400);
    }

    const parsed = updateUserSchema.parse(req.body);
    const [existing] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!existing) {
      throw new AppError('User not found', 404);
    }

    const [updated] = await db
      .update(users)
      .set({
        name: parsed.name ?? existing.name,
        role: parsed.role ?? existing.role,
        isActive: parsed.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        updatedAt: users.updatedAt,
      });

    if (parsed.isActive === false) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.userId, userId));
    }

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

usersRouter.post('/:userId/reset-password', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new AppError('Invalid userId', 400);
    }

    const parsed = resetPasswordSchema.parse(req.body);
    const passwordHash = await hashPassword(parsed.newPassword);

    const [updated] = await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning({ id: users.id });

    if (!updated) {
      throw new AppError('User not found', 404);
    }

    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.userId, userId));

    res.json({ message: 'Password reset and sessions revoked' });
  } catch (err) {
    next(err);
  }
});

usersRouter.put('/:userId/projects', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new AppError('Invalid userId', 400);
    }

    const parsed = assignProjectsSchema.parse(req.body);
    const [targetUser] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
    if (!targetUser) {
      throw new AppError('User not found', 404);
    }

    const validProjects =
      parsed.projectIds.length > 0
        ? await db.select({ id: projects.id }).from(projects).where(inArray(projects.id, parsed.projectIds))
        : [];

    await db.delete(projectMembers).where(eq(projectMembers.userId, userId));

    if (validProjects.length > 0) {
      await db
        .insert(projectMembers)
        .values(validProjects.map((p) => ({ projectId: p.id, userId })))
        .onConflictDoNothing();
    }

    res.json({ projectIds: validProjects.map((p) => p.id) });
  } catch (err) {
    next(err);
  }
});

usersRouter.delete('/:userId/projects/:projectId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const projectId = Number(req.params.projectId);
    if (!Number.isInteger(userId) || !Number.isInteger(projectId)) {
      throw new AppError('Invalid id', 400);
    }

    await db
      .delete(projectMembers)
      .where(and(eq(projectMembers.userId, userId), eq(projectMembers.projectId, projectId)));

    res.json({ message: 'Membership removed' });
  } catch (err) {
    next(err);
  }
});