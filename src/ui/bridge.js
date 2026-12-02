// Propojení React UI se hrou. Hra sem po startu zaregistruje své akce,
// UI je volá z tlačítek – díky tomu na sobě nic nezávisí.

export const actions = {
  start: () => {},
  restart: () => {},
  resume: () => {},
  menu: () => {},
  settings: () => {},
  closeSettings: () => {},
  setVolume: () => {},
  setSensitivity: () => {},
  resetSettings: () => {},
}

export function bindActions(next) {
  Object.assign(actions, next)
}
