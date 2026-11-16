import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

fetch('config.json')
  .then((response) => response.json())
  .then((config) => {
    (window as any).runtimeConfig = config;
    bootstrapApplication(App, appConfig).catch((err) => console.error(err));
  })
  .catch((err) => {
    console.error('Config fetch failed, using fallback apiUrl:', err);
    const defaultApiUrl =
      typeof window !== 'undefined' && window.location.port === '4200'
        ? 'http://localhost:5050/api'
        : `${window.location.origin}/api`;
    (window as any).runtimeConfig = { apiUrl: defaultApiUrl };
    bootstrapApplication(App, appConfig).catch((bootErr) => console.error(bootErr));
  });
