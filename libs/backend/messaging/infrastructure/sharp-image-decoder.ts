import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { maxImageBytes } from '../../../shared/contracts.js';
import type { ImageDecoder } from '../application/publish-message.js';

@Injectable()
export class SharpImageDecoder implements ImageDecoder {
  async canDecode(value: string): Promise<boolean> {
    const match = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) return false;
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length > maxImageBytes || bytes.toString('base64') !== match[2]) return false;
    try {
      const decoder = sharp(bytes, { animated: true, limitInputPixels: 16000000, failOn: 'warning' });
      if ((await decoder.metadata()).format !== match[1]) return false;
      await decoder.stats();
      return true;
    } catch {
      return false;
    }
  }
}
