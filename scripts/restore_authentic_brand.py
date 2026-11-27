import os
import base64
import io
from PIL import Image

src_path = 'Logo/FamilyVault.png'
if not os.path.exists(src_path):
    raise FileNotFoundError(f"Missing {src_path}")

src = Image.open(src_path)
print(f"Loaded authentic source logo: {src.size}, mode={src.mode}")

# 1. Save 512x512 authentic logo for React Native assets
os.makedirs('apps/mobile/src/assets', exist_ok=True)
logo512 = src.resize((512, 512), Image.Resampling.LANCZOS)
logo_asset_path = 'apps/mobile/src/assets/logo.png'
logo512.save(logo_asset_path, format='PNG', optimize=True)
print(f"Saved {logo_asset_path}")

# Also update logo_256.png
logo256 = src.resize((256, 256), Image.Resampling.LANCZOS)
logo256.save('apps/mobile/src/assets/logo_256.png', format='PNG', optimize=True)

# 2. Update logoBase64.ts
buf = io.BytesIO()
logo256.save(buf, format='PNG', optimize=True)
b64 = base64.b64encode(buf.getvalue()).decode('utf-8')
with open('apps/mobile/src/assets/logoBase64.ts', 'w', encoding='utf-8') as f:
    f.write(f'export const FAMILY_VAULT_LOGO_URI = "data:image/png;base64,{b64}";\n')
print(f"Updated apps/mobile/src/assets/logoBase64.ts (length={len(b64)})")

# 3. Android mipmap densities
densities = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

base_res = "apps/mobile/android/app/src/main/res"

for folder, size in densities.items():
    target_dir = os.path.join(base_res, folder)
    os.makedirs(target_dir, exist_ok=True)
    
    # Standard launcher icon
    icon = src.resize((size, size), Image.Resampling.LANCZOS)
    icon.save(os.path.join(target_dir, "ic_launcher.png"), format="PNG")
    
    # Round launcher icon
    icon.save(os.path.join(target_dir, "ic_launcher_round.png"), format="PNG")
    
    # Adaptive foreground: In Android adaptive icons, the safe zone is inner 66% (72dp of 108dp).
    # Create 108dp canvas with exact dark background (#010D20) or transparent, and place logo inside safe zone.
    # Total canvas size for foreground is size * 108 / 72 = size * 1.5
    fg_size = int(size * 108 / 72)
    # Background color of FamilyVault.png corners is (1, 13, 32)
    bg_color = (1, 13, 32, 255)
    fg_canvas = Image.new("RGBA", (fg_size, fg_size), bg_color)
    # Resize src to fit comfortably within the safe inner area (about 70% of fg_size)
    inner_logo_size = int(fg_size * 0.70)
    scaled_logo = src.resize((inner_logo_size, inner_logo_size), Image.Resampling.LANCZOS)
    offset = (fg_size - inner_logo_size) // 2
    fg_canvas.paste(scaled_logo, (offset, offset))
    fg_canvas.save(os.path.join(target_dir, "ic_launcher_foreground.png"), format="PNG")
    
    print(f"Generated {folder} icons (size={size}x{size}, fg={fg_size}x{fg_size})")

# 4. Drawable icons
drawable_dir = os.path.join(base_res, "drawable")
os.makedirs(drawable_dir, exist_ok=True)
store_icon = src.resize((512, 512), Image.Resampling.LANCZOS)
store_icon.save(os.path.join(drawable_dir, "ic_launcher_store.png"), format="PNG")

# Update ic_launcher_background.xml to match #010D20
bg_xml_path = os.path.join(drawable_dir, "ic_launcher_background.xml")
with open(bg_xml_path, "w", encoding="utf-8") as f:
    f.write('''<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:pathData="M0,0h108v108h-108z"
        android:fillColor="#010D20" />
</vector>
''')
print("Updated ic_launcher_background.xml with exact brand color #010D20")

# 5. Also copy into drawable folders so local require('../../assets/logo.png') has matching density drawables
drawables = {
    "drawable-mdpi": 48,
    "drawable-hdpi": 72,
    "drawable-xhdpi": 96,
    "drawable-xxhdpi": 144,
    "drawable-xxxhdpi": 192,
}
for folder, size in drawables.items():
    d_dir = os.path.join(base_res, folder)
    os.makedirs(d_dir, exist_ok=True)
    d_img = src.resize((size, size), Image.Resampling.LANCZOS)
    for name in ["logo.png", "assets_logo.png", "src_assets_logo.png"]:
        d_img.save(os.path.join(d_dir, name), format="PNG")

print("ALL BRAND ASSETS RESTORED FROM AUTHENTIC Logo/FamilyVault.png SUCCESSFULLY!")
