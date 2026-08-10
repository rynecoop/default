// Dead-simple, dependency-free lead store: append-only JSONL on disk.
// Swap this module for Postgres/Supabase/Airtable later without touching
// the rest of the app — just keep the saveLead/allLeads signatures.

import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";

const LEADS_FILE = "data/leads.jsonl";

export interface Lead {
  id: string;
  createdAt: string;
  name?: string;
  email: string;
  phone?: string;
  company?: string;
  auditedUrl: string;
  grade: string;
  overallScore: number;
  source: "widget" | "outbound";
  consent: boolean;
}

export async function saveLead(lead: Lead): Promise<void> {
  await mkdir(dirname(LEADS_FILE), { recursive: true });
  await appendFile(LEADS_FILE, JSON.stringify(lead) + "\n", "utf8");
}

export async function allLeads(): Promise<Lead[]> {
  try {
    const raw = await readFile(LEADS_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Lead);
  } catch {
    return [];
  }
}

// Tiny id generator that doesn't need randomness at import time.
let counter = 0;
export function newId(seed: string): string {
  counter += 1;
  const base = Buffer.from(seed).toString("base64url").slice(0, 8);
  return `lead_${base}${counter.toString(36)}`;
}
