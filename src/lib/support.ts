/** How people reach us, from SUPPORT_TELEGRAM (@name), SUPPORT_EMAIL and SUPPORT_PHONE. Each is optional. */
export function supportContacts() {
  const env = process.env;
  const telegram = (env.SUPPORT_TELEGRAM ?? "").trim().replace(/^(https?:\/\/)?t\.me\//, "").replace(/^@/, "");
  const email = (env.SUPPORT_EMAIL ?? "").trim();
  const phone = (env.SUPPORT_PHONE ?? "").trim();
  return {
    telegram: /^\w{4,32}$/.test(telegram) ? telegram : "",
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "",
    phone: /^\+?[\d\s()-]{7,20}$/.test(phone) ? phone : "",
  };
}
export const hasSupport = () => Object.values(supportContacts()).some(Boolean);
