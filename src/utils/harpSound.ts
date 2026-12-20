type AudioContextConstructor = typeof AudioContext;

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Call synchronously inside a click/submit handler before async work
 * so browser autoplay policies keep audio unlocked when login/logout completes.
 */
export function unlockHarpAudio(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore unsupported audio contexts
  }
}

function playHarpArpeggio(frequencies: number[], stepSeconds: number): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const scheduleNotes = () => {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.2, ctx.currentTime);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.22, ctx.currentTime);

      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      const baseStart = ctx.currentTime + 0.015;
      const lastIndex = frequencies.length - 1;

      frequencies.forEach((freq, idx) => {
        const start = baseStart + idx * stepSeconds;
        const isLast = idx === lastIndex;
        const duration = isLast ? 1.25 : 0.72;

        const oscMain = ctx.createOscillator();
        oscMain.type = 'triangle';
        oscMain.frequency.setValueAtTime(freq, start);

        const oscHarmonic = ctx.createOscillator();
        oscHarmonic.type = 'sine';
        oscHarmonic.frequency.setValueAtTime(freq * 2, start);

        const harmonicGain = ctx.createGain();
        harmonicGain.gain.setValueAtTime(0.22, start);
        harmonicGain.gain.exponentialRampToValueAtTime(0.001, start + duration * 0.65);

        const pluckFilter = ctx.createBiquadFilter();
        pluckFilter.type = 'lowpass';
        pluckFilter.Q.setValueAtTime(1.1, start);
        pluckFilter.frequency.setValueAtTime(Math.min(4800, freq * 4.5), start);
        pluckFilter.frequency.exponentialRampToValueAtTime(
          Math.max(520, freq * 1.45),
          start + 0.42
        );

        const noteGain = ctx.createGain();
        const peakGain = isLast ? 0.34 : 0.25;
        noteGain.gain.setValueAtTime(0.0001, start);
        noteGain.gain.linearRampToValueAtTime(peakGain, start + 0.008);
        noteGain.gain.exponentialRampToValueAtTime(0.0008, start + duration);

        oscMain.connect(pluckFilter);
        oscHarmonic.connect(harmonicGain);
        harmonicGain.connect(pluckFilter);
        pluckFilter.connect(noteGain);
        noteGain.connect(compressor);

        oscMain.start(start);
        oscHarmonic.start(start);
        oscMain.stop(start + duration + 0.04);
        oscHarmonic.stop(start + duration + 0.04);
      });
    };

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(scheduleNotes)
        .catch(() => {});
    } else {
      scheduleNotes();
    }
  } catch {
    // Ignore audio errors gracefully
  }
}

const ASCENDING_HARP_FREQS = [
  261.63, // C4
  329.63, // E4
  392.0, // G4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  783.99, // G5
  1046.5, // C6
];

const DESCENDING_HARP_FREQS = [...ASCENDING_HARP_FREQS].reverse();

export function playHarpLoginSound(): void {
  playHarpArpeggio(ASCENDING_HARP_FREQS, 0.056);
}

export function playHarpLogoutSound(): void {
  playHarpArpeggio(DESCENDING_HARP_FREQS, 0.058);
}

/**
 * Plays a short, refined two-note chime when selecting an item from the main menu.
 */
export function playMenuSelectSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const scheduleClick = () => {
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.09, ctx.currentTime);
      masterGain.connect(ctx.destination);

      const notes = [
        { freq: 523.25, delay: 0, duration: 0.14, peak: 0.42 }, // C5
        { freq: 783.99, delay: 0.032, duration: 0.22, peak: 0.34 }, // G5
      ];

      const baseStart = ctx.currentTime + 0.005;

      notes.forEach(({ freq, delay, duration, peak }) => {
        const start = baseStart + delay;

        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        const shimmer = ctx.createOscillator();
        shimmer.type = 'triangle';
        shimmer.frequency.setValueAtTime(freq * 2, start);

        const shimmerGain = ctx.createGain();
        shimmerGain.gain.setValueAtTime(0.12, start);
        shimmerGain.gain.exponentialRampToValueAtTime(0.001, start + duration * 0.6);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(3200, start);
        filter.frequency.exponentialRampToValueAtTime(950, start + duration);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(peak, start + 0.006);
        env.gain.exponentialRampToValueAtTime(0.0008, start + duration);

        osc.connect(filter);
        shimmer.connect(shimmerGain);
        shimmerGain.connect(filter);
        filter.connect(env);
        env.connect(masterGain);

        osc.start(start);
        shimmer.start(start);
        osc.stop(start + duration + 0.03);
        shimmer.stop(start + duration + 0.03);
      });
    };

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(scheduleClick)
        .catch(() => {});
    } else {
      scheduleClick();
    }
  } catch {
    // Ignore audio errors gracefully
  }
}
