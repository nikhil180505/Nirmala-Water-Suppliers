import os
import wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUTPUT_DIR = r"C:\Users\dell\Downloads\JalSeva\hanuman_short_assets"
os.makedirs(OUTPUT_DIR, exist_ok=True)

FONT_PATH = r"C:\Windows\Fonts\NirmalaB.ttf"

def create_bgm(duration=18.5, sr=44100):
    t = np.linspace(0, duration, int(sr * duration), endpoint=False)
    # Tanpura / Om resonant drone (136.1 Hz + harmonics)
    f0 = 136.1
    drone = (
        0.16 * np.sin(2 * np.pi * f0 * t) +
        0.11 * np.sin(2 * np.pi * (f0 * 1.5) * t) +
        0.06 * np.sin(2 * np.pi * (f0 * 2.0) * t) +
        0.04 * np.sin(2 * np.pi * (f0 * 3.0) * t)
    )
    # Slow breathing modulation
    drone *= (0.8 + 0.2 * np.sin(2 * np.pi * 0.2 * t))

    # Divine temple bell strikes at key moments
    bell = np.zeros_like(t)
    strike_times = [0.1, 7.35, 12.35]
    for st in strike_times:
        dt = t - st
        mask = dt >= 0
        decay = np.exp(-dt[mask] * 1.4)
        bell_sound = (
            0.28 * np.sin(2 * np.pi * 587.33 * dt[mask]) +
            0.18 * np.sin(2 * np.pi * 880.00 * dt[mask]) +
            0.12 * np.sin(2 * np.pi * 1174.66 * dt[mask]) +
            0.08 * np.sin(2 * np.pi * 1760.00 * dt[mask])
        ) * decay
        bell[mask] += bell_sound

    # Gentle fade in & fade out
    fade_in = np.minimum(t / 0.5, 1.0)
    fade_out = np.minimum((duration - t) / 1.0, 1.0)
    audio = (drone * 0.7 + bell * 0.8) * fade_in * fade_out
    audio = np.clip(audio, -0.9, 0.9)
    int_data = (audio * 32767).astype(np.int16)

    bgm_path = os.path.join(OUTPUT_DIR, "bgm.wav")
    with wave.open(bgm_path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(int_data.tobytes())
    print(f"BGM generated: {bgm_path}")
    return bgm_path

def create_text_overlay(text, filename, font_size=56, text_color=(255, 225, 100), highlight_color=(255, 130, 20), is_climax=False):
    # 1080 x 1920 canvas
    W, H = 1080, 1920
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)

    try:
        font = ImageFont.truetype(FONT_PATH, font_size)
    except Exception:
        font = ImageFont.load_default()

    # Split text into lines if newline exists
    lines = text.split("\n")
    
    # Calculate bounding box for all lines
    line_sizes = []
    tot_h = 0
    for l in lines:
        bbox = draw.textbbox((0, 0), l, font=font)
        lw = bbox[2] - bbox[0]
        lh = bbox[3] - bbox[1]
        line_sizes.append((lw, lh))
        tot_h += lh + 15
    tot_h -= 15

    # Center position vertically around Y = 1380 (lower third, clear of Instagram Reels UI)
    base_y = 1360 - (tot_h // 2)

    # Draw stylish semi-transparent dark-maroon backdrop badge behind text
    max_w = max(lw for lw, _ in line_sizes)
    pad_x, pad_y = 45, 25
    badge_rect = [
        (W - max_w) // 2 - pad_x,
        base_y - pad_y,
        (W + max_w) // 2 + pad_x,
        base_y + tot_h + pad_y
    ]

    # Draw soft glowing background card
    card = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    card_draw = ImageDraw.Draw(card)
    card_draw.rounded_rectangle(badge_rect, radius=24, fill=(15, 5, 2, 175), outline=(255, 160, 40, 220), width=3)
    im = Image.alpha_composite(im, card)
    draw = ImageDraw.Draw(im)

    curr_y = base_y
    for i, (l, (lw, lh)) in enumerate(zip(lines, line_sizes)):
        x = (W - lw) // 2
        # Drop shadow / black outline for extreme legibility
        for ox, oy in [(-3,-3), (3,-3), (-3,3), (3,3), (-3,0), (3,0), (0,-3), (0,3), (0, 4)]:
            draw.text((x + ox, curr_y + oy), l, font=font, fill=(0, 0, 0, 255))
        
        # Text fill (gold / vibrant saffron for divine look)
        col = highlight_color if is_climax and i == 0 else text_color
        draw.text((x, curr_y), l, font=font, fill=col)
        curr_y += lh + 15

    out_path = os.path.join(OUTPUT_DIR, filename)
    im.save(out_path, "PNG")
    print(f"Overlay created: {out_path}")
    return out_path

if __name__ == "__main__":
    create_bgm(18.5)
    
    # Create 4 synchronized subtitle overlays
    create_text_overlay(
        "जब भी जीवन में कोई संकट आए...",
        "sub_0.png",
        font_size=52,
        text_color=(255, 240, 160)
    )
    create_text_overlay(
        "महाबली हनुमान केवल एक नाम स्मरण करते हैं—",
        "sub_1.png",
        font_size=46,
        text_color=(255, 225, 120)
    )
    create_text_overlay(
        "श्री राम... जय राम... जय जय राम!",
        "sub_2.png",
        font_size=58,
        text_color=(255, 215, 0),
        highlight_color=(255, 153, 51),
        is_climax=True
    )
    create_text_overlay(
        "जिसके हृदय में प्रभु राम हैं, उन्हें कैसा भय?\nबोलो जय श्री राम!",
        "sub_3.png",
        font_size=50,
        text_color=(255, 245, 180),
        highlight_color=(255, 140, 0),
        is_climax=True
    )
