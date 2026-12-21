export type TicketType = 'Bug' | 'Test Case';
export type TicketSeverity = 'Critical' | 'Major' | 'Medium' | 'Low';
export type TicketPriority = 'Urgent (P0)' | 'High (P1)' | 'Medium (P2)' | 'Low (P3)';

export interface TestStep {
  order: number;
  action: string;
  expected: string;
}

export interface EnvItem {
  id: number;
  name: string;
  slug: string;
  color: string;
  position: number;
  isReopenStatus: boolean;
  isClosedStatus: boolean;
}

export interface MemberItem {
  id: number;
  name: string;
  email: string;
  role: 'ADMIN' | 'DEV' | 'QA';
  isActive: boolean;
}

export interface TicketRow {
  id: number;
  projectId: number;
  testCaseKey: string;
  type: TicketType;
  title: string;
  description: string;
  preconditions: string;
  testSteps: TestStep[];
  testData: string;
  expectedResult: string;
  actualResult: string;
  environmentId: number;
  environmentName: string;
  environmentColor: string;
  isReopenStatus: boolean;
  isClosedStatus: boolean;
  severity: TicketSeverity;
  priority: TicketPriority;
  assigneeId: number | null;
  assigneeName: string | null;
  assigneeActive: boolean | null;
  reporterId: number;
  reopenCount: number;
  boardPosition: number;
  createdAt: string;
  updatedAt: string;
  commentCount: number;
}

export interface TicketFilters {
  q: string;
  environmentId: string;
  severity: string;
  priority: string;
  type: string;
  assigneeId: string;
  assignedToMe: boolean;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}