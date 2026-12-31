/** True only inside the App Store / Play build (Capacitor injects this global before the page loads). */
type CapGlobal = { isNativePlatform?: () => boolean; getPlatform?: () => string }
const cap = () => (globalThis as { Capacitor?: CapGlobal }).Capacitor
export const isNative = () => cap()?.isNativePlatform?.() === true
export const isIOSApp = () => isNative() && cap()?.getPlatform?.() === 'ios'
