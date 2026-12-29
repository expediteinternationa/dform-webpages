import { connect } from 'cloudflare:sockets';

const encoder = new TextEncoder();

function createLineReader(reader) {
  const decoder = new TextDecoder();
  let buffer = '';

  return async function readLine() {
    while (true) {
      const lineEnd = buffer.indexOf('\r\n');
      if (lineEnd !== -1) {
        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        return line;
      }

      const { value, done } = await reader.read();
      if (done) throw new Error('SMTP connection closed unexpectedly.');
      buffer += decoder.decode(value, { stream: true });
    }
  };
}

async function readReply(readLine) {
  const lines = [];
  let line = await readLine();
  const match = /^(\d{3})([ -])/.exec(line);
  if (!match) throw new Error('SMTP server returned an invalid response.');

  const code = Number(match[1]);
  lines.push(line);
  while (line[3] === '-') {
    line = await readLine();
    if (line.slice(0, 3) !== String(code)) {
      throw new Error('SMTP server returned an invalid multiline response.');
    }
    lines.push(line);
  }

  return { code, lines };
}

async function expectReply(readLine, expectedCodes, operation) {
  const reply = await readReply(readLine);
  if (!expectedCodes.includes(reply.code)) {
    throw new Error(`SMTP ${operation} failed with response ${reply.code}.`);
  }
  return reply;
}

function base64(value) {
  const bytes = encoder.encode(value);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function wrapBase64(value) {
  return value.match(/.{1,76}/g)?.join('\r\n') || '';
}

async function writeLine(writer, value) {
  await writer.write(encoder.encode(`${value}\r\n`));
}

export async function sendSmtpEmail(env, { replyTo, html, subject }) {
  const host = env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(env.SMTP_PORT || 587);
  const username = env.SMTP_USERNAME || '';
  const password = env.SMTP_PASSWORD || '';
  const recipient = env.APPOINTMENT_RECEIVER || username;

  if (!username || !password || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP settings are incomplete.');
  }
  if (port === 25) throw new Error('SMTP port 25 is not supported by Cloudflare Workers.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyTo)) {
    throw new Error('SMTP email addresses are invalid.');
  }

  let socket = connect(
    { hostname: host, port },
    { secureTransport: port === 465 ? 'on' : 'starttls' }
  );
  let reader;
  let writer;

  try {
    await socket.opened;
    reader = socket.readable.getReader();
    writer = socket.writable.getWriter();
    let readLine = createLineReader(reader);

    await expectReply(readLine, [220], 'greeting');
    await writeLine(writer, 'EHLO dform.co.in');
    let ehlo = await expectReply(readLine, [250], 'EHLO');

    if (port !== 465) {
      if (!ehlo.lines.some(line => /(?:^|[ -])STARTTLS(?:\s|$)/i.test(line.slice(4)))) {
        throw new Error('SMTP server does not offer STARTTLS.');
      }
      await writeLine(writer, 'STARTTLS');
      await expectReply(readLine, [220], 'STARTTLS');

      reader.releaseLock();
      writer.releaseLock();
      socket = socket.startTls();
      await socket.opened;
      reader = socket.readable.getReader();
      writer = socket.writable.getWriter();
      readLine = createLineReader(reader);
      await writeLine(writer, 'EHLO dform.co.in');
      await expectReply(readLine, [250], 'EHLO after STARTTLS');
    }

    await writeLine(writer, 'AUTH LOGIN');
    await expectReply(readLine, [334], 'authentication');
    await writeLine(writer, base64(username));
    await expectReply(readLine, [334], 'username');
    await writeLine(writer, base64(password));
    await expectReply(readLine, [235], 'password');

    await writeLine(writer, `MAIL FROM:<${username}>`);
    await expectReply(readLine, [250], 'sender');
    await writeLine(writer, `RCPT TO:<${recipient}>`);
    await expectReply(readLine, [250, 251], 'recipient');
    await writeLine(writer, 'DATA');
    await expectReply(readLine, [354], 'message data');

    const message = [
      `From: DFORM Website <${username}>`,
      `To: <${recipient}>`,
      `Reply-To: <${replyTo}>`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(base64(html))
    ].join('\r\n').replace(/(^|\r\n)\./g, '$1..');
    await writer.write(encoder.encode(`${message}\r\n.\r\n`));
    await expectReply(readLine, [250], 'message delivery');
    await writeLine(writer, 'QUIT');
    await expectReply(readLine, [221], 'QUIT');
  } finally {
    if (reader) reader.releaseLock();
    if (writer) writer.releaseLock();
    await socket.close();
  }
}
