import { writeFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import { publicUrl } from './env.mjs';

await writeFile('public/qr.svg', await QRCode.toString(publicUrl().href, { type: 'svg', errorCorrectionLevel: 'M' }));
