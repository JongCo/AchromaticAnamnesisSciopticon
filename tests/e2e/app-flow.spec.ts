import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { Buffer } from "node:buffer";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

test("starts on the MIDI selection screen and can enter free play", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "AchromaticAnamnesisSciopticon" })).toBeVisible();
  await expect(page.getByText("MIDI를 고르고 연주 방식을 선택하세요.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Library/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Game" })).toHaveClass(/active/);
  await expect(page.getByRole("button", { name: "선택한 MIDI로 시작" })).toBeDisabled();

  await page.getByRole("button", { name: "Practice" }).click();
  await expect(page.getByRole("button", { name: "Practice" })).toHaveClass(/active/);
  await expect(page.getByRole("button", { name: "Game" })).not.toHaveClass(/active/);

  await page.getByRole("button", { name: "자유 연주" }).click();

  await expect(page.getByRole("heading", { name: "내장 SoundFont 준비 중" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "내장 SoundFont 준비 중" })).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator(".mode-pill")).toHaveText("Free Play");
  await expect(page.getByRole("button", { name: "뒤로가기" })).toBeVisible();
  await expect(page.getByText("MIDI 없이 연주 중")).toBeVisible();
  await expect(page.getByRole("button", { name: "Game" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Practice" })).toHaveCount(0);
  await expect(page.getByTitle("Play")).toHaveCount(0);
  await expect(page.getByText("Reverb", { exact: true })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Mix" })).toHaveValue("0.2");
  await expect(page.getByRole("slider", { name: "Decay" })).toHaveValue("2.4");
  await expect(page.getByRole("slider", { name: "Damp" })).toHaveValue("6000");
  await expect(page.getByLabel("MIDI 장치")).toBeHidden();
  await page.getByText("MIDI 입력", { exact: true }).click();
  await expect(page.getByLabel("MIDI 장치")).toBeVisible();
  await expect(page.getByLabel("Key Min")).toBeVisible();
  await expect(page.locator("summary", { hasText: "건반 범위" })).toHaveCount(0);
  await page.getByText("오디오", { exact: true }).click();
  await expect(page.getByRole("slider", { name: "Mix" })).toBeHidden();
  await page.getByText("오디오", { exact: true }).click();

  await page.getByRole("slider", { name: "Mix" }).fill("0.35");
  await page.getByRole("slider", { name: "Decay" }).fill("3.1");
  await page.getByRole("slider", { name: "Damp" }).fill("4800");
  await expect.poll(() => page.evaluate(() => {
    const raw = localStorage.getItem("achromatic-anamnesis-sciopticon-settings");
    return raw ? JSON.parse(raw).reverb : null;
  })).toEqual({ mix: 0.35, decay: 3.1, damp: 4800 });
});

test("uploads a MIDI file before entering the selected practice mode", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Practice" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "tiny-scale.mid",
    mimeType: "audio/midi",
    buffer: Buffer.from(makeTinyMidiFile()),
  });

  await expect(page.locator(".selection-file-meta strong")).toHaveText("tiny-scale.mid");
  await expect(page.getByText("1 tracks, 1 notes")).toBeVisible();
  await expect(page.getByRole("button", { name: "선택한 MIDI로 시작" })).toBeEnabled();
  await page.getByRole("button", { name: "tiny-scale.mid 이름 수정" }).click();
  await page.getByRole("textbox", { name: "tiny-scale.mid 표시 이름" }).fill("작은 음계 연습");
  await page.getByRole("button", { name: "이름 저장" }).click();
  await page.getByRole("button", { name: "난이도 7/20으로 설정" }).click();

  await page.getByRole("button", { name: "선택한 MIDI로 시작" }).click();

  await expect(page.locator(".mode-pill")).toHaveText("practice");
  await expect(page.locator(".stage-header h1")).toHaveText("작은 음계 연습");
  await expect(page.locator(".stage-header p")).toHaveText("난이도 7/20");
  await expect(page.getByRole("button", { name: "뒤로가기" })).toBeVisible();
  await expect(page.getByText("tiny-scale.mid")).toBeVisible();
  await expect(page.getByRole("button", { name: "Game" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Practice" })).toHaveCount(0);
  await expect(page.getByTitle("Play")).toBeVisible();
  await expect(page.getByRole("button", { name: "입력 대기" })).toHaveAttribute("aria-pressed", "true");
  const guidePreset = page.getByRole("combobox", { name: "가이드 음색" });
  const guideVolume = page.getByRole("slider", { name: "가이드 볼륨" });
  await expect(guidePreset).toHaveCount(0);
  await expect(guideVolume).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "내장 SoundFont 준비 중" })).toHaveCount(0, { timeout: 30_000 });
  await page.getByRole("button", { name: "가이드 모드" }).click();
  await expect(page.getByRole("button", { name: "가이드 모드" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".mode-pill")).toHaveText("가이드 모드");
  await expect(page.getByText(/^Pending:/)).toHaveCount(0);

  await guidePreset.selectOption("Music Box");
  await guideVolume.fill("0.37");
  await expect(page.getByRole("combobox", { name: "Sound", exact: true })).toHaveValue("Acoustic Grand Piano");
  await expect(page.getByRole("slider", { name: "연주 볼륨" })).toHaveValue("0.82");

  await page.getByRole("button", { name: "입력 대기" }).click();
  await expect(guidePreset).toHaveCount(0);
  await expect(guideVolume).toHaveCount(0);
  await page.getByRole("button", { name: "가이드 모드" }).click();
  await expect(guidePreset).toHaveValue("Music Box");
  await expect(guideVolume).toHaveValue("0.37");
});

test("toggles MIDI playback with Space and preserves focused track controls", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "space-playback.mid",
    mimeType: "audio/midi",
    buffer: Buffer.from(makeTinyMidiFile()),
  });
  await page.getByRole("button", { name: "선택한 MIDI로 시작" }).click();
  await expect(page.getByRole("heading", { name: "내장 SoundFont 준비 중" })).toHaveCount(0, { timeout: 30_000 });

  const play = page.getByTitle("Play", { exact: true });
  const pause = page.getByTitle("Pause", { exact: true });
  await expect(play).toBeVisible();
  await page.keyboard.down("Space");
  await expect(pause).toBeVisible();
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await expect(pause).toBeVisible();
  await page.keyboard.press("Space");
  await expect(play).toBeVisible();
  await page.keyboard.press("Space");
  await expect(pause).toBeVisible();
  await pause.click();

  await page.getByText("트랙", { exact: true }).click();
  const track = page.getByRole("checkbox", { name: /Tiny Track/ });
  await expect(track).toBeChecked();
  await track.press("Space");
  await expect(track).not.toBeChecked();
  await expect(play).toBeVisible();
});

test("edits and remembers odd and even falling note colors per MIDI track", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "track-colors.mid",
    mimeType: "audio/midi",
    buffer: Buffer.from(makeTrackColorMidiFile()),
  });

  const start = page.getByRole("button", { name: "선택한 MIDI로 시작" });
  const tracks = page.getByText("트랙", { exact: true });
  const trackColors = (name: string) => page.locator(".track-row", { hasText: name })
    .locator(".track-color-swatches .color-swatch")
    .evaluateAll((swatches) => swatches.map((swatch) => getComputedStyle(swatch).backgroundColor));

  await start.click();
  await expect(page.getByRole("heading", { name: "내장 SoundFont 준비 중" })).toHaveCount(0, { timeout: 30_000 });
  await tracks.click();

  const leadColors = await trackColors("Lead");
  const bassColors = await trackColors("Bass");
  expect(new Set([...leadColors, ...bassColors]).size).toBe(4);
  await expectCanvasColors(page, [...leadColors, ...bassColors]);

  const brush = page.getByRole("button", { name: "Lead 노트 색상" });
  const odd = page.getByRole("button", { name: "홀수 키" });
  const even = page.getByRole("button", { name: "짝수 키" });
  await expect(odd).toBeHidden();
  await brush.click();
  await expect(brush).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("checkbox", { name: /Lead/ })).toBeChecked();
  await expect(odd).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("slider", { name: /^H/ }).fill("120");
  const [newOdd, unchangedEven] = await trackColors("Lead");
  expect(newOdd).not.toBe(leadColors[0]);
  expect(unchangedEven).toBe(leadColors[1]);

  await even.click();
  await page.getByRole("slider", { name: /^H/ }).fill("60");
  const [unchangedOdd, newEven] = await trackColors("Lead");
  expect(unchangedOdd).toBe(newOdd);
  expect(newEven).not.toBe(leadColors[1]);
  expect(await trackColors("Bass")).toEqual(bassColors);
  await expectCanvasColors(page, [newOdd, newEven, ...bassColors]);

  await brush.click();
  await expect(odd).toBeHidden();
  await page.reload();
  await page.locator(".library-file-select", { hasText: "track-colors.mid" }).click();
  await start.click();
  await tracks.click();
  expect(await trackColors("Lead")).toEqual([newOdd, newEven]);
  expect(await trackColors("Bass")).toEqual(bassColors);
});

test("copies dropped MIDI files into app folders and reopens them later", async ({ page }) => {
  await page.goto("/");

  await page.getByPlaceholder("새 폴더").fill("Etudes");
  await page.getByTitle("폴더 만들기").click();
  await page.getByRole("button", { name: /Etudes/ }).click();

  await dropMidiFile(page, "dragged-etude.mid");

  await expect(page.locator(".library-file", { hasText: "dragged-etude.mid" })).toHaveClass(/entering/);
  await expect(page.locator(".selection-file-meta strong")).toHaveText("dragged-etude.mid");
  await expect(page.getByText("1 tracks, 1 notes")).toBeVisible();
  await expect(page.getByRole("button", { name: "선택한 MIDI로 시작" })).toBeEnabled();
  await page.getByRole("button", { name: "dragged-etude.mid 이름 수정" }).click();
  await page.getByRole("textbox", { name: "dragged-etude.mid 표시 이름" }).fill("드래그 에튀드");
  await page.getByRole("button", { name: "이름 저장" }).click();
  await expect(page.locator(".library-file-select", { hasText: "드래그 에튀드" })).toBeVisible();
  await page.getByRole("button", { name: "난이도 14/20으로 설정" }).click();
  await expect(page.getByRole("button", { name: "난이도 14/20으로 설정" })).toHaveAttribute("aria-pressed", "true");

  await page.reload();

  await page.getByRole("button", { name: /Etudes/ }).click();
  await expect(page.locator(".library-file-select", { hasText: "드래그 에튀드" })).toBeVisible();
  await expect(page.getByRole("button", { name: "난이도 14/20으로 설정" })).toHaveAttribute("aria-pressed", "true");
  await page.locator(".library-file-select", { hasText: "드래그 에튀드" }).click();
  await expect(page.locator(".selection-file-meta strong")).toHaveText("dragged-etude.mid");
  await expect(page.getByText("1 tracks, 1 notes")).toBeVisible();
  await expect(page.getByRole("button", { name: "선택한 MIDI로 시작" })).toBeEnabled();

  await page.locator(".library-file", { hasText: "드래그 에튀드" }).dragTo(page.getByRole("button", { name: /Library/ }).first());
  await expect(page.locator(".library-file-select", { hasText: "드래그 에튀드" })).toHaveCount(0);
  await page.getByRole("button", { name: /Library/ }).first().click();
  await expect(page.locator(".library-file-select", { hasText: "드래그 에튀드" })).toBeVisible();
  await expect(page.getByRole("button", { name: "난이도 14/20으로 설정" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "드래그 에튀드 이름 수정" }).click();
  await page.getByRole("textbox", { name: "dragged-etude.mid 표시 이름" }).fill("");
  await page.getByRole("button", { name: "이름 저장" }).click();
  await expect(page.locator(".library-file-select", { hasText: "dragged-etude.mid" })).toBeVisible();

  await page.reload();
  await expect(page.locator(".library-file-select", { hasText: "dragged-etude.mid" })).toBeVisible();

  const deleteButton = page.getByRole("button", { name: "dragged-etude.mid 삭제" });
  await deleteButton.click();
  await expect(page.getByRole("button", { name: "dragged-etude.mid 삭제 확인" })).toHaveAttribute("aria-pressed", "true");
  await page.getByText("MIDI를 고르고 연주 방식을 선택하세요.").click();
  await expect(page.getByRole("button", { name: "dragged-etude.mid 삭제" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "dragged-etude.mid 삭제" }).click();
  await expect(page.getByRole("button", { name: "dragged-etude.mid 삭제 확인" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "dragged-etude.mid 삭제 확인" }).click();
  await expect(page.locator(".library-file", { hasText: "dragged-etude.mid" })).toHaveClass(/deleting/);
  await expect(page.locator(".library-file-select", { hasText: "dragged-etude.mid" })).toHaveCount(0);

  await page.reload();
  await expect(page.locator(".library-file-select", { hasText: "dragged-etude.mid" })).toHaveCount(0);
});

test("imports dropped folders under their original names", async ({ page }, testInfo) => {
  const etudes = testInfo.outputPath("Etudes");
  const nested = join(etudes, "Advanced");
  const sonatas = testInfo.outputPath("Sonatas");
  const looseFile = testInfo.outputPath("loose.mid");
  await Promise.all([mkdir(nested, { recursive: true }), mkdir(sonatas, { recursive: true })]);
  const midi = makeTinyMidiFile();
  await Promise.all([
    writeFile(join(etudes, "etude.mid"), midi),
    writeFile(join(nested, "advanced.MIDI"), midi),
    writeFile(join(etudes, "notes.txt"), "Ignore this file"),
    writeFile(join(sonatas, "sonata.mid"), midi),
    writeFile(looseFile, midi),
  ]);

  await page.goto("/");
  const libraryFolder = page.getByRole("button", { name: /^Library/ });
  await expect(libraryFolder).toBeVisible();
  const target = (await libraryFolder.boundingBox())!;
  const session = await page.context().newCDPSession(page);
  for (const type of ["dragEnter", "dragOver", "drop"] as const) {
    await session.send("Input.dispatchDragEvent", {
      type,
      x: target.x + target.width / 2,
      y: target.y + target.height / 2,
      data: { items: [], files: [etudes, sonatas, looseFile], dragOperationsMask: 1 },
    });
  }

  await expect(page.getByRole("button", { name: /^Etudes/ })).toHaveClass(/active/);
  await expect(page.locator(".library-file-select")).toHaveCount(2);
  await expect(page.locator(".library-file-select", { hasText: "etude.mid" })).toBeVisible();
  await expect(page.locator(".library-file-select", { hasText: "advanced.MIDI" })).toBeVisible();

  await page.reload();
  await expect(page.locator(".library-file-select")).toHaveCount(1);
  await expect(page.locator(".library-file-select", { hasText: "loose.mid" })).toBeVisible();
  await page.getByRole("button", { name: /^Sonatas/ }).click();
  await expect(page.locator(".library-file-select")).toHaveCount(1);
  await expect(page.locator(".library-file-select", { hasText: "sonata.mid" })).toBeVisible();
  await page.getByRole("button", { name: /^Etudes/ }).click();
  await expect(page.locator(".library-file-select")).toHaveCount(2);
  await page.locator(".library-file-select", { hasText: "advanced.MIDI" }).click();
  await expect(page.getByText("1 tracks, 1 notes")).toBeVisible();
});

test("scrolls long folder and MIDI lists independently of the start buttons", async ({ page }) => {
  const desktopViewport = { width: 1280, height: 600 };
  await page.setViewportSize(desktopViewport);
  await page.goto("/");

  const panel = page.locator(".selection-panel");
  const libraryArea = page.locator(".library-manager");
  const startButton = page.getByRole("button", { name: "선택한 MIDI로 시작" });
  expect(await panel.boundingBox()).toEqual({ x: 0, y: 0, ...desktopViewport });
  const emptyLibraryPosition = await libraryArea.boundingBox();
  const emptyStartPosition = await startButton.boundingBox();

  const midi = Buffer.from(makeTinyMidiFile());
  await page.locator('input[type="file"]').setInputFiles(Array.from({ length: 24 }, (_, index) => ({
    name: `Piece ${index + 1}.mid`,
    mimeType: "audio/midi",
    buffer: midi,
  })));
  await expect(startButton).toBeEnabled();

  const folders = page.locator(".folder-list");
  const files = page.locator(".library-file-list");
  const folderName = page.getByPlaceholder("새 폴더");
  for (let index = 1; index <= 18; index++) {
    await folderName.fill(`Folder ${index}`);
    await folderName.press("Enter");
    await expect(folders.getByRole("button")).toHaveCount(index + 1);
  }

  expect(await libraryArea.boundingBox()).toEqual(emptyLibraryPosition);
  expect(await startButton.boundingBox()).toEqual(emptyStartPosition);

  for (const viewport of [desktopViewport, { width: 320, height: 568 }]) {
    await page.setViewportSize(viewport);
    await expect(startButton).toBeInViewport({ ratio: 1 });
    const startPosition = await startButton.boundingBox();
    await folders.evaluate((list) => { list.scrollTop = 0; });
    await files.evaluate((list) => { list.scrollTop = 0; });
    await folders.hover();
    await page.mouse.wheel(0, 150);
    await expect.poll(() => folders.evaluate((list) => list.scrollTop)).toBeGreaterThan(0);
    expect(await files.evaluate((list) => list.scrollTop)).toBe(0);

    await files.hover();
    await page.mouse.wheel(0, 150);
    await expect.poll(() => files.evaluate((list) => list.scrollTop)).toBeGreaterThan(0);
    expect(await startButton.boundingBox()).toEqual(startPosition);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(viewport.height);
  }
});

async function dropMidiFile(page: Page, name: string): Promise<void> {
  const bytes = Array.from(makeTinyMidiFile());
  const dataTransfer = await page.evaluateHandle(
    ({ bytes: fileBytes, name: fileName }) => {
      const dataTransfer = new DataTransfer();
      const file = new File([new Uint8Array(fileBytes)], fileName, { type: "audio/midi" });
      dataTransfer.items.add(file);
      return dataTransfer;
    },
    { bytes, name },
  );

  await page.dispatchEvent(".selection-shell", "drop", { dataTransfer });
}

async function expectCanvasColors(page: Page, colors: string[]): Promise<void> {
  await expect.poll(() => page.locator("canvas").evaluate((canvas: HTMLCanvasElement, colors) => {
    const missing = new Set(colors.map((color) => {
      const [r, g, b] = color.match(/\d+/g)!.map(Number);
      return (r << 16) | (g << 8) | b;
    }));
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < data.length && missing.size; i += 4) {
      missing.delete((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    }
    return missing.size;
  }, colors)).toBe(0);
}

function makeTrackColorMidiFile(): Uint8Array {
  const header = [...ascii("MThd"), ...uint32(6), 0x00, 0x01, 0x00, 0x02, 0x01, 0xe0];
  const tracks = ["Lead", "Bass"].flatMap((name, index) => {
    const events = [
      0x00, 0xff, 0x03, name.length, ...ascii(name),
      ...(index === 0 ? [0x00] : [0x83, 0x60]), 0x90, 60, 0x60,
      0x00, 0x90, 61, 0x60,
      0x83, 0x60, 0x80, 60, 0x40,
      0x00, 0x80, 61, 0x40,
      0x00, 0xff, 0x2f, 0x00,
    ];
    return [...ascii("MTrk"), ...uint32(events.length), ...events];
  });
  return new Uint8Array([...header, ...tracks]);
}

function makeTinyMidiFile(): Uint8Array {
  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00,
    0x00, 0x01,
    0x01, 0xe0,
  ];
  const trackEvents = [
    0x00, 0xff, 0x03, 0x0a, ...ascii("Tiny Track"),
    0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
    0x00, 0x90, 0x3c, 0x60,
    0x83, 0x60, 0x80, 0x3c, 0x40,
    0x00, 0xff, 0x2f, 0x00,
  ];
  const track = [
    0x4d, 0x54, 0x72, 0x6b,
    ...uint32(trackEvents.length),
    ...trackEvents,
  ];

  return new Uint8Array([...header, ...track]);
}

function ascii(value: string): number[] {
  return [...value].map((char) => char.charCodeAt(0));
}

function uint32(value: number): number[] {
  return [
    (value >> 24) & 0xff,
    (value >> 16) & 0xff,
    (value >> 8) & 0xff,
    value & 0xff,
  ];
}
