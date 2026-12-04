"""Generate lightweight, dependency-free WAV cues for 韶关守卫者.

The game ships with .wav assets so Web and WeChat builds share the same clips.
Run: python tools/generate-audio.py
"""
from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

RATE = 22050
OUT = Path(__file__).resolve().parents[1] / "assets" / "bundles" / "skins" / "audio"
random.seed(20261204)


def write_wav(name: str, samples: list[float]) -> None:
    peak = max(1e-9, max(abs(x) for x in samples))
    scale = 0.86 / peak if peak > 0.86 else 1.0
    data = b"".join(struct.pack("<h", int(max(-1.0, min(1.0, x * scale)) * 32767)) for x in samples)
    with wave.open(str(OUT / name), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(data)


def adsr(t: float, dur: float, attack: float = 0.01, release: float = 0.1) -> float:
    if t < attack:
        return t / attack
    if t > dur - release:
        return max(0.0, (dur - t) / release)
    return 1.0


def tone(freq: float, dur: float, amp: float = 0.2, kind: str = "sine", slide: float = 0.0) -> list[float]:
    out: list[float] = []
    n = int(RATE * dur)
    phase = 0.0
    for i in range(n):
        t = i / RATE
        f = freq + slide * (t / max(dur, 1e-6))
        phase += 2 * math.pi * f / RATE
        if kind == "sine":
            v = math.sin(phase)
        elif kind == "triangle":
            v = 2 / math.pi * math.asin(math.sin(phase))
        elif kind == "square":
            v = 1.0 if math.sin(phase) >= 0 else -1.0
        else:
            v = math.sin(phase) + 0.32 * math.sin(phase * 2) + 0.16 * math.sin(phase * 3)
        out.append(v * amp * adsr(t, dur))
    return out


def noise(dur: float, amp: float = 0.1, lowpass: float = 0.06) -> list[float]:
    out: list[float] = []
    y = 0.0
    for i in range(int(RATE * dur)):
        y += (random.uniform(-1, 1) - y) * lowpass
        out.append(y * amp * adsr(i / RATE, dur, 0.002, 0.08))
    return out


def mix(*tracks: list[float]) -> list[float]:
    n = max(len(t) for t in tracks)
    out = [0.0] * n
    for track in tracks:
        for i, v in enumerate(track):
            out[i] += v
    return out


def pad(freq: float, dur: float, amp: float = 0.08) -> list[float]:
    return mix(
        tone(freq, dur, amp, "sine"),
        tone(freq * 1.5, dur, amp * 0.34, "sine"),
        tone(freq * 2.01, dur, amp * 0.18, "triangle"),
    )


def bgm() -> list[float]:
    # 24 秒五声音阶循环：D 宫，慢速铺底 + 稀疏拨弦 + 低频心跳。
    seconds = 24.0
    out = [0.0] * int(RATE * seconds)
    roots = [146.83, 164.81, 146.83, 196.00]
    melody = [293.66, 329.63, 392.00, 440.00, 392.00, 329.63, 293.66, 261.63]
    for bar in range(8):
        start = int(bar * 3.0 * RATE)
        chord = pad(roots[bar % len(roots)], 3.6, 0.055)
        for i, v in enumerate(chord):
            if start + i < len(out):
                out[start + i] += v
        if bar % 2 == 0:
            for note_i in range(2):
                note = melody[(bar + note_i * 3) % len(melody)]
                pluck = tone(note, 1.1, 0.055, "triangle", -12)
                at = start + int((note_i * 1.35 + 0.4) * RATE)
                for i, v in enumerate(pluck):
                    if at + i < len(out):
                        out[at + i] += v
        # 轻柔心跳，避免 BGM 抢走命中音效。
        for beat in (0.0, 1.5):
            at = start + int(beat * RATE)
            thump = tone(58, 0.22, 0.075, "sine", -20)
            for i, v in enumerate(thump):
                if at + i < len(out):
                    out[at + i] += v
    # 首尾交叉淡化，循环点不爆音。
    fade = int(RATE * 0.5)
    for i in range(fade):
        out[i] *= i / fade
        out[-1 - i] *= i / fade
    return out


def ult() -> list[float]:
    sweep = tone(180, 0.55, 0.22, "sine", 620)
    ring = tone(880, 1.0, 0.14, "sine", -180)
    shimmer = mix(tone(1320, 0.7, 0.06), tone(1760, 0.6, 0.04), noise(0.5, 0.07, 0.2))
    impact = noise(0.35, 0.18, 0.11)
    return mix(sweep, ring, shimmer, impact)


def levelup() -> list[float]:
    notes = [523.25, 659.25, 783.99, 1046.5]
    out: list[float] = []
    for i, n in enumerate(notes):
        part = tone(n, 0.28, 0.14, "triangle")
        out.extend([0.0] * int(RATE * 0.06))
        out[-len(part):] = [a + b for a, b in zip(out[-len(part):], part)]
    return out


def boss() -> list[float]:
    roar = mix(tone(72, 1.1, 0.24, "saw", -18), noise(1.0, 0.13, 0.03))
    gong = mix(tone(196, 1.2, 0.12, "sine"), tone(294, 1.0, 0.07, "sine"), noise(0.6, 0.05, 0.08))
    return mix(roar, gong)


def buy() -> list[float]:
    return mix(tone(880, 0.12, 0.12, "triangle"), tone(1320, 0.2, 0.08, "sine"))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    write_wav("bgm.wav", bgm())
    write_wav("ult.wav", ult())
    write_wav("levelup.wav", levelup())
    write_wav("boss.wav", boss())
    write_wav("buy.wav", buy())
    for p in sorted(OUT.glob("*.wav")):
        print(f"{p.name:14s} {p.stat().st_size:>8d} bytes")
