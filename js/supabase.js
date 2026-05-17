// ── SUPABASE CONFIG ──────────────────────────────────────────
const SUPABASE_URL = 'https://jjwelobgykdlkelhybjx.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Impqd2Vsb2JneWtkbGtlbGh5Ymp4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg5ODYxNTQsImV4cCI6MjA5NDU2MjE1NH0.U_bdUZNlmiA5_dDB_j8Z6XDB22L37q06erSibtRDMVY';

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_KEY);
