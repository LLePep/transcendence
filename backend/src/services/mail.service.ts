import nodemailer, { Transporter } from 'nodemailer';

interface MailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  frontendUrl: string;
}

function getMailConfig(): MailConfig {
  return {
    host: process.env.SMTP_HOST || 'mailpit',
    port: Number(process.env.SMTP_PORT || 1025),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || '"Transcendence" <noreply@transcendence.local>',
    frontendUrl: (process.env.FRONTEND_URL || 'https://localhost:1026').replace(/\/+$/, ''),
  };
}

let transporter: Transporter | null = null;
let transporterKey = '';

/**
 * Lazily creates and returns the shared Nodemailer transporter using current env config.
 */
function getTransporter(): { transporter: Transporter; config: MailConfig } {
  const config = getMailConfig();
  const key = `${config.host}:${config.port}:${config.secure}:${config.user}:${config.pass}`;
  if (!transporter || transporterKey !== key) {
    transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(config.user && config.pass
        ? { auth: { user: config.user, pass: config.pass } }
        : {}),
    });
    transporterKey = key;
  }
  return { transporter, config };
}

/**
 * Sends a single email using the configured SMTP transporter.
 */
async function sendMail(to: string, subject: string, text: string, html: string): Promise<void> {
  const { transporter: client, config } = getTransporter();
  await client.sendMail({
    from: config.from,
    to,
    subject,
    text,
    html,
  });
}

/**
 * Sends an email verification code to a newly registered user.
 */
export async function sendVerificationEmail(to: string, code: string): Promise<void> {
  const subject = 'Vérifiez votre adresse e-mail';
  const text = `Votre code de vérification est : ${code}. Il expire dans 15 minutes.`;
  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Vérification de votre adresse e-mail</h2>
      <p>Utilisez le code ci-dessous pour vérifier votre adresse e-mail :</p>
      <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px;">${code}</p>
      <p>Ce code expire dans 15 minutes.</p>
    </div>
  `;
  await sendMail(to, subject, text, html);
}

/**
 * Sends a password reset link containing the raw reset token.
 */
export async function sendPasswordResetEmail(to: string, resetToken: string): Promise<void> {
  const { frontendUrl } = getMailConfig();
  const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
  const subject = 'Réinitialisez votre mot de passe';
  const text = `Cliquez sur le lien suivant pour réinitialiser votre mot de passe (valide 30 minutes) : ${resetUrl}`;
  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Réinitialisation du mot de passe</h2>
      <p>Vous avez demandé une réinitialisation de mot de passe. Cliquez sur le bouton ci-dessous pour choisir un nouveau mot de passe :</p>
      <p><a href="${resetUrl}" style="display: inline-block; padding: 10px 18px; background: #2563eb; color: #fff; text-decoration: none; border-radius: 6px;">Réinitialiser le mot de passe</a></p>
      <p>Ou copiez ce lien : ${resetUrl}</p>
      <p>Ce lien expire dans 30 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>
    </div>
  `;
  await sendMail(to, subject, text, html);
}

/**
 * Sends a 2FA one-time code by email.
 */
export async function sendTwoFactorCodeEmail(to: string, code: string): Promise<void> {
  const subject = 'Votre code de connexion 2FA';
  const text = `Votre code de vérification 2FA est : ${code}. Il expire dans 10 minutes.`;
  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Authentification à deux facteurs</h2>
      <p>Saisissez ce code pour finaliser votre connexion :</p>
      <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px;">${code}</p>
      <p>Ce code expire dans 10 minutes.</p>
    </div>
  `;
  await sendMail(to, subject, text, html);
}
