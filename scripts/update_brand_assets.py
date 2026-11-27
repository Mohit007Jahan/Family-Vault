import os
import io
import base64
from PIL import Image, ImageDraw

def generate_assets():
    full_path = 'Logo/FamilyVault.png'
    if not os.path.exists(full_path):
        print(f"Error: {full_path} not found!")
        return

    full = Image.open(full_path).convert('RGB')
    
    # Shield crop: x=190..1110, y=10..795
    shield = full.crop((190, 10, 1110, 795))
    sw, sh = shield.size
    
    # Square emblem with #010D20 dark background (512x512)
    # The shield is centered with comfortable padding
    pad = int(max(sw, sh) * 0.08)
    canvas_dim = max(sw, sh) + pad * 2
    emblem_canvas = Image.new('RGB', (canvas_dim, canvas_dim), (1, 13, 32))
    px = (canvas_dim - sw) // 2
    py = (canvas_dim - sh) // 2
    emblem_canvas.paste(shield, (px, py))
    emblem_512 = emblem_canvas.resize((512, 512), Image.Resampling.LANCZOS)
    
    # Save standard JS assets
    os.makedirs('apps/mobile/src/assets', exist_ok=True)
    emblem_512.save('apps/mobile/src/assets/icon.png', optimize=True)
    emblem_512.save('apps/mobile/src/assets/icon_opt.png', optimize=True)
    emblem_512.save('apps/mobile/src/assets/logo.png', optimize=True)
    emblem_256 = emblem_512.resize((256, 256), Image.Resampling.LANCZOS)
    emblem_256.save('apps/mobile/src/assets/logo_256.png', optimize=True)
    
    # Base64 string for instant inline fallback
    buf = io.BytesIO()
    emblem_512.save(buf, format='PNG', optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode('utf-8')
    with open('apps/mobile/src/assets/logoBase64.ts', 'w', encoding='utf-8') as f:
        f.write('/**\n * Authentic FamilyVault Brand Shield Emblem\n * Centered, theme-adaptive, high-resolution base64 asset\n */\n')
        f.write(f'export const FAMILY_VAULT_LOGO_URI = "data:image/png;base64,{b64}";\n')
    print('Generated JS assets & logoBase64.ts')

    # Prepare transparent shield for adaptive foreground
    # Smooth extraction of shield from dark background (1, 13, 32)
    shield_rgba = shield.convert('RGBA')
    bg = (1, 13, 32)
    pixels = list(shield_rgba.getdata())
    new_pixels = []
    for p in pixels:
        dist = ((p[0]-bg[0])**2 + (p[1]-bg[1])**2 + (p[2]-bg[2])**2)**0.5
        if dist < 12:
            new_pixels.append((p[0], p[1], p[2], 0))
        elif dist < 36:
            alpha = int(255 * (dist - 12) / (36 - 12))
            new_pixels.append((p[0], p[1], p[2], alpha))
        else:
            new_pixels.append(p)
    shield_trans = Image.new('RGBA', shield.size)
    shield_trans.putdata(new_pixels)

    # Android Mipmap Densities:
    # mdpi (1.0x): standard 48px, adaptive foreground 108px
    # hdpi (1.5x): standard 72px, adaptive foreground 162px
    # xhdpi (2.0x): standard 96px, adaptive foreground 216px
    # xxhdpi (3.0x): standard 144px, adaptive foreground 324px
    # xxxhdpi (4.0x): standard 192px, adaptive foreground 432px
    densities = {
        'mipmap-mdpi': (48, 108),
        'mipmap-hdpi': (72, 162),
        'mipmap-xhdpi': (96, 216),
        'mipmap-xxhdpi': (144, 324),
        'mipmap-xxxhdpi': (192, 432),
    }

    res_base = 'apps/mobile/android/app/src/main/res'
    
    for folder, (std_dim, fg_dim) in densities.items():
        folder_path = os.path.join(res_base, folder)
        os.makedirs(folder_path, exist_ok=True)
        
        # 1. Standard square launcher: emblem on dark background
        ic_square = emblem_512.resize((std_dim, std_dim), Image.Resampling.LANCZOS)
        ic_square.save(os.path.join(folder_path, 'ic_launcher.png'), optimize=True)
        
        # 2. Round launcher: circular masked emblem
        mask = Image.new('L', (std_dim * 4, std_dim * 4), 0)
        draw = ImageDraw.Draw(mask)
        draw.ellipse((0, 0, std_dim * 4, std_dim * 4), fill=255)
        mask = mask.resize((std_dim, std_dim), Image.Resampling.LANCZOS)
        
        ic_round = Image.new('RGBA', (std_dim, std_dim), (0, 0, 0, 0))
        ic_round_bg = emblem_512.resize((std_dim, std_dim), Image.Resampling.LANCZOS).convert('RGBA')
        ic_round.paste(ic_round_bg, (0, 0), mask)
        ic_round.save(os.path.join(folder_path, 'ic_launcher_round.png'), optimize=True)
        
        # 3. Adaptive Foreground (108dp viewport):
        # Safe zone diameter is 66dp of 108dp (~61% to 66%)
        # Shield target height = target_w * sh / sw, perfectly centered
        fg_canvas = Image.new('RGBA', (fg_dim, fg_dim), (0, 0, 0, 0))
        target_w = int(fg_dim * 0.62)
        target_h = int(target_w * sh / sw)
        scaled_shield = shield_trans.resize((target_w, target_h), Image.Resampling.LANCZOS)
        
        pos_x = (fg_dim - target_w) // 2
        pos_y = (fg_dim - target_h) // 2
        fg_canvas.paste(scaled_shield, (pos_x, pos_y), scaled_shield)
        fg_canvas.save(os.path.join(folder_path, 'ic_launcher_foreground.png'), optimize=True)

    # Update drawables across all drawable folders
    drawable_folders = ['drawable', 'drawable-hdpi', 'drawable-mdpi', 'drawable-xhdpi', 'drawable-xxhdpi', 'drawable-xxxhdpi']
    for df in drawable_folders:
        d_dir = os.path.join(res_base, df)
        if os.path.exists(d_dir):
            for target_name in ['logo.png', 'icon.png', 'assets_logo.png', 'assets_icon.png', 'src_assets_logo.png', 'src_assets_icon.png']:
                target_path = os.path.join(d_dir, target_name)
                if os.path.exists(target_path):
                    emblem_512.save(target_path, optimize=True)

    print('Android launcher icons and drawables successfully generated!')

if __name__ == '__main__':
    generate_assets()
