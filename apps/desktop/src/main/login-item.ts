/**
 * Register "start at sign-in" once. If the entry already exists we leave it,
 * so a choice the owner made in Task Manager → Startup isn't overridden.
 */
export function shouldRegisterLoginItem(isPackaged: boolean, current: { openAtLogin: boolean }): boolean {
  return isPackaged && !current.openAtLogin;
}
