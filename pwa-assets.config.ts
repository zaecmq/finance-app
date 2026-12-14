import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0.1, resizeOptions: { background: '#7C3AED' } },
    apple: { ...minimal2023Preset.apple, padding: 0.1, resizeOptions: { background: '#7C3AED' } },
  },
  images: ['public/logo.svg'],
})
