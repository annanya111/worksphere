// Supabase Edge Function (Deno) equivalent for Admin-controlled Employee Management.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.47.10";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: "Missing Supabase Admin configuration." }),
      { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user: caller },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !caller) {
    return new Response(JSON.stringify({ error: "Invalid session" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const body = await req.json();
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const [{ data: callerProfile }, { data: callerMembership }] = await Promise.all([
    adminClient.from("profiles").select("is_active").eq("id", caller.id).maybeSingle(),
    adminClient
      .from("workspace_members")
      .select("id, role, is_active")
      .eq("workspace_id", body.workspaceId)
      .eq("user_id", caller.id)
      .maybeSingle(),
  ]);

  if (
    !callerProfile?.is_active ||
    !callerMembership?.is_active ||
    callerMembership.role !== "admin"
  ) {
    return new Response(
      JSON.stringify({ error: "Forbidden: Active company Admin required." }),
      { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  if (body.action === "create") {
    const emailLower = String(body.email || "").trim().toLowerCase();
    const { data: existingProfile } = await adminClient
      .from("profiles")
      .select("id")
      .ilike("email", emailLower)
      .maybeSingle();

    if (existingProfile) {
      return new Response(
        JSON.stringify({ error: "An account with this email already exists." }),
        { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let createdUserId: string | null = null;
    try {
      const { data: createdAuth, error: authCreateErr } =
        await adminClient.auth.admin.createUser({
          email: emailLower,
          password: body.temporaryPassword,
          email_confirm: true,
          user_metadata: {
            full_name: body.fullName,
            department: body.department ?? "General",
            job_title: body.jobTitle ?? "Employee",
            must_change_password: true,
          },
        });
      if (authCreateErr || !createdAuth.user) {
        throw new Error(authCreateErr?.message || "Failed to create account.");
      }
      createdUserId = createdAuth.user.id;

      await adminClient.from("profiles").upsert({
        id: createdUserId,
        email: emailLower,
        full_name: body.fullName,
        department: body.department ?? "General",
        job_title: body.jobTitle ?? "Employee",
        is_active: true,
        must_change_password: true,
      });

      const { data: memberRow, error: memErr } = await adminClient
        .from("workspace_members")
        .insert({
          workspace_id: body.workspaceId,
          user_id: createdUserId,
          role: body.role ?? "team_member",
          is_active: true,
        })
        .select()
        .single();
      if (memErr) throw memErr;

      await adminClient.from("activity_logs").insert({
        workspace_id: body.workspaceId,
        actor_id: caller.id,
        action: "employee_account_created",
        entity_type: "workspace_member",
        entity_id: memberRow.id,
        metadata: { name: body.fullName, role: body.role ?? "team_member" },
      });

      return new Response(
        JSON.stringify({ ok: true, userId: createdUserId, memberId: memberRow.id }),
        { status: 201, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    } catch (err) {
      if (createdUserId) {
        await adminClient.auth.admin.deleteUser(createdUserId);
      }
      return new Response(
        JSON.stringify({
          error: err instanceof Error ? err.message : "Provisioning failed.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
  }

  const { data: targetMembership } = await adminClient
    .from("workspace_members")
    .select("id, user_id, role, is_active")
    .eq("workspace_id", body.workspaceId)
    .eq("user_id", body.userId)
    .maybeSingle();

  if (!targetMembership) {
    return new Response(
      JSON.stringify({ error: "Employee not found in your organization." }),
      { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  if (body.action === "update") {
    if (body.userId === caller.id && !body.isActive) {
      return new Response(
        JSON.stringify({ error: "You cannot deactivate your own account." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { error: memUpdErr } = await adminClient
      .from("workspace_members")
      .update({
        role: body.role,
        is_active: body.isActive,
        deactivated_at: body.isActive ? null : new Date().toISOString(),
      })
      .eq("id", targetMembership.id)
      .eq("workspace_id", body.workspaceId);

    if (memUpdErr) {
      return new Response(JSON.stringify({ error: memUpdErr.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await adminClient
      .from("profiles")
      .update({
        full_name: body.fullName,
        department: body.department,
        job_title: body.jobTitle,
        is_active: body.isActive,
      })
      .eq("id", body.userId);

    await adminClient.auth.admin.updateUserById(body.userId, {
      ban_duration: body.isActive ? "none" : "876000h",
    });

    await adminClient.from("activity_logs").insert({
      workspace_id: body.workspaceId,
      actor_id: caller.id,
      action: body.isActive ? "employee_profile_updated" : "employee_deactivated",
      entity_type: "workspace_member",
      entity_id: targetMembership.id,
      metadata: { name: body.fullName, role: body.role, is_active: body.isActive },
    });

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (body.action === "reset_password") {
    const { data: targetProfile } = await adminClient
      .from("profiles")
      .select("full_name")
      .eq("id", body.userId)
      .maybeSingle();

    const { error: resetErr } = await adminClient.auth.admin.updateUserById(
      body.userId,
      {
        password: body.temporaryPassword,
        user_metadata: { must_change_password: true },
      }
    );
    if (resetErr) {
      return new Response(JSON.stringify({ error: resetErr.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await adminClient
      .from("profiles")
      .update({ must_change_password: true })
      .eq("id", body.userId);

    await adminClient.from("activity_logs").insert({
      workspace_id: body.workspaceId,
      actor_id: caller.id,
      action: "employee_password_reset",
      entity_type: "workspace_member",
      entity_id: targetMembership.id,
      metadata: { name: targetProfile?.full_name ?? "" },
    });

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ error: "Unsupported action" }), {
    status: 400,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
