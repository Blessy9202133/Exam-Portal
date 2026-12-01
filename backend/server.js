const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const connectDB = require('./src/config/db');
const { ensureDBConnected } = require('./src/config/db');
const Constants = require('./src/utils/Constants');
const Helper = require('./src/utils/Helper');

dotenv.config();

const app = express();

// Connect to MongoDB
connectDB();

// Initialize automatic folder creation (files, images, logs, backups)
Helper.createFolders();

// Production CORS & Header handling
app.use(cors({
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization', 'X-App-Module'],
  exposedHeaders: ['Content-Disposition']
}));
app.options('*', cors());

// Request timeout handling (30 minutes per request)
app.use((req, res, next) => {
  req.setTimeout(30 * 60 * 1000);
  next();
});

// Request payload limit (for large Word / Excel question template uploads)
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Serve static uploaded question images/files (Primary: Constants.FOLDERS.FOLDER_DATA_ROOT, Fallback: local uploads)
let uploadDir = Constants.FOLDERS.FOLDER_DATA_ROOT;
try {
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
} catch (e) {
  console.warn(`Could not create ${uploadDir}: ${e.message}. Falling back to local uploads directory.`);
  uploadDir = path.join(__dirname, 'uploads');
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
}
app.use('/uploads', express.static(uploadDir));

// Routes (ensure DB is connected/reconnected on API requests)
app.use('/api/auth', ensureDBConnected, require('./src/routes/authRoutes'));
app.use('/api/exam', ensureDBConnected, require('./src/routes/examRoutes'));
app.use('/api/admin', ensureDBConnected, require('./src/routes/adminRoutes'));

// Root health endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'UP', message: 'Exam Portal Backend API running cleanly' });
});

const PORT = process.env.PORT || 5050;
app.listen(PORT, () => {
  console.log(`Exam Portal Backend running on http://localhost:${PORT}`);
});
