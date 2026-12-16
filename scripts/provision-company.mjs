#!/usr/bin/env node
/**
 * WorkSphere — Protected Initial Company & Administrator Provisioning Script
 *
 * Server-side ONLY. Requires SUPABASE_URL (or VITE_SUPABASE_URL) and
 * SUPABASE_SERVICE_ROLE_KEY in environment (e.g., `node --env-file=.env scripts/provision-company.mjs ...`).
 *
 * Usage:
 *   node --env-file=.env scripts/provision-company.mjs \
 *     --company "Suro Bharati Sangeet Kala Kendra" \
 *     --email "admin@surobharati.org" \
 *     --name "Ananya Sen" \
 *     --password "StrongTempPassword1!" \
 *     --industry "Cultural & Music Education" \
 *     --location "Kolkata, India"
 */

import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = "true";
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function slugify(input) {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "company"}-${randomUUID().slice(0, 6)}`;
}

async function main() {
  const args = parseArgs(process.argv);
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "Missing SUPABASE_URL (or VITE_SUPABASE_URL) or SUPABASE_SERVICE_ROLE_KEY."
    );
    console.error(
      "Run with: node --env-file=.env scripts/provision-company.mjs --company ... --email ... --name ... --password ..."
    );
    process.exit(1);
  }

  const companyName = (args.company || "").trim();
  const adminEmail = (args.email || "").trim().toLowerCase();
  const adminName = (args.name || "").trim();
  const adminPassword = args.password || "";
  const department = (args.department || "Administration").trim();
  const jobTitle = (args.title || "Company Administrator").trim();
  const industry = (args.industry || "").trim();
  const location = (args.location || "").trim();
  const requirePasswordChange = args["require-password-change"] === "true";

  if (companyName.length < 2) {
    console.error("Error: --company must be at least 2 characters.");
    process.exit(1);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    console.error("Error: Provide a valid --email address.");
    process.exit(1);
  }
  if (adminName.length < 2) {
    console.error("Error: --name must be at least 2 characters.");
    process.exit(1);
  }
  if (adminPassword.length < 8 || !/[A-Z]/.test(adminPassword) || !/[0-9]/.test(adminPassword)) {
    console.error(
      "Error: --password must be at least 8 characters and include at least one uppercase letter and one number."
    );
    process.exit(1);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let createdUserId = null;
  let createdWorkspaceId = null;

  try {
    const { data: userData, error: userError } =
      await adminClient.auth.admin.createUser({
        email: adminEmail,
        password: adminPassword,
        email_confirm: true,
        user_metadata: {
          full_name: adminName,
          department,
          job_title: jobTitle,
          must_change_password: requirePasswordChange,
        },
      });

    if (userError || !userData.user) {
      throw new Error(userError?.message || "Failed to create Auth administrator account.");
    }

    createdUserId = userData.user.id;

    // Ensure profile row matches explicit administrative settings
    const { error: profileError } = await adminClient.from("profiles").upsert({
      id: createdUserId,
      email: adminEmail,
      full_name: adminName,
      department,
      job_title: jobTitle,
      is_active: true,
      must_change_password: requirePasswordChange,
    });

    if (profileError) {
      throw new Error(`Profile setup failed: ${profileError.message}`);
    }

    const personalWebmailDomains = new Set([
      "gmail.com",
      "yahoo.com",
      "outlook.com",
      "hotmail.com",
      "icloud.com",
      "live.com",
      "proton.me",
      "protonmail.com",
    ]);
    const emailDomain = adminEmail.split("@")[1] || "";
    const claimedDomain =
      emailDomain && !personalWebmailDomains.has(emailDomain) ? emailDomain : null;

    // Create isolated empty company workspace
    const { data: wsData, error: wsError } = await adminClient
      .from("workspaces")
      .insert({
        name: companyName,
        slug: slugify(companyName),
        description: `${companyName} private WorkSphere organization.`,
        contact_email: adminEmail,
        claimed_domain: claimedDomain,
        industry,
        location,
        is_demo: false,
        created_by: createdUserId,
      })
      .select()
      .single();

    if (wsError || !wsData) {
      throw new Error(`Company workspace creation failed: ${wsError?.message || "unknown error"}`);
    }

    createdWorkspaceId = wsData.id;

    // Assign administrator membership
    const { error: memberError } = await adminClient
      .from("workspace_members")
      .insert({
        workspace_id: createdWorkspaceId,
        user_id: createdUserId,
        role: "admin",
        is_active: true,
      });

    if (memberError) {
      throw new Error(`Admin membership creation failed: ${memberError.message}`);
    }

    await adminClient.from("activity_logs").insert({
      workspace_id: createdWorkspaceId,
      actor_id: createdUserId,
      action: "company_provisioned",
      entity_type: "workspace",
      entity_id: createdWorkspaceId,
      metadata: { name: companyName },
    });

    console.log("WorkSphere company workspace provisioned successfully (empty workspace):");
    console.log(`  Company ID:    ${createdWorkspaceId}`);
    console.log(`  Company Name:  ${companyName}`);
    console.log(`  Admin User ID: ${createdUserId}`);
    console.log(`  Admin Email:   ${adminEmail}`);
    console.log("  Portal URL:    /admin/login");
  } catch (err) {
    console.error("Provisioning failed — rolling back partial records...");
    if (createdWorkspaceId) {
      await adminClient.from("workspaces").delete().eq("id", createdWorkspaceId);
    }
    if (createdUserId) {
      await adminClient.auth.admin.deleteUser(createdUserId);
    }
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

void main();
