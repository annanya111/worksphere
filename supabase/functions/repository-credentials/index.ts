// Supabase Edge Function (Deno) for Encrypted Repository Credentials Vault
// Encrypts/decrypts credential passwords using AES-256-GCM with a server-side
// REPOSITORY_VAULT_KEY secret and a fresh 12-byte random IV per encryption.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.47.10";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function importVaultKey(): Promise<CryptoKey | null> {
  const rawSecret = (Deno.env.get("REPOSITORY_VAULT_KEY") ?? "").trim();
  if (!rawSecret) return null;

  let keyBytes: Uint8Array | null = null;
  if (/^[0-9a-fA-F]{64}$/.test(rawSecret)) {
    keyBytes = hexToBytes(rawSecret);
  } else {
    try {
      const decoded = base64ToBytes(rawSecret);
      if (decoded.length === 32) {
        keyBytes = decoded;
      }
    } catch {
      keyBytes = null;
    }
  }

  if (!keyBytes || keyBytes.length !== 32) {
    return null;
  }

  return await crypto.subtle.importKey(
    "raw",
    keyBytes.buffer as ArrayBuffer,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptPassword(
  plaintext: string,
  key: CryptoKey
): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    iv: bytesToBase64(iv),
  };
}

async function decryptPassword(
  ciphertextB64: string,
  ivB64: string,
  key: CryptoKey
): Promise<string> {
  const iv = base64ToBytes(ivB64);
  const ciphertext = base64ToBytes(ciphertextB64);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext
  );
  return new TextDecoder().decode(plainBuffer);
}

function validateOptionalHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Website URL must start with http:// or https://");
  }
  return trimmed;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ error: "Server Supabase configuration missing." }, 503);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user: caller },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !caller) {
    return jsonResponse({ error: "Invalid authentication session." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const action = String(body.action ?? "");
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const vaultKey = await importVaultKey();

  // Check vault configuration + database table availability without exposing key material
  if (action === "status") {
    if (!vaultKey) {
      return jsonResponse({ configured: false, reason: "vault_key_missing" }, 200);
    }
    const { error: tblErr } = await adminClient
      .from("repository_credential_secrets")
      .select("item_id")
      .limit(0);
    if (tblErr) {
      return jsonResponse({ configured: false, reason: "vault_migration_pending" }, 200);
    }
    return jsonResponse({ configured: true }, 200);
  }

  if (!vaultKey) {
    return jsonResponse(
      { error: "Credential encryption vault is not configured on the server." },
      503
    );
  }

  const workspaceId = String(body.workspaceId ?? "").trim();
  if (!workspaceId) {
    return jsonResponse({ error: "workspaceId is required." }, 400);
  }

  // Verify caller is an active profile AND active member of target company workspace
  const [{ data: callerProfile }, { data: callerMembership }] = await Promise.all([
    adminClient.from("profiles").select("id, is_active").eq("id", caller.id).maybeSingle(),
    adminClient
      .from("workspace_members")
      .select("id, role, is_active")
      .eq("workspace_id", workspaceId)
      .eq("user_id", caller.id)
      .maybeSingle(),
  ]);

  if (!callerProfile?.is_active || !callerMembership?.is_active) {
    return jsonResponse(
      { error: "Forbidden: Active organization membership required." },
      403
    );
  }

  // Helper: check project membership/visibility inside workspace
  async function checkProjectAccess(projectId: string | null): Promise<boolean> {
    if (!projectId) return true;
    const { data: proj } = await adminClient
      .from("projects")
      .select("id, workspace_id, is_restricted, manager_id")
      .eq("id", projectId)
      .maybeSingle();

    if (!proj || proj.workspace_id !== workspaceId) return false;
    if (!proj.is_restricted || callerMembership!.role === "admin" || proj.manager_id === caller.id) {
      return true;
    }
    const { data: pm } = await adminClient
      .from("project_members")
      .select("id")
      .eq("project_id", projectId)
      .eq("user_id", caller.id)
      .maybeSingle();
    return Boolean(pm);
  }

  // --------------------------------------------------------------------------
  // SAVE (Create or Update encrypted Credential entry)
  // --------------------------------------------------------------------------
  if (action === "save") {
    if (callerMembership.role === "viewer") {
      return jsonResponse(
        { error: "Forbidden: Viewer accounts cannot create or modify credentials." },
        403
      );
    }

    const itemId = body.id ? String(body.id).trim() : null;
    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();
    const username = String(body.username ?? "").trim();
    const password = typeof body.password === "string" ? body.password : "";
    const projectId = body.projectId ? String(body.projectId).trim() : null;
    const visibility = String(body.visibility ?? "selected").trim();
    const rawTags = Array.isArray(body.tags) ? body.tags : [];
    const tags = Array.from(
      new Set(rawTags.map((t) => String(t).trim()).filter(Boolean))
    ).slice(0, 20);

    if (title.length < 2 || title.length > 140) {
      return jsonResponse({ error: "Title must be between 2 and 140 characters." }, 400);
    }
    if (username.length > 320) {
      return jsonResponse({ error: "Username/email must be 320 characters or fewer." }, 400);
    }
    if (visibility !== "private" && visibility !== "selected") {
      return jsonResponse(
        { error: "Credentials must be scoped to Private or Selected employees." },
        400
      );
    }

    let websiteUrl = "";
    try {
      websiteUrl = validateOptionalHttpUrl(String(body.websiteUrl ?? ""));
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Invalid website URL." },
        400
      );
    }

    if (!(await checkProjectAccess(projectId))) {
      return jsonResponse(
        { error: "Selected project does not exist in this company or is inaccessible." },
        403
      );
    }

    const rawSharedIds = Array.isArray(body.sharedUserIds) ? body.sharedUserIds : [];
    const candidateSharedIds = Array.from(
      new Set(
        rawSharedIds
          .map((uid) => String(uid).trim())
          .filter((uid) => Boolean(uid) && uid !== caller.id)
      )
    );

    if (visibility === "selected" && candidateSharedIds.length > 0) {
      const { data: validMembers, error: memberCheckErr } = await adminClient
        .from("workspace_members")
        .select("user_id, profile:profiles!workspace_members_user_id_fkey(is_active)")
        .eq("workspace_id", workspaceId)
        .eq("is_active", true)
        .in("user_id", candidateSharedIds);

      if (memberCheckErr) {
        return jsonResponse({ error: "Failed to verify shared employees." }, 500);
      }

      const validActiveSet = new Set(
        (validMembers ?? [])
          .filter((m) => {
            const prof = Array.isArray(m.profile) ? m.profile[0] : m.profile;
            return Boolean(prof && (prof as { is_active?: boolean }).is_active);
          })
          .map((m) => m.user_id as string)
      );

      const invalid = candidateSharedIds.filter((uid) => !validActiveSet.has(uid));
      if (invalid.length > 0) {
        return jsonResponse(
          { error: "Credentials can only be shared with active employees in your company." },
          403
        );
      }
    }

    // UPDATE existing credential
    if (itemId) {
      const { data: existing, error: fetchErr } = await adminClient
        .from("repository_items")
        .select("id, workspace_id, category, visibility, created_by, has_credential_password")
        .eq("id", itemId)
        .maybeSingle();

      if (fetchErr || !existing || existing.workspace_id !== workspaceId) {
        return jsonResponse({ error: "Credential resource not found." }, 404);
      }
      if (existing.category !== "Credentials") {
        return jsonResponse({ error: "Resource is not a credential entry." }, 400);
      }

      const canManage =
        existing.created_by === caller.id ||
        (existing.visibility !== "private" && callerMembership.role === "admin");

      if (!canManage) {
        return jsonResponse(
          { error: "Forbidden: Only the owner or a company admin may edit this credential." },
          403
        );
      }

      if (!existing.has_credential_password && !password) {
        return jsonResponse({ error: "Password is required." }, 400);
      }

      let encrypted: { ciphertext: string; iv: string } | null = null;
      if (password.length > 0) {
        encrypted = await encryptPassword(password, vaultKey);
      }

      const { error: updErr } = await adminClient
        .from("repository_items")
        .update({
          project_id: projectId,
          title,
          description,
          website_url: websiteUrl,
          tags,
          visibility,
          credential_username: username,
          has_credential_password: existing.has_credential_password || Boolean(encrypted),
        })
        .eq("id", itemId)
        .eq("workspace_id", workspaceId);

      if (updErr) {
        return jsonResponse({ error: updErr.message }, 400);
      }

      if (encrypted) {
        const { error: secErr } = await adminClient
          .from("repository_credential_secrets")
          .upsert(
            {
              item_id: itemId,
              workspace_id: workspaceId,
              ciphertext: encrypted.ciphertext,
              iv: encrypted.iv,
              key_version: 1,
            },
            { onConflict: "item_id" }
          );
        if (secErr) {
          return jsonResponse({ error: "Failed to persist encrypted credential." }, 500);
        }
      }

      await adminClient.from("repository_item_members").delete().eq("item_id", itemId);
      const effectiveSharedIds = candidateSharedIds.filter(
        (uid) => uid !== existing.created_by
      );
      if (visibility === "selected" && effectiveSharedIds.length > 0) {
        const { error: memErr } = await adminClient.from("repository_item_members").insert(
          effectiveSharedIds.map((uid) => ({
            workspace_id: workspaceId,
            item_id: itemId,
            user_id: uid,
            added_by: caller.id,
          }))
        );
        if (memErr) {
          return jsonResponse({ error: memErr.message }, 400);
        }
      }

      await adminClient.from("activity_logs").insert({
        workspace_id: workspaceId,
        project_id: projectId,
        actor_id: caller.id,
        action: "credential_updated",
        entity_type: "repository_item",
        entity_id: itemId,
        metadata: { name: title, visibility, password_rotated: Boolean(encrypted) },
      });

      return jsonResponse({ itemId }, 200);
    }

    // CREATE new credential
    if (!password) {
      return jsonResponse({ error: "Password is required for a new credential." }, 400);
    }

    const encrypted = await encryptPassword(password, vaultKey);

    const { data: created, error: insErr } = await adminClient
      .from("repository_items")
      .insert({
        workspace_id: workspaceId,
        project_id: projectId,
        title,
        category: "Credentials",
        description,
        website_url: websiteUrl,
        tags,
        visibility,
        credential_username: username,
        has_credential_password: true,
        created_by: caller.id,
      })
      .select("id")
      .single();

    if (insErr || !created) {
      return jsonResponse({ error: insErr?.message ?? "Failed to create credential." }, 400);
    }

    const { error: secretErr } = await adminClient
      .from("repository_credential_secrets")
      .insert({
        item_id: created.id,
        workspace_id: workspaceId,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        key_version: 1,
      });

    if (secretErr) {
      await adminClient.from("repository_items").delete().eq("id", created.id);
      return jsonResponse({ error: "Failed to store encrypted secret." }, 500);
    }

    if (visibility === "selected" && candidateSharedIds.length > 0) {
      const { error: shareErr } = await adminClient.from("repository_item_members").insert(
        candidateSharedIds.map((uid) => ({
          workspace_id: workspaceId,
          item_id: created.id,
          user_id: uid,
          added_by: caller.id,
        }))
      );
      if (shareErr) {
        await adminClient.from("repository_items").delete().eq("id", created.id);
        return jsonResponse({ error: shareErr.message }, 400);
      }
    }

    await adminClient.from("activity_logs").insert({
      workspace_id: workspaceId,
      project_id: projectId,
      actor_id: caller.id,
      action: "credential_created",
      entity_type: "repository_item",
      entity_id: created.id,
      metadata: { name: title, visibility },
    });

    return jsonResponse({ itemId: created.id }, 200);
  }

  // --------------------------------------------------------------------------
  // REVEAL / COPY (Decrypt & audit without logging secret)
  // --------------------------------------------------------------------------
  if (action === "reveal" || action === "copy") {
    const itemId = String(body.itemId ?? "").trim();
    if (!itemId) {
      return jsonResponse({ error: "itemId is required." }, 400);
    }

    const { data: item, error: itemErr } = await adminClient
      .from("repository_items")
      .select("id, workspace_id, project_id, title, category, visibility, created_by, credential_username")
      .eq("id", itemId)
      .maybeSingle();

    if (itemErr || !item || item.workspace_id !== workspaceId) {
      return jsonResponse({ error: "Credential resource not found." }, 404);
    }
    if (item.category !== "Credentials") {
      return jsonResponse({ error: "Resource is not a credential entry." }, 400);
    }

    if (!(await checkProjectAccess(item.project_id as string | null))) {
      return jsonResponse({ error: "Forbidden: Linked project access denied." }, 403);
    }

    let authorized = item.created_by === caller.id || item.visibility === "company";
    if (!authorized && item.visibility === "selected") {
      const { data: shareRow } = await adminClient
        .from("repository_item_members")
        .select("id")
        .eq("item_id", item.id)
        .eq("user_id", caller.id)
        .maybeSingle();
      authorized = Boolean(shareRow);
    }

    if (!authorized) {
      return jsonResponse(
        { error: "Forbidden: You do not have access to reveal this credential." },
        403
      );
    }

    const { data: secretRow, error: secErr } = await adminClient
      .from("repository_credential_secrets")
      .select("ciphertext, iv")
      .eq("item_id", item.id)
      .maybeSingle();

    if (secErr || !secretRow) {
      return jsonResponse({ error: "Encrypted secret not found." }, 404);
    }

    let decryptedPassword: string;
    try {
      decryptedPassword = await decryptPassword(
        secretRow.ciphertext as string,
        secretRow.iv as string,
        vaultKey
      );
    } catch {
      return jsonResponse(
        { error: "Could not decrypt credential with configured vault key." },
        500
      );
    }

    // Record audit log WITHOUT recording password or secret material
    await adminClient.from("activity_logs").insert({
      workspace_id: workspaceId,
      project_id: item.project_id,
      actor_id: caller.id,
      action: action === "copy" ? "credential_copied" : "credential_revealed",
      entity_type: "repository_item",
      entity_id: item.id,
      metadata: { name: item.title },
    });

    return jsonResponse(
      {
        username: item.credential_username ?? "",
        password: decryptedPassword,
      },
      200
    );
  }

  return jsonResponse({ error: "Unsupported action" }, 400);
});
