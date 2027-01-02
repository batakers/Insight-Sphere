/** Bunyi setelah scan. Safari di iPhone tidak bisa bergetar, jadi tanpa bunyi kasir harus selalu melihat layar. */
export function createScanSound() {
  const context = new AudioContext();

  const tone = (frequency: number, after: number, seconds: number) => {
    const start = context.currentTime + after;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.frequency.value = frequency;
    volume.gain.setValueAtTime(0.25, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    oscillator.connect(volume).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds);
  };

  return {
    /** Satu nada tinggi kalau barangnya masuk, dua nada rendah kalau tidak. */
    play(added: boolean) {
      void context.resume();
      if (added) return tone(1_760, 0, 0.12);
      tone(330, 0, 0.14);
      tone(330, 0.2, 0.14);
    },
    close: () => void context.close(),
  };
}
