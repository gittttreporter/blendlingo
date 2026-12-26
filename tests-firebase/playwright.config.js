// Real Firebase SDK and real security rules against the Firebase emulators: npm run test:firebase
import { defineConfig } from '@playwright/test';
import base from '../playwright.config.js';

export default defineConfig({ ...base, testDir: '.', workers: 1, fullyParallel: false, retries: 0, timeout: 60_000, reporter: 'list' });
