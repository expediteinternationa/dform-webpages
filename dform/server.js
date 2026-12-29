require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');
const multer = require('multer');
const nodemailer = require('nodemailer');

const app = express();
const root = __dirname;
const dataDirectory = path.join(root, 'data');
const openingsPath = path.join(dataDirectory, 'career-openings.json');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

app.disable('x-powered-by');
app.use(express.urlencoded({ extended: false, limit: '2mb' }));
app.use(express.json({ limit: '2mb' }));
app.use(session({
  name: 'DFORMCAREERSESSID',
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: true,
  cookie: {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production'
  }
}));

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value));
}

function readOpenings() {
  try {
    if (!fs.existsSync(openingsPath)) return [];
    const openings = JSON.parse(fs.readFileSync(openingsPath, 'utf8'));
    return Array.isArray(openings) ? openings : [];
  } catch (error) {
    throw new Error('Career openings data is invalid.');
  }
}

function writeOpenings(openings) {
  fs.mkdirSync(dataDirectory, { recursive: true, mode: 0o750 });
  const temporaryPath = `${openingsPath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(openings, null, 2)}\n`, { mode: 0o640 });
  fs.renameSync(temporaryPath, openingsPath);
}

function smtpTransport() {
  const username = process.env.SMTP_USERNAME || '';
  const password = process.env.SMTP_PASSWORD || '';
  if (!username || !password) {
    throw new Error('SMTP credentials are not configured.');
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: { user: username, pass: password }
  });
}

function successPage(title, message, redirectUrl) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="3;url=${escapeHtml(redirectUrl)}">
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; background: #f5f5f5; font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; }
    .box { background: #fff; padding: 40px; border-radius: 10px; box-shadow: 0 0 15px rgba(0,0,0,.15); text-align: center; max-width: 520px; }
    h2 { color: green; }
  </style>
</head>
<body><div class="box"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p><p>Redirecting in 3 seconds...</p></div></body>
</html>`;
}

app.get('/api/career-openings', (_req, res) => {
  try {
    const openings = readOpenings()
      .filter(opening => opening.active)
      .map(opening => ({
        id: String(opening.id || ''),
        title: String(opening.title || ''),
        location: String(opening.location || ''),
        employment_type: String(opening.employment_type || ''),
        description: String(opening.description || '')
      }));
    res.set('Cache-Control', 'no-store, max-age=0');
    res.json({ openings });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Career openings are temporarily unavailable.' });
  }
});

app.get(['/career-openings.php', '/career-openings'], (_req, res) => {
  res.redirect(307, '/api/career-openings');
});

app.post('/send-mail', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim();
  const subject = String(req.body.subject || '').trim();
  const message = String(req.body.message || '').trim();

  if (!name || !email || !subject || !message || !isEmail(email)) {
    return res.status(400).send('Please fill in all fields correctly.');
  }

  try {
    const transporter = smtpTransport();
    await transporter.sendMail({
      from: `"DFORM Website" <${process.env.SMTP_USERNAME}>`,
      to: process.env.CONTACT_RECEIVER || process.env.SMTP_USERNAME,
      replyTo: { name, address: email },
      subject: `New contact from ${name}: ${subject}`,
      text: `Name: ${name}\nEmail: ${email}\nSubject: ${subject}\n\nMessage:\n${message}`
    });
    res.send(successPage('Thank you!', 'Your message has been sent.', '/contact.html'));
  } catch (error) {
    console.error(error);
    res.status(500).send('Message could not be sent.');
  }
});
app.post('/send_mail.php', (req, res) => res.redirect(307, '/send-mail'));

app.post('/appointment', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim();
  const mobile = String(req.body.mobile || '').trim();
  const service = String(req.body.service || '').trim();
  const date = String(req.body.date || '').trim();
  const time = String(req.body.time || '').trim();
  const message = String(req.body.message || '').trim();

  if (!name || !email || !message || !isEmail(email)) {
    return res.status(400).send('Please fill all required fields correctly.');
  }

  try {
    const transporter = smtpTransport();
    await transporter.sendMail({
      from: `"DFORM Website" <${process.env.SMTP_USERNAME}>`,
      to: process.env.APPOINTMENT_RECEIVER || process.env.SMTP_USERNAME,
      replyTo: { name, address: email },
      subject: 'New Appointment Request',
      html: `<h2>New Appointment Request</h2>
        <table border="1" cellpadding="8" cellspacing="0" width="100%">
          ${[
            ['Name', name], ['Email', email], ['Mobile', mobile], ['Service', service],
            ['Date', date], ['Time', time], ['Message', message.replace(/\n/g, '<br>')]
          ].map(([label, value]) => `<tr><td><strong>${escapeHtml(label)}</strong></td><td>${escapeHtml(value)}</td></tr>`).join('')}
        </table>`
    });
    res.send(successPage('Appointment Submitted Successfully!', 'Thank you for contacting us. We will contact you shortly.', '/appointment.html'));
  } catch (error) {
    console.error(error);
    res.status(500).send('Unable to submit the appointment.');
  }
});
app.post('/appointment.php', (req, res) => res.redirect(307, '/appointment'));

app.post('/career', upload.single('cv'), async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim();
  const phone = String(req.body.phone || '').trim();
  const position = String(req.body.position || '').trim();
  const cv = req.file;

  if (!name || !phone || !isEmail(email)) {
    return res.status(400).send('Please enter your name, valid email address and phone number.');
  }
  if (!position || position.length > 100) {
    return res.status(400).send('Please enter a position of 100 characters or fewer.');
  }
  if (!cv) {
    return res.status(400).send('Please attach your CV.');
  }

  const extension = path.extname(cv.originalname).toLowerCase();
  if (!['.doc', '.docx', '.pdf'].includes(extension)) {
    return res.status(400).send('Only DOC, DOCX and PDF files are allowed.');
  }

  try {
    const transporter = smtpTransport();
    await transporter.sendMail({
      from: `"DFORM Career Application" <${process.env.SMTP_USERNAME}>`,
      to: process.env.CAREER_RECEIVER || 'info@dform.co.in',
      replyTo: { name, address: email },
      subject: `New Career Application - ${position}`,
      html: `<h2>New Career Application</h2>
        <p><strong>Name:</strong> ${escapeHtml(name)}</p>
        <p><strong>Email:</strong> ${escapeHtml(email)}</p>
        <p><strong>Phone Number:</strong> ${escapeHtml(phone)}</p>
        <p><strong>Position:</strong> ${escapeHtml(position)}</p>`,
      attachments: [{ filename: cv.originalname, content: cv.buffer }]
    });
    res.redirect('/career.html?application=submitted#career-application');
  } catch (error) {
    console.error(error);
    res.status(500).send('Unable to submit the application. Please try again later.');
  }
});
app.post('/career.php', (req, res) => res.redirect(307, '/career'));

function csrfToken(req) {
  if (!req.session.careerAdminCsrf) {
    req.session.careerAdminCsrf = crypto.randomBytes(32).toString('hex');
  }
  return req.session.careerAdminCsrf;
}

function validCsrf(req) {
  if (typeof req.body.csrf_token !== 'string' || !req.session.careerAdminCsrf) return false;
  const submitted = Buffer.from(req.body.csrf_token);
  const expected = Buffer.from(req.session.careerAdminCsrf);
  return submitted.length === expected.length && crypto.timingSafeEqual(submitted, expected);
}

function adminPage(req, errorMessage = '') {
  const isConfigured = Boolean(process.env.CAREER_ADMIN_USERNAME && process.env.CAREER_ADMIN_PASSWORD);
  const isAuthenticated = isConfigured && req.session.careerAdminAuthenticated === true;
  const csrf = csrfToken(req);
  const openings = isAuthenticated ? readOpenings() : [];
  const editId = String(req.query.edit || '');
  let formValues = { id: '', title: '', location: '', employment_type: 'Full-time', description: '', active: true };

  if (isAuthenticated && editId) {
    const opening = openings.find(item => item.id === editId);
    if (opening) formValues = { ...formValues, ...opening };
  }

  const login = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Career Admin - DFORM</title><link href="/css/bootstrap.min.css" rel="stylesheet"></head><body>
<main class="container py-5"><h1 class="mb-4">Career Openings</h1>
${!isConfigured ? '<div class="alert alert-warning">Admin login is not configured. Set CAREER_ADMIN_USERNAME and CAREER_ADMIN_PASSWORD.</div>' : `
${errorMessage ? `<div class="alert alert-danger">${escapeHtml(errorMessage)}</div>` : ''}
<form class="bg-light p-4 col-md-6" method="post" action="/career-admin/">
<input type="hidden" name="csrf_token" value="${csrf}">
<input type="hidden" name="action" value="login">
<div class="mb-3"><label class="form-label" for="username">Username</label><input class="form-control" id="username" name="username" required></div>
<div class="mb-3"><label class="form-label" for="password">Password</label><input class="form-control" id="password" name="password" type="password" required></div>
<button class="btn btn-primary w-100" type="submit">Sign in</button></form>`}
</main></body></html>`;

  if (!isAuthenticated) return login;

  const rows = openings.map(opening => `
    <tr><td>${escapeHtml(opening.title)}</td><td>${escapeHtml(opening.location)}</td>
    <td>${opening.active ? 'Published' : 'Unpublished'}</td>
    <td><div class="d-flex gap-2">
      <a class="btn btn-sm btn-outline-primary" href="/career-admin/?edit=${encodeURIComponent(opening.id)}">Edit</a>
      <form method="post" action="/career-admin/">
        <input type="hidden" name="csrf_token" value="${csrf}">
        <input type="hidden" name="action" value="delete">
        <input type="hidden" name="id" value="${escapeHtml(opening.id)}">
        <button class="btn btn-sm btn-outline-danger" type="submit" onclick="return confirm('Delete this opening?');">Delete</button>
      </form></div></td></tr>`).join('');

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Manage Career Openings - DFORM</title><link href="/css/bootstrap.min.css" rel="stylesheet"><link href="/css/style.css?v=6" rel="stylesheet"></head><body>
<main class="container py-5">
<div class="d-flex justify-content-between align-items-center mb-4"><div><h1>Career Openings</h1><p>Manage the roles displayed on the public Career page.</p></div><a class="btn btn-outline-primary" href="/career.html">View Career page</a></div>
${errorMessage ? `<div class="alert alert-danger">${escapeHtml(errorMessage)}</div>` : ''}
${req.query.saved ? '<div class="alert alert-success">Opening saved.</div>' : ''}
${req.query.deleted ? '<div class="alert alert-success">Opening deleted.</div>' : ''}
<div class="d-flex justify-content-end mb-4"><form method="post" action="/career-admin/"><input type="hidden" name="csrf_token" value="${csrf}"><input type="hidden" name="action" value="logout"><button class="btn btn-outline-secondary">Sign out</button></form></div>
<section class="bg-light p-4 mb-5"><h2>${formValues.id ? 'Edit opening' : 'Add an opening'}</h2>
<form method="post" action="/career-admin/"><input type="hidden" name="csrf_token" value="${csrf}"><input type="hidden" name="action" value="save"><input type="hidden" name="id" value="${escapeHtml(formValues.id)}">
<div class="row g-3"><div class="col-md-6"><label class="form-label" for="title">Job title</label><input class="form-control" id="title" name="title" maxlength="100" required value="${escapeHtml(formValues.title)}"></div>
<div class="col-md-6"><label class="form-label" for="location">Location</label><input class="form-control" id="location" name="location" maxlength="120" required value="${escapeHtml(formValues.location)}"></div>
<div class="col-md-6"><label class="form-label" for="employment_type">Employment type</label><input class="form-control" id="employment_type" name="employment_type" maxlength="60" required value="${escapeHtml(formValues.employment_type)}"></div>
<div class="col-12"><label class="form-label" for="description">Requirements and details</label><textarea class="form-control" id="description" name="description" rows="6" maxlength="5000" required>${escapeHtml(formValues.description)}</textarea></div>
<div class="col-12"><div class="form-check"><input class="form-check-input" id="active" name="active" type="checkbox" ${formValues.active ? 'checked' : ''}><label class="form-check-label" for="active">Publish this opening on the Career page</label></div></div>
<div class="col-12"><button class="btn btn-primary" type="submit">${formValues.id ? 'Save changes' : 'Publish opening'}</button></div></div></form></section>
<section><h2>Current and unpublished openings</h2><div class="table-responsive"><table class="table table-bordered"><thead><tr><th>Position</th><th>Location</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows || '<tr><td colspan="4">No openings have been added yet.</td></tr>'}</tbody></table></div></section>
</main></body></html>`;
}

app.get('/career-admin/', (req, res) => {
  res.set('Cache-Control', 'no-store, max-age=0');
  res.set('X-Content-Type-Options', 'nosniff');
  res.send(adminPage(req));
});

app.post('/career-admin/', (req, res) => {
  let errorMessage = '';
  if (!validCsrf(req)) {
    return res.status(400).send(adminPage(req, 'Your session expired. Refresh the page and try again.'));
  }

  if (req.body.action === 'login') {
    if (req.body.username === process.env.CAREER_ADMIN_USERNAME &&
        req.body.password === process.env.CAREER_ADMIN_PASSWORD &&
        process.env.CAREER_ADMIN_USERNAME && process.env.CAREER_ADMIN_PASSWORD) {
      req.session.regenerate(error => {
        if (error) return res.status(500).send('Unable to start the admin session.');
        req.session.careerAdminAuthenticated = true;
        res.redirect('/career-admin/');
      });
      return;
    }
    errorMessage = 'The username or password is incorrect.';
  } else if (req.body.action === 'logout') {
    req.session.destroy(() => res.redirect('/career-admin/'));
    return;
  } else if (req.session.careerAdminAuthenticated) {
    try {
      const openings = readOpenings();
      if (req.body.action === 'save') {
        const id = String(req.body.id || '');
        const title = String(req.body.title || '').trim();
        const location = String(req.body.location || '').trim();
        const employmentType = String(req.body.employment_type || '').trim();
        const description = String(req.body.description || '').trim();
        const active = req.body.active === 'on';
        if (id && !/^[a-f0-9]{32}$/.test(id)) throw new Error('The opening identifier is invalid.');
        if (!title || title.length > 100) throw new Error('Enter a job title of up to 100 characters.');
        if (!location || location.length > 120) throw new Error('Enter a location of up to 120 characters.');
        if (!employmentType || employmentType.length > 60) throw new Error('Enter an employment type of up to 60 characters.');
        if (!description || description.length > 5000) throw new Error('Enter a description of up to 5,000 characters.');

        const existingIndex = id ? openings.findIndex(opening => opening.id === id) : -1;
        const record = {
          id: id || crypto.randomBytes(16).toString('hex'),
          title, location, employment_type: employmentType, description, active,
          created_at: existingIndex >= 0 ? openings[existingIndex].created_at : new Date().toISOString()
        };
        if (existingIndex >= 0) openings[existingIndex] = record;
        else openings.unshift(record);
        writeOpenings(openings);
        return res.redirect('/career-admin/?saved=1');
      }
      if (req.body.action === 'delete') {
        const id = String(req.body.id || '');
        const remaining = openings.filter(opening => opening.id !== id);
        if (remaining.length === openings.length) throw new Error('The opening could not be found.');
        writeOpenings(remaining);
        return res.redirect('/career-admin/?deleted=1');
      }
      errorMessage = 'The requested action is not supported.';
    } catch (error) {
      console.error(error);
      errorMessage = error.message || 'Unable to save this opening.';
    }
  } else {
    return res.status(403).send(adminPage(req, 'Please sign in to manage job openings.'));
  }

  res.status(400).send(adminPage(req, errorMessage));
});

app.use('/css', express.static(path.join(root, 'css')));
app.use('/img', express.static(path.join(root, 'img')));
app.use('/js', express.static(path.join(root, 'js')));
app.use('/lib', express.static(path.join(root, 'lib')));
app.use('/scss', express.static(path.join(root, 'scss')));

app.get(['/', '/index.html'], (_req, res) => res.sendFile(path.join(root, 'index.html')));
app.get(/\/.+\.html$/, (req, res) => {
  const requested = path.basename(req.path);
  const pagePath = path.join(root, requested);
  if (fs.existsSync(pagePath)) return res.sendFile(pagePath);
  res.status(404).sendFile(path.join(root, '404.html'));
});

app.use((req, res) => {
  res.status(404).sendFile(path.join(root, '404.html'));
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`DFORM website listening on http://localhost:${port}`);
});
