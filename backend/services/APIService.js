const http = require('http');
const https = require('https');
const path = require('path');
const fs = require('fs');
const express = require('express');
const Service = require('./Service');
const { ensureDBConnected } = require('../src/config/db');
const Constants = require('../src/utils/Constants');
const Helper = require('../src/utils/Helper');
const { initPhaseReminderScheduler } = require('../src/utils/phaseReminderScheduler');

function initialise() {
  const app = Service.getApp();

  Helper.createFolders();
  initPhaseReminderScheduler();

  // Serve static uploaded question images/files (Primary: Constants.FOLDERS.FOLDER_DATA_ROOT, Fallback: local uploads)
  let uploadDir = Constants.FOLDERS.FOLDER_DATA_ROOT;
  try {
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
  } catch (e) {
    console.warn(`Could not create ${uploadDir}: ${e.message}. Falling back to local uploads directory.`);
    uploadDir = path.join(__dirname, '../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
  }
  app.use('/uploads', express.static(uploadDir));

  // API Routes (ensure DB is connected/reconnected on API requests)
  app.use('/api/auth', ensureDBConnected, require('../src/routes/authRoutes'));
  app.use('/api/exam', ensureDBConnected, require('../src/routes/examRoutes'));
  app.use('/api/admin', ensureDBConnected, require('../src/routes/adminRoutes'));

  // Root health endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'UP', message: 'Exam Portal Backend API running cleanly' });
  });

  // 404 handler for unknown /api routes
  app.use('/api/*', (req, res) => {
    res.status(404).json({ status: false, message: 'API endpoint not found' });
  });

  // Global error handler
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    res.status(err.status || 500).json({
      status: false,
      message: err.message || 'Internal Server Error',
    });
  });

  const PORT = parseInt(process.env.PORT || '5050', 10);
  const HTTPS_PORT = parseInt(process.env.API_PORT_HTTPS || process.env.PORT_HTTPS || '0', 10);

  const keyPath = path.join(Constants.FOLDERS.FOLDER_DATA_CERTIFICATES, 'certificate.key');
  const certPath = path.join(Constants.FOLDERS.FOLDER_DATA_CERTIFICATES, 'certificate.crt');

  if (!HTTPS_PORT || !fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
    const server = http.createServer({ requestTimeout: 30 * 60 * 1000 }, app);
    server.timeout = 30 * 60 * 1000;
    server.listen(PORT, () => {
      console.log(`Exam Portal API HTTP Service running on http://localhost:${PORT}`);
    });
  } else {
    const options = {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath),
    };
    const httpsServer = https.createServer({ ...options, requestTimeout: 30 * 60 * 1000 }, app);
    httpsServer.timeout = 30 * 60 * 1000;
    httpsServer.listen(HTTPS_PORT, () => {
      console.log(`Exam Portal API HTTPS Service running on port ${HTTPS_PORT}`);
    });

    const httpServer = http.createServer((req, res) => {
      const host = (req.headers.host || 'localhost').split(':')[0];
      res.writeHead(301, { Location: `https://${host}:${HTTPS_PORT}${req.url}` });
      res.end();
    });
    httpServer.listen(PORT, () => {
      console.log(`Exam Portal API HTTP redirect service running on port ${PORT}`);
    });
  }
}

initialise();
