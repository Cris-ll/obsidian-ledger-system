import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'asia.vsdoex.finance',
  appName: 'Finance',
  webDir: 'dist',
  server: {
    url: 'https://finance.vsdoex.asia',
    cleartext: false,
    allowNavigation: ['finance.vsdoex.asia', 'finance-api.vsdoex.asia', '*.cloudflareaccess.com'],
  },
  plugins: {
    App: {
      disableBackButtonHandler: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'LIGHT',
      backgroundColor: '#f5f7f9',
    },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 350,
      launchFadeOutDuration: 180,
      backgroundColor: '#f5f7f9',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_INSIDE',
      showSpinner: false,
    },
  },
}

export default config
