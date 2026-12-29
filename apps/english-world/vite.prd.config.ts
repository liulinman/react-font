import { teachingProfile } from '../../scripts/prd-testing/teaching-profile';
import { defineConfig, mergeConfig } from 'vite';
import integration from './vite.integration.config';

export default defineConfig(async env => {
  const base = typeof integration === 'function' ? await integration(env) : await integration;
  return mergeConfig(base, { plugins: teachingProfile(), server: { proxy: { '/admin': { target: 'http://127.0.0.1:5176', changeOrigin: true } } } });
});
