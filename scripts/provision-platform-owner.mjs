/**
 * Server-side WorkSphere Platform Owner provisioning script.
 *
 * Security model:
 * - Creates or updates a dedicated Platform Owner account in Supabase Auth and
 *   activates its row in public.platform_owners using SUPABASE_SERVICE_ROLE_KEY.
 * - Passwords are NEVER accepted via CLI flags (--password is rejected) so they
 *   are never echoed or saved to shell/PowerShell history.
 * - Refuses to link an account that already belongs to any company workspace
 *   (enforces strict separation from company admin & employee accounts).
 *
 * Usage:
 *   node scripts/provision-platform-owner.mjs --email "developer@domain.com" --name "Platform Owner"
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .filter((l) => !l.startsWith("#"))
      .map((l) => {
        const idx = l.indexOf("=");
        return [l.slice(0, idx).trim(), l.slice(idx + 1).trim()];
      })
  );
}

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

function hasFlag(flag) {
  return process.argv.some(
    (arg) => arg === flag || arg.startsWith(`${flag}=`)
  );
}

function promptText(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    let value = "";
    process.stdin.resume();

    const onData = (chunk) => {
      const str = Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
      const newlineIdx = str.search(/[\r\n]/);
      if (newlineIdx !== -1) {
        value += str.slice(0, newlineIdx);
        process.stdin.pause();
        process.stdin.removeListener("data", onData);
        resolve(value.trim());
      } else {
        value += str;
      }
    };

    process.stdin.on("data", onData);
  });
}

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(
        new Error(
          "Interactive terminal (TTY) required for hidden password entry."
        )
      );
      return;
    }

    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = Boolean(stdin.isRaw);
    stdin.setRawMode(true);
    stdin.resume();

    const bytes = [];

    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(wasRaw);
      stdin.pause();
    };

    const onData = (chunk) => {
      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(String(chunk), "utf8");
      for (const byte of buf) {
        // Ctrl+C (ETX)
        if (byte === 3) {
          cleanup();
          process.stdout.write("\n");
          reject(new Error("Provisioning cancelled by user."));
          return;
        }
        // Enter (CR or LF)
        if (byte === 13 || byte === 10) {
          cleanup();
          process.stdout.write("\n");
          resolve(Buffer.from(bytes).toString("utf8"));
          return;
        }
        // Backspace (BS=8 or DEL=127)
        if (byte === 8 || byte === 127) {
          if (bytes.length > 0) {
            bytes.pop();
          }
          continue;
        }
        // Ignore control bytes < 32
        if (byte >= 32) {
          bytes.push(byte);
        }
      }
    };

    stdin.on("data", onData);
  });
}

function validatePasswordStrength(pwd) {
  if (pwd.length < 10) {
    return "Password must be at least 10 characters long.";
  }
  if (!/[A-Z]/.test(pwd) || !/[a-z]/.test(pwd) || !/[0-9]/.test(pwd)) {
    return "Password must include uppercase, lowercase, and numeric characters.";
  }
  return null;
}

if (hasFlag("--password") || hasFlag("-p")) {
  console.error(
    "Security error: --password CLI argument is disabled so passwords are never saved in terminal history.\nRe-run without --password to enter your password securely via masked prompt."
  );
  process.exit(1);
}

const fileEnv = loadEnv();
const supabaseUrl =
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  fileEnv.VITE_SUPABASE_URL;
const serviceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || fileEnv.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment / .env."
  );
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function findUserByEmail(targetEmail) {
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw error;
    const users = data?.users ?? [];
    const match = users.find(
      (u) => (u.email || "").toLowerCase() === targetEmail
    );
    if (match) return match;
    if (users.length < 200) return null;
    page += 1;
  }
}

async function main() {
  const emailArg = (getArg("--email") || "").trim().toLowerCase();
  const nameArg = (getArg("--name") || "").trim();

  const email = (
    emailArg || (await promptText("Dedicated Platform Owner email: "))
  )
    .trim()
    .toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("A valid dedicated developer email address is required.");
  }

  const fullName =
    nameArg ||
    (await promptText("Platform Owner display name [WorkSphere Platform Owner]: ")) ||
    "WorkSphere Platform Owner";

  const password = await promptHidden(
    "Enter password (input hidden, not saved to history): "
  );
  const strengthError = validatePasswordStrength(password);
  if (strengthError) {
    throw new Error(strengthError);
  }

  const confirmPassword = await promptHidden("Confirm password: ");
  if (password !== confirmPassword) {
    throw new Error("Passwords do not match.");
  }

  let user = await findUserByEmail(email);

  if (user) {
    // Enforce separation from company administrator / employee accounts
    const { data: memberships, error: memErr } = await admin
      .from("workspace_members")
      .select("workspace_id, role")
      .eq("user_id", user.id);

    if (memErr) throw memErr;
    if (memberships && memberships.length > 0) {
      throw new Error(
        `Refusing to provision ${email}: this email already belongs to a company workspace member (${memberships
          .map((m) => m.role)
          .join(", ")}). Use a dedicated developer email separate from company accounts.`
      );
    }

    const { error: updErr } = await admin.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (updErr) throw updErr;
  } else {
    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
    if (createErr || !created.user) {
      throw createErr ?? new Error("Failed to create Platform Owner user.");
    }
    user = created.user;
  }

  const { error: profErr } = await admin.from("profiles").upsert({
    id: user.id,
    email,
    full_name: fullName,
    department: "Platform Operations",
    job_title: "Platform Owner",
    is_active: true,
    must_change_password: false,
  });
  if (profErr) throw profErr;

  const { error: poErr } = await admin.from("platform_owners").upsert({
    user_id: user.id,
    email,
    label: fullName,
    is_active: true,
  });
  if (poErr) throw poErr;

  console.log(
    `Platform Owner provisioned securely for ${email} (${user.id}).`
  );
  console.log("Portal URL: /developer/support");
}

main().catch((err) => {
  console.error(
    "Provisioning failed:",
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});
