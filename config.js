// LAAPSA Servicio Tecnico — Supabase client config (PWA, static)
// The anon / publishable key is public by design. It is safe to ship
// in client code ONLY because Row Level Security is enabled on every
// table in supabase-schema.sql. NEVER put the service_role / secret
// key here, in any other file, in a repo, or in chat.
// Project: LAAPSA Servicio Tecnico, ref kvevtuyigwacndqfuiyo,
// region us-east-1, plan Free. Tables ARE applied in Supabase
// (2026-11-13, verified: 11 tables, RLS on all). No Auth users
// exist yet — use test mode, or create the 10 users first.
window.LAAPSA_CONFIG = {
  SUPABASE_URL: "https://kvevtuyigwacndqfuiyo.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_ZzQ6tfn87nKO9vgNKYY4bQ_0zz0QkY8",
  ZAFRA: "2025-2026",
  STORAGE_BUCKET_ANOMALIES: "anomaly-photos"
};
