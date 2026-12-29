import { resolve } from 'node:path';

// Only the loopback PRD servers use this plugin. The normal MVP build and
// its redirect from /englishWorld/intensive-reading/* remain untouched.
export function teachingProfile() {
  if (process.env.E2E_TEACHING !== 'true') return [];
  const featureFlag = resolve(__dirname, '../../packages/ui/src/features.ts');
  const studentRouter = resolve(__dirname, '../../apps/english-world/src/router/router.tsx');
  return [
    {
      name: 'prd-teaching-profile',
      apply: 'serve' as const,
      enforce: 'pre' as const,
      transform(code: string, id: string) {
        if (id === featureFlag) {
          const flag = 'export const CLASSROOM_ENABLED = false;';
          if (!code.includes(flag))
            throw Error('PRD teaching profile: update the classroom flag adapter');
          return code.replace(flag, 'export const CLASSROOM_ENABLED = true;');
        }
        if (id !== studentRouter) return;
        const anchor = 'export const router = createBrowserRouter([';
        if (!code.includes(anchor))
          throw Error('PRD teaching profile: update the archived reader mount');
        return code.replace(
          anchor,
          anchor +
            `
  {
    path: '/__automation/intensive-reading/:id',
    lazy: protectedDesktopLayoutRoute('intensiveReading', () => import('@/intensiveReading/IntensiveReadingPage')),
  },`
        );
      },
    },
  ];
}
