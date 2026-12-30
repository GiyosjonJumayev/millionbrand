// Runs once when the server starts: booking reminders go out by themselves, without an outside scheduler.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startReminders } = await import("./lib/booking");
    startReminders();
  }
}
