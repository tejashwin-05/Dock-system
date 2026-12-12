const PALETTE = [
  { bg: "#ccfbf1", fg: "#134e4a", border: "#5eead4" },
  { bg: "#e0e7ff", fg: "#312e81", border: "#a5b4fc" },
  { bg: "#fef3c7", fg: "#78350f", border: "#fcd34d" },
  { bg: "#fce7f3", fg: "#831843", border: "#f9a8d4" },
  { bg: "#dcfce7", fg: "#14532d", border: "#86efac" },
  { bg: "#e2e8f0", fg: "#1e293b", border: "#94a3b8" },
  { bg: "#ffedd5", fg: "#7c2d12", border: "#fdba74" },
  { bg: "#fae8ff", fg: "#701a75", border: "#f0abfc" },
];

export function carrierColor(carrierId: string) {
  let hash = 0;
  for (let i = 0; i < carrierId.length; i++) hash = (hash * 31 + carrierId.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}
