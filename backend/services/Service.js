const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const express = require('express');
const cors = require('cors');
const connectDB = require('../src/config/db');
const Helper = require('../src/utils/Helper');

// Connect to MongoDB and initialize storage folders
connectDB();
Helper.createFolders();

module.exports = {
  getApp: () => {
    const app = express();
    if (process.env.TRUST_PROXY === 'true') {
      app.set('trust proxy', 1);
    }

    // Production CORS & header handling
    app.use(
      cors({
        origin: true,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
        allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization', 'X-App-Module', 'X-Question-Bank-Password'],
        exposedHeaders: ['Content-Disposition'],
      })
    );
    app.options('*', cors());

    // Request timeout handling (30 minutes per request)
    app.use((req, res, next) => {
      req.setTimeout(30 * 60 * 1000);
      next();
    });

    // Request payload limit (for large Word / Excel question template uploads)
    app.use(express.json({ limit: '100mb' }));
    app.use(express.urlencoded({ extended: true, limit: '100mb' }));

    return app;
  },
};
