import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const createEmployeeSchema = z.object({
  action: z.literal("create"),
  workspaceId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  temporaryPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Include at least one uppercase letter")
    .regex(/[0-9]/, "Include at least one number"),
  department: z.string().trim().min(2).max(80).default("General"),
  jobTitle: z.string().trim().min(2).max(80).default("Employee"),
  role: z.enum(["admin", "project_manager", "team_member", "viewer"]).default("team_member"),
});

const updateEmployeeSchema = z.object({
  action: z.literal("update"),
  workspaceId: z.string().uuid(),
  memberId: z.string().uuid(),
  userId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(100),
  department: z.string().trim().min(2).max(80),
  jobTitle: z.string().trim().min(2).max(80),
  role: z.enum(["admin", "project_manager", "team_member", "viewer"]),
  isActive: z.boolean(),
});

const resetPasswordSchema = z.object({
  action: z.literal("reset_password"),
  workspaceId: z.string().uuid(),
  userId: z.string().uuid(),
  temporaryPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Include at least one uppercase letter")
    .regex(/[0-9]/, "Include at least one number"),
});

const payloadSchema = z.discriminatedUnion("action", [
  createEmployeeSchema,
  updateEmployeeSchema,
  resetPasswordSchema,
]);

export function OPTIONS(): Response {
  return new Response(null, { status: 204 });
}

export async function POST(req: Request): Promise<Response> {

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseAnonKey =
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return Response.json(
      {
        error:
          "Server-side Supabase Admin credentials (SUPABASE_SERVICE_ROLE_KEY) are not configured.",
      },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return Response.json({ error: "Authentication token required." }, { status: 401 });
  }

  let parsed: z.infer<typeof payloadSchema>;
  try {
    parsed = payloadSchema.parse(await req.json());
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Invalid request payload." },
      { status: 400 }
    );
  }

  // 1. Verify caller identity using caller-scoped client
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });

  const {
    data: { user: caller },
    error: authError,
  } = await userClient.auth.getUser(token);

  if (authError || !caller) {
    return Response.json({ error: "Invalid or expired session." }, { status: 401 });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 2. Verify caller is an ACTIVE Admin of the requested tenant workspace
  const [{ data: callerProfile }, { data: callerMembership }] = await Promise.all([
    adminClient
      .from("profiles")
      .select("is_active")
      .eq("id", caller.id)
      .maybeSingle(),
    adminClient
      .from("workspace_members")
      .select("id, role, is_active")
      .eq("workspace_id", parsed.workspaceId)
      .eq("user_id", caller.id)
      .maybeSingle(),
  ]);

  if (
    !callerProfile?.is_active ||
    !callerMembership?.is_active ||
    callerMembership.role !== "admin"
  ) {
    return Response.json(
      { error: "Forbidden: Only active company Administrators may manage employees." },
      { status: 403 }
    );
  }

  // 3. Handle create
  if (parsed.action === "create") {
    const emailLower = parsed.email.trim().toLowerCase();

    // Prevent cross-tenant hijacking if email already exists in another organization
    const { data: existingProfile } = await adminClient
      .from("profiles")
      .select("id")
      .ilike("email", emailLower)
      .maybeSingle();

    if (existingProfile) {
      return Response.json(
        {
          error:
            "An account with this company email already exists in WorkSphere. Each employee requires a unique account email.",
        },
        { status: 409 }
      );
    }

    let createdUserId: string | null = null;
    try {
      const { data: createdAuth, error: createAuthErr } =
        await adminClient.auth.admin.createUser({
          email: emailLower,
          password: parsed.temporaryPassword,
          email_confirm: true,
          user_metadata: {
            full_name: parsed.fullName,
            department: parsed.department,
            job_title: parsed.jobTitle,
            must_change_password: true,
          },
        });

      if (createAuthErr || !createdAuth.user) {
        throw new Error(createAuthErr?.message || "Could not provision auth account.");
      }

      createdUserId = createdAuth.user.id;

      const { error: profErr } = await adminClient.from("profiles").upsert({
        id: createdUserId,
        email: emailLower,
        full_name: parsed.fullName,
        department: parsed.department,
        job_title: parsed.jobTitle,
        is_active: true,
        must_change_password: true,
      });
      if (profErr) throw profErr;

      const { data: memberRow, error: memErr } = await adminClient
        .from("workspace_members")
        .insert({
          workspace_id: parsed.workspaceId,
          user_id: createdUserId,
          role: parsed.role,
          is_active: true,
        })
        .select()
        .single();

      if (memErr) throw memErr;

      // Never store passwords in audit logs or metadata
      await adminClient.from("activity_logs").insert({
        workspace_id: parsed.workspaceId,
        actor_id: caller.id,
        action: "employee_account_created",
        entity_type: "workspace_member",
        entity_id: memberRow.id,
        metadata: {
          name: parsed.fullName,
          role: parsed.role,
        },
      });

      return Response.json(
        {
          ok: true,
          userId: createdUserId,
          memberId: memberRow.id,
        },
        { status: 201 }
      );
    } catch (err) {
      if (createdUserId) {
        await adminClient.auth.admin.deleteUser(createdUserId);
      }
      return Response.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Failed to provision employee account cleanly.",
        },
        { status: 500 }
      );
    }
  }

  // 4. Verify target user strictly belongs to caller's workspace (prevent cross-tenant manipulation)
  const { data: targetMembership } = await adminClient
    .from("workspace_members")
    .select("id, user_id, role, is_active")
    .eq("workspace_id", parsed.workspaceId)
    .eq("user_id", parsed.userId)
    .maybeSingle();

  if (!targetMembership) {
    return Response.json(
      { error: "Employee does not belong to your organization." },
      { status: 404 }
    );
  }

  if (parsed.action === "update") {
    if (targetMembership.id !== parsed.memberId) {
      return Response.json({ error: "Membership identifier mismatch." }, { status: 400 });
    }

    if (parsed.userId === caller.id && !parsed.isActive) {
      return Response.json(
        { error: "You cannot deactivate your own administrator account." },
        { status: 400 }
      );
    }

    // Protect last active company admin
    const isDemotingOrDeactivatingAdmin =
      targetMembership.role === "admin" &&
      targetMembership.is_active &&
      (parsed.role !== "admin" || !parsed.isActive);

    if (isDemotingOrDeactivatingAdmin) {
      const { count } = await adminClient
        .from("workspace_members")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", parsed.workspaceId)
        .eq("role", "admin")
        .eq("is_active", true)
        .neq("user_id", parsed.userId);

      if ((count ?? 0) === 0) {
        return Response.json(
          { error: "Cannot demote or deactivate the last active company administrator." },
          { status: 400 }
        );
      }
    }

    const { error: memUpdErr } = await adminClient
      .from("workspace_members")
      .update({
        role: parsed.role,
        is_active: parsed.isActive,
        deactivated_at: parsed.isActive ? null : new Date().toISOString(),
      })
      .eq("id", targetMembership.id)
      .eq("workspace_id", parsed.workspaceId);

    if (memUpdErr) {
      return Response.json({ error: memUpdErr.message }, { status: 400 });
    }

    const { error: profUpdErr } = await adminClient
      .from("profiles")
      .update({
        full_name: parsed.fullName,
        department: parsed.department,
        job_title: parsed.jobTitle,
        is_active: parsed.isActive,
      })
      .eq("id", parsed.userId);

    if (profUpdErr) {
      return Response.json({ error: profUpdErr.message }, { status: 400 });
    }

    // Sync Supabase Auth ban state so deactivated users cannot sign in or refresh sessions
    await adminClient.auth.admin.updateUserById(parsed.userId, {
      ban_duration: parsed.isActive ? "none" : "876000h",
      user_metadata: {
        full_name: parsed.fullName,
        department: parsed.department,
        job_title: parsed.jobTitle,
      },
    });

    await adminClient.from("activity_logs").insert({
      workspace_id: parsed.workspaceId,
      actor_id: caller.id,
      action: parsed.isActive ? "employee_profile_updated" : "employee_deactivated",
      entity_type: "workspace_member",
      entity_id: targetMembership.id,
      metadata: {
        name: parsed.fullName,
        role: parsed.role,
        is_active: parsed.isActive,
      },
    });

    return Response.json({ ok: true });
  }

  // 5. Handle password reset
  if (parsed.action === "reset_password") {
    const { data: targetProfile } = await adminClient
      .from("profiles")
      .select("full_name")
      .eq("id", parsed.userId)
      .maybeSingle();

    // updateUserById with a new password invalidates old credentials & revokes refresh sessions
    const { error: resetErr } = await adminClient.auth.admin.updateUserById(
      parsed.userId,
      {
        password: parsed.temporaryPassword,
        user_metadata: { must_change_password: true },
      }
    );
    if (resetErr) {
      return Response.json({ error: resetErr.message }, { status: 400 });
    }

    const { error: flagErr } = await adminClient
      .from("profiles")
      .update({ must_change_password: true })
      .eq("id", parsed.userId);

    if (flagErr) {
      return Response.json({ error: flagErr.message }, { status: 400 });
    }

    await adminClient.from("activity_logs").insert({
      workspace_id: parsed.workspaceId,
      actor_id: caller.id,
      action: "employee_password_reset",
      entity_type: "workspace_member",
      entity_id: targetMembership.id,
      metadata: { name: targetProfile?.full_name ?? "" },
    });

    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unsupported action" }, { status: 400 });
}
