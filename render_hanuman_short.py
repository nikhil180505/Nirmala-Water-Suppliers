import os
import subprocess
import imageio_ffmpeg

ASSETS_DIR = r"C:\Users\dell\Downloads\JalSeva\hanuman_short_assets"
OUTPUT_MP4 = r"C:\Users\dell\Downloads\JalSeva\hanuman_shri_ram_short.mp4"
ROOT_DIR = r"C:\Users\dell\Downloads\JalSeva"

ff = imageio_ffmpeg.get_ffmpeg_exe()

# File paths
scene1 = os.path.join(ASSETS_DIR, "scene1.jpg")
scene2 = os.path.join(ASSETS_DIR, "scene2.jpg")
sub0 = os.path.join(ASSETS_DIR, "sub_0.png")
sub1 = os.path.join(ASSETS_DIR, "sub_1.png")
sub2 = os.path.join(ASSETS_DIR, "sub_2.png")
sub3 = os.path.join(ASSETS_DIR, "sub_3.png")
bgm = os.path.join(ASSETS_DIR, "bgm.wav")

v0 = os.path.join(ROOT_DIR, "line_0.mp3")
v1 = os.path.join(ROOT_DIR, "line_1.mp3")
v2 = os.path.join(ROOT_DIR, "line_2.mp3")
v3 = os.path.join(ROOT_DIR, "line_3.mp3")

# We want 30 fps
# Scene 1: 7.5s (225 frames)
# Scene 2: 11.5s (345 frames)
# xfade duration 0.6s at offset 6.9s -> total length = 7.5 + 11.5 - 0.6 = 18.4s

# Filter graph:
# 1. Video branch:
# [0:v] -> scale, crop, zoompan (7.5s = 225 frames) -> [s1]
# [1:v] -> scale, crop, zoompan (11.5s = 345 frames) -> [s2]
# [s1][s2] xfade=transition=fade:duration=0.6:offset=6.9 -> [bg]
# [bg][2:v] overlay=0:0:enable='between(t,0,3.19)' [v_s0];
# [v_s0][3:v] overlay=0:0:enable='between(t,3.19,7.10)' [v_s1];
# [v_s1][4:v] overlay=0:0:enable='between(t,7.10,12.36)' [v_s2];
# [v_s2][5:v] overlay=0:0:enable='between(t,12.36,18.30)' [v_final]
#
# 2. Audio branch:
# [6:a][7:a][8:a][9:a] concat=n=4:v=0:a=1 [voice];
# [voice][10:a] amix=inputs=2:weights='1.0 0.35':duration=first [a_final]

filter_complex = (
    # Scene 1 zoom
    "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,"
    "zoompan=z='min(zoom+0.0007,1.15)':d=225:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=30[s1];"
    # Scene 2 zoom
    "[1:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,"
    "zoompan=z='min(zoom+0.0005,1.12)':d=345:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=30[s2];"
    # Crossfade
    "[s1][s2]xfade=transition=fade:duration=0.6:offset=6.9[bg];"
    # Overlays
    "[bg][2:v]overlay=0:0:enable='between(t,0,3.19)'[v0];"
    "[v0][3:v]overlay=0:0:enable='between(t,3.19,7.00)'[v1];"
    "[v1][4:v]overlay=0:0:enable='between(t,7.00,12.36)'[v2];"
    "[v2][5:v]overlay=0:0:enable='between(t,12.36,18.30)'[v_out];"
    # Audio
    "[6:a][7:a][8:a][9:a]concat=n=4:v=0:a=1[voice];"
    "[voice]volume=1.5[v_boost];"
    "[v_boost][10:a]amix=inputs=2:weights='1.0 0.25':normalize=0[mixed];"
    "[mixed]aformat=sample_rates=44100:channel_layouts=stereo[a_out]"
)

cmd = [
    ff, "-y",
    "-loop", "1", "-t", "7.5", "-i", scene1,      # 0:v
    "-loop", "1", "-t", "11.5", "-i", scene2,     # 1:v
    "-i", sub0,                                   # 2:v
    "-i", sub1,                                   # 3:v
    "-i", sub2,                                   # 4:v
    "-i", sub3,                                   # 5:v
    "-i", v0,                                     # 6:a
    "-i", v1,                                     # 7:a
    "-i", v2,                                     # 8:a
    "-i", v3,                                     # 9:a
    "-i", bgm,                                    # 10:a
    "-filter_complex", filter_complex,
    "-map", "[v_out]",
    "-map", "[a_out]",
    "-c:v", "libx264",
    "-preset", "fast",
    "-crf", "18",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "192k",
    "-shortest",
    OUTPUT_MP4
]

print("Rendering high quality animatic Short...")
res = subprocess.run(cmd, capture_output=True, text=True)
if res.returncode != 0:
    print("Error during rendering:")
    print(res.stderr)
else:
    print(f"SUCCESS! Video created at: {OUTPUT_MP4}")
