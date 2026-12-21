import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { and, eq, sql } from 'drizzle-orm';
import { db } from './index.js';
import {
  users,
  projects,
  projectMembers,
  environments,
  tickets,
  ticketComments,
  ticketActivityLogs,
} from './schema.js';

const DEFAULT_ENVS = [
  { name: 'New', slug: 'new', color: '#64748b', position: 0, isReopenStatus: false, isClosedStatus: false },
  { name: 'Reopen', slug: 'reopen', color: '#ef4444', position: 1, isReopenStatus: true, isClosedStatus: false },
  { name: 'In Development', slug: 'in-development', color: '#3b82f6', position: 2, isReopenStatus: false, isClosedStatus: false },
  { name: 'QA', slug: 'qa', color: '#8b5cf6', position: 3, isReopenStatus: false, isClosedStatus: false },
  { name: 'Staging', slug: 'staging', color: '#f59e0b', position: 4, isReopenStatus: false, isClosedStatus: false },
  { name: 'Production', slug: 'production', color: '#10b981', position: 5, isReopenStatus: false, isClosedStatus: false },
  { name: 'Closed', slug: 'closed', color: '#475569', position: 6, isReopenStatus: false, isClosedStatus: true },
  { name: 'Cancelled', slug: 'cancelled', color: '#94a3b8', position: 7, isReopenStatus: false, isClosedStatus: false },
];

async function upsertUser(
  name: string,
  email: string,
  password: string,
  role: 'ADMIN' | 'DEV' | 'QA'
) {
  const normalized = email.trim().toLowerCase();
  const existing = await db.select().from(users).where(eq(users.email, normalized)).limit(1);
  if (existing.length > 0) return existing[0];

  const passwordHash = await bcrypt.hash(password, 10);
  const [created] = await db
    .insert(users)
    .values({ name, email: normalized, passwordHash, role, isActive: true })
    .returning();
  return created;
}

async function upsertProject(
  name: string,
  projectKey: string,
  description: string,
  createdBy: number
) {
  const key = projectKey.trim().toUpperCase();
  const existing = await db.select().from(projects).where(eq(projects.projectKey, key)).limit(1);
  let project = existing[0];

  if (!project) {
    const [created] = await db
      .insert(projects)
      .values({ name, projectKey: key, description, createdBy, ticketCounter: 0 })
      .returning();
    project = created;
  }

  for (const env of DEFAULT_ENVS) {
    await db
      .insert(environments)
      .values({ projectId: project.id, ...env })
      .onConflictDoNothing({ target: [environments.projectId, environments.slug] });
  }

  const envRows = await db
    .select()
    .from(environments)
    .where(eq(environments.projectId, project.id));

  const envMap = new Map(envRows.map((e) => [e.slug, e.id]));
  return { project, envMap };
}

async function ensureMember(projectId: number, userId: number) {
  await db
    .insert(projectMembers)
    .values({ projectId, userId })
    .onConflictDoNothing({ target: [projectMembers.projectId, projectMembers.userId] });
}

async function upsertTicket(params: {
  projectId: number;
  projectKey: string;
  seq: number;
  type: 'Bug' | 'Test Case';
  title: string;
  description: string;
  preconditions: string;
  testData: string;
  expectedResult: string;
  actualResult: string;
  environmentId: number;
  severity: 'Critical' | 'Major' | 'Medium' | 'Low';
  priority: 'Urgent (P0)' | 'High (P1)' | 'Medium (P2)' | 'Low (P3)';
  assigneeId: number | null;
  reporterId: number;
  reopenCount: number;
  boardPosition: number;
  commentBody: string;
  actorId: number;
}) {
  const testCaseKey = `${params.projectKey}-${String(params.seq).padStart(3, '0')}`;
  const existing = await db
    .select()
    .from(tickets)
    .where(and(eq(tickets.projectId, params.projectId), eq(tickets.testCaseKey, testCaseKey)))
    .limit(1);

  if (existing.length > 0) return existing[0];

  const [ticket] = await db
    .insert(tickets)
    .values({
      projectId: params.projectId,
      testCaseKey,
      type: params.type,
      title: params.title,
      description: params.description,
      preconditions: params.preconditions,
      testSteps: [
        { order: 1, action: 'Open target flow with seeded account', expected: 'Screen loads without errors' },
        { order: 2, action: 'Submit primary action', expected: params.expectedResult },
      ],
      testData: params.testData,
      expectedResult: params.expectedResult,
      actualResult: params.actualResult,
      environmentId: params.environmentId,
      severity: params.severity,
      priority: params.priority,
      assigneeId: params.assigneeId,
      reporterId: params.reporterId,
      reopenCount: params.reopenCount,
      boardPosition: params.boardPosition,
    })
    .returning();

  await db.insert(ticketComments).values({
    ticketId: ticket.id,
    authorId: params.actorId,
    body: params.commentBody,
  });

  await db.insert(ticketActivityLogs).values({
    ticketId: ticket.id,
    actorId: params.actorId,
    action: 'CREATED',
    fieldName: 'environment',
    oldValue: null,
    newValue: String(params.environmentId),
  });

  await db
    .update(projects)
    .set({
      ticketCounter: sql`GREATEST(${projects.ticketCounter}, ${params.seq})`,
    })
    .where(eq(projects.id, params.projectId));

  return ticket;
}

async function seed() {
  const admin = await upsertUser(
    'Admin User',
    process.env.SEED_ADMIN_EMAIL || 'admin@example.com',
    process.env.SEED_ADMIN_PASSWORD || 'AdminPass123!',
    'ADMIN'
  );
  const dev1 = await upsertUser('Devon Dev', 'dev1@example.com', 'DevPass123!', 'DEV');
  const dev2 = await upsertUser('Daria Dev', 'dev2@example.com', 'DevPass123!', 'DEV');
  const qa1 = await upsertUser('Quinn QA', 'qa1@example.com', 'QaPass123!', 'QA');
  const qa2 = await upsertUser('Quincy QA', 'qa2@example.com', 'QaPass123!', 'QA');

  const ecw = await upsertProject(
    'E-Commerce Web',
    'ECW',
    'Storefront checkout, cart, and order tracking.',
    admin.id
  );
  const mpy = await upsertProject(
    'Mobile Payments',
    'MPY',
    'SDK card tokenization, UPI/wallet flows, and retries.',
    admin.id
  );

  // Overlapping memberships: dev1 + qa1 in both; dev2 in ECW only; qa2 in MPY only
  await ensureMember(ecw.project.id, dev1.id);
  await ensureMember(ecw.project.id, qa1.id);
  await ensureMember(ecw.project.id, dev2.id);

  await ensureMember(mpy.project.id, dev1.id);
  await ensureMember(mpy.project.id, qa1.id);
  await ensureMember(mpy.project.id, qa2.id);

  await upsertTicket({
    projectId: ecw.project.id,
    projectKey: 'ECW',
    seq: 1,
    type: 'Bug',
    title: 'Coupon discount disappears on address change',
    description: 'Applying a promo code before changing shipping address resets subtotal.',
    preconditions: 'Logged-in shopper with item in cart.',
    testData: 'Code: SAVE10',
    expectedResult: '10% discount remains applied.',
    actualResult: 'Discount removed after postcode update.',
    environmentId: ecw.envMap.get('reopen')!,
    severity: 'Major',
    priority: 'High (P1)',
    assigneeId: dev1.id,
    reporterId: qa1.id,
    reopenCount: 1,
    boardPosition: 0,
    commentBody: 'Reproduced on second QA pass after address edit.',
    actorId: qa1.id,
  });

  await upsertTicket({
    projectId: ecw.project.id,
    projectKey: 'ECW',
    seq: 2,
    type: 'Test Case',
    title: 'Guest checkout confirmation email delivery',
    description: 'Verify order receipt email triggers once.',
    preconditions: 'Cart has 1 digital item.',
    testData: 'guest@example.com',
    expectedResult: 'Single confirmation email queued.',
    actualResult: 'Pending verification.',
    environmentId: ecw.envMap.get('qa')!,
    severity: 'Medium',
    priority: 'Medium (P2)',
    assigneeId: qa1.id,
    reporterId: admin.id,
    reopenCount: 0,
    boardPosition: 0,
    commentBody: 'Ready for QA verification.',
    actorId: admin.id,
  });

  await upsertTicket({
    projectId: mpy.project.id,
    projectKey: 'MPY',
    seq: 1,
    type: 'Bug',
    title: 'Idempotency key mismatch on network timeout',
    description: 'Retry sends a new key and risks double charge.',
    preconditions: 'Simulated 504 gateway timeout.',
    testData: 'tx_ref=MPY-TEST-9',
    expectedResult: 'Same idempotency header reused.',
    actualResult: 'Generated fresh UUID on retry.',
    environmentId: mpy.envMap.get('in-development')!,
    severity: 'Critical',
    priority: 'Urgent (P0)',
    assigneeId: dev1.id,
    reporterId: qa2.id,
    reopenCount: 0,
    boardPosition: 0,
    commentBody: 'Investigating retry interceptor.',
    actorId: dev1.id,
  });

  await upsertTicket({
    projectId: mpy.project.id,
    projectKey: 'MPY',
    seq: 2,
    type: 'Test Case',
    title: 'Biometric prompt fallback to PIN',
    description: 'Ensure fallback succeeds when face ID is cancelled.',
    preconditions: 'Device enrolled with PIN.',
    testData: 'iOS/Android test build',
    expectedResult: 'PIN pad opens cleanly.',
    actualResult: 'Passed in staging.',
    environmentId: mpy.envMap.get('staging')!,
    severity: 'Low',
    priority: 'Low (P3)',
    assigneeId: qa2.id,
    reporterId: qa1.id,
    reopenCount: 0,
    boardPosition: 0,
    commentBody: 'Verified on staging build.',
    actorId: qa2.id,
  });

  console.log('Seed completed idempotently.');
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });