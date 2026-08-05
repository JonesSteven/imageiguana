export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { authStartupStatus } = await import("./lib/auth");
    const status = authStartupStatus();
    if (status === "disabled-fatal") {
      // Hard exit rather than throw: Next catches a thrown register() error and
      // leaves the process lingering; Docker's restart policy needs a real exit.
      console.error(
        "Refusing to start: APP_PASSWORD is not set and NODE_ENV=production. " +
          "This app requires a login password."
      );
      process.exit(1);
    }
    if (status !== "enabled") {
      console.warn(
        "[auth] APP_PASSWORD is not set — the app is completely unauthenticated."
      );
    }

    const { reconcileOnBoot } = await import("./lib/jobs/runner");
    await reconcileOnBoot().catch((err) => {
      console.error("Job reconciliation on boot failed:", err);
    });
  }
}
