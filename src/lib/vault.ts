import 'server-only'
import { createClient } from "@supabase/supabase-js";

const secretCache = new Map<string, { value: string; expiresAt: number }>();

export async function getVaultSecret(secretName: string): Promise<string> {
  const cached = secretCache.get(secretName);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error("Missing Supabase connection config for Vault lookup.");
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await admin.rpc("get_chakho_vault_secret", {
    p_name: secretName,
  });

  if (error || typeof data !== "string" || !data.trim()) {
    console.error("Supabase Vault lookup failed:", error?.message || "secret is empty");
    throw new Error(`Vault secret not found or Vault RPC is not installed: ${secretName}`);
  }

  secretCache.set(secretName, {
    value: data.trim(),
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  return data.trim();
}
