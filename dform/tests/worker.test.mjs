import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';
import { buildSmtpMessage, encodeBase64 } from '../smtp-message.mjs';

function createCareerStorage() {
  const objects = new Map();
  return {
    async get(key) {
      return objects.get(key) ?? null;
    },
    async put(key, value) {
      objects.set(key, value);
    }
  };
}

function createEnv() {
  return {
    CAREER_DATA: createCareerStorage(),
    CAREER_ADMIN_USERNAME: 'test-admin',
    CAREER_ADMIN_PASSWORD: 'test-password',
    SESSION_SECRET: 'test-session-signing-secret',
    ASSETS: { fetch: async () => new Response('asset fallback') }
  };
}

function cookieFrom(response) {
  return response.headers.get('set-cookie').split(';')[0];
}

function csrfFrom(html) {
  const match = html.match(/name="csrf_token" value="([^"]+)"/);
  assert.ok(match, 'CSRF form token is present');
  return match[1];
}

test('SMTP career email contains the CV as a safely encoded MIME attachment', () => {
  const message = buildSmtpMessage({
    username: 'smtp@example.test',
    recipient: 'careers@example.test',
    replyTo: 'applicant@example.test',
    subject: 'New application\r\nBcc: attacker@example.test',
    html: '<h2>New Career Application</h2>',
    attachments: [{
      filename: 'resume.pdf',
      contentType: 'application/pdf',
      content: new Uint8Array([0, 1, 127])
    }]
  });

  assert.match(message, /Content-Type: multipart\/mixed; boundary="dform-[a-f0-9-]+"/);
  assert.match(message, /Content-Disposition: attachment; filename="resume\.pdf"/);
  assert.match(message, /Content-Type: application\/pdf; name="resume\.pdf"/);
  assert.match(message, /AAF\//);
  assert.doesNotMatch(message, /\r\nBcc: attacker@example\.test/);
});

test('SMTP credentials can be encoded for AUTH LOGIN', () => {
  assert.equal(encodeBase64('smtp@example.test'), 'c210cEBleGFtcGxlLnRlc3Q=');
  assert.equal(encodeBase64(new Uint8Array([0, 1, 127])), 'AAF/');
});

test('career admin login is served at the path without a trailing slash', async () => {
  const env = createEnv();
  const response = await worker.fetch(new Request('https://example.test/career-admin'), env);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Career Openings/);
});

test('admin login saves openings and exposes only active openings through the API', async () => {
  const env = createEnv();
  let response = await worker.fetch(new Request('https://example.test/career-admin/'), env);
  assert.equal(response.status, 200);
  const loginCsrf = csrfFrom(await response.text());
  const loginCookie = cookieFrom(response);

  response = await worker.fetch(new Request('https://example.test/career-admin/', {
    method: 'POST',
    headers: {
      Cookie: loginCookie,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      action: 'login',
      csrf_token: loginCsrf,
      username: env.CAREER_ADMIN_USERNAME,
      password: env.CAREER_ADMIN_PASSWORD
    })
  }), env);
  assert.equal(response.status, 303);
  const sessionCookie = cookieFrom(response);

  response = await worker.fetch(new Request('https://example.test/career-admin/', {
    headers: { Cookie: sessionCookie }
  }), env);
  assert.equal(response.status, 200);
  const adminHtml = await response.text();
  const csrf = csrfFrom(adminHtml);

  response = await worker.fetch(new Request('https://example.test/career-admin/', {
    method: 'POST',
    headers: {
      Cookie: sessionCookie,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      action: 'save',
      csrf_token: csrf,
      title: 'Test opening',
      location: 'Kolkata',
      employment_type: 'Full-time',
      description: 'A test role',
      active: '1'
    })
  }), env);
  assert.equal(response.status, 303);

  response = await worker.fetch(new Request('https://example.test/api/career-openings'), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.openings.length, 1);
  assert.equal(data.openings[0].title, 'Test opening');

  response = await worker.fetch(new Request('https://example.test/career-admin/', {
    method: 'POST',
    headers: {
      Cookie: sessionCookie,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      action: 'delete',
      csrf_token: csrf,
      id: data.openings[0].id
    })
  }), env);
  assert.equal(response.status, 303);

  response = await worker.fetch(new Request('https://example.test/api/career-openings'), env);
  assert.deepEqual((await response.json()).openings, []);
});

test('unauthenticated changes are rejected and career email requires SMTP credentials', async () => {
  const env = createEnv();
  let response = await worker.fetch(new Request('https://example.test/career-admin/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ action: 'save', title: 'Unauthorized' })
  }), env);
  assert.equal(response.status, 403);

  response = await worker.fetch(new Request('https://example.test/career', {
    method: 'POST'
  }), env);
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Career email is not configured/);
});

test('career applications require a supported CV no larger than 5 MB', async () => {
  const env = createEnv();
  env.SMTP_USERNAME = 'smtp@example.test';
  env.SMTP_PASSWORD = 'test-smtp-password';

  function makeApplication(cv) {
    const form = new FormData();
    form.set('name', 'Test Applicant');
    form.set('email', 'applicant@example.test');
    form.set('phone', '1234567890');
    form.set('position', 'Architect');
    if (cv) form.set('cv', cv);
    return new Request('https://example.test/career', { method: 'POST', body: form });
  }

  let response = await worker.fetch(makeApplication(null), env);
  assert.equal(response.status, 400);
  assert.match(await response.text(), /Please attach your CV/);

  response = await worker.fetch(makeApplication(new File(['resume'], 'resume.exe')), env);
  assert.equal(response.status, 400);
  assert.match(await response.text(), /Only DOC, DOCX and PDF files are allowed/);

  response = await worker.fetch(makeApplication(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'resume.pdf')), env);
  assert.equal(response.status, 413);
  assert.match(await response.text(), /5 MB or smaller/);
});

test('appointment requests validate form fields and require SMTP credentials', async () => {
  const env = createEnv();
  let response = await worker.fetch(new Request('https://example.test/appointment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ name: 'Test' })
  }), env);
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Appointment email is not configured/);

  env.SMTP_USERNAME = 'smtp@example.test';
  env.SMTP_PASSWORD = 'test-smtp-password';
  response = await worker.fetch(new Request('https://example.test/appointment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      name: 'Test',
      email: 'not-an-email',
      mobile: '1234567890',
      service: 'Architecture',
      date: '2026-12-30',
      time: '10:00',
      message: 'Appointment request'
    })
  }), env);
  assert.equal(response.status, 400);
  assert.match(await response.text(), /fill in all appointment fields correctly/);
});

test('contact requests validate form fields and require SMTP credentials', async () => {
  const env = createEnv();
  let response = await worker.fetch(new Request('https://example.test/send-mail', {
    method: 'GET'
  }), env);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), 'https://example.test/contact');

  const body = new URLSearchParams({
    name: 'Test',
    email: 'not-an-email',
    subject: 'Question',
    message: 'Contact request'
  });
  response = await worker.fetch(new Request('https://example.test/send-mail', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  }), env);
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Contact email is not configured/);

  env.SMTP_USERNAME = 'smtp@example.test';
  env.SMTP_PASSWORD = 'test-smtp-password';
  response = await worker.fetch(new Request('https://example.test/send-mail', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  }), env);
  assert.equal(response.status, 400);
  assert.match(await response.text(), /fill in all contact fields correctly/);
});

test('career endpoints report a missing KV binding', async () => {
  const env = createEnv();
  delete env.CAREER_DATA;

  let response = await worker.fetch(new Request('https://example.test/career-admin/'), env);
  assert.equal(response.status, 503);
  assert.match(await response.text(), /JSON storage is not configured/);

  response = await worker.fetch(new Request('https://example.test/api/career-openings'), env);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /storage is not configured/);
});
