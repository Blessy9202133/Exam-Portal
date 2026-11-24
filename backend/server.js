const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const connectDB = require('./src/config/db');

dotenv.config();

const app = express();

// Connect to MongoDB
connectDB();

// Production-ready CORS & Header handling matching WFMS / Chat Bot
app.use(cors({
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization', 'X-App-Module'],
  exposedHeaders: ['Content-Disposition']
}));
app.options('*', cors());

// Request payload limit (for large Word / Excel question template uploads)
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Ensure upload directories exist
const uploadDir = path.join(__dirname, 'uploads');
const imagesDir = path.join(uploadDir, 'images');
if (!fs.existsSync(imagesDir)) {
  fs.mkdirSync(imagesDir, { recursive: true });
}

// Serve uploaded question images statically from /uploads
app.use('/uploads', express.static(uploadDir));

// Routes
app.use('/api/auth', require('./src/routes/authRoutes'));
app.use('/api/exam', require('./src/routes/examRoutes'));
app.use('/api/admin', require('./src/routes/adminRoutes'));

// Root health endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'UP', message: 'Exam Portal Backend API running cleanly' });
});

const PORT = process.env.PORT || 5050;
app.listen(PORT, () => {
  console.log(`Exam Portal Backend running on http://localhost:${PORT}`);
});
