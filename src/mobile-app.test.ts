/// <reference types="node" />

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('Android app shell configuration', () => {
  it('loads the production finance site through the Capacitor WebView', async () => {
    const { default: config } = await import('../capacitor.config')

    expect(config.appId).toBe('asia.vsdoex.finance')
    expect(config.appName).toBe('Finance')
    expect(config.webDir).toBe('dist')
    expect(config.server).toMatchObject({
      url: 'https://finance.vsdoex.asia',
      cleartext: false,
      allowNavigation: ['finance.vsdoex.asia', 'finance-api.vsdoex.asia', '*.cloudflareaccess.com'],
    })
  })

  it('keeps the Android WebView viewport and title aligned with the app shell', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')

    expect(html).toContain('viewport-fit=cover')
    expect(html).toContain('<title>Finance</title>')
  })

  it('reserves safe-area space for mobile bottom navigation', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'App.css'), 'utf8')

    expect(css).toContain('env(safe-area-inset-bottom)')
    expect(css).toContain('scroll-padding-bottom')
  })

  it('uses the finance visual identity for native Android resources', () => {
    const resRoot = join(process.cwd(), 'android', 'app', 'src', 'main', 'res')
    const colors = readFileSync(join(resRoot, 'values', 'colors.xml'), 'utf8')
    const styles = readFileSync(join(resRoot, 'values', 'styles.xml'), 'utf8')
    const launcherBackground = readFileSync(join(resRoot, 'values', 'ic_launcher_background.xml'), 'utf8')
    const adaptiveIcon = readFileSync(join(resRoot, 'mipmap-anydpi-v26', 'ic_launcher.xml'), 'utf8')
    const roundAdaptiveIcon = readFileSync(join(resRoot, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'), 'utf8')
    const manifest = readFileSync(join(process.cwd(), 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8')

    expect(colors).toContain('<color name="colorPrimary">#2D7A5E</color>')
    expect(colors).toContain('<color name="financeSurface">#F5F7F9</color>')
    expect(launcherBackground).toContain('#F5F7F9')
    expect(styles).toContain('windowSplashScreenBackground')
    expect(styles).toContain('@drawable/finance_splash')
    expect(adaptiveIcon).toContain('@drawable/finance_launcher_foreground')
    expect(roundAdaptiveIcon).toContain('@drawable/finance_launcher_foreground')
    expect(manifest).toContain('android:allowBackup="false"')
    expect(manifest).toContain('android:usesCleartextTraffic="false"')
  })
})
