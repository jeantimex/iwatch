export function readPreference(key: string) {
  try {
    return localStorage.getItem('iwatch.' + key)
  } catch {
    return null
  }
}

export function savePreference(key: string, value: string) {
  try {
    localStorage.setItem('iwatch.' + key, value)
  } catch {
    // The controls remain usable when browser storage is unavailable.
  }
}
