import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: 'tests',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
    use: {
        viewport: { width: 1280, height: 850 },
        trace: 'retain-on-failure',
        // Optional: use an installed Chrome instead of Playwright's own browser
        launchOptions: {
            executablePath: process.env.CHROME_PATH || undefined,
            args: ['--enable-unsafe-swiftshader'] // WebGL without a graphics card
        }
    }
});
