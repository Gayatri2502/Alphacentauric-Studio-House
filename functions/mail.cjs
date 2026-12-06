// Server-side MIME builder. Recipient addresses cannot contain header delimiters.
function buildMessage({to, subject, body, attachments = []}) {
  if (typeof to !== 'string' || !/^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(to)) throw new Error('A valid recipient email is required');
  if (typeof subject !== 'string' || !subject.trim() || /[\r\n]/.test(subject)) throw new Error('Invalid subject');
  if (typeof body !== 'string' || !body.trim()) throw new Error('Message body is required');
  const boundary = 'alpha_' + require('node:crypto').randomBytes(16).toString('hex');
  const lines = [`To: ${to}`, `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`, 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${boundary}"`, '', `--${boundary}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', Buffer.from(body).toString('base64').match(/.{1,76}/g).join('\r\n')];
  for (const attachment of attachments) {
    if (!/^[\w .-]+\.pdf$/i.test(attachment.name) || !Buffer.isBuffer(attachment.bytes)) throw new Error('Invalid PDF attachment');
    lines.push(`--${boundary}`, `Content-Type: application/pdf; name="${attachment.name}"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${attachment.name}"`, '', attachment.bytes.toString('base64').match(/.{1,76}/g)?.join('\r\n') || '');
  }
  lines.push(`--${boundary}--`, '');
  return Buffer.from(lines.join('\r\n')).toString('base64url');
}
module.exports = {buildMessage};
