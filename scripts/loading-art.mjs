import sharp from 'sharp';
import {fileURLToPath} from 'node:url';

// The game's white loading screen needs neither the alpha channel nor
// the full-size artwork that frames the moving First Light menu.
export function loadingArt(){
  const cover=new URL('../previews/first-light/windows/landing.webp',import.meta.url);
  return sharp(fileURLToPath(cover)).resize(768).flatten({background:'#fff'}).webp({quality:80}).toBuffer();
}
