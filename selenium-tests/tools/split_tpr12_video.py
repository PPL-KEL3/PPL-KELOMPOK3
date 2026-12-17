"""Memotong rekaman TPR-12 menjadi satu video per test case.

Sumber : D:\\Bachelor Degree Tel-U\\Study\\SEMESTER 5\\PPL\\Video TC\\TPR12 Test case.mp4
Output : D:\\Bachelor Degree Tel-U\\Study\\SEMESTER 5\\PPL\\Video TC\\TPR12\\TC-SCH-xx.mp4

Batas tiap segmen ditentukan dari penanda di layar:
  * terminal menampilkan header test berikutnya (teks merah)  -> awal test case baru
  * jendela browser dibuka kembali (layar gelap -> terang)     -> aksi test dimulai
Satu segmen = dari beberapa detik sebelum browser dibuka/diajukan sampai beberapa
detik setelah header test berikutnya muncul (termasuk baris PASSED).
"""

import subprocess
from pathlib import Path

import cv2
import numpy as np

SOURCE = Path(
    r"D:\Bachelor Degree Tel-U\Study\SEMESTER 5\PPL\Video TC\TPR12 Test case.mp4"
)
OUT_DIR = Path(r"D:\Bachelor Degree Tel-U\Study\SEMESTER 5\PPL\Video TC\TPR12")
FFMPEG = Path(
    r"D:\Bachelor Degree Tel-U\Study\SEMESTER 5\PPL\LOKA\PPL-KELOMPOK3\selenium-tests"
    r"\.venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
)

# Detik penanda: header test case (teks merah) dan buka browser (layar gelap -> terang).
HEADER_MARKS = [
    7.2, 17.5, 38.7, 50.7, 68.2, 85.9, 103.6, 118.0,
    135.2, 154.8, 167.7, 179.7, 183.2,
]
BROWSER_OPENS = [
    9.1, 18.3, 39.4, 52.4, 69.8, 90.5, 105.7, 122.0,
    135.6, 156.8, 169.2, 179.9, 183.3,
]
# Rekaman berhenti menampilkan aktivitas di detik ini (sisanya layar diam).
CONTENT_END = 196.0
CASE_IDS = [
    "TC-SCH-01", "TC-SCH-02", "TC-SCH-03", "TC-SCH-04", "TC-SCH-05",
    "TC-SCH-06", "TC-SCH-07", "TC-SCH-08", "TC-SCH-09", "TC-SCH-10",
    "TC-SCH-11", "TC-SCH-12", "TC-SCH-13",
]
LEAD = 0.6      # detik sebelum browser dibuka
TAIL = 4.0      # detik setelah header test berikutnya (menangkap baris PASSED)


def video_duration(path):
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS)
    frames = cap.get(cv2.CAP_PROP_FRAME_COUNT)
    cap.release()
    return frames / fps


def is_dark(frame):
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    return float(gray.mean()) < 60


def find_browser_open(duration, start, limit):
    """Cari momen pertama jendela browser muncul (frame gelap -> terang) setelah start."""
    cap = cv2.VideoCapture(str(SOURCE))
    cap.set(cv2.CAP_PROP_POS_MSEC, start * 1000)
    found = None
    while True:
        pos = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000
        if pos > limit:
            break
        ok, frame = cap.read()
        if not ok:
            break
        if not is_dark(frame):
            found = pos
            break
    cap.release()
    return found if found is not None else start + 1.0


def build_segments(duration):
    content_end = min(duration, CONTENT_END)
    segments = []
    for index, (header, case_id) in enumerate(zip(HEADER_MARKS, CASE_IDS)):
        next_header = (
            HEADER_MARKS[index + 1] if index + 1 < len(HEADER_MARKS) else content_end
        )
        browser = find_browser_open(duration, header, min(header + 8, duration))
        start = max(0.0, browser - LEAD)
        end = min(content_end, next_header + TAIL)
        segments.append((case_id, start, end))
    return segments


def cut(segment):
    case_id, start, end = segment
    target = OUT_DIR / f"{case_id}.mp4"
    command = [
        str(FFMPEG), "-y", "-hide_banner", "-loglevel", "error",
        "-ss", f"{start:.3f}", "-i", str(SOURCE), "-t", f"{end - start:.3f}",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
        "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
        str(target),
    ]
    subprocess.run(command, check=True)
    return target, start, end


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    duration = video_duration(SOURCE)
    segments = build_segments(duration)
    total = 0.0
    for segment in segments:
        target, start, end = cut(segment)
        total += end - start
        size_mb = target.stat().st_size / (1024 * 1024)
        print(
            f"{target.name:14s} {start:7.2f} -> {end:7.2f} "
            f"({end - start:6.2f}s, {size_mb:5.2f} MB)"
        )
    print(f"\nTotal {len(segments)} file, durasi {total:.2f}s dari {duration:.2f}s")


if __name__ == "__main__":
    main()
