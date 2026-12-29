const encoder = new TextEncoder();

export function encodeBase64(value) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function wrapBase64(value) {
  return value.match(/.{1,76}/g)?.join('\r\n') || '';
}

function encodedHeader(value) {
  return `=?UTF-8?B?${encodeBase64(value)}?=`;
}

export function buildSmtpMessage({ username, recipient, replyTo, subject, html, attachments = [] }) {
  const headers = [
    `From: DFORM Website <${username}>`,
    `To: <${recipient}>`,
    `Reply-To: <${replyTo}>`,
    `Subject: ${encodedHeader(subject)}`,
    'MIME-Version: 1.0'
  ];
  let message;

  if (attachments.length) {
    const boundary = `dform-${crypto.randomUUID()}`;
    const parts = [
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(encodeBase64(html))
    ];
    for (const attachment of attachments) {
      parts.push(
        `--${boundary}`,
        `Content-Type: ${attachment.contentType}; name="${attachment.filename}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: attachment; filename="${attachment.filename}"`,
        '',
        wrapBase64(encodeBase64(attachment.content))
      );
    }
    parts.push(`--${boundary}--`);
    message = [
      ...headers,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      ...parts
    ].join('\r\n');
  } else {
    message = [
      ...headers,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(encodeBase64(html))
    ].join('\r\n');
  }

  return message.replace(/(^|\r\n)\./g, '$1..');
}
