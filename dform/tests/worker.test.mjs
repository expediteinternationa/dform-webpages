import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';

function createCareerStorage() {
  const objects = new Map();
  return {
    async get(key) {
      if (!objects.has(key)) return null;
      return { json: async () => JSON.parse(objects.get(key)) };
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

test('unauthenticated changes are rejected and deferred email forms fail explicitly', async () => {
  const env = createEnv();
  let response = await worker.fetch(new Request('https://example.test/career-admin/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ action: 'save', title: 'Unauthorized' })
  }), env);
  assert.equal(response.status, 403);

  response = await worker.fetch(new Request('https://example.test/appointment', {
    method: 'POST'
  }), env);
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Email submissions are not configured/);
});

test('career endpoints report a missing R2 binding', async () => {
  const env = createEnv();
  delete env.CAREER_DATA;

  let response = await worker.fetch(new Request('https://example.test/career-admin/'), env);
  assert.equal(response.status, 503);
  assert.match(await response.text(), /JSON storage is not configured/);

  response = await worker.fetch(new Request('https://example.test/api/career-openings'), env);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /storage is not configured/);
});
