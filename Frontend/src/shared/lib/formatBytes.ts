const gigabytes = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

export function formatBytes(bytes: number) {
  return `${gigabytes.format(bytes / 1_000_000_000)} GB`
}
