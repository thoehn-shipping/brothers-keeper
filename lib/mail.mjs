// Sends email through a Gmail account: EMAIL_USER (the address) and EMAIL_PASS (a Google "app password"), both set in Netlify.
// Until they're set this returns false, and the app offers the link to text or copy instead.
import nodemailer from "nodemailer";
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
export async function sendMail({ to, subject, lines, link, button }) {
  const { EMAIL_USER: user, EMAIL_PASS: pass } = process.env;
  if (!user || !pass) return false;
  const html = `<div style="font:16px/1.5 system-ui,sans-serif;max-width:480px;color:#1b1412">${lines.map(l => `<p>${esc(l)}</p>`).join("")}<p><a href="${esc(link)}" style="display:inline-block;background:#1b1412;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:600">${esc(button)}</a></p></div>`;
  try {
    await nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass.replace(/\s/g, "") }, connectionTimeout: 8000, socketTimeout: 8000 })
      .sendMail({ from: { name: "Brother's Keeper", address: user }, to, subject, text: [...lines, link].join("\n\n"), html });
    return true;
  } catch (e) { console.warn("mail", e.message); return false; }
}
export const mailReady = () => !!(process.env.EMAIL_USER && process.env.EMAIL_PASS);
