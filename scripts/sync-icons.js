const sharp = require('sharp');
const fs = require('fs');

// Source SVG - the website's apple-touch-icon design (180x180 viewBox, designed as app icon)
// Extracted from www/index.html <link rel="apple-touch-icon">
const svgSource = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 180 180'><rect width='180' height='180' rx='40' fill='#07080d'/><rect x='4' y='4' width='172' height='172' rx='36' fill='none' stroke='#ffffff' stroke-opacity='0.15' stroke-width='3'/><text x='50%' y='56%' dominant-baseline='middle' text-anchor='middle' font-family='Georgia,serif' font-style='italic' font-size='92' fill='#f4f6fb'>x\u00B2</text></svg>`;

const androidDir = 'android/app/src/main/res';

// Android mipmap sizes (launcher icon sizes)
const androidSizes = {
  'mipmap-mdpi': 48,
  'mipmap-hdpi': 72,
  'mipmap-xhdpi': 96,
  'mipmap-xxhdpi': 144,
  'mipmap-xxxhdpi': 192,
};

// Android splash screen sizes (portrait and landscape)
const splashSizes = {
  'drawable-port-mdpi': [320, 480],
  'drawable-port-hdpi': [480, 720],
  'drawable-port-xhdpi': [720, 960],
  'drawable-port-xxhdpi': [1080, 1440],
  'drawable-port-xxxhdpi': [1440, 1920],
  'drawable-land-mdpi': [480, 320],
  'drawable-land-hdpi': [720, 480],
  'drawable-land-xhdpi': [960, 720],
  'drawable-land-xxhdpi': [1440, 1080],
  'drawable-land-xxxhdpi': [1920, 1440],
};

// Base drawable folder (mdpi fallback)
const baseDrawableDir = androidDir + '/drawable';

(async () => {
  // Generate Android launcher icons
  for (const [folder, size] of Object.entries(androidSizes)) {
    const dir = androidDir + '/' + folder;
    // ic_launcher.png - the full icon
    await sharp(Buffer.from(svgSource))
      .resize(size, size)
      .png()
      .toFile(dir + '/ic_launcher.png');
    // ic_launcher_round.png - same as launcher for round variant
    await sharp(Buffer.from(svgSource))
      .resize(size, size)
      .png()
      .toFile(dir + '/ic_launcher_round.png');
    // ic_launcher_foreground.png - same full icon (foreground layer for adaptive icon)
    await sharp(Buffer.from(svgSource))
      .resize(size, size)
      .png()
      .toFile(dir + '/ic_launcher_foreground.png');
    console.log('Generated Android ' + folder + ': ' + size + 'x' + size);
  }

  // Generate Play Store icon (512x512, high quality)
  await sharp(Buffer.from(svgSource))
    .resize(512, 512)
    .png({ quality: 100 })
    .toFile(androidDir + '/drawable/ic_launcher_playstore.png');
  console.log('Generated Play Store icon: 512x512');

  // Generate Android splash screens (portrait and landscape)
  // Icon centered at ~72% of the shorter dimension, with dark #07080d background
  for (const [folder, [width, height]] of Object.entries(splashSizes)) {
    const dir = androidDir + '/' + folder;
    const iconSize = Math.round(Math.min(width, height) * 0.72);
    const top = Math.round((height - iconSize) / 2);
    const left = Math.round((width - iconSize) / 2);
    const icon = await sharp(Buffer.from(svgSource))
      .resize(iconSize, iconSize)
      .png()
      .toBuffer();
    await sharp({
      create: {
        width: width,
        height: height,
        channels: 4,
        background: { r: 7, g: 8, b: 13, alpha: 255 }, // #07080d
      },
    })
      .composite([{ input: icon, top: top, left: left }])
      .png()
      .toFile(dir + '/splash.png');
    console.log('Generated Android splash ' + folder + ': ' + width + 'x' + height + ' (icon ' + iconSize + 'x' + iconSize + ')');
  }

  // Generate base drawable splash (mdpi fallback)
  {
    const width = 480, height = 320;
    const iconSize = Math.round(Math.min(width, height) * 0.72);
    const top = Math.round((height - iconSize) / 2);
    const left = Math.round((width - iconSize) / 2);
    const icon = await sharp(Buffer.from(svgSource))
      .resize(iconSize, iconSize)
      .png()
      .toBuffer();
    await sharp({
      create: {
        width: width,
        height: height,
        channels: 4,
        background: { r: 7, g: 8, b: 13, alpha: 255 }, // #07080d
      },
    })
      .composite([{ input: icon, top: top, left: left }])
      .png()
      .toFile(baseDrawableDir + '/splash.png');
    console.log('Generated Android splash drawable: ' + width + 'x' + height + ' (icon ' + iconSize + 'x' + iconSize + ')');
  }

  // iOS AppIcon - standard sizes
  const iosDir = 'ios/App/App/Assets.xcassets/AppIcon.appiconset';
  const iosSizes = [
    { size: 20,  scale: 1,  idiom: 'iphone' },
    { size: 20,  scale: 2,  idiom: 'iphone' },
    { size: 20,  scale: 3,  idiom: 'iphone' },
    { size: 29,  scale: 1,  idiom: 'iphone' },
    { size: 29,  scale: 2,  idiom: 'iphone' },
    { size: 29,  scale: 3,  idiom: 'iphone' },
    { size: 40,  scale: 1,  idiom: 'iphone' },
    { size: 40,  scale: 2,  idiom: 'iphone' },
    { size: 40,  scale: 3,  idiom: 'iphone' },
    { size: 60,  scale: 2,  idiom: 'iphone' },
    { size: 60,  scale: 3,  idiom: 'iphone' },
    { size: 20,  scale: 1,  idiom: 'ipad' },
    { size: 20,  scale: 2,  idiom: 'ipad' },
    { size: 29,  scale: 1,  idiom: 'ipad' },
    { size: 29,  scale: 2,  idiom: 'ipad' },
    { size: 40,  scale: 1,  idiom: 'ipad' },
    { size: 40,  scale: 2,  idiom: 'ipad' },
    { size: 76,  scale: 1,  idiom: 'ipad' },
    { size: 76,  scale: 2,  idiom: 'ipad' },
    { size: 83.5, scale: 2, idiom: 'ipad' },
    { size: 1024, scale: 1, idiom: 'ios-marketing' },
  ];

  const images = [];
  for (const { size, scale, idiom } of iosSizes) {
    const pixelSize = Math.round(size * scale);
    const filename = 'AppIcon-' + pixelSize + '@' + scale + 'x.png';
    await sharp(Buffer.from(svgSource))
      .resize(pixelSize, pixelSize)
      .png()
      .toFile(iosDir + '/' + filename);
    images.push({
      filename: filename,
      idiom: idiom,
      scale: scale + 'x',
      size: size + 'x' + size,
    });
    console.log('Generated iOS: ' + filename + ' (' + pixelSize + 'x' + pixelSize + ')');
  }

  // Update Contents.json
  const contents = {
    images: images,
    info: { author: 'xcode', version: 1 }
  };
  fs.writeFileSync(iosDir + '/Contents.json', JSON.stringify(contents, null, 2));
  console.log('Updated Contents.json');

  console.log('\nAll icons generated successfully!');
})().catch(err => { console.error(err); process.exit(1); });
