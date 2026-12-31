import type { MailMessage } from '../../infra/mail/mail.service.js';

/** Composes the password-reset email; MailService only knows how to send, not what to say. */
export function buildPasswordResetEmail(params: { to: string; code: string }): MailMessage {
  const { to, code } = params;
  const subject = '[F.R.E.Y.A.] Mã đặt lại mật khẩu của bạn';
  const text = [
    'Có yêu cầu đặt lại mật khẩu cho tài khoản F.R.E.Y.A. của bạn.',
    `Mã đặt lại mật khẩu của bạn là: ${code}`,
    'Mã có hiệu lực trong 10 phút. Nếu đã xin mã nhiều lần, hãy dùng mã trong thư mới nhất.',
    'Không chia sẻ mã này với bất kỳ ai, kể cả nhân viên F.R.E.Y.A.',
    'Nếu bạn không yêu cầu, hãy bỏ qua thư này; mật khẩu của bạn không đổi.',
  ].join('\n');
  const html = `
    <p>Có yêu cầu đặt lại mật khẩu cho tài khoản F.R.E.Y.A. của bạn.</p>
    <p>Mã đặt lại mật khẩu của bạn là: <strong style="font-size:1.25em;letter-spacing:0.2em">${code}</strong></p>
    <p>Mã có hiệu lực trong 10 phút. Nếu đã xin mã nhiều lần, hãy dùng mã trong thư mới nhất.</p>
    <p>Không chia sẻ mã này với bất kỳ ai, kể cả nhân viên F.R.E.Y.A.</p>
    <p>Nếu bạn không yêu cầu, hãy bỏ qua thư này; mật khẩu của bạn không đổi.</p>
  `.trim();

  return { to, subject, text, html };
}

/** Composes the notification email sent AFTER a successful password reset. Contains NO credentials. */
export function buildPasswordChangedEmail(params: { to: string; changedAt: Date }): MailMessage {
  const { to, changedAt } = params;
  const timeString = changedAt.toISOString();
  const subject = '[F.R.E.Y.A.] Mật khẩu tài khoản của bạn đã được thay đổi';
  const text = [
    'Mật khẩu tài khoản F.R.E.Y.A. của bạn đã được thay đổi thành công.',
    `Thời điểm: ${timeString}`,
    'Nếu bạn không thực hiện thay đổi này, tài khoản của bạn có thể đã bị xâm nhập.',
    'Vui lòng liên hệ ngay với bộ phận hỗ trợ khách hàng F.R.E.Y.A. qua email freya.shop.bdt@gmail.com để được hỗ trợ.',
  ].join('\n');
  const html = `
    <p>Mật khẩu tài khoản <strong>F.R.E.Y.A.</strong> của bạn đã được thay đổi thành công.</p>
    <p>Thời điểm: <code>${timeString}</code></p>
    <p>Nếu bạn không thực hiện thay đổi này, tài khoản của bạn có thể đã bị xâm nhập.</p>
    <p>Vui lòng liên hệ ngay với bộ phận hỗ trợ khách hàng F.R.E.Y.A. qua email <strong>freya.shop.bdt@gmail.com</strong> để được hỗ trợ.</p>
  `.trim();

  return { to, subject, text, html };
}
