const SESSION_COOKIE = 'dform_admin_session';
const LOGIN_CSRF_COOKIE = 'dform_login_csrf';
const OPENINGS_OBJECT_KEY = 'career-openings.json';
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const encoder = new TextEncoder();

class ValidationError extends Error {}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function base64UrlEncode(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function signToken(payload, secret) {
  const body = base64UrlEncode(encoder.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  return `${body}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function verifyToken(token, secret) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlDecode(parts[1]),
      encoder.encode(parts[0])
    );
    if (!valid) return null;
    return JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
  } catch {
    return null;
  }
}

function constantTimeEquals(left, right) {
  const a = encoder.encode(String(left));
  const b = encoder.encode(String(right));
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (a[index] || 0) ^ (b[index] || 0);
  }
  return difference === 0;
}

function cookieValue(request, name) {
  const cookies = request.headers.get('Cookie') || '';
  for (const cookie of cookies.split(';')) {
    const separator = cookie.indexOf('=');
    if (separator !== -1 && cookie.slice(0, separator).trim() === name) {
      return cookie.slice(separator + 1).trim();
    }
  }
  return '';
}

function cookieHeader(request, name, value, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function htmlResponse(body, status = 200, headers = {}) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      ...headers
    }
  });
}

function textResponse(body, status) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

async function successAssetPage(request, env, assetPath) {
  const assetUrl = new URL(assetPath, request.url);
  const response = await env.ASSETS.fetch(new Request(assetUrl));
  if (!response.ok) {
    throw new Error(`Success page could not be loaded (HTTP ${response.status}).`);
  }
  return htmlResponse(await response.text());
}

function makeCsrfValue() {
  return base64UrlEncode(crypto.getRandomValues(new Uint8Array(24)));
}

function loginPage(csrf, errorMessage = '') {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Career Openings - DFORM</title>
  <link href="/css/bootstrap.min.css" rel="stylesheet">
</head>
<body>
  <main class="container py-5">
    <h1 class="mb-4">Career Openings</h1>
    ${errorMessage ? `<div class="alert alert-danger" role="alert">${escapeHtml(errorMessage)}</div>` : ''}
    <form class="bg-light p-4 col-md-6" method="post" action="/career-admin/">
      <input type="hidden" name="csrf_token" value="${escapeHtml(csrf)}">
      <input type="hidden" name="action" value="login">
      <div class="mb-3">
        <label class="form-label" for="username">Username</label>
        <input class="form-control" id="username" name="username" autocomplete="username" required>
      </div>
      <div class="mb-3">
        <label class="form-label" for="password">Password</label>
        <input class="form-control" id="password" name="password" type="password" autocomplete="current-password" required>
      </div>
      <button class="btn btn-primary w-100" type="submit">Sign in</button>
    </form>
  </main>
</body>
</html>`;
}

function adminPage(openings, csrf, formValues, errorMessage = '', notice = '') {
  const rows = openings.map(opening => `
    <tr>
      <td>${escapeHtml(opening.title)}</td>
      <td>${escapeHtml(opening.location)}</td>
      <td>${opening.active ? 'Published' : 'Unpublished'}</td>
      <td>
        <div class="d-flex flex-wrap gap-2">
          <a class="btn btn-sm btn-outline-primary" href="/career-admin/?edit=${encodeURIComponent(opening.id)}">Edit</a>
          <form method="post" action="/career-admin/">
            <input type="hidden" name="csrf_token" value="${escapeHtml(csrf)}">
            <input type="hidden" name="action" value="delete">
            <input type="hidden" name="id" value="${escapeHtml(opening.id)}">
            <button class="btn btn-sm btn-outline-danger" type="submit" onclick="return confirm('Delete this opening?');">Delete</button>
          </form>
        </div>
      </td>
    </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Manage Career Openings - DFORM</title>
  <link href="/css/bootstrap.min.css" rel="stylesheet">
  <link href="/css/style.css?v=44" rel="stylesheet">
</head>
<body>
  <main class="container py-5">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
      <div><h1 class="mb-1">Career Openings</h1><p class="mb-0">Manage the roles displayed on the public Career page.</p></div>
      <a class="btn btn-outline-primary" href="/career.html">View Career page</a>
    </div>
    ${notice ? `<div class="alert alert-success" role="status">${escapeHtml(notice)}</div>` : ''}
    ${errorMessage ? `<div class="alert alert-danger" role="alert">${escapeHtml(errorMessage)}</div>` : ''}
    <div class="d-flex justify-content-end mb-4">
      <form method="post" action="/career-admin/">
        <input type="hidden" name="csrf_token" value="${escapeHtml(csrf)}">
        <input type="hidden" name="action" value="logout">
        <button class="btn btn-outline-secondary" type="submit">Sign out</button>
      </form>
    </div>
    <section class="bg-light p-4 p-lg-5 mb-5">
      <h2 class="h3 mb-4">${formValues.id ? 'Edit opening' : 'Add an opening'}</h2>
      <form method="post" action="/career-admin/">
        <input type="hidden" name="csrf_token" value="${escapeHtml(csrf)}">
        <input type="hidden" name="action" value="save">
        <input type="hidden" name="id" value="${escapeHtml(formValues.id)}">
        <div class="row g-3">
          <div class="col-md-6">
            <label class="form-label" for="title">Job title</label>
            <input class="form-control" id="title" name="title" maxlength="100" required value="${escapeHtml(formValues.title)}">
          </div>
          <div class="col-md-6">
            <label class="form-label" for="location">Location</label>
            <input class="form-control" id="location" name="location" maxlength="120" required value="${escapeHtml(formValues.location)}">
          </div>
          <div class="col-md-6">
            <label class="form-label" for="employment_type">Employment type</label>
            <input class="form-control" id="employment_type" name="employment_type" maxlength="60" required value="${escapeHtml(formValues.employment_type)}">
          </div>
          <div class="col-12">
            <label class="form-label" for="description">Requirements and details</label>
            <textarea class="form-control" id="description" name="description" rows="6" maxlength="5000" required>${escapeHtml(formValues.description)}</textarea>
          </div>
          <div class="col-12">
            <div class="form-check">
              <input class="form-check-input" id="active" name="active" type="checkbox" value="1" ${formValues.active ? 'checked' : ''}>
              <label class="form-check-label" for="active">Publish this opening on the Career page</label>
            </div>
          </div>
          <div class="col-12">
            <button class="btn btn-primary" type="submit">${formValues.id ? 'Save changes' : 'Publish opening'}</button>
            ${formValues.id ? '<a class="btn btn-outline-secondary ms-2" href="/career-admin/">Cancel editing</a>' : ''}
          </div>
        </div>
      </form>
    </section>
    <section>
      <h2 class="h3 mb-3">Current and unpublished openings</h2>
      ${openings.length === 0 ? '<p>No openings have been added yet.</p>' : `
      <div class="table-responsive">
        <table class="table table-bordered align-middle">
          <thead><tr><th scope="col">Position</th><th scope="col">Location</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`}
    </section>
  </main>
</body>
</html>`;
}

function formString(form, name) {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function formText(form, name) {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

async function handleCareer(request, env) {
  if (!env.SMTP_USERNAME || !env.SMTP_PASSWORD) {
    return textResponse('Career email is not configured. Set SMTP_USERNAME and SMTP_PASSWORD in Worker secrets.', 503);
  }

  const maxCvSize = 5 * 1024 * 1024;
  const contentLength = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(contentLength) && contentLength > maxCvSize + 1024 * 1024) {
    return textResponse('CV files must be 5 MB or smaller.', 413);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return textResponse('Invalid career application submission.', 400);
  }

  const name = formString(form, 'name');
  const email = formString(form, 'email');
  const phone = formString(form, 'phone');
  const position = formString(form, 'position');
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!name || name.length > 120 || !validEmail || email.length > 254 ||
      !phone || phone.length > 40 || !position || position.length > 100) {
    return textResponse('Please enter your name, valid email address, phone number, and position.', 400);
  }

  const cv = form.get('cv');
  if (!cv || typeof cv === 'string' || typeof cv.arrayBuffer !== 'function' || !cv.name) {
    return textResponse('Please attach your CV.', 400);
  }
  if (cv.size > maxCvSize) {
    return textResponse('CV files must be 5 MB or smaller.', 413);
  }
  if (cv.size === 0) {
    return textResponse('Please attach a non-empty CV file.', 400);
  }

  const originalFilename = cv.name.split(/[\\/]/).pop();
  const extension = originalFilename.slice(originalFilename.lastIndexOf('.')).toLowerCase();
  const contentTypes = {
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.pdf': 'application/pdf'
  };
  if (!contentTypes[extension]) {
    return textResponse('Only DOC, DOCX and PDF files are allowed.', 400);
  }
  const filenameBase = originalFilename.slice(0, -extension.length)
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 80) || 'cv';
  const filename = `${filenameBase}${extension}`;
  const attachment = {
    filename,
    contentType: contentTypes[extension],
    content: new Uint8Array(await cv.arrayBuffer())
  };
  const html = `<h2>New Career Application</h2>
    <p><strong>Name:</strong> ${escapeHtml(name)}</p>
    <p><strong>Email:</strong> ${escapeHtml(email)}</p>
    <p><strong>Phone Number:</strong> ${escapeHtml(phone)}</p>
    <p><strong>Position:</strong> ${escapeHtml(position)}</p>`;

  try {
    const { sendSmtpEmail } = await import('./smtp-worker.mjs');
    await sendSmtpEmail(env, {
      to: env.CAREER_RECEIVER || 'info@dform.co.in',
      replyTo: email,
      subject: `New Career Application - ${position}`,
      html,
      attachments: [attachment]
    });
    return Response.redirect(
      new URL('/career.html?application=submitted#career-application', request.url),
      303
    );
  } catch (error) {
    console.error('Unable to send career application.', error);
    return textResponse('Unable to submit the application. Please try again later.', 502);
  }
}

async function loadOpenings(storage) {
  const value = await storage.get(OPENINGS_OBJECT_KEY);
  if (value === null) return [];

  const openings = JSON.parse(value);
  if (!Array.isArray(openings)) {
    throw new Error('Career openings JSON must contain an array.');
  }
  return openings.sort((left, right) => String(right.created_at || '').localeCompare(String(left.created_at || '')));
}

async function saveOpenings(storage, openings) {
  await storage.put(OPENINGS_OBJECT_KEY, JSON.stringify(openings));
}

async function handleOpeningsApi(request, env) {
  if (request.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: { Allow: 'GET', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }
  if (!env.CAREER_DATA) {
    return Response.json({ error: 'Career openings storage is not configured.' }, { status: 503 });
  }

  try {
    return Response.json(
      {
        openings: (await loadOpenings(env.CAREER_DATA))
          .filter(opening => opening.active === true)
          .map(({ id, title, location, employment_type, description }) => ({
            id, title, location, employment_type, description
          }))
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('Unable to read career openings.', error);
    return Response.json({ error: 'Career openings are temporarily unavailable.' }, { status: 500 });
  }
}

async function handleAppointment(request, env) {
  if (!env.SMTP_USERNAME || !env.SMTP_PASSWORD) {
    return textResponse('Appointment email is not configured. Set SMTP_USERNAME and SMTP_PASSWORD in Worker secrets.', 503);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return textResponse('Invalid appointment form submission.', 400);
  }

  const fields = {
    name: formString(form, 'name'),
    email: formString(form, 'email'),
    mobile: formString(form, 'mobile'),
    service: formString(form, 'service'),
    date: formString(form, 'date'),
    time: formString(form, 'time'),
    message: formString(form, 'message')
  };
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email);
  if (!fields.name || fields.name.length > 120 ||
      !validEmail || fields.email.length > 254 ||
      !fields.mobile || fields.mobile.length > 40 ||
      !fields.service || fields.service.length > 100 ||
      !fields.date || fields.date.length > 100 ||
      !fields.time || fields.time.length > 100 ||
      !fields.message || fields.message.length > 5000) {
    return textResponse('Please fill in all appointment fields correctly.', 400);
  }

  const html = `<h2>New Appointment Request</h2>
    <table border="1" cellpadding="8" cellspacing="0" width="100%">
      ${[
        ['Name', fields.name], ['Email', fields.email], ['Mobile', fields.mobile],
        ['Service', fields.service], ['Date', fields.date], ['Time', fields.time],
        ['Message', fields.message.replace(/\n/g, '<br>')]
      ].map(([label, value]) => `<tr><td><strong>${escapeHtml(label)}</strong></td><td>${escapeHtml(value)}</td></tr>`).join('')}
    </table>`;

  let successPage;
  try {
    successPage = await successAssetPage(request, env, '/appointment-success.html');
  } catch (error) {
    console.error('Unable to load appointment confirmation page.', error);
    return textResponse('Unable to load the appointment confirmation page. Please try again later.', 500);
  }

  try {
    const { sendSmtpEmail } = await import('./smtp-worker.mjs');
    await sendSmtpEmail(env, {
      to: env.APPOINTMENT_RECEIVER || env.SMTP_USERNAME,
      replyTo: fields.email,
      subject: 'New Appointment Request',
      html
    });
    return successPage;
  } catch (error) {
    console.error('Unable to send appointment request.', error);
    return textResponse('Unable to submit the appointment. Please try again later.', 502);
  }
}

async function handleContact(request, env) {
  if (!env.SMTP_USERNAME || !env.SMTP_PASSWORD) {
    return textResponse('Contact email is not configured. Set SMTP_USERNAME and SMTP_PASSWORD in Worker secrets.', 503);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return textResponse('Invalid contact form submission.', 400);
  }

  const fields = {
    name: formString(form, 'name'),
    email: formString(form, 'email'),
    subject: formString(form, 'subject'),
    message: formString(form, 'message')
  };
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email);
  if (!fields.name || fields.name.length > 120 ||
      !validEmail || fields.email.length > 254 ||
      !fields.subject || fields.subject.length > 200 ||
      !fields.message || fields.message.length > 5000) {
    return textResponse('Please fill in all contact fields correctly.', 400);
  }

  const html = `<h2>New Contact Request</h2>
    <table border="1" cellpadding="8" cellspacing="0" width="100%">
      ${[
        ['Name', fields.name], ['Email', fields.email],
        ['Subject', fields.subject], ['Message', fields.message.replace(/\n/g, '<br>')]
      ].map(([label, value]) => `<tr><td><strong>${escapeHtml(label)}</strong></td><td>${escapeHtml(value)}</td></tr>`).join('')}
    </table>`;

  let successPage;
  try {
    successPage = await successAssetPage(request, env, '/contact-success.html');
  } catch (error) {
    console.error('Unable to load contact confirmation page.', error);
    return textResponse('Unable to load the contact confirmation page. Please try again later.', 500);
  }

  try {
    const { sendSmtpEmail } = await import('./smtp-worker.mjs');
    await sendSmtpEmail(env, {
      to: env.CONTACT_RECEIVER || env.SMTP_USERNAME,
      replyTo: fields.email,
      subject: 'New DFORM contact form submission',
      html
    });
    return successPage;
  } catch (error) {
    console.error('Unable to send contact request.', error);
    return textResponse('Message could not be sent. Please try again later.', 502);
  }
}

async function handleCareerAdmin(request, env) {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return textResponse('Method not allowed.', 405);
  }

  if (!env.CAREER_ADMIN_USERNAME || !env.CAREER_ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return textResponse('Career admin is not configured. Set the admin username, admin password, and session secret in Worker secrets.', 503);
  }
  if (!env.CAREER_DATA) {
    return textResponse('Career openings JSON storage is not configured for this Worker.', 503);
  }

  const url = new URL(request.url);
  if (request.method === 'GET') {
    const sessionToken = cookieValue(request, SESSION_COOKIE);
    const session = await verifyToken(sessionToken, env.SESSION_SECRET);
    if (!session || session.exp <= Date.now() || session.authenticated !== true) {
      const csrf = makeCsrfValue();
      const loginCsrf = await signToken({ csrf, exp: Date.now() + 15 * 60 * 1000 }, env.SESSION_SECRET);
      return htmlResponse(loginPage(loginCsrf), 200, {
        'Set-Cookie': cookieHeader(request, LOGIN_CSRF_COOKIE, loginCsrf, 15 * 60)
      });
    }

    try {
      const openings = await loadOpenings(env.CAREER_DATA);
      let formValues = { id: '', title: '', location: '', employment_type: 'Full-time', description: '', active: true };
      const editId = url.searchParams.get('edit') || '';
      let errorMessage = '';
      if (editId) {
        const opening = openings.find(item => item.id === editId);
        if (opening) formValues = { ...formValues, ...opening };
        else errorMessage = 'The opening to edit could not be found.';
      }
      const notice = url.searchParams.has('saved')
        ? 'Opening saved.'
        : url.searchParams.has('deleted') ? 'Opening deleted.' : '';
      return htmlResponse(adminPage(openings, session.csrf, formValues, errorMessage, notice));
    } catch (error) {
      console.error('Unable to load career admin data.', error);
      return textResponse('Unable to load career openings.', 500);
    }
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return textResponse('Invalid form submission.', 400);
  }
  const csrf = formString(form, 'csrf_token');
  const action = formString(form, 'action');

  if (action === 'login') {
    const loginCsrf = cookieValue(request, LOGIN_CSRF_COOKIE);
    const loginClaims = await verifyToken(loginCsrf, env.SESSION_SECRET);
    if (!loginClaims || loginClaims.exp <= Date.now() || !constantTimeEquals(csrf, loginCsrf)) {
      return textResponse('Your session expired. Refresh the page and try again.', 400);
    }

    const username = formText(form, 'username');
    const password = formText(form, 'password');
    if (!constantTimeEquals(username, env.CAREER_ADMIN_USERNAME) ||
        !constantTimeEquals(password, env.CAREER_ADMIN_PASSWORD)) {
      const nextCsrf = await signToken({ csrf: makeCsrfValue(), exp: Date.now() + 15 * 60 * 1000 }, env.SESSION_SECRET);
      return htmlResponse(loginPage(nextCsrf, 'The username or password is incorrect.'), 401, {
        'Set-Cookie': cookieHeader(request, LOGIN_CSRF_COOKIE, nextCsrf, 15 * 60)
      });
    }

    const session = await signToken({
      authenticated: true,
      csrf: makeCsrfValue(),
      exp: Date.now() + SESSION_TTL_SECONDS * 1000
    }, env.SESSION_SECRET);
    return new Response(null, {
      status: 303,
      headers: {
        Location: '/career-admin/',
        'Cache-Control': 'no-store',
        'Set-Cookie': cookieHeader(request, SESSION_COOKIE, session, SESSION_TTL_SECONDS)
      }
    });
  }

  const sessionToken = cookieValue(request, SESSION_COOKIE);
  const session = await verifyToken(sessionToken, env.SESSION_SECRET);
  if (!session || session.exp <= Date.now() || session.authenticated !== true) {
    return textResponse('Please sign in to manage career openings.', 403);
  }
  if (!constantTimeEquals(csrf, session.csrf)) {
    return textResponse('Your session expired. Refresh the page and try again.', 400);
  }

  if (action === 'logout') {
    return new Response(null, {
      status: 303,
      headers: {
        Location: '/career-admin/',
        'Cache-Control': 'no-store',
        'Set-Cookie': cookieHeader(request, SESSION_COOKIE, '', 0)
      }
    });
  }

  const formValues = {
    id: formString(form, 'id'),
    title: formString(form, 'title'),
    location: formString(form, 'location'),
    employment_type: formString(form, 'employment_type'),
    description: formString(form, 'description'),
    active: form.get('active') === '1'
  };

  try {
    if (action === 'save') {
      const { id, title, location, employment_type: employmentType, description, active } = formValues;
      if (id && !/^[a-f0-9]{32}$/.test(id)) throw new ValidationError('The opening identifier is invalid.');
      if (!title || title.length > 100) throw new ValidationError('Enter a job title of up to 100 characters.');
      if (!location || location.length > 120) throw new ValidationError('Enter a location of up to 120 characters.');
      if (!employmentType || employmentType.length > 60) throw new ValidationError('Enter an employment type of up to 60 characters.');
      if (!description || description.length > 5000) throw new ValidationError('Enter a description of up to 5,000 characters.');

      if (id) {
        const openings = await loadOpenings(env.CAREER_DATA);
        const existingIndex = openings.findIndex(opening => opening.id === id);
        if (existingIndex === -1) throw new ValidationError('The opening to edit could not be found.');
        openings[existingIndex] = {
          ...openings[existingIndex],
          title,
          location,
          employment_type: employmentType,
          description,
          active
        };
        await saveOpenings(env.CAREER_DATA, openings);
      } else {
        const newId = crypto.randomUUID().replace(/-/g, '');
        const openings = await loadOpenings(env.CAREER_DATA);
        openings.unshift({
          id: newId,
          title,
          location,
          employment_type: employmentType,
          description,
          active,
          created_at: new Date().toISOString()
        });
        await saveOpenings(env.CAREER_DATA, openings);
      }
      return Response.redirect(`${url.origin}/career-admin/?saved=1`, 303);
    }

    if (action === 'delete') {
      const id = formValues.id;
      if (!/^[a-f0-9]{32}$/.test(id)) throw new ValidationError('The opening identifier is invalid.');
      const openings = await loadOpenings(env.CAREER_DATA);
      const remainingOpenings = openings.filter(opening => opening.id !== id);
      if (remainingOpenings.length === openings.length) throw new ValidationError('The opening could not be found.');
      await saveOpenings(env.CAREER_DATA, remainingOpenings);
      return Response.redirect(`${url.origin}/career-admin/?deleted=1`, 303);
    }

    return textResponse('The requested action is not supported.', 400);
  } catch (error) {
    if (error instanceof ValidationError) {
      try {
        const openings = await loadOpenings(env.CAREER_DATA);
        return htmlResponse(adminPage(openings, session.csrf, formValues, error.message), 400);
      } catch (loadError) {
        console.error('Unable to reload career openings after validation failure.', loadError);
      }
    }
    console.error('Unable to update career openings.', error);
    return textResponse('Unable to save this opening.', 500);
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === '/career-admin' || pathname.startsWith('/career-admin/')) {
      return handleCareerAdmin(request, env);
    }
    if (pathname === '/api/career-openings') {
      return handleOpeningsApi(request, env);
    }
    if (pathname === '/career-openings.php') {
      return Response.redirect(new URL('/api/career-openings', request.url), 307);
    }
    if (request.method === 'POST' && ['/appointment', '/appointment.php'].includes(pathname)) {
      return handleAppointment(request, env);
    }
    if (request.method === 'GET' && ['/send-mail', '/send_mail.php'].includes(pathname)) {
      return Response.redirect(new URL('/contact', request.url), 302);
    }
    if (request.method === 'POST' && ['/send-mail', '/send_mail.php'].includes(pathname)) {
      return handleContact(request, env);
    }
    if (request.method === 'POST' &&
        ['/career', '/career.php'].includes(pathname)) {
      return handleCareer(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};
