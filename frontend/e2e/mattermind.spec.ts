import { test, expect, type Page } from '@playwright/test';
import zlib from 'node:zlib';

function makeValidPngBuffer(width: number, height: number, seed: number): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 3;
      const checker = ((Math.floor((x + seed * 7) / 12) + Math.floor((y + seed * 5) / 12)) % 2) === 0;
      const border = x % 17 === 0 || y % 19 === 0;
      raw[px] = border ? 245 : checker ? 45 : 185;
      raw[px + 1] = border ? 190 : checker ? 120 : 65;
      raw[px + 2] = border ? 60 : checker ? 235 : 110;
    }
  }
  const compressed = zlib.deflateSync(raw);

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function attachErrorListeners(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  return { consoleErrors, pageErrors };
}

test.describe('MatterMind End-to-End Verification', () => {
  test('verifies health, landing 3D showcase, workspace, studio GLB render, annotation persistence, intelligence & settings', async ({
    page,
    request,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);

    const healthRes = await request.get('/api/health');
    expect(healthRes.ok()).toBeTruthy();
    const healthBody = await healthRes.json();
    expect(healthBody.status).toBe('ok');
    expect(healthBody.database_ok).toBe(true);

    // Landing Page + live 3D sample showcase
    await page.goto('/');
    await expect(page.getByText(/Bridge the Physical World/i)).toBeVisible();
    await expect(page.getByText(/Micro-Turbine Rotor Assembly/i)).toBeVisible();
    await expect(
      page.locator('canvas, [data-testid="headless-glb-viewer"]').first(),
    ).toBeVisible({ timeout: 20_000 });
    console.log('Landing WebGL canvas count:', await page.locator('canvas').count());

    // Workspace -> Open Sample Digital Twin in 3D Studio
    await page.getByRole('link', { name: /Launch Studio Workspace/i }).click();
    await expect(page.getByText(/Engineering Workspace/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Open Sample 3D Twin/i })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole('button', { name: /Open Sample 3D Twin/i }).click();
    await expect(page.getByText(/DEMO SAMPLE ASSET/i)).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator('canvas, [data-testid="headless-glb-viewer"]').first(),
    ).toBeVisible({ timeout: 20_000 });
    console.log('Studio WebGL canvas count:', await page.locator('canvas').count());

    // Place, persist across reload, and delete a spatial annotation
    await page.getByRole('button', { name: /Pins \(/i }).click();
    const uniquePinLabel = `E2E Pin ${Date.now()}`;
    await page.getByPlaceholder(/Annotation label/i).fill(uniquePinLabel);
    await page.getByRole('button', { name: /Save Pin/i }).click();
    await expect(page.getByText(uniquePinLabel).first()).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: /Pins \(/i }).click();
    await expect(page.getByText(uniquePinLabel).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: `Delete annotation ${uniquePinLabel}` }).click();
    await expect(page.getByText(uniquePinLabel)).toHaveCount(0);

    // Object Intelligence & Settings
    await page.getByRole('link', { name: /Object Intelligence/i }).click();
    await expect(page.getByText(/Active Inspection Project/i)).toBeVisible();
    await page.getByRole('button', { name: /Inspect Metadata|Analyze with Gemini/i }).click();
    await expect(page.getByText(/Visually Observed/i)).toBeVisible();

    await page.getByRole('link', { name: /Settings/i }).click();
    await expect(page.getByText(/AI & Photogrammetry Engines/i)).toBeVisible();

    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('verifies New Object Scan upload, OpenCV validation, honest COLMAP error, and Asset Library deletion', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);

    await page.goto('/scan/new');
    const scanName = `E2E Sensor Housing ${Date.now()}`;
    await page.getByPlaceholder(/CNC Aluminum Valve Housing/i).fill(scanName);
    await page.getByRole('button', { name: /Create Scan Project/i }).click();

    await expect(page.getByText(/Drag and drop multi-angle object photos here/i)).toBeVisible({
      timeout: 15_000,
    });
    await page.locator('#mm-photo-upload').setInputFiles([
      { name: 'angle_01.png', mimeType: 'image/png', buffer: makeValidPngBuffer(256, 200, 1) },
      { name: 'angle_02.png', mimeType: 'image/png', buffer: makeValidPngBuffer(256, 200, 2) },
      { name: 'angle_03.png', mimeType: 'image/png', buffer: makeValidPngBuffer(256, 200, 3) },
    ]);

    await expect(page.getByText(/Validated Image Gallery \(3\)/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/passes minimum photogrammetry validation gates/i)).toBeVisible();

    // Run COLMAP photogrammetry -> verify honest failure when COLMAP missing
    await page.getByRole('button', { name: /Run COLMAP Photogrammetry/i }).click();
    await expect(page.getByText(/RECONSTRUCTION_ENGINE_UNAVAILABLE/i)).toBeVisible({
      timeout: 20_000,
    });

    // Clean up via Asset Library delete confirmation modal
    await page.getByRole('link', { name: /Asset Library/i }).click();
    await expect(page.getByRole('heading', { name: scanName })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: `Delete ${scanName}` }).click();
    await page.getByRole('button', { name: /Delete Permanently/i }).click();
    await expect(page.getByRole('heading', { name: scanName })).toHaveCount(0);

    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });
});
