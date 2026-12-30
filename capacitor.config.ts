import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.vnm3.app',
  appName: 'VNM 3.0',
  webDir: 'dist-ios',
  backgroundColor: '#08080C',
  ios: { contentInset: 'never', scheme: 'App' },
  plugins: { LocalNotifications: { presentationOptions: ['banner', 'sound', 'list'] } },
}
export default config
