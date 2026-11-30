// ============================================================================
// audio.js - ระบบสร้างเสียงเอฟเฟกต์ด้วย Web Audio API (ไม่ต้องใช้ไฟล์เสียงข้างนอก!)
// ============================================================================

const SoundFX = (() => {
  let audioCtx = null;
  let isMuted = false;

  /** สร้าง AudioContext ตอนผู้เล่นกดปุ่มครั้งแรก (เบราว์เซอร์บังคับให้มี interaction ก่อน) */
  function getContext() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        audioCtx = new AudioContext();
      }
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  }

  /** เล่นเสียงโน้ตสั้นๆ แบบสังเคราะห์เสียง */
  function playTone({ freqStart, freqEnd, duration, type = "sine", volume = 0.12, delay = 0 }) {
    if (isMuted) return;
    const ctx = getContext();
    if (!ctx) return;

    const startTime = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    }

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  return {
    toggleMute() {
      isMuted = !isMuted;
      return isMuted;
    },
    slash() {
      playTone({ freqStart: 420, freqEnd: 150, duration: 0.09, type: "triangle", volume: 0.12 });
    },
    hit() {
      playTone({ freqStart: 190, freqEnd: 70, duration: 0.08, type: "square", volume: 0.08 });
    },
    dash() {
      playTone({ freqStart: 280, freqEnd: 620, duration: 0.12, type: "sine", volume: 0.12 });
    },
    wave() {
      playTone({ freqStart: 520, freqEnd: 240, duration: 0.18, type: "sawtooth", volume: 0.1 });
    },
    nova() {
      playTone({ freqStart: 160, freqEnd: 45, duration: 0.35, type: "sawtooth", volume: 0.16 });
      playTone({ freqStart: 540, freqEnd: 180, duration: 0.25, type: "triangle", volume: 0.1 });
    },
    pickup() {
      playTone({ freqStart: 620, freqEnd: 920, duration: 0.08, type: "sine", volume: 0.08 });
    },
    hurt() {
      playTone({ freqStart: 140, freqEnd: 60, duration: 0.15, type: "sawtooth", volume: 0.13 });
    },
    levelUp() {
      const notes = [523, 659, 784, 1046]; // C5 - E5 - G5 - C6
      notes.forEach((freq, i) => {
        playTone({ freqStart: freq, duration: 0.14, type: "triangle", volume: 0.14, delay: i * 0.08 });
      });
    },
    bossWarn() {
      playTone({ freqStart: 220, freqEnd: 180, duration: 0.22, type: "sawtooth", volume: 0.14, delay: 0 });
      playTone({ freqStart: 220, freqEnd: 160, duration: 0.3, type: "sawtooth", volume: 0.14, delay: 0.25 });
    },
    chop() {
      playTone({ freqStart: 260, freqEnd: 110, duration: 0.07, type: "triangle", volume: 0.1 });
    },
    craft() {
      playTone({ freqStart: 440, freqEnd: 660, duration: 0.1, type: "sine", volume: 0.12, delay: 0 });
      playTone({ freqStart: 660, freqEnd: 880, duration: 0.14, type: "triangle", volume: 0.12, delay: 0.09 });
    },
  };
})();
