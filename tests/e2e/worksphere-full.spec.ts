import { expect, test } from "@playwright/test";
import path from "path";

const screenshotDir = path.resolve("docs/screenshots/auth-portals");

test.describe("WorkSphere — Dual Auth Portals, Zero-Demo Verification & Responsiveness", () => {
  test("verifies auth guard, minimal /login entry, /admin/login, /employee/login, zero demo leakage, responsiveness, and zero console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      consoleErrors.push(err.message);
    });

    // 1. Unauthenticated redirect to minimal /login entry
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/overview");
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { name: /welcome to worksphere/i })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /employee login/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /admin login/i })).toBeVisible();

    // Ensure no synthetic demo mode or public registration exists
    await expect(page.getByText(/development preview/i)).toHaveCount(0);
    await expect(page.getByText(/load demo workspace/i)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /sign up|register/i })).toHaveCount(0);

    await page.screenshot({
      path: path.join(screenshotDir, "01-login-entry-desktop.png"),
      fullPage: true,
    });

    // 2. Public /register redirects cleanly back to /login
    await page.goto("/register");
    await expect(page).toHaveURL(/\/login$/);

    // 3. Employee Login Portal (strictly no Employee Sign Up / Registration / Activate / OTP)
    await page.getByRole("link", { name: /employee login/i }).click();
    await expect(page).toHaveURL(/\/employee\/login$/);
    await expect(
      page.getByRole("heading", { name: /employee login/i })
    ).toBeVisible();
    await expect(
      page.getByText("Accounts are created by your administrator.")
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /sign up/i })).toHaveCount(0);
    await expect(page.getByText(/activate account/i)).toHaveCount(0);

    const empPwd = page.getByLabel(/^password$/i);
    await expect(empPwd).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: /show password/i }).click();
    await expect(empPwd).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: /hide password/i }).click();
    await expect(empPwd).toHaveAttribute("type", "password");

    await page.screenshot({
      path: path.join(screenshotDir, "02-employee-login.png"),
      fullPage: true,
    });

    // 4. Admin Login Portal & New to WorkSphere? Sign Up -> /admin/signup
    await page.getByRole("link", { name: /admin login/i }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(
      page.getByRole("heading", { name: /admin login/i })
    ).toBeVisible();
    await expect(page.getByLabel(/company email/i)).toBeVisible();
    await expect(
      page.getByText("Accounts are created by your administrator.")
    ).toHaveCount(0);
    await expect(page.getByText("New to WorkSphere?")).toBeVisible();

    await page.screenshot({
      path: path.join(screenshotDir, "03-admin-login.png"),
      fullPage: true,
    });

    await page.getByRole("link", { name: /^sign up$/i }).click();
    await expect(page).toHaveURL(/\/admin\/signup$/);
    await expect(
      page.getByRole("heading", { name: /company admin sign up/i })
    ).toBeVisible();
    await expect(page.getByLabel(/company name/i)).toBeVisible();
    await expect(page.getByLabel(/administrator full name/i)).toBeVisible();
    await expect(page.getByLabel(/official company email/i)).toBeVisible();
    await expect(page.getByLabel(/^password$/i)).toBeVisible();
    await expect(page.getByLabel(/confirm password/i)).toBeVisible();

    await page.screenshot({
      path: path.join(screenshotDir, "05-admin-signup.png"),
      fullPage: true,
    });

    // 5. Tablet (768x1024) & Mobile (390x844) Responsiveness
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/employee/login");
    const tabletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(tabletOverflow).toBe(false);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(mobileOverflow).toBe(false);
    await page.screenshot({
      path: path.join(screenshotDir, "04-login-mobile.png"),
      fullPage: true,
    });

    expect(consoleErrors).toEqual([]);
  });

  test("live Supabase admin login & empty tenant check (requires live credentials)", async ({
    page,
  }) => {
    const email = process.env.E2E_COMPANY_A_ADMIN_EMAIL;
    const password = process.env.E2E_COMPANY_A_ADMIN_PASSWORD;
    test.skip(
      !email || !password,
      "Live Supabase credentials (E2E_COMPANY_A_ADMIN_EMAIL / E2E_COMPANY_A_ADMIN_PASSWORD) not configured."
    );

    await page.goto("/admin/login");
    await page.getByLabel(/company email/i).fill(email!);
    await page.getByLabel(/^password$/i).fill(password!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/overview$/);
    await expect(page.getByText("Pending Tasks")).toBeVisible();
  });
});
