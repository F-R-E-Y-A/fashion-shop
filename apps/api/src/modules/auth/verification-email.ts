import type { MailMessage } from '../../infra/mail/mail.service.js';

/** Composes the verification email; MailService only knows how to send, not what to say. */
export function buildVerificationEmail(params: { to: string; code: string }): MailMessage {
  const { to, code } = params;
  const subject = '[F.R.E.Y.A.] Mã xác minh email của bạn';
  const text = [
    'Bạn vừa đăng ký tài khoản tại F.R.E.Y.A.',
    `Mã xác minh của bạn là: ${code}`,
    'Mã có hiệu lực trong 10 phút. Nếu đã xin mã nhiều lần, hãy dùng mã trong thư mới nhất.',
    'Không chia sẻ mã này với bất kỳ ai, kể cả nhân viên F.R.E.Y.A.',
    'Nếu bạn không đăng ký, hãy bỏ qua thư này.',
  ].join('\n');
  const html = `
    <p>Bạn vừa đăng ký tài khoản tại <strong>F.R.E.Y.A.</strong></p>
    <p>Mã xác minh của bạn là: <strong style="font-size:1.25em;letter-spacing:0.2em">${code}</strong></p>
    <p>Mã có hiệu lực trong 10 phút. Nếu đã xin mã nhiều lần, hãy dùng mã trong thư mới nhất.</p>
    <p>Không chia sẻ mã này với bất kỳ ai, kể cả nhân viên F.R.E.Y.A.</p>
    <p>Nếu bạn không đăng ký, hãy bỏ qua thư này.</p>
  `.trim();

  return { to, subject, text, html };
}
