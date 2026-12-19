export interface SendPasswordResetEmailParams {
  to: string;
  resetUrl: string;
  expiresMinutes: number;
}

export async function sendPasswordResetEmail(
  params: SendPasswordResetEmailParams
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "RESEND_API_KEY is not configured. Add RESEND_API_KEY to .env.local (and Vercel Environment Variables) to send password reset emails."
    );
  }

  const from =
    process.env.RESEND_FROM_EMAIL?.trim() || "Kasvyn <onboarding@resend.dev>";

  const subject = "Reset your Kasvyn password";
  const text = [
    "You requested a password reset for your private Kasvyn dashboard.",
    "",
    `Open this one-time link within ${params.expiresMinutes} minutes to set a new password:`,
    params.resetUrl,
    "",
    "If you did not request this, you can safely ignore this email — your current password will remain unchanged.",
  ].join("\n");

  const html = `
<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#F6F7FB;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827;">
    <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border:1px solid #E6E8F0;border-radius:16px;padding:28px;">
      <div style="display:inline-block;width:44px;height:44px;line-height:44px;text-align:center;border-radius:12px;background:#6558D3;color:#FFFFFF;font-size:20px;font-weight:800;">K</div>
      <h1 style="margin:16px 0 8px;font-size:20px;line-height:1.3;color:#111827;">Reset your Kasvyn password</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4B5563;">
        We received a request to reset the owner password for your private Kasvyn financial dashboard. This link expires in <strong>${params.expiresMinutes} minutes</strong> and can only be used once.
      </p>
      <a href="${params.resetUrl}" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#6558D3;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;">
        Set a new password
      </a>
      <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:#6B7280;word-break:break-all;">
        If the button does not work, copy and paste this link into your browser:<br />
        ${params.resetUrl}
      </p>
      <hr style="margin:22px 0;border:none;border-top:1px solid #ECEEF5;" />
      <p style="margin:0;font-size:12px;color:#6B7280;">
        If you did not request this password reset, ignore this email. Your existing password remains active.
      </p>
    </div>
  </body>
</html>`.trim();

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject,
      html,
      text,
    }),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as {
      message?: string;
    };
    throw new Error(
      errBody.message || `Resend API failed with HTTP ${res.status}.`
    );
  }
}
