import {
  pgTable,
  pgEnum,
  serial,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

export type TestStep = {
  order: number;
  action: string;
  expected: string;
};

export const userRoleEnum = pgEnum('user_role', ['ADMIN', 'DEV', 'QA']);
export const ticketTypeEnum = pgEnum('ticket_type', ['Bug', 'Test Case']);
export const ticketSeverityEnum = pgEnum('ticket_severity', [
  'Critical',
  'Major',
  'Medium',
  'Low',
]);
export const ticketPriorityEnum = pgEnum('ticket_priority', [
  'Urgent (P0)',
  'High (P1)',
  'Medium (P2)',
  'Low (P3)',
]);

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: userRoleEnum('role').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('refresh_tokens_user_idx').on(table.userId)]
);

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  projectKey: text('project_key').notNull().unique(),
  description: text('description').notNull().default(''),
  ticketCounter: integer('ticket_counter').notNull().default(0),
  createdBy: integer('created_by')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const projectMembers = pgTable(
  'project_members',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('project_members_project_user_uq').on(table.projectId, table.userId),
    index('project_members_user_idx').on(table.userId),
  ]
);

export const environments = pgTable(
  'environments',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    color: text('color').notNull().default('#64748b'),
    position: integer('position').notNull().default(0),
    isReopenStatus: boolean('is_reopen_status').notNull().default(false),
    isClosedStatus: boolean('is_closed_status').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('environments_project_slug_uq').on(table.projectId, table.slug),
    index('environments_project_pos_idx').on(table.projectId, table.position),
  ]
);

export const tickets = pgTable(
  'tickets',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    testCaseKey: text('test_case_key').notNull(),
    type: ticketTypeEnum('type').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    preconditions: text('preconditions').notNull().default(''),
    testSteps: jsonb('test_steps').$type<TestStep[]>().notNull().default([]),
    testData: text('test_data').notNull().default(''),
    expectedResult: text('expected_result').notNull().default(''),
    actualResult: text('actual_result').notNull().default(''),
    environmentId: integer('environment_id')
      .notNull()
      .references(() => environments.id, { onDelete: 'restrict' }),
    severity: ticketSeverityEnum('severity').notNull().default('Medium'),
    priority: ticketPriorityEnum('priority').notNull().default('Medium (P2)'),
    assigneeId: integer('assignee_id').references(() => users.id, { onDelete: 'set null' }),
    reporterId: integer('reporter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    reopenCount: integer('reopen_count').notNull().default(0),
    boardPosition: integer('board_position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('tickets_project_key_uq').on(table.projectId, table.testCaseKey),
    index('tickets_project_env_idx').on(table.projectId, table.environmentId),
    index('tickets_assignee_idx').on(table.assigneeId),
  ]
);

export const ticketComments = pgTable(
  'ticket_comments',
  {
    id: serial('id').primaryKey(),
    ticketId: integer('ticket_id')
      .notNull()
      .references(() => tickets.id, { onDelete: 'cascade' }),
    authorId: integer('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('ticket_comments_ticket_idx').on(table.ticketId)]
);

export const ticketActivityLogs = pgTable(
  'ticket_activity_logs',
  {
    id: serial('id').primaryKey(),
    ticketId: integer('ticket_id')
      .notNull()
      .references(() => tickets.id, { onDelete: 'cascade' }),
    actorId: integer('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    fieldName: text('field_name'),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('ticket_activity_ticket_idx').on(table.ticketId)]
);