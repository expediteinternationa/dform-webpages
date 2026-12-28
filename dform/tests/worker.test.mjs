import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';

function createDatabase() {
  const records = new Map();

  return {
    prepare(query) {
      return {
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        },
        async all() {
          const openings = [...records.values()].sort((left, right) => right.created_at.localeCompare(left.created_at));
          if (query.includes('WHERE active = 1')) {
            return { results: openings.filter(opening => opening.active === 1) };
          }
          return { results: openings };
        },
        async first() {
          if (query.includes('SELECT id FROM career_openings')) {
            const [id] = this.values;
            return records.has(id) ? { id } : null;
          }
          return null;
        },
        async run() {
          if (query.startsWith('INSERT')) {
            const [id, title, location, employment_type, description, active, created_at] = this.values;
            records.set(id, { id, title, location, employment_type, description, active, created_at });
            return { meta: { changes: 1 } };
          }
          if (query.startsWith('UPDATE')) {
            const [title, location, employment_type, description, active, id] = this.values;
            const existing = records.get(id);
            if (!existing) return { meta: { changes: 0 } };
            records.set(id, { ...existing, title, location, employment_type, description, active });
            return { meta: { changes: 1 } };
          }
          if (query.startsWith('DELETE')) {
            const [id] = this.values;
            const changes = records.delete(id) ? 1 : 0;
            return { meta: { changes } };
          }
          throw new Error(`Unhandled test query: ${query}`);
        }
      };
    }
  };
}

function createEnv() {
  return {
    DB: createDatabase(),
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
