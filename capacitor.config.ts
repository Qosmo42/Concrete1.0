import type { CapacitorConfig } from '@capacitor/cli'
const config: CapacitorConfig = {
  appId: 'be.electricianpro.app',
  appName: 'ELECTRICIAN PRO',
  webDir: 'dist',
  backgroundColor: '#0f172a',
  plugins: { LocalNotifications: { smallIcon: 'ic_stat_bolt', iconColor: '#f5b800' } },
}
export default config
