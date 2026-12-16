const http = require('http');
const https = require('https');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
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
  app.use('/uploads/*', (req, res) => {
    res.status(404).json({ status: false, message: 'Uploaded file not found' });
  });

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

  // Serve Angular frontend build (if present) on the same server/port
  const frontendDir = resolveFrontendDir();
  if (frontendDir) {
    const deployDir = path.join(__dirname, '../frontend/deploy');
    const deployConfigPath = path.join(deployDir, 'config.json');
    if (!process.env.FRONTEND_DIR && frontendDir !== deployDir && fs.existsSync(deployConfigPath)) {
      app.get('/config.json', (req, res) => res.sendFile(deployConfigPath));
    }
    app.use(express.static(frontendDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
        return next();
      }
      return res.sendFile(path.join(frontendDir, 'index.html'));
    });
    console.log(`Serving Angular frontend from: ${frontendDir}`);
  } else {
    console.warn(
      'Angular frontend build (index.html) not found. Set FRONTEND_DIR or place built files in backend/frontend/deploy or frontend/dist.'
    );
  }

  // Global error handler
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    res.status(err.status || 500).json({
      status: false,
      message: err.message || 'Internal Server Error',
    });
  });

  const PORT = parseInt(process.env.PORT || '5050', 10);
  const HTTPS_PORT = parseInt(
    process.env.API_PORT_HTTPS || process.env.PORT_HTTPS || process.env.HTTPS_PORT || '0',
    10
  );
  const sslConfig = HTTPS_PORT ? loadHttpsOptions() : null;

  if (!HTTPS_PORT || !sslConfig) {
    if (HTTPS_PORT && !sslConfig) {
      console.warn(
        `HTTPS port ${HTTPS_PORT} is configured, but no SSL certificate was found in ${Constants.FOLDERS.FOLDER_DATA_CERTIFICATES}, backend/certificates, SSL_PFX_PATH, or Windows Certificate Store. Falling back to HTTP on port ${PORT}.`
      );
    }
    const server = http.createServer({ requestTimeout: 30 * 60 * 1000 }, app);
    server.timeout = 30 * 60 * 1000;
    server.listen(PORT, () => {
      console.log(`Exam Portal HTTP Service running on http://localhost:${PORT}`);
    });
  } else {
    try {
      const httpsServer = https.createServer({ ...sslConfig.options, requestTimeout: 30 * 60 * 1000 }, app);
      httpsServer.timeout = 30 * 60 * 1000;
      httpsServer.listen(HTTPS_PORT, () => {
        console.log(`Exam Portal HTTPS Service running on port ${HTTPS_PORT} (cert: ${sslConfig.source})`);
      });
    } catch (err) {
      console.error(`Failed to start HTTPS server using certificate (${sslConfig.source}): ${err.message}`);
      console.error('If using a .pfx certificate, verify SSL_PFX_PASSPHRASE in backend/.env.');
      process.exit(1);
    }

    if (PORT && PORT !== HTTPS_PORT) {
      const httpServer = http.createServer((req, res) => {
        const host = (req.headers.host || 'localhost').split(':')[0];
        const portSuffix = HTTPS_PORT === 443 ? '' : `:${HTTPS_PORT}`;
        res.writeHead(301, { Location: `https://${host}${portSuffix}${req.url}` });
        res.end();
      });
      httpServer.listen(PORT, () => {
        console.log(`Exam Portal HTTP -> HTTPS redirect service running on port ${PORT} -> ${HTTPS_PORT}`);
      });
    }
  }
}

function resolveFrontendDir() {
  const candidates = [
    process.env.FRONTEND_DIR ? path.resolve(__dirname, '..', process.env.FRONTEND_DIR.trim()) : null,
    path.join(__dirname, '../frontend/deploy'),
    path.join(__dirname, '../../frontend/dist'),
  ].filter(Boolean);

  return candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || null;
}

function resolveCertificatePath(envPath, defaultFileName) {
  if (envPath && envPath.trim()) {
    const trimmed = envPath.trim();
    return path.isAbsolute(trimmed) ? trimmed : path.resolve(__dirname, '..', trimmed);
  }
  return path.join(Constants.FOLDERS.FOLDER_DATA_CERTIFICATES, defaultFileName);
}

function findFirstPfxInCertDir(certDir) {
  if (!fs.existsSync(certDir)) return null;
  const files = fs.readdirSync(certDir).filter((file) => file.toLowerCase().endsWith('.pfx'));
  return files.length > 0 ? path.join(certDir, files[0]) : null;
}

function loadHttpsOptions() {
  const certDirs = [
    Constants.FOLDERS.FOLDER_DATA_CERTIFICATES,
    path.join(__dirname, '../certificates'),
  ];
  const pfxEnvPath = process.env.SSL_PFX_PATH || process.env.PFX_PATH;
  const passphrase = process.env.SSL_PFX_PASSPHRASE || process.env.PFX_PASSWORD || process.env.SSL_PASSPHRASE;

  if (pfxEnvPath) {
    const resolvedPfx = resolveCertificatePath(pfxEnvPath, 'certificate.pfx');
    if (fs.existsSync(resolvedPfx)) {
      const options = { pfx: fs.readFileSync(resolvedPfx) };
      if (passphrase) options.passphrase = passphrase;
      return { options, source: resolvedPfx };
    }
  }

  for (const certDir of certDirs) {
    const defaultPfxPath = path.join(certDir, 'certificate.pfx');
    const pfxPath = fs.existsSync(defaultPfxPath) ? defaultPfxPath : findFirstPfxInCertDir(certDir);

    if (pfxPath && fs.existsSync(pfxPath)) {
      const options = { pfx: fs.readFileSync(pfxPath) };
      if (passphrase) options.passphrase = passphrase;
      return { options, source: pfxPath };
    }
  }

  for (const certDir of certDirs) {
    const keyPath = process.env.SSL_KEY_PATH
      ? resolveCertificatePath(process.env.SSL_KEY_PATH, 'certificate.key')
      : path.join(certDir, 'certificate.key');
    const certPath = process.env.SSL_CERT_PATH
      ? resolveCertificatePath(process.env.SSL_CERT_PATH, 'certificate.crt')
      : path.join(certDir, 'certificate.crt');
    const caPath = process.env.SSL_CA_PATH
      ? resolveCertificatePath(process.env.SSL_CA_PATH, 'ca_bundle.crt')
      : path.join(certDir, 'ca_bundle.crt');

    if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
      const options = {
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath),
      };
      if (fs.existsSync(caPath)) {
        options.ca = fs.readFileSync(caPath);
      }
      return { options, source: certPath };
    }
  }

  return loadFromWindowsCertStore();
}

function getTargetSslHost() {
  if (process.env.SSL_CERT_HOST && process.env.SSL_CERT_HOST.trim()) {
    return process.env.SSL_CERT_HOST.trim();
  }
  if (process.env.APP_URL && process.env.APP_URL.trim()) {
    try {
      const parsed = new URL(process.env.APP_URL.trim());
      if (parsed.hostname && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
        return parsed.hostname;
      }
    } catch (_) {
      // Ignore malformed APP_URL
    }
  }
  return '';
}

function loadFromWindowsCertStore() {
  if (process.platform !== 'win32') return null;

  const targetThumbprint = (process.env.SSL_CERT_THUMBPRINT || '').replace(/\s+/g, '').toUpperCase();
  const targetHost = getTargetSslHost();
  if (!targetThumbprint && !targetHost) return null;

  const passphrase = crypto.randomBytes(24).toString('hex');
  const psScript = `
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
$thumb = $env:CERT_TARGET_THUMBPRINT
$targetHost = ($env:CERT_TARGET_HOST + '').Trim().ToLowerInvariant()
$now = Get-Date
$stores = @('Cert:\\LocalMachine\\My', 'Cert:\\LocalMachine\\WebHosting', 'Cert:\\CurrentUser\\My')

function Test-HostMatch([string]$name, [string]$target) {
  if (-not $name -or -not $target) { return $false }
  $n = $name.Trim().ToLowerInvariant()
  if ($n -eq $target) { return $true }
  if ($n.StartsWith('*.')) {
    $suffix = $n.Substring(1)
    return $target.EndsWith($suffix) -and ($target.Length -gt $suffix.Length)
  }
  return $false
}

$candidates = @()
foreach ($storePath in $stores) {
  if (-not (Test-Path $storePath)) { continue }
  foreach ($c in (Get-ChildItem -Path $storePath)) {
    if (-not $c.HasPrivateKey) { continue }
    if ($c.NotAfter -le $now -or $c.NotBefore -gt $now) { continue }
    if ($thumb) {
      if ($c.Thumbprint.ToUpperInvariant() -eq $thumb) { $candidates += $c }
      continue
    }
    $matched = $false
    foreach ($d in $c.DnsNameList) {
      if (Test-HostMatch $d.Unicode $targetHost) { $matched = $true; break }
    }
    if (-not $matched -and $c.Subject -match 'CN=([^,]+)') {
      $matched = Test-HostMatch $Matches[1] $targetHost
    }
    if ($matched) { $candidates += $c }
  }
}

$selected = $candidates | Sort-Object NotAfter -Descending | Select-Object -First 1
if (-not $selected) {
  @{ found = $false } | ConvertTo-Json -Compress
  exit 0
}

try {
  $chain = New-Object System.Security.Cryptography.X509Certificates.X509Chain
  $null = $chain.Build($selected)
  $coll = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2Collection
  $null = $coll.Add($selected)
  foreach ($el in $chain.ChainElements) {
    if ($el.Certificate.Thumbprint -ne $selected.Thumbprint -and $el.Certificate.Subject -ne $el.Certificate.Issuer) {
      $null = $coll.Add($el.Certificate)
    }
  }
  $pfxBytes = $coll.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx, $env:CERT_EXPORT_PASS)
  @{
    found = $true
    thumbprint = $selected.Thumbprint
    subject = $selected.Subject
    notAfter = $selected.NotAfter.ToString('o')
    pfxBase64 = [Convert]::ToBase64String($pfxBytes)
  } | ConvertTo-Json -Compress
} catch {
  @{ found = $true; error = $_.Exception.Message; thumbprint = $selected.Thumbprint } | ConvertTo-Json -Compress
}
`;

  try {
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    const output = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          CERT_TARGET_THUMBPRINT: targetThumbprint,
          CERT_TARGET_HOST: targetHost,
          CERT_EXPORT_PASS: passphrase,
        },
        timeout: 15000,
      }
    );

    const jsonLine = output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('{') && line.endsWith('}'))
      .pop();

    if (!jsonLine) return null;
    const result = JSON.parse(jsonLine);
    if (!result.found) return null;
    if (result.error) {
      console.warn(
        `Found certificate (${result.thumbprint}) in Windows Certificate Store, but failed to export private key into memory: ${result.error}`
      );
      return null;
    }

    return {
      options: {
        pfx: Buffer.from(result.pfxBase64, 'base64'),
        passphrase,
      },
      source: `Windows Certificate Store (${result.subject}, Thumbprint: ${result.thumbprint})`,
    };
  } catch (err) {
    console.warn(`Could not read SSL certificate from Windows Certificate Store: ${err.message}`);
    return null;
  }
}

initialise();
