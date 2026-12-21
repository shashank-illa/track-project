import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import dotenv from 'dotenv';
import * as schema from './schema.js';

dotenv.config();

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is missing in server/.env');
}

const sql = neon(databaseUrl);
export const db = drizzle(sql, { schema });

export async function pingDatabase(): Promise<boolean> {
  const rows = await sql`SELECT 1 AS ok`;
  return Array.isArray(rows) && rows.length > 0;
}