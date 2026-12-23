import math
import os
import struct
import wave

SAMPLE_RATE = 22050
OUT_PATH = os.path.join("src", "assets", "audio", "christmas-bgm.wav")

NOTE_FREQ = {
    "R": 0.0,
    "G3": 196.00, "A3": 220.00, "B3": 246.94,
    "C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23, "F#4": 369.99, "G4": 392.00, "A4": 440.00, "B4": 493.88,
    "C5": 523.25, "D5": 587.33, "E5": 659.25, "F5": 698.46, "F#5": 739.99, "G5": 783.99, "A5": 880.00,
}

# Classic "We Wish You a Merry Christmas" (in G major, 3/4 waltz feel)
# Each tuple: (melody_note, bass_note, beats)
BEAT_SEC = 0.44
SCORE = [
    # Phrase 1: We wish you a Merry Christmas
    ("D4", "G3", 1.0),
    ("G4", "G3", 1.0), ("G4", None, 0.5), ("A4", None, 0.5), ("G4", None, 0.5), ("F#4", None, 0.5),
    ("E4", "C4", 1.0), ("E4", None, 1.0), ("E4", "C4", 1.0),
    # Phrase 2: We wish you a Merry Christmas
    ("A4", "D4", 1.0), ("A4", None, 0.5), ("B4", None, 0.5), ("A4", None, 0.5), ("G4", None, 0.5),
    ("F#4", "D4", 1.0), ("D4", None, 1.0), ("D4", "D4", 1.0),
    # Phrase 3: We wish you a Merry Christmas
    ("B4", "G3", 1.0), ("B4", None, 0.5), ("C5", None, 0.5), ("B4", None, 0.5), ("A4", None, 0.5),
    ("G4", "E4", 1.0), ("E4", None, 1.0), ("D4", "C4", 0.5), ("D4", None, 0.5),
    # Phrase 4: And a Happy New Year
    ("E4", "C4", 1.0), ("A4", "D4", 1.0), ("F#4", "D4", 1.0),
    ("G4", "G3", 2.0), ("D4", "G3", 1.0),
    # Bridge: Good tidings we bring to you and your kin
    ("G4", "G3", 1.0), ("G4", None, 1.0), ("G4", None, 1.0),
    ("F#4", "D4", 2.0), ("F#4", None, 1.0),
    ("G4", "E4", 1.0), ("F#4", "D4", 1.0), ("E4", "C4", 1.0),
    ("D4", "D4", 2.0), ("A4", "D4", 1.0),
    # Good tidings for Christmas and a Happy New Year
    ("B4", "G3", 1.0), ("A4", "D4", 1.0), ("G4", "E4", 1.0),
    ("D5", "G3", 1.0), ("D4", "B3", 1.0), ("D4", "C4", 0.5), ("D4", None, 0.5),
    ("E4", "C4", 1.0), ("A4", "D4", 1.0), ("F#4", "D4", 1.0),
    ("G4", "G3", 3.0),
]


def add_music_box_note(buf, start_idx, freq, dur_sec, amp):
    if freq <= 0:
        return
    # Warm celesta / music-box decay extends gently beyond note value
    ring_sec = max(dur_sec * 1.45, 0.9)
    n_samples = int(ring_sec * SAMPLE_RATE)
    end_idx = min(len(buf), start_idx + n_samples)
    attack = int(0.008 * SAMPLE_RATE)
    for i in range(start_idx, end_idx):
        t = (i - start_idx) / SAMPLE_RATE
        env = (i - start_idx) / attack if (i - start_idx) < attack else math.exp(-t * 3.1)
        # Fundamental + warm octave + subtle bell 3rd partial
        sig = (
            0.70 * math.sin(2.0 * math.pi * freq * t)
            + 0.22 * math.sin(2.0 * math.pi * (freq * 2.0) * t) * math.exp(-t * 2.2)
            + 0.08 * math.sin(2.0 * math.pi * (freq * 3.0) * t) * math.exp(-t * 5.0)
        )
        buf[i] += sig * env * amp


def main():
    total_beats = sum(b for _, _, b in SCORE)
    total_sec = total_beats * BEAT_SEC + 1.8
    buf = [0.0] * int(total_sec * SAMPLE_RATE)

    cursor_sec = 0.25
    for mel, bass, beats in SCORE:
        dur = beats * BEAT_SEC
        idx = int(cursor_sec * SAMPLE_RATE)
        add_music_box_note(buf, idx, NOTE_FREQ[mel], dur, 0.34)
        if bass:
            add_music_box_note(buf, idx, NOTE_FREQ[bass], dur * 1.6, 0.16)
            # Soft arpeggiated fifth for warmth
            add_music_box_note(buf, idx + int(0.06 * SAMPLE_RATE), NOTE_FREQ[bass] * 1.5, dur * 1.3, 0.08)
        cursor_sec += dur

    # Simple warm feedback delay (reverb)
    delay_samples = int(0.19 * SAMPLE_RATE)
    for i in range(delay_samples, len(buf)):
        buf[i] += 0.22 * buf[i - delay_samples]

    peak = max(abs(x) for x in buf) or 1.0
    scale = 0.86 / peak

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with wave.open(OUT_PATH, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for s in buf:
            v = max(-32767, min(32767, int(s * scale * 32767)))
            frames += struct.pack("<h", v)
        wf.writeframes(frames)

    print(f"Generated {OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes, {total_sec:.1f}s)")


if __name__ == "__main__":
    main()
