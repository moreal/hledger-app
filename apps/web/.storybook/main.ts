import type { StorybookConfig } from 'storybook-solidjs-vite';
const config: StorybookConfig = {
  framework: 'storybook-solidjs-vite',
  stories: ['../../../packages/ui-web/src/**/*.stories.tsx', '../src/I18n.stories.tsx'],
  // Scraped previews are local review data, never part of a deployable build.
  staticDirs: (_dirs, { configType }) => (configType === 'DEVELOPMENT' ? ['./public'] : []),
  async viteFinal(config, { configType }) {
    if (configType === 'PRODUCTION') {
      config.publicDir = false;
      config.base = './';
    }
    return config;
  },
  core: { disableTelemetry: true },
};
export default config;
